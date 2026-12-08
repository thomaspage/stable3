import { styled } from "@mui/material/styles";
import { IconButton } from "@mui/material";

export const ThemeSelectorContainer = styled("div")({});

/** Sun / moon button: same size as the header's other icon buttons (Header.styles HEADER_ICON_SIZE / _FONT). */
export const Hamburger = styled(IconButton)({
  pointerEvents: "auto",
  minWidth: 0,
  height: 52,
  width: 52,
  borderRadius: 1000,
  textTransform: "uppercase",
  fontSize: "0.7rem",
  "& .MuiSvgIcon-root": {
    fontSize: 36,
  },
});
