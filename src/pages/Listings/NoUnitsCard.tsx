import { alpha, Box, Grow, Paper, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import GetNotifiedButton from "../../components/GetNotified";
import ContactLink from "../../components/ContactLink";
import { POPUP_BUTTON_SX, POPUP_TITLE_SX } from "../../components/popupStyles";

/**
 * Floating "Sorry, no units are currently available" card (always shown, not dismissible) on
 * the listings page when every unit is rented. Same look in list and map views; where it sits
 * is up to the caller. Also shown on its own by the local /test page.
 */
const NoUnitsCard = () => {
  const { t } = useTranslation();
  return (
    <Grow in appear timeout={400}>
      <Paper
        elevation={12}
        role="status"
        sx={{
          position: "relative",
          pointerEvents: "auto",
          width: "100%",
          maxWidth: 560,
          px: { xs: 3, sm: 4.5 },
          py: { xs: 3, sm: 3.5 },
          borderRadius: 4,
          textAlign: "center",
          borderTop: "6px solid",
          borderColor: "primary.main", // same orange as the Contact Us button
          bgcolor: (theme) => alpha(theme.palette.background.paper, 0.94),
          backdropFilter: "blur(6px)",
          boxShadow: "0 18px 50px rgba(0,0,0,0.35)",
        }}
      >
        <Typography variant="h5" component="h2" sx={POPUP_TITLE_SX}>
          {t("noUnits.title")}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
          {t("noUnits.body")}
        </Typography>
        <Box sx={{ mt: 2.5, display: "flex", gap: 1.5, justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}>
          <GetNotifiedButton source="no-units-card" variant="contained" size="large" disableElevation sx={POPUP_BUTTON_SX} />
          {/* Contact us: a quiet text link with the mail icon (same as on a unit's page), on the
              same line as the alert, which stays the main, filled action. */}
          <ContactLink source="no units card" size="large" />
        </Box>
      </Paper>
    </Grow>
  );
};

export default NoUnitsCard;
