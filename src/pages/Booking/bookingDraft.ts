/**
 * The Book a Visit form keeps what was typed (a "draft") in the browser tab (sessionStorage),
 * one per unit, until the request is sent or the tab is closed.
 *
 * The local /test page can clear your own drafts ("Clear my Book a Visit form"): it removes
 * this tab's drafts and records the time, so drafts saved earlier in other tabs are ignored
 * when they next load. Only your browser is affected; visitors keep theirs.
 */
export const DRAFT_PREFIX = "stabl3:bookingDraft:";
export const DRAFTS_CLEARED_KEY = "stabl3:bookingDraftsClearedAt";

/** Saved draft for this unit, or {} (none, unreadable, or cleared from /test since). */
export const loadBookingDraft = (key: string): Record<string, any> => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "{}") || {};
    const clearedAt = Number(localStorage.getItem(DRAFTS_CLEARED_KEY) || 0);
    if (clearedAt && Number(saved.savedAt || 0) < clearedAt) {
      sessionStorage.removeItem(key);
      return {};
    }
    return saved;
  } catch {
    return {};
  }
};

/** /test page: forget every Book a Visit draft in this browser. Returns how many were in this tab. */
export const clearBookingDrafts = (): number => {
  const keys = Object.keys(sessionStorage).filter((k) => k.startsWith(DRAFT_PREFIX));
  keys.forEach((k) => sessionStorage.removeItem(k));
  localStorage.setItem(DRAFTS_CLEARED_KEY, String(Date.now()));
  return keys.length;
};
