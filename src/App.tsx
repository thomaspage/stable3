import { createTheme, CssBaseline, PaletteMode, useMediaQuery } from "@mui/material";
import {
  Navigate,
  Route,
  BrowserRouter as Router,
  Routes,
} from "react-router-dom";
import { ThemeProvider } from "styled-components";
import Layout from "./components/Layout";
import Listings from "./pages/Listings";

import { useLanguageSwitcher } from "./locale";
import {
  ApolloClient,
  ApolloLink,
  ApolloProvider,
  InMemoryCache,
  createHttpLink,
  from,
} from "@apollo/client";
import { setContext } from "@apollo/client/link/context";
import Listing from "./pages/Listing";
import Booking from "./pages/Booking/Booking";
import NotFound from "./pages/NotFound/NotFound";
import { lazy, Suspense, useEffect, useState } from "react";

// LOCAL TEST PAGES + TEST MODE (npm start only). In the live site's build these
// are null and the src/dev code is left out entirely. See src/dev/testMode.ts.
// Keep `process.env.NODE_ENV === "development"` written inline in each line:
// that is what lets the production build drop the src/dev files completely.
const TestPages = process.env.NODE_ENV === "development" ? lazy(() => import("./dev/TestPages")) : null;
const PopupGallery = process.env.NODE_ENV === "development" ? lazy(() => import("./dev/PopupGallery")) : null;
const PopupView = process.env.NODE_ENV === "development" ? lazy(() => import("./dev/PopupView")) : null;
const TestModeBadge = process.env.NODE_ENV === "development" ? lazy(() => import("./dev/TestModeBadge")) : null;
const IgnorePasswordManagers = process.env.NODE_ENV === "development" ? lazy(() => import("./dev/IgnorePasswordManagers")) : null;
const devLinks: ApolloLink[] =
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  process.env.NODE_ENV === "development" ? [require("./dev/testMode").testModeLink] : [];
// Environment config with hardcoded fallbacks so the app works even if .env.local
// isn't loaded (e.g. dev server not restarted). Real secrets should move to .env.local
// over time — see .env.example for the full list of REACT_APP_* variables.
const MAPBOX_TOKEN = process.env.REACT_APP_MAPBOX_TOKEN || "";
const CONTENTFUL_TOKEN = process.env.REACT_APP_CONTENTFUL_TOKEN || "";
const CONTENTFUL_SPACE_ID = process.env.REACT_APP_CONTENTFUL_SPACE_ID || "";
const CONTENTFUL_ENVIRONMENT = process.env.REACT_APP_CONTENTFUL_ENVIRONMENT || "master";

if (!MAPBOX_TOKEN || !CONTENTFUL_TOKEN || !CONTENTFUL_SPACE_ID) {
  // eslint-disable-next-line no-console
  console.error(
    "Missing env vars. Copy .env.example to .env.local and fill in:\n" +
      "  REACT_APP_MAPBOX_TOKEN, REACT_APP_CONTENTFUL_TOKEN, REACT_APP_CONTENTFUL_SPACE_ID",
  );
}

// Configure Apollo Client HTTP link to Contentful GraphQL API
const httpLink = createHttpLink({
  uri: `https://graphql.contentful.com/content/v1/spaces/${CONTENTFUL_SPACE_ID}/environments/${CONTENTFUL_ENVIRONMENT}`,
});

// Set up authentication for Contentful API
const authLink = setContext((_, { headers }) => ({
  headers: {
    ...headers,
    authorization: `Bearer ${CONTENTFUL_TOKEN}`,
  },
}));

// Initialize Apollo Client with auth and caching
const client = new ApolloClient({
  cache: new InMemoryCache(),
  link: from([...devLinks, authLink, httpLink]),
});

function App() {
  // Detect user's preferred color scheme from system settings
  const prefersDarkMode = useMediaQuery('(prefers-color-scheme: dark)');
  
  // Get stored theme preference from localStorage
  let localStorageMode = localStorage.getItem("mode") as PaletteMode;
  if (localStorageMode) {
    localStorageMode = localStorageMode === "dark" ? "dark" : "light";
  }

  // Initialize theme mode with preference order: localStorage > system preference > light
  const [mode, setMode] = useState<"light" | "dark">(
    localStorageMode || (prefersDarkMode ? "dark" : "light")
  );

  // Light / dark switched in another tab (or another frame of the test page): follow it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "mode" && (e.newValue === "dark" || e.newValue === "light")) setMode(e.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Create MUI theme with custom styling
  const theme = createTheme({
    palette: {
      mode,
      primary: {
        main: "rgb(215,133,56)", // Brand orange color
        contrastText: "#fff",
      }
    },
    components: {
      MuiButtonBase: {
        defaultProps: {
          disableRipple: true, // Disable ripple effect for cleaner UI
        },
      },
    },
    typography: {
      h5: {
        marginBottom: "0.25rem",
      },
      // Regular weight and at least 14 px: easy to read on phones and in sunlight (the
      // earlier 200 weight / 12.8 px small text was hard to read).
      body1: {
        fontSize: "1rem", // 16 px: main text
        fontWeight: 400,
      },
      body2: {
        fontSize: "0.875rem", // 14 px: secondary text (card details, captions in dialogs)
        fontWeight: 400,
      },
      button: {
        textTransform: "unset", // Keep original case for button text
      },
    },
  });

  // Initialize language switcher
  useLanguageSwitcher();
  
  return (
    <ApolloProvider client={client}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Router>
          <Routes>
            <Route path="/" element={<Layout />}>
              <Route index element={<Navigate to="/listings" replace />} />
              <Route path="listings" element={<Listings setMode={setMode} />} />
              <Route path="listings/:id" element={<Listing setMode={setMode} />} />
              <Route path="listings/:id/book" element={<Booking setMode={setMode} />} />
              {TestPages && (
                <Route
                  path="test"
                  element={
                    <Suspense fallback={null}>
                      <TestPages setMode={setMode} />
                    </Suspense>
                  }
                />
              )}
              {PopupGallery && (
                <Route
                  path="test/popups"
                  element={
                    <Suspense fallback={null}>
                      <PopupGallery setMode={setMode} />
                    </Suspense>
                  }
                />
              )}
              {PopupView && (
                <Route
                  path="test/popup"
                  element={
                    <Suspense fallback={null}>
                      <PopupView />
                    </Suspense>
                  }
                />
              )}
              {/* 404 page for unmatched routes */}
              <Route path="*" element={<NotFound setMode={setMode} />} />
            </Route>
          </Routes>
          {TestModeBadge && (
            <Suspense fallback={null}>
              <TestModeBadge />
            </Suspense>
          )}
          {IgnorePasswordManagers && (
            <Suspense fallback={null}>
              <IgnorePasswordManagers />
            </Suspense>
          )}
        </Router>
      </ThemeProvider>
    </ApolloProvider>
  );
}

export default App;
