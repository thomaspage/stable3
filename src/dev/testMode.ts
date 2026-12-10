import { ApolloLink } from "@apollo/client";

/**
 * LOCAL TEST MODE (npm start only — does nothing in the live site's build).
 *
 * Pretends units are available or rented so you can see every state of the
 * site without touching Contentful. It rewrites the `rented` value of each
 * listing as data arrives from Contentful, on your computer only.
 *
 *   none → every unit rented     some → about half available     all → every unit available
 *
 * Pick a scenario on the test pages: http://localhost:3000/test
 */

export type TestMode = "none" | "some" | "all";

export const TEST_MODES: Record<TestMode, string> = {
  some: "Some units available",
  all: "All units available",
  none: "No units available",
};

const STORAGE_KEY = "stabl3:testMode";
const isDev = process.env.NODE_ENV === "development";

export const getTestMode = (): TestMode | null => {
  if (!isDev) return null;
  const value = localStorage.getItem(STORAGE_KEY);
  return value === "none" || value === "some" || value === "all" ? value : null;
};

/** Switches scenario without leaving the page (clear Apollo's cache after, so data is re-fetched). */
export const setTestMode = (mode: TestMode | null) => {
  if (!isDev) return;
  if (mode) localStorage.setItem(STORAGE_KEY, mode);
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(TEST_MODE_EVENT)); // e.g. the TEST MODE badge updates right away
};

/** Fired on this page when the scenario changes without a reload. */
export const TEST_MODE_EVENT = "stabl3:testmodechange";

/** Switches scenario and reloads (so cached Contentful data is re-fetched). */
export const setTestModeAndReload = (mode: TestMode | null, path = window.location.pathname) => {
  if (!isDev) return;
  if (mode) localStorage.setItem(STORAGE_KEY, mode);
  else localStorage.removeItem(STORAGE_KEY);
  window.location.assign(path); // full page load, so cached Contentful data is re-fetched
};

// "some": a stable ~50/50 split by listing ID, so the same units stay
// available on every page (listings, map, listing page, booking page).
const hashId = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
};

const testRented = (id: string, mode: TestMode) =>
  mode === "none" ? true : mode === "all" ? false : hashId(id) % 2 === 1;

const rewriteRented = (node: any, mode: TestMode): void => {
  if (Array.isArray(node)) {
    node.forEach((n) => rewriteRented(n, mode));
    return;
  }
  if (!node || typeof node !== "object") return;
  if ("rented" in node && node.sys?.id) node.rented = testRented(node.sys.id, mode);
  Object.values(node).forEach((v) => rewriteRented(v, mode));
  // Keep Contentful's ordering rule (rented first; the page reverses it so
  // available units are shown first).
  if (Array.isArray(node.items) && node.items.some((i: any) => i && "rented" in i)) {
    node.items.sort((a: any, b: any) => Number(!!b?.rented) - Number(!!a?.rented));
  }
};

/** Apollo link that applies the test scenario to every Contentful response. */
export const testModeLink = new ApolloLink((operation, forward) => {
  const mode = getTestMode();
  if (!mode) return forward(operation);
  return forward(operation).map((result) => {
    if (result.data) rewriteRented(result.data, mode);
    return result;
  });
});
