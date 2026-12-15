import {
  Grid,
  PaletteMode,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  Typography,
  Paper,
  Box,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  useMediaQuery,
  ClickAwayListener,
} from "@mui/material";
import ListIcon from "@mui/icons-material/List";
import { MEDIA_SHORT_QUERY } from "components/Header/Header.styles";
import { PAGE_TITLES, usePageTitle } from "../../hooks/usePageTitle";
import { track } from "../../analytics";
import MapIcon from "@mui/icons-material/Map";
import {
  FiltersContainer,
  ListingsContainer,
  MapContainer,
  ViewContainer,
  Sidebar,
  Tiles,
  View,
  ViewInner,
  SidebarButton,
  SidebarHamburger,
} from "./Listings.styles";
import { useTranslation } from "react-i18next";
import { gql, useQuery } from "@apollo/client";
import Map from "../../components/Map";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import Tile from "./Tile";
import CardDetails from "./Tile/CardDetails";
import { Feature } from "../../components/Map/Map.types";
import Filters from "./Filters";
import { FilterOptions, FilterTypes } from "./Filters/Fitlers.types";
import { Tune } from "@mui/icons-material";
import ContactLink from "../../components/ContactLink";
import { POPUP_TITLE_SX } from "../../components/popupStyles";
import Header from "components/Header";
import { useLocation, useNavigate } from "react-router-dom";
import { formatDateWithOrdinal, photoUrl, unitTitle } from "../../utils";
import { PRICE_RANGE } from "../../constants";
import { useGeocodedLocations } from "../../geocode";
import GetNotifiedButton from "../../components/GetNotified";
import NoUnitsCard from "./NoUnitsCard";
import UnitGoneDialog, { UnitGoneReason } from "./UnitGoneDialog";
import LogoLoader from "../../components/LogoLoader";
import { NotFoundContainer } from "../NotFound/NotFound.styles";
import { NotFoundCard, NotFoundTitle, NotFoundBody } from "../NotFound/NotFound.styles";

const LISTINGS_QUERY = gql`
  query (
    $locale: String
    $bedroomsIn: [Int]
    $bathroomsIn: [Int]
    $cityIn: [String]
    $amenitiesContainsAll: [String]
    $and: [ListingFilter]
  ) {
    listingCollection(
      locale: $locale
      order: [rented_DESC, availableDate_DESC]
      where: {
        bedrooms_in: $bedroomsIn
        bathrooms_in: $bathroomsIn
        city_in: $cityIn
        amenities_contains_all: $amenitiesContainsAll
        AND: $and # the date and price filters, see listingsAnd
      }
    ) {
      items {
        sys {
          id
        }
        location {
          lat
          lon
        }
        city
        bathrooms
        bedrooms
        title(locale: "en") # the address: the same in every language
        squareFootage
        price
        rented
        amenities
        videoTourLink
        availableDate
        shortKeyDescription
        imagesCollection {
          items {
            sys {
              id
            }
            title(locale: "en") # the address: the same in every language
            description
            url
          }
        }
      }
    }
  }
`;

const Listings = ({ setMode }: { setMode: (mode: PaletteMode) => void }) => {
  const {
    t,
    i18n: { language },
  } = useTranslation();

  // The listings page always opens in list view (from the 404 page, the logo, "Back to
  // Listings"…); Map is a choice for this visit only. A page can still ask for the map once by
  // setting "listingsView" just before opening it (e.g. /test → "Listings — map view"), or with
  // ?view=map in the address (the screen-size preview, where several frames open at once).
  const [view, setView] = useState<"map" | "list">(() =>
    localStorage.getItem("listingsView") === "map" || new URLSearchParams(window.location.search).get("view") === "map"
      ? "map"
      : "list"
  );
  // Used once: cleared after the page opens (not in the initializer, which React may run twice).
  useEffect(() => {
    localStorage.removeItem("listingsView");
  }, []);
  const [activeListingId, setActiveListingId] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterTypes>({});
  // Bump to force the <Filters> sidebar to remount with fresh local state
  // (when resetting filters from the "No units match" card, for example).
  const [filtersResetKey, setFiltersResetKey] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Whether the header shows the burger (then List / Map float over the listings).
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  // Phones held sideways (short, wide screen): two cards per row.
  const phoneSideways = useMediaQuery(MEDIA_SHORT_QUERY);

  usePageTitle(PAGE_TITLES.listings());

  // Visitor statistics: what people filter on (bedrooms, budget, area…). Sent once they
  // stop adjusting for 1.5 s, so dragging a price doesn't send dozens of events.
  // Only real changes count: the filters panel re-writes the same empty filters when the page
  // opens, which isn't a choice the visitor made.
  const lastFilters = useRef<string | null>(null);
  useEffect(() => {
    const set = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== ""));
    const json = JSON.stringify(set);
    if (lastFilters.current === null || lastFilters.current === json) {
      lastFilters.current = json;
      return;
    }
    const timer = setTimeout(() => {
      lastFilters.current = json;
      track("Filters Changed", { ...set, filters_on: Object.keys(set).length });
    }, 1500);
    return () => clearTimeout(timer);
  }, [filters]);
  const [bookDialogOpen, setBookDialogOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Arriving from another page's BOOK A VISIT (e.g. the 404 page): open the
  // unit picker, then clear the flag so a refresh/back doesn't reopen it.
  // (/test's all-pop-ups page opens it with ?preview=pick-unit, npm start only.)
  // Arriving from a unit that is rented or gone (unit page or its Book a Visit): "Sorry, this
  // unit is no longer available" (same: shown once). ?preview=unit-gone shows it, npm start only.
  const [unitGone, setUnitGone] = useState<UnitGoneReason | null>(null);
  useEffect(() => {
    const preview = process.env.NODE_ENV === "development" ? new URLSearchParams(location.search).get("preview") : null;
    const previewPicker = preview === "pick-unit";
    const state = location.state as { openBookVisit?: boolean; unitGone?: UnitGoneReason } | null;
    if (state?.unitGone || preview === "unit-gone") {
      const reason = state?.unitGone || "rented";
      setUnitGone(reason);
      track("Unit Gone Shown", { reason });
      if (state?.unitGone) navigate(location.pathname, { replace: true, state: null });
    } else if (state?.openBookVisit || previewPicker) {
      setBookDialogOpen(true);
      if (!previewPicker) navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetAllFilters = () => {
    setFilters({});
    setIsSidebarOpen(false);
    setFiltersResetKey(k => k + 1);
  };

  // Determine whether any non-default filter is active
  const filtersActive = useMemo(() => {
    return Object.values(filters).some((v) => {
      if (v === undefined || v === null) return false;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'object') return Object.keys(v).length > 0;
      return true;
    });
  }, [filters]);

  // The date filter, and the price filter for available units only. Rented units skip the price
  // filter: their cards hide the price, and if they came and went with a narrow price range,
  // anyone could work out what they rent for. (The price part is only added when a price is
  // set: Contentful reads an empty condition inside an OR as "matches nothing".)
  const listingsAnd = useMemo(() => {
    const and: object[] = [
      {
        OR: [
          { availableDate_exists: false },
          { AND: [{ availableDate_exists: true }, { availableDate_lte: filters.availableDate }] },
        ],
      },
    ];
    if (filters.priceMin !== undefined || filters.priceMax !== undefined) {
      and.push({ OR: [{ rented: true }, { price_gte: filters.priceMin, price_lte: filters.priceMax }] });
    }
    return and;
  }, [filters.availableDate, filters.priceMin, filters.priceMax]);

  // Fetch listings from Contentful with current filters
  const { data, loading } = useQuery(LISTINGS_QUERY, {
    variables: {
      locale: language,
      bedroomsIn: filters.bedroomsIn,
      bathroomsIn: filters.bathroomsIn,
      cityIn: filters.cityIn,
      amenitiesContainsAll: filters.amenitiesContainsAll,
      and: listingsAnd,
    },
    errorPolicy: "all",
  });

  // First load of the page: full-screen loading screen (mark centred, no header). Later
  // reloads (filters changing) keep the small in-place loader so the screen doesn't flash.
  const loadedOnce = useRef(false);
  if (!loading) loadedOnce.current = true;
  const firstLoad = loading && !loadedOnce.current;

  // Capture the available filter options from the first (unfiltered) data load.
  // Computed once, never re-derived, so the option buttons don't disappear as
  // the user narrows their search.
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    bedrooms: [],
    bathrooms: [],
    bedroomsAvailable: [],
    bathroomsAvailable: [],
    cities: [],
    sqftMin: 0,
    sqftMax: 5000,
    amenities: [],
  });
  useEffect(() => {
    if (filterOptions.bedrooms.length || !data?.listingCollection?.items?.length) return;
    const nonRented = data.listingCollection.items.filter((l: any) => !l.rented);
    const sqftValues = nonRented.map((l: any) => l.squareFootage).filter(Boolean) as number[];
    const allAmenities = nonRented.reduce((acc: string[], l: any) => acc.concat(l.amenities || []), [] as string[]).filter(Boolean);
    // Always offer 1–3 bedrooms and 1–2 bathrooms; choices no available unit has are
    // shown greyed out (see Filters).
    const bedroomsAvailable = Array.from(new Set(nonRented.map((l: any) => l.bedrooms).filter(Boolean) as number[]));
    const bathroomsAvailable = Array.from(new Set(nonRented.map((l: any) => l.bathrooms).filter(Boolean) as number[]));
    const sorted = (values: number[]) => Array.from(new Set(values)).sort((a, b) => a - b);
    setFilterOptions({
      bedrooms: sorted([1, 2, 3, ...bedroomsAvailable]),
      bathrooms: sorted([1, 2, ...bathroomsAvailable]),
      bedroomsAvailable,
      bathroomsAvailable,
      cities: Array.from(new Set(nonRented.map((l: any) => l.city).filter(Boolean) as string[])).sort(),
      sqftMin: sqftValues.length ? Math.min(...sqftValues) : 0,
      sqftMax: sqftValues.length ? Math.max(...sqftValues) : 5000,
      amenities: Array.from(new Set<string>(allAmenities)).sort(),
    });
  }, [data, filterOptions.bedrooms.length]);

  // Screen-size preview (/preview.html): its page picker lists the units from here, and
  // ?preview=no-match applies a price nothing matches (under $500) once the page has loaded, so
  // the "No units match" card shows (the filter options above still come from all units).
  const noMatchPreview = useRef(new URLSearchParams(window.location.search).get("preview") === "no-match");
  useEffect(() => {
    const items: any[] = data?.listingCollection?.items?.filter(Boolean) ?? [];
    if (loading || !items.length || filtersActive) return;
    (window as any).__stabl3Units = items.map((l) => ({ id: l.sys.id, title: unitTitle(l.title, language), rented: !!l.rented }));
    if (noMatchPreview.current) {
      noMatchPreview.current = false;
      setFilters({ priceMax: PRICE_RANGE.MIN });
      setFiltersResetKey((k) => k + 1); // the panel opens showing that price
    }
  }, [data, loading, filtersActive, language]);

  // Client-side sqft filter (Contentful doesn't support squareFootage range queries).
  const matchesSqft = (listing: any) => {
    const sf = listing.squareFootage;
    if (!sf) return true;
    if (filters.sqftMin && sf < filters.sqftMin) return false;
    if (filters.sqftMax && sf > filters.sqftMax) return false;
    return true;
  };

  // Non-rented listings — the source for both map pins and geocoding fallback.
  const visibleListings = useMemo(
    () =>
      !loading && data?.listingCollection?.items?.length
        ? data.listingCollection.items.filter((l: any) => !l.rented && matchesSqft(l))
        : [],
    [data, loading, filters.sqftMin, filters.sqftMax], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Listings shown as tiles in list view: rented units (greyed out) + available
  // units that pass the client-side sqft filter.
  const tileListings = useMemo(
    () =>
      !loading && data?.listingCollection?.items?.length
        ? data.listingCollection.items.filter((l: any) => l.rented || matchesSqft(l))
        : [],
    [data, loading, filters.sqftMin, filters.sqftMax], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Geocodes any listing whose Contentful `location` is empty but has an `address`.
  const geocodedById = useGeocodedLocations(visibleListings);

  // Transform listings data into map features format, dropping any listing we
  // still can't resolve a location for (so the map never receives null coords).
  const features = useMemo(() => {
    return visibleListings
      .map((listing: any) => {
        const location = listing.location ?? geocodedById[listing.sys.id] ?? null;
        if (!location) return null;
        return {
          id: listing.sys.id,
          title: listing.title,
          location,
          images: listing.imagesCollection.items.filter((x: any) => x),
          price: listing.price,
          bedrooms: listing.bedrooms,
          bathrooms: listing.bathrooms,
          squareFootage: listing.squareFootage,
          address: listing.city,
          availableDate: listing.availableDate,
          videoTourLink: listing.videoTourLink,
        };
      })
      .filter(Boolean);
  }, [visibleListings, geocodedById]);

  // True when the page loaded with no filters and every unit is rented.
  const showNoUnitsBanner = !loading && !filtersActive && !features?.length;

  // In list view the card is centered on the whole screen (not just the area
  // under the fixed header). We measure where the scrolling listings area
  // starts and the card's height, then pin the card's center to mid-screen.
  const viewRef = useRef<HTMLDivElement>(null);
  // Width of the listings area's scroll bar (0 with overlay scroll bars, e.g. phones), so the
  // header's right side can line up with the cards instead of the window's edge.
  const [scrollbarWidth, setScrollbarWidth] = useState(0);
  // Width of the listings area, for the number of cards per row on very wide screens.
  const [viewWidth, setViewWidth] = useState(0);
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const update = () => {
      setScrollbarWidth(Math.max(0, el.offsetWidth - el.clientWidth));
      setViewWidth(el.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    // The scroll bar appears when the content grows taller than the area, too.
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [view]);
  const noUnitsCardRef = useRef<HTMLDivElement>(null);
  const [noUnitsTop, setNoUnitsTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!showNoUnitsBanner || view !== "list") return;
    const update = () => {
      const viewEl = viewRef.current;
      if (!viewEl) return;
      const viewTop = viewEl.getBoundingClientRect().top;
      const cardHalf = (noUnitsCardRef.current?.offsetHeight ?? 0) / 2;
      // Never let the card slide up under the header on short screens.
      setNoUnitsTop(Math.max(window.innerHeight / 2 - viewTop, cardHalf + 12));
    };
    update();
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    if (viewRef.current) observer.observe(viewRef.current);
    if (noUnitsCardRef.current) observer.observe(noUnitsCardRef.current);
    return () => {
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, [showNoUnitsBanner, view]);

  // Floating "pop-up" card (always shown, not dismissible). Same look in both
  // views; positioning is handled by the wrapper at each call site (sticky in
  // list view, absolute over the map in map view).
  const noUnitsBanner = <NoUnitsCard />;

  /**
   * Handler for when a map popup/marker is clicked
   * Highlights the corresponding listing in the list view
   */
  // Cards per row on very wide screens (0 = the usual layout): how many ~600 px cards fit in the
  // list (its 30 px side margins and the 16 px gaps left out), from 4 up to 6. So a 2560 px
  // screen shows 4, an ultrawide 3440 px shows 5, and only wider ones (3840 px and up) show 6.
  const WIDE_CARD_MIN = 600;
  const fitCards = Math.floor((viewWidth - 60 + 16) / (WIDE_CARD_MIN + 16));
  const wideColumns = !phoneSideways && fitCards >= 4 ? Math.min(6, fitCards) : 0;

  // The logo, clicked while already on this page (e.g. in Map view): back to the List view,
  // filters closed, top of the list. (Coming from another page, the list is shown anyway.)
  useEffect(() => {
    if (!(location.state as { listView?: boolean } | null)?.listView) return;
    setView("list");
    setIsSidebarOpen(false);
    viewRef.current?.scrollTo({ top: 0 });
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePopupClick = useCallback((feature: Feature) => {
    setActiveListingId(feature.id);
  }, [setActiveListingId]);

  /**
   * Handler for toggling between map and list views
   */
  const handleViewChange = (
    event: React.MouseEvent<HTMLElement>,
    newView: "list" | "map"
  ) => {
    if (newView !== null) {
      setView(newView);
      track("View Changed", { view: newView });
    }
  };

  // "No units match your criteria" (filters set, nothing found), in the list and the map:
  // the message, then Reset filters (main) and Get notified (side action) side by side,
  // centred, and Contact us below as a quiet text link (same as on a unit's page).
  const noMatchCard = (
    <NotFoundContainer>
      <NotFoundCard>
        <NotFoundTitle variant="h4">{t("notFound.sorry")} <p>{t("listings.noMatch")}</p></NotFoundTitle>
        <NotFoundBody>
          {t("listings.noMatchBody1")} {t("listings.noMatchBody2")}
        </NotFoundBody>
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
          <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", justifyContent: "center", flexWrap: "wrap" }}>
            <Button variant="contained" color="primary" disableElevation onClick={resetAllFilters} sx={{ borderRadius: 999, px: 3 }}>
              {t("filters.reset")}
            </Button>
            {/* Side action: orange outline, pill shape, icon. */}
            <GetNotifiedButton source="no-match-card" variant="outlined" sx={{ borderRadius: 999, px: 2.5 }} />
          </Box>
          <ContactLink source="no match card" sx={{ fontSize: "1rem" }} />
        </Box>
      </NotFoundCard>
    </NotFoundContainer>
  );

  // Filters (slider icon) and List/Map switch.
  const viewControls = (
    <>
      <Tooltip title={filtersActive ? t("listings.filtersOn") : t("listings.filters")}>
        <Button
          variant="outlined"
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          aria-label={t("listings.filters")}
          aria-pressed={isSidebarOpen}
          data-filters-toggle
          sx={{
            height: 40,
            minWidth: 48,
            px: 1,
            ...(filtersActive && { borderColor: "warning.main", color: "warning.main", borderWidth: 2, "&:hover": { borderWidth: 2 } }),
          }}
        >
          <Tune />
        </Button>
      </Tooltip>
      <ToggleButtonGroup
        size="small"
        value={view}
        exclusive
        onChange={handleViewChange}
        sx={{ "& .MuiToggleButton-root": { height: 40, px: 1.5, gap: 0.75, textTransform: "none", fontWeight: 700 } }}
      >
        <ToggleButton value="list" aria-label={t("listings.listView")}>
          <ListIcon fontSize="small" /> {t("listings.list")}
        </ToggleButton>
        <ToggleButton value="map" aria-label={t("listings.mapView")}>
          <MapIcon fontSize="small" /> {t("listings.map")}
        </ToggleButton>
      </ToggleButtonGroup>
    </>
  );

  // Phones (upright or sideways) and narrow tablets: List / Map float at the top right of the
  // listings, stacked, and stay there while scrolling (pinned to the listings area, outside
  // its scrolling). Filters is then the round button at the bottom right only. Hidden while
  // the filters panel is open.
  const floatingViewControls = (headerCollapsed || phoneSideways) && !isSidebarOpen && (
      <ToggleButtonGroup
        orientation="vertical"
        size="small"
        value={view}
        exclusive
        onChange={handleViewChange}
        sx={{
          position: "absolute",
          zIndex: 20,
          // A little inside the cards' top-right corner (cards are 16 / 20 / 30 px from the
          // sides on phones / tablets / wider screens).
          top: { xs: 18, sm: 20 },
          right: { xs: 26, sm: 30, md: 40 },
          bgcolor: "background.default",
          boxShadow: 5,
          borderRadius: 2,
          "& .MuiToggleButton-root": {
            flexDirection: "column",
            gap: "2px",
            width: 52,
            py: "6px",
            lineHeight: 1,
            fontSize: 11,
            fontWeight: 700,
            textTransform: "none",
            border: 0,
          },
          "& .MuiToggleButton-root.Mui-selected": { color: "primary.main" },
        }}
      >
        <ToggleButton value="list" aria-label={t("listings.listView")}>
          <ListIcon />
          {t("listings.list")}
        </ToggleButton>
        <ToggleButton value="map" aria-label={t("listings.mapView")}>
          <MapIcon />
          {t("listings.map")}
        </ToggleButton>
      </ToggleButtonGroup>
  );

  return (
    <ListingsContainer>
      {/* The page's main heading: read by screen readers and search engines, not shown. */}
      <Box
        component="h1"
        sx={{ position: "absolute", width: "1px", height: "1px", m: "-1px", p: 0, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", border: 0 }}
      >
        {t("listings.heading")}
      </Box>
      {firstLoad && <LogoLoader fullScreen />}
      {/* Filters and List/Map: in the header's bottom third when its buttons are shown;
          floating over the listings' top right when the header shows the burger. */}
      <Header
        setMode={setMode}
        onBookVisit={() => setBookDialogOpen(true)}
        belowOptions={viewControls}
        onCollapsedChange={setHeaderCollapsed}
        rightInset={isSidebarOpen ? 0 : scrollbarWidth}
      />

      <ViewContainer>
        {floatingViewControls}
        <View ref={viewRef} $sidebarOpen={isSidebarOpen}>
          <ViewInner>
            {view === "map" && (
  <MapContainer>
    {loading ? (
      <LogoLoader />
    ) : filtersActive && !features?.length ? (
      <Tiles>
        <Grid container>
          <Grid item xs={12}>
            {noMatchCard}
          </Grid>
        </Grid>
      </Tiles>
    ) : (
      <>
        {showNoUnitsBanner && (
          // Centered over the map; clicks outside the card still reach the map.
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              zIndex: 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              px: 2,
              pointerEvents: "none",
            }}
          >
            {noUnitsBanner}
          </Box>
        )}
        <Map features={features} onPopupClick={handlePopupClick} />
      </>
    )}
  </MapContainer>
)}

            {view === "list" && (
              // While the listing data is loading, avoid showing the NotFound UI to prevent a flash
              loading ? (
                <Tiles>
                  <Grid container>
                    <Grid item xs={12}>
                      <LogoLoader />
                    </Grid>
                  </Grid>
                </Tiles>
              ) : (
                // Show the "No units match" card only when filters are active and
                // nothing available matches. With no filters set, fall through to
                // the normal grid so rented units still display (greyed out).
                (filtersActive ? !features?.length : !tileListings.length) ? (
                  <Tiles>
                    <Grid container>
                      <Grid item xs={12}>
                        {noMatchCard}
                      </Grid>
                    </Grid>
                  </Tiles>
                ) : (
                  <Tiles style={showNoUnitsBanner ? { minHeight: "100%", boxSizing: "border-box" } : undefined}>
                    {showNoUnitsBanner && (
                      // Zero-height sticky anchor pinned to the middle of the
                      // screen, so the card stays centered while scrolling.
                      // alignItems: flex-start stops the card from being
                      // stretched/squashed to the anchor's zero height.
                      <Box
                        sx={{
                          position: "sticky",
                          top: noUnitsTop ?? "50%",
                          height: 0,
                          zIndex: 5,
                          display: "flex",
                          alignItems: "flex-start",
                          justifyContent: "center",
                          pointerEvents: "none",
                        }}
                      >
                        <Box
                          ref={noUnitsCardRef}
                          sx={{ width: "100%", display: "flex", alignItems: "flex-start", justifyContent: "center", transform: "translateY(-50%)" }}
                        >
                          {noUnitsBanner}
                        </Box>
                      </Box>
                    )}
                    {/* Between cards: 16 px side by side, 12 px between rows, on every screen.
                        Very wide screens: as many cards per row as fit while each stays at
                        least ~600 px wide: 4, 5 (ultrawide 3440 px), then 6 at most (3840 px
                        and wider). Narrower screens: the usual 1 to 4 per row. */}
                    <Grid container columnSpacing={2} rowSpacing={1.5} columns={wideColumns || 12}>
                      {(() => {
                        const ordered = tileListings.slice().reverse();
                        // The swipe hint (the first photo slides a little to show there are
                        // more): the first two available units with more than one photo. Rented
                        // units never slide.
                        const hinted = new Set(
                          ordered
                            .filter((l: any) => !l.rented && l.imagesCollection.items.filter((x: any) => x).length > 1)
                            .slice(0, 2)
                            .map((l: any) => l.sys.id)
                        );
                        return ordered.map((listing: any) => {
                          return (
                            <Grid
                              key={listing.sys.id}
                              item
                              // Two cards per row from tablets held upright (and phones held
                              // sideways) up; one when the filters panel shares a tablet's width.
                              xs={wideColumns ? 1 : phoneSideways ? 6 : 12}
                              sm={wideColumns ? 1 : isSidebarOpen && !phoneSideways ? 12 : 6}
                              md={wideColumns ? 1 : phoneSideways || isSidebarOpen ? 6 : 4}
                              xl={wideColumns ? 1 : isSidebarOpen ? 4 : 3}
                              onMouseOver={() => setActiveListingId(null)}
                            >
                              <Tile
                                id={listing.sys.id}
                                availableDate={listing.availableDate}
                                title={listing.title}
                                description={listing.shortKeyDescription}
                                bathrooms={listing.bathrooms}
                                bedrooms={listing.bedrooms}
                                squareFootage={listing.squareFootage}
                                price={listing.price}
                                videoTourLink={listing.videoTourLink}
                                images={listing.imagesCollection.items.filter(
                                  (x: any) => x
                                )}
                                active={activeListingId === listing.sys.id}
                                rented={listing.rented}
                                swipeHint={hinted.has(listing.sys.id)}
                              />
                            </Grid>
                          );
                        });
                      })()}
                    </Grid>
                  </Tiles>
                )
              )
            )}
          </ViewInner>
        </View>

        {/* A click or tap anywhere outside the open panel closes it (the first one). Windows
            opened from the panel (Get notified) count as inside. The Filters buttons toggle it
            themselves. */}
        <ClickAwayListener
          onClickAway={(e) => {
            if (!isSidebarOpen) return;
            if ((e.target as Element | null)?.closest?.("[data-filters-toggle]")) return;
            setIsSidebarOpen(false);
          }}
        >
          <Sidebar open={isSidebarOpen}>
            <SidebarHamburger
              open={isSidebarOpen}
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              aria-label={t("listings.closeFilters")}
            />

            <FiltersContainer>
              <Filters key={filtersResetKey} filters={filters} setFilters={setFilters} options={filterOptions} onClose={() => setIsSidebarOpen(false)} wide={phoneSideways} />
            </FiltersContainer>
          </Sidebar>
        </ClickAwayListener>

        <SidebarButton
          color="primary"
          size="large"
          active={filtersActive}
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          aria-label={filtersActive ? t("listings.filtersOn") : t("listings.filters")}
          data-filters-toggle
          // Phones held sideways: hidden while the panel fills the screen (it has its own X).
          sx={phoneSideways && isSidebarOpen ? { display: "none" } : undefined}
        >
          <Tune fontSize="large" />
        </SidebarButton>
      </ViewContainer>

      {/* "Sorry, this unit is no longer available" (arrived from a rented or deleted unit) */}
      <UnitGoneDialog
        open={!!unitGone}
        reason={unitGone || "rented"}
        availableCount={
          data?.listingCollection?.items ? data.listingCollection.items.filter((l: any) => l && !l.rented).length : null
        }
        onClose={() => setUnitGone(null)}
      />

      {/* Unit selection dialog — shown when BOOK A VISIT is clicked from the main listings page */}
      <Dialog
        open={bookDialogOpen}
        onClose={() => setBookDialogOpen(false)}
        // One unit left: a narrow window instead of a wide one with a single card.
        maxWidth={(data?.listingCollection?.items?.filter((l: any) => !l.rented).length ?? 0) <= 1 ? "xs" : "md"}
        fullWidth
        // Phones: narrow side margins, so the unit titles keep a readable size on one line.
        PaperProps={{ sx: { borderRadius: 3, borderTop: "6px solid", borderColor: "primary.main", mx: { xs: 1, sm: 4 }, width: { xs: "calc(100% - 16px)", sm: "calc(100% - 64px)" } } }}
        slotProps={{ backdrop: { sx: { backgroundColor: "rgba(0, 0, 0, 0.75)" } } }}
      >
        <DialogTitle sx={{ ...POPUP_TITLE_SX, pb: 0.5 }}>
          {t("listings.pickTitle")}
          <Typography variant="body1" component="p" color="text.secondary" sx={{ mt: 1, textAlign: "center" }}>
            {t("listings.pickSub")}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ pt: "12px !important", px: { xs: 1.5, sm: 3 } }}>
          {(() => {
            const available = (data?.listingCollection?.items?.filter((l: any) => !l.rented) ?? []).slice().reverse();
            if (!available.length) {
              return (
                <Typography color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
                  {t("listings.pickNone")}
                </Typography>
              );
            }
            return (
              <Grid container spacing={2} alignItems="stretch">
                {available.map((listing: any) => {
                  // First photo that exists (a link to an unpublished photo comes back empty).
                  const firstImage = listing.imagesCollection?.items?.find(Boolean);
                  const today = new Date();
                  const availDate = listing.availableDate ? new Date(listing.availableDate) : null;
                  const utcDate = availDate
                    ? new Date(availDate.getUTCFullYear(), availDate.getUTCMonth(), availDate.getUTCDate())
                    : null;
                  const formattedDate = availDate
                    ? availDate < today
                      ? t("common.availableNow")
                      : formatDateWithOrdinal({ date: utcDate!, language })
                    : null;

                  return (
                    <Grid item xs={12} sm={available.length > 1 ? 6 : 12} key={listing.sys.id} sx={{ display: "flex" }}>
                      <Paper
                        elevation={2}
                        onClick={() => {
                          setBookDialogOpen(false);
                          track("Book a Visit Clicked", { source: "unit picker", listing_id: listing.sys.id, title: listing.title });
                          navigate(`/listings/${listing.sys.id}/book`);
                        }}
                        sx={{
                          cursor: "pointer",
                          borderRadius: 2,
                          overflow: "hidden",
                          width: "100%",
                          display: "flex",
                          flexDirection: "column",
                          transition: "transform 0.15s ease, box-shadow 0.15s ease",
                          "&:hover": {
                            transform: "translateY(-3px)",
                            boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
                          },
                        }}
                      >
                        <Box sx={{ position: "relative", height: 220, overflow: "hidden", flexShrink: 0 }}>
                          {firstImage && (
                            <img
                              src={photoUrl(firstImage.url, 700)}
                              alt={firstImage.title}
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                          )}
                          {formattedDate && (
                            <Box sx={{
                              position: "absolute", top: 10, left: 10,
                              bgcolor: "primary.main", color: "primary.contrastText",
                              px: 1.5, py: 0.5, borderRadius: 1,
                              fontSize: "0.8rem", fontWeight: 700, pointerEvents: "none",
                            }}>
                              {formattedDate}
                            </Box>
                          )}
                        </Box>

                        {/* Same text as the listings page cards (title, facts line, highlights). */}
                        <Box sx={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", px: { xs: 0.5, sm: 0.75 }, py: 0.5 }}>
                          <CardDetails
                            title={listing.title}
                            bedrooms={listing.bedrooms}
                            bathrooms={listing.bathrooms}
                            squareFootage={listing.squareFootage}
                            price={listing.price}
                            description={listing.shortKeyDescription}
                          />
                        </Box>
                      </Paper>
                    </Grid>
                  );
                })}
              </Grid>
            );
          })()}
        </DialogContent>
      </Dialog>
    </ListingsContainer>
  );
};

export default Listings;
