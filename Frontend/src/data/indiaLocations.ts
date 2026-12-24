import dataset from './indiaLocations.json';

export interface IndiaStateEntry {
  name: string;
  type: 'state' | 'union_territory';
  districts: string[];
}

export const INDIA_LOCATIONS_METADATA = dataset.metadata;

export const INDIA_STATES: IndiaStateEntry[] = dataset.states as IndiaStateEntry[];

const DISTRICT_SPELLING_ALIASES: Record<string, string> = {
  thiruvallur: 'tiruvallur',
  thiruvarur: 'tiruvarur',
  kanyakumari: 'kanniyakumari',
  tuticorin: 'thoothukudi',
  trichy: 'tiruchirappalli',
  kanchipuram: 'kancheepuram',
  villupuram: 'viluppuram',
  tirupur: 'tiruppur',
  sivagangai: 'sivaganga',
  bangalore: 'bengaluru urban',
  'bangalore urban': 'bengaluru urban',
  'bangalore rural': 'bengaluru rural',
  mysore: 'mysuru',
  mangalore: 'dakshina kannada',
  belgaum: 'belagavi',
  bellary: 'ballari',
  pondicherry: 'puducherry',
  trivandrum: 'thiruvananthapuram',
  cochin: 'ernakulam',
  calicut: 'kozhikode',
  baroda: 'vadodara',
  gurgaon: 'gurugram',
  allahabad: 'prayagraj',
  benaras: 'varanasi',
  faizabad: 'ayodhya',
  aurangabad: 'chhatrapati sambhajinagar',
  osmanabad: 'dharashiv',
  ahmednagar: 'ahilyanagar',
};

export function normalizeLocationName(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getAllStateNames(): string[] {
  return INDIA_STATES.map((s) => s.name);
}

export function getStateEntry(stateName: string): IndiaStateEntry | null {
  const norm = normalizeLocationName(stateName);
  return INDIA_STATES.find((s) => normalizeLocationName(s.name) === norm) || null;
}

export function getDistrictsForState(stateName: string): string[] {
  return getStateEntry(stateName)?.districts ?? [];
}

export function resolveCanonicalDistrict(stateName: string, districtInput: string): string | null {
  const entry = getStateEntry(stateName);
  if (!entry) return null;
  const norm = normalizeLocationName(districtInput);
  const direct = entry.districts.find((d) => normalizeLocationName(d) === norm);
  if (direct) return direct;
  const alias = DISTRICT_SPELLING_ALIASES[norm];
  if (alias) {
    return entry.districts.find((d) => normalizeLocationName(d) === alias) || null;
  }
  return null;
}

export function isValidStateDistrict(stateName: string, districtName: string): boolean {
  return resolveCanonicalDistrict(stateName, districtName) !== null;
}
