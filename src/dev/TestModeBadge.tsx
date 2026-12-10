import { useEffect, useState } from "react";
import { Box, Button } from "@mui/material";
import { Science } from "@mui/icons-material";
import { getTestMode, setTestModeAndReload, TEST_MODE_EVENT, TEST_MODES } from "./testMode";

/**
 * Bottom-left reminder shown on every page while a local test scenario is on.
 * Only rendered under `npm start` (see App.tsx).
 */
const TestModeBadge = () => {
  const [mode, setMode] = useState(getTestMode());
  // Follow scenario changes made without a reload (the /test page's scenario cards).
  useEffect(() => {
    const update = () => setMode(getTestMode());
    window.addEventListener(TEST_MODE_EVENT, update);
    return () => window.removeEventListener(TEST_MODE_EVENT, update);
  }, []);
  if (!mode) return null;

  return (
    <Box
      sx={{
        position: "fixed",
        left: 12,
        bottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
        zIndex: 2000,
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        pl: 1.5,
        pr: 0.5,
        py: 0.5,
        borderRadius: 999,
        bgcolor: "#b3261e",
        color: "#fff",
        boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
        fontSize: "0.85rem",
        fontWeight: 700,
      }}
    >
      <Science sx={{ fontSize: 18 }} />
      <span>TEST MODE: {TEST_MODES[mode]}</span>
      <Button size="small" href="/test" sx={{ color: "#fff", minWidth: 0, ml: 0.5, textDecoration: "underline" }}>
        Change
      </Button>
      <Button
        size="small"
        onClick={() => setTestModeAndReload(null)}
        sx={{ color: "#fff", minWidth: 0, textDecoration: "underline" }}
      >
        Exit
      </Button>
    </Box>
  );
};

export default TestModeBadge;
