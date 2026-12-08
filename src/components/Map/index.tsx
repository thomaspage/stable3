import { lazy, Suspense } from "react";
import { Box } from "@mui/material";
import { MapProps } from "./Map.types";

// The map library (Mapbox) is large, so it's only downloaded when a map is actually shown
// (Map view, a unit's page, Book a visit), not on every first visit.
const LazyMap = lazy(() => import("./Map"));

const Map = (props: MapProps) => (
  <Suspense fallback={<Box sx={{ height: "100%", minHeight: 160, bgcolor: "action.hover" }} />}>
    <LazyMap {...props} />
  </Suspense>
);

export default Map;
