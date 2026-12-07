import { styled } from "@mui/material/styles";
import { IconButton } from "@mui/material";


export const HeaderContainer = styled("div")<{ alignWithContainer?: boolean }>(
  ({ theme, alignWithContainer }) => ({
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    maxWidth: "100%",
    overflow: "hidden",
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
    [theme.breakpoints.down("sm")]: {
      padding: alignWithContainer ? "6px 0" : "8px 16px",
    },
  })
);

/**
 * Right side of the header (computer screens). As tall as the logo: the buttons on the
 * top 2/3 and, when there is one, the row under them on the bottom 1/3.
 */
export const RightColumn = styled("div")(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  alignSelf: "stretch",
  justifyContent: "center",
  // Same breathing room on the right as the logo has on the left.
  marginRight: 16,

  [theme.breakpoints.down("md")]: {
    display: "none",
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

  [theme.breakpoints.down("md")]: {
    display: "none",
  },
}));

export const Logo = styled("img")(({ theme }) => ({
  height: 140,
  margin: 0,
  // A little breathing room so the logo doesn't sit tight against the page's left edge.
  marginLeft: 16,
  flexShrink: 0,

  // Make the logo noticeably smaller on medium and small screens
  [theme.breakpoints.down("md")]: {
    height: 96,
    marginLeft: 8,
  },

  [theme.breakpoints.down("sm")]: {
    height: 64,
    marginLeft: 0,
  },
}));


/** Header icon buttons (bell, sun/moon, filters): 36 px icons in 52 px round buttons. */
export const HEADER_ICON_SIZE = 52;
export const HEADER_ICON_FONT = 36;

/** Keeps the header's icon buttons close together, like the two outlined buttons. */
export const IconGroup = styled("div")({
  display: "flex",
  alignItems: "center",
  gap: 8,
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

export const MobileMenuButton = styled(IconButton)(({ theme }) => ({
  display: "none",
  flexShrink: 0,
  borderRadius: 1000,
  alignItems: 'center',
  justifyContent: 'center',

  [theme.breakpoints.down("md")]: {
    display: "flex",
    // Fixed square tap target and centered icon so hover/ripple is centered
    width: 64,
    height: 64,
    padding: 0,
    marginLeft: 20,
    marginRight: 8,
    "& .MuiSvgIcon-root": {
      fontSize: 40,
    },
  },

  // iPad/medium resolution - larger size
  [theme.breakpoints.between("sm", "md")]: {
    width: 96,
    height: 96,
    padding: 0,
    marginLeft: 24,
    marginRight: 8,
    "& .MuiSvgIcon-root": {
      fontSize: 56,
    },
  },

  [theme.breakpoints.down("sm")]: {
    width: 72,
    height: 72,
    padding: 0,
    marginLeft: 16,
    marginRight: 8,
    "& .MuiSvgIcon-root": {
      fontSize: 48,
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