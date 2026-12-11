import { track } from "../../analytics";
import { Hamburger, ThemeSelectorContainer } from "./ThemeSelector.styles";
import { Button, PaletteMode, Tooltip, useTheme } from "@mui/material";
import { DarkMode, LightMode } from "@mui/icons-material";
import { useTranslation } from "react-i18next";

/**
 * Theme selector component that toggles between light and dark modes
 * Persists user preference to localStorage
 */
const ThemeSelector = ({
  setMode,
  labeled,
  menuIcon,
}: {
  setMode: (mode: PaletteMode) => void;
  /** A full-width row with its name ("Switch to dark mode"). */
  labeled?: boolean;
  /** The phone menu's version: a framed button with just the moon (or sun), as tall as the
   *  menu's buttons, beside "Get notified". */
  menuIcon?: boolean;
}) => {
  const {
    palette: { mode },
  } = useTheme();
  const { t } = useTranslation();

  // Determine next mode and corresponding icon
  const newMode = mode === "light" 
    ? { mode: "dark", icon: DarkMode } 
    : { mode: "light", icon: LightMode };
  
  /**
   * Toggle theme and save preference to localStorage
   */
  const toggleTheme = () => {
    track("Theme Changed", { mode: newMode.mode });
    localStorage.setItem("mode", newMode.mode);
    setMode(newMode.mode as PaletteMode);
  };

  if (menuIcon) {
    const name = newMode.mode === "dark" ? t("theme.toDark") : t("theme.toLight");
    return (
      <Tooltip title={name}>
        <Button
          variant="outlined"
          color="inherit"
          onClick={toggleTheme}
          aria-label={name}
          sx={{ flex: "0 0 52px", minWidth: 0, minHeight: 48, px: 0, borderColor: "divider" }}
        >
          <newMode.icon />
        </Button>
      </Tooltip>
    );
  }

  if (labeled) {
    return (
      <Button
        fullWidth
        color="inherit"
        onClick={toggleTheme}
        startIcon={<newMode.icon />}
        sx={{ justifyContent: "flex-start", minHeight: 48, px: 1.5, fontSize: "1rem", textTransform: "none", fontWeight: 500 }}
      >
        {newMode.mode === "dark" ? t("theme.toDark") : t("theme.toLight")}
      </Button>
    );
  }

  return (
    <ThemeSelectorContainer>
      {/* Hover label names the mode the button switches to. */}
      <Tooltip title={newMode.mode === "dark" ? t("theme.dark") : t("theme.light")}>
        <Hamburger
          size="large"
          color="inherit"
          onClick={toggleTheme}
          aria-label={newMode.mode === "dark" ? t("theme.toDark") : t("theme.toLight")}
        >
          <newMode.icon fontSize="large" />
        </Hamburger>
      </Tooltip>
    </ThemeSelectorContainer>
  );
};

export default ThemeSelector;
