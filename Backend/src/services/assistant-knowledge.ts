/**
 * Verified Lightweight Agricultural Knowledge Corpus (RAG)
 * --------------------------------------------------------
 * Curated references from official public agricultural institutions.
 * No fabricated citations: every document carries publisher, URL, crop, region, and language metadata.
 */

export interface KnowledgeDocument {
  id: string;
  title: string;
  publisher: string;
  url: string;
  date: string;
  crop: string;
  region: string;
  language: string;
  keywords: string[];
  content: string;
}

export interface RetrievedChunk {
  id: string;
  title: string;
  publisher: string;
  url: string;
  date: string;
  crop: string;
  region: string;
  score: number;
  snippet: string;
}

export const VERIFIED_AGRI_CORPUS: KnowledgeDocument[] = [
  {
    id: 'tnau-rice-irrigation-01',
    title: 'Water Management for Rice (Lowland / Cauvery Delta)',
    publisher: 'Tamil Nadu Agricultural University (TNAU Agritech Portal)',
    url: 'https://agritech.tnau.ac.in/agriculture/agri_irrigationmgmt_rice.html',
    date: '2024',
    crop: 'rice',
    region: 'Tamil Nadu',
    language: 'en',
    keywords: [
      'rice',
      'paddy',
      'irrigation',
      'water',
      'moisture',
      'awd',
      'tillering',
      'flowering',
      'flood',
      'பாசனம்',
      'நெல்',
      'நீர்',
    ],
    content:
      'Maintain 2-5 cm standing water during active vegetative and reproductive stages where flooded rice is practiced. Alternate Wetting and Drying (AWD) conserves irrigation water by allowing soil water to drop safely before re-irrigation, avoiding severe moisture stress during panicle initiation and flowering.',
  },
  {
    id: 'fao-56-et0-02',
    title: 'FAO Irrigation and Drainage Paper 56 — Crop Evapotranspiration (ET0)',
    publisher: 'Food and Agriculture Organization (FAO)',
    url: 'https://www.fao.org/3/x0490e/x0490e00.htm',
    date: '1998',
    crop: 'all',
    region: 'global',
    language: 'en',
    keywords: [
      'evapotranspiration',
      'et0',
      'fao',
      'rainfall',
      'weather',
      'irrigation',
      'heat',
      'transpiration',
      'வானிலை',
      'மழை',
    ],
    content:
      'Reference evapotranspiration (ET0) represents atmospheric evaporative demand from a standard grass surface. Actual crop water demand (ETc = Kc * ET0) depends on crop type and growth stage. Forecasted effective rainfall should be deducted from scheduled irrigation volumes to avoid waterlogging and nutrient leaching.',
  },
  {
    id: 'icar-soil-health-03',
    title: 'Soil Health Card Guidelines — pH, EC, Organic Carbon and NPK Interpretation',
    publisher: 'ICAR / Department of Agriculture & Farmers Welfare, Govt. of India',
    url: 'https://soilhealth.dac.gov.in/',
    date: '2024',
    crop: 'all',
    region: 'India',
    language: 'en',
    keywords: [
      'soil',
      'ph',
      'ec',
      'salinity',
      'npk',
      'nitrogen',
      'phosphorus',
      'potassium',
      'organic',
      'carbon',
      'fertilizer',
      'மண்',
      'உரம்',
    ],
    content:
      'Soil fertility recommendations must be grounded in periodic laboratory soil testing (0-15 cm depth) rather than guesswork. Acidic soils (pH < 5.5) reduce phosphorus availability and may require liming, while alkaline soils (pH > 8.0) require organic amendments or gypsum after expert soil assessment. Avoid exceeding recommended urea doses.',
  },
  {
    id: 'tnau-rice-nutrient-04',
    title: 'Nutrient Management and Split Nitrogen Application in Rice',
    publisher: 'Tamil Nadu Agricultural University (TNAU Agritech Portal)',
    url: 'https://agritech.tnau.ac.in/agriculture/agri_nutrientmgt_rice.html',
    date: '2024',
    crop: 'rice',
    region: 'Tamil Nadu',
    language: 'en',
    keywords: [
      'rice',
      'nitrogen',
      'urea',
      'nutrient',
      'fertilizer',
      'split',
      'phosphorus',
      'potassium',
      'leaf',
      'yellow',
      'நெல்',
      'உரம்',
    ],
    content:
      'Apply nitrogen in split doses aligned with basal, active tillering, panicle initiation, and heading stages to improve uptake efficiency and reduce volatilization/leaching. Use a Leaf Colour Chart (LCC) or verified Soil Health Card test to adjust doses rather than applying fixed blanket dosages.',
  },
  {
    id: 'icar-stress-heat-05',
    title: 'Crop Contingency & Heat/Water Stress Management Advisory',
    publisher: 'ICAR — Central Research Institute for Dryland Agriculture (CRIDA)',
    url: 'https://www.icar-crida.res.in/',
    date: '2023',
    crop: 'all',
    region: 'India',
    language: 'en',
    keywords: [
      'stress',
      'heat',
      'heatwave',
      'drought',
      'wilting',
      'dry',
      'ndvi',
      'yellowing',
      'temperature',
      'வெப்பம்',
      'வறட்சி',
    ],
    content:
      'High temperatures combined with low humidity elevate transpiration demand and cause leaf stress. Prioritize early-morning or late-evening irrigation, organic mulching to preserve soil moisture, and field inspection before assuming disease when canopy NDVI declines.',
  },
  {
    id: 'tnau-disease-ipm-06',
    title: 'Integrated Pest and Disease Management (IPM) Advisory',
    publisher: 'Tamil Nadu Agricultural University (TNAU Agritech Portal)',
    url: 'https://agritech.tnau.ac.in/crop_protection/crop_prot_ipm.html',
    date: '2024',
    crop: 'all',
    region: 'Tamil Nadu',
    language: 'en',
    keywords: [
      'disease',
      'blast',
      'blight',
      'pest',
      'insect',
      'fungus',
      'ipm',
      'pesticide',
      'spot',
      'நோய்',
      'பூச்சி',
    ],
    content:
      'Confirm pest or disease symptoms through direct field inspection or a qualified agronomist before applying chemical treatments. Prioritize cultural and biological IPM practices—resistant varieties, balanced nutrition, field sanitation, and proper drainage—and never apply unsupported pesticide dosages without verified product labels or agronomist guidance.',
  },
  {
    id: 'des-apy-baseline-07',
    title: 'Area, Production and Yield (APY) District Statistics Methodology',
    publisher: 'Directorate of Economics & Statistics (DES), Ministry of Agriculture',
    url: 'https://desagri.gov.in/',
    date: '2024',
    crop: 'all',
    region: 'India',
    language: 'en',
    keywords: ['yield', 'production', 'area', 'statistics', 'district', 'benchmark', 'விளைச்சல்'],
    content:
      'District APY statistics represent official aggregated historical production divided by cultivated area (tonnes/hectare). They serve as regional macro context and must not be represented as a guaranteed yield for an individual farm plot.',
  },
  {
    id: 'tnau-rice-diseases-08',
    title: 'Major Paddy Diseases — Field Identification & Cultural Control',
    publisher: 'Tamil Nadu Agricultural University (TNAU Agritech Portal)',
    url: 'https://agritech.tnau.ac.in/crop_protection/rice_disease.html',
    date: '2024',
    crop: 'rice',
    region: 'Tamil Nadu',
    language: 'en',
    keywords: [
      'blast',
      'bacterial_leaf_blight',
      'bacterial_leaf_streak',
      'brown_spot',
      'tungro',
      'dead_heart',
      'downy_mildew',
      'hispa',
      'paddy',
      'disease',
      'leaf',
      'இலை',
      'நெல்',
      'நோய்',
      'குலைநோய்',
    ],
    content:
      'Common rice diseases include blast (spindle-shaped lesions), bacterial leaf blight (wavy marginal yellowing), brown spot, downy mildew, and tungro. Automated leaf-image classification is a screening aid only—confirm symptoms in the field with a qualified agronomist before applying fungicides or bactericides.',
  },
  {
    id: 'agmarknet-market-09',
    title: 'Agricultural Marketing & Mandi Price Discovery (AGMARKNET)',
    publisher: 'Directorate of Marketing & Inspection (DMI), Govt. of India',
    url: 'https://agmarknet.gov.in/',
    date: '2024',
    crop: 'all',
    region: 'India',
    language: 'en',
    keywords: [
      'market',
      'mandi',
      'price',
      'sell',
      'modal',
      'agmarknet',
      'harvest',
      'storage',
      'சந்தை',
      'விலை',
      'அறுவடை',
    ],
    content:
      'Official mandi price records distinguish minimum, maximum, and modal (most frequent transaction) prices reported per quintal (100 kg). Always compare latest verified observation timestamps and local transport/storage costs rather than relying on outdated or estimated prices.',
  },
  {
    id: 'copernicus-s2-ndvi-10',
    title: 'Sentinel-2 Level-2A Surface Reflectance & NDVI Interpretation',
    publisher: 'Copernicus Data Space Ecosystem (ESA)',
    url: 'https://dataspace.copernicus.eu/',
    date: '2024',
    crop: 'all',
    region: 'global',
    language: 'en',
    keywords: [
      'satellite',
      'sentinel',
      'ndvi',
      'vegetation',
      'canopy',
      'cloud',
      'b04',
      'b08',
      'scl',
      'செயற்கைக்கோள்',
    ],
    content:
      'Normalized Difference Vegetation Index (NDVI = (B08 - B04) / (B08 + B04)) measures canopy greenness and chlorophyll absorption from Sentinel-2 Level-2A surface reflectance at 10 m resolution after SCL cloud and shadow masking. Scene discovery alone confirms satellite overpass metadata, not a processed NDVI value.',
  },
];

/**
 * Lightweight deterministic hybrid keyword + metadata retriever.
 * Returns empty array if no document meets the minimum relevance threshold (never fabricates citations).
 */
export function retrieveAgriculturalKnowledge(
  query: string,
  options: { crop?: string; region?: string; topK?: number } = {}
): RetrievedChunk[] {
  const normalized = (query || '').toLowerCase().trim();
  if (!normalized || normalized.length < 2) return [];

  const tokens = normalized.split(/[\s,.;:!?()]+/).filter((t) => t.length >= 2);
  const topK = Math.min(5, Math.max(1, options.topK || 3));
  const cropLower = options.crop?.toLowerCase();
  const regionLower = options.region?.toLowerCase();

  const scored: RetrievedChunk[] = [];
  const seenIds = new Set<string>();

  for (const doc of VERIFIED_AGRI_CORPUS) {
    if (seenIds.has(doc.id)) continue;
    seenIds.add(doc.id);
    let score = 0;

    for (const kw of doc.keywords) {
      const kwLower = kw.toLowerCase();
      const isShortAscii = /^[a-z0-9]{1,3}$/.test(kwLower);
      if (isShortAscii ? tokens.includes(kwLower) : normalized.includes(kwLower)) {
        score += 3;
      } else if (!isShortAscii && tokens.some((t) => kwLower.includes(t) && t.length >= 4)) {
        score += 1;
      }
    }

    const titleLower = doc.title.toLowerCase();
    for (const t of tokens) {
      if (titleLower.includes(t)) score += 1.5;
    }

    if (cropLower && (doc.crop === cropLower || doc.crop === 'all')) score += 0.5;
    if (regionLower && doc.region.toLowerCase().includes(regionLower)) score += 0.5;

    // Require genuine keyword match (>= 2) to prevent irrelevant citations
    if (score >= 2) {
      scored.push({
        id: doc.id,
        title: doc.title,
        publisher: doc.publisher,
        url: doc.url,
        date: doc.date,
        crop: doc.crop,
        region: doc.region,
        score: Math.round(score * 100) / 100,
        snippet: doc.content,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}
