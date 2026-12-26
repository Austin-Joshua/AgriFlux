"""Security & atomicity tests for private GitHub Release model fetcher (Phase 1.4P.5F.1)."""
from __future__ import annotations

import hashlib
import io
import sys
import urllib.error
from pathlib import Path

import pytest

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from scripts import fetch_model_release as fm  # noqa: E402


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest().upper()


class _FakeResp:
    def __init__(self, body: bytes, status: int = 200, headers: dict | None = None):
        self._buf = io.BytesIO(body)
        self.status = status
        self.headers = headers or {}

    def read(self, n: int = -1) -> bytes:
        return self._buf.read(n)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class _MockOpener:
    def __init__(self, routes: dict):
        self.routes = routes
        self.calls: list[tuple[str, dict]] = []

    def open(self, req, timeout=30):  # noqa: ANN001
        self.calls.append((req.full_url, dict(req.headers)))
        handler = self.routes.get(req.full_url)
        if handler is None:
            raise urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, None)
        res = handler(req)
        if isinstance(res, Exception):
            raise res
        return res


def _json_bytes(obj: dict) -> bytes:
    import json

    return json.dumps(obj).encode("utf-8")


def _std_routes(
    *,
    private: bool = True,
    draft: bool = False,
    model_bytes: bytes = b"MODELDATA1234",
    meta_bytes: bytes = b'{"arch":"efficientnet_b0"}',
    model_redirect: str | None = None,
    assets_override: list | None = None,
):
    repo_url = "https://api.github.com/repos/Austin-Joshua/AgriFlux-Model-Assets"
    rel_url = f"{repo_url}/releases/tags/v1.0.0"
    m_url = f"{repo_url}/releases/assets/1"
    j_url = f"{repo_url}/releases/assets/2"
    assets = assets_override if assets_override is not None else [
        {"name": fm.MODEL_FILENAME, "url": m_url},
        {"name": fm.METADATA_FILENAME, "url": j_url},
    ]
    routes = {
        repo_url: lambda _r: _FakeResp(_json_bytes({"private": private})),
        rel_url: lambda _r: _FakeResp(_json_bytes({"tag_name": "v1.0.0", "draft": draft, "assets": assets})),
        j_url: lambda _r: _FakeResp(meta_bytes, headers={"Content-Length": str(len(meta_bytes))}),
    }
    if model_redirect:
        routes[m_url] = lambda _r: _FakeResp(b"", status=302, headers={"Location": model_redirect})
        routes[model_redirect] = lambda _r: _FakeResp(model_bytes, headers={"Content-Length": str(len(model_bytes))})
    else:
        routes[m_url] = lambda _r: _FakeResp(model_bytes, headers={"Content-Length": str(len(model_bytes))})
    return routes


def _run_fetch(monkeypatch, tmp_path: Path, routes: dict, *, model_sha: str, meta_sha: str, **kwargs):
    opener = _MockOpener(routes)
    monkeypatch.setattr(fm, "_build_opener", lambda: opener)
    res = fm.fetch_model_release(
        repo="Austin-Joshua/AgriFlux-Model-Assets",
        tag="v1.0.0",
        token="syn-read-only-pat-secret",
        expected_model_sha256=model_sha,
        expected_metadata_sha256=meta_sha,
        models_root=tmp_path,
        **kwargs,
    )
    return res, opener


def test_private_repo_http_200_atomic_activation(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"MODELDATA1234", b'{"arch":"efficientnet_b0"}'
    active, _ = _run_fetch(
        monkeypatch, tmp_path, _std_routes(model_bytes=m_bytes, meta_bytes=j_bytes),
        model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
    )
    assert active.is_file()
    assert active.read_bytes() == m_bytes
    assert (active.parent / fm.METADATA_FILENAME).read_bytes() == j_bytes


def test_public_repo_rejected(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"M", b"J"
    with pytest.raises(fm.FetchError, match="MUST be private"):
        _run_fetch(monkeypatch, tmp_path, _std_routes(private=False), model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes))


def test_draft_release_rejected(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"M", b"J"
    with pytest.raises(fm.FetchError, match="draft release"):
        _run_fetch(monkeypatch, tmp_path, _std_routes(draft=True), model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes))


def test_missing_assets_rejected(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"M", b"J"
    with pytest.raises(fm.FetchError, match="missing required asset"):
        _run_fetch(
            monkeypatch, tmp_path,
            _std_routes(assets_override=[{"name": fm.MODEL_FILENAME, "url": "https://api.github.com/x"}]),
            model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
        )


def test_wrong_model_and_metadata_sha_rejected_and_active_preserved(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"GOOD_MODEL", b'{"ok":true}'
    active, _ = _run_fetch(
        monkeypatch, tmp_path, _std_routes(model_bytes=m_bytes, meta_bytes=j_bytes),
        model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
    )
    with pytest.raises(fm.FetchError, match="SHA-256 verification failed"):
        _run_fetch(
            monkeypatch, tmp_path, _std_routes(model_bytes=b"BAD_MODEL", meta_bytes=j_bytes),
            model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
        )
    assert active.read_bytes() == m_bytes

    with pytest.raises(fm.FetchError, match="SHA-256 verification failed"):
        _run_fetch(
            monkeypatch, tmp_path, _std_routes(model_bytes=m_bytes, meta_bytes=b"BAD_META"),
            model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
        )
    assert (active.parent / fm.METADATA_FILENAME).read_bytes() == j_bytes


def test_http_302_strips_authorization_cross_host(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"SIGNED_MODEL", b'{"ok":true}'
    signed_url = "https://objects.githubusercontent.com/signed-blob-123"
    _, opener = _run_fetch(
        monkeypatch, tmp_path,
        _std_routes(model_bytes=m_bytes, meta_bytes=j_bytes, model_redirect=signed_url),
        model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
    )
    signed_call = [c for c in opener.calls if c[0] == signed_url]
    assert len(signed_call) == 1
    assert "Authorization" not in signed_call[0][1]
    assert "authorization" not in {k.lower() for k in signed_call[0][1]}


def test_non_https_redirect_rejected(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"M", b"J"
    with pytest.raises(fm.FetchError, match="non-HTTPS"):
        _run_fetch(
            monkeypatch, tmp_path,
            _std_routes(model_bytes=m_bytes, meta_bytes=j_bytes, model_redirect="http://evil.example/blob"),
            model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
        )


def test_truncated_and_oversized_download_rejected(monkeypatch, tmp_path: Path):
    repo_url = "https://api.github.com/repos/Austin-Joshua/AgriFlux-Model-Assets"
    m_url = f"{repo_url}/releases/assets/1"
    j_bytes = b'{"ok":true}'
    routes_trunc = _std_routes(meta_bytes=j_bytes)
    routes_trunc[m_url] = lambda _r: _FakeResp(b"abc", headers={"Content-Length": "100"})
    with pytest.raises(fm.FetchError, match="truncated"):
        _run_fetch(monkeypatch, tmp_path, routes_trunc, model_sha=_sha(b"abc"), meta_sha=_sha(j_bytes))

    with pytest.raises(fm.FetchError, match="maximum permitted size"):
        _run_fetch(
            monkeypatch, tmp_path, _std_routes(model_bytes=b"X" * 50, meta_bytes=j_bytes),
            model_sha=_sha(b"X" * 50), meta_sha=_sha(j_bytes), max_model_bytes=10,
        )


def test_invalid_token_401_and_missing_env(monkeypatch, tmp_path: Path, capsys):
    repo_url = "https://api.github.com/repos/Austin-Joshua/AgriFlux-Model-Assets"
    routes_401 = {repo_url: lambda _r: urllib.error.HTTPError(repo_url, 401, "Unauthorized", {}, None)}
    with pytest.raises(fm.FetchError, match="HTTP 401"):
        _run_fetch(monkeypatch, tmp_path, routes_401, model_sha="0" * 64, meta_sha="0" * 64)

    monkeypatch.delenv("GITHUB_MODEL_TOKEN", raising=False)
    monkeypatch.setenv("GITHUB_MODEL_REPO", "Austin-Joshua/AgriFlux-Model-Assets")
    monkeypatch.setenv("GITHUB_MODEL_RELEASE_TAG", "v1.0.0")
    monkeypatch.setenv("EXPECTED_MODEL_SHA256", "0" * 64)
    monkeypatch.setenv("EXPECTED_MODEL_METADATA_SHA256", "0" * 64)
    assert fm.main() == 1
    assert "syn-read-only-pat-secret" not in capsys.readouterr().err


def test_onnx_format_http_200_atomic_activation(monkeypatch, tmp_path: Path):
    m_bytes, j_bytes = b"ONNXDATA1234", b'{"serialization_format":"onnx"}'
    repo_url = "https://api.github.com/repos/Austin-Joshua/AgriFlux-Model-Assets"
    rel_url = f"{repo_url}/releases/tags/v1.0.0"
    m_url = f"{repo_url}/releases/assets/10"
    j_url = f"{repo_url}/releases/assets/11"
    routes = {
        repo_url: lambda _r: _FakeResp(_json_bytes({"private": True})),
        rel_url: lambda _r: _FakeResp(_json_bytes({
            "tag_name": "v1.0.0",
            "draft": False,
            "assets": [
                {"name": "disease_model.onnx", "url": m_url},
                {"name": "disease_model.onnx.json", "url": j_url},
            ],
        })),
        m_url: lambda _r: _FakeResp(m_bytes, headers={"Content-Length": str(len(m_bytes))}),
        j_url: lambda _r: _FakeResp(j_bytes, headers={"Content-Length": str(len(j_bytes))}),
    }
    active, _ = _run_fetch(
        monkeypatch, tmp_path, routes,
        model_sha=_sha(m_bytes), meta_sha=_sha(j_bytes),
        model_format="onnx",
    )
    assert active.name == "disease_model.onnx"
    assert active.read_bytes() == m_bytes
    assert (active.parent / "disease_model.onnx.json").read_bytes() == j_bytes


@pytest.mark.parametrize(
    "missing_var",
    [
        "GITHUB_MODEL_REPO",
        "GITHUB_MODEL_RELEASE_TAG",
        "GITHUB_MODEL_TOKEN",
        "EXPECTED_MODEL_SHA256",
        "EXPECTED_MODEL_METADATA_SHA256",
    ],
)
def test_main_rejects_each_missing_required_env_var(monkeypatch, capsys, missing_var: str):
    valid = {
        "GITHUB_MODEL_REPO": "Austin-Joshua/AgriFlux-Model-Assets",
        "GITHUB_MODEL_RELEASE_TAG": "efficientnet-b0-paddy-v1-onnx",
        "GITHUB_MODEL_TOKEN": "syn-read-only-pat-secret",
        "EXPECTED_MODEL_SHA256": "0" * 64,
        "EXPECTED_MODEL_METADATA_SHA256": "1" * 64,
    }
    for k, v in valid.items():
        if k == missing_var:
            monkeypatch.delenv(k, raising=False)
        else:
            monkeypatch.setenv(k, v)
    # Wrong legacy doc names must NOT silently satisfy GITHUB_MODEL_REPO / GITHUB_MODEL_RELEASE_TAG
    monkeypatch.setenv("MODEL_RELEASE_REPO", "Austin-Joshua/AgriFlux-Model-Assets")
    monkeypatch.setenv("MODEL_RELEASE_TAG", "efficientnet-b0-paddy-v1-onnx")

    assert fm.main() == 1
    err = capsys.readouterr().err
    assert f"Missing required environment variable: {missing_var}." in err
    assert "syn-read-only-pat-secret" not in err
