import { Box, Button, Dialog, DialogContent, Typography } from "@mui/material";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import { useTranslation } from "react-i18next";
import GetNotifiedButton from "../../components/GetNotified";
import SpamWarning from "../../components/SpamWarning";
import { POPUP_BUTTON_SX, POPUP_PAPER_SX, POPUP_TITLE_SX } from "../../components/popupStyles";

/**
 * "Thank you!" window shown after a visit request is sent (Book a Visit page). Also shown on
 * its own by the local /test page. The main action (Back to listing) right after the message;
 * below the line, the optional "other units" alert. Same spacing everywhere: 24 px between the
 * blocks (text, button, separator).
 */
const VisitSentDialog = ({
  open,
  onClose,
  onBack,
}: {
  open: boolean;
  onClose: () => void;
  /** "Back to listing" */
  onBack: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      aria-labelledby="visit-sent-title"
      PaperProps={{ sx: POPUP_PAPER_SX }}
    >
      <DialogContent sx={{ textAlign: "center", px: { xs: 3, sm: 4 }, pt: 4, pb: 4 }}>
        <CheckCircleOutline sx={{ fontSize: 56, color: "primary.main", display: "block", mx: "auto", mb: 1.5 }} />
        <Typography id="visit-sent-title" variant="h5" component="h2" sx={POPUP_TITLE_SX}>
          {t("visitSent.title")}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 1.5 }}>
          {t("visitSent.body")}
        </Typography>
        <SpamWarning>{t("spam.visit")}</SpamWarning>

        <Button
          variant="contained"
          size="large"
          disableElevation
          onClick={onBack}
          sx={{ ...POPUP_BUTTON_SX, mt: 3 }}
        >
          {t("visitSent.back")}
        </Button>

        <Box sx={{ mt: 3, pt: 3, borderTop: 1, borderColor: "divider" }}>
          <Typography variant="body2" color="text.secondary">
            {t("visitSent.otherUnits")}
          </Typography>
          <GetNotifiedButton
            source="booking-confirmation"
            variant="outlined"
            size="large"
            sx={{ ...POPUP_BUTTON_SX, mt: 1.5 }}
          />
        </Box>
      </DialogContent>
    </Dialog>
  );
};

export default VisitSentDialog;
