import { Box, Button, Dialog, DialogContent, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import GetNotifiedButton from "../../components/GetNotified";
import { POPUP_BUTTON_SX, POPUP_PAPER_SX, POPUP_TITLE_SX } from "../../components/popupStyles";

/** Why the unit's page sent the visitor here: rented, or no longer on the site at all. */
export type UnitGoneReason = "rented" | "missing";

/**
 * "Sorry, this unit is no longer available 😢": shown on the listings page when someone opens
 * a unit that is gone (an old email, a shared link, a bookmark). The unit page and its Book a
 * Visit page send them here. Same layout as the visit "Thank you!" window: the main action,
 * then below the line the optional alert.
 */
const UnitGoneDialog = ({
  open,
  reason,
  availableCount,
  onClose,
}: {
  open: boolean;
  reason: UnitGoneReason;
  /** Units available right now (null while the list loads). */
  availableCount: number | null;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      aria-labelledby="unit-gone-title"
      PaperProps={{ sx: POPUP_PAPER_SX }}
    >
      <DialogContent sx={{ textAlign: "center", px: { xs: 3, sm: 4 }, pt: 4, pb: 4 }}>
        <Box component="span" aria-hidden sx={{ display: "block", fontSize: 56, lineHeight: 1, mb: 1.5 }}>
          😢
        </Box>
        <Typography id="unit-gone-title" variant="h5" component="h2" sx={POPUP_TITLE_SX}>
          {t("unitGone.title")}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 1.5 }}>
          {t(reason === "rented" ? "unitGone.rented" : "unitGone.missing")}{" "}
          {availableCount === 0 ? t("unitGone.noneNow") : t("unitGone.seeOthers")}
        </Typography>

        <Button
          variant="contained"
          size="large"
          disableElevation
          onClick={onClose}
          sx={{ ...POPUP_BUTTON_SX, mt: 3 }}
        >
          {t("unitGone.view")}
        </Button>

        <Box sx={{ mt: 3, pt: 3, borderTop: 1, borderColor: "divider" }}>
          <Typography variant="body2" color="text.secondary">
            {t("unitGone.alert")}
          </Typography>
          <GetNotifiedButton source="unit-gone" variant="outlined" size="large" sx={{ ...POPUP_BUTTON_SX, mt: 1.5 }} />
        </Box>
      </DialogContent>
    </Dialog>
  );
};

export default UnitGoneDialog;
