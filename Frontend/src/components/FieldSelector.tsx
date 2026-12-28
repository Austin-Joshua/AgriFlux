import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import { computeBoundaryCentroid } from '../utils/geo';
import { localizeCrop } from '../utils/marketLocale';
import { getInMemoryToken } from '../lib/authToken';

export interface FarmSummary {
  _id: string;
  name: string;
  location: string;
  region?: string;
  coordinates?: {
    latitude: number;
    longitude: number;
  };
}

export interface FieldSummary {
  _id: string;
  farmId: string;
  fieldCode: string;
  name: string;
  areaHectares: number;
  cropType?: string;
  cropStage?: string;
  season?: string;
  boundary?: {
    type: 'Polygon';
    coordinates: number[][][];
  };
}

export interface SelectedFieldContext {
  farm: FarmSummary | null;
  field: FieldSummary | null;
  coordinates: { latitude: number; longitude: number } | null;
}

interface FieldSelectorProps {
  value?: string;
  onChange: (ctx: SelectedFieldContext) => void;
  label?: string;
  className?: string;
  /** When true, automatically selects the sole field when the farmer has exactly one field. */
  autoSelectSingleField?: boolean;
}

interface FieldCacheEntry {
  expiresAt: number;
  farms: FarmSummary[];
  fieldsByFarm: Record<string, FieldSummary[]>;
}

const FIELD_CACHE_TTL_MS = 60 * 1000;
const fieldCacheByToken = new Map<string, FieldCacheEntry>();
const inflightFieldLoadByToken = new Map<string, Promise<FieldCacheEntry>>();

// eslint-disable-next-line react-refresh/only-export-components
export function invalidateFieldSelectorCache(): void {
  fieldCacheByToken.clear();
}

const FieldSelector: React.FC<FieldSelectorProps> = ({
  value,
  onChange,
  label,
  className = '',
  autoSelectSingleField = false,
}) => {
  const { t, i18n } = useTranslation();
  const displayLabel = label ?? t('fieldSelector.label', 'Active Field');
  const [farms, setFarms] = useState<FarmSummary[]>([]);
  const [fieldsByFarm, setFieldsByFarm] = useState<Record<string, FieldSummary[]>>({});
  const [selectedFieldId, setSelectedFieldId] = useState<string>(value || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const autoSelectedFieldIdRef = React.useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const token = getInMemoryToken();
      const cacheKey = token ? token.slice(-24) : 'cookie-session';
      const cached = fieldCacheByToken.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        if (active) {
          setFarms(cached.farms);
          setFieldsByFarm(cached.fieldsByFarm);
          setError(null);
          setLoading(false);
        }
        return;
      }
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      try {
        let pending = inflightFieldLoadByToken.get(cacheKey);
        if (!pending) {
          pending = (async () => {
            const farmsRes = await axios.get(`${API_URL}/farms`, { headers, timeout: 8000 });
            const farmList: FarmSummary[] = Array.isArray(farmsRes.data?.data)
              ? farmsRes.data.data
              : [];
            const fieldMap: Record<string, FieldSummary[]> = {};
            await Promise.all(
              farmList.map(async (f) => {
                try {
                  const fRes = await axios.get(`${API_URL}/farms/${f._id}/fields`, {
                    headers,
                    timeout: 8000,
                  });
                  fieldMap[f._id] = Array.isArray(fRes.data?.data) ? fRes.data.data : [];
                } catch {
                  fieldMap[f._id] = [];
                }
              })
            );
            const entry: FieldCacheEntry = {
              expiresAt: Date.now() + FIELD_CACHE_TTL_MS,
              farms: farmList,
              fieldsByFarm: fieldMap,
            };
            fieldCacheByToken.set(cacheKey, entry);
            return entry;
          })().finally(() => {
            inflightFieldLoadByToken.delete(cacheKey);
          });
          inflightFieldLoadByToken.set(cacheKey, pending);
        }
        const entry = await pending;
        if (!active) return;
        setFarms(entry.farms);
        setFieldsByFarm(entry.fieldsByFarm);
        setError(null);
      } catch {
        if (active) setError('Could not load farms and fields.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const allOptions = farms.flatMap((farm) =>
    (fieldsByFarm[farm._id] || []).map((field) => ({ farm, field }))
  );

  const handleSelect = React.useCallback(
    (fieldId: string) => {
      setSelectedFieldId(fieldId);
      const match = allOptions.find((o) => o.field._id === fieldId);
      if (!match) {
        onChange({ farm: null, field: null, coordinates: null });
        return;
      }
      const coords =
        computeBoundaryCentroid(match.field.boundary) || match.farm.coordinates || null;
      onChange({ farm: match.farm, field: match.field, coordinates: coords });
    },
    [allOptions, onChange]
  );

  // Auto-select the sole field when explicitly opted in (e.g. pump control on /irrigation)
  useEffect(() => {
    if (!autoSelectSingleField || loading || error) return;
    if (allOptions.length !== 1) return;
    const currentId = value !== undefined ? value : selectedFieldId;
    if (currentId) return;
    const soleId = allOptions[0].field._id;
    if (autoSelectedFieldIdRef.current === soleId) return;
    autoSelectedFieldIdRef.current = soleId;
    handleSelect(soleId);
  }, [autoSelectSingleField, loading, error, allOptions, value, selectedFieldId, handleSelect]);

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center sm:justify-start text-xs text-gray-400 bg-gray-50/70 dark:bg-gray-800/30 px-3.5 py-2.5 min-h-[40px] rounded-xl border border-gray-200/70 dark:border-gray-700/70 w-full ${className}`}
      >
        <span className="leading-snug truncate">
          {t('fieldSelector.loading', 'Loading registered fields…')}
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`text-xs text-amber-600 ${className}`}>
        {t('fieldSelector.error', error)}
      </div>
    );
  }

  if (allOptions.length === 0) {
    return (
      <div
        className={`flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-1.5 sm:gap-3 text-center sm:text-left text-xs text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/50 px-3.5 py-2.5 min-h-[40px] rounded-xl border border-gray-200 dark:border-gray-700 w-full ${className}`}
      >
        <div className="flex items-center justify-center gap-1.5 min-w-0">
          <MapPin size={14} className="text-primary-500 shrink-0" />
          <span className="leading-snug">{t('fieldSelector.empty', 'No fields registered yet.')}</span>
        </div>
        <Link
          to="/farms"
          className="text-emerald-800 dark:text-emerald-300 font-bold hover:underline whitespace-nowrap shrink-0 leading-snug"
        >
          {t('fieldSelector.addCta', 'Add Farm & Field')}
        </Link>
      </div>
    );
  }

  return (
    <div className={`flex flex-col sm:flex-row sm:items-center gap-2 ${className}`}>
      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--af-text-secondary,rgb(107,114,128))] flex items-center gap-1.5 shrink-0">
        <MapPin size={13} className="text-[var(--af-primary,#477a46)]" />
        {displayLabel}
      </label>
      <select
        value={value !== undefined ? value : selectedFieldId}
        onChange={(e) => handleSelect(e.target.value)}
        className="af-field-select w-full sm:w-auto min-w-[230px] h-9 px-3 rounded-xl text-xs font-semibold focus:outline-none cursor-pointer"
      >
        {!(autoSelectSingleField && allOptions.length === 1) && (
          <option value="">{t('fieldSelector.allFields', 'All / Unspecified Field')}</option>
        )}
        {allOptions.map(({ farm, field }) => (
          <option key={field._id} value={field._id}>
            {farm.name} — {field.name} ({field.areaHectares} {t('fieldSelector.ha', 'ha')}
            {field.cropType ? `, ${localizeCrop(field.cropType, i18n.language)}` : ''})
          </option>
        ))}
      </select>
    </div>
  );
};

export default FieldSelector;
