import { Container } from "@mui/material";
import { styled } from "styled-components";

export const BookingContainer = styled(Container)(({ theme }) => ({
  // No top padding: the header sits exactly where it does on the unit's page.
  paddingTop: 0,
  paddingBottom: 48,
}));

export const FormRow = styled("div")(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  gap: 8,
  marginBottom: 16,
  width: "100%",
}));
