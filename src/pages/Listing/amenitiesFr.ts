/**
 * French display labels for the amenities stored in Contentful (always in English there, the
 * same list as src/constants.ts → Amenities). An amenity not listed here shows as stored.
 */
export const AMENITY_LABELS_FR: Record<string, string> = {
  // ── Inclusions / Exclusions ──
  "Electricity Excluded": "Électricité non incluse",
  "Electricity Included": "Électricité incluse",
  "Heating Excluded": "Chauffage non inclus",
  "Heating Included": "Chauffage inclus",
  "Internet Included": "Internet inclus",
  "Air Conditionning Included (Central)": "Climatisation centrale incluse",
  "Air Conditionning Included (Wall Unit)": "Climatiseur mural inclus",
  "Appliances Excluded": "Électroménagers non inclus",
  "Refrigerator Included": "Réfrigérateur inclus",
  "Stove Included": "Cuisinière incluse",
  "Washer Included": "Laveuse incluse",
  "Dryer Included": "Sécheuse incluse",
  "Dishwasher Included": "Lave-vaisselle inclus",
  "Dishwasher Excluded": "Lave-vaisselle non inclus",
  "Washer Dryer Connections": "Entrées laveuse-sécheuse",
  "Shared Laundry Room": "Buanderie commune",
  "One Parking Available": "1 stationnement disponible",
  "Two Parking Available": "2 stationnements disponibles",
  "Parking on Street Available": "Stationnement dans la rue",
  "Indoor Parking Available": "Stationnement intérieur / garage",
  "Furnished Unit": "Entièrement meublé",
  "Partly Furnished": "Partiellement meublé",

  // ── Pet Policy ──
  "Pets Not Accepted": "Animaux non acceptés",
  "Pets Accepted": "Animaux bienvenus",
  "Cats Accepted": "Chats bienvenus",
  "Dogs Accepted": "Chiens bienvenus",
  "1 Dog Accepted": "1 chien bienvenu",
  "1 Cat Accepted": "1 chat bienvenu",

  // ── Additional Features ──
  "Clean Prior Tenants": "Anciens locataires soigneux",
  "Full Size Pantry": "Grand garde-manger",
  "Lowest Floor": "Plus bas étage",
  "Ground Floor": "Rez-de-chaussée",
  "2nd Floor": "2e étage",
  "3rd Floor": "3e étage",
  "Highest Floor": "Dernier étage",
  "On Two Floors (In-Unit Staircase)": "Logement sur deux étages (escalier intérieur)",
  "New": "Immeuble neuf",
  "Luxury": "Immeuble de luxe",
  "Recent Renovations": "Rénové récemment",
  "Balcony/Patio Included": "Balcon / patio inclus",
  "Exterior Storage Available": "Rangement extérieur inclus",
  "Alarm System Available": "Système d'alarme",
  "Elevator Available": "Ascenseur",
  "Lobby Available": "Hall d'entrée",
  "Secured Entry Available": "Entrée sécurisée",
  "Concierge On-site": "Concierge sur place",
  "Close to Gym": "Près d'un gym",
  "Close to Public Transit": "Près du transport en commun",
  "Close to Daycare": "Près d'une garderie",

  // ── Consolidated markers (Listing.tsx consolidateAmenities) ──
  "__hydroHeatingIncluded": "Électricité et chauffage inclus",
  "__hydroHeatingExcluded": "Électricité et chauffage non inclus",

  // ── Written by hand in Contentful (not in the standard list) ──
  "Near Schools": "Près des écoles",
  "Heat Pump A/C Wall Unit Included (Hot & Cold)": "Thermopompe murale incluse (chaud et froid)",
  "One Parking Included": "1 stationnement inclus",
  "Two Parking Included": "2 stationnements inclus",
  "2nd Parking Available (Extra $)": "2e stationnement disponible (frais en sus)",
  "1x Parking Available (Extra $)": "1 stationnement disponible (frais en sus)",
  "1x Pet Accepted in Total (Cat or Dog)": "1 animal accepté au total (chat ou chien)",
  "Dog Criteria : must be under 15 lbs": "Chien : moins de 15 lb",
};

/**
 * Older listings store short codes instead of the standard names. English labels for them
 * (they used to show as the raw code), then French.
 */
export const LEGACY_AMENITY_LABELS: Record<string, { en: string; fr: string }> = {
  refrigerator: { en: "Refrigerator Included", fr: "Réfrigérateur inclus" },
  stove: { en: "Stove Included", fr: "Cuisinière incluse" },
  washer: { en: "Washer Included", fr: "Laveuse incluse" },
  dryer: { en: "Dryer Included", fr: "Sécheuse incluse" },
  dishwasher: { en: "Dishwasher Included", fr: "Lave-vaisselle inclus" },
  balconypatio: { en: "Balcony / Patio Included", fr: "Balcon / patio inclus" },
  new: { en: "New Building", fr: "Immeuble neuf" },
  luxury: { en: "Luxury Building", fr: "Immeuble de luxe" },
  recentrenos: { en: "Recently Renovated", fr: "Rénové récemment" },
  nopets: { en: "No Pets Accepted", fr: "Animaux non acceptés" },
  petsok: { en: "Pets Welcome", fr: "Animaux bienvenus" },
  catsok: { en: "Cats Welcome", fr: "Chats bienvenus" },
  groundfloor: { en: "Ground Floor", fr: "Rez-de-chaussée" },
  highestfloor: { en: "Highest Floor", fr: "Dernier étage" },
  basement: { en: "Basement Unit", fr: "Logement au sous-sol" },
  electricityexc: { en: "Electricity Excluded", fr: "Électricité non incluse" },
  heatingexc: { en: "Heating Excluded", fr: "Chauffage non inclus" },
  aircond: { en: "Air Conditioning Included", fr: "Climatisation incluse" },
  noappliances: { en: "No Appliances Included", fr: "Électroménagers non inclus" },
  washerdryerready: { en: "Washer/Dryer Hookups Available", fr: "Entrées laveuse-sécheuse" },
  laundryroom: { en: "Shared Laundry Room", fr: "Buanderie commune" },
  pantry: { en: "Full-size Pantry", fr: "Grand garde-manger" },
  parkingonstreet: { en: "Street Parking Available", fr: "Stationnement dans la rue" },
  oneparking: { en: "One Parking Available", fr: "1 stationnement disponible" },
  twoparking: { en: "Two Parking Available", fr: "2 stationnements disponibles" },
  exteriorstorage: { en: "Exterior Storage Included", fr: "Rangement extérieur inclus" },
  closetogym: { en: "Near Gym", fr: "Près d'un gym" },
  closetopublictransit: { en: "Near Public Transit", fr: "Près du transport en commun" },
  closetodaycare: { en: "Near Daycare", fr: "Près d'une garderie" },
};

/** Short names of the 5 main appliances, for "4 électroménagers inclus (…)". */
export const MAIN_APPLIANCE_NAMES_FR: Record<string, string> = {
  Fridge: "réfrigérateur",
  Stove: "cuisinière",
  Washer: "laveuse",
  Dryer: "sécheuse",
  Dishwasher: "lave-vaisselle",
};
