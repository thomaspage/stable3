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
export const Popup = ({ children, lngLat, map, maxWidth = "420px" }: PopupProps) => {
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popupRef.current) return;

    // No close button (×): a tap anywhere on the map closes the pop-up, on every screen.
    // focusAfterOpen off: the map library would otherwise put the focus on the title link,
    // drawing a big square outline around it on a simple click.
    const popup = new mapboxgl.Popup({ maxWidth, anchor: "bottom", closeButton: false, focusAfterOpen: false })
      .setLngLat(lngLat)
      .setOffset([0, -GAP_ABOVE_MARKER])
      .setDOMContent(popupRef.current)
      .addTo(map);

    // Center it: the marker goes half the pop-up's height (plus the gap) below the middle, so
    // the pop-up's own middle is the map's middle. (The pop-up is laid out as soon as it's
    // added, so its height can be measured right away.)
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const center = () => {
      const height = popup.getElement()?.getBoundingClientRect().height || 0;
      map.easeTo({
        center: lngLat,
        offset: [0, Math.round(height / 2) + GAP_ABOVE_MARKER],
        duration: reduceMotion ? 0 : 450,
      });
    };
    // Not while the map's style is (re)loading (page just opened, light/dark just changed):
    // moving then trips the map library. It glides as soon as the map is ready.
    const centerWhenReady = () => {
      map.off("idle", center);
      if (map.isStyleLoaded()) center();
      else map.once("idle", center);
    };
    centerWhenReady();
    // The map changed size (phone turned, window resized): centred again in the new space.
    map.on("resize", centerWhenReady);

    // Cleanup: remove popup when component unmounts or dependencies change
    return () => {
      map.off("idle", center);
      map.off("resize", centerWhenReady);
      popup.remove();
    };
  }, [children, lngLat, map, maxWidth]);

  return (
    <div style={{ display: "none" }}>
      <Paper ref={popupRef}>{children}</Paper>
    </div>
  );
};

export default Popup;
