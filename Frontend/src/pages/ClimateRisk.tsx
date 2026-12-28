import React, { useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { CloudLightning, Sun, AlertCircle, RefreshCw, MapPin } from 'lucide-react';
import { API_URL } from '../config';
import FieldSelector from '../components/FieldSelector';
import { getInMemoryToken } from '../lib/authToken';

interface LiveForecastDay {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  precipitationMm: number;
  windSpeedMaxKmh: number;
}

interface LiveWeatherResp {
  success: boolean;
  provider: string;
  dataType: string;
  coordinates: { latitude: number; longitude: number };
  issueTime: string;
  cached: boolean;
  current?: {
    time: string;
    temperatureC: number;
    relativeHumidityPct: number;
    precipitationMm: number;
    windSpeedKmh: number;
  };
  dailyForecast: LiveForecastDay[];
}

interface ClimateRiskResp {
  riskScore: number;
  alerts: { type: string; title: string; body: string }[];
}

const ClimateRisk: React.FC = () => {
  const { t } = useTranslation();
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weather, setWeather] = useState<LiveWeatherResp | null>(null);
  const [risk, setRisk] = useState<ClimateRiskResp | null>(null);

  const fetchWeatherAndRisk = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);

    const parsedLat = Number(lat);
    const parsedLon = Number(lon);
    if (!lat.trim() || !lon.trim() || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLon)) {
      setError('Enter valid numeric latitude and longitude for your farm location.');
      return;
    }

    setLoading(true);
    try {
      const wRes = await axios.get(`${API_URL}/environmental/weather/live`, {
        params: { lat: parsedLat, lon: parsedLon },
        timeout: 10000,
      });
      setWeather(wRes.data);

      const token = getInMemoryToken();
      if (wRes.data?.current) {
        const totalRain7d = (wRes.data.dailyForecast || []).reduce(
          (acc: number, d: LiveForecastDay) => acc + (d.precipitationMm || 0),
          0
        );
        const rRes = await axios.post(
          `${API_URL}/ai/climate-risk`,
          {
            temperature: wRes.data.current.temperatureC,
            humidity: wRes.data.current.relativeHumidityPct,
            rainfall: totalRain7d,
            windSpeed: wRes.data.current.windSpeedKmh,
          },
          { headers: token ? { Authorization: `Bearer ${token}` } : {}, timeout: 8000 }
        );
        setRisk(rRes.data);
      } else {
        setRisk(null);
      }
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || err.response?.data?.error || err.message
        : 'Unable to fetch Open-Meteo forecast.';
      setError(msg);
      setWeather(null);
      setRisk(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="page-header flex items-center gap-3">
            <Sun className="text-primary-600 dark:text-primary-400" />
            {t('climate.title', 'Climate Risk & Live Forecast')}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm font-medium">
            {t('climate.subtitle', 'Open-Meteo live forecast & backend rule-based risk evaluation')}
          </p>
        </div>
        <span className="badge-blue py-1.5 px-3 text-xs">
          {weather ? (weather.cached ? 'Cached Forecast (10m)' : 'Open-Meteo Forecast') : 'Enter Coordinates'}
        </span>
      </div>

      {/* Select a registered field/farm to auto-fill verified coordinates */}
      <FieldSelector
        label="Load Coordinates From Field"
        onChange={({ coordinates }) => {
          if (coordinates) {
            setLat(String(coordinates.latitude));
            setLon(String(coordinates.longitude));
          }
        }}
      />

      {/* Explicit Coordinate Input — Never hardcodes a single city for all farms */}
      <form onSubmit={fetchWeatherAndRisk} className="card flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
        <div className="flex-1">
          <label htmlFor="climate-lat" className="label flex items-center gap-1">
            <MapPin size={12} /> Latitude (-90 to 90)
          </label>
          <input
            id="climate-lat"
            type="number"
            step="any"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="e.g. 10.7909"
            className="input-field w-full"
            required
          />
        </div>
        <div className="flex-1">
          <label htmlFor="climate-lon" className="label flex items-center gap-1">
            <MapPin size={12} /> Longitude (-180 to 180)
          </label>
          <input
            id="climate-lon"
            type="number"
            step="any"
            value={lon}
            onChange={(e) => setLon(e.target.value)}
            placeholder="e.g. 79.0981"
            className="input-field w-full"
            required
          />
        </div>
        <button type="submit" disabled={loading} className="btn-primary flex items-center justify-center gap-2">
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Load Forecast &amp; Risk
        </button>
      </form>

      {error && (
        <div className="card border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 flex items-center gap-2 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {!weather && !loading && !error && (
        <div className="card border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 text-sm text-amber-800 dark:text-amber-300">
          Enter your farm or field coordinates to fetch a real Open-Meteo 7-day forecast and calculate climate risk via{' '}
          <code>POST /api/ai/climate-risk</code>. Hardcoded mock charts have been removed.
        </div>
      )}

      {weather && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="card text-center space-y-2">
              <CloudLightning className="mx-auto text-amber-500" size={28} />
              <p className="text-xs font-bold uppercase text-gray-400">Rule-Based Risk Score</p>
              <p className="text-4xl font-black font-display text-gray-900 dark:text-white">
                {risk ? `${risk.riskScore}/100` : 'Sign in for risk'}
              </p>
              <p className="text-[11px] text-gray-500">
                Source: {weather.provider} • Issued {new Date(weather.issueTime).toLocaleString()}
              </p>
              {weather.current && (
                <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                  <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800">
                    Temp: <strong>{weather.current.temperatureC}°C</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800">
                    Humidity: <strong>{weather.current.relativeHumidityPct}%</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800">
                    Precip: <strong>{weather.current.precipitationMm} mm</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800">
                    Wind: <strong>{weather.current.windSpeedKmh} km/h</strong>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 space-y-3">
              {(risk?.alerts || []).map((a, i) => (
                <div key={i} className="card border border-gray-200 dark:border-gray-700">
                  <p className="font-bold text-sm">{a.title}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">{a.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h3 className="section-header mb-4">7-Day Temperature &amp; Rainfall Forecast (Open-Meteo)</h3>
            <div className="h-[260px] w-full" role="img" aria-label="7-Day Temperature and Rainfall Forecast">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weather.dailyForecast} accessibilityLayer={false}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="tempMaxC" name="Max Temp (°C)" fill="#f97316" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="tempMinC" name="Min Temp (°C)" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="precipitationMm" name="Rain (mm)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ClimateRisk;
