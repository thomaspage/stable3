import { FormEvent, ReactNode, useState } from "react";
import {
  Box,
  Button,
  ButtonProps,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Link,
  TextField,
  Typography,
} from "@mui/material";
import { CheckCircleOutline, Close, NotificationsActive } from "@mui/icons-material";
import { useTranslation } from "react-i18next";
import { EXTERNAL_URLS } from "../../constants";
import { track } from "../../analytics";
import SpamWarning from "../SpamWarning";

// Keep in sync with CONSENT_TEXT in backend/get-notified/Code.gs (CASL consent record).
const CONSENT_TEXT =
  "I agree to receive emails from STABL3 when a unit becomes available. I can unsubscribe at any time.";

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

type Status = "idle" | "submitting" | "success" | "error";

type GetNotifiedButtonProps = Omit<ButtonProps, "onClick" | "href"> & {
  /** Where the sign-up came from (stored with the subscriber), e.g. "no-units-card". */
  source: string;
  label?: string;
  /** Open the sign-up window right away (used by GetNotifiedFromLink for "?notify=1" links). */
  openOnLoad?: boolean;
  /** Render only the window, without the button. */
  hideButton?: boolean;
  /** Custom trigger in place of the default button (e.g. the header's bell icon). */
  renderButton?: (open: () => void) => ReactNode;
  /** Test page only: open already showing a state (e.g. success) without signing anyone up. */
  preview?: { status: "idle" | "success" | "error"; email?: string };
};

/**
 * "Get Notified" button + sign-up dialog. Visitors leave their email to be
 * told when a unit becomes available. Submissions go to the Google Apps
 * Script backend (EXTERNAL_URLS.NOTIFY_API).
 */
const GetNotifiedButton = ({
  source,
  label = "Get Notified",
  openOnLoad = false,
  hideButton = false,
  renderButton,
  preview,
  ...buttonProps
}: GetNotifiedButtonProps) => {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(openOnLoad || !!preview);
  const [email, setEmail] = useState(preview?.email ?? "");
  const [emailTouched, setEmailTouched] = useState(false);
  const [consent, setConsent] = useState(!!preview && preview.status !== "idle");
  const [consentTouched, setConsentTouched] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot: real visitors never fill this
  const [status, setStatus] = useState<Status>(preview?.status ?? "idle");

  const emailInvalid = emailTouched && !isValidEmail(email);
  const consentMissing = consentTouched && !consent;

  const handleOpen = () => {
    // Start fresh each time unless a previous attempt failed (keep their input).
    if (status === "success") {
      setEmail("");
      setEmailTouched(false);
      setConsent(false);
      setConsentTouched(false);
    }
    setStatus("idle");
    setOpen(true);
    track("Get Notified Opened", { source });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setEmailTouched(true);
    setConsentTouched(true);
    if (!isValidEmail(email) || !consent || status === "submitting") return;

    const notifyApi: string = EXTERNAL_URLS.NOTIFY_API;
    const trimmedEmail = email.trim();

    // Backend not configured yet: fall back to a pre-filled email to STABL3.
    if (!notifyApi) {
      const subject = "Notify me when a unit becomes available";
      const body = `Hi STABL3,\n\nPlease email me at ${trimmedEmail} when a unit becomes available.\n\n${CONSENT_TEXT}`;
      // Not "subscribed" yet: they still have to send the email, so just close.
      window.location.href = `${EXTERNAL_URLS.EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setOpen(false);
      return;
    }

    setStatus("submitting");
    try {
      // text/plain keeps this a "simple" request (no CORS preflight), which is
      // what Google Apps Script web apps accept.
      const res = await fetch(notifyApi, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "subscribe",
          email: trimmedEmail,
          consent: true,
          source,
          language: i18n.language,
          website,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setStatus("success");
      // Only where it came from (never the email address).
      track("Get Notified Signed Up", { source });
    } catch (err) {
      console.error("Get Notified sign-up failed:", err);
      track("Get Notified Failed", { source, error: String((err as any)?.message || err).slice(0, 120) });
      setStatus("error");
    }
  };

  return (
    <>
      {!hideButton &&
        (renderButton ? (
          renderButton(handleOpen)
        ) : (
          <Button startIcon={<NotificationsActive />} {...buttonProps} onClick={handleOpen}>
            {label}
          </Button>
        ))}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, borderTop: "6px solid", borderColor: "primary.main" } }}
        slotProps={{ backdrop: { sx: { backgroundColor: "rgba(0, 0, 0, 0.75)" } } }}
      >
        <IconButton
          aria-label="Close"
          onClick={() => setOpen(false)}
          sx={{ position: "absolute", top: 8, right: 8 }}
        >
          <Close />
        </IconButton>

        {status === "success" ? (
          <DialogContent sx={{ textAlign: "center", pt: 5, pb: 4 }}>
            <CheckCircleOutline color="primary" sx={{ fontSize: 56 }} />
            <Typography variant="h5" fontWeight={700} sx={{ mt: 1 }}>
              You're on the list!
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              We'll email <strong>{email.trim()}</strong> as soon as a unit becomes available.
              You can unsubscribe at any time from any of our emails.
            </Typography>
            <SpamWarning>Check there for our welcome email and mark it as “Safe”.</SpamWarning>
            <Button
              variant="contained"
              sx={{ mt: 3, borderRadius: 999, px: 4 }}
              onClick={() => setOpen(false)}
            >
              Done
            </Button>
          </DialogContent>
        ) : (
          <>
            <DialogTitle sx={{ textAlign: "center", fontSize: "1.5rem", fontWeight: 700, pt: 4, pb: 0.5 }}>
              Get notified of new units
            </DialogTitle>
            <DialogContent>
              <Typography color="text.secondary" sx={{ textAlign: "center", mb: 2 }}>
                Leave your email and we'll let you know as soon as a unit becomes available.
              </Typography>

              <Box component="form" noValidate onSubmit={handleSubmit}>
                <TextField
                  type="email"
                  label="Email"
                  autoComplete="email"
                  fullWidth
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => setEmailTouched(true)}
                  error={emailInvalid}
                  helperText={emailInvalid ? "Please enter a valid e-mail address." : undefined}
                  sx={{ mt: 1 }}
                />

                {/* Honeypot: hidden from people, bots tend to fill it in. */}
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 }}
                />

                <FormControlLabel
                  sx={{ mt: 1.5, alignItems: "flex-start" }}
                  control={
                    <Checkbox
                      checked={consent}
                      onChange={(e) => {
                        setConsent(e.target.checked);
                        setConsentTouched(true);
                      }}
                      sx={{ pt: 0.25 }}
                    />
                  }
                  label={
                    <Typography variant="body2" color={consentMissing ? "error" : "text.secondary"}>
                      {CONSENT_TEXT}
                    </Typography>
                  }
                />

                {status === "error" && (
                  <Typography variant="body2" color="error" sx={{ mt: 1.5, textAlign: "center" }}>
                    Sorry, something went wrong. Please try again, or{" "}
                    <Link href={EXTERNAL_URLS.EMAIL}>contact us</Link>.
                  </Typography>
                )}

                <Box sx={{ display: "flex", justifyContent: "center", mt: 2.5, mb: 1 }}>
                  <Button
                    type="submit"
                    variant="contained"
                    size="large"
                    disabled={status === "submitting"}
                    startIcon={status === "submitting" ? <CircularProgress size={18} color="inherit" /> : <NotificationsActive />}
                    sx={{ borderRadius: 999, px: 4 }}
                  >
                    Notify Me
                  </Button>
                </Box>
              </Box>
            </DialogContent>
          </>
        )}
      </Dialog>
    </>
  );
};

export default GetNotifiedButton;
