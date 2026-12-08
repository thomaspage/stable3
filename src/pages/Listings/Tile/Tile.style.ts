import { Typography } from "@mui/material";
import styled from "styled-components";

export const TileContainer = styled('div')<{ $active: boolean}>(
  ({ $active, theme }) => ({
    height: "100%",
    // borderRadius: 10,
    color: theme.palette.text.primary,
    position: "relative",
    // overflow: "hidden",

    ...($active && {
      backgroundColor: theme.palette.grey[200],

      "&::after": {
        content: '""',
        display: "block",
        height: "2px",
        background: "black",
        borderRadius: 1000,
        position: "absolute",
        left: 15,
        right: 15,
        bottom: 7,
      },
    }),

    "&:hover": {
    //   backgroundColor: theme.palette.grey[200],
    },
  })
);

export const TileInner = styled('div')<{ $rented: boolean }>(
  ({ $rented, theme }) => ({

    ...($rented && {
      pointerEvents: "none",
      opacity: 0.4,
    }),


  })
);


export const Title = styled(Typography)({
  fontSize: "1.5rem",
  fontWeight: 700,
  textWrap: "balance"
});

export const Description = styled(Typography)({
  // fontSize: "1rem",
  fontWeight: 500,
  fontStyle: "italic",
  textWrap: "balance",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
});

export const TileContent = styled("div")({
  padding: "10px 10px 15px 10px",
})

/** Date / Rented label on upright tablets (600–899 px wide), where cards are full width.
 *  (Not on phones held sideways, which show two smaller cards per row.) */
const BIG_BADGE = {
  "@media (orientation: portrait)": { top: 14, left: 14, padding: "5px 14px", borderRadius: 4, fontSize: "1.2rem" },
};

export const AvailabilityBadge = styled(Typography).attrs({variant: "caption"})(({theme}) => ({
  position: "absolute",
  zIndex: 10,
  top: 10,
  left: 10,
  padding: "3px 10px",
  borderRadius: 3,
  fontSize: "0.9rem",
  backgroundColor: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  pointerEvents: "none",
  // Portrait tablets: cards are full width, so a bigger label to match the big photo.
  [theme.breakpoints.between("sm", "md")]: BIG_BADGE,
}))
export const RentedBadge = styled(Typography).attrs({variant: "caption"})(({theme}) => ({
  position: "absolute",
  zIndex: 1,
  top: 10,
  left: 10,
  padding: "3px 10px",
  borderRadius: 3,
  fontSize: "0.9rem",
  backgroundColor: theme.palette.error.main,
  color: theme.palette.error.contrastText,
  pointerEvents: "none",
  [theme.breakpoints.between("sm", "md")]: BIG_BADGE,
}))