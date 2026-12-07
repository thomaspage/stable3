import { useState } from "react";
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
  FilterButton,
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
}: {
  /**
   * Computer screens only: a row under the header buttons (the listings page's Filters and
   * List/Map). The right side then splits the logo's height: buttons on the top 2/3, this
   * row on the bottom 1/3.
   */
  belowOptions?: React.ReactNode;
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

  // Bell (Get notified of new units) on the listings page and on a listing's page.
  const showBell = /^\/listings(\/[^/]+)?\/?$/.test(location.pathname);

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
    <HeaderContainer alignWithContainer={alignWithContainer}>
      <Link to="/listings" style={{ display: 'inline-flex', alignItems: 'center' }} onClick={(e) => { handleViewChange?.(e as any, 'list'); }}>
        <Logo src={logo} className="header-logo" alt="Gestion STABL3 Management" />
      </Link>
      
      {/* Desktop Options (+ optional row under them, e.g. Filters and List/Map) */}
      <RightColumn className="header-right">
      <HeaderOptions style={belowOptions ? { flex: "2 1 0", padding: "0 0 0 20px" } : undefined}>
        {!isBookingPage &&
          bookOrContactButton({ minHeight: 48, padding: "10px 24px", fontSize: "1rem", textTransform: 'uppercase' })}

        <ApplyButton />

        <IconGroup>
        {showBell && (
          <GetNotifiedButton
            source={listingId ? "header-bell-listing" : "header-bell"}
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
      {belowOptions && <BelowOptions>{belowOptions}</BelowOptions>}
      </RightColumn>

      {/* Mobile Hamburger Menu */}
      <MobileMenuButton
        color="inherit"
        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
      >
        {mobileMenuOpen ? <CloseIcon /> : <MenuIcon />}
      </MobileMenuButton>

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

          <ApplyButton />

          {showBell && (
            <GetNotifiedButton
              source={listingId ? "header-menu-listing" : "header-menu"}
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
