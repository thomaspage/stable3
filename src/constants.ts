/**
 * List of available amenities for rental listings.
 * Used for filtering and displaying property features.
 */
export const Amenities = [
  // --- Inclusions / Exclusions ---
  // Utilities
  "Electricity Excluded",
  "Electricity Included",
  "Heating Excluded",
  "Heating Included",
  "Internet Included",
  // Air conditioning
  "Air Conditionning Included (Central)",
  "Air Conditionning Included (Wall Unit)",
  // Appliances
  "Appliances Excluded",
  "Refrigerator Included",
  "Stove Included",
  "Washer Included",
  "Dryer Included",
  "Dishwasher Included",
  "Dishwasher Excluded",
  // Laundry
  "Washer Dryer Connections",
  "Shared Laundry Room",
  // Parking
  "One Parking Available",
  "Two Parking Available",
  "Parking on Street Available",
  "Indoor Parking Available",
  // Furnishings
  "Furnished Unit",
  "Partly Furnished",

  // --- Pet Policy ---
  "Pets Not Accepted",
  "Pets Accepted",
  "Cats Accepted",
  "Dogs Accepted",
  "1 Dog Accepted",
  "1 Cat Accepted",

  // --- Additional Features ---
  // Spotlight (exceptional — always first)
  "Clean Prior Tenants",
  // Kitchen
  "Full Size Pantry",
  // Floor / unit configuration
  "Lowest Floor",
  "Ground Floor",
  "2nd Floor",
  "3rd Floor",
  "Highest Floor",
  "On Two Floors (In-Unit Staircase)",
  // Building quality
  "New",
  "Luxury",
  "Recent Renovations",
  // Unit features
  "Balcony/Patio Included",
  "Exterior Storage Available",
  // Building amenities
  "Alarm System Available",
  "Elevator Available",
  "Lobby Available",
  "Secured Entry Available",
  "Concierge On-site",
  // Proximity
  "Close to Gym",
  "Close to Public Transit",
  "Close to Daycare",
] as const;

/**
 * Default map center coordinates for Montreal area
 */
export const DEFAULT_MAP_CENTER: [number, number] = [-75, 45];

/**
 * Default map zoom level
 */
export const DEFAULT_MAP_ZOOM = 5;

/**
 * Zoom level for single listing view on map
 */
export const SINGLE_LISTING_ZOOM = 12;

/**
 * Price range constants for filtering
 */
export const PRICE_RANGE = {
  MIN: 500,
  MAX: 2500,
  STEP: 10,
} as const;

/**
 * External URLs used throughout the application
 */
// The public address: ImprovMX forwards it to stabl3.rental@gmail.com, so the Gmail address
// never shows on the site.
const STABL3_EMAIL_ADDRESS = "rentals@stabl3.ca";

export const EXTERNAL_URLS = {
  // The plain form link: no "?usp=sharing&ouid=…" (Google adds those when copying a share
  // link; ouid is the form owner's Google account ID and isn't needed).
  GOOGLE_FORM: "https://docs.google.com/forms/d/e/1FAIpQLSe6ZKmbb9z0S_j6nE81VSZAlw_-kOu_mHEeQn9WnNsGmjrd2w/viewform",
  EMAIL_ADDRESS: STABL3_EMAIL_ADDRESS,
  EMAIL: `mailto:${STABL3_EMAIL_ADDRESS}`,
  // Formbold endpoint for booking submissions
  BOOKING_API: "https://formbold.com/s/oJq8Y",
  // "Get Notified" sign-ups: the Google Apps Script web app URL (ends in /exec).
  // See backend/get-notified/README.md. While empty, the Get Notified form
  // falls back to opening a pre-filled email to STABL3 instead.
  NOTIFY_API: "https://script.google.com/macros/s/AKfycbykz9fJVvDlQr1cMnfIldgTUg7uecN0FNr-4fGQY3diuVivVL_7-2m5TiNfog9pOPh9Pg/exec",
} as const;
