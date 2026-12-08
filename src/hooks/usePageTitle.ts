import { useEffect } from "react";

/**
 * Browser-tab title (also what Google shows as the result's headline), e.g.
 * "459 La Verendrye Est. Unit #2 | STABL3 Gatineau". Nothing changes while `title` is empty
 * (a page still loading keeps the previous title). scripts/postbuild.js writes the same
 * titles into each unit's page for search engines and link previews.
 */
export const usePageTitle = (title?: string | null) => {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
};

export const PAGE_TITLES = {
  listings: "Apartments for Rent in Gatineau | STABL3",
  unit: (unit: string) => `${unit} | STABL3 Gatineau`,
  booking: (unit: string) => `Book a Visit: ${unit} | STABL3 Gatineau`,
  notFound: "Page Not Found | STABL3",
};
