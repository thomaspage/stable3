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
import { ArrowBack, CheckCircleOutline, Close, MoreHoriz, Send, Share } from "@mui/icons-material";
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

type TargetId = "copy" | "facebook" | "messenger" | "sms" | "email" | "others";

const isTouchDevice = () =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches;

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const NAME_KEY = "stabl3:shareName";

/**
 * "Share" button for a unit. Opens a window with Email (STABL3 emails the friend a nice
 * "<name> shared a unit with you" email), Copy link, then on phones/tablets Messenger, SMS
 * and Others (the phone's share sheet), or on computers Facebook.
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
    // From the email's "Copy" button the window opens on "Copy link": copying on page load
    // makes browsers ask for clipboard permission, a tap on Copy link doesn't.
    setOpen(true);
    if (openOnLoad === "email") setView("email");
    else if (openOnLoad === "copy" || openOnLoad === "messenger") setHighlight(openOnLoad);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // "Others": the phone's own share sheet (Instagram, WhatsApp, Facebook, any app).
  const shareOthers = async () => {
    if (canNativeShare && (await nativeShare())) return;
    await copyLink();
  };

  const emailTarget = { id: "email" as TargetId, label: "Email", onClick: () => setView("email") };
  const copyTarget = { id: "copy" as TargetId, label: "Copy link", onClick: () => copyLink() };
  // Phones and tablets: their share sheet covers every other app. Computers have no useful
  // share sheet, so they get Facebook instead.
  const targets: { id: TargetId; label: string; href?: string; onClick?: () => void }[] = isTouchDevice()
    ? [
        emailTarget,
        copyTarget,
        { id: "messenger", label: "Messenger", onClick: shareMessenger },
        { id: "sms", label: "SMS", href: `sms:?&body=${enc(`${message} ${url}`)}` },
        ...(canNativeShare ? [{ id: "others" as TargetId, label: "Others", onClick: shareOthers }] : []),
      ]
    : [
        emailTarget,
        copyTarget,
        { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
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
        <Tooltip title="Share this listing">
          <IconButton aria-label="Share this listing" onClick={openWindow} color="primary" {...(buttonProps as any)}>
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
            <DialogTitle sx={{ textAlign: "center", fontSize: "1.75rem", fontWeight: 700, pt: 3.5, pb: 0.5 }}>
              Share this listing
            </DialogTitle>
            <DialogContent sx={{ textAlign: "center", pb: 3 }}>
              <Typography color="text.secondary">Know someone looking for a place?</Typography>
              <Typography color="text.secondary" sx={{ mb: 2.5 }}>
                Send them <strong>{title}</strong>.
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
                    {t.id === "others" ? (
                      <Box
                        sx={{
                          width: 48,
                          height: 48,
                          borderRadius: "50%",
                          bgcolor: "#8e8e93",
                          color: "#fff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <MoreHoriz sx={{ fontSize: 30 }} />
                      </Box>
                    ) : (
                      <img src={`/email/share-${t.id === "copy" ? "link" : t.id}.png`} alt="" width={48} height={48} />
                    )}
                    <Typography variant="body2" sx={{ fontWeight: 400 }}>{t.label}</Typography>
                  </Box>
                ))}
              </Box>

              {highlight && (
                <Typography variant="body2" color="primary" sx={{ fontWeight: 700 }}>
                  {highlight === "copy"
                    ? "Tap Copy link to copy it."
                    : `Tap ${targets.find((t) => t.id === highlight)?.label} to send it.`}
                </Typography>
              )}
            </DialogContent>
          </>
        )}

        {view === "email" && (
          <>
            <DialogTitle sx={{ textAlign: "center", fontSize: "1.5rem", fontWeight: 700, pt: 3.5, pb: 0.5 }}>
              Email this unit to a friend
            </DialogTitle>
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
