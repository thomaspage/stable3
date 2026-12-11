import { useEffect, useMemo, useRef, useState } from "react";
import mapboxgl, { LngLat, Marker } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import "./Map.css";
import Popup from "./Popup";
import { Feature, MapProps } from "./Map.types";
import ImageCarousel from "../ImageCarousel";
import { Link } from "react-router-dom";
import { formatCurrency, formatDateWithOrdinal, unitTitle } from "../../utils";
import PlayArrow from "@mui/icons-material/PlayArrow";
import { useTranslation } from "react-i18next";
import { Paper, Typography, useTheme, Box, Button, ButtonGroup, useMediaQuery } from "@mui/material";
import Add from "@mui/icons-material/Add";
import Remove from "@mui/icons-material/Remove";
import ArrowForward from '@mui/icons-material/ArrowForward';
import BedOutlined from '@mui/icons-material/BedOutlined';
import ShowerOutlined from '@mui/icons-material/ShowerOutlined';
import SpaceDashboardOutlined from '@mui/icons-material/SpaceDashboardOutlined';

import LocationOnOutlined from '@mui/icons-material/LocationOnOutlined';
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, SINGLE_LISTING_ZOOM } from "../../constants";
import { fitTitle, titleBox } from "../unitTitleFit";
import { track } from "../../analytics";

// The map library is only downloaded when a map is shown (see ./index.tsx), so its key is
// set here rather than when the site starts.
mapboxgl.accessToken = process.env.REACT_APP_MAPBOX_TOKEN || "";

// Phones held sideways: little height, so the unit's pop-up is a wide card, the photos on the
// left and the details on the right (same breakpoint as the header's slim version). Same
// photos, badges, title, details and button as the upright card, only arranged side by side.
const SHORT_QUERY = "(orientation: landscape) and (max-height: 500px)";

// The pop-up's photos: same shape in both layouts (1.6 wide for 1 high).
const PHOTO_RATIO = 1.6;
// The sideways card: photos (so 165 px high, the card's full height) and a narrower column
// of details beside them.
const SIDEWAYS_PHOTO_WIDTH = 256;

// Width of a line of text in the site's font, so the sideways card's details column can be
// sized to its own text (no empty space beside short titles, balanced lines for long ones).
let measureCanvas: HTMLCanvasElement | null = null;
const textWidth = (text: string, font: string) => {
  measureCanvas = measureCanvas || document.createElement("canvas");
  const ctx = measureCanvas.getContext("2d");
  if (!ctx) return text.length * 8;
  ctx.font = font;
  return ctx.measureText(text).width;
};

/** A small label (availability, price): in a corner of the photos (side given), or in the
 *  flow (the sideways card's label row). In dark mode a lighter grey without shadow, so it
 *  doesn't stand out as a black box. */
const PhotoBadge = ({ children, side }: { children: React.ReactNode; side?: "left" | "right" }) => (
  <Box
    sx={(theme) => ({
      ...(side ? { position: "absolute", top: 8, [side]: 8, zIndex: 2, maxWidth: "calc(100% - 16px)" } : { minWidth: 0 }),
      bgcolor: theme.palette.mode === "dark" ? "grey.800" : "background.paper",
      opacity: theme.palette.mode === "dark" ? 0.9 : 0.85,
      px: 0.75,
      py: 0.25,
      borderRadius: 1,
      boxShadow: theme.palette.mode === "dark" ? "none" : 1,
      pointerEvents: "none",
    })}
  >
    <Typography variant="caption" noWrap sx={{ display: "block", color: "warning.main", fontWeight: 700, fontSize: "0.75rem" }}>
      {children}
    </Typography>
  </Box>
);

const Map = ({ features, onPopupClick, allowMarkerPopups = true, zoomOnly = false }: MapProps) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const {
    i18n: { language },
    t,
  } = useTranslation();

  // The unit whose pop-up is open. Its card is drawn from it (below), so turning the phone
  // while it's open switches the card to the other layout.
  const [popup, setPopup] = useState<{
    id: string;
    feature: Feature;
    lngLat: LngLat;
  } | null>(null);

  const theme = useTheme();
  const sideways = useMediaQuery(SHORT_QUERY);

  const popupRef = useRef(popup);
  const lastMarkerClickRef = useRef<number | null>(null);

  useEffect(() => {
    popupRef.current = popup;
  }, [popup]);

  // Initialize map once on component mount
  useEffect(() => {
    if (map.current) return; // Prevent reinitializing

    map.current = new mapboxgl.Map({
      container: mapContainer.current!,
      // Light or dark from the start (switching styles later reloads the whole map style).
      style: `mapbox://styles/mapbox/${theme.palette.mode}-v11`,
      center: DEFAULT_MAP_CENTER,
      zoom: DEFAULT_MAP_ZOOM,
      // zoomOnly: no dragging/rotating; wheel and pinch zoom around the centre (the unit).
      ...(zoomOnly && {
        dragPan: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        boxZoom: false,
        doubleClickZoom: false,
        keyboard: false,
        scrollZoom: { around: "center" },
        touchZoomRotate: { around: "center" },
      }),
    });
    if (zoomOnly) map.current.touchZoomRotate.disableRotation();

    // The map library fades markers through its "fog", and can throw while that fog isn't
    // ready yet (seen when the window is resized while the map is loading): "Cannot read
    // properties of undefined (reading 'get')". These maps have no fog, so a failed lookup
    // counts as "no fog" instead of an error.
    const lib = map.current as any;
    if (typeof lib._queryFogOpacity === "function") {
      const queryFogOpacity = lib._queryFogOpacity.bind(lib);
      lib._queryFogOpacity = (...args: unknown[]) => {
        try {
          return queryFogOpacity(...args);
        } catch {
          return 0;
        }
      };
    }

    // Close popup when clicking on the map (outside a marker)
    const handleMapClick = (e: any) => {
      // If the click originated from inside a marker element, ignore it so marker clicks can open popups
      const target = e?.originalEvent?.target as HTMLElement | undefined;
      if (target && target.closest && target.closest('.marker')) return;

      // If we recently clicked a marker (within 600ms) ignore this map click to avoid immediate close
      const last = lastMarkerClickRef.current;
      if (last && Date.now() - last < 600) return;

      popupRef.current = null;
      setPopup(null);
      // Remove any active marker highlight
      const els = document.querySelectorAll('.marker.active');
      els.forEach((el) => el.classList.remove('active'));
    };
    map.current.on('click', handleMapClick);

    // Cleanup listener on unmount
    return () => {
      if (map.current) {
        map.current.off('click', handleMapClick);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- zoomOnly is fixed per map

  // Update map style when the theme changes (light/dark mode). Not when the map starts: it
  // already has the right style, and reloading it then can break markers moving meanwhile.
  const styleModeRef = useRef(theme.palette.mode);
  useEffect(() => {
    if (!map.current || styleModeRef.current === theme.palette.mode) return;
    styleModeRef.current = theme.palette.mode;
    map.current.setStyle(`mapbox://styles/mapbox/${theme.palette.mode}-v11`);
  }, [theme.palette.mode]);

  // Keep Mapbox's canvas in sync when the parent container resizes
  // (e.g. when a sibling flex item grows after data loads).
  useEffect(() => {
    if (!mapContainer.current) return;
    const observer = new ResizeObserver(() => {
      map.current?.resize();
    });
    observer.observe(mapContainer.current);
    return () => observer.disconnect();
  }, []);

  // Update markers when features change
  useEffect(() => {
    if (!map.current) return;

    const markers: Marker[] = [];
    const elements: HTMLElement[] = [];
    const bounds = new mapboxgl.LngLatBounds();

    setPopup(null);

    if (!features) return;

    // Create and add markers for each listing
    for (const feature of features) {
      if (!feature.location) continue;

      // Create custom HTML marker element with price
      const el = document.createElement("div");
      el.className = "marker";
      // Plain text (never HTML), whatever the price field holds.
      el.textContent = feature.price ? formatCurrency({ amount: feature.price, language }) : "";

      elements.push(el);

      const coordinates = new LngLat(
        feature.location.lon,
        feature.location.lat
      );

      bounds.extend(feature.location);

      // Mark pointerdown early so map click handler can ignore the following click
      const onPointerDown = () => {
        lastMarkerClickRef.current = Date.now();
      };
      el.onpointerdown = onPointerDown;

      // Handle marker click to show popup (toggle on re-click)
      const onClick = function (e: MouseEvent) {
        (e as any).stopPropagation?.(); // Prevent map click event

        // If popups are disabled for this map (single-listing page), do nothing
        if (!allowMarkerPopups) return;

        // If clicking the same marker again, close the popup
        if (popupRef.current?.id === feature.id) {
          elements.forEach((element) => element.classList.remove("active"));
          popupRef.current = null;
          setPopup(null);
          onPopupClick?.(feature);
          return;
        }

        // Highlight clicked marker
        elements.forEach((element) => {
          element.classList.remove("active");
        });
        el.classList.add("active");

        const popupObj = { id: feature.id, feature, lngLat: coordinates };

        // mark the time of this marker click to prevent immediate map click from closing it
        lastMarkerClickRef.current = Date.now();
        popupRef.current = popupObj;
        setPopup(popupObj);
        track("Map Unit Opened", { listing_id: feature.id, title: feature.title });

        onPopupClick?.(feature);
      };

      // Attach handlers
      el.onclick = onClick;

      // Create and add marker to map
      const marker = new mapboxgl.Marker(el).setLngLat(feature.location);
      marker.addTo(map.current);
      markers.push(marker);
    }

    // Adjust map view to fit all markers once after creating them
    if (!bounds.isEmpty()) {
      if (features.length === 1) {
        // Single marker: center and zoom in
        map.current.setCenter(bounds.getCenter());
        map.current.setZoom(SINGLE_LISTING_ZOOM);
      } else {
        // Multiple markers: fit bounds with padding
        try {
          map.current.fitBounds(bounds, {
            padding: 100,
          });
        } catch {
          // Fallback with smaller padding if it fails
          map.current.fitBounds(bounds, {
            padding: 20,
          });
        }
      }
    }

    // Cleanup: remove markers when component unmounts or features change
    return () => {
      // Remove DOM handlers to avoid leaks
      elements.forEach((el) => {
        (el as HTMLElement).onclick = null;
        (el as HTMLElement).onpointerdown = null;
      });

      markers.forEach((marker) => marker.remove());
    };
  }, [features, language, onPopupClick, allowMarkerPopups, t]);

  // The open unit's card. Rebuilt (and the pop-up re-centred) only when the unit, the
  // phone's orientation or the language changes.
  const popupCard = useMemo(() => {
    if (!popup) return null;
    const feature = popup.feature;
    // "Unit #2" / "Unité #2" stays on one line when the title wraps.
    const title = unitTitle(feature.title, language).replace(/ (Unit\S*) (#?\S+)$/, " $1\u00a0$2").replace(/ (#\S+)$/, "\u00a0$1");
    // Sideways, the title takes two lines to use the card's height: the address (without its
    // trailing comma), then the unit ("459 La Verendrye Est." / "Unité #2"). Titles without
    // a unit stay on one line.
    const unitMatch = title.match(/^(.*?)[,\s\u00a0]+(Unit\S*[\s\u00a0]*#?[\s\u00a0]*\S+)$/);
    const titleLines = sideways && unitMatch ? [unitMatch[1], unitMatch[2]] : [title];
    const link = `/listings/${feature.id}`;

    // Availability, worded like the listing page.
    let available: string | null = null;
    if (feature.availableDate) {
      const d = new Date(feature.availableDate);
      const utcDate = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      available = d < new Date() ? t("common.availableNow") : formatDateWithOrdinal({ date: utcDate, language });
    }

    // Photos (swipe or arrows) with availability top left, price top right and the virtual
    // visit bottom right. The photos keep their frame (Map.css).
    const photos = (
      <Box sx={{ position: "relative" }}>
        {available && !sideways && <PhotoBadge side="left">{available}</PhotoBadge>}
        {feature.price && !sideways && <PhotoBadge side="right">{formatCurrency({ amount: feature.price, language })}</PhotoBadge>}
        {feature.images?.length ? (
          <Box className="popup-carousel" sx={{ overflow: "hidden", borderRadius: 1 }}>
            <ImageCarousel images={feature.images} showPreviews={false} aspectRatio={PHOTO_RATIO} />
          </Box>
        ) : (
          <Box sx={{ aspectRatio: String(PHOTO_RATIO), borderRadius: 1, bgcolor: "action.hover" }} />
        )}
        {feature.videoTourLink && (
          <Link to={link} style={{ textDecoration: "none" }}>
            <Box
              sx={{
                position: "absolute",
                bottom: 8,
                right: 8,
                zIndex: 3,
                display: "flex",
                alignItems: "center",
                gap: 0.25,
                bgcolor: "rgba(0, 0, 0, 0.65)",
                color: "#fff",
                pl: 0.5,
                pr: 1,
                py: 0.25,
                borderRadius: 999,
                fontSize: "0.72rem",
                fontWeight: 700,
                letterSpacing: 0.3,
                border: "1.5px solid",
                borderColor: "primary.main",
              }}
            >
              <PlayArrow sx={{ fontSize: 16, color: "primary.main" }} />
              {t("common.virtualVisit")}
            </Box>
          </Link>
        )}
      </Box>
    );

    const facts = [
      feature.address && { icon: LocationOnOutlined, text: feature.address },
      feature.bedrooms && { icon: BedOutlined, text: String(feature.bedrooms) },
      feature.bathrooms && { icon: ShowerOutlined, text: String(feature.bathrooms) },
      feature.squareFootage && { icon: SpaceDashboardOutlined, text: `${feature.squareFootage} ${t("common.sqft")}` },
    ].filter(Boolean) as { icon: typeof BedOutlined; text: string }[];

    const detailsButton = (
      <Link to={link} style={{ textDecoration: "none" }}>
        <Button variant="outlined" size="small" sx={{ borderRadius: "999px", px: 1.5, py: 0.25 }}>
          <Typography variant="button" sx={{ fontSize: 13, mr: 0.75 }}>{t("map.details")}</Typography>
          <ArrowForward sx={{ fontSize: 18 }} />
        </Button>
      </Link>
    );

    const details = (
      <>
        {/* One line: upright, sized to the card's width (fits the longest title allowed);
            sideways, the column is made wide enough for it. */}
        <Link to={link} style={{ textDecoration: "none", color: "inherit", display: "block", maxWidth: "100%" }}>
          <Typography
            variant="h6"
            component="p"
            className="popup-title"
            sx={{
              fontWeight: 700,
              lineHeight: 1.25,
              textAlign: "center",
              "&:hover": { textDecoration: "underline" },
              ...(sideways
                ? { fontSize: "1.05rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
                : fitTitle(1.05)),
            }}
          >
            {titleLines.length === 2 ? (
              <>
                {titleLines[0]}
                <br />
                {titleLines[1]}
              </>
            ) : (
              title
            )}
          </Typography>
        </Link>
        {!sideways && feature.description && (
          <Typography variant="body2" sx={{ textAlign: "center", fontSize: "0.8rem", lineHeight: 1.35 }}>
            {feature.description}
          </Typography>
        )}
        {facts.length > 0 && (
          <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: 1.25, rowGap: 0.25 }}>
            {facts.map(({ icon: Icon, text }, i) => (
              <Box key={i} sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
                <Icon sx={{ fontSize: 18 }} />
                <Typography variant="caption" sx={{ fontSize: "0.85rem" }}>{text}</Typography>
              </Box>
            ))}
          </Box>
        )}
        {/* Sideways, the button is pinned to the bottom of the details column instead. */}
        {!sideways && detailsButton}
      </>
    );

    // Sideways: the details column takes its width from its text: as wide as the longest of
    // title, facts, labels and button on one line (200 to 280 px; the longest title allowed
    // fits in 280). Facts longer than that wrap under each other.
    const price = feature.price ? formatCurrency({ amount: feature.price, language }) : "";
    const ff = theme.typography.fontFamily;
    const titleW = Math.max(...titleLines.map((line) => textWidth(line, `700 16.8px ${ff}`) + line.length * 0.13 + 6));
    // (Icon 18 + gap 2, the text with its 0.45 px letter spacing; 10 px between facts.)
    const factsW = facts.reduce((sum, f) => sum + 20 + textWidth(f.text, `400 13.6px ${ff}`) + f.text.length * 0.46, 0) + 10 * Math.max(0, facts.length - 1) + 4;
    const labelW = (s: string) => (s ? textWidth(s, `700 12px ${ff}`) + 14 : 0);
    const labelsW = labelW(available || "") + labelW(price) + 16;
    const buttonW = textWidth(t("map.details"), `500 13px ${ff}`) + 54;
    const columnW = Math.ceil(Math.min(280, Math.max(200, titleW, factsW, labelsW, buttonW)));

    // Sideways: photos on the left, the details centred beside them (as one block, so the gaps
    // are the same whatever the text). The labels sit in a row on top: availability on the
    // left, price on the right. Upright: photos on top, details centred under them. No close
    // button: a tap on the map closes the pop-up.
    return sideways ? (
      // The details column is as tall as the photos: date pinned top left, price top right,
      // "Voir le logement" pinned at the bottom centre, title and facts centred in between.
      // They stay put whatever the length of the text.
      <Paper elevation={2} sx={{ position: "relative", display: "flex", alignItems: "stretch", gap: 1.5, p: 1, pr: 1.5, maxWidth: "calc(100vw - 32px)", boxSizing: "border-box", borderRadius: "12px" }}>
        <Box sx={{ width: SIDEWAYS_PHOTO_WIDTH, flexShrink: 0, alignSelf: "center" }}>{photos}</Box>
        <Box
          sx={{
            width: columnW,
            flexShrink: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Box sx={{ alignSelf: "stretch", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, minHeight: 22 }}>
            {available ? <PhotoBadge>{available}</PhotoBadge> : <span />}
            {price && <PhotoBadge>{price}</PhotoBadge>}
          </Box>
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0.75 }}>
            {details}
          </Box>
          {detailsButton}
        </Box>
      </Paper>
    ) : (
      <Paper elevation={2} sx={{ p: 1, width: { xs: 270, sm: 300, md: 400 }, maxWidth: "calc(100vw - 32px)", boxSizing: "border-box", borderRadius: "12px" }}>
        {photos}
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0.75, mt: 1, mb: 0.5, ...titleBox }}>
          {details}
        </Box>
      </Paper>
    );
  }, [popup, sideways, language, t, theme.typography.fontFamily]);

  return (
    <div className={zoomOnly ? "map-zoom-only" : undefined} style={{ height: "100%", position: "relative" }}>
      {popup && popupCard && map.current && (
        <Popup lngLat={popup.lngLat} map={map.current} maxWidth={sideways ? "none" : "420px"}>
          {popupCard}
        </Popup>
      )}
      <div ref={mapContainer} style={{ width: "100%", height: "100%" }}></div>

      {/* zoomOnly: + / − buttons (Mapbox's own controls are hidden site-wide in Map.css). */}
      {zoomOnly && (
        <ButtonGroup
          orientation="vertical"
          variant="contained"
          color="inherit"
          disableElevation
          sx={{
            position: "absolute",
            top: 10,
            right: 10,
            zIndex: 1,
            boxShadow: 2,
            borderRadius: 2,
            overflow: "hidden",
            "& .MuiButton-root": {
              minWidth: 36,
              width: 36,
              height: 36,
              p: 0,
              bgcolor: "background.paper",
              color: "text.primary",
              "&:hover": { bgcolor: "action.hover" },
            },
          }}
        >
          <Button aria-label={t("map.zoomIn")} onClick={() => map.current?.zoomIn()}>
            <Add fontSize="small" />
          </Button>
          <Button aria-label={t("map.zoomOut")} onClick={() => map.current?.zoomOut()}>
            <Remove fontSize="small" />
          </Button>
        </ButtonGroup>
      )}
    </div>
  );
};

export default Map;
