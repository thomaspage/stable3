import { useEffect, useRef, useState } from "react";
import { gql, useQuery } from "@apollo/client";
import { Box, PaletteMode, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { usePageTitle } from "../hooks/usePageTitle";
import { POPUPS } from "./popupPreviews";

/**
 * LOCAL TEST PAGE — /test/popups: every pop-up and confirmation side by side. Each one runs in
 * its own frame (a small browser window of its own) at phone or computer width, cropped to just
 * the pop-up; "Missed sections in red" is a whole page, so it shows the page. Opened in a new tab
 * from /test. npm start only. Light/dark follows the site's setting (shared by the frames).
 */
const UNITS_QUERY = gql`
  query PopupGalleryUnits {
    listingCollection(limit: 200) {
      items {
        sys {
          id
        }
        title
        rented
      }
    }
  }
`;

const DEVICES = {
  phone: { w: 390, h: 844 },
  computer: { w: 1280, h: 900 },
};
// Pop-ups are shown at the same scale for both widths, so the computer ones (wider windows)
// look larger, like on a real screen. Whole pages are shrunk to fit.
const POPUP_SCALE = 0.8;
const PAGE_SCALE = { phone: 0.62, computer: 0.36 };
const PAD = 14; // room around the pop-up for its shadow

type Box4 = { x: number; y: number; w: number; h: number };

/** One frame, cropped to the pop-up inside it (or, for a page, the whole page shrunk). */
const Frame = ({ src, title, device, crop }: { src: string; title: string; device: keyof typeof DEVICES; crop: boolean }) => {
  const ref = useRef<HTMLIFrameElement>(null);
  const [box, setBox] = useState<Box4 | null>(null);
  const d = DEVICES[device];

  // Follow the pop-up's place and size (it can change: animations, a closed window, …).
  useEffect(() => {
    if (!crop) return;
    let stopped = false;
    const measure = () => {
      if (stopped) return;
      try {
        const doc = ref.current?.contentDocument;
        const papers = doc ? Array.from(doc.querySelectorAll<HTMLElement>(".MuiDialog-paper, [role=status]")) : [];
        const again = doc ? Array.from(doc.querySelectorAll<HTMLElement>("button")).find((b) => b.textContent === "Show again") : undefined;
        const el = papers[papers.length - 1] || again;
        if (el) {
          const r = el.getBoundingClientRect();
          const next = {
            x: Math.max(0, Math.round(r.left) - PAD),
            y: Math.max(0, Math.round(r.top) - PAD),
            w: Math.round(r.width) + 2 * PAD,
            h: Math.round(r.height) + 2 * PAD,
          };
          setBox((b) => (b && b.x === next.x && b.y === next.y && b.w === next.w && b.h === next.h ? b : next));
        }
      } catch {
        // not loaded yet
      }
      setTimeout(measure, 600);
    };
    measure();
    return () => {
      stopped = true;
    };
  }, [src, crop, device]);

  const scale = crop ? POPUP_SCALE : PAGE_SCALE[device];
  const view = crop ? box || { x: 0, y: 0, w: d.w, h: Math.round(d.h / 2) } : { x: 0, y: 0, w: d.w, h: d.h };
  return (
    <Box
      sx={{
        width: view.w * scale,
        height: view.h * scale,
        overflow: "hidden",
        borderRadius: 2,
        border: crop ? 0 : 1,
        borderColor: "divider",
        boxShadow: crop ? 0 : 2,
        bgcolor: "background.default",
        opacity: crop && !box ? 0.3 : 1,
      }}
    >
      <iframe
        ref={ref}
        title={title}
        src={src}
        style={{
          width: d.w,
          height: d.h,
          border: 0,
          transformOrigin: "0 0",
          transform: `scale(${scale}) translate(${-view.x}px, ${-view.y}px)`,
        }}
      />
    </Box>
  );
};

const PopupGallery = ({ setMode }: { setMode: (mode: PaletteMode) => void }) => {
  usePageTitle("All pop-ups | STABL3");
  const [device, setDevice] = useState<keyof typeof DEVICES>("phone");
  // Language of every pop-up (each frame opens with ?lang=…).
  const [lang, setLang] = useState<"fr" | "en">(() => (localStorage.getItem("stabl3:lang") === "fr" ? "fr" : "en"));
  const [theme, setTheme] = useState<PaletteMode>(() => (localStorage.getItem("mode") === "dark" ? "dark" : "light"));
  const { data } = useQuery(UNITS_QUERY);
  const items: any[] = data?.listingCollection?.items?.filter(Boolean) ?? [];
  const unit = items.find((l) => !l.rented) || items[0];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 } }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap", mb: 2 }}>
        <Box sx={{ flex: 1, minWidth: 260 }}>
          <Typography variant="h5" fontWeight={700}>
            Every pop-up and confirmation
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Each one is live (you can click in it) and already in that state. Nothing is sent. Close one and
            “Show again” brings it back.
          </Typography>
        </Box>
        <ToggleButtonGroup size="small" exclusive value={lang} onChange={(_, v) => v && setLang(v)} color="primary">
          <ToggleButton value="fr">Français</ToggleButton>
          <ToggleButton value="en">English</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup size="small" exclusive value={device} onChange={(_, v) => v && setDevice(v)} color="primary">
          <ToggleButton value="phone">Phone</ToggleButton>
          <ToggleButton value="computer">Computer</ToggleButton>
        </ToggleButtonGroup>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={theme}
          onChange={(_, v: PaletteMode | null) => {
            if (!v) return;
            setTheme(v);
            localStorage.setItem("mode", v); // the frames follow this (storage event)
            setMode(v);
          }}
          color="primary"
        >
          <ToggleButton value="light">Light</ToggleButton>
          <ToggleButton value="dark">Dark</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3, alignItems: "flex-start" }}>
        {POPUPS.map((p) => {
          const page = p.render ? `/test/popup?show=${p.id}` : p.page?.(unit);
          const src = page && page + (page.includes("?") ? "&" : "?") + `lang=${lang}`;
          return (
            <Box key={p.id}>
              <Typography variant="body2" fontWeight={700} sx={{ mb: 0.5 }}>
                {p.group} · {p.label}
              </Typography>
              {src ? (
                <Frame
                  key={`${p.id}-${device}-${lang}`}
                  src={src}
                  title={`${p.group}: ${p.label}`}
                  device={device}
                  // Only "Missed sections in red" is a whole page; everything else (the unit
                  // picker too) is cropped to its window.
                  crop={p.id !== "visit-errors"}
                />
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Needs a unit (loading…)
                </Typography>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

export default PopupGallery;
