import { gql, useQuery } from "@apollo/client";

// Lightweight, unfiltered check: is at least one unit not rented?
// Independent of the listings page filters, so it can be used anywhere
// (e.g. the header's BOOK A VISIT button). Apollo caches the result.
const UNITS_AVAILABILITY_QUERY = gql`
  query UnitsAvailability {
    listingCollection(limit: 200) {
      items {
        sys {
          id
        }
        rented
      }
    }
  }
`;

/**
 * Returns true if at least one unit is available, false if every unit is
 * rented, or undefined while loading / if the request failed.
 */
export const useUnitsAvailable = (): boolean | undefined => {
  const { data } = useQuery(UNITS_AVAILABILITY_QUERY, { errorPolicy: "all" });
  const items = data?.listingCollection?.items;
  if (!items) return undefined;
  return items.some((listing: any) => listing && !listing.rented);
};
