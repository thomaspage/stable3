/**
 * Formats a number as Canadian currency (CAD)
 * @param amount - The amount to format
 * @param language - Language code for localization (e.g., "en", "fr")
 * @returns Formatted currency string (e.g., "$1,500")
 * @throws Falls back to English locale if the provided language is invalid
 */
export const formatCurrency = ({
  amount,
  language,
}: {
  amount: number;
  language: string;
}): string => {
  try {
    return new Intl.NumberFormat(`${language}-CA`, {
      style: "currency",
      currency: "CAD",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch (error) {
    // Fallback to English if language code is invalid
    return formatCurrency({ amount, language: "en" });
  }
};

/**
 * Formats a date according to Canadian locale standards
 * @param date - The date to format
 * @param language - Language code for localization (e.g., "en", "fr")
 * @returns Formatted date string (e.g., "Jan 15, 2024")
 * @throws Falls back to English locale if the provided language is invalid
 */
export const formatDate = ({
  date,
  language,
}: {
  date: Date;
  language: string;
}): string => {
  try {
    return new Intl.DateTimeFormat(`${language}-CA`, {
      dateStyle: "medium",
    }).format(date);
  } catch (error) {
    // Fallback to English if language code is invalid
    return formatDate({ date, language: "en" });
  }
};


/**
 * Returns the English ordinal suffix for a day-of-month (1 → "st", 2 → "nd",
 * 3 → "rd", 4-20 → "th", 21 → "st", etc).
 */
const getDayOrdinal = (day: number): string => {
  const v = day % 100;
  if (v >= 11 && v <= 13) return "th";
  switch (day % 10) {
    case 1: return "st";
    case 2: return "nd";
    case 3: return "rd";
    default: return "th";
  }
};

/**
 * A listing photo from Contentful at the given width, as WebP (about a third of the size of
 * the JPEG Contentful makes otherwise, for the same look). Every current browser shows WebP.
 */
export const photoUrl = (url: string, width: number, quality = 70): string =>
  `${url}?w=${width}&fm=webp&q=${quality}`;

/**
 * Long date for the availability labels: "February 1st, 2027" in English (month in full,
 * ordinal day), "1er février 2027" in French (only the 1st takes an ordinal in French).
 */
export const formatDateWithOrdinal = ({
  date,
  language,
}: {
  date: Date;
  language: string;
}): string => {
  if (language === "fr") {
    try {
      const parts = new Intl.DateTimeFormat("fr-CA", { year: "numeric", month: "long", day: "numeric" }).formatToParts(date);
      return parts.map(p => (p.type === "day" && p.value === "1" ? "1er" : p.value)).join("");
    } catch {
      return formatDate({ date, language });
    }
  }
  try {
    const parts = new Intl.DateTimeFormat(`${language}-CA`, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).formatToParts(date);
    return parts
      .map(p => (p.type === "day" ? `${p.value}${getDayOrdinal(parseInt(p.value, 10))}` : p.value))
      .join("");
  } catch {
    return formatDate({ date, language });
  }
};

/**
 * A unit's title in the visitor's language. Titles are written once, in English (the address
 * and unit number: "459 La Verendrye Est. Unit #2"); in French only "Unit" becomes "Unité".
 * Safe to apply twice. Forms and statistics keep the English title.
 */
export const unitTitle = (title: string | null | undefined, language: string): string => {
  const text = title || "";
  return language?.startsWith("fr") ? text.replace(/\bUnit(?![A-Za-zÀ-ÿ])/g, "Unité") : text;
};

let measureCanvas: HTMLCanvasElement | null = null;
/** Width in px of a line of text in a CSS font (e.g. "italic 500 15px Roboto"). */
export const measureText = (text: string, font: string): number => {
  measureCanvas = measureCanvas || document.createElement("canvas");
  const ctx = measureCanvas.getContext("2d");
  if (!ctx) return text.length * 8;
  ctx.font = font;
  return ctx.measureText(text).width;
};
