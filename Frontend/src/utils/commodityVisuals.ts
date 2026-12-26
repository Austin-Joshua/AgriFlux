// Shared mapping from real AGMARKNET commodity names to local optimized WebP agricultural photography.
// Never implies live satellite or mandi-lot photography.

export interface CommodityVisual {
  categoryKey: 'grain' | 'pulse' | 'spice' | 'cash' | 'fruit' | 'produce';
  category: string;
  image: string;
  alt: string;
}

export function getCommodityVisual(crop: string): CommodityVisual {
  const c = crop.toLowerCase();
  if (/paddy|rice|wheat|maize|corn|barley|millet|ragi|jowar|bajra|sorghum|cumbu/.test(c)) {
    return {
      categoryKey: 'grain',
      category: 'Grain & Cereal',
      image: '/images/market/paddy_grain.webp',
      alt: `${crop} — golden cereal grain harvest`,
    };
  }
  if (/dal|gram|lentil|pea|pulse|arhar|moong|urad|urd|tur|chana|cowpea|guar|avare|lak/.test(c)) {
    return {
      categoryKey: 'pulse',
      category: 'Pulse & Legume',
      image: '/images/market/pulses_beans.webp',
      alt: `${crop} — whole Indian pulses in rustic wooden bowls`,
    };
  }
  if (/chilli|chili|turmeric|pepper|cardamom|ginger|garlic|coriander|cumin|mint|pudina/.test(c)) {
    return {
      categoryKey: 'spice',
      category: 'Spice & Aromatic',
      image: '/images/market/spices_aromatics.webp',
      alt: `${crop} — fresh farm spices and aromatic herbs`,
    };
  }
  if (/cotton|mustard|sesamum|sesame|gingelly|til|castor|jaggery|gur/.test(c)) {
    return {
      categoryKey: 'cash',
      category: 'Cash Crop & Oilseed',
      image: '/images/market/cash_oilseeds.webp',
      alt: `${crop} — cotton, oilseeds, and jaggery harvest`,
    };
  }
  if (
    /apple|banana|mango|orange|grape|papaya|guava|pomegranate|lime|lemon|coconut|melon|pineapple|chikoo|sapota|kinnow|custard|sharifa/.test(
      c
    )
  ) {
    return {
      categoryKey: 'fruit',
      category: 'Fruit & Orchard',
      image: '/images/market/fruits_orchard.webp',
      alt: `${crop} — fresh orchard fruit harvest`,
    };
  }
  return {
    categoryKey: 'produce',
    category: 'Fresh Produce',
    image: '/images/market/vegetables_fresh.webp',
    alt: `${crop} — freshly harvested Indian farm vegetables`,
  };
}
