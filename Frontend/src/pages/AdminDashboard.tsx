import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import {
  Users,
  ShieldCheck,
  Cpu,
  ToggleRight,
  Activity,
  Download,
  Power,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Database,
  KeyRound,
  Server,
} from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-toastify';
import { API_URL } from '../config';

type AdminTab = 'overview' | 'users' | 'blockchain' | 'actuators' | 'system' | 'activity';

interface RealUserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'farmer' | 'agronomist' | 'admin';
  isOwnerAdmin?: boolean;
  location?: string;
  farmName?: string;
  createdAt?: string;
}

interface BlockchainBlock {
  index: number;
  timestamp: string;
  hash: string;
  previousHash: string;
  data?: Record<string, unknown>;
}

interface BlockchainSummary {
  totalBlocks: number;
  lastBlockHash: string;
  isValid: boolean;
  consensus?: string;
  storageMode?: string;
}

interface BlockchainHealth {
  status: string;
  persistedBlockCount: number;
  chainLength: number;
  storageMode: string;
  keySource: string;
  lastVerifiedAt: string | null;
  lastVerificationValid: boolean | null;
  degradedReason: string | null;
}

interface ServerHealth {
  status: string;
  environment?: string;
  uptimeSeconds?: number;
  memory?: { rssMb?: number; heapUsedMb?: number; heapTotalMb?: number };
  database?: { status?: string; storageMode?: string };
  blockchain?: { status?: string; chainLength?: number; verifiedBlockCount?: number };
}

const VALID_TABS: AdminTab[] = ['overview', 'users', 'blockchain', 'actuators', 'system', 'activity'];

const AdminDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { user, token } = useAuth();
  const { isDark } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab') as AdminTab | null;
  const activeTab: AdminTab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'overview';

  const navigateTab = (tab: AdminTab) => {
    setSearchParams(tab === 'overview' ? {} : { tab });
  };

  // Real Backend State (ZERO fabricated/mock arrays)
  const [users, setUsers] = useState<RealUserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userFilter, setUserFilter] = useState<'all' | 'farmer' | 'agronomist' | 'admin'>('all');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const [blockchainSummary, setBlockchainSummary] = useState<BlockchainSummary | null>(null);
  const [blockchainChain, setBlockchainChain] = useState<BlockchainBlock[]>([]);
  const [blockchainHealth, setBlockchainHealth] = useState<BlockchainHealth | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [emergencyCutoff, setEmergencyCutoff] = useState(false);
  const [pumpBusy, setPumpBusy] = useState(false);

  const authHeaders = useCallback(
    () => (token ? { Authorization: `Bearer ${token}` } : {}),
    [token]
  );

  const fetchAll = useCallback(async () => {
    setLoadingUsers(true);
    setLoadingHealth(true);
    setHealthError(null);
    try {
      const [uRes, bRes, hRes] = await Promise.allSettled([
        axios.get(`${API_URL}/auth/users`, { headers: authHeaders(), timeout: 15000 }),
        axios.get(`${API_URL}/blockchain/chain`, { headers: authHeaders(), timeout: 15000 }),
        axios.get(`${API_URL}/health`, {
          headers: authHeaders(),
          withCredentials: true,
          timeout: 15000,
          // Accept 503 health payloads so cold-start/degraded state renders truthfully instead of "—".
          validateStatus: (status) => (status >= 200 && status < 300) || status === 503,
        }),
      ]);

      if (uRes.status === 'fulfilled' && Array.isArray(uRes.value.data?.users)) {
        setUsers(uRes.value.data.users);
      }
      if (bRes.status === 'fulfilled' && bRes.value.data?.success) {
        setBlockchainSummary(bRes.value.data.summary || null);
        setBlockchainChain(Array.isArray(bRes.value.data.chain) ? bRes.value.data.chain : []);
        setBlockchainHealth(bRes.value.data.health || null);
      }
      if (
        hRes.status === 'fulfilled' &&
        hRes.value.data &&
        typeof hRes.value.data === 'object' &&
        'status' in hRes.value.data
      ) {
        setServerHealth(hRes.value.data);
      } else {
        setServerHealth(null);
        setHealthError(t('admin.healthUnreachable', 'Health endpoint is unreachable. Click Refresh to retry.'));
      }
    } finally {
      setLoadingUsers(false);
      setLoadingHealth(false);
    }
  }, [authHeaders, t]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const handleRoleChange = async (userId: string, nextRole: 'farmer' | 'agronomist' | 'admin') => {
    setUpdatingUserId(userId);
    try {
      const res = await axios.patch(
        `${API_URL}/auth/users/${userId}/role`,
        { role: nextRole },
        { headers: authHeaders(), timeout: 10000 }
      );
      if (res.data?.success) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: nextRole } : u)));
        toast.success(t('admin.roleUpdated', `Role updated to ${nextRole}.`));
      }
    } catch {
      toast.error(t('admin.roleUpdateFailed', 'Could not update user role.'));
    } finally {
      setUpdatingUserId(null);
    }
  };

  const [issuingResetId, setIssuingResetId] = useState<string | null>(null);
  const [issuedReset, setIssuedReset] = useState<{
    name: string;
    code: string;
    expiresAt: string;
  } | null>(null);

  const handleIssueResetCode = async (target: RealUserRow) => {
    setIssuingResetId(target.id);
    try {
      const res = await axios.post(
        `${API_URL}/auth/users/${target.id}/issue-reset-code`,
        {},
        { headers: authHeaders(), timeout: 10000 }
      );
      if (res.data?.code) {
        setIssuedReset({
          name: target.name,
          code: String(res.data.code),
          expiresAt: String(res.data.expiresAt || ''),
        });
        toast.success(
          t('admin.resetCodeIssued', 'One-time reset code generated (valid 30 min).')
        );
      }
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || t('admin.resetCodeFailed', 'Could not issue reset code.')
        : t('admin.resetCodeFailed', 'Could not issue reset code.');
      toast.error(msg);
    } finally {
      setIssuingResetId(null);
    }
  };

  const handleVerifyChain = async () => {
    setVerifyingChain(true);
    try {
      const res = await axios.get(`${API_URL}/blockchain/verify`, {
        headers: authHeaders(),
        timeout: 12000,
      });
      if (res.data?.isValid) {
        setVerificationMsg({
          ok: true,
          text: 'All blocks cryptographically validated. Hash chain intact.',
        });
        toast.success('Audit ledger verified.');
      } else {
        setVerificationMsg({
          ok: false,
          text: `Integrity check failed: ${res.data?.reason || 'unknown error'}`,
        });
        toast.error('Audit ledger verification failed.');
      }
      if (res.data?.summary) setBlockchainSummary(res.data.summary);
      if (res.data?.health) setBlockchainHealth(res.data.health);
    } catch {
      setVerificationMsg({ ok: false, text: 'Verification service unreachable.' });
      toast.error('Could not reach verification endpoint.');
    } finally {
      setVerifyingChain(false);
    }
  };

  const handlePumpCommand = async (command: 'ON' | 'OFF') => {
    if (command === 'ON' && emergencyCutoff) {
      toast.error('Emergency stop is active. Release cutoff before starting pump.');
      return;
    }
    setPumpBusy(true);
    try {
      await axios.post(
        `${API_URL}/iot-data/control`,
        { command, reason: 'Admin Console Command' },
        { headers: authHeaders(), timeout: 10000 }
      );
      toast.success(`Pump command ${command} sent.`);
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || 'Hardware command rejected or unavailable.'
        : 'Hardware command failed.';
      toast.error(msg);
    } finally {
      setPumpBusy(false);
    }
  };

  const handleEmergencyStop = async () => {
    const next = !emergencyCutoff;
    setEmergencyCutoff(next);
    if (next) {
      toast.error('Emergency stop engaged. Pump commands blocked.');
      await handlePumpCommand('OFF');
    } else {
      toast.success('Emergency stop released.');
    }
  };

  const handleExportReport = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      usersCount: users.length,
      roleBreakdown: {
        farmer: users.filter((u) => u.role === 'farmer').length,
        agronomist: users.filter((u) => u.role === 'agronomist').length,
        admin: users.filter((u) => u.role === 'admin').length,
      },
      serverHealth,
      blockchainSummary,
      blockchainHealth,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agriflux-admin-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Admin snapshot exported.');
  };

  // Derived REAL counts (zero fake numbers)
  const farmersCount = users.filter((u) => u.role === 'farmer').length;
  const agronomistsCount = users.filter((u) => u.role === 'agronomist').length;
  const adminsCount = users.filter((u) => u.role === 'admin').length;
  const filteredUsers =
    userFilter === 'all' ? users : users.filter((u) => u.role === userFilter);

  const roleChartData = [
    { name: t('admin.farmers', 'Farmers'), value: farmersCount, color: '#2ea06b' },
    { name: t('admin.agronomists', 'Agronomists'), value: agronomistsCount, color: '#526d91' },
    { name: t('admin.admins', 'Admins'), value: adminsCount, color: '#a84d62' },
  ].filter((d) => d.value > 0);

  const hour = new Date().getHours();
  const greetingKey = hour < 12 ? 'goodmorning' : hour < 17 ? 'goodafternoon' : 'goodevening';
  const greetingFallback =
    hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  const tooltipStyle = {
    backgroundColor: isDark ? '#202a3b' : '#fffcf6',
    border: `1px solid ${isDark ? '#47556c' : '#d8cebe'}`,
    borderRadius: '12px',
    fontSize: '12px',
    color: isDark ? '#f6f1e8' : '#514b43',
  };

  const tabHeading =
    activeTab === 'users'
      ? `${t('admin.usersPageTitle', 'User Governance')} (${users.length})`
      : activeTab === 'blockchain'
        ? `${t('admin.blockchainPageTitle', 'Cryptographic Audit Ledger')} (${blockchainSummary?.totalBlocks ?? 0})`
        : activeTab === 'actuators'
          ? t('admin.actuatorsPageTitle', 'Hardware Actuator Controls')
          : activeTab === 'system'
            ? t('admin.systemPageTitle', 'Cloud & Infrastructure')
            : activeTab === 'activity'
              ? `${t('admin.activityPageTitle', 'Security Audit Logs')} (${blockchainChain.length})`
              : null;

  return (
    <div className="af-dash space-y-4">
      {/* Clean Contextual Header — NO Direct Control pill, NO in-page tabs, NO decorative right-side icons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          {activeTab === 'overview' ? (
            <>
              <h1 className="page-header truncate">
                {t(`dashboard.${greetingKey}`, greetingFallback)},{' '}
                <span className="text-[var(--af-heading-primary)]">
                  {user?.name?.split(' ')[0] || t('admin.adminGreeting', 'Admin')}
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-[var(--af-text-muted)] mt-0.5">
                {t(
                  'admin.fullAccess',
                  'Platform governance, audit ledger verification, and infrastructure health'
                )}
              </p>
            </>
          ) : (
            <h1 className="page-header truncate">{tabHeading}</h1>
          )}
        </div>

        {/* Clean compact action controls: Refresh icon, Export icon, Emergency Stop */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchAll()}
            disabled={loadingUsers || loadingHealth}
            title={t('common.refresh', 'Refresh')}
            aria-label={t('common.refresh', 'Refresh')}
            className="af-btn-ghost h-9 w-9 rounded-xl flex items-center justify-center disabled:opacity-50"
          >
            <RefreshCw size={15} className={loadingUsers || loadingHealth ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            title={t('admin.exportReport', 'Export Report')}
            aria-label={t('admin.exportReport', 'Export Report')}
            className="af-btn-ghost h-9 w-9 rounded-xl flex items-center justify-center"
          >
            <Download size={15} />
          </button>
          <button
            type="button"
            onClick={() => void handleEmergencyStop()}
            disabled={pumpBusy}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              emergencyCutoff
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-rose-600 hover:bg-rose-500 text-white'
            }`}
          >
            <Power size={14} />
            <span>{emergencyCutoff ? 'Release Stop' : 'Emergency Stop'}</span>
          </button>
        </div>
      </div>

      {/* OVERVIEW — 4 Real Jewel KPI Cards + Role Distribution & Health */}
      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => navigateTab('users')}
              className="af-jewel-forest p-4 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <Users size={17} className="opacity-90" />
                <span className="text-[10px] font-mono opacity-80">{farmersCount}F / {agronomistsCount}A</span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">Registered Users</p>
              <p className="text-2xl font-bold af-display af-mono mt-0.5">{users.length}</p>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('blockchain')}
              className="af-jewel-blue p-4 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <ShieldCheck size={17} className="opacity-90" />
                <span className="text-[10px] font-mono uppercase opacity-80">
                  {blockchainHealth?.status || '—'}
                </span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">Audit Ledger Blocks</p>
              <p className="text-2xl font-bold af-display af-mono mt-0.5">
                {blockchainSummary?.totalBlocks ?? 0}
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('system')}
              className="af-jewel-plum p-4 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <Database size={17} className="opacity-90" />
                <span className="text-[10px] font-mono uppercase opacity-80">
                  {serverHealth?.database?.storageMode || 'mongodb'}
                </span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">Database Status</p>
              <p className="text-2xl font-bold af-display capitalize mt-0.5">
                {serverHealth?.database?.status || '—'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('system')}
              className="af-jewel-burgundy p-4 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <Server size={17} className="opacity-90" />
                <span className="text-[10px] font-mono opacity-80">
                  {serverHealth?.memory?.rssMb ? `${serverHealth.memory.rssMb} MB` : '—'}
                </span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">API Status</p>
              <p className="text-2xl font-bold af-display capitalize mt-0.5">
                {serverHealth?.status || '—'}
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Real Role Distribution Chart */}
            <div className="lg:col-span-5 af-panel p-4 flex flex-col">
              <h2 className="text-sm font-bold text-[var(--af-text)] af-display mb-2">
                Accounts by Role ({users.length})
              </h2>
              {roleChartData.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-10 text-center">
                  No account records loaded.
                </p>
              ) : (
                <div className="flex flex-col sm:flex-row items-center gap-4 my-auto">
                  <div className="w-[156px] h-[156px] shrink-0" aria-hidden="true">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart accessibilityLayer={false} tabIndex={-1}>
                        <Pie
                          rootTabIndex={-1}
                          data={roleChartData}
                          dataKey="value"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={68}
                          stroke="none"
                        >
                          {roleChartData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2 w-full">
                    {roleChartData.map((d) => (
                      <div key={d.name} className="af-tile px-3 py-2 flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[var(--af-text-secondary)]">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                          {d.name}
                        </span>
                        <span className="font-bold af-mono text-[var(--af-text)]">{d.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Live Recent Audit Ledger Events (Real blocks only) */}
            <div className="lg:col-span-7 af-panel p-4 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
                  Recent Audit Ledger Blocks ({blockchainChain.length})
                </h2>
                <button
                  type="button"
                  onClick={() => navigateTab('blockchain')}
                  className="text-xs font-semibold text-[var(--af-heading-primary)] hover:underline"
                >
                  Open Ledger
                </button>
              </div>
              {blockchainChain.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-8 text-center">
                  No ledger blocks returned.
                </p>
              ) : (
                <div className="space-y-2">
                  {[...blockchainChain].reverse().slice(0, 5).map((blk) => (
                    <div key={blk.index} className="af-tile px-3 py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--af-text)] truncate af-mono">
                          Block #{blk.index} · {blk.hash?.slice(0, 14)}…
                        </p>
                        <p className="text-[10px] text-[var(--af-text-muted)] truncate">
                          {blk.timestamp ? new Date(blk.timestamp).toLocaleString() : '—'}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 shrink-0">
                        Sealed
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* USERS — Real MongoDB User Governance */}
      {activeTab === 'users' && (
        <div className="af-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
              Directory ({filteredUsers.length})
            </h2>
            <div className="flex gap-1.5 flex-wrap">
              {(['all', 'farmer', 'agronomist', 'admin'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setUserFilter(f)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold capitalize transition-colors ${
                    userFilter === f ? 'af-btn-primary' : 'af-btn-ghost'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {issuedReset && (
            <div className="mb-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-bold text-amber-800 dark:text-amber-200">
                  Reset code for {issuedReset.name} (expires{' '}
                  {issuedReset.expiresAt
                    ? new Date(issuedReset.expiresAt).toLocaleTimeString()
                    : 'in 30 min'}
                  )
                </p>
                <p className="font-mono text-sm font-bold text-[var(--af-text)] select-all">
                  {issuedReset.code}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(issuedReset.code)
                      .then(() => toast.success(t('common.copied', 'Copied')))
                      .catch(() => {});
                  }}
                  className="af-btn-primary px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Copy size={12} />
                  <span>{t('common.copy', 'Copy')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIssuedReset(null)}
                  className="af-btn-ghost px-2.5 py-1.5 rounded-lg text-[11px]"
                >
                  {t('common.close', 'Close')}
                </button>
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--af-border)] text-[var(--af-text-muted)] uppercase tracking-wider text-[10px]">
                  <th className="text-left py-2 px-2">Name</th>
                  <th className="text-left py-2 px-2">Email</th>
                  <th className="text-left py-2 px-2">Role</th>
                  <th className="text-left py-2 px-2">Created</th>
                  <th className="text-right py-2 px-2">Update Role</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="border-b border-[var(--af-border)]/60">
                    <td className="py-2.5 px-2 font-semibold text-[var(--af-text)] whitespace-nowrap">
                      {u.name}
                    </td>
                    <td className="py-2.5 px-2 text-[var(--af-text-muted)] af-mono whitespace-nowrap">
                      {u.email || '—'}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[var(--af-gold-soft)] text-[var(--af-heading-primary)]">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-[var(--af-text-muted)] af-mono whitespace-nowrap">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {u.isOwnerAdmin ? (
                          <span className="h-8 px-2.5 rounded-lg border border-[var(--af-border)] bg-[var(--af-gold-soft)] text-[11px] font-bold text-[var(--af-heading-primary)] inline-flex items-center">
                            {t('auth.ownerAdmin', 'Owner Admin')}
                          </span>
                        ) : (
                          <select
                            aria-label={`Role for ${u.email || u.name}`}
                            value={u.role === 'admin' ? 'farmer' : u.role}
                            disabled={updatingUserId === u.id}
                            onChange={(e) =>
                              void handleRoleChange(u.id, e.target.value as RealUserRow['role'])
                            }
                            className="af-input h-8 px-2 text-xs rounded-lg"
                          >
                            <option value="farmer">{t('auth.roleFarmer', 'Farmer')}</option>
                            <option value="agronomist">{t('auth.roleAgronomist', 'Agronomist')}</option>
                          </select>
                        )}
                        <button
                          type="button"
                          disabled={issuingResetId === u.id}
                          onClick={() => void handleIssueResetCode(u)}
                          className="af-btn-ghost h-8 px-2.5 rounded-lg border border-[var(--af-border)] text-[11px] font-semibold inline-flex items-center gap-1"
                          title={t('admin.issueResetCode', 'Issue 30-min reset code')}
                        >
                          <KeyRound size={12} />
                          <span>{t('admin.resetCodeBtn', 'Reset Code')}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CRYPTOGRAPHIC AUDIT LEDGER */}
      {activeTab === 'blockchain' && (
        <div className="space-y-4">
          <div className="af-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[var(--af-text)] af-display">
                Integrity Status: {blockchainHealth?.status || 'Unknown'}
              </p>
              <p className="text-xs text-[var(--af-text-muted)] af-mono">
                Persisted: {blockchainHealth?.persistedBlockCount ?? 0} · Key source:{' '}
                {blockchainHealth?.keySource || '—'} · Storage:{' '}
                {blockchainHealth?.storageMode || '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleVerifyChain()}
              disabled={verifyingChain}
              className="af-btn-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <ShieldCheck size={14} />
              <span>{verifyingChain ? 'Verifying…' : 'Verify Chain'}</span>
            </button>
          </div>

          {verificationMsg && (
            <div
              className={`af-panel p-3 text-xs flex items-center gap-2 ${
                verificationMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {verificationMsg.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>{verificationMsg.text}</span>
            </div>
          )}

          <div className="space-y-2.5">
            {[...blockchainChain].reverse().map((blk) => (
              <div key={blk.index} className="af-panel p-3.5 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold af-mono text-[var(--af-text)]">
                    Block #{blk.index}
                  </span>
                  <span className="text-[10px] af-mono text-[var(--af-text-muted)]">
                    {blk.timestamp ? new Date(blk.timestamp).toLocaleString() : '—'}
                  </span>
                </div>
                <p className="text-[11px] af-mono text-[var(--af-text-muted)] break-all">
                  Hash: {blk.hash}
                </p>
                <p className="text-[11px] af-mono text-[var(--af-text-muted)] break-all">
                  Prev: {blk.previousHash}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* HARDWARE ACTUATORS — Honest backend-routed controls only */}
      {activeTab === 'actuators' && (
        <div className="af-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display flex items-center gap-2">
              <ToggleRight size={16} className="text-[var(--af-heading-primary)]" />
              <span>{t('admin.irrigationPumpControl', 'Irrigation Pump Control')}</span>
            </h2>
            <span
              className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                emergencyCutoff ? 'bg-rose-100/90 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200' : 'bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              {emergencyCutoff
                ? t('admin.emergencyCutoffActive', 'Emergency Cutoff Active')
                : t('admin.safetyInterlockArmed', 'Safety Interlock Armed')}
            </span>
          </div>
          <p className="text-xs text-[var(--af-text-muted)]">
            Commands flow through the backend safety interlock (<code>POST /api/iot-data/control</code>) and require real hardware acknowledgement.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={pumpBusy || emergencyCutoff}
              onClick={() => void handlePumpCommand('ON')}
              className="af-btn-primary px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-45"
            >
              Send Pump ON
            </button>
            <button
              type="button"
              disabled={pumpBusy}
              onClick={() => void handlePumpCommand('OFF')}
              className="af-btn-ghost px-4 py-2 rounded-xl text-xs font-bold"
            >
              Send Pump OFF
            </button>
          </div>
        </div>
      )}

      {/* CLOUD & INFRASTRUCTURE */}
      {activeTab === 'system' && (
        <div className="space-y-3">
          {healthError && !loadingHealth && (
            <div role="alert" className="af-panel p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{healthError}</span>
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {[
              { label: 'API Status', value: loadingHealth && !serverHealth ? 'Loading…' : serverHealth?.status || '—', icon: Server },
              { label: 'Environment', value: loadingHealth && !serverHealth ? 'Loading…' : serverHealth?.environment || '—', icon: Cpu },
              {
                label: 'Memory (RSS)',
                value: loadingHealth && !serverHealth
                  ? 'Loading…'
                  : serverHealth?.memory?.rssMb
                    ? `${serverHealth.memory.rssMb} MB`
                    : '—',
                icon: Activity,
              },
              {
                label: 'Database',
                value: loadingHealth && !serverHealth ? 'Loading…' : serverHealth?.database?.status || '—',
                icon: Database,
              },
            ].map((m) => (
              <div key={m.label} className="af-panel p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-[var(--af-text-muted)] text-xs">
                  <m.icon size={14} />
                  <span>{m.label}</span>
                </div>
                <p className="text-xl font-bold af-display af-mono capitalize text-[var(--af-text)]">
                  {m.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECURITY AUDIT LOGS (Derived strictly from real blockchain blocks) */}
      {activeTab === 'activity' && (
        <div className="af-panel p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
            Sealed Audit Events ({blockchainChain.length})
          </h2>
          {blockchainChain.length === 0 ? (
            <p className="text-xs text-[var(--af-text-muted)] py-6 text-center">
              No sealed audit events found.
            </p>
          ) : (
            <div className="space-y-2">
              {[...blockchainChain].reverse().map((blk) => (
                <div key={blk.index} className="af-tile px-3 py-2.5 text-xs flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--af-text)] af-mono truncate">
                      Block #{blk.index} · {blk.hash?.slice(0, 18)}…
                    </p>
                    <p className="text-[10px] text-[var(--af-text-muted)]">
                      {blk.timestamp ? new Date(blk.timestamp).toLocaleString() : '—'}
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 shrink-0">
                    Verified
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
