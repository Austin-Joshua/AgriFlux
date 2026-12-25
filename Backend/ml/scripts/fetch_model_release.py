"""
AgriFlux Private GitHub Release Model Fetcher
---------------------------------------------
Downloads disease_model.safetensors and disease_model.safetensors.json from an
EXACT release tag in a SEPARATE PRIVATE GitHub repository, verifies both
SHA-256 digests while streaming to disk, and atomically switches an active
version symlink (/models/current -> /models/versions/<safe-tag>).

Uses Python stdlib only (zero extra runtime dependencies).
Never logs tokens, Authorization headers, or signed redirect URLs.
Never falls back to legacy .pt pickle checkpoints.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_MODEL_FILENAME = "disease_model.safetensors"
DEFAULT_METADATA_FILENAME = "disease_model.safetensors.json"
FORMAT_FILENAMES = {
    "safetensors": ("disease_model.safetensors", "disease_model.safetensors.json"),
    "onnx": ("disease_model.onnx", "disease_model.onnx.json"),
}
MODEL_FILENAME = DEFAULT_MODEL_FILENAME
METADATA_FILENAME = DEFAULT_METADATA_FILENAME
EXPECTED_FILENAMES = (MODEL_FILENAME, METADATA_FILENAME)

DEFAULT_API_BASE = "https://api.github.com"
DEFAULT_MODELS_ROOT = Path("/models")
DEFAULT_MAX_MODEL_BYTES = 100 * 1024 * 1024  # 100 MiB
DEFAULT_MAX_METADATA_BYTES = 1 * 1024 * 1024  # 1 MiB
CHUNK_SIZE = 256 * 1024  # 256 KiB streaming chunks (low RAM for 512 MB tier)

_SHA256_RE = re.compile(r"^[0-9A-Fa-f]{64}$")
_SAFE_TAG_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_SAFE_REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


class FetchError(RuntimeError):
    """Sanitized failure safe to print without leaking secrets or URLs."""


def _require_env(name: str) -> str:
    val = os.getenv(name, "").strip()
    if not val:
        raise FetchError(f"Missing required environment variable: {name}.")
    return val


def _validate_sha256(name: str, value: str) -> str:
    clean = value.strip().upper()
    if not _SHA256_RE.match(clean):
        raise FetchError(f"Invalid SHA-256 format for {name}.")
    return clean


def _validate_https_url(url: str, *, allow_http_for_tests: bool = False) -> urllib.parse.SplitResult:
    parsed = urllib.parse.urlsplit(url)
    allowed_schemes = ("https", "http") if allow_http_for_tests else ("https",)
    if parsed.scheme.lower() not in allowed_schemes or not parsed.netloc:
        raise FetchError("Refusing non-HTTPS or malformed download URL.")
    return parsed


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Disable automatic redirects so we enforce HTTPS and strip Auth cross-host."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
        return None


def _build_opener() -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(_NoRedirectHandler())


def _api_get_json(
    url: str,
    token: str,
    opener: urllib.request.OpenerDirector,
    timeout: float = 30.0,
    allow_http_for_tests: bool = False,
) -> dict[str, Any]:
    _validate_https_url(url, allow_http_for_tests=allow_http_for_tests)
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "agriflux-ml-model-fetcher/1.0",
        },
        method="GET",
    )
    try:
        with opener.open(req, timeout=timeout) as resp:
            status = getattr(resp, "status", 200)
            if status != 200:
                raise FetchError(f"GitHub API returned unexpected HTTP {status}.")
            raw = resp.read()
    except urllib.error.HTTPError as exc:
        raise FetchError(f"GitHub API request failed with HTTP {exc.code}.") from None
    except urllib.error.URLError:
        raise FetchError("GitHub API connection failed.") from None

    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise FetchError("GitHub API returned invalid JSON.") from exc
    if not isinstance(data, dict):
        raise FetchError("GitHub API returned unexpected JSON shape.")
    return data


def _stream_download_and_verify(
    asset_url: str,
    token: str,
    dest_path: Path,
    expected_sha256: str,
    max_bytes: int,
    opener: urllib.request.OpenerDirector,
    timeout: float = 60.0,
    allow_http_for_tests: bool = False,
    max_redirects: int = 3,
) -> int:
    orig_parsed = _validate_https_url(asset_url, allow_http_for_tests=allow_http_for_tests)
    orig_host = orig_parsed.netloc.lower()
    current_url = asset_url
    send_auth = True

    for _ in range(max_redirects + 1):
        cur_parsed = _validate_https_url(current_url, allow_http_for_tests=allow_http_for_tests)
        if cur_parsed.netloc.lower() != orig_host:
            send_auth = False

        headers = {
            "Accept": "application/octet-stream",
            "User-Agent": "agriflux-ml-model-fetcher/1.0",
        }
        if send_auth:
            headers["Authorization"] = f"Bearer {token}"

        req = urllib.request.Request(current_url, headers=headers, method="GET")
        try:
            with opener.open(req, timeout=timeout) as resp:
                status = getattr(resp, "status", 200)
                if status in (301, 302, 303, 307, 308):
                    location = resp.headers.get("Location", "").strip()
                    if not location:
                        raise FetchError("Redirect response missing Location header.")
                    _validate_https_url(location, allow_http_for_tests=allow_http_for_tests)
                    current_url = location
                    continue
                if status != 200:
                    raise FetchError(f"Asset download failed with HTTP {status}.")

                content_length = resp.headers.get("Content-Length")
                expected_len: int | None = None
                if content_length is not None and content_length.strip().isdigit():
                    expected_len = int(content_length.strip())
                    if expected_len > max_bytes:
                        raise FetchError("Asset exceeds maximum permitted size.")

                hasher = hashlib.sha256()
                total = 0
                with dest_path.open("wb") as out:
                    while True:
                        chunk = resp.read(CHUNK_SIZE)
                        if not chunk:
                            break
                        total += len(chunk)
                        if total > max_bytes:
                            raise FetchError("Asset download exceeded maximum permitted size.")
                        out.write(chunk)
                        hasher.update(chunk)

                if total == 0:
                    raise FetchError("Downloaded asset is empty.")
                if expected_len is not None and total != expected_len:
                    raise FetchError("Downloaded asset appears truncated (Content-Length mismatch).")

                actual_sha = hasher.hexdigest().upper()
                if not hmac.compare_digest(actual_sha, expected_sha256.upper()):
                    raise FetchError("Downloaded asset SHA-256 verification failed.")
                return total
        except urllib.error.HTTPError as exc:
            if exc.code in (301, 302, 303, 307, 308):
                location = (exc.headers.get("Location", "") if exc.headers else "").strip()
                if not location:
                    raise FetchError("Redirect response missing Location header.") from None
                _validate_https_url(location, allow_http_for_tests=allow_http_for_tests)
                current_url = location
                continue
            raise FetchError(f"Asset download failed with HTTP {exc.code}.") from None
        except urllib.error.URLError:
            raise FetchError("Asset download connection failed.") from None

    raise FetchError("Too many redirects while downloading model asset.")


def _find_exact_assets(
    release_data: dict[str, Any],
    expected_filenames: tuple[str, str] = EXPECTED_FILENAMES,
) -> dict[str, str]:
    assets = release_data.get("assets")
    if not isinstance(assets, list):
        raise FetchError("Release metadata missing assets list.")

    found: dict[str, str] = {}
    for item in assets:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        url = item.get("url")
        if name in expected_filenames:
            if name in found:
                raise FetchError(f"Duplicate release asset found: {name}.")
            if not isinstance(url, str) or not url.strip():
                raise FetchError(f"Release asset missing download URL: {name}.")
            found[name] = url.strip()

    missing = [n for n in expected_filenames if n not in found]
    if missing:
        raise FetchError(f"Release missing required asset(s): {', '.join(missing)}.")
    return found


def _atomic_activate_version(models_root: Path, version_dir: Path) -> Path:
    """Atomically swap models_root/current symlink to point to version_dir."""
    current_link = models_root / "current"
    tmp_link = models_root / ".current.tmp"
    if tmp_link.exists() or tmp_link.is_symlink():
        tmp_link.unlink()

    if os.name != "nt":
        os.symlink(str(version_dir), str(tmp_link))
        os.replace(str(tmp_link), str(current_link))
    else:
        # Windows fallback for local unit tests without symlink privilege
        if current_link.is_symlink():
            current_link.unlink()
        elif current_link.is_dir():
            shutil.rmtree(current_link)
        shutil.copytree(version_dir, current_link)

    return current_link


def fetch_model_release(
    *,
    repo: str,
    tag: str,
    token: str,
    expected_model_sha256: str,
    expected_metadata_sha256: str,
    models_root: Path = DEFAULT_MODELS_ROOT,
    api_base: str = DEFAULT_API_BASE,
    max_model_bytes: int = DEFAULT_MAX_MODEL_BYTES,
    max_metadata_bytes: int = DEFAULT_MAX_METADATA_BYTES,
    allow_http_for_tests: bool = False,
    model_format: str = "safetensors",
) -> Path:
    fmt = model_format.strip().lower()
    if fmt not in FORMAT_FILENAMES:
        raise FetchError(f"Unsupported model format '{model_format}'. Allowed: {sorted(FORMAT_FILENAMES)}.")
    model_filename, metadata_filename = FORMAT_FILENAMES[fmt]
    expected_filenames = (model_filename, metadata_filename)
    if not _SAFE_REPO_RE.match(repo):
        raise FetchError("Invalid GITHUB_MODEL_REPO format. Expected owner/repository.")
    if not _SAFE_TAG_RE.match(tag):
        raise FetchError("Invalid GITHUB_MODEL_RELEASE_TAG format.")
    if not token.strip():
        raise FetchError("GITHUB_MODEL_TOKEN must be non-empty.")

    model_sha = _validate_sha256("EXPECTED_MODEL_SHA256", expected_model_sha256)
    meta_sha = _validate_sha256("EXPECTED_MODEL_METADATA_SHA256", expected_metadata_sha256)

    api_base_clean = api_base.rstrip("/")
    _validate_https_url(api_base_clean, allow_http_for_tests=allow_http_for_tests)
    opener = _build_opener()

    # 1. Verify repository exists AND is PRIVATE (fail closed if public).
    repo_info = _api_get_json(
        f"{api_base_clean}/repos/{repo}",
        token,
        opener,
        allow_http_for_tests=allow_http_for_tests,
    )
    if repo_info.get("private") is not True:
        raise FetchError("Model repository MUST be private. Refusing to fetch from a public repository.")

    # 2. Fetch exact release tag (never 'latest').
    encoded_tag = urllib.parse.quote(tag, safe="")
    release_info = _api_get_json(
        f"{api_base_clean}/repos/{repo}/releases/tags/{encoded_tag}",
        token,
        opener,
        allow_http_for_tests=allow_http_for_tests,
    )
    if release_info.get("draft") is True:
        raise FetchError("Refusing to fetch from a draft release.")
    if release_info.get("tag_name") not in (None, tag):
        raise FetchError("Release tag mismatch.")

    # 3. Locate exact required model + metadata assets.
    assets = _find_exact_assets(release_info, expected_filenames)

    # 4. Stage both files in an isolated version directory before activating.
    versions_dir = models_root / "versions"
    staging_dir = versions_dir / f".staging-{tag}-{os.getpid()}"
    final_dir = versions_dir / tag
    versions_dir.mkdir(parents=True, exist_ok=True)

    if staging_dir.exists():
        shutil.rmtree(staging_dir)
    staging_dir.mkdir(parents=True, exist_ok=True)

    try:
        _stream_download_and_verify(
            assets[model_filename],
            token,
            staging_dir / model_filename,
            model_sha,
            max_model_bytes,
            opener,
            allow_http_for_tests=allow_http_for_tests,
        )
        _stream_download_and_verify(
            assets[metadata_filename],
            token,
            staging_dir / metadata_filename,
            meta_sha,
            max_metadata_bytes,
            opener,
            allow_http_for_tests=allow_http_for_tests,
        )

        if final_dir.exists():
            shutil.rmtree(final_dir)
        os.replace(staging_dir, final_dir)

        active_link = _atomic_activate_version(models_root, final_dir)
        return active_link / model_filename
    except Exception:
        if staging_dir.exists():
            shutil.rmtree(staging_dir, ignore_errors=True)
        raise


def main() -> int:
    try:
        repo = _require_env("GITHUB_MODEL_REPO")
        tag = _require_env("GITHUB_MODEL_RELEASE_TAG")
        token = _require_env("GITHUB_MODEL_TOKEN")
        model_sha = _require_env("EXPECTED_MODEL_SHA256")
        meta_sha = _require_env("EXPECTED_MODEL_METADATA_SHA256")
        models_root = Path(os.getenv("MODELS_ROOT", str(DEFAULT_MODELS_ROOT)))
        model_format = os.getenv("MODEL_FORMAT", "safetensors").strip().lower()

        active_path = fetch_model_release(
            repo=repo,
            tag=tag,
            token=token,
            expected_model_sha256=model_sha,
            expected_metadata_sha256=meta_sha,
            models_root=models_root,
            model_format=model_format,
        )
        print(f"Model release verified and activated at {active_path}")
        return 0
    except FetchError as exc:
        print(f"Model fetch failed: {exc}", file=sys.stderr)
        return 1
    except Exception:
        print("Model fetch failed due to an unexpected internal error.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
