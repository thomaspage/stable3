import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import enJSON from "./locale/en.json";
import frJSON from "./locale/fr.json";

/**
 * English and French. Which one a visitor sees:
 *   1. ?lang=fr or ?lang=en in the link (e.g. from a French email);
 *   2. what they picked with the FR | EN switch in the header (remembered in this browser);
 *   3. otherwise their device's language (French device → French, anything else → English).
 * Text lives in src/locale/en.json and fr.json. Listings come from Contentful in the same
 * language ("fr" falls back to the English text when a listing has no French yet).
 */
i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: "en",
    supportedLngs: ["en", "fr"],
    resources: {
      en: { ...enJSON },
      fr: { ...frJSON },
    },
    interpolation: {
      escapeValue: false, // React already escapes values
    },
    react: {
      useSuspense: false,
    },
    detection: {
      order: ["querystring", "localStorage", "navigator"],
      lookupQuerystring: "lang",
      // A new key: the old one ("i18nextLng") was saved while only English existed, so it
      // isn't a choice anyone made.
      lookupLocalStorage: "stabl3:lang",
      caches: ["localStorage"],
      // "fr-CA" → "fr" (Contentful and our text files use plain "fr" / "en").
      convertDetectedLanguage: (lng: string) => lng.split("-")[0],
    },
  });

// Screen readers and browsers' own translate offers read the page's language from <html lang>.
const setHtmlLang = (lng: string) => document.documentElement.setAttribute("lang", lng === "fr" ? "fr-CA" : "en-CA");
setHtmlLang(i18n.resolvedLanguage || "en");
i18n.on("languageChanged", setHtmlLang);

export default i18n;
