import { FormEvent, useEffect, useState } from "react";
import {
  Box,
  Button,
  ButtonProps,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Link,
  Snackbar,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { ArrowBack, CheckCircleOutline, Close, IosShare, Send, Share } from "@mui/icons-material";
import { EXTERNAL_URLS } from "../../constants";

/** What the share window starts on: from the email's links (?share=email, ?share=messenger…). */
export type ShareIntent = "open" | "copy" | "messenger" | "instagram" | "email";

type ShareButtonProps = Omit<ButtonProps, "onClick" | "href"> & {
  /** Link to share (the unit page). */
  url: string;
  /** Short title, e.g. the unit address. */
  title: string;
  /** Contentful ID of the unit (for "Share by email"). */
  listingId?: string;
  /** Message sent with the link. */
  text?: string;
  label?: string;
  /** Round icon button instead of a labelled button. */
  iconOnly?: boolean;
  /** Open the share window right away, on this option. */
  openOnLoad?: ShareIntent | null;
};

type TargetId = "copy" | "facebook" | "messenger" | "whatsapp" | "instagram" | "sms" | "email";

const isTouchDevice = () =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches;

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const NAME_KEY = "stabl3:shareName";

/**
 * "Share" button for a unit. Opens a window with, in order: Copy link, Facebook,
 * Messenger, WhatsApp, Instagram, SMS and Email (STABL3 emails the friend a nice
 * "<name> shared a unit with you" email). On phones, "More apps" opens the phone's own
 * share sheet (Snapchat, Telegram, Signal…). Icons are the same as in the emails.
 */
const ShareButton = ({
  url,
  title,
  listingId,
  text,
  label = "Share",
  iconOnly,
  openOnLoad,
  ...buttonProps
}: ShareButtonProps) => {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"targets" | "email" | "sent">("targets");
  const [highlight, setHighlight] = useState<TargetId | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Share-by-email form
  const [fromName, setFromName] = useState(() => localStorage.getItem(NAME_KEY) || "");
  const [toEmail, setToEmail] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const message = text || `Check out this unit for rent: ${title}`;
  const enc = encodeURIComponent;
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    if (!openOnLoad) return;
    setOpen(true);
    if (openOnLoad === "email") setView("email");
    else if (openOnLoad !== "open") setHighlight(openOnLoad);
  }, [openOnLoad]);

  const openWindow = () => {
    setView("targets");
    setHighlight(null);
    setSendError(null);
    setOpen(true);
  };

  const copyLink = async (toastText = "Link copied") => {
    try {
      await navigator.clipboard.writeText(url);
      setToast(toastText);
      return true;
    } catch {
      window.prompt("Copy this link:", url);
      return false;
    }
  };

  /** Returns true when the phone's share sheet handled it (shared or dismissed). */
  const nativeShare = async () => {
    try {
      await navigator.share({ title, text: message, url });
      return true;
    } catch (err: any) {
      return err?.name === "AbortError";
    }
  };

  const shareMessenger = async () => {
    if (isTouchDevice()) {
      window.location.href = `fb-messenger://share/?link=${enc(url)}`;
      // Messenger not installed: the page is still showing, so copy the link instead.
      window.setTimeout(() => {
        if (document.visibilityState === "visible") copyLink("Link copied, paste it in your Messenger chat");
      }, 1500);
      return;
    }
    await copyLink("Link copied, paste it in your Messenger chat");
    window.open("https://www.messenger.com/", "_blank", "noopener");
  };

  const shareInstagram = async () => {
    // Instagram has no share link: phones use the share sheet, computers paste the link.
    if (canNativeShare && isTouchDevice() && (await nativeShare())) return;
    await copyLink("Link copied, paste it in your Instagram message");
    window.open("https://www.instagram.com/direct/inbox/", "_blank", "noopener");
  };

  const targets: { id: TargetId; label: string; href?: string; onClick?: () => void }[] = [
    { id: "copy", label: "Copy link", onClick: () => copyLink() },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
    { id: "messenger", label: "Messenger", onClick: shareMessenger },
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${enc(`${message} ${url}`)}` },
    { id: "instagram", label: "Instagram", onClick: shareInstagram },
    { id: "sms", label: "SMS", href: `sms:?&body=${enc(`${message} ${url}`)}` },
    { id: "email", label: "Email", onClick: () => setView("email") },
  ];

  const mailtoHref = `mailto:${enc(toEmail.trim())}?subject=${enc(title)}&body=${enc(`${message}\n\n${url}`)}`;

  const sendEmail = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!fromName.trim() || !isValidEmail(toEmail) || sending) return;
    const api: string = EXTERNAL_URLS.NOTIFY_API;
    if (!api || !listingId) {
      window.location.href = mailtoHref;
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      localStorage.setItem(NAME_KEY, fromName.trim());
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // no CORS preflight (Apps Script)
        body: JSON.stringify({ action: "share", listingId, fromName: fromName.trim(), toEmail: toEmail.trim(), message: note, website }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setView("sent");
    } catch (err: any) {
      setSendError(
        err?.message === "rate_limited"
          ? "Lots of shares right now. Please try again later, or use your own email app."
          : err?.message === "not_available"
          ? "This unit is no longer available."
          : "Sorry, it didn't go through. Try again, or use your own email app."
      );
    } finally {
      setSending(false);
    }
  };

  const nameMissing = touched && !fromName.trim();
  const emailInvalid = touched && !isValidEmail(toEmail);

  return (
    <>
      {iconOnly ? (
        <Tooltip title="Share this unit">
          <IconButton aria-label="Share this unit" onClick={openWindow} color="primary" {...(buttonProps as any)}>
            <Share />
          </IconButton>
        </Tooltip>
      ) : (
        <Button startIcon={<Share />} {...buttonProps} onClick={openWindow}>
          {label}
        </Button>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, borderTop: "6px solid", borderColor: "primary.main" } }}
      >
        <IconButton aria-label="Close" onClick={() => setOpen(false)} sx={{ position: "absolute", top: 8, right: 8 }}>
          <Close />
        </IconButton>
        {view !== "targets" && (
          <IconButton aria-label="Back" onClick={() => setView("targets")} sx={{ position: "absolute", top: 8, left: 8 }}>
            <ArrowBack />
          </IconButton>
        )}

        {view === "targets" && (
          <>
            <DialogTitle sx={{ textAlign: "center", fontWeight: 700, pt: 3.5, pb: 0.5 }}>Share this unit</DialogTitle>
            <DialogContent sx={{ textAlign: "center", pb: 3 }}>
              <Typography color="text.secondary" sx={{ mb: 2.5 }}>
                Know someone looking for a place? Send them <strong>{title}</strong>.
              </Typography>

              <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 1.5, mb: 2 }}>
                {targets.map((t) => (
                  <Box
                    key={t.id}
                    component={t.href ? "a" : "button"}
                    href={t.href}
                    target={t.href?.startsWith("http") ? "_blank" : undefined}
                    rel={t.href ? "noopener noreferrer" : undefined}
                    type={t.href ? undefined : "button"}
                    onClick={t.onClick}
                    sx={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 0.5,
                      width: 70,
                      p: 0.5,
                      border: 0,
                      borderRadius: 2,
                      background: "none",
                      cursor: "pointer",
                      font: "inherit",
                      textDecoration: "none",
                      color: "text.primary",
                      outline: highlight === t.id ? "2px solid" : "none",
                      outlineColor: "primary.main",
                      "& img": { transition: "transform .15s" },
                      "&:hover img": { transform: "scale(1.08)" },
                    }}
                  >
                    <img src={`/email/share-${t.id === "copy" ? "link" : t.id}.png`} alt="" width={48} height={48} />
                    <Typography variant="body2" sx={{ fontWeight: 400 }}>{t.label}</Typography>
                  </Box>
                ))}
              </Box>

              {highlight && highlight !== "copy" && (
                <Typography variant="body2" color="primary" sx={{ mb: 1.5, fontWeight: 700 }}>
                  Tap {targets.find((t) => t.id === highlight)?.label} to send it.
                </Typography>
              )}

              <Box
                onClick={() => copyLink()}
                sx={{
                  mx: "auto",
                  maxWidth: 320,
                  px: 1.5,
                  py: 1,
                  borderRadius: 2,
                  bgcolor: "action.hover",
                  fontSize: "0.85rem",
                  wordBreak: "break-all",
                  cursor: "pointer",
                }}
              >
                {url.replace(/^https?:\/\//, "")}
              </Box>

              {canNativeShare && (
                <Button startIcon={<IosShare />} onClick={nativeShare} sx={{ mt: 1.5, borderRadius: 999 }}>
                  More apps
                </Button>
              )}
            </DialogContent>
          </>
        )}

        {view === "email" && (
          <>
            <DialogTitle sx={{ textAlign: "center", fontWeight: 700, pt: 3.5, pb: 0.5 }}>Email this unit to a friend</DialogTitle>
            <DialogContent sx={{ pb: 3 }}>
              <Typography color="text.secondary" sx={{ textAlign: "center", mb: 2 }}>
                We'll send them a nice email with the photos, price and your note, saying it's from you.
              </Typography>
              <Box component="form" noValidate onSubmit={sendEmail} sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                <TextField
                  label="Your name"
                  autoComplete="name"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  inputProps={{ maxLength: 60 }}
                  error={nameMissing}
                  helperText={nameMissing ? "So your friend knows who it's from." : undefined}
                  fullWidth
                />
                <TextField
                  label="Friend's email"
                  type="email"
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  error={emailInvalid}
                  helperText={emailInvalid ? "Please enter a valid e-mail address." : undefined}
                  fullWidth
                />
                <TextField
                  label="Message (optional)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  inputProps={{ maxLength: 500 }}
                  multiline
                  minRows={2}
                  fullWidth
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
                {sendError && (
                  <Typography variant="body2" color="error" sx={{ textAlign: "center" }}>
                    {sendError}
                  </Typography>
                )}
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={sending}
                  startIcon={sending ? <CircularProgress size={18} color="inherit" /> : <Send />}
                  sx={{ borderRadius: 999, alignSelf: "center", px: 4 }}
                >
                  Send
                </Button>
                <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
                  Prefer your own email app? <Link href={mailtoHref}>Open it</Link>
                </Typography>
              </Box>
            </DialogContent>
          </>
        )}

        {view === "sent" && (
          <DialogContent sx={{ textAlign: "center", pt: 5, pb: 4 }}>
            <CheckCircleOutline color="primary" sx={{ fontSize: 56 }} />
            <Typography variant="h5" fontWeight={700} sx={{ mt: 1 }}>
              Sent!
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              We emailed <strong>{toEmail.trim()}</strong> this unit, from you.
            </Typography>
            <Box sx={{ display: "flex", gap: 1, justifyContent: "center", mt: 3, flexWrap: "wrap" }}>
              <Button
                variant="outlined"
                sx={{ borderRadius: 999 }}
                onClick={() => {
                  setToEmail("");
                  setNote("");
                  setTouched(false);
                  setView("email");
                }}
              >
                Send to someone else
              </Button>
              <Button variant="contained" sx={{ borderRadius: 999, px: 4 }} onClick={() => setOpen(false)}>
                Done
              </Button>
            </Box>
          </DialogContent>
        )}
      </Dialog>

      <Snackbar
        open={!!toast}
        autoHideDuration={3000}
        onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </>
  );
};

export default ShareButton;
