import { Container } from "@mui/material";
import { styled } from "styled-components";

export const BookingContainer = styled(Container)(({ theme }) => ({
  // No top padding: the header sits exactly where it does on the unit's page.
  paddingTop: 0,
  paddingBottom: 48,
}));

/**
 * One question of the form: the question first, then its answers, all lined up on the left.
 * The gap between the question and its answers (and between answers) is the same everywhere.
 */
export const FormRow = styled("div")(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  gap: 10, // same as ANSWER_GAP in Booking.tsx
  marginBottom: 24,
  width: "100%",
}));
