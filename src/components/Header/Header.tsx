import { useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Box, Button, Divider, Drawer, IconButton, PaletteMode, Tooltip, useTheme } from "@mui/material";
import { Close as CloseIcon, Menu as MenuIcon, NotificationsActive } from "@mui/icons-material";
import logoDark from "../../assets/logoDark.png";
import logoLight from "../../assets/logoLight.png";
import {
  BellButton,
  BelowOptions,
  BurgerSideSlot,
  HeaderContainer,
  HeaderOptions,
  IconGroup,
  LOGO_HEIGHT_COMPUTER,
  LOGO_HEIGHT_MID,
  LOGO_HEIGHT_SHORT,
  LOGO_HEIGHT_TABLET,
  LOGO_RATIO,
  Logo,
  MEDIA_MID_QUERY,
  MEDIA_SHORT_QUERY,
  MobileDrawerContent,
  MobileMenuButton,
  RightColumn,
} from "./Header.styles";
import ApplyButton from "components/ApplyButton";
import GetNotifiedButton from "components/GetNotified";
import ThemeSelector from "components/ThemeSelector";
import LanguageSwitch from "components/LanguageSwitch";
import { useTranslation } from "react-i18next";
import { useUnitsAvailable } from "../../hooks/useUnitsAvailable";
import { EXTERNAL_URLS } from "../../constants";
import { pageType, track } from "../../analytics";

/** The phone menu's buttons: full width, all the same height and text size. */
const MENU_BUTTON_SX = { width: "100%", minHeight: 48, padding: "10px 16px", fontSize: "1rem", textTransform: "uppercase" } as const;

/**
 * Header: logo on the left; on the right Book a visit, Apply, the Get Notified bell and the
 * light/dark switch when they fit, otherwise a burger that opens them in a side menu.
 */
const Header = ({
  setMode,
  alignWithContainer,
  onBookVisit,
  belowOptions,
  onCollapsedChange,
  rightInset,
}: {
  setMode?: (mode: PaletteMode) => void;
  /** Inside a page container (a unit's page, Book a visit, 404): lines up with its edges. */
  alignWithContainer?: boolean;
  /** BOOK A VISIT on the listings page: opens its "Which unit?" popup. */
  onBookVisit?: () => void;
  /**
   * When the buttons are shown: a row under them (the listings page's Filters and
   * List/Map). The right side then splits the logo's height: buttons on the top 2/3, this
   * row on the bottom 1/3.
   */
  belowOptions?: React.ReactNode;
  /**
   * Told whenever the header switches between its buttons and the burger, so the page can
   * show what was in belowOptions somewhere else (the listings page floats List / Map).
   */
  onCollapsedChange?: (collapsed: boolean) => void;
  /**
   * Pushes the right side in by this many px: the width of the listings area's scroll bar, so
   * the last button lines up with the cards' right edge (which stops at the scroll bar).
   */
  rightInset?: number;
}) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  // French only: its longer words may use the tighter buttons before falling back to the burger.
  const allowTightRef = useRef(false);
  allowTightRef.current = (i18n.resolvedLanguage || i18n.language || "").startsWith("fr");
  const logo = theme.palette.mode === "dark" ? logoDark : logoLight;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  // If pathname is /listings/:id or /listings/:id/... extract id
  const match = location.pathname.match(/^\/listings\/([^/]+)(?:\/|$)/);
  const listingId = match ? match[1] : null;
  const isBookingPage = location.pathname.endsWith("/book");

  // When every unit is rented there's nothing to visit, so BOOK A VISIT
  // becomes CONTACT US (mailto). A listing's own page always keeps BOOK A
  // VISIT since rented listings redirect away from their page.
  const unitsAvailable = useUnitsAvailable();
  const showContactInsteadOfBook = !listingId && unitsAvailable === false;

  // Bell (Get notified of new units) on the listings page, a listing's page and its
  // Book a visit page.
  const showBell = /^\/listings(\/[^/]+(\/book)?)?\/?$/.test(location.pathname);
  // Recorded with each sign-up: header-bell, header-bell-listing, header-bell-booking (same for header-menu).
  const sourceSuffix = isBookingPage ? "-booking" : listingId ? "-listing" : "";

  // Buttons or burger: the buttons are shown whenever they fit next to the logo (computers
  // and roomy tablets); otherwise the burger. Decided by measuring, so it adapts to every
  // screen width and to each page's buttons. The first guess (before measuring) uses the
  // usual tablet/computer boundary, so there's no flash on load.
  const containerRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== "undefined" && window.innerWidth < theme.breakpoints.values.md
  );
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const container = containerRef.current;
    const right = rightRef.current;
    if (!container || !right) return;
    const check = () => {
      const style = getComputedStyle(container);
      const available = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      // Logo as it is shown next to the buttons, with its 16 px side margin. (Phones held
      // sideways: small logo, buttons on one line beside it; the burger only if even that
      // doesn't fit.)
      const logoHeight = window.matchMedia(MEDIA_SHORT_QUERY).matches
        ? LOGO_HEIGHT_SHORT
        : window.matchMedia(MEDIA_MID_QUERY).matches
        ? LOGO_HEIGHT_MID
        : window.innerWidth >= theme.breakpoints.values.md
        ? LOGO_HEIGHT_COMPUTER
        : LOGO_HEIGHT_TABLET;
      // right.offsetWidth: the buttons at their natural width; + its right margin (if any) and
      // a little slack so the buttons never touch the logo. Measured at the normal size and at
      // the tighter one (the class is put back as it was right after).
      const base = logoHeight * LOGO_RATIO + 16 + (parseFloat(getComputedStyle(right).marginRight) || 0) + 8;
      const wasTight = right.classList.contains("tight");
      right.classList.remove("tight");
      const fitsNormal = base + right.offsetWidth <= available;
      right.classList.add("tight");
      const fitsTight = allowTightRef.current && base + right.offsetWidth <= available;
      if (!wasTight) right.classList.remove("tight");
      setTight(!fitsNormal && fitsTight);
      setCollapsed(!fitsNormal && !fitsTight);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(container);
    observer.observe(right);
    // Height changes too (turning a phone or tablet sideways).
    window.addEventListener("resize", check);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", check);
    };
  }, [theme.breakpoints.values.md, i18n.language]);

  useLayoutEffect(() => {
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);

  // Close the burger menu if the screen grows enough to show the buttons.
  useLayoutEffect(() => {
    if (!collapsed) setMobileMenuOpen(false);
  }, [collapsed]);

  const bookOrContactButton = (sx: object, onAfterClick?: () => void) =>
    showContactInsteadOfBook ? (
      <Button
        variant="outlined"
        size="large"
        color="inherit"
        href={EXTERNAL_URLS.EMAIL}
        onClick={() => {
          track("Contact Us Clicked", { source: "header", page: pageType(location.pathname) });
          onAfterClick?.();
        }}
        sx={sx}
      >
        {t("header.contactUs")}
      </Button>
    ) : (
      <Button
        variant="outlined"
        size="large"
        color="inherit"
        onClick={() => {
          onAfterClick?.();
          // On a unit's page it goes straight to Book a visit; elsewhere the "Which unit?"
          // popup opens first (counted when a unit is picked).
          if (listingId) track("Book a Visit Clicked", { source: "header", listing_id: listingId });
          if (listingId) navigate(`/listings/${listingId}/book`);
          else if (onBookVisit) onBookVisit();
          // Pages without their own handler (e.g. 404): go to the listings
          // page and open its "Which unit would you like to visit?" popup.
          else navigate("/listings", { state: { openBookVisit: true } });
        }}
        sx={sx}
      >
        {t("header.bookVisit")}
      </Button>
    );

  const applyLabel = isBookingPage ? t("header.applyDirectly") : undefined;

  return (
    <HeaderContainer ref={containerRef} alignWithContainer={alignWithContainer}>
      {/* The logo: back to the listings, in List view (also from the Map view of that page). */}
      <Link to="/listings" state={{ listView: true }} className="header-logo-link" style={{ display: "inline-flex", alignItems: "center" }}>
        <Logo src={logo} className="header-logo" alt="Gestion STABL3 Management" />
      </Link>

      {/* Buttons (+ optional row under them, e.g. Filters and List/Map). Still in the page
          but hidden while the burger is shown, so it can be measured. */}
      <RightColumn
        ref={rightRef}
        style={rightInset ? { marginRight: rightInset } : undefined}
        className={["header-right", belowOptions && "with-below", collapsed && "measuring", tight && "tight"].filter(Boolean).join(" ")}
        aria-hidden={collapsed || undefined}
      >
        <HeaderOptions className="header-options">
          {!isBookingPage &&
            bookOrContactButton({ minHeight: 48, padding: "10px 24px", fontSize: "1rem", textTransform: "uppercase" })}

          <ApplyButton label={applyLabel} />

          <IconGroup>
            {showBell && (
              <GetNotifiedButton
                source={`header-bell${sourceSuffix}`}
                renderButton={(open) => (
                  <Tooltip title={t("header.bell")}>
                    <BellButton size="large" color="inherit" onClick={open} aria-label={t("header.bell")}>
                      <NotificationsActive fontSize="large" />
                    </BellButton>
                  </Tooltip>
                )}
              />
            )}

            {setMode && <ThemeSelector setMode={setMode} />}
            <LanguageSwitch />
          </IconGroup>
        </HeaderOptions>
        {belowOptions && <BelowOptions className="header-below">{belowOptions}</BelowOptions>}
      </RightColumn>

      {/* Burger (when the buttons don't fit), with the language right beside it (one tap,
          without opening the menu). */}
      {collapsed && (
        <span style={{ display: "inline-flex", alignItems: "center", marginRight: rightInset || undefined }}>
        <BurgerSideSlot>
          <LanguageSwitch place="bar" />
        </BurgerSideSlot>
        <MobileMenuButton
          className="header-burger"
          color="inherit"
          aria-label={t("header.menu")}
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        >
          {mobileMenuOpen ? <CloseIcon /> : <MenuIcon />}
        </MobileMenuButton>
        </span>
      )}

      <Drawer anchor="right" open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)}>
        <MobileDrawerContent>
          {/* Top row: the English | Français slider on the left, in line with the X. */}
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5, mb: 1 }}>
            <LanguageSwitch place="menu" />
            <IconButton onClick={() => setMobileMenuOpen(false)} aria-label={t("header.closeMenu")} sx={{ mr: -1 }}>
              <CloseIcon />
            </IconButton>
          </Box>

          {/* The actions: one full-width button each, all the same size. */}
          {!isBookingPage &&
            bookOrContactButton(MENU_BUTTON_SX, () => setMobileMenuOpen(false))}

          <ApplyButton label={applyLabel} fullWidth />

          {/* Under a line: Get notified (3/4) and light / dark (the moon, 1/4) on one row. */}
          {(showBell || setMode) && <Divider sx={{ my: 0.5 }} />}
          {showBell ? (
            <Box sx={{ display: "flex", gap: 1 }}>
              <GetNotifiedButton
                source={`header-menu${sourceSuffix}`}
                variant="outlined"
                color="primary"
                size="large"
                sx={{ ...MENU_BUTTON_SX, flex: "1 1 auto", width: "auto", minWidth: 0, px: 1, whiteSpace: "nowrap", fontSize: "0.9rem", letterSpacing: "0.01em" }}
              />
              {setMode && <ThemeSelector setMode={setMode} menuIcon />}
            </Box>
          ) : (
            setMode && <ThemeSelector setMode={setMode} labeled />
          )}
        </MobileDrawerContent>
      </Drawer>
    </HeaderContainer>
  );
};

export default Header;
