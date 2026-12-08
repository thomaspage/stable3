import { Paper } from "@mui/material";
import styled from "styled-components";

/** The whole page: fills the screen and scrolls inside (the header scrolls with it). */
export const LayoutContainer = styled(Paper).attrs({ elevation: 0, square: true })({
  display: "flex",
  flexDirection: "column",
  height: "100vh",
  overflow: "auto",
  maxWidth: "100vw",
  overflowX: "hidden",
});
