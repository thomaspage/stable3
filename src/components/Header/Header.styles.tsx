import { styled } from "@mui/material/styles";
import { IconButton } from "@mui/material";


// shouldForwardProp: alignWithContainer only styles the header; it isn't passed on to the page.
export const HeaderContainer = styled("div", { shouldForwardProp: (p) => p !== "alignWithContainer" })<{ alignWithContainer?: boolean }>(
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
    // Phones: the same on every page, with some room above (phones' top edge is busy);
    // logo and burger lined up from the top.
    [theme.breakpoints.down("sm")]: {
      padding: alignWithContainer ? "14px 0 6px" : "14px 16px 6px",
      alignItems: "flex-start",
    },

    // Landscape tablets (and short laptop screens): a shorter header.
    [MEDIA_MID]: {
      padding: alignWithContainer ? "8px 0" : "10px 30px 8px",
    },
    // Landscape phones: a slim header, so the page keeps most of the little height there is.
    [MEDIA_SHORT]: {
      padding: alignWithContainer ? "6px 0" : "6px 20px",
      alignItems: "center",
    },

    // Holds the hidden copy of the buttons that is measured to decide burger or buttons.
    position: "relative",
  })
);

/**
 * Screen heights that get a shorter header:
 * - SHORT: phones held sideways (500 px tall or less) → slim header, always the burger.
 * - MID: tablets held sideways (and short laptop screens), 501–860 px tall → smaller logo.
 */
export const MEDIA_SHORT_QUERY = "(orientation: landscape) and (max-height: 500px)";
export const MEDIA_MID_QUERY = "(orientation: landscape) and (min-height: 501px) and (max-height: 860px)";
const MEDIA_SHORT = `@media ${MEDIA_SHORT_QUERY}`;
const MEDIA_MID = `@media ${MEDIA_MID_QUERY}`;

/** Logo's width ÷ height (src/assets/logoLight.png and logoDark.png). */
export const LOGO_RATIO = 1845 / 724;

/** Logo height: computers / tablets / phones; landscape tablets / landscape phones. */
export const LOGO_HEIGHT_COMPUTER = 140;
export const LOGO_HEIGHT_TABLET = 112;
export const LOGO_HEIGHT_PHONE = 88;
export const LOGO_HEIGHT_MID = 100;
export const LOGO_HEIGHT_SHORT = 56;

/** Middle of the big "STABL3" word, as a share of the logo's height (rows 241–530 of 724). */
const STABL3_MIDDLE = (241 + 530) / 2 / 724;

/** Phones: large burger, its middle on the middle of "STABL3" (logo and burger top-aligned). */
const BURGER_PHONE = 72;
const BURGER_ICON_PHONE = 56;

/**
 * Phones: the logo's height. 88 px, a little smaller on narrow phones (under ~360 px wide) so
 * the language button and the burger always fit beside it: the screen width minus the side
 * margins (2 × 16), the burger (72, 15 of it pulled into the margin), the language button (40,
 * plus 2 px before the burger) and 16 px of air between the logo and the button.
 */
const PHONE_LOGO_HEIGHT = `clamp(60px, calc((100vw - 147px) / ${LOGO_RATIO.toFixed(4)}), ${LOGO_HEIGHT_PHONE}px)`;
const BURGER_TOP_PHONE = `calc(${PHONE_LOGO_HEIGHT} * ${STABL3_MIDDLE.toFixed(4)} - ${BURGER_PHONE / 2}px)`;

/** Landscape phones: smaller burger to match the slim header. */
const BURGER_SHORT = 56;
const BURGER_ICON_SHORT = 40;

/**
 * Burger centred on a logo of the given height (the row is centred): pushed down a little so
 * its middle sits on the middle of "STABL3" (in a centred row, a top margin moves it by half).
 */
const stabl3Nudge = (logoHeight: number) => Math.round(2 * (STABL3_MIDDLE - 0.5) * logoHeight);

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
  // Right edge on the content's right edge (the listings), on every screen: the last icon or
  // "ENG" ends exactly where the listings do. (Pages inside a container, e.g. a unit's page,
  // set their own 8 px inset: see HeaderContainer.)
  marginRight: 0,

  // With a row under the buttons (listings page): computers split the logo's height,
  // 2/3 buttons and 1/3 row. Tablets (smaller logo) stack the two with a clear gap instead.
  "&.with-below .header-options": { flex: "2 1 0", padding: "0 0 0 20px" },
  "&.with-below .header-below": { flex: "1 1 0" },
  [theme.breakpoints.down("md")]: {
    "&.with-below": { gap: 14 },
    "&.with-below .header-options, &.with-below .header-below": { flex: "none" },
    // Slimmer buttons, so they fit beside the logo on more tablets.
    "& .header-options .MuiButton-root": { paddingLeft: 16, paddingRight: 16 },
  },
  // French (longer words) when the normal size doesn't fit but this does: the two buttons a
  // little smaller and closer, so tablets keep them instead of the burger. Set by Header.
  "&.tight .header-options": { gap: 6, paddingLeft: 8 },
  "&.tight .header-options .MuiButton-root": { paddingLeft: 8, paddingRight: 8, fontSize: "0.85rem", letterSpacing: "0.01em" },
  // Landscape tablets (smaller logo): the two rows stacked close together.
  [MEDIA_MID]: {
    "&.with-below": { gap: 8 },
    "&.with-below .header-options, &.with-below .header-below": { flex: "none" },
  },
  // Phones held sideways (slim header): everything on one line, a little smaller, so the
  // buttons fit beside the small logo instead of hiding behind the burger.
  [MEDIA_SHORT]: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginRight: 0,
    "&.with-below .header-options, &.with-below .header-below": { flex: "none" },
    "& .header-options": { padding: "0 0 0 12px", gap: 10 },
    // Filters and List / Map aren't in the header here: Filters has its round button at the
    // bottom right and List / Map floats over the listings, the same as on upright phones.
    "& .header-below": { display: "none" },
    "& .header-options .MuiButton-root": {
      minHeight: 40,
      padding: "6px 14px",
      fontSize: "0.875rem",
    },
    "& .header-options .MuiIconButton-root": {
      width: 44,
      height: 44,
      // The language button's "ENG" / "FRA" shrinks with the icons, so its letters end on the
      // content's right edge like the icons do (not past it, toward the phone's corner).
      fontSize: "0.875rem",
      "& .MuiSvgIcon-root": { fontSize: 28 },
    },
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
    height: PHONE_LOGO_HEIGHT,
    marginLeft: 0,
  },

  // Held sideways: tablets / phones.
  [MEDIA_MID]: { height: LOGO_HEIGHT_MID },
  [MEDIA_SHORT]: { height: LOGO_HEIGHT_SHORT, marginLeft: 0 },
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

/**
 * The language button beside the burger. Same top nudge as the burger, so the two share one
 * middle line. The burger's own left margin is dropped, so "ENG" sits about 23 px from the
 * burger's lines: it reads as part of the burger's group, with any extra room going between it
 * and the logo.
 */
export const BurgerSideSlot = styled("span")(({ theme }) => ({
  display: "inline-flex",
  marginLeft: 16, // the least air between the logo and the button
  marginRight: 2,
  "& + .header-burger": { marginLeft: 0 },
  [theme.breakpoints.between("sm", "md")]: { marginTop: stabl3Nudge(LOGO_HEIGHT_TABLET), marginRight: -9 },
  [theme.breakpoints.down("sm")]: { marginTop: BURGER_TOP_PHONE, marginRight: 2 },
  [MEDIA_SHORT]: { marginTop: stabl3Nudge(LOGO_HEIGHT_SHORT), marginRight: 4 },
}));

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
    // Its middle on the middle of "STABL3".
    marginTop: stabl3Nudge(LOGO_HEIGHT_TABLET),
    "& .MuiSvgIcon-root": {
      fontSize: 56,
    },
  },

  // Phones: large (same on every page), its middle on the middle of "STABL3".
  [theme.breakpoints.down("sm")]: {
    width: BURGER_PHONE,
    height: BURGER_PHONE,
    padding: 0,
    marginLeft: 16,
    marginRight: burgerPull(BURGER_PHONE, BURGER_ICON_PHONE),
    marginTop: BURGER_TOP_PHONE,
    "& .MuiSvgIcon-root": {
      fontSize: BURGER_ICON_PHONE,
    },
  },

  // Phones held sideways: smaller, to match the slim header.
  [MEDIA_SHORT]: {
    width: BURGER_SHORT,
    height: BURGER_SHORT,
    marginLeft: 16,
    marginRight: burgerPull(BURGER_SHORT, BURGER_ICON_SHORT),
    marginTop: stabl3Nudge(LOGO_HEIGHT_SHORT),
    "& .MuiSvgIcon-root": {
      fontSize: BURGER_ICON_SHORT,
    },
  },
}));

/** Phone menu: the language and X on top, then one full-width button per line, then light/dark. */
export const MobileDrawerContent = styled("div")(({theme}) => ({
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: 20,
  width: 280,
  maxWidth: "86vw",
}))