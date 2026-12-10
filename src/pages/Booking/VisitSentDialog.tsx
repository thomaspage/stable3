import { Box, Button, Dialog, DialogContent, Typography } from "@mui/material";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import GetNotifiedButton from "../../components/GetNotified";

/**
 * "Thank you!" window shown after a visit request is sent (Book a Visit page). Also shown on
 * its own by the local /test page. Same spacing everywhere: 24 px between the blocks (text,
 * separator, each button).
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
}) => (
  <Dialog
    open={open}
    onClose={onClose}
    maxWidth="xs"
    fullWidth
    aria-labelledby="visit-sent-title"
    PaperProps={{ sx: { borderRadius: 3, borderTop: "6px solid", borderColor: "primary.main" } }}
  >
    <DialogContent sx={{ textAlign: "center", px: { xs: 3, sm: 4 }, pt: 4, pb: 4 }}>
      <CheckCircleOutline sx={{ fontSize: 56, color: "primary.main", display: "block", mx: "auto", mb: 1.5 }} />
      <Typography id="visit-sent-title" variant="h5" component="h2" fontWeight={700}>
        Thank you!
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mt: 1.5 }}>
        Your visit request was sent. We'll reply to your email as soon as possible to schedule your visit.
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
        Please keep an eye on your inbox, and your{" "}
        <Box component="strong" sx={{ color: "text.primary" }}>spam</Box> folder just in case.
      </Typography>

      <Box sx={{ mt: 3, pt: 3, borderTop: 1, borderColor: "divider" }}>
        <Typography variant="body2" color="text.secondary">
          Want to hear about other units as they become available?
        </Typography>
        <GetNotifiedButton
          source="booking-confirmation"
          variant="outlined"
          sx={{ mt: 1.5, borderRadius: 999, px: 2.5 }}
        />
      </Box>

      <Button
        variant="contained"
        size="large"
        disableElevation
        onClick={onBack}
        sx={{ mt: 3, textTransform: "uppercase", minWidth: 180 }}
      >
        Back to listing
      </Button>
    </DialogContent>
  </Dialog>
);

export default VisitSentDialog;
