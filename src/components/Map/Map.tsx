import { ReactElement, useEffect, useRef, useState } from "react";
import mapboxgl, { LngLat, Marker } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import "./Map.css";
import Popup from "./Popup";
import { MapProps } from "./Map.types";
import ImageCarousel from "../ImageCarousel";
import { Link } from "react-router-dom";
import { formatCurrency, formatDateWithOrdinal } from "../../utils";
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
import { track } from "../../analytics";

// The map library is only downloaded when a map is shown (see ./index.tsx), so its key is
// set here rather than when the site starts.
mapboxgl.accessToken = process.env.REACT_APP_MAPBOX_TOKEN || "";

// Phones held sideways: little height, so the unit's pop-up is a compact card, the photo filling
// its left side and the details on the right (same breakpoint as the header's slim version).
const SHORT_QUERY = "(orientation: landscape) and (max-height: 500px)";

const Map = ({ features, onPopupClick, allowMarkerPopups = true, zoomOnly = false }: MapProps) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const {
    i18n: { language },
    t,
  } = useTranslation();

  const [popup, setPopup] = useState<{
    id: string | null;
    content: ReactElement | null;
    lngLat: LngLat | null;
  } | null>(null);

  const theme = useTheme();
  // Read when a marker is tapped (the handlers are set up once per set of markers).
  const compact = useMediaQuery(SHORT_QUERY);
  const compactRef = useRef(compact);
  compactRef.current = compact;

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

        // ... rest of click handler follows (no changes)

        // Show popup with listing details (larger image, top-left badge, and labeled circled button)
        // Compute formatted availability text (match listing page formatting & localization)
        let formattedAvailable: string | null = null;
        if (feature.availableDate) {
          const d = new Date(feature.availableDate);
          const today = new Date();
          const utcDate = new Date(
            d.getUTCFullYear(),
            d.getUTCMonth(),
            d.getUTCDate()
          );
          formattedAvailable =
            d < today
              ? t("common.availableNow")
              : formatDateWithOrdinal({ date: utcDate, language });
        }

        const photo = feature.images?.[0];
        const compactCard = (
          <Paper elevation={2} sx={{ display: 'flex', width: 400, maxWidth: 'calc(100vw - 32px)', minHeight: 150, borderRadius: '12px', overflow: 'hidden' }}>
            {/* The photo: the card's whole left side, cropped to fill it. */}
            <Box sx={{ position: 'relative', width: 165, flexShrink: 0, bgcolor: 'action.hover' }}>
              {photo && (
                <Link to={`/listings/${feature.id}`} style={{ display: 'block', height: '100%' }}>
                  <img
                    className="popup-compact-photo"
                    src={photo.url + (photo.url.includes('?') ? '&' : '?') + 'w=400&fm=jpg&q=75'}
                    alt={photo.title || feature.title}
                  />
                </Link>
              )}
              {formattedAvailable && (
                <Box sx={{ position: 'absolute', top: 8, left: 8, maxWidth: 'calc(100% - 16px)', bgcolor: 'background.paper', opacity: 0.85, px: 0.75, py: 0.25, borderRadius: 1, boxShadow: 1 }}>
                  <Typography variant='caption' noWrap sx={{ display: 'block', color: 'warning.main', fontWeight: 700, fontSize: '0.72rem' }}>
                    {formattedAvailable}
                  </Typography>
                </Box>
              )}
            </Box>
            {/* The details, left-aligned; room on the right of the title for the close button. */}
            <Box sx={{ flex: 1, minWidth: 0, py: 1.25, pl: 1.5, pr: 1.25, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 0.75 }}>
              <Link to={`/listings/${feature.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                <Typography
                  variant="h6"
                  sx={{
                    pr: 5,
                    fontWeight: 700,
                    fontSize: '1rem',
                    lineHeight: 1.25,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {feature.title}
                </Typography>
              </Link>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.25, rowGap: 0.25, color: 'text.secondary' }}>
                {feature.address && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                    <LocationOnOutlined sx={{ fontSize: 18 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.85rem' }}>{feature.address}</Typography>
                  </Box>
                )}
                {feature.bedrooms && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                    <BedOutlined sx={{ fontSize: 18 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.85rem' }}>{feature.bedrooms}</Typography>
                  </Box>
                )}
                {feature.bathrooms && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                    <ShowerOutlined sx={{ fontSize: 18 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.85rem' }}>{feature.bathrooms}</Typography>
                  </Box>
                )}
                {feature.squareFootage && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                    <SpaceDashboardOutlined sx={{ fontSize: 18 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.85rem' }}>{feature.squareFootage} {t("common.sqft")}</Typography>
                  </Box>
                )}
              </Box>
              <Box>
                <Link to={`/listings/${feature.id}`} style={{ textDecoration: 'none' }}>
                  <Button variant='outlined' size='small' sx={{ borderRadius: '999px', px: 1.5, py: 0.25 }}>
                    <Typography variant='button' sx={{ fontSize: 13, mr: 0.75 }}>{t("map.details")}</Typography>
                    <ArrowForward sx={{ fontSize: 18 }} />
                  </Button>
                </Link>
              </Box>
            </Box>
          </Paper>
        );

        const popupObj = {
          id: feature.id,
          content: compactRef.current ? compactCard : (
            <Paper elevation={2} sx={{ p: 1.5, maxWidth: { xs: 275, sm: 320, md: 420 }, borderRadius: '12px' }}>
              <Box sx={{ position: 'relative' }}>
                {/* top-left badge with availability */}
                {formattedAvailable && (
                  <Box sx={{ position: 'absolute', top: 8, left: 8, zIndex: 2, bgcolor: 'background.paper', opacity: 0.75, px: 1, py: 0.5, borderRadius: 1, boxShadow: 1 }}>
                    <Typography variant='caption' sx={{ display: 'block', color: 'warning.main', fontWeight: 700, fontSize: '0.8rem' }}>
                      {formattedAvailable}
                    </Typography>
                  </Box>
                )}

                {/* top-right badge with price (same styling as availability) */}
                {feature.price && (
                  <Box sx={{ position: 'absolute', top: 8, right: 8, zIndex: 2, bgcolor: 'background.paper', opacity: 0.75, px: 1, py: 0.5, borderRadius: 1, boxShadow: 1 }}>
                    <Typography variant='caption' sx={{ display: 'block', color: 'warning.main', fontWeight: 700, fontSize: '0.8rem' }}>
                      {formatCurrency({ amount: feature.price, language })}
                    </Typography>
                  </Box>
                )}

                {feature?.images && (
                  <Box className="popup-carousel" sx={{ overflow: 'hidden', borderRadius: 1 }}>
                    <ImageCarousel
                      images={feature.images}
                      showPreviews={false}
                      aspectRatio={1.6}
                    />
                  </Box>
                )}

                {/* Virtual Visit badge — only shown when a YouTube link exists. */}
                {feature.videoTourLink && (
                  <Link to={`/listings/${feature.id}`} style={{ textDecoration: 'none' }}>
                    <Box
                      sx={{
                        position: 'absolute',
                        bottom: 8,
                        right: 8,
                        zIndex: 3,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.5,
                        bgcolor: 'rgba(0, 0, 0, 0.65)',
                        color: '#fff',
                        pl: 0.75,
                        pr: 1.25,
                        py: 0.5,
                        borderRadius: 999,
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        letterSpacing: 0.3,
                        border: '1.5px solid',
                        borderColor: 'primary.main',
                      }}
                    >
                      <PlayArrow sx={{ fontSize: 18, color: 'primary.main' }} />
                      {t("common.virtualVisit")}
                    </Box>
                  </Link>
                )}
              </Box>

              <Box sx={{ mt: 1 }}>
                <Link to={`/listings/${feature.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <Typography
                    variant="h6"
                    sx={{
                      fontWeight: 700,
                      fontSize: '1.3rem',
                      textAlign: 'center',
                      cursor: 'pointer',
                      '&:hover': { textDecoration: 'underline' },
                    }}
                  >
                    {feature.title}
                  </Typography>
                </Link>
                {feature.description && (
                  <Typography variant="body2" sx={{ mt: 0.5, textAlign: 'center', fontSize: '0.8rem' }}>
                    {feature.description}
                  </Typography>
                )}
              </Box>

              {/* Highlights (optional) */}
              <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', justifyContent: 'center', mt: 1 }}>
                {feature.address && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0 }}>
                    <LocationOnOutlined sx={{ fontSize: 22 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.94rem' }}>{feature.address}</Typography>
                  </Box>
                )}
                {feature.bedrooms && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                    <BedOutlined sx={{ fontSize: 22 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.94rem' }}>{feature.bedrooms}</Typography>
                  </Box>
                )}
                {feature.bathrooms && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0 }}>
                    <ShowerOutlined sx={{ fontSize: 22 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.94rem' }}>{feature.bathrooms}</Typography>
                  </Box>
                )}
                {feature.squareFootage && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                    <SpaceDashboardOutlined sx={{ fontSize: 22 }} />
                    <Typography variant='caption' sx={{ fontSize: '0.94rem' }}>{feature.squareFootage} {t("common.sqft")}</Typography>
                  </Box>
                )}
              </Box>

              {/* Labeled circled button */}
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                <Link to={`/listings/${feature.id}`} style={{ textDecoration: 'none' }}>
                  <Button variant='outlined' size='small' sx={{ borderRadius: '999px', px: 2, py: 0.5 }}>
                    <Typography variant='button' sx={{ fontSize: 14, mr: 1 }}>{t("map.details")}</Typography>
                    <ArrowForward sx={{ fontSize: 20 }} />
                  </Button>
                </Link>
              </Box>
            </Paper>
          ),
          lngLat: coordinates,
        };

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

  return (
    <div className={zoomOnly ? "map-zoom-only" : undefined} style={{ height: "100%", position: "relative" }}>
      {popup?.lngLat && map.current && (
        <Popup lngLat={popup.lngLat} map={map.current}>
          {popup.content}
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
