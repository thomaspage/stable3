import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import { PopupProps } from "./Popup.types";
import { Paper } from "@mui/material";

// The pop-up sits this far above its marker.
const GAP_ABOVE_MARKER = 15;

/**
 * Popup component for displaying content on the Mapbox map.
 * Always above its marker; when it opens, the map glides so the pop-up is in the middle of
 * the map, whole and readable on every screen (a phone held sideways has little height).
 */
export const Popup = ({ children, lngLat, map }: PopupProps) => {
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popupRef.current) return;

    // Create and configure Mapbox popup
    const popup = new mapboxgl.Popup({ maxWidth: "420px", anchor: "bottom" })
      .setLngLat(lngLat)
      .setOffset([0, -GAP_ABOVE_MARKER])
      .setDOMContent(popupRef.current)
      .addTo(map);

    // Center it: the marker goes half the pop-up's height (plus the gap) below the middle, so
    // the pop-up's own middle is the map's middle. (Measured right away: the pop-up is laid out
    // as soon as it's added.)
    const height = popup.getElement()?.getBoundingClientRect().height || 0;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const center = () =>
      map.easeTo({
        center: lngLat,
        offset: [0, Math.round(height / 2) + GAP_ABOVE_MARKER],
        duration: reduceMotion ? 0 : 450,
      });
    // Not while the map's style is (re)loading (e.g. right after light/dark changes): moving then
    // trips the map library. It glides as soon as the map is ready.
    if (map.isStyleLoaded()) center();
    else map.once("idle", center);

    // Cleanup: remove popup when component unmounts or dependencies change
    return () => {
      map.off("idle", center);
      popup.remove();
    };
  }, [children, lngLat, map]);

  return (
    <div style={{ display: "none" }}>
      <Paper ref={popupRef}>{children}</Paper>
    </div>
  );
};

export default Popup;
