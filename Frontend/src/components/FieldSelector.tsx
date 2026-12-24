import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { API_URL } from '../config';
import { computeBoundaryCentroid } from '../utils/geo';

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
}

const FieldSelector: React.FC<FieldSelectorProps> = ({
  value,
  onChange,
  label = 'Active Field',
  className = '',
}) => {
  const [farms, setFarms] = useState<FarmSummary[]>([]);
  const [fieldsByFarm, setFieldsByFarm] = useState<Record<string, FieldSummary[]>>({});
  const [selectedFieldId, setSelectedFieldId] = useState<string>(value || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const token = localStorage.getItem('agriflux-token');
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      const headers = { Authorization: `Bearer ${token}` };
      try {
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
        if (!active) return;
        setFarms(farmList);
        setFieldsByFarm(fieldMap);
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

  const handleSelect = (fieldId: string) => {
    setSelectedFieldId(fieldId);
    const match = allOptions.find((o) => o.field._id === fieldId);
    if (!match) {
      onChange({ farm: null, field: null, coordinates: null });
      return;
    }
    const coords = computeBoundaryCentroid(match.field.boundary) || match.farm.coordinates || null;
    onChange({ farm: match.farm, field: match.field, coordinates: coords });
  };

  if (loading) {
    return (
      <div className={`text-xs text-gray-400 ${className}`}>Loading registered fields…</div>
    );
  }

  if (error) {
    return <div className={`text-xs text-amber-600 ${className}`}>{error}</div>;
  }

  if (allOptions.length === 0) {
    return (
      <div
        className={`flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 ${className}`}
      >
        <MapPin size={14} className="text-primary-500 shrink-0" />
        <span>No fields registered yet.</span>
        <Link to="/farms" className="text-primary-600 font-bold hover:underline">
          Add Farm &amp; Field
        </Link>
      </div>
    );
  }

  return (
    <div className={`flex flex-col sm:flex-row sm:items-center gap-2 ${className}`}>
      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5 shrink-0">
        <MapPin size={13} className="text-primary-500" />
        {label}
      </label>
      <select
        value={value !== undefined ? value : selectedFieldId}
        onChange={(e) => handleSelect(e.target.value)}
        className="w-full sm:w-auto min-w-[240px] px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
      >
        <option value="">All / Unspecified Field</option>
        {allOptions.map(({ farm, field }) => (
          <option key={field._id} value={field._id}>
            {farm.name} — {field.name} ({field.areaHectares} ha
            {field.cropType ? `, ${field.cropType}` : ''})
          </option>
        ))}
      </select>
    </div>
  );
};

export default FieldSelector;
