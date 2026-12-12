import * as amplitude from "@amplitude/analytics-browser";

/**
 * Visitor statistics (Amplitude, free plan): what people look at and do on the site, never
 * who they are. No names, emails or form answers are sent: only which unit, which button and
 * which page.
 *
 * The key comes from REACT_APP_AMPLITUDE_API_KEY (.env.local on your computer, used by every
 * build and deploy). Without a key nothing is sent. Nothing is sent while testing on your
 * computer (npm start) either, unless REACT_APP_AMPLITUDE_DEV=true.
 *
 * Location: Amplitude works out city / region / country from the visitor's connection
 * (IP address). Ask Amplitude support to "drop IP addresses" for the project: the location
 * is kept, the IP itself isn't stored.
 */
const API_KEY = process.env.REACT_APP_AMPLITUDE_API_KEY || "";
const ENABLED = !!API_KEY && (process.env.NODE_ENV === "production" || process.env.REACT_APP_AMPLITUDE_DEV === "true");

let started = false;

export const initAnalytics = () => {
  if (!ENABLED || started) return;
  started = true;
  amplitude.init(API_KEY, {
    defaultTracking: {
      // Where visitors came from (Facebook, Marketplace, Kijiji, Google, a texted link…),
      // including ?utm_source=… tags on links you post.
      attribution: true,
      // Visit lengths and how many pages per visit.
      sessions: true,
      // Pages are tracked below ("Page Viewed"), with the page type.
      pageViews: false,
      formInteractions: false,
      fileDownloads: false,
    },
  });
};

/** The events used on the site (one place, so names stay consistent in the dashboard). */
export type AnalyticsEvent =
  | "Page Viewed"
  | "Listing Viewed"
  | "Book a Visit Clicked"
  | "Visit Request Sent"
  | "Visit Request Failed"
  | "Apply Clicked"
  | "Contact Us Clicked"
  | "Get Notified Opened"
  | "Get Notified Signed Up"
  | "Get Notified Failed"
  | "Share Opened"
  | "Share Sent"
  | "Share Failed"
  | "View Changed"
  | "Filters Changed"
  | "Map Unit Opened"
  | "Video Tour Opened"
  | "Theme Changed"
  | "Language Changed"
  | "Unit Gone Shown";

export const track = (event: AnalyticsEvent, properties?: Record<string, unknown>) => {
  if (!started) return;
  amplitude.track(event, properties);
};

/** "listings", "unit", "booking", "test" or "other" — groups pages in the dashboard. */
export const pageType = (pathname: string) =>
  pathname === "/listings" || pathname === "/"
    ? "listings"
    : /^\/listings\/[^/]+\/book\/?$/.test(pathname)
    ? "booking"
    : /^\/listings\/[^/]+\/?$/.test(pathname)
    ? "unit"
    : pathname === "/test"
    ? "test"
    : "other";
