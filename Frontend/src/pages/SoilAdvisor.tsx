import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import {
  FlaskConical,
  AlertTriangle,
  CheckCircle,
  TrendingUp,
  Droplets,
  Sprout,
  Microscope,
  Camera,
  Activity,
  Search,
  FileText,
} from 'lucide-react';
import ReportModal from '../components/ReportModal';
import FieldSelector from '../components/FieldSelector';

interface SoilInput {
  salinity: string;
  ph: string;
  moisture: string;
  waterLevel: string;
  germination: string;
  region: string;
}

interface CropRec {
  name: string;
  emoji: string;
  score: number;
  suitability: string;
  guidance: string;
  soilPrep: string;
  waterReq: string;
  yieldPotential: string;
  tenYearTrend: string;
  color: string;
}

const SoilAdvisor: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'soil' | 'plant'>('soil');
  const [input, setInput] = useState<SoilInput>({
    salinity: '',
    ph: '',
    moisture: '',
    waterLevel: '',
    germination: '',
    region: 'Karnataka',
  });
  const [recs, setRecs] = useState<CropRec[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [alerts, setAlerts] = useState<string[]>([]);
  const [selectedReport, setSelectedReport] = useState<{
    title: string;
    content: React.ReactNode;
  } | null>(null);
  const [reportStats, setReportStats] = useState<{
    ph: number;
    nitrogen: number | null;
    potassium: number | null;
    salinity: number;
    moisture: number;
  }>({
    ph: 6.8,
    nitrogen: null,
    potassium: null,
    salinity: 1.2,
    moisture: 65,
  });

  // Plant Analysis State
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [lastUploadMeta, setLastUploadMeta] = useState<{
    dataUrl: string;
    mimeType: string;
    filename: string;
  } | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanResult, setScanResult] = useState<{
    health: string;
    issues: string[];
    nutrition: string;
    persisted?: boolean;
    persistenceWarning?: string;
    isError?: boolean;
  } | null>(null);
  const [serviceStatus, setServiceStatus] = useState<{
    reachable: boolean;
    modelLoaded: boolean;
    checked: boolean;
    threshold?: number;
  }>({ reachable: false, modelLoaded: false, checked: false });
  const [assessmentHistory, setAssessmentHistory] = useState<
    Array<{
      _id: string;
      status: string;
      predictedClass: string | null;
      confidence: number;
      modelVersion: string;
      createdAt: string;
    }>
  >([]);

  const fetchDiseaseContext = React.useCallback(async () => {
    const token = localStorage.getItem('agriflux-token');
    if (!token) {
      setServiceStatus({ reachable: false, modelLoaded: false, checked: true });
      setAssessmentHistory([]);
      return;
    }
    const headers = { Authorization: `Bearer ${token}` };
    try {
      const [statusRes, historyRes] = await Promise.allSettled([
        axios.get(`${API_URL}/disease/status`, { headers, timeout: 5000 }),
        axios.get(`${API_URL}/disease/history`, { headers, timeout: 6000 }),
      ]);
      if (statusRes.status === 'fulfilled') {
        setServiceStatus({
          reachable: Boolean(statusRes.value.data?.serviceReachable),
          modelLoaded: Boolean(statusRes.value.data?.modelLoaded),
          checked: true,
          threshold: statusRes.value.data?.inconclusiveThreshold,
        });
      } else {
        setServiceStatus({ reachable: false, modelLoaded: false, checked: true });
      }
      if (historyRes.status === 'fulfilled' && Array.isArray(historyRes.value.data?.data)) {
        setAssessmentHistory(historyRes.value.data.data);
      }
    } catch {
      setServiceStatus({ reachable: false, modelLoaded: false, checked: true });
    }
  }, []);

  React.useEffect(() => {
    if (mode === 'plant') {
      void fetchDiseaseContext();
    }
  }, [mode, fetchDiseaseContext]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setScanResult({
        health: 'Unsupported Image Format',
        issues: ['Please upload a JPEG, PNG, or WebP leaf image.'],
        nutrition: 'No analysis request was sent.',
        isError: true,
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setScanResult({
        health: 'Image Too Large',
        issues: ['Maximum upload size is 10 MB.'],
        nutrition: 'No analysis request was sent.',
        isError: true,
      });
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      setUploadedImage(dataUrl);
      setLastUploadMeta({ dataUrl, mimeType: file.type, filename: file.name });
      void startScanning(dataUrl, file.type, file.name);
    };
    reader.readAsDataURL(file);
  };

  const startScanning = async (dataUrl: string, mimeType: string, filename: string) => {
    setIsScanning(true);
    setScanProgress(35);
    setScanResult(null);
    try {
      const token = localStorage.getItem('agriflux-token');
      if (!token) {
        setScanResult({
          health: 'Sign In Required',
          issues: ['Please sign in to submit a leaf image for disease analysis.'],
          nutrition: 'No analysis executed.',
          isError: true,
        });
        return;
      }
      const res = await axios.post(
        `${API_URL}/disease/predict`,
        {
          imageBase64: dataUrl,
          mimeType,
          filename,
          ...(selectedFieldId ? { fieldId: selectedFieldId } : {}),
        },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 25000 }
      );
      setScanProgress(100);
      const data = res.data;
      const rawNote =
        typeof data.rawConfidence === 'number'
          ? ` (raw softmax: ${(data.rawConfidence * 100).toFixed(1)}%)`
          : '';
      if (data.status === 'inconclusive') {
        setScanResult({
          health: `Inconclusive (Calibrated score: ${(data.confidence * 100).toFixed(1)}%${rawNote})`,
          issues: [
            'Model score is below the provisional safety threshold — no definitive disease diagnosis issued.',
            ...(Array.isArray(data.limitations) ? data.limitations : []),
          ],
          nutrition: `Model: ${data.modelVersion || 'unknown'} • Verify symptoms with a qualified agronomist.`,
          persisted: Boolean(data.persisted),
          persistenceWarning: data.persistenceWarning,
        });
      } else {
        const alts = Array.isArray(data.alternatives)
          ? data.alternatives.map(
              (a: { class: string; confidence: number }) =>
                `${a.class}: ${(a.confidence * 100).toFixed(1)}%`
            )
          : [];
        setScanResult({
          health: `${data.predictedClass} (${(data.confidence * 100).toFixed(1)}% calibrated score${rawNote})`,
          issues: [...alts, ...(Array.isArray(data.limitations) ? data.limitations : [])],
          nutrition: `Model version: ${data.modelVersion || 'unknown'} • Score is NOT a guaranteed diagnostic certainty.`,
          persisted: Boolean(data.persisted),
          persistenceWarning: data.persistenceWarning,
        });
      }
      if (data.persisted) {
        void fetchDiseaseContext();
      }
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || err.message
        : 'Disease analysis service is temporarily unavailable.';
      setScanResult({
        health: 'Analysis Unavailable',
        issues: [
          msg,
          'No diagnosis was generated. Please ensure the photo is clear and well-lit, or try again shortly.',
        ],
        nutrition: 'If the problem persists, please contact support or consult a local agronomist.',
        isError: true,
      });
    } finally {
      setIsScanning(false);
    }
  };

  const getRecommendations = (data: SoilInput): CropRec[] => {
    const sal = parseFloat(data.salinity);
    const ph = parseFloat(data.ph);
    const moist = parseFloat(data.moisture);
    const water = parseFloat(data.waterLevel);
    const germ = parseFloat(data.germination);

    const all: CropRec[] = [
      {
        name: 'Rice',
        emoji: '🌾',
        score: 0,
        suitability: '',
        guidance:
          'Paddy thrives in high moisture, neutral to slightly acidic soils. Use SRI method to maximise yield with reduced water.',
        soilPrep: 'Puddle soil 2 weeks before transplant. Apply 25 kg/ha zinc sulphate.',
        waterReq: '1,200–2,000 mm/season',
        yieldPotential: '5–8 MT/ha',
        tenYearTrend:
          'Stable demand; MSP raised 8% avg over last 10 years. Export demand rising for Basmati.',
        color: 'from-green-500 to-green-400',
      },
      {
        name: 'Wheat',
        emoji: '🌿',
        score: 0,
        suitability: '',
        guidance:
          'Well-drained loamy soil, low-medium salinity. Sow October–November for best yield. Use DBW 222 or HD 3226 varieties.',
        soilPrep: 'Deep ploughing + 2 tons FYM. Apply NPK 120:60:40 kg/ha.',
        waterReq: '450–650 mm (4–6 irrigations)',
        yieldPotential: '4–6 MT/ha',
        tenYearTrend:
          'Consistent MSP growth, 6.5% avg CAGR. Climate stress reducing N-India yields; technology gap = opportunity.',
        color: 'from-amber-500 to-amber-400',
      },
      {
        name: 'Cotton',
        emoji: '🌱',
        score: 0,
        suitability: '',
        guidance:
          'Tolerates moderate salinity and alkalinity. Deep black cotton soil preferred. Use BT varieties for pest management.',
        soilPrep: 'Deep summer ploughing. Apply 10 tons FYM + neem cake.',
        waterReq: '700–1,200 mm (drip preferred)',
        yieldPotential: '1.8–2.5 MT/ha seed cotton',
        tenYearTrend:
          'Export earnings volatile; domestic textile demand strong. GMO technology providing 15% yield advantage.',
        color: 'from-blue-500 to-blue-400',
      },
      {
        name: 'Maize',
        emoji: '🌽',
        score: 0,
        suitability: '',
        guidance:
          'Well-drained soil, tolerant of moderate moisture. Suitable for a wide pH range. Excellent feed crop with rising demand.',
        soilPrep: 'Add 2–3 tonnes FYM pre-sowing. NPK 150:75:75 kg/ha.',
        waterReq: '600–900 mm',
        yieldPotential: '6–10 MT/ha (hybrid)',
        tenYearTrend:
          'Ethanol blending policy driving 30% demand surge. Contract farming opportunities with poultry and ethanol plants growing rapidly.',
        color: 'from-yellow-500 to-yellow-400',
      },
      {
        name: 'Sunflower',
        emoji: '🌻',
        score: 0,
        suitability: '',
        guidance:
          'Drought-tolerant, suits well-drained soil. Sensitive to waterlogging. Good rotation crop for soil health.',
        soilPrep: '1 tonne FYM + 40 kg P2O5/ha pre-sowing. Boron foliar spray at bud stage.',
        waterReq: '500–750 mm (5–6 irrigations)',
        yieldPotential: '1.5–2.5 MT/ha',
        tenYearTrend:
          'Edible oil import dependency creating strong domestic price support. 10-year avg price up 12% CAGR.',
        color: 'from-orange-500 to-orange-400',
      },
      {
        name: 'Soybean',
        emoji: '🫘',
        score: 0,
        suitability: '',
        guidance:
          'Legume — fixes nitrogen and improves soil. Moderate moisture requirement. Short germination period ideal for quick rotation.',
        soilPrep: 'Rhizobium seed treatment. Add 20 kg P and K each/ha.',
        waterReq: '600–700 mm',
        yieldPotential: '1.5–3 MT/ha',
        tenYearTrend:
          'Protein meal exports booming. MSP revised up 10% in 2023. Strong demand from poultry feed industry.',
        color: 'from-brown-500 to-earth-400',
      },
      {
        name: 'Barley',
        emoji: '🌾',
        score: 0,
        suitability: '',
        guidance:
          'High salinity tolerance (up to 8 dS/m). Cool season crop. Suitable for alkaline soils (pH up to 8.5). Ideal for saline-alkali reclamation.',
        soilPrep: 'Gypsum application (2.5 t/ha) for alkali soils. Balance K before sowing.',
        waterReq: '350–500 mm',
        yieldPotential: '3–5 MT/ha',
        tenYearTrend:
          'Specialty barley for malt and beer industry commands premium of 40–60% above feed grade. Niche market growing.',
        color: 'from-lime-500 to-lime-400',
      },
      {
        name: 'Sugarcane',
        emoji: '🎋',
        score: 0,
        suitability: '',
        guidance:
          'High water requirement but tolerates waterlogging for short periods. Plant in February or October. Ratoon crop helps cut costs.',
        soilPrep: 'Deep furrow planting, 5 t FYM. Trash mulching conserves moisture.',
        waterReq: '1,500–2,500 mm',
        yieldPotential: '70–100 MT/ha cane',
        tenYearTrend:
          'FRP revised annually. Ethanol policy guarantees offtake. Co-gen power adds revenue stream. Long-term price stable.',
        color: 'from-teal-500 to-teal-400',
      },
    ];

    return all
      .map((crop) => {
        let s = 70;
        if (crop.name === 'Rice') {
          if (sal <= 2) s += 15;
          else if (sal <= 4) s += 5;
          else s -= 20;
          if (ph >= 5.0 && ph <= 7) s += 10;
          else s -= 10;
          if (moist >= 70) s += 10;
          else s -= 15;
        } else if (crop.name === 'Soybean') {
          if (ph >= 6.0 && ph <= 7.5) s += 15;
          else s -= 10;
          if (sal <= 2.5) s += 10;
          else s -= 15;
          if (moist >= 50 && moist <= 75) s += 10;
          else s -= 10;
        } else if (crop.name === 'Barley') {
          if (sal >= 4) s += 20;
          else s += 5;
          if (ph >= 7 && ph <= 8.5) s += 15;
          else s -= 5;
        } else if (crop.name === 'Cotton') {
          if (sal >= 2 && sal <= 6) s += 10;
          if (moist >= 40 && moist <= 65) s += 10;
          else s -= 5;
          if (water > 1.5) s -= 15;
        } else if (crop.name === 'Wheat') {
          if (sal <= 3) s += 15;
          else s -= 15;
          if (ph >= 6 && ph <= 7.5) s += 10;
          if (germ <= 7) s += 10;
        } else if (crop.name === 'Maize') {
          if (sal <= 2) s += 10;
          if (moist >= 50 && moist <= 70) s += 10;
          if (water < 1) s -= 10;
        } else if (crop.name === 'Sugarcane') {
          if (moist >= 70) s += 15;
          if (water <= 1) s += 10;
        } else if (crop.name === 'Sunflower') {
          if (moist <= 55 && water > 1.5) s -= 15;
          if (ph >= 6 && ph <= 7.8) s += 10;
        }

        s = Math.max(20, Math.min(98, s));
        let suit: string;
        if (s >= 80) suit = 'Excellent';
        else if (s >= 65) suit = 'Good';
        else if (s >= 45) suit = 'Moderate';
        else suit = 'Low';

        return { ...crop, score: s, suitability: suit };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setInput((p) => ({ ...p, [e.target.name]: e.target.value }));

  const analyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const warns: string[] = [];
    if (parseFloat(input.salinity) > 6)
      warns.push(
        '⚠️ High salinity detected. Consider leaching with fresh water and gypsum treatment before planting.'
      );
    if (parseFloat(input.ph) > 8.5)
      warns.push(
        '⚠️ Highly alkaline soil. Apply gypsum (2–4 t/ha) and sulphur to reduce pH before sowing.'
      );
    if (parseFloat(input.ph) < 5.0)
      warns.push(
        '⚠️ Highly acidic soil (pH < 5.0). Lime application recommended at 1–2 tonnes/ha to improve nutrient availability.'
      );
    if (parseFloat(input.moisture) < 30)
      warns.push(
        '⚠️ Low soil moisture. Schedule irrigation or mulching before planting to avoid germination failure.'
      );
    if (parseFloat(input.waterLevel) < 0.5)
      warns.push(
        '⚠️ Very shallow water table — waterlogging risk. Raised-bed farming recommended.'
      );
    setAlerts(warns);

    setReportStats({
      ph: parseFloat(input.ph) || 6.8,
      nitrogen: null, // Telemetry form does not include laboratory soil N; avoid fabricating from germination
      potassium: null, // Telemetry form does not include laboratory soil K; avoid fabricating from moisture
      salinity: parseFloat(input.salinity) || 1.2,
      moisture: parseFloat(input.moisture) || 65,
    });

    await new Promise((r) => setTimeout(r, 1200));
    setRecs(getRecommendations(input));
    setLoading(false);
  };

  const regions = [
    'Karnataka',
    'Punjab',
    'Maharashtra',
    'Uttar Pradesh',
    'Rajasthan',
    'Andhra Pradesh',
    'Tamil Nadu',
    'Bihar',
    'Madhya Pradesh',
    'Gujarat',
  ];

  return (
    <div className="space-y-6">
      {/* Header — Standardized */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
        <div>
          <h1 className="page-header flex items-center gap-3">
            <FlaskConical className="text-primary-600 dark:text-primary-400" />
            {t('soilAdvisor.title')}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm font-medium">
            {t('soilAdvisor.subtitle')}
          </p>
        </div>
        <div className="flex items-center justify-center md:justify-start gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl border border-gray-200 dark:border-gray-700 h-fit">
          <button
            onClick={() => setMode('soil')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${mode === 'soil' ? 'bg-white dark:bg-gray-700 shadow-sm text-primary-600' : 'text-gray-500 hover:text-gray-700'}`}
          >
            {t('soilAdvisor.soilAnalysis')}
          </button>
          <button
            onClick={() => setMode('plant')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${mode === 'plant' ? 'bg-white dark:bg-gray-700 shadow-sm text-primary-600' : 'text-gray-500 hover:text-gray-700'}`}
          >
            {t('soilAdvisor.plantHealth')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {mode === 'soil' ? (
            <div className="space-y-6">
              <div className="card">
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-3 bg-amber-100 dark:bg-amber-900/30 rounded-2xl text-amber-600">
                    <FlaskConical size={24} />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-gray-900 dark:text-white">
                      {t('soilAdvisor.soilReport')}
                    </h2>
                    <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">
                      {t('soilAdvisor.lastUpdated')}: 2 {t('common.daysAgo')}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  {[
                    {
                      label: 'pH Level',
                      value: reportStats.ph.toFixed(1),
                      status:
                        reportStats.ph < 5.0
                          ? 'Highly Acidic'
                          : reportStats.ph < 6.0
                            ? 'Acidic'
                            : reportStats.ph > 8.0
                              ? 'Alkaline'
                              : 'Optimal',
                      color:
                        reportStats.ph < 5.0 || reportStats.ph > 8.0
                          ? 'text-red-500'
                          : 'text-green-500',
                    },
                    {
                      label: 'Nitrogen (N)',
                      value: reportStats.nitrogen !== null ? `${reportStats.nitrogen}%` : 'Not Measured',
                      status:
                        reportStats.nitrogen === null
                          ? 'Lab Test Required'
                          : reportStats.nitrogen < 30
                            ? 'Deficient'
                            : reportStats.nitrogen > 75
                              ? 'Abundant'
                              : 'Optimal',
                      color:
                        reportStats.nitrogen === null
                          ? 'text-amber-500'
                          : reportStats.nitrogen < 30
                            ? 'text-red-500'
                            : 'text-green-500',
                    },
                    {
                      label: 'Potassium (K)',
                      value: reportStats.potassium !== null ? `${reportStats.potassium}%` : 'Not Measured',
                      status:
                        reportStats.potassium === null
                          ? 'Lab Test Required'
                          : reportStats.potassium < 35
                            ? 'Deficient'
                            : reportStats.potassium > 80
                              ? 'High'
                              : 'Optimal',
                      color:
                        reportStats.potassium === null
                          ? 'text-amber-500'
                          : reportStats.potassium < 35
                            ? 'text-red-500'
                            : 'text-green-500',
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="p-3 rounded-2xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 hover:shadow-sm transition-all group/stat cursor-default"
                    >
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">
                        {stat.label}
                      </p>
                      <p className="text-2xl font-black text-gray-900 dark:text-white group-hover/stat:text-primary-600 transition-colors">
                        {stat.value}
                      </p>
                      <p className={`text-[11px] font-bold ${stat.color} mt-1`}>{stat.status}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-4">
                  <h3 className="section-header">{t('soilAdvisor.recommendations')}</h3>
                  <div className="p-3 rounded-2xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 flex gap-4">
                    <div className="p-2 bg-white dark:bg-gray-800 rounded-xl h-fit shadow-sm">
                      <Droplets size={20} className="text-primary-500" />
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 dark:text-white text-sm">
                        {t('soilAdvisor.irrigationStrategy')}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                        Based on current moisture levels, increase watering cycles by 15% for the
                        next 3 days to support peak growth phase.
                      </p>
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 flex gap-4">
                    <div className="p-2 bg-white dark:bg-gray-800 rounded-xl h-fit shadow-sm">
                      <Sprout size={20} className="text-amber-500" />
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 dark:text-white text-sm">
                        {t('soilAdvisor.fertilizerPlan')}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                        Apply 2.5kg/acre of Phosphorus-rich organic compost to address soil
                        deficiency detected in northern plot B-12.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Manual Analysis Form */}
              <div className="card">
                <h3 className="section-header mb-4 flex items-center gap-2">
                  <FlaskConical size={16} className="text-primary-500" />{' '}
                  {t('soilAdvisor.manualInput')}
                </h3>
                <form onSubmit={analyze} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label">{t('soilAdvisor.salinity', 'Salinity (dS/m)')}</label>
                    <input
                      name="salinity"
                      type="number"
                      step="0.1"
                      className="input-field"
                      value={input.salinity}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">{t('soilAdvisor.phLevel', 'pH Level')}</label>
                    <input
                      name="ph"
                      type="number"
                      step="0.1"
                      className="input-field"
                      value={input.ph}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">{t('soilAdvisor.moisture', 'Moisture (%)')}</label>
                    <input
                      name="moisture"
                      type="number"
                      className="input-field"
                      value={input.moisture}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">{t('soilAdvisor.waterTable', 'Water Table (m)')}</label>
                    <input
                      name="waterLevel"
                      type="number"
                      step="0.1"
                      className="input-field"
                      value={input.waterLevel}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">{t('soilAdvisor.germinationRate', 'Germination Rate (%)')}</label>
                    <input
                      name="germination"
                      type="number"
                      className="input-field"
                      value={input.germination}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">{t('soilAdvisor.region', 'Region')}</label>
                    <select
                      name="region"
                      className="input-field"
                      value={input.region}
                      onChange={handleChange}
                    >
                      {regions.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <button type="submit" disabled={loading} className="btn-primary w-full py-3">
                      {loading ? t('common.loading') : t('soilAdvisor.getAIRecommendation')}
                    </button>
                  </div>
                </form>
              </div>

              {/* Recommendations Grid */}
              {recs && (
                <div className="space-y-4">
                  {alerts.map((a, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-xl bg-white dark:bg-gray-800 border border-red-100 dark:border-red-800/50 text-red-700 dark:text-red-400 text-xs font-bold flex items-center gap-2 shadow-sm"
                    >
                      <AlertTriangle size={14} /> {a}
                    </div>
                  ))}
                  <div className="grid grid-cols-1 gap-4">
                    {recs.map((rec, i) => (
                      <div
                        key={rec.name}
                        className="card border-l-4 border-l-primary-500 cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all group"
                        onClick={() =>
                          setSelectedReport({
                            title: `${rec.name} Suitability Report`,
                            content: (
                              <div className="space-y-6 text-gray-700 dark:text-gray-300">
                                <div className="p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-sm">
                                  <h4 className="font-bold text-primary-700 dark:text-primary-400 mb-2 flex items-center gap-2">
                                    <Sprout size={18} /> {t('soilAdvisor.primaryGuidance', 'Primary Guidance')}
                                  </h4>
                                  <p className="text-sm font-medium">{rec.guidance}</p>
                                </div>
                                <div>
                                  <h4 className="font-bold border-b border-gray-200 dark:border-gray-700 pb-2 mb-3">
                                    {t('soilAdvisor.agronomicReqs', 'Agronomic Requirements')}
                                  </h4>
                                  <ul className="space-y-3 text-sm">
                                    <li className="flex gap-2">
                                      <CheckCircle
                                        size={16}
                                        className="text-green-500 shrink-0 mt-0.5"
                                      />{' '}
                                      <strong>{t('soilAdvisor.soilPrep', 'Soil Preparation:')}</strong> {rec.soilPrep}
                                    </li>
                                    <li className="flex gap-2">
                                      <CheckCircle
                                        size={16}
                                        className="text-green-500 shrink-0 mt-0.5"
                                      />{' '}
                                      <strong>{t('soilAdvisor.waterReq', 'Water Requirement:')}</strong> {rec.waterReq}
                                    </li>
                                    <li className="flex gap-2">
                                      <CheckCircle
                                        size={16}
                                        className="text-green-500 shrink-0 mt-0.5"
                                      />{' '}
                                      <strong>{t('soilAdvisor.yieldPotential', 'Yield Potential:')}</strong> {rec.yieldPotential}
                                    </li>
                                  </ul>
                                </div>
                                <div className="p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-sm">
                                  <h4 className="font-bold text-amber-700 dark:text-amber-500 mb-2 flex items-center gap-2">
                                    <TrendingUp size={18} /> {t('soilAdvisor.tenYearTrend', '10-Year Market Trend')}
                                  </h4>
                                  <p className="text-sm font-bold">{rec.tenYearTrend}</p>
                                </div>
                              </div>
                            ),
                          })
                        }
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <span className="text-3xl">{rec.emoji}</span>
                            <div>
                              <h4 className="font-black text-gray-900 dark:text-white group-hover:text-primary-600 transition-colors">
                                #{i + 1} {rec.name}
                              </h4>
                              <div className="flex items-center gap-2 mt-1">
                                <div className="h-1.5 w-24 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full bg-gradient-to-r ${rec.color}`}
                                    style={{ width: `${rec.score}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-bold text-gray-400">
                                  {rec.score}% Match
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-lg bg-primary-100 dark:bg-primary-900/30 text-primary-600">
                              {rec.suitability}
                            </span>
                            <span className="text-[10px] bg-gray-100 dark:bg-gray-800 text-gray-500 px-2 py-1 rounded-md flex items-center gap-1 font-bold group-hover:text-primary-600 transition-colors hidden sm:flex">
                              <FileText size={10} /> View Report
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-3 leading-relaxed">
                          {rec.guidance.substring(0, 90)}...
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                          <div>
                            <p className="text-[10px] font-bold text-gray-400 uppercase">
                              {t('soilAdvisor.waterReq')}
                            </p>
                            <p className="text-xs font-bold">{rec.waterReq.split(' ')[0]}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold text-gray-400 uppercase">
                              {t('soilAdvisor.yieldPotential')}
                            </p>
                            <p className="text-xs font-bold">{rec.yieldPotential.split(' ')[0]}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="card">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 bg-primary-100 dark:bg-primary-900/30 rounded-2xl text-primary-600">
                  <Microscope size={24} />
                </div>
                <div>
                  <h2 className="text-xl font-black text-gray-900 dark:text-white">
                    {t('soilAdvisor.plantAnalysis')}
                  </h2>
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">
                    Real FastAPI Inference — Requires Trained Model Artifact
                  </p>
                </div>
              </div>

              <div className="relative aspect-video rounded-3xl bg-gray-900 overflow-hidden group mb-6 border-2 border-gray-100 dark:border-gray-800 shadow-inner">
                {uploadedImage ? (
                  <img
                    src={uploadedImage}
                    alt="Uploaded Plant"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-center text-white/50">
                      <Camera size={48} className="mx-auto mb-2 opacity-20" />
                      <p className="text-xs font-bold uppercase tracking-widest">
                        {t('soilAdvisor.uploadScan')}
                      </p>
                    </div>
                  </div>
                )}

                {isScanning && (
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center">
                    <div className="w-full max-w-xs space-y-4">
                      <div className="relative h-1 w-full bg-white/20 rounded-full overflow-hidden">
                        <div
                          className="absolute inset-y-0 left-0 bg-primary-500 transition-all duration-300"
                          style={{ width: `${scanProgress}%` }}
                        />
                      </div>
                      <p className="text-xs font-black text-white uppercase tracking-widest animate-pulse">
                        DEMO SIMULATION ACTIVE... {scanProgress}%
                      </p>
                    </div>
                    {/* Scanner Beam Animation */}
                    <div className="absolute top-0 left-0 w-full h-1 bg-primary-400/50 shadow-[0_0_20px_#22c55e] animate-scan-beam" />
                  </div>
                )}

                {!uploadedImage && !isScanning && (
                  <label className="absolute inset-0 cursor-pointer opacity-0">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                )}

                <div className="absolute top-4 right-4 bg-primary-500 text-white text-[10px] font-bold px-2 py-1 rounded-full shadow-lg">
                  {isScanning ? 'SCANNING...' : uploadedImage ? 'IMAGE LOADED' : 'READY'}
                </div>
              </div>

              <FieldSelector
                value={selectedFieldId}
                onChange={({ field }) => setSelectedFieldId(field?._id || '')}
                label="Link to Field (Optional)"
                className="mb-3"
              />

              {serviceStatus.checked && (
                <div className="mb-3 flex items-center justify-between text-[11px] font-bold">
                  <span
                    className={`px-2.5 py-1 rounded-full ${
                      serviceStatus.reachable && serviceStatus.modelLoaded
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
                    }`}
                  >
                    {serviceStatus.reachable && serviceStatus.modelLoaded
                      ? 'Analysis Service Online (EfficientNet-B0)'
                      : 'Analysis Service Offline'}
                  </span>
                  {typeof serviceStatus.threshold === 'number' && (
                    <span className="text-gray-400">
                      Safety threshold: {(serviceStatus.threshold * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
              )}

              {scanResult ? (
                <div className="space-y-4 animate-slide-up-fade">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-primary-50 dark:bg-primary-900/10 border border-primary-100 dark:border-primary-800/50">
                      <div className="flex items-center gap-2 mb-2">
                        <Activity size={14} className="text-primary-500" />
                        <h4 className="text-[10px] font-black text-gray-500 uppercase tracking-widest">
                          Health Status
                        </h4>
                      </div>
                      <p className="text-sm font-black text-gray-900 dark:text-white">
                        {scanResult.health}
                      </p>
                      {!scanResult.isError && (
                        <p
                          className={`mt-2 text-[10px] font-bold ${
                            scanResult.persisted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {scanResult.persisted
                            ? 'Saved to your assessment history'
                            : scanResult.persistenceWarning || 'Not saved to history'}
                        </p>
                      )}
                    </div>
                    <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-800/50">
                      <div className="flex items-center gap-2 mb-2">
                        <AlertTriangle size={14} className="text-amber-500" />
                        <h4 className="text-[10px] font-black text-gray-500 uppercase tracking-widest">
                          Detected Issues
                        </h4>
                      </div>
                      <div className="space-y-1">
                        {scanResult.issues.map((issue, idx) => (
                          <p
                            key={idx}
                            className="text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5"
                          >
                            <div className="w-1 h-1 bg-amber-500 rounded-full" /> {issue}
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-800/50">
                    <div className="flex items-center gap-2 mb-2">
                      <FlaskConical size={14} className="text-blue-500" />
                      <h4 className="text-[10px] font-black text-gray-500 uppercase tracking-widest">
                        Model Notes
                      </h4>
                    </div>
                    <p className="text-xs font-bold text-blue-800 dark:text-blue-400 leading-relaxed">
                      {scanResult.nutrition}
                    </p>
                  </div>
                  {scanResult.isError && lastUploadMeta && (
                    <button
                      onClick={() =>
                        void startScanning(
                          lastUploadMeta.dataUrl,
                          lastUploadMeta.mimeType,
                          lastUploadMeta.filename
                        )
                      }
                      className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black transition-all"
                    >
                      Retry Analysis
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setUploadedImage(null);
                      setLastUploadMeta(null);
                      setScanResult(null);
                    }}
                    className="w-full py-3 rounded-xl border-2 border-dashed border-gray-200 dark:border-gray-700 hover:border-primary-500 hover:bg-primary-50/10 transition-all text-xs font-black text-gray-400 hover:text-primary-600 flex items-center justify-center gap-2"
                  >
                    <Camera size={16} /> {t('soilAdvisor.newScan')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-700/50">
                    <div className="flex items-center gap-2 mb-3">
                      <Activity size={16} className="text-primary-500" />
                      <h4 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider">
                        {t('soilAdvisor.vitals')}
                      </h4>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-gray-500">{t('soilAdvisor.chlorophyllIndex', 'Chlorophyll Index')}</span>
                        <span className="font-bold text-gray-300">--</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-gray-500">{t('soilAdvisor.diseaseProbability', 'Disease Probability')}</span>
                        <span className="font-bold text-gray-300">--</span>
                      </div>
                    </div>
                  </div>
                  <label className="p-4 rounded-2xl border-2 border-dashed border-gray-200 dark:border-gray-700 hover:border-primary-500 hover:bg-primary-50/10 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer">
                    <Camera size={20} className="text-gray-400 group-hover:text-primary-500" />
                    <span className="text-xs font-bold text-gray-500">
                      {t('soilAdvisor.uploadScan')}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              <div className="mt-6 pt-5 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider">
                    Your Recent Assessments
                  </h4>
                  <button
                    onClick={() => void fetchDiseaseContext()}
                    className="text-[10px] font-bold text-primary-600 hover:underline"
                  >
                    Refresh
                  </button>
                </div>
                {assessmentHistory.length === 0 ? (
                  <p className="text-xs text-gray-400">
                    No saved assessments yet. Upload a clear paddy leaf photo to analyze.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {assessmentHistory.map((item) => (
                      <div
                        key={item._id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-700/50 text-xs"
                      >
                        <div>
                          <p className="font-bold text-gray-900 dark:text-white">
                            {item.status === 'inconclusive'
                              ? 'Inconclusive'
                              : item.predictedClass || 'Unknown'}
                          </p>
                          <p className="text-[10px] text-gray-400">
                            {new Date(item.createdAt).toLocaleString()} • {item.modelVersion}
                          </p>
                        </div>
                        <span className="font-black text-primary-600 dark:text-primary-400">
                          {(item.confidence * 100).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="card">
            <h3 className="section-header mb-4">{t('soilAdvisor.upcomingTasks')}</h3>
            <div className="space-y-3">
              {[
                {
                  task: 'Soil Testing Plot C-4',
                  time: 'Tomorrow, 08:00 AM',
                  priority: 'High',
                  color: 'text-red-500',
                },
                {
                  task: 'Foliar Nutrient Spray',
                  time: 'Friday, 06:30 AM',
                  priority: 'Normal',
                  color: 'text-primary-500',
                },
              ].map((item) => (
                <div
                  key={item.task}
                  className="flex items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-700/50"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-1.5 h-1.5 rounded-full ${item.priority === 'High' ? 'bg-red-500' : 'bg-primary-500'}`}
                    />
                    <div>
                      <p className="text-xs font-bold text-gray-900 dark:text-white">{item.task}</p>
                      <p className="text-[10px] text-gray-400 font-medium">{item.time}</p>
                    </div>
                  </div>
                  <span className={`text-[10px] font-bold uppercase tracking-widest ${item.color}`}>
                    {item.priority}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card bg-gray-900 text-white border-none shadow-glow-green overflow-hidden relative">
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-4">
                <Search size={16} className="text-primary-400" />
                <h3 className="text-sm font-black uppercase tracking-wider">
                  {t('soilAdvisor.expertHelp')}
                </h3>
              </div>
              <p className="text-xs text-gray-400 mb-6 leading-relaxed">
                Get a professional agronomy report for your farm by connecting with our certified
                experts.
              </p>
              <button
                onClick={() => navigate('/book-consultation')}
                className="w-full btn-primary !bg-white !text-gray-900 border-none py-3 text-xs font-black rounded-xl"
              >
                {t('soilAdvisor.bookConsultation')}
              </button>
            </div>
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary-600/20 blur-3xl -mr-16 -mt-16" />
            <div className="absolute bottom-0 left-0 w-24 h-24 bg-primary-600/10 blur-3xl -ml-12 -mb-12" />
          </div>

          <div className="card">
            <h3 className="section-header mb-4">{t('soilAdvisor.marketImpact')}</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed italic border-l-2 border-amber-300 pl-3">
              "Current soil moisture level is ideal for Wheat plantation. This could lead to a 10%
              higher yield if sowing is completed this week."
            </p>
          </div>
        </div>
      </div>

      <ReportModal
        isOpen={!!selectedReport}
        onClose={() => setSelectedReport(null)}
        title={selectedReport?.title || ''}
        content={selectedReport?.content}
      />
    </div>
  );
};

export default SoilAdvisor;
