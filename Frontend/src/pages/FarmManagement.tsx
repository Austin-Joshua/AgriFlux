import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import { API_URL } from '../config';
import type { FarmSummary, FieldSummary } from '../components/FieldSelector';
import {
  getAllStateNames,
  getDistrictsForState,
  resolveCanonicalDistrict,
} from '../data/indiaLocations';
import { GeoJsonPolygon, hectaresToAcres, validateFieldBoundary } from '../utils/geo';
import SearchableSelect from '../components/farm/SearchableSelect';
import FarmLocationMapPicker from '../components/farm/FarmLocationMapPicker';
import FieldBoundaryMapEditor from '../components/farm/FieldBoundaryMapEditor';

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
  const [farms, setFarms] = useState<FarmWithMeta[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [fields, setFields] = useState<FieldWithMeta[]>([]);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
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
    Authorization: `Bearer ${localStorage.getItem('agriflux-token') || ''}`,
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
      setError(
        axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Failed to load farms.'
      );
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
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Failed to load farm fields/devices.'
      );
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
      await loadFarms();
      await loadFarmResources(newFarmId);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Could not save farm.'
      );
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
      await loadFarms();
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Could not update farm.'
      );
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
      await loadFarmResources(selectedFarmId);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Could not save field.'
      );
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
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Failed to register device.'
      );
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
      setError(
        axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Failed to rotate token.'
      );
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
      setError(
        axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Failed to revoke device.'
      );
    }
  };

  const selectedFarm = farms.find((f) => f._id === selectedFarmId) || null;
  const searchHint = [farmVillage.trim(), farmDistrict, farmState].filter(Boolean).join(', ');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">
            My Farms &amp; Fields
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Add your farm, pick its spot on the map, and outline your fields by tapping their corners.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              void loadFarms();
              if (selectedFarmId) void loadFarmResources(selectedFarmId);
            }}
            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 flex items-center gap-1.5"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            onClick={openNewFarmWizard}
            className="btn-primary px-4 py-2 text-xs font-black rounded-xl flex items-center gap-1.5"
          >
            <Plus size={14} /> Add Farm
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {oneTimeToken && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <KeyRound size={14} /> One-Time Device Token — {oneTimeToken.deviceId}
            </h3>
            <button
              onClick={() => setOneTimeToken(null)}
              className="text-xs font-bold text-amber-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Copy and store this credential securely on your ESP32 now. It is hashed server-side and
            will never be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 p-2 rounded-lg bg-white dark:bg-gray-900 text-xs font-mono break-all border border-amber-200 dark:border-amber-800">
              {oneTimeToken.token}
            </code>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(oneTimeToken.token);
                setCopied(true);
              }}
              className="px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold flex items-center gap-1 shrink-0"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {/* ── 5-STEP FARM & FIELD REGISTRATION WIZARD ── */}
      {wizardOpen && (
        <div className="card space-y-5 border-2 border-primary-200 dark:border-primary-800">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-gray-900 dark:text-white">
                Register a New Farm
              </h2>
              <p className="text-xs text-gray-500">Step {wizardStep} of 5</p>
            </div>
            <button
              type="button"
              onClick={() => setWizardOpen(false)}
              className="text-xs font-bold text-gray-500 hover:text-gray-800"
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
                      done ? 'bg-emerald-500' : active ? 'bg-primary-600' : 'bg-gray-200 dark:bg-gray-700'
                    }`}
                  />
                  <p
                    className={`text-[10px] font-bold truncate ${
                      active
                        ? 'text-primary-700 dark:text-primary-300'
                        : done
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-gray-400'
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
                <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                  Farm name <span className="text-red-500">*</span>
                </label>
                <p className="text-[11px] text-gray-500">Enter the name of your farm.</p>
                <input
                  type="text"
                  placeholder="e.g., Green Valley Farm"
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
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
                  <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                    Village or locality <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Kaveri Nagar"
                    value={farmVillage}
                    onChange={(e) => setFarmVillage(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                    Additional address details{' '}
                    <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Landmark, taluk, or pincode"
                    value={farmAddress}
                    onChange={(e) => setFarmAddress(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Farm Location Pin */}
          {wizardStep === 2 && (
            <div className="space-y-2">
              <p className="text-xs text-gray-600 dark:text-gray-300 font-medium">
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
              <label className="flex items-center gap-2 p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addFirstField}
                  onChange={(e) => setAddFirstField(e.target.checked)}
                  className="rounded border-gray-300 text-primary-600"
                />
                <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                  Add my first field now (recommended)
                </span>
              </label>

              {addFirstField && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                        Field name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., East Paddy Plot"
                        value={fieldName}
                        onChange={(e) => setFieldName(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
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
                    <label className="block text-xs font-bold text-gray-800 dark:text-gray-200">
                      Notes <span className="text-gray-400 font-normal">(optional)</span>
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Soil notes, irrigation source, or anything helpful to remember"
                      value={fieldNotes}
                      onChange={(e) => setFieldNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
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
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 space-y-1.5">
                  <p className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
                    Can&apos;t draw the outline right now? Enter approximate size instead:
                  </p>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="Approximate area in hectares (e.g., 1.5)"
                    value={manualAreaHa}
                    onChange={(e) => setManualAreaHa(e.target.value)}
                    className="w-full sm:w-64 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {/* Step 5: Review & Confirm */}
          {wizardStep === 5 && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 space-y-2 text-xs">
                <p className="font-black text-gray-900 dark:text-white flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-600" /> Farm Summary
                </p>
                <p>
                  <strong>Name:</strong> {farmName}
                </p>
                <p>
                  <strong>Location:</strong>{' '}
                  {[farmVillage.trim(), farmDistrict, farmState].filter(Boolean).join(', ')}
                </p>
                <p>
                  <strong>Map pin:</strong>{' '}
                  {farmCoords
                    ? `Placed (${farmCoords.latitude.toFixed(5)}, ${farmCoords.longitude.toFixed(5)})`
                    : 'Not placed (you can add it later)'}
                </p>
              </div>

              {addFirstField && (
                <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-900/15 border border-emerald-200 dark:border-emerald-800 space-y-2 text-xs">
                  <p className="font-black text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <Sprout size={15} /> First Field Summary
                  </p>
                  <p>
                    <strong>Field name:</strong> {fieldName} (code assigned automatically)
                  </p>
                  <p>
                    <strong>Crop:</strong> {cropType}
                    {season ? ` • ${season}` : ''}
                    {cropStage ? ` • ${cropStage}` : ''}
                  </p>
                  <p>
                    <strong>Area:</strong>{' '}
                    {fieldAreaHa
                      ? `${fieldAreaHa.toFixed(2)} ha (${hectaresToAcres(fieldAreaHa).toFixed(2)} acres)`
                      : `${Number(manualAreaHa).toFixed(2)} ha (approximate)`}
                  </p>
                  <p>
                    <strong>Boundary:</strong>{' '}
                    {fieldBoundary
                      ? 'Outline marked on map (ready for satellite crop monitoring)'
                      : 'No outline yet (you can draw it later)'}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Wizard navigation buttons */}
          <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={handleWizardBack}
              disabled={wizardStep === 1 || saving}
              className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1 disabled:opacity-40"
            >
              <ChevronLeft size={14} /> Back
            </button>
            {wizardStep < 5 ? (
              <button
                type="button"
                onClick={handleWizardNext}
                className="btn-primary px-5 py-2 rounded-xl text-xs font-black flex items-center gap-1"
              >
                Next <ChevronRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveWizard()}
                className="btn-primary px-5 py-2 rounded-xl text-xs font-black disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Farm'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── EDIT FARM PANEL ── */}
      {editingFarm && (
        <form onSubmit={handleUpdateFarm} className="card space-y-4 border-2 border-primary-200">
          <div className="flex items-center justify-between">
            <h2 className="section-header">Edit Farm — {editingFarm.name}</h2>
            <button
              type="button"
              onClick={() => setEditingFarm(null)}
              className="text-xs font-bold text-gray-500"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-bold">Farm name *</label>
              <input
                required
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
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
              className="btn-primary px-5 py-2 text-xs font-black rounded-xl"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
            <button
              type="button"
              onClick={() => setEditingFarm(null)}
              className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="card text-xs text-gray-400">Loading your farms…</div>
      ) : farms.length === 0 ? (
        <div className="card text-center py-10 space-y-3">
          <MapPin className="mx-auto text-gray-300" size={32} />
          <p className="text-sm font-bold text-gray-700 dark:text-gray-300">No farms added yet</p>
          <p className="text-xs text-gray-400 max-w-md mx-auto">
            Click &ldquo;Add Farm&rdquo; to register your farm, place a pin on the map, and mark
            your field boundaries in minutes.
          </p>
          <button
            onClick={openNewFarmWizard}
            className="btn-primary px-5 py-2 text-xs font-black rounded-xl inline-flex items-center gap-1.5"
          >
            <Plus size={14} /> Add Your First Farm
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Farms List */}
          <div className="card space-y-3">
            <h2 className="section-header">Your Farms ({farms.length})</h2>
            {farms.map((farm) => (
              <div
                key={farm._id}
                onClick={() => setSelectedFarmId(farm._id)}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedFarmId === farm._id
                    ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-900/10'
                    : 'border-gray-200 dark:border-gray-700 hover:border-primary-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-gray-900 dark:text-white">{farm.name}</p>
                    <p className="text-xs text-gray-500">
                      {[farm.location, farm.region].filter(Boolean).join(', ')}
                    </p>
                    {farm.coordinates && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
                        <MapPin size={10} /> Map pin saved
                      </p>
                    )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditFarmPanel(farm);
                    }}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-primary-600"
                    title="Edit farm"
                  >
                    <Edit3 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Fields & Devices for Selected Farm */}
          <div className="lg:col-span-2 space-y-6">
            {selectedFarm && (
              <>
                <div className="card space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="section-header flex items-center gap-2">
                      <Layers size={16} className="text-primary-500" /> Fields — {selectedFarm.name}{' '}
                      ({fields.length})
                    </h2>
                    <button
                      onClick={openAddFieldPanel}
                      className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Plus size={13} /> Add Field
                    </button>
                  </div>

                  {fieldPanelOpen && (
                    <form
                      onSubmit={handleSaveStandaloneField}
                      className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 space-y-4"
                    >
                      <h3 className="text-xs font-black text-gray-900 dark:text-white">
                        {editingField ? `Edit Field — ${editingField.name}` : 'Add a New Field'}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="block text-xs font-bold">Field name *</label>
                          <input
                            required
                            placeholder="e.g., West Cotton Field"
                            value={fieldName}
                            onChange={(e) => setFieldName(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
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
                          className="w-full sm:w-72 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
                        />
                      )}

                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={saving}
                          className="btn-primary px-4 py-2 text-xs font-black rounded-xl"
                        >
                          {saving ? 'Saving…' : editingField ? 'Save Field' : 'Create Field'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFieldPanelOpen(false);
                            setEditingField(null);
                          }}
                          className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {fields.length === 0 ? (
                    <p className="text-xs text-gray-400">
                      No fields registered under this farm yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {fields.map((field) => (
                        <div
                          key={field._id}
                          className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 space-y-1"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="text-sm font-bold text-gray-900 dark:text-white">
                                {field.name}
                              </p>
                              <p className="text-[11px] text-gray-500">
                                {field.areaHectares} ha ({hectaresToAcres(field.areaHectares)} ac)
                                {field.cropType ? ` • ${field.cropType}` : ''}
                              </p>
                            </div>
                            <button
                              onClick={() => openEditFieldPanel(field)}
                              className="p-1 text-gray-400 hover:text-primary-600"
                              title="Edit field"
                            >
                              <Edit3 size={13} />
                            </button>
                          </div>
                          <p className="text-[10px] font-bold text-gray-400">
                            {field.boundary?.type === 'Polygon'
                              ? 'Field outline saved (ready for satellite monitoring)'
                              : 'No field outline saved yet'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Devices */}
                <div className="card space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="section-header flex items-center gap-2">
                      <Cpu size={16} className="text-primary-500" /> IoT Devices ({devices.length})
                    </h2>
                    <button
                      disabled={fields.length === 0}
                      onClick={() => setShowDeviceForm((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Plus size={13} /> Register Device
                    </button>
                  </div>

                  {showDeviceForm && (
                    <form
                      onSubmit={handleRegisterDevice}
                      className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          required
                          placeholder="Device ID (e.g. esp32-field-01)"
                          value={deviceForm.deviceId}
                          onChange={(e) =>
                            setDeviceForm({ ...deviceForm, deviceId: e.target.value })
                          }
                          className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
                        />
                        <select
                          required
                          value={deviceForm.fieldId}
                          onChange={(e) =>
                            setDeviceForm({ ...deviceForm, fieldId: e.target.value })
                          }
                          className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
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
                          className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn-primary px-4 py-2 text-xs font-black rounded-xl"
                      >
                        Register &amp; Generate Token
                      </button>
                    </form>
                  )}

                  {devices.length === 0 ? (
                    <p className="text-xs text-gray-400">
                      No IoT hardware registered for this farm. Register an ESP32 node after adding
                      a field.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {devices.map((dev) => (
                        <div
                          key={dev.deviceId}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-gray-200 dark:border-gray-700"
                        >
                          <div>
                            <p className="text-xs font-black text-gray-900 dark:text-white flex items-center gap-2">
                              {dev.deviceId}
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  dev.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400'
                                    : dev.status === 'revoked'
                                      ? 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400'
                                      : 'bg-gray-100 text-gray-600'
                                }`}
                              >
                                {dev.status}
                              </span>
                            </p>
                            <p className="text-[11px] text-gray-500">
                              {dev.deviceType} • Last seen:{' '}
                              {dev.lastSeenAt ? new Date(dev.lastSeenAt).toLocaleString() : 'Never'}
                            </p>
                          </div>
                          {dev.status !== 'revoked' && (
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => void handleRotateToken(dev.deviceId)}
                                className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-[11px] font-bold flex items-center gap-1"
                              >
                                <KeyRound size={12} /> Rotate Token
                              </button>
                              <button
                                onClick={() => void handleRevokeDevice(dev.deviceId)}
                                className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 text-[11px] font-bold flex items-center gap-1"
                              >
                                <ShieldAlert size={12} /> Revoke
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FarmManagement;
