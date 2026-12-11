import { Typography } from "@mui/material";
import styled from "styled-components";

export const FiltersContainer = styled.div({});

/** Section title in the filters panel ("Monthly rent", "Bedrooms"…). */
export const Capitalized = styled(Typography)({
  paddingTop: 20,

  "&:first-letter": {
    textTransform: "capitalize",
  },
});

export const ButtonsContainer = styled("div")({
  display: "flex",
  flexWrap: "wrap",
  gap: 5,
});
