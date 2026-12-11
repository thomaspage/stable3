import { useEffect } from "react";
import i18n from "../i18n";

/**
 * Browser-tab title (also what Google shows as the result's headline), e.g.
 * "459 La Verendrye Est. Unit #2 | STABL3 Gatineau". Nothing changes while `title` is empty
 * (a page still loading keeps the previous title). scripts/postbuild.js writes the English
 * titles into each unit's page for search engines and link previews.
 */
export const usePageTitle = (title?: string | null) => {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
};

// In the current language (the page re-renders when it changes, so the title follows).
export const PAGE_TITLES = {
  listings: () => i18n.t("titles.listings"),
  unit: (unit: string) => i18n.t("titles.unit", { unit }),
  booking: (unit: string) => i18n.t("titles.booking", { unit }),
  notFound: () => i18n.t("titles.notFound"),
};
