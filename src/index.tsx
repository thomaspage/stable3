import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import "./i18n.ts";
import * as amplitude from "@amplitude/analytics-browser";

// Initialize Amplitude analytics
// TODO: Move API key to environment variable for better security
amplitude.init("15b432460b2f012db568163cc4564604", {
  defaultTracking: false, // Manual tracking for better control
});

// Old links used hash URLs (stabl3.ca/#/listings/abc). The site now uses clean URLs
// (stabl3.ca/listings/abc), so turn any old "#/..." link into its clean path before
// the router starts. Keeps links in old emails, texts and bookmarks working.
if (window.location.hash.startsWith("#/")) {
  window.history.replaceState(null, "", window.location.hash.slice(1));
}

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);

// Note: StrictMode is disabled to avoid double-rendering issues with Swiper
root.render(<App />);
