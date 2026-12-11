import { Box, ButtonBase, IconButton, Tooltip } from "@mui/material";
import { useTranslation } from "react-i18next";
import { track } from "../analytics";
import { HEADER_ICON_SIZE } from "./Header/Header.styles";

/**
 * The French / English switch. The choice is remembered in this browser (see src/i18n.ts);
 * pages and Contentful listings switch right away.
 *   header: a round "ENG" / "FRA" button (the other language), the same size as the bell
 *           and the moon next to it
 *   bar:    the same, smaller, right beside the burger (phones and tablets)
 *   menu:   an English | Français slider, top left of the phone menu, in line with its X
 */

const NAMES = { en: "English", fr: "Français" } as const;
const CODES = { en: "ENG", fr: "FRA" } as const;

const useLanguage = () => {
  const { i18n, t } = useTranslation();
  const current: "fr" | "en" = i18n.resolvedLanguage === "fr" ? "fr" : "en";
  const change = (lng: "fr" | "en") => {
    if (lng === current) return;
    i18n.changeLanguage(lng);
    track("Language Changed", { language: lng });
  };
  return { current, other: (current === "fr" ? "en" : "fr") as "fr" | "en", change, t };
};

/** English | Français, with an orange thumb that slides under the current language. */
const LanguageSlider = () => {
  const { current, change, t } = useLanguage();
  const order = ["en", "fr"] as const;
  return (
    <Box
      role="radiogroup"
      aria-label={t("language.label")}
      sx={{
        position: "relative",
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        p: "3px",
        borderRadius: 999,
        bgcolor: "action.selected",
      }}
    >
      {/* The thumb: half the track, moved to the current language. */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          top: 3,
          bottom: 3,
          left: 3,
          width: "calc(50% - 3px)",
          borderRadius: 999,
          bgcolor: "primary.main",
          boxShadow: 1,
          transform: current === "fr" ? "translateX(100%)" : "none",
          transition: "transform .25s ease",
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        }}
      />
      {order.map((lng) => (
        <ButtonBase
          key={lng}
          role="radio"
          aria-checked={lng === current}
          lang={lng}
          onClick={() => change(lng)}
          sx={{
            position: "relative", // above the thumb
            px: 1.25,
            py: 0.75,
            borderRadius: 999,
            fontSize: "0.8125rem",
            fontWeight: 700,
            whiteSpace: "nowrap",
            color: lng === current ? "primary.contrastText" : "text.secondary",
            transition: "color .25s ease",
          }}
        >
          {NAMES[lng]}
        </ButtonBase>
      ))}
    </Box>
  );
};

const LanguageSwitch = ({ place = "header" }: { place?: "header" | "bar" | "menu" }) => {
  const { other, change } = useLanguage();
  if (place === "menu") return <LanguageSlider />;
  const bar = place === "bar";
  return (
    <Tooltip title={NAMES[other]}>
      <IconButton
        color="inherit"
        lang={other}
        aria-label={NAMES[other]}
        onClick={() => change(other)}
        sx={{
          // Beside the burger: 40 px on phones, 44 px from tablets up; in the header row, the
          // bell's and the moon's 52 px.
          width: bar ? { xs: 40, sm: 44 } : HEADER_ICON_SIZE,
          height: bar ? { xs: 40, sm: 44 } : HEADER_ICON_SIZE,
          // In the header row: 4 px closer to the moon. The crescent's right side is mostly its
          // empty "bite", so the same measured gap as bell–moon looks wider to the eye.
          ml: bar ? 0 : "-4px",
          fontFamily: "inherit",
          fontSize: bar ? { xs: "0.875rem", sm: "0.9375rem" } : "1.0625rem",
          fontWeight: 800,
          letterSpacing: "0.03em",
        }}
      >
        {CODES[other]}
      </IconButton>
    </Tooltip>
  );
};

export default LanguageSwitch;
