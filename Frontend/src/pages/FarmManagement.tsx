import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  MapPin,
  Plus,
  Cpu,
  KeyRound,
  ShieldAlert,
  Copy,
  Check,
  Edit3,
  Layers,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Sprout,
  Search,
} from 'lucide-react';
import { API_URL } from '../config';
import { getFriendlyApiError } from '../utils/apiError';
import { invalidateFieldSelectorCache, type FarmSummary, type FieldSummary } from '../components/FieldSelector';
import {
  getAllStateNames,
  getDistrictsForState,
  resolveCanonicalDistrict,
} from '../data/indiaLocations';
import { GeoJsonPolygon, hectaresToAcres, validateFieldBoundary } from '../utils/geo';
import { localizeCrop, localizePlace } from '../utils/marketLocale';
import { formatLocalizedDate } from '../utils/localeFormat';
import SearchableSelect from '../components/farm/SearchableSelect';
import FarmLocationMapPicker from '../components/farm/FarmLocationMapPicker';
import FieldBoundaryMapEditor from '../components/farm/FieldBoundaryMapEditor';
import { getInMemoryToken } from '../lib/authToken';

interface DeviceItem {
  _id?: string;
  id?: string;
  deviceId: string;
  farmId: string;
  fieldId: string;
  deviceType: string;
  supportedSensors: string[];
  status: 'active' | 'offline' | 'revoked';
  lastSeenAt?: string;
  tokenRotatedAt?: string;
  revokedAt?: string;
}

type FarmWithMeta = FarmSummary & {
  metadata?: {
    state?: string;
    district?: string;
    village?: string;
    addressDetails?: string;
  };
};

type FieldWithMeta = FieldSummary & {
  metadata?: { notes?: string };
};

const COMMON_CROPS = [
  'Rice',
  'Wheat',
  'Sugarcane',
  'Cotton',
  'Maize',
  'Groundnut',
  'Banana',
  'Turmeric',
  'Millet (Ragi / Bajra)',
  'Pulses (Black Gram / Green Gram)',
  'Soybean',
  'Mustard',
  'Tomato',
  'Onion',
  'Chilli',
  'Other',
];

const GROWTH_STAGES = [
  'Land preparation / Sowing',
  'Seedling / Nursery',
  'Vegetative growth',
  'Flowering',
  'Grain filling / Fruiting',
  'Harvest ready',
];

const SEASONS = ['Kharif', 'Rabi', 'Zaid / Summer', 'Kuruvai', 'Samba', 'Thaladi', 'Navarai', 'Year-round'];

const WIZARD_STEPS = [
  { num: 1, title: 'Farm Info' },
  { num: 2, title: 'Farm Location' },
  { num: 3, title: 'Field Info' },
  { num: 4, title: 'Field Boundary' },
  { num: 5, title: 'Review & Save' },
];

const ALL_STATES = getAllStateNames();

const FarmManagement: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [farms, setFarms] = useState<FarmWithMeta[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [fields, setFields] = useState<FieldWithMeta[]>([]);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // One-time device token banner (never persisted)
  const [oneTimeToken, setOneTimeToken] = useState<{ deviceId: string; token: string } | null>(
    null
  );
  const [copied, setCopied] = useState(false);

  // Guided 5-step wizard for adding a new farm + optional first field
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [farmName, setFarmName] = useState('');
  const [farmState, setFarmState] = useState('');
  const [farmDistrict, setFarmDistrict] = useState('');
  const [farmVillage, setFarmVillage] = useState('');
  const [farmAddress, setFarmAddress] = useState('');
  const [farmCoords, setFarmCoords] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const [addFirstField, setAddFirstField] = useState(true);
  const [fieldName, setFieldName] = useState('');
  const [cropType, setCropType] = useState('');
  const [cropStage, setCropStage] = useState('');
  const [season, setSeason] = useState('');
  const [fieldNotes, setFieldNotes] = useState('');
  const [fieldBoundary, setFieldBoundary] = useState<GeoJsonPolygon | null>(null);
  const [fieldAreaHa, setFieldAreaHa] = useState<number | null>(null);
  const [manualAreaHa, setManualAreaHa] = useState('');

  // Standalone Edit Farm modal/panel
  const [editingFarm, setEditingFarm] = useState<FarmWithMeta | null>(null);
  // Standalone Add / Edit Field panel
  const [fieldPanelOpen, setFieldPanelOpen] = useState(false);
  const [editingField, setEditingField] = useState<FieldWithMeta | null>(null);

  // Device form
  const [showDeviceForm, setShowDeviceForm] = useState(false);
  const [deviceForm, setDeviceForm] = useState({
    deviceId: '',
    fieldId: '',
    deviceType: 'esp32_soil_node',
  });

  const districtOptions = useMemo(() => getDistrictsForState(farmState), [farmState]);

  const authHeaders = () => ({
    Authorization: `Bearer ${getInMemoryToken() || ''}`,
  });

  const loadFarms = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${API_URL}/farms`, { headers: authHeaders(), timeout: 8000 });
      const list: FarmWithMeta[] = Array.isArray(res.data?.data) ? res.data.data : [];
      setFarms(list);
      setSelectedFarmId((prev) =>
        prev && list.some((f) => f._id === prev) ? prev : list[0]?._id || ''
      );
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Failed to load farms.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFarmResources = useCallback(async (farmId: string) => {
    if (!farmId) {
      setFields([]);
      setDevices([]);
      return;
    }
    try {
      const [fRes, dRes] = await Promise.all([
        axios.get(`${API_URL}/farms/${farmId}/fields`, { headers: authHeaders(), timeout: 8000 }),
        axios.get(`${API_URL}/farms/${farmId}/devices`, { headers: authHeaders(), timeout: 8000 }),
      ]);
      setFields(Array.isArray(fRes.data?.data) ? fRes.data.data : []);
      setDevices(Array.isArray(dRes.data?.data) ? dRes.data.data : []);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Failed to load farm fields/devices.'));
    }
  }, []);

  useEffect(() => {
    void loadFarms();
  }, [loadFarms]);

  useEffect(() => {
    void loadFarmResources(selectedFarmId);
  }, [selectedFarmId, loadFarmResources]);

  const resetWizardFields = () => {
    setFarmName('');
    setFarmState('');
    setFarmDistrict('');
    setFarmVillage('');
    setFarmAddress('');
    setFarmCoords(null);
    setAddFirstField(true);
    setFieldName('');
    setCropType('');
    setCropStage('');
    setSeason('');
    setFieldNotes('');
    setFieldBoundary(null);
    setFieldAreaHa(null);
    setManualAreaHa('');
    setWizardStep(1);
    setError(null);
  };

  const openNewFarmWizard = () => {
    setEditingFarm(null);
    setFieldPanelOpen(false);
    setEditingField(null);
    resetWizardFields();
    setWizardOpen(true);
  };

  const openEditFarmPanel = (farm: FarmWithMeta) => {
    setWizardOpen(false);
    setFieldPanelOpen(false);
    setEditingFarm(farm);
    const savedState = farm.metadata?.state || farm.region || '';
    const savedDistrict = farm.metadata?.district || '';
    const matchedState = ALL_STATES.find((s) => s.toLowerCase() === savedState.trim().toLowerCase()) || '';
    setFarmName(farm.name);
    setFarmState(matchedState);
    setFarmDistrict(
      matchedState && savedDistrict
        ? resolveCanonicalDistrict(matchedState, savedDistrict) || ''
        : ''
    );
    setFarmVillage(farm.metadata?.village || '');
    setFarmAddress(farm.metadata?.addressDetails || '');
    setFarmCoords(
      farm.coordinates
        ? { latitude: farm.coordinates.latitude, longitude: farm.coordinates.longitude }
        : null
    );
    setError(null);
  };

  const openAddFieldPanel = () => {
    setWizardOpen(false);
    setEditingFarm(null);
    setEditingField(null);
    setFieldName('');
    setCropType('');
    setCropStage('');
    setSeason('');
    setFieldNotes('');
    setFieldBoundary(null);
    setFieldAreaHa(null);
    setManualAreaHa('');
    setFieldPanelOpen(true);
    setError(null);
  };

  const openEditFieldPanel = (field: FieldWithMeta) => {
    setWizardOpen(false);
    setEditingFarm(null);
    setEditingField(field);
    setFieldName(field.name);
    setCropType(field.cropType || '');
    setCropStage(field.cropStage || '');
    setSeason(field.season || '');
    setFieldNotes(field.metadata?.notes || '');
    setFieldBoundary((field.boundary as GeoJsonPolygon) || null);
    setFieldAreaHa(field.areaHectares ?? null);
    setManualAreaHa(String(field.areaHectares || ''));
    setFieldPanelOpen(true);
    setError(null);
  };

  const validateFarmStep = (): boolean => {
    if (!farmName.trim()) {
      setError('Please enter a name for your farm.');
      return false;
    }
    if (!farmState) {
      setError('Please choose the state where your farm is located.');
      return false;
    }
    if (!farmDistrict) {
      setError('Please choose your district.');
      return false;
    }
    setError(null);
    return true;
  };

  const validateFieldStep = (): boolean => {
    if (!fieldName.trim()) {
      setError('Please enter a name for your field.');
      return false;
    }
    if (!cropType.trim()) {
      setError('Please choose the crop you are growing in this field.');
      return false;
    }
    setError(null);
    return true;
  };

  const validateBoundaryStep = (): boolean => {
    if (fieldBoundary) {
      const check = validateFieldBoundary(fieldBoundary);
      if (!check.valid) {
        setError(check.error || 'Please fix the field boundary outline before continuing.');
        return false;
      }
      setError(null);
      return true;
    }
    const manual = Number(manualAreaHa);
    if (!Number.isFinite(manual) || manual < 0.01) {
      setError(
        'Please mark at least 3 corners of your field on the map, or enter the approximate field area in hectares.'
      );
      return false;
    }
    setError(null);
    return true;
  };

  const handleWizardNext = () => {
    if (wizardStep === 1 && !validateFarmStep()) return;
    if (wizardStep === 3 && addFirstField && !validateFieldStep()) return;
    if (wizardStep === 4 && addFirstField && !validateBoundaryStep()) return;
    if (wizardStep === 3 && !addFirstField) {
      setWizardStep(5);
      return;
    }
    setWizardStep((s) => Math.min(5, s + 1));
  };

  const handleWizardBack = () => {
    setError(null);
    if (wizardStep === 5 && !addFirstField) {
      setWizardStep(3);
      return;
    }
    setWizardStep((s) => Math.max(1, s - 1));
  };

  const buildFarmPayload = () => {
    const locationParts = [farmVillage.trim(), farmDistrict].filter(Boolean);
    return {
      name: farmName.trim(),
      location: locationParts.join(', '),
      region: farmState,
      ...(farmCoords ? { coordinates: farmCoords } : {}),
      metadata: {
        state: farmState,
        district: farmDistrict,
        ...(farmVillage.trim() ? { village: farmVillage.trim() } : {}),
        ...(farmAddress.trim() ? { addressDetails: farmAddress.trim() } : {}),
      },
    };
  };

  const handleSaveWizard = async () => {
    if (!validateFarmStep()) return;
    if (addFirstField && (!validateFieldStep() || !validateBoundaryStep())) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const farmRes = await axios.post(`${API_URL}/farms`, buildFarmPayload(), {
        headers: authHeaders(),
      });
      const newFarmId: string | undefined = farmRes.data?.data?._id;
      if (!newFarmId) throw new Error('Farm saved but no ID was returned.');

      if (addFirstField) {
        const fieldPayload: Record<string, unknown> = {
          name: fieldName.trim(),
          cropType: cropType.trim(),
          ...(cropStage ? { cropStage } : {}),
          ...(season ? { season } : {}),
          ...(fieldNotes.trim() ? { metadata: { notes: fieldNotes.trim() } } : {}),
          ...(fieldBoundary
            ? { boundary: fieldBoundary, areaHectares: fieldAreaHa ?? undefined }
            : { areaHectares: Number(manualAreaHa) }),
        };
        await axios.post(`${API_URL}/farms/${newFarmId}/fields`, fieldPayload, {
          headers: authHeaders(),
        });
      }

      setWizardOpen(false);
      setSelectedFarmId(newFarmId);
      setNotice(
        addFirstField
          ? `Farm "${farmName.trim()}" and field "${fieldName.trim()}" saved successfully.`
          : `Farm "${farmName.trim()}" saved successfully.`
      );
      resetWizardFields();
      invalidateFieldSelectorCache();
      await loadFarms();
      await loadFarmResources(newFarmId);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Could not save farm.'));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFarm || !validateFarmStep()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await axios.patch(`${API_URL}/farms/${editingFarm._id}`, buildFarmPayload(), {
        headers: authHeaders(),
      });
      setEditingFarm(null);
      setNotice('Farm details updated.');
      invalidateFieldSelectorCache();
      await loadFarms();
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Could not update farm.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStandaloneField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFarmId) return;
    if (!validateFieldStep() || !validateBoundaryStep()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        name: fieldName.trim(),
        cropType: cropType.trim(),
        ...(cropStage ? { cropStage } : {}),
        ...(season ? { season } : {}),
        ...(fieldNotes.trim() ? { metadata: { notes: fieldNotes.trim() } } : {}),
        ...(fieldBoundary
          ? { boundary: fieldBoundary, areaHectares: fieldAreaHa ?? undefined }
          : { areaHectares: Number(manualAreaHa) }),
      };

      if (editingField) {
        await axios.patch(`${API_URL}/farms/fields/${editingField._id}`, payload, {
          headers: authHeaders(),
        });
        setNotice(`Field "${fieldName.trim()}" updated.`);
      } else {
        await axios.post(`${API_URL}/farms/${selectedFarmId}/fields`, payload, {
          headers: authHeaders(),
        });
        setNotice(`Field "${fieldName.trim()}" added.`);
      }
      setFieldPanelOpen(false);
      setEditingField(null);
      invalidateFieldSelectorCache();
      await loadFarmResources(selectedFarmId);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Could not save field.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFarmId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await axios.post(
        `${API_URL}/farms/${selectedFarmId}/devices`,
        {
          deviceId: deviceForm.deviceId.trim(),
          fieldId: deviceForm.fieldId,
          deviceType: deviceForm.deviceType,
        },
        { headers: authHeaders() }
      );
      if (res.data?.deviceToken) {
        setOneTimeToken({ deviceId: deviceForm.deviceId.trim(), token: res.data.deviceToken });
        setCopied(false);
      }
      setShowDeviceForm(false);
      setDeviceForm({ deviceId: '', fieldId: '', deviceType: 'esp32_soil_node' });
      setNotice('Device registered. Copy the one-time token now.');
      await loadFarmResources(selectedFarmId);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Failed to register device.'));
    }
  };

  const handleRotateToken = async (deviceId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await axios.post(
        `${API_URL}/farms/devices/${deviceId}/rotate-token`,
        {},
        { headers: authHeaders() }
      );
      if (res.data?.deviceToken) {
        setOneTimeToken({ deviceId, token: res.data.deviceToken });
        setCopied(false);
      }
      setNotice(`Token rotated for ${deviceId}. Copy the new token now.`);
      await loadFarmResources(selectedFarmId);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Failed to rotate token.'));
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setError(null);
    setNotice(null);
    try {
      await axios.post(
        `${API_URL}/farms/devices/${deviceId}/revoke`,
        {},
        { headers: authHeaders() }
      );
      setNotice(`Device ${deviceId} revoked.`);
      await loadFarmResources(selectedFarmId);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Failed to revoke device.'));
    }
  };

  const selectedFarm = farms.find((f) => f._id === selectedFarmId) || null;
  const searchHint = [farmVillage.trim(), farmDistrict, farmState].filter(Boolean).join(', ');
  const q = searchTerm.trim().toLowerCase();
  const filteredFarms = q
    ? farms.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          (f.location || '').toLowerCase().includes(q) ||
          (f.region || '').toLowerCase().includes(q)
      )
    : farms;
  const filteredFields = q
    ? fields.filter(
        (fld) =>
          fld.name.toLowerCase().includes(q) ||
          (fld.cropType || '').toLowerCase().includes(q) ||
          (fld.fieldCode || '').toLowerCase().includes(q)
      )
    : fields;
  const totalSelectedAreaHa = Number(
    fields.reduce((sum, f) => sum + (f.areaHectares || 0), 0).toFixed(2)
  );
  const outlinedCount = fields.filter((f) => f.boundary?.type === 'Polygon').length;
  const activeDevicesCount = devices.filter((d) => d.status === 'active').length;

  return (
    <div className="af-dash space-y-4">
      {/* Compact Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="page-header leading-tight">
            {t('farmsPage.title', 'My Farms & Devices')}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--af-text-secondary)] mt-0.5">
            {t(
              'farmsPage.subtitle',
              'Register farms, outline field boundaries for satellite monitoring, and manage IoT sensor nodes.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              void loadFarms();
              if (selectedFarmId) void loadFarmResources(selectedFarmId);
            }}
            title={t('common.refresh', 'Refresh')}
            aria-label={t('common.refresh', 'Refresh')}
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={openNewFarmWizard}
            className="af-btn-primary h-9 px-4 text-xs font-semibold rounded-xl flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>{t('farmsPage.addFarm', 'Add Farm')}</span>
          </button>
        </div>
      </div>

      {/* Compact Real-Data Summary & Search Strip */}
      {farms.length > 0 && (
        <div className="af-panel-secondary p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <div>
              <span className="text-[var(--af-text-muted)]">{t('farmsPage.farms', 'Farms')}: </span>
              <strong className="af-mono text-[var(--af-text)]">{farms.length}</strong>
            </div>
            <div>
              <span className="text-[var(--af-text-muted)]">{t('farmsPage.selectedFields', 'Selected Fields')}: </span>
              <strong className="af-mono text-[var(--af-text)]">{fields.length}</strong>
            </div>
            <div>
              <span className="text-[var(--af-text-muted)]">{t('farmsPage.area', 'Area')}: </span>
              <strong className="af-mono text-[var(--af-text)]">
                {totalSelectedAreaHa} ha ({hectaresToAcres(totalSelectedAreaHa).toFixed(1)} ac)
              </strong>
            </div>
            <div>
              <span className="text-[var(--af-text-muted)]">{t('farmsPage.outlined', 'Outlined')}: </span>
              <strong className="af-mono" style={{ color: 'var(--af-emerald)' }}>
                {outlinedCount}/{fields.length}
              </strong>
            </div>
            <div>
              <span className="text-[var(--af-text-muted)]">{t('farmsPage.activeNodes', 'Active Nodes')}: </span>
              <strong className="af-mono text-[var(--af-text)]">
                {activeDevicesCount}/{devices.length}
              </strong>
            </div>
          </div>

          <div className="relative w-full md:w-64 shrink-0">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-text-muted)]"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('farmsPage.searchPlaceholder', 'Filter farms, fields or crops…')}
              aria-label={t('farmsPage.searchPlaceholder', 'Filter farms, fields or crops…')}
              className="af-input w-full h-8 pl-8 pr-3 text-xs"
            />
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--af-sage-soft)] border border-[var(--af-primary)]/30 text-xs font-semibold text-[var(--af-text)]">
          {notice}
        </div>
      )}

      {oneTimeToken && (
        <div className="p-4 rounded-2xl bg-[#c58a62]/15 border border-[#c58a62]/40 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--af-copper)] flex items-center gap-1.5">
              <KeyRound size={14} /> One-Time Device Token — {oneTimeToken.deviceId}
            </h3>
            <button
              type="button"
              onClick={() => setOneTimeToken(null)}
              className="text-xs font-semibold text-[var(--af-copper)] hover:underline"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-[var(--af-text-secondary)]">
            Copy and store this credential securely on your ESP32 now. It is hashed server-side and
            will never be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 p-2 rounded-lg af-tile-sub text-xs font-mono break-all text-[var(--af-text)]">
              {oneTimeToken.token}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(oneTimeToken.token);
                setCopied(true);
              }}
              className="px-3 py-2 rounded-lg bg-[#c58a62] text-[#171b19] text-xs font-bold flex items-center gap-1 shrink-0 hover:opacity-90"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {/* ── 5-STEP FARM & FIELD REGISTRATION WIZARD ── */}
      {wizardOpen && (
        <div className="af-panel p-4 sm:p-5 space-y-5 border border-[var(--af-primary)]/40">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="af-display text-base font-semibold text-[var(--af-text)]">
                Register a New Farm
              </h2>
              <p className="text-xs text-[var(--af-text-muted)]">Step {wizardStep} of 5</p>
            </div>
            <button
              type="button"
              onClick={() => setWizardOpen(false)}
              className="text-xs font-semibold text-[var(--af-text-secondary)] hover:text-[var(--af-text)]"
            >
              Cancel
            </button>
          </div>

          {/* Progress indicator */}
          <div className="grid grid-cols-5 gap-2">
            {WIZARD_STEPS.map((st) => {
              const active = wizardStep === st.num;
              const done = wizardStep > st.num;
              return (
                <div key={st.num} className="space-y-1">
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      done
                        ? 'bg-[var(--af-primary)]'
                        : active
                          ? 'bg-[#c58a62]'
                          : 'bg-[var(--af-surface-warm)]'
                    }`}
                  />
                  <p
                    className={`text-[10px] font-semibold truncate ${
                      active
                        ? 'text-[var(--af-text)]'
                        : done
                          ? 'text-[var(--af-primary)]'
                          : 'text-[var(--af-text-muted)]'
                    }`}
                  >
                    {st.num}. {st.title}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Step 1: Farm Information */}
          {wizardStep === 1 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--af-text)]">
                  Farm name <span className="text-[#c58a62]">*</span>
                </label>
                <p className="text-[11px] text-[var(--af-text-muted)]">
                  Enter the name of your farm.
                </p>
                <input
                  type="text"
                  placeholder="e.g., Green Valley Farm"
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  className="af-input w-full px-3 py-2.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SearchableSelect
                  id="wizard-state"
                  label="Select state"
                  helperText="Choose the state where your farm is located."
                  placeholder="Choose state or Union Territory"
                  options={ALL_STATES}
                  value={farmState}
                  required
                  onChange={(nextState) => {
                    setFarmState(nextState);
                    setFarmDistrict('');
                  }}
                />
                <SearchableSelect
                  id="wizard-district"
                  label="Select district"
                  helperText={
                    farmState ? 'Choose your district.' : 'Select a state first to see its districts.'
                  }
                  placeholder={farmState ? 'Choose district' : 'Select state first'}
                  options={districtOptions}
                  value={farmDistrict}
                  disabled={!farmState}
                  required
                  onChange={setFarmDistrict}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[var(--af-text)]">
                    Village or locality{' '}
                    <span className="text-[var(--af-text-muted)] font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Kaveri Nagar"
                    value={farmVillage}
                    onChange={(e) => setFarmVillage(e.target.value)}
                    className="af-input w-full px-3 py-2.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[var(--af-text)]">
                    Additional address details{' '}
                    <span className="text-[var(--af-text-muted)] font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Landmark, taluk, or pincode"
                    value={farmAddress}
                    onChange={(e) => setFarmAddress(e.target.value)}
                    className="af-input w-full px-3 py-2.5 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Farm Location Pin */}
          {wizardStep === 2 && (
            <div className="space-y-2">
              <p className="text-xs text-[var(--af-text-secondary)] font-medium">
                Drop a pin near your farm entrance or center (optional — you can skip or update later).
              </p>
              <FarmLocationMapPicker
                value={farmCoords}
                onChange={setFarmCoords}
                defaultSearchQuery={searchHint}
              />
            </div>
          )}

          {/* Step 3: Field Information */}
          {wizardStep === 3 && (
            <div className="space-y-4">
              <label className="flex items-center gap-2 p-3 rounded-xl af-tile cursor-pointer">
                <input
                  type="checkbox"
                  checked={addFirstField}
                  onChange={(e) => setAddFirstField(e.target.checked)}
                  className="rounded border-[var(--af-border-strong)] accent-[#477a46]"
                />
                <span className="text-xs font-semibold text-[var(--af-text)]">
                  Add my first field now (recommended)
                </span>
              </label>

              {addFirstField && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-[var(--af-text)]">
                        Field name <span className="text-[#c58a62]">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., East Paddy Plot"
                        value={fieldName}
                        onChange={(e) => setFieldName(e.target.value)}
                        className="af-input w-full px-3 py-2.5 text-xs"
                      />
                    </div>
                    <SearchableSelect
                      id="wizard-crop"
                      label="Crop type"
                      placeholder="Select crop"
                      options={COMMON_CROPS}
                      value={cropType}
                      required
                      onChange={setCropType}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <SearchableSelect
                      id="wizard-stage"
                      label="Crop growth stage (optional)"
                      placeholder="Select stage"
                      options={GROWTH_STAGES}
                      value={cropStage}
                      onChange={setCropStage}
                    />
                    <SearchableSelect
                      id="wizard-season"
                      label="Cultivation season (optional)"
                      placeholder="Select season"
                      options={SEASONS}
                      value={season}
                      onChange={setSeason}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-[var(--af-text)]">
                      Notes <span className="text-[var(--af-text-muted)] font-normal">(optional)</span>
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Soil notes, irrigation source, or anything helpful to remember"
                      value={fieldNotes}
                      onChange={(e) => setFieldNotes(e.target.value)}
                      className="af-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 4: Field Boundary Map */}
          {wizardStep === 4 && addFirstField && (
            <div className="space-y-4">
              <FieldBoundaryMapEditor
                value={fieldBoundary}
                onChange={(poly, area) => {
                  setFieldBoundary(poly);
                  setFieldAreaHa(area);
                }}
                initialCenter={farmCoords}
                defaultSearchQuery={searchHint}
              />
              {!fieldBoundary && (
                <div className="p-3 rounded-xl af-tile space-y-1.5">
                  <p className="text-[11px] font-semibold text-[var(--af-text)]">
                    Can&apos;t draw the outline right now? Enter approximate size instead:
                  </p>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="Approximate area in hectares (e.g., 1.5)"
                    value={manualAreaHa}
                    onChange={(e) => setManualAreaHa(e.target.value)}
                    className="af-input w-full sm:w-64 px-3 py-2 text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {/* Step 5: Review & Confirm */}
          {wizardStep === 5 && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl af-tile space-y-1.5 text-xs text-[var(--af-text-secondary)]">
                <p className="font-semibold text-[var(--af-text)] flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-[var(--af-primary)]" /> Farm Summary
                </p>
                <p>
                  <strong className="text-[var(--af-text)]">Name:</strong> {farmName}
                </p>
                <p>
                  <strong className="text-[var(--af-text)]">Location:</strong>{' '}
                  {[farmVillage.trim(), farmDistrict, farmState].filter(Boolean).join(', ')}
                </p>
                <p>
                  <strong className="text-[var(--af-text)]">Map pin:</strong>{' '}
                  {farmCoords
                    ? `Placed (${farmCoords.latitude.toFixed(5)}, ${farmCoords.longitude.toFixed(5)})`
                    : 'Not placed (you can add it later)'}
                </p>
              </div>

              {addFirstField && (
                <div className="p-4 rounded-xl af-panel-botanical space-y-1.5 text-xs text-[var(--af-text-secondary)]">
                  <p className="font-semibold text-[var(--af-text)] flex items-center gap-1.5">
                    <Sprout size={15} className="text-[var(--af-primary)]" /> First Field Summary
                  </p>
                  <p>
                    <strong className="text-[var(--af-text)]">Field name:</strong> {fieldName} (code
                    assigned automatically)
                  </p>
                  <p>
                    <strong className="text-[var(--af-text)]">Crop:</strong> {cropType}
                    {season ? ` • ${season}` : ''}
                    {cropStage ? ` • ${cropStage}` : ''}
                  </p>
                  <p>
                    <strong className="text-[var(--af-text)]">Area:</strong>{' '}
                    {fieldAreaHa
                      ? `${fieldAreaHa.toFixed(2)} ha (${hectaresToAcres(fieldAreaHa).toFixed(2)} acres)`
                      : `${Number(manualAreaHa).toFixed(2)} ha (approximate)`}
                  </p>
                  <p>
                    <strong className="text-[var(--af-text)]">Boundary:</strong>{' '}
                    {fieldBoundary
                      ? 'Outline marked on map (ready for satellite crop monitoring)'
                      : 'No outline yet (you can draw it later)'}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Wizard navigation buttons */}
          <div className="flex items-center justify-between pt-3 border-t border-[var(--af-border)]">
            <button
              type="button"
              onClick={handleWizardBack}
              disabled={wizardStep === 1 || saving}
              className="af-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
            >
              <ChevronLeft size={14} /> Back
            </button>
            {wizardStep < 5 ? (
              <button
                type="button"
                onClick={handleWizardNext}
                className="af-btn-primary px-5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1"
              >
                Next <ChevronRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveWizard()}
                className="af-btn-primary px-5 py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Farm'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── EDIT FARM PANEL ── */}
      {editingFarm && (
        <form onSubmit={handleUpdateFarm} className="af-panel-botanical p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="af-display text-base font-semibold text-[var(--af-text)]">
              Edit Farm — {editingFarm.name}
            </h2>
            <button
              type="button"
              onClick={() => setEditingFarm(null)}
              className="text-xs font-semibold text-[var(--af-text-secondary)] hover:text-[var(--af-text)]"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--af-text)]">
                Farm name *
              </label>
              <input
                required
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                className="af-input w-full px-3 py-2.5 text-xs"
              />
            </div>
            <SearchableSelect
              label="State"
              placeholder="Choose state"
              options={ALL_STATES}
              value={farmState}
              required
              onChange={(s) => {
                setFarmState(s);
                setFarmDistrict('');
              }}
            />
            <SearchableSelect
              label="District"
              placeholder={farmState ? 'Choose district' : 'Select state first'}
              options={districtOptions}
              value={farmDistrict}
              disabled={!farmState}
              required
              onChange={setFarmDistrict}
            />
          </div>
          <FarmLocationMapPicker
            value={farmCoords}
            onChange={setFarmCoords}
            defaultSearchQuery={searchHint}
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="af-btn-primary px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
            <button
              type="button"
              onClick={() => setEditingFarm(null)}
              className="af-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="af-panel p-6 text-xs text-[var(--af-text-muted)]">
          {t('farmsPage.loadingFarms', 'Loading your farms…')}
        </div>
      ) : farms.length === 0 ? (
        <div className="af-panel text-center py-10 px-4 space-y-3">
          <MapPin className="mx-auto text-[var(--af-text-muted)]" size={32} />
          <p className="text-sm font-semibold text-[var(--af-text)]">
            {t('farmsPage.noFarmsAdded', 'No farms added yet')}
          </p>
          <p className="text-xs text-[var(--af-text-secondary)] max-w-md mx-auto">
            {t('dashboardPage.farmsEmptyDesc', 'Register farms and field boundaries to track crops')}
          </p>
          <button
            type="button"
            onClick={openNewFarmWizard}
            className="af-btn-primary px-5 py-2 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
          >
            <Plus size={14} /> {t('farmsPage.addFarm', 'Add Farm')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Farms List */}
          <section className="lg:col-span-4 af-panel-warm p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="af-display text-sm font-semibold text-[var(--af-text)]">
                {t('farmsPage.yourFarms', 'Your Farms')} ({filteredFarms.length})
              </h2>
            </div>
            {filteredFarms.length === 0 ? (
              <p className="text-xs text-[var(--af-text-muted)] py-2">
                {t('search.noMatches', 'No matches for "{{query}}"', { query: searchTerm })}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredFarms.map((farm) => {
                  const isSelected = selectedFarmId === farm._id;
                  return (
                    <div
                      key={farm._id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedFarmId(farm._id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedFarmId(farm._id);
                        }
                      }}
                      className={`p-3 cursor-pointer ${
                        isSelected ? 'af-selectable-active' : 'af-selectable'
                      } rounded-xl`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--af-text)] truncate">
                            {farm.name}
                          </p>
                          <p className="text-xs text-[var(--af-text-secondary)] truncate">
                            {[farm.location, farm.region]
                              .filter(Boolean)
                              .map((seg) => localizePlace(seg, i18n.language))
                              .join(', ')}
                          </p>
                          {farm.coordinates ? (
                            <p className="text-[10.5px] text-[var(--af-teal)] mt-1 flex items-center gap-1 font-medium">
                              <MapPin size={10} /> {t('farmsPage.mapPinSaved', 'Map pin saved')}
                            </p>
                          ) : (
                            <p className="text-[10.5px] text-[var(--af-text-muted)] mt-1">
                              {t('farmsPage.noMapPin', 'No map pin yet')}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditFarmPanel(farm);
                          }}
                          className="p-1.5 rounded-lg text-[var(--af-text-muted)] hover:text-[var(--af-primary)] hover:bg-[var(--af-surface)] transition-colors"
                          title={t('farmsPage.editFarm', 'Edit farm')}
                          aria-label={`${t('farmsPage.editFarm', 'Edit farm')} ${farm.name}`}
                        >
                          <Edit3 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-[10px] text-[var(--af-text-muted)] pt-1 border-t border-[var(--af-border)]">
              {t('farmsPage.customNameNote', 'Custom farm & field names are shown exactly as you saved them.')}
            </p>
          </section>

          {/* Fields & Devices for Selected Farm */}
          <div className="lg:col-span-8 space-y-4">
            {selectedFarm && (
              <>
                {/* Fields Explorer */}
                <section className="af-panel p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                      <Layers size={16} style={{ color: 'var(--af-teal)' }} />
                      <span>
                        {t('farmsPage.fieldsHeading', 'Fields')} — {selectedFarm.name} ({filteredFields.length})
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={openAddFieldPanel}
                      className="af-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus size={13} /> {t('farmsPage.addField', 'Add Field')}
                    </button>
                  </div>

                  {fieldPanelOpen && (
                    <form
                      onSubmit={handleSaveStandaloneField}
                      className="p-4 rounded-xl af-panel-botanical space-y-4"
                    >
                      <h3 className="text-xs font-semibold text-[var(--af-text)]">
                        {editingField ? `Edit Field — ${editingField.name}` : 'Add a New Field'}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-[var(--af-text)]">
                            Field name *
                          </label>
                          <input
                            required
                            placeholder="e.g., West Cotton Field"
                            value={fieldName}
                            onChange={(e) => setFieldName(e.target.value)}
                            className="af-input w-full px-3 py-2 text-xs"
                          />
                        </div>
                        <SearchableSelect
                          label="Crop type"
                          placeholder="Select crop"
                          options={COMMON_CROPS}
                          value={cropType}
                          required
                          onChange={setCropType}
                        />
                        <SearchableSelect
                          label="Growth stage (optional)"
                          placeholder="Select stage"
                          options={GROWTH_STAGES}
                          value={cropStage}
                          onChange={setCropStage}
                        />
                        <SearchableSelect
                          label="Season (optional)"
                          placeholder="Select season"
                          options={SEASONS}
                          value={season}
                          onChange={setSeason}
                        />
                      </div>

                      <FieldBoundaryMapEditor
                        value={fieldBoundary}
                        onChange={(poly, area) => {
                          setFieldBoundary(poly);
                          setFieldAreaHa(area);
                        }}
                        initialCenter={selectedFarm.coordinates || null}
                        defaultSearchQuery={[selectedFarm.location, selectedFarm.region]
                          .filter(Boolean)
                          .join(', ')}
                      />

                      {!fieldBoundary && (
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          placeholder="Approximate area in hectares (if not drawing)"
                          value={manualAreaHa}
                          onChange={(e) => setManualAreaHa(e.target.value)}
                          className="af-input w-full sm:w-72 px-3 py-2 text-xs"
                        />
                      )}

                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={saving}
                          className="af-btn-primary px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50"
                        >
                          {saving ? 'Saving…' : editingField ? 'Save Field' : 'Create Field'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFieldPanelOpen(false);
                            setEditingField(null);
                          }}
                          className="af-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {filteredFields.length === 0 ? (
                    <div className="af-tile p-4 text-xs text-[var(--af-text-secondary)]">
                      {fields.length === 0
                        ? t('farmsPage.noFieldsYet', 'No fields registered under this farm yet.')
                        : t('search.noMatches', 'No matches for "{{query}}"', { query: searchTerm })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {filteredFields.map((field) => (
                        <div key={field._id} className="af-tile p-3 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--af-text)] truncate">
                                {field.name}{' '}
                                <span className="text-[10px] font-normal text-[var(--af-text-muted)]">
                                  ({field.fieldCode})
                                </span>
                              </p>
                              <p className="text-[11px] text-[var(--af-text-secondary)]">
                                {field.areaHectares} {t('fieldSelector.ha', 'ha')} ({hectaresToAcres(field.areaHectares).toFixed(2)} ac)
                                {field.cropType ? ` · ${localizeCrop(field.cropType, i18n.language)}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditFieldPanel(field)}
                              className="p-1.5 rounded-lg text-[var(--af-text-muted)] hover:text-[var(--af-primary)] hover:bg-[var(--af-surface)] transition-colors"
                              title={t('farmsPage.editField', 'Edit field')}
                              aria-label={`${t('farmsPage.editField', 'Edit field')} ${field.name}`}
                            >
                              <Edit3 size={13} />
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                field.boundary?.type === 'Polygon'
                                  ? 'bg-[var(--af-sage-soft)] text-[var(--af-text)]'
                                  : 'bg-[var(--af-surface)] text-[var(--af-text-muted)]'
                              }`}
                            >
                              {field.boundary?.type === 'Polygon'
                                ? t('farmsPage.boundaryOutlined', 'Boundary outlined')
                                : t('farmsPage.noOutline', 'No outline yet')}
                            </span>
                            {field.season && (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--af-surface)] text-[var(--af-text-secondary)]">
                                {t(`farmsPage.seasons.${field.season}`, field.season)}
                              </span>
                            )}
                            {field.cropStage && (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--af-copper-soft)] text-[var(--af-copper)]">
                                {t(`farmsPage.stages.${field.cropStage}`, field.cropStage)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* IoT Devices Panel */}
                <section className="af-panel-secondary p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                        <Cpu size={16} style={{ color: 'var(--af-gold)' }} />
                        <span>{t('farmsPage.iotDevices', 'IoT Devices')} ({devices.length})</span>
                      </h2>
                      <p className="text-[11px] text-[var(--af-text-muted)] mt-0.5">
                        {t('farmsPage.iotPairedWith', 'ESP32 soil telemetry nodes paired with {{farm}}', { farm: selectedFarm.name })}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={fields.length === 0}
                      onClick={() => setShowDeviceForm((v) => !v)}
                      className="af-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Plus size={13} /> {t('farmsPage.registerDevice', 'Register Device')}
                    </button>
                  </div>

                  {showDeviceForm && (
                    <form
                      onSubmit={handleRegisterDevice}
                      className="p-3.5 rounded-xl af-panel-botanical space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          required
                          placeholder="Device ID (e.g. esp32-field-01)"
                          value={deviceForm.deviceId}
                          onChange={(e) =>
                            setDeviceForm({ ...deviceForm, deviceId: e.target.value })
                          }
                          className="af-input px-3 py-2 text-xs"
                        />
                        <select
                          required
                          value={deviceForm.fieldId}
                          onChange={(e) =>
                            setDeviceForm({ ...deviceForm, fieldId: e.target.value })
                          }
                          className="af-input px-3 py-2 text-xs"
                        >
                          <option value="">Select field</option>
                          {fields.map((f) => (
                            <option key={f._id} value={f._id}>
                              {f.name} ({f.fieldCode})
                            </option>
                          ))}
                        </select>
                        <input
                          value={deviceForm.deviceType}
                          onChange={(e) =>
                            setDeviceForm({ ...deviceForm, deviceType: e.target.value })
                          }
                          className="af-input px-3 py-2 text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        className="af-btn-primary px-4 py-2 text-xs font-semibold rounded-xl"
                      >
                        Register &amp; Generate Token
                      </button>
                    </form>
                  )}

                  {devices.length === 0 ? (
                    <div className="af-tile-sub p-4 text-xs text-[var(--af-text-secondary)]">
                      {t(
                        'farmsPage.noDevicesYet',
                        'No IoT hardware registered for this farm. Register an ESP32 node after adding a field to start live telemetry.'
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {devices.map((dev) => {
                        const fieldLabel = fields.find((f) => f._id === dev.fieldId)?.name || t('dashboardPage.unassigned', 'Unassigned');
                        return (
                          <div
                            key={dev.deviceId}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl af-tile-sub"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[var(--af-text)] flex flex-wrap items-center gap-2">
                                <span>{dev.deviceId}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                    dev.status === 'active'
                                      ? 'bg-[var(--af-sage-soft)] text-[var(--af-primary)]'
                                      : dev.status === 'revoked'
                                        ? 'bg-red-500/15 text-red-600 dark:text-red-300'
                                        : 'bg-[var(--af-surface-warm)] text-[var(--af-text-muted)]'
                                  }`}
                                >
                                  {dev.status === 'active'
                                    ? t('farmsPage.onlineActive', 'Online / Active')
                                    : dev.status}
                                </span>
                              </p>
                              <p className="text-[11px] text-[var(--af-text-secondary)] mt-0.5">
                                {dev.deviceType} · {t('farmsPage.fieldLabel', 'Field')}: {fieldLabel} ·{' '}
                                {t('farmsPage.lastSeen', 'Last seen')}:{' '}
                                {dev.lastSeenAt
                                  ? formatLocalizedDate(dev.lastSeenAt, i18n.language)
                                  : t('farmsPage.never', 'Never')}
                              </p>
                            </div>
                            {dev.status !== 'revoked' && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleRotateToken(dev.deviceId)}
                                  className="af-btn-ghost px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1"
                                >
                                  <KeyRound size={12} /> {t('farmsPage.rotateToken', 'Rotate Token')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRevokeDevice(dev.deviceId)}
                                  className="px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-300 hover:bg-red-500/10 text-[11px] font-semibold flex items-center gap-1"
                                >
                                  <ShieldAlert size={12} /> {t('farmsPage.revoke', 'Revoke')}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FarmManagement;
