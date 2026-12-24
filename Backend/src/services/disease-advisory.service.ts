/**
 * Evidence-Backed Paddy Disease Advisory Service (Sprint I)
 * ---------------------------------------------------------
 * - Strictly grounded in existing TNAU Agritech RAG references (assistant-knowledge.ts).
 * - Never invents pesticide dosages or prescribes unverified chemical treatments.
 * - Preserves single-image classification disclaimer (not a disease outbreak forecast).
 */
import { retrieveAgriculturalKnowledge, RetrievedChunk } from './assistant-knowledge';

export type DiseaseResultState = 'high_confidence' | 'needs_review' | 'inconclusive';

export interface DiseaseAdvisory {
  diseaseClass: string;
  displayName: string;
  available: boolean;
  summary: string;
  symptomsToInspect: string[];
  safeNextSteps: string[];
  whenToSeekExpert: string;
  additionalEvidenceNeeded: string[];
  disclaimer: string;
  sources: RetrievedChunk[];
}

export const DIAGNOSIS_DISCLAIMER =
  'AI-generated preliminary assessment. Confirm uncertain or serious cases with a qualified agricultural expert.';

export const classifyDiagnosisResultState = (
  status: string,
  confidence: number
): DiseaseResultState => {
  if (status !== 'ok' || !Number.isFinite(confidence)) return 'inconclusive';
  return confidence >= 0.85 ? 'high_confidence' : 'needs_review';
};

const DISEASE_DISPLAY_NAMES: Record<string, string> = {
  bacterial_leaf_blight: 'Bacterial Leaf Blight',
  bacterial_leaf_streak: 'Bacterial Leaf Streak',
  bacterial_panicle_blight: 'Bacterial Panicle Blight',
  blast: 'Rice Blast',
  brown_spot: 'Brown Spot',
  dead_heart: 'Dead Heart (Stem Borer Damage)',
  downy_mildew: 'Downy Mildew',
  hispa: 'Rice Hispa',
  normal: 'Normal / Healthy Leaf',
  tungro: 'Rice Tungro Disease',
};

const GUIDANCE_MAP: Record<
  string,
  {
    summary: string;
    symptomsToInspect: string[];
    safeNextSteps: string[];
    whenToSeekExpert: string;
  }
> = {
  bacterial_leaf_blight: {
    summary:
      'A bacterial condition that commonly causes yellowing and drying along leaf margins and tips.',
    symptomsToInspect: [
      'Wavy yellowish to white lesions along leaf edges',
      'Check if symptoms are spreading across multiple lower leaves or wet patches',
    ],
    safeNextSteps: [
      'Avoid excessive nitrogen top-dressing while symptoms are active',
      'Ensure proper field drainage and avoid moving irrigation water from affected plots',
      'Scout neighboring rows to gauge spread before taking action',
    ],
    whenToSeekExpert:
      'Consult your local agricultural extension officer if lesions spread rapidly across the field or affect younger tillers.',
  },
  bacterial_leaf_streak: {
    summary:
      'A bacterial leaf condition characterized by narrow translucent streaks between leaf veins.',
    symptomsToInspect: [
      'Fine water-soaked or translucent streaks between veins',
      'Yellowish bacterial droplets or crusts on the leaf surface in humid weather',
    ],
    safeNextSteps: [
      'Avoid overhead splashing and keep bunds clear of weed hosts',
      'Avoid excessive nitrogen application and monitor during prolonged humidity',
    ],
    whenToSeekExpert:
      'Seek agronomist confirmation if streaks coalesce into large blighted areas across the crop.',
  },
  bacterial_panicle_blight: {
    summary:
      'A bacterial issue affecting rice panicles and florets, often linked to warm and humid conditions.',
    symptomsToInspect: [
      'Discolored, upright, or partially empty panicles',
      'Darkening at the base of the glumes or grain discoloration',
    ],
    safeNextSteps: [
      'Inspect multiple panicles in different corners of the plot',
      'Document weather conditions (heat/humidity) and note the exact flowering/grain stage',
    ],
    whenToSeekExpert:
      'Contact an agricultural specialist promptly during flowering or grain filling to protect yield.',
  },
  blast: {
    summary:
      'A fungal disease that can affect leaves, nodes, or panicle necks, typically forming spindle-shaped lesions.',
    symptomsToInspect: [
      'Diamond- or spindle-shaped spots with gray centers and dark brown borders',
      'Check leaf collars and panicle necks for dark lesions',
    ],
    safeNextSteps: [
      'Maintain balanced nutrition and avoid excess nitrogen',
      'Keep standing water steady where appropriate and avoid prolonged leaf wetness',
      'Inspect multiple plants across the field before planning any intervention',
    ],
    whenToSeekExpert:
      'Consult a qualified agronomist immediately if neck or node blast symptoms are observed.',
  },
  brown_spot: {
    summary:
      'A fungal leaf condition often associated with nutrient-stressed or moisture-stressed paddy.',
    symptomsToInspect: [
      'Small circular to oval brown spots with dark margins on leaves',
      'Check for pale yellowing or signs of nutrient deficiency',
    ],
    safeNextSteps: [
      'Review recent soil test reports for balanced potassium, nitrogen, and micronutrients',
      'Maintain consistent irrigation and remove heavily infected crop debris after harvest',
    ],
    whenToSeekExpert:
      'Seek local advisory support if spots merge across upper leaves or affect grain quality.',
  },
  dead_heart: {
    summary:
      'Central shoot drying typically caused by stem borer larval feeding inside the rice tiller.',
    symptomsToInspect: [
      'Central leaf whorl turning yellow and drying while outer leaves remain green',
      'Check whether the dried central shoot pulls out easily',
    ],
    safeNextSteps: [
      'Inspect adjacent tillers for entry holes or egg masses',
      'Adopt Integrated Pest Management (IPM) scouting practices recommended by TNAU',
    ],
    whenToSeekExpert:
      'Consult your extension officer if multiple hills show dead hearts to evaluate field-level IPM thresholds.',
  },
  downy_mildew: {
    summary:
      'An oomycete disease causing pale yellowing, stunting, or distorted leaf growth, especially in cool damp conditions.',
    symptomsToInspect: [
      'Yellowish streaks or chlorotic mottling on young leaves',
      'Stunted growth or malformed leaves in low-lying wet zones',
    ],
    safeNextSteps: [
      'Improve drainage in low-lying patches of the field',
      'Remove and safely isolate severely affected seedlings if found early',
    ],
    whenToSeekExpert:
      'Seek expert diagnosis before treating, as viral and nutritional issues can look similar.',
  },
  hispa: {
    summary:
      'Insect pest feeding damage where beetles scrape green tissue, leaving white parallel streaks on leaves.',
    symptomsToInspect: [
      'White translucent streaks running parallel to leaf veins',
      'Presence of small spiny dark beetles on leaf surfaces',
    ],
    safeNextSteps: [
      'Scout field edges and grassy bunds where adults shelter',
      'Consult TNAU IPM guidance before choosing any control measure',
    ],
    whenToSeekExpert:
      'Contact an agronomist if leaf scraping spreads widely across active tillers.',
  },
  normal: {
    summary: 'The uploaded leaf image was classified as normal with no visible disease pattern.',
    symptomsToInspect: [
      'Confirm that other leaves and lower stems in the same plot also look healthy',
    ],
    safeNextSteps: [
      'Continue regular scouting across different corners of the field',
      'Maintain balanced irrigation and nutrition schedules',
    ],
    whenToSeekExpert:
      'Remember this reflects one leaf photo only—consult an agronomist if you notice symptoms elsewhere in the plot.',
  },
  tungro: {
    summary:
      'A viral disease transmitted by green leafhoppers, typically causing stunted growth and yellow-orange leaves.',
    symptomsToInspect: [
      'Yellow-to-orange discoloration starting from leaf tips',
      'Stunted plants with reduced tillering compared to neighboring healthy rows',
    ],
    safeNextSteps: [
      'Avoid moving seedlings from affected nurseries',
      'Remove suspected isolated host plants early and check bund weeds',
    ],
    whenToSeekExpert:
      'Consult an agricultural specialist promptly to confirm viral symptoms and vector management.',
  },
};

export function getDiseaseAdvisory(diseaseClass: string | null | undefined): DiseaseAdvisory {
  const key = String(diseaseClass || '')
    .trim()
    .toLowerCase();
  const displayName = DISEASE_DISPLAY_NAMES[key] || (key ? key.replace(/_/g, ' ') : 'Unknown');
  const guidance = GUIDANCE_MAP[key];

  // Retrieve real TNAU references from the existing RAG knowledge base
  const ragCitations = retrieveAgriculturalKnowledge(
    `${key.replace(/_/g, ' ')} paddy rice disease`,
    { crop: 'rice', topK: 3 }
  );
  const tnauSources = ragCitations.filter(
    (c: RetrievedChunk) => c.id === 'tnau-rice-diseases-08' || c.id === 'tnau-disease-ipm-06'
  );
  const sources = tnauSources.length > 0 ? tnauSources : ragCitations;

  if (!guidance) {
    return {
      diseaseClass: key || 'unknown',
      displayName,
      available: false,
      summary:
        'Specific advisory guidance is not available for this classification. Please consult a qualified agricultural expert.',
      symptomsToInspect: ['Inspect multiple leaves and stems across the field.'],
      safeNextSteps: ['Retake a clear, well-lit photograph and avoid unverified treatments.'],
      whenToSeekExpert:
        'Seek in-person confirmation from an agronomist or local extension officer.',
      additionalEvidenceNeeded: [
        'Clear close-up photograph in bright natural light',
        'Whole-plant and field-context photos showing spread pattern',
      ],
      disclaimer: DIAGNOSIS_DISCLAIMER,
      sources,
    };
  }

  return {
    diseaseClass: key,
    displayName,
    available: true,
    summary: guidance.summary,
    symptomsToInspect: guidance.symptomsToInspect,
    safeNextSteps: guidance.safeNextSteps,
    whenToSeekExpert: guidance.whenToSeekExpert,
    additionalEvidenceNeeded: [
      'Multiple photographs of different leaves in the same plot',
      'Crop growth stage and recent weather/irrigation notes',
    ],
    disclaimer: DIAGNOSIS_DISCLAIMER,
    sources,
  };
}
