import { styled } from "@mui/material/styles";
import { IconButton } from "@mui/material";


export const HeaderContainer = styled("div")<{ alignWithContainer?: boolean }>(
  ({ theme, alignWithContainer }) => ({
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    maxWidth: "100%",
    // Inside a page container there's side margin to spare, so the round icon buttons'
    // hover circle can reach past the content edge without being cut off.
    overflow: alignWithContainer ? "visible" : "hidden",
    // When used on a listing/unit page we want the header content to align with the page content edges
    // Less space under the header than above it, so the content sits closer.
    padding: alignWithContainer ? "12px 0" : "18px 30px 12px",

    // Inside a page container (a listing's page): logo and right-side buttons sit 8 px in
    // from the content edges, the same as the Back to Listings / Share row below.
    ...(alignWithContainer && {
      [theme.breakpoints.up("md")]: {
        "& .header-logo": { marginLeft: 8 },
        "& .header-right": { marginRight: 8 },
      },
    }),

    [theme.breakpoints.down("md")]: {
      padding: alignWithContainer ? "8px 0" : "10px 20px",
    },
    // Phones: snug to the top of the screen, the same on every page: logo and burger lined
    // up from the top (List / Map hangs under the burger on the listings page).
    [theme.breakpoints.down("sm")]: {
      padding: alignWithContainer ? "6px 0" : "6px 16px",
      alignItems: "flex-start",
    },

    // Holds the hidden copy of the buttons that is measured to decide burger or buttons.
    position: "relative",

    // Burger with the view switch under it (listings page, when the buttons don't fit): the
    // logo grows to the height of that column and shrinks only if the screen is too narrow.
    // Kept a little shorter than that column so it has room to breathe; its left edge lines
    // up with the cards' left edge and the column's right edge with the cards' right edge.
    "& .header-logo-link.tall": { flex: "1 1 auto", minWidth: 0, marginRight: 20 },
    "& .header-logo.tall": {
      height: "auto",
      width: "auto",
      maxWidth: "100%",
      maxHeight: 96,
      marginLeft: 0,
      // Phones: same size as on every other page.
      [theme.breakpoints.down("sm")]: { maxHeight: LOGO_HEIGHT_PHONE },
    },
  })
);

/** Logo's width ÷ height (src/assets/logoLight.png and logoDark.png). */
export const LOGO_RATIO = 1845 / 724;

/** Logo height when the buttons are shown: computers / tablets. */
export const LOGO_HEIGHT_COMPUTER = 140;
export const LOGO_HEIGHT_TABLET = 112;
/** Phones: the same on every page. */
export const LOGO_HEIGHT_PHONE = 88;

/** Middle of the big "STABL3" word, as a share of the logo's height (rows 241–530 of 724). */
const STABL3_MIDDLE = (241 + 530) / 2 / 724;

/**
 * Phones, burger on its own (a unit's page, Book a visit, 404): large, its middle on the
 * middle of "STABL3".
 */
const BURGER_ALONE_PHONE = 72;
const BURGER_ALONE_ICON_PHONE = 56;
const BURGER_ALONE_TOP_PHONE = Math.round(LOGO_HEIGHT_PHONE * STABL3_MIDDLE - BURGER_ALONE_PHONE / 2);

/**
 * Phones, burger with List / Map under it (listings page): a bit smaller to share the
 * space, sized so List / Map stays exactly where it is (6 + 60 + 4 = 70 px from the logo's top).
 */
const BURGER_PHONE = 60;
const BURGER_ICON_PHONE = 44;
const BURGER_TOP_PHONE = 6;
const BURGER_GAP_PHONE = 4;

/**
 * Tablets, burger on its own: centred on the logo by default; pushed down a little so its
 * middle sits on the middle of "STABL3" (in a centred row, a top margin moves it by half).
 */
const BURGER_ALONE_TABLET_NUDGE = Math.round(2 * (STABL3_MIDDLE - 0.5) * LOGO_HEIGHT_TABLET);

/**
 * Right side of the header (computer and roomy tablet screens). As tall as the logo: the
 * buttons on the top 2/3 and, when there is one, the row under them on the bottom 1/3.
 *
 * When they don't fit, the header shows the burger instead and this stays in the page,
 * hidden ("measuring"), so the header can tell when there is room again.
 */
export const RightColumn = styled("div")(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  alignSelf: "stretch",
  justifyContent: "center",
  flexShrink: 0,
  // Same breathing room on the right as the logo has on the left.
  marginRight: 16,

  // With a row under the buttons (listings page): computers split the logo's height,
  // 2/3 buttons and 1/3 row. Tablets (smaller logo) stack the two with a clear gap instead.
  "&.with-below .header-options": { flex: "2 1 0", padding: "0 0 0 20px" },
  "&.with-below .header-below": { flex: "1 1 0" },
  [theme.breakpoints.down("md")]: {
    // Right edge lined up with the content's right edge, like the logo on the left.
    marginRight: 0,
    "&.with-below": { gap: 14 },
    "&.with-below .header-options, &.with-below .header-below": { flex: "none" },
    // Slimmer buttons, so they fit beside the logo on more tablets.
    "& .header-options .MuiButton-root": { paddingLeft: 16, paddingRight: 16 },
  },

  "&.measuring": {
    position: "absolute",
    top: 0,
    right: 0,
    width: "max-content",
    visibility: "hidden",
    pointerEvents: "none",
  },
}));

/** Burger, with the view switch (List / Map) under it on the listings page. */
export const CompactRight = styled("div")(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-end",
  justifyContent: "center",
  gap: 6,
  flexShrink: 0,
  [theme.breakpoints.down("sm")]: {
    "&.with-options": { gap: BURGER_GAP_PHONE },
  },

  // With the view switch under it, a smaller burger keeps the column (and logo) compact.
  // Its three lines end on the same right edge as List / Map under it.
  "&.with-options .header-burger": {
    width: 64,
    height: 64,
    marginLeft: 0,
    marginRight: burgerPull(64, 44),
    marginTop: 0,
    "& .MuiSvgIcon-root": { fontSize: 44 },
    [theme.breakpoints.down("sm")]: {
      width: BURGER_PHONE,
      height: BURGER_PHONE,
      marginRight: burgerPull(BURGER_PHONE, BURGER_ICON_PHONE),
      // Exactly where it sits on the other pages.
      marginTop: BURGER_TOP_PHONE,
      "& .MuiSvgIcon-root": { fontSize: BURGER_ICON_PHONE },
    },
  },
}));

/** Bottom 1/3 of the right side: right-aligned, sitting on the logo's bottom line. */
export const BelowOptions = styled("div")({
  flex: "1 1 0",
  display: "flex",
  justifyContent: "flex-end",
  alignItems: "flex-end",
  gap: 8,
});

export const HeaderOptions = styled("div")(({ theme }) => ({
  display: "flex",
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "8px 0 8px 20px",
  gap: 12,
  flexWrap: "nowrap",
}));

export const Logo = styled("img")(({ theme }) => ({
  height: 140,
  margin: 0,
  // A little breathing room so the logo doesn't sit tight against the page's left edge.
  marginLeft: 16,
  flexShrink: 0,

  // Smaller on tablets and phones, its left edge lined up with the content's left edge.
  [theme.breakpoints.down("md")]: {
    height: LOGO_HEIGHT_TABLET,
    marginLeft: 0,
  },

  [theme.breakpoints.down("sm")]: {
    height: LOGO_HEIGHT_PHONE,
    marginLeft: 0,
  },
}));


/** Header icon buttons (bell, sun/moon, filters): 36 px icons in 52 px round buttons. */
export const HEADER_ICON_SIZE = 52;
export const HEADER_ICON_FONT = 36;

/**
 * Keeps the header's icon buttons close together, like the two outlined buttons. Pulled
 * right by the round buttons' inner padding (8 px), so the last icon itself (sun/moon) lines
 * up with the right edge of what's below it (List/Map, the Share button).
 */
export const IconGroup = styled("div")({
  display: "flex",
  alignItems: "center",
  gap: 8,
  marginRight: -8,
});

export const FilterButton = styled(IconButton)<{active?: boolean}>(({theme, active}) => ({
  backgroundColor: theme.palette.background.default,
  pointerEvents: "auto",
  minWidth: 0,
  height: HEADER_ICON_SIZE,
  width: HEADER_ICON_SIZE,
  borderRadius: 1000,
  textTransform: "uppercase",
  fontSize: "0.9rem",
  border: active ? `3px solid ${theme.palette.warning.main}` : undefined,
  "& .MuiSvgIcon-root": {
    fontSize: 32,
    color: active ? theme.palette.warning.main : undefined,
  },

  // Keep background solid on hover to avoid transparent look
  '&:hover': {
    backgroundColor: theme.palette.background.default,
  },

  [theme.breakpoints.down("sm")]: {
    display: "none",
  }
}));

/**
 * "Get notified" bell: same size as the sun/moon button next to it. Gives a short ring
 * a few seconds after the page opens, then once every minute (nothing for visitors who
 * turned off animations).
 */
export const BellButton = styled(IconButton)(({ theme }) => ({
  minWidth: 0,
  height: HEADER_ICON_SIZE,
  width: HEADER_ICON_SIZE,
  borderRadius: 1000,
  "& .MuiSvgIcon-root": {
    fontSize: HEADER_ICON_FONT,
    color: theme.palette.primary.main,
    transformOrigin: "50% 8%",
    animation: "stabl3-bell-ring 60s ease-in-out 4s infinite",
  },
  "@keyframes stabl3-bell-ring": {
    "0%": { transform: "rotate(0)" },
    "0.4%": { transform: "rotate(18deg)" },
    "0.8%": { transform: "rotate(-16deg)" },
    "1.2%": { transform: "rotate(12deg)" },
    "1.6%": { transform: "rotate(-8deg)" },
    "2%": { transform: "rotate(4deg)" },
    "2.4%, 100%": { transform: "rotate(0)" },
  },
  "@media (prefers-reduced-motion: reduce)": {
    "& .MuiSvgIcon-root": { animation: "none" },
  },
}));

/**
 * Negative right margin that puts the burger's three lines (not its round tap area) on the
 * content's right edge: half the empty space around the icon, plus the icon's own margin
 * (its lines start 3/24 in from its edge).
 */
const burgerPull = (button: number, icon: number) => -((button - icon) / 2 + (icon * 3) / 24);

/** Burger: only shown when the header's buttons don't fit next to the logo. */
export const MobileMenuButton = styled(IconButton)(({ theme }) => ({
  display: "flex",
  flexShrink: 0,
  borderRadius: 1000,
  alignItems: 'center',
  justifyContent: 'center',
  // Fixed square tap target and centered icon so hover/ripple is centered
  width: 64,
  height: 64,
  padding: 0,
  marginLeft: 20,
  marginRight: burgerPull(64, 40),
  "& .MuiSvgIcon-root": {
    fontSize: 40,
  },

  // iPad/medium resolution - larger size
  [theme.breakpoints.between("sm", "md")]: {
    width: 96,
    height: 96,
    padding: 0,
    marginLeft: 24,
    marginRight: burgerPull(96, 56),
    marginTop: BURGER_ALONE_TABLET_NUDGE,
    "& .MuiSvgIcon-root": {
      fontSize: 56,
    },
  },

  // Phones, on its own: large, its middle on the middle of "STABL3".
  [theme.breakpoints.down("sm")]: {
    width: BURGER_ALONE_PHONE,
    height: BURGER_ALONE_PHONE,
    padding: 0,
    marginLeft: 16,
    marginRight: burgerPull(BURGER_ALONE_PHONE, BURGER_ALONE_ICON_PHONE),
    marginTop: BURGER_ALONE_TOP_PHONE,
    "& .MuiSvgIcon-root": {
      fontSize: BURGER_ALONE_ICON_PHONE,
    },
  },
}));

export const MobileDrawerContent = styled("div")(({theme}) => ({
  display: "flex",
  flexDirection: "column",
  gap: 20,
  padding: 20,
  minWidth: 250,
}))