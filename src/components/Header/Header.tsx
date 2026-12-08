import { useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Button,
  IconButton,
  PaletteMode,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  useTheme,
  Drawer,
} from "@mui/material";
import { Link } from 'react-router-dom';
import logoDark from "../../assets/logoDark.png";
import logoLight from "../../assets/logoLight.png";
import ListIcon from "@mui/icons-material/List";
import MapIcon from "@mui/icons-material/Map";
import MenuIcon from "@mui/icons-material/Menu";
import CloseIcon from "@mui/icons-material/Close";
import { NotificationsActive, Tune } from "@mui/icons-material";
import {
  BellButton,
  BelowOptions,
  CompactRight,
  FilterButton,
  LOGO_HEIGHT_COMPUTER,
  LOGO_HEIGHT_TABLET,
  LOGO_RATIO,
  IconGroup,
  RightColumn,
  HeaderContainer,
  HeaderOptions,
  Logo,
  MobileMenuButton,
  MobileDrawerContent,
} from "./Header.styles";
import ApplyButton from "components/ApplyButton";
import GetNotifiedButton from "components/GetNotified";
import ThemeSelector from "components/ThemeSelector";
import { useUnitsAvailable } from "../../hooks/useUnitsAvailable";
import { EXTERNAL_URLS } from "../../constants";

/**
 * Header component with logo, theme selector, and navigation controls
 * Responsive with mobile hamburger menu
 */
const Header = ({
  setMode,
  view,
  handleViewChange,
  setIsSidebarOpen,
  isSidebarOpen,
  alignWithContainer,
  filtersActive,
  onBookVisit,
  belowOptions,
  compactOptions,
}: {
  /**
   * When the buttons are shown: a row under them (the listings page's Filters and
   * List/Map). The right side then splits the logo's height: buttons on the top 2/3, this
   * row on the bottom 1/3.
   */
  belowOptions?: React.ReactNode;
  /**
   * When the burger is shown instead: what goes under the burger (the listings page's
   * List/Map switch). The logo then grows to the height of the burger + this.
   */
  compactOptions?: React.ReactNode;
  setMode?: (mode: PaletteMode) => void;
  view?: "map" | "list";
  handleViewChange?: (
    event: React.MouseEvent<HTMLElement>,
    newView: "list" | "map"
  ) => void;
  setIsSidebarOpen?: (open: boolean) => void;
  isSidebarOpen?: boolean;
  alignWithContainer?: boolean;
  filtersActive?: boolean;
  onBookVisit?: () => void;
}) => {
  const theme = useTheme();
  const logo = theme.palette.mode === "dark" ? logoDark : logoLight;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  // If pathname is /listings/:id or /listings/:id/... extract id
  const match = location.pathname.match(/^\/listings\/(?:([^\/]+))(?:\/|$)/);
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
  useLayoutEffect(() => {
    const container = containerRef.current;
    const right = rightRef.current;
    if (!container || !right) return;
    const check = () => {
      const style = getComputedStyle(container);
      const available = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      // Logo as it is shown next to the buttons, with its 16 px side margin.
      const logoHeight = window.innerWidth >= theme.breakpoints.values.md ? LOGO_HEIGHT_COMPUTER : LOGO_HEIGHT_TABLET;
      // right.offsetWidth: the buttons at their natural width; + its 16 px right margin and
      // a little slack so the buttons never touch the logo.
      const needed = logoHeight * LOGO_RATIO + 16 + right.offsetWidth + 16 + 8;
      setCollapsed(needed > available);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(container);
    observer.observe(right);
    return () => observer.disconnect();
  }, [theme.breakpoints.values.md]);

  // Close the burger menu if the screen grows enough to show the buttons.
  useLayoutEffect(() => {
    if (!collapsed) setMobileMenuOpen(false);
  }, [collapsed]);

  const tallLogo = collapsed && !!compactOptions;

  const bookOrContactButton = (sx: object, onAfterClick?: () => void) =>
    showContactInsteadOfBook ? (
      <Button
        variant="outlined"
        size="large"
        color="inherit"
        href={EXTERNAL_URLS.EMAIL}
        onClick={onAfterClick}
        sx={sx}
      >
        CONTACT US
      </Button>
    ) : (
      <Button
        variant="outlined"
        size="large"
        color="inherit"
        onClick={() => {
          onAfterClick?.();
          if (listingId) navigate(`/listings/${listingId}/book`);
          else if (onBookVisit) onBookVisit();
          // Pages without their own handler (e.g. 404): go to the listings
          // page and open its "Which unit would you like to visit?" popup.
          else navigate("/listings", { state: { openBookVisit: true } });
        }}
        sx={sx}
      >
        BOOK A VISIT
      </Button>
    );

  return (
    <HeaderContainer ref={containerRef} alignWithContainer={alignWithContainer}>
      <Link
        to="/listings"
        className={tallLogo ? "header-logo-link tall" : "header-logo-link"}
        style={{ display: 'inline-flex', alignItems: 'center' }}
        onClick={(e) => { handleViewChange?.(e as any, 'list'); }}
      >
        <Logo src={logo} className={tallLogo ? "header-logo tall" : "header-logo"} alt="Gestion STABL3 Management" />
      </Link>

      {/* Buttons (+ optional row under them, e.g. Filters and List/Map). Still in the page
          but hidden while the burger is shown, so it can be measured. */}
      <RightColumn
        ref={rightRef}
        className={["header-right", belowOptions && "with-below", collapsed && "measuring"].filter(Boolean).join(" ")}
        aria-hidden={collapsed || undefined}
      >
      <HeaderOptions className="header-options">
        {!isBookingPage &&
          bookOrContactButton({ minHeight: 48, padding: "10px 24px", fontSize: "1rem", textTransform: 'uppercase' })}

        <ApplyButton label={isBookingPage ? "APPLY DIRECTLY" : undefined} />

        <IconGroup>
        {showBell && (
          <GetNotifiedButton
            source={`header-bell${sourceSuffix}`}
            renderButton={(open) => (
              <Tooltip title="Get notified of new units">
                <BellButton size="large" color="inherit" onClick={open} aria-label="Get notified of new units">
                  <NotificationsActive fontSize="large" />
                </BellButton>
              </Tooltip>
            )}
          />
        )}

        {setMode && <ThemeSelector setMode={setMode} />}

        {setIsSidebarOpen && (
          <Tooltip title="Filters">
            <FilterButton
              active={filtersActive}
              color="primary"
              size="large"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              aria-label="Filters"
            >
              <Tune fontSize="large" />
            </FilterButton>
          </Tooltip>
        )}

        {handleViewChange && (
          <ToggleButtonGroup
            size="large"
            value={view}
            exclusive
            onChange={handleViewChange}
          >
            <ToggleButton value="list">
              <ListIcon fontSize="large" />
            </ToggleButton>
            <ToggleButton value="map">
              <MapIcon fontSize="large" />
            </ToggleButton>
          </ToggleButtonGroup>
        )}
        </IconGroup>
      </HeaderOptions>
      {belowOptions && <BelowOptions className="header-below">{belowOptions}</BelowOptions>}
      </RightColumn>

      {/* Burger (when the buttons don't fit), with the view switch under it if given. */}
      {collapsed && (
        <CompactRight className={compactOptions ? "with-options" : undefined}>
          <MobileMenuButton
            className="header-burger"
            color="inherit"
            aria-label="Menu"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <CloseIcon /> : <MenuIcon />}
          </MobileMenuButton>
          {compactOptions}
        </CompactRight>
      )}

      <Drawer
        anchor="right"
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      >
        <MobileDrawerContent>
          <IconButton
            onClick={() => setMobileMenuOpen(false)}
            sx={{ alignSelf: 'flex-end', marginBottom: 1 }}
          >
            <CloseIcon />
          </IconButton>

          {!isBookingPage &&
            bookOrContactButton(
              { minHeight: 48, padding: "10px 24px", fontSize: "1rem", marginBottom: 1, textTransform: 'uppercase' },
              () => setMobileMenuOpen(false)
            )}

          <ApplyButton label={isBookingPage ? "APPLY DIRECTLY" : undefined} />

          {showBell && (
            <GetNotifiedButton
              source={`header-menu${sourceSuffix}`}
              variant="outlined"
              color="primary"
              size="large"
            />
          )}

          {setMode && <ThemeSelector setMode={setMode} />}

          {setIsSidebarOpen && (
            <Button
              variant="outlined"
              color="primary"
              size="large"
              onClick={() => {
                setIsSidebarOpen(!isSidebarOpen);
                setMobileMenuOpen(false);
              }}
              startIcon={<Tune />}
              sx={filtersActive ? { border: `3px solid ${theme.palette.warning.main}` } : undefined}
            >
              Filters
            </Button>
          )}

          {handleViewChange && (
            <ToggleButtonGroup
              size="large"
              value={view}
              exclusive
              onChange={(e, v) => {
                handleViewChange?.(e, v);
                setMobileMenuOpen(false);
              }}
              fullWidth
            >
              <ToggleButton value="list">
                <ListIcon /> List
              </ToggleButton>
              <ToggleButton value="map">
                <MapIcon /> Map
              </ToggleButton>
            </ToggleButtonGroup>
          )}
        </MobileDrawerContent>
      </Drawer>
    </HeaderContainer>
  );
};

export default Header;
