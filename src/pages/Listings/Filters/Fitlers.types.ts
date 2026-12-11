/**
 * Props for the Filters component
 */
export interface FilterOptions {
  /** Bedroom choices shown (always 1–3, plus any larger unit that exists). */
  bedrooms: number[];
  /** Bathroom choices shown (always 1–2, plus any larger unit that exists). */
  bathrooms: number[];
  /** Choices that at least one available unit matches; the others are greyed out. */
  bedroomsAvailable: number[];
  bathroomsAvailable: number[];
  cities: string[];
  sqftMin: number;
  sqftMax: number;
  amenities: string[];
}

export interface FiltersProps {
  filters: FilterTypes;
  setFilters: (filters: FilterTypes) => void;
  options: FilterOptions;
  onClose?: () => void;
  /** Phones held sideways: the panel fills the screen, laid out in columns. */
  wide?: boolean;
}

export interface FilterTypes {
  amenitiesContainsAll?: string[];
  availableDate?: string;
  bedroomsIn?: number[];
  bathroomsIn?: number[];
  cityIn?: string[];
  priceMin?: number;
  priceMax?: number;
  sqftMin?: number;
  sqftMax?: number;
}