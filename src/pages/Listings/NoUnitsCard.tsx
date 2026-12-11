import { alpha, Box, Button, Grow, Paper, Typography } from "@mui/material";
import { Help } from "@mui/icons-material";
import { useTranslation } from "react-i18next";
import GetNotifiedButton from "../../components/GetNotified";
import { EXTERNAL_URLS } from "../../constants";
import { track } from "../../analytics";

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
        <Typography variant="h5" fontWeight={700}>
          {t("noUnits.title")}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
          {t("noUnits.body")}
        </Typography>
        <Box sx={{ mt: 2.5, display: "flex", gap: 1.5, justifyContent: "center", flexWrap: "wrap" }}>
          <GetNotifiedButton source="no-units-card" variant="contained" sx={{ borderRadius: 999, px: 3 }} />
          {/* Side action: orange outline, pill shape, icon (same look as "Get notified" in the
              visit confirmation); the alert stays the main, filled action. */}
          <Button
            startIcon={<Help />}
            variant="outlined"
            color="primary"
            sx={{ borderRadius: 999, px: 3 }}
            href={EXTERNAL_URLS.EMAIL}
            onClick={() => track("Contact Us Clicked", { source: "listings page" })}
          >
            {t("noUnits.contactUs")}
          </Button>
        </Box>
      </Paper>
    </Grow>
  );
};

export default NoUnitsCard;
