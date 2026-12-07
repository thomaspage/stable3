import { styled } from "@mui/material/styles";
// import { styled as styled2 } from "styled-components";
import { IconButton } from "@mui/material";

export const ThemeSelectorContainer = styled("div")(({ theme }) => ({
  // display: "flex",
  // flexDirection: "column",
  // alignItems: "flex-start",
  // width: 225,
  // zIndex: 1,

  // [theme.breakpoints.down("md")]: {
    // position: "absolute",
    // top: 15,
    // right: 15,
    // pointerEvents: "none",
  // },
}));

export const Hamburger = styled(IconButton)(({ theme }) => ({
  pointerEvents: "auto",
  minWidth: 0,
  // Same size as the header's other icon buttons (Header.styles HEADER_ICON_SIZE / _FONT).
  height: 52,
  width: 52,
  borderRadius: 1000,
  // lineHeight: "1rem",
  textTransform: "uppercase",
  fontSize: "0.7rem",
  "& .MuiSvgIcon-root": {
    fontSize: 36,
  },
  // zIndex: 1,

  // [theme.breakpoints.up("md")]: {
  //   display: "none",
  // },
}));
