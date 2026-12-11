import { FormEvent, useEffect, useRef, useState } from "react";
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
import { ArrowBack, CheckCircleOutline, Close, MoreHoriz, QrCode2, Send, Share } from "@mui/icons-material";
import { QRCodeSVG } from "qrcode.react";
import { EXTERNAL_URLS } from "../../constants";
import { track } from "../../analytics";
import { unitTitle } from "../../utils";
import SpamWarning from "../SpamWarning";
import { useTranslation } from "react-i18next";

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
  /** Test page only: open already showing a screen (e.g. "Sent!") without sending anything. */
  preview?: { view: "targets" | "email" | "sent" | "qr"; toEmail?: string; error?: string };
  /** Test page only: hide the button (the window is shown on its own). */
  hideButton?: boolean;
};

type TargetId = "copy" | "facebook" | "messenger" | "sms" | "email" | "others" | "whatsapp" | "x" | "qr";

/** Options drawn with an icon instead of an image from /email/. */
const ICON_TARGETS: Partial<Record<TargetId, { bg: string; icon: JSX.Element }>> = {
  others: { bg: "#8e8e93", icon: <MoreHoriz sx={{ fontSize: 30 }} /> },
  qr: { bg: "#3a3a3c", icon: <QrCode2 sx={{ fontSize: 28 }} /> },
};

const isTouchDevice = () =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches;

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const NAME_KEY = "stabl3:shareName";

const QR_GREY = "#4f4f4f"; // the logo's grey
const QR_ORANGE = "#d4842f";
// Corner rounding of the orange markers, in QR squares (0 = square). Rounded scans fine with
// phone cameras (tested), though some strict desktop QR readers (OpenCV) reject it.
const QR_ROUND = 1.8;

/**
 * QR code in STABL3 colours: grey squares like the logo, the three corner markers redrawn as
 * rounded orange boxes, and the STABL3 house mark in the middle. Still scans normally (high error
 * correction; the corner markers keep their shape).
 */
const BrandedQr = ({ value, size = 220 }: { value: string; size?: number }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [modules, setModules] = useState(0);
  useEffect(() => {
    // The QR's grid size (e.g. 41×41) depends on the link's length; read it from the drawing.
    const vb = ref.current?.querySelector("svg")?.getAttribute("viewBox");
    setModules(vb ? Number(vb.split(" ")[2]) : 0);
  }, [value]);
  const corners = modules ? [[0, 0], [modules - 7, 0], [0, modules - 7]] : [];
  return (
    <Box ref={ref} sx={{ position: "relative", width: size, height: size }}>
      <QRCodeSVG
        value={value}
        size={size}
        level="H"
        marginSize={0}
        fgColor={QR_GREY}
        imageSettings={{ src: "/email/stabl3-mark.png", width: size * 0.19, height: size * 0.24, excavate: true }}
      />
      {modules > 0 && (
        <svg
          viewBox={`0 0 ${modules} ${modules}`}
          width={size}
          height={size}
          style={{ position: "absolute", inset: 0, overflow: "visible" }}
          aria-hidden="true"
        >
          {corners.map(([x, y]) => (
            <g key={`${x}-${y}`}>
              {/* White cover one module wider than the marker, so no grey edge shows around it. */}
              <rect x={x - 1} y={y - 1} width={9} height={9} fill="#fff" />
              <rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={QR_ROUND} fill="none" stroke={QR_ORANGE} strokeWidth={1} />
              <rect x={x + 2} y={y + 2} width={3} height={3} rx={QR_ROUND / 2} fill={QR_ORANGE} />
            </g>
          ))}
        </svg>
      )}
    </Box>
  );
};

/**
 * "Share" button for a unit. Opens a window with Email (STABL3 emails the friend a nice
 * "<name> shared a unit with you" email), Copy link, then on phones/tablets Messenger, SMS
 * and Others (the phone's share sheet), or on computers Facebook, WhatsApp and X.
 */
const ShareButton = ({
  url,
  title,
  listingId,
  text,
  label,
  iconOnly,
  openOnLoad,
  preview,
  hideButton,
  ...buttonProps
}: ShareButtonProps) => {
  const { t: tr, i18n } = useTranslation(); // "t" is used below for each share option
  const [open, setOpen] = useState(!!preview);
  const [view, setView] = useState<"targets" | "email" | "sent" | "qr">(preview?.view ?? "targets");
  const [highlight, setHighlight] = useState<TargetId | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Share-by-email form
  const [fromName, setFromName] = useState(() => (preview ? "Marie Tremblay" : localStorage.getItem(NAME_KEY) || ""));
  const [toEmail, setToEmail] = useState(preview?.toEmail ?? "");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(preview?.error ?? null);

  // Shown in the visitor's language ("Unité" in French); statistics keep the English title.
  const shownTitle = unitTitle(title, i18n.language);
  const message = text || tr("listing.shareText", { title: shownTitle });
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
    track("Share Opened", { listing_id: listingId, title });
  };

  /** Which way the visitor chose to share (Copy link, WhatsApp, SMS…). */
  const trackShare = (method: string) => track("Share Sent", { method, listing_id: listingId, title });

  const copyLink = async (toastText = tr("share.copied")) => {
    try {
      await navigator.clipboard.writeText(url);
      setToast(toastText);
      return true;
    } catch {
      window.prompt(tr("share.copyPrompt"), url);
      return false;
    }
  };

  /** Returns true when the phone's share sheet handled it (shared or dismissed). */
  const nativeShare = async () => {
    try {
      await navigator.share({ title: shownTitle, text: message, url });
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
        if (document.visibilityState === "visible") copyLink(tr("share.copiedMessenger"));
      }, 1500);
      return;
    }
    await copyLink(tr("share.copiedMessenger"));
    window.open("https://www.messenger.com/", "_blank", "noopener");
  };

  // "Others": the phone's own share sheet (Instagram, WhatsApp, Facebook, any app).
  const shareOthers = async () => {
    if (canNativeShare && (await nativeShare())) return;
    await copyLink();
  };

  const emailTarget = { id: "email" as TargetId, label: tr("share.email"), onClick: () => setView("email") };
  const copyTarget = { id: "copy" as TargetId, label: tr("share.copyLink"), onClick: () => copyLink() };
  // Phones and tablets: their share sheet covers every other app. Computers have no useful
  // share sheet, so they get Facebook, WhatsApp and X instead.
  const targets: { id: TargetId; label: string; href?: string; onClick?: () => void }[] = isTouchDevice()
    ? [
        emailTarget,
        copyTarget,
        { id: "messenger", label: "Messenger", onClick: shareMessenger },
        { id: "sms", label: "SMS", href: `sms:?&body=${enc(`${message} ${url}`)}` },
        ...(canNativeShare ? [{ id: "others" as TargetId, label: tr("share.others"), onClick: shareOthers }] : []),
      ]
    : [
        emailTarget,
        copyTarget,
        { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
        // Opens the WhatsApp desktop app or WhatsApp Web with the message ready.
        { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${enc(`${message} ${url}`)}` },
        { id: "x", label: "X", href: `https://x.com/intent/post?text=${enc(message)}&url=${enc(url)}` },
        // Scan with a phone to open the listing there (and share from the phone).
        { id: "qr", label: tr("share.qr"), onClick: () => setView("qr") },
      ];

  const mailtoHref = `mailto:${enc(toEmail.trim())}?subject=${enc(shownTitle)}&body=${enc(`${message}\n\n${url}`)}`;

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
        body: JSON.stringify({
          action: "share",
          listingId,
          fromName: fromName.trim(),
          toEmail: toEmail.trim(),
          message: note,
          // The friend's email comes in the language the sender is using
          language: i18n.resolvedLanguage === "fr" ? "fr" : "en",
          website,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setView("sent");
      trackShare("email");
    } catch (err: any) {
      // Counted too, with the reason (e.g. rate_limited = the day's email allowance is used up).
      track("Share Failed", {
        method: "email",
        listing_id: listingId,
        title,
        error: String(err?.message || err).slice(0, 120),
      });
      setSendError(
        err?.message === "rate_limited"
          ? tr("share.errBusy")
          : err?.message === "not_available"
          ? tr("share.errGone")
          : tr("share.errFailed")
      );
    } finally {
      setSending(false);
    }
  };

  const nameMissing = touched && !fromName.trim();
  const emailInvalid = touched && !isValidEmail(toEmail);

  return (
    <>
      {hideButton ? null : iconOnly ? (
        <Tooltip title={tr("share.title")}>
          <IconButton aria-label={tr("share.title")} onClick={openWindow} color="primary" {...(buttonProps as any)}>
            <Share />
          </IconButton>
        </Tooltip>
      ) : (
        <Button startIcon={<Share />} {...buttonProps} onClick={openWindow}>
          {label ?? tr("share.button")}
        </Button>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        // Wider for the computer list (6 options) so they fit on one row.
        maxWidth={view === "targets" && targets.length > 5 ? "sm" : "xs"}
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, borderTop: "6px solid", borderColor: "primary.main" } }}
      >
        <IconButton aria-label={tr("common.close")} onClick={() => setOpen(false)} sx={{ position: "absolute", top: 8, right: 8 }}>
          <Close />
        </IconButton>
        {view !== "targets" && (
          <IconButton aria-label={tr("common.back")} onClick={() => setView("targets")} sx={{ position: "absolute", top: 8, left: 8 }}>
            <ArrowBack />
          </IconButton>
        )}

        {view === "targets" && (
          <>
            <DialogTitle sx={{ textAlign: "center", fontSize: "1.75rem", fontWeight: 700, pt: 3.5, pb: 0.5 }}>
              {tr("share.title")}
            </DialogTitle>
            <DialogContent sx={{ textAlign: "center", pb: 3 }}>
              <Typography color="text.secondary">{tr("share.knowSomeone")}</Typography>
              <Typography color="text.secondary" sx={{ mb: 2.5 }}>
                {tr("share.sendThemBefore")}<strong>{shownTitle}</strong>{tr("share.sendThemAfter")}
              </Typography>

              <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 1, mb: 2 }}>
                {targets.map((t) => (
                  <Box
                    key={t.id}
                    component={t.href ? "a" : "button"}
                    href={t.href}
                    target={t.href?.startsWith("http") ? "_blank" : undefined}
                    rel={t.href ? "noopener noreferrer" : undefined}
                    type={t.href ? undefined : "button"}
                    onClick={() => {
                      // Email counts once actually sent (see sendEmail).
                      if (t.id !== "email") trackShare(t.id);
                      t.onClick?.();
                    }}
                    sx={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 0.5,
                      // At least 70 px, wider when the label needs it (« Copier le lien »), so
                      // labels stay on one line in every language.
                      minWidth: 70,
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
                    {ICON_TARGETS[t.id] ? (
                      <Box
                        sx={{
                          width: 48,
                          height: 48,
                          borderRadius: "50%",
                          bgcolor: ICON_TARGETS[t.id]!.bg,
                          color: "#fff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {ICON_TARGETS[t.id]!.icon}
                      </Box>
                    ) : (
                      <img src={`/email/share-${t.id === "copy" ? "link" : t.id}.png`} alt="" width={48} height={48} />
                    )}
                    <Typography variant="body2" sx={{ fontWeight: 400, whiteSpace: "nowrap" }}>{t.label}</Typography>
                  </Box>
                ))}
              </Box>

              {highlight && (
                <Typography variant="body2" color="primary" sx={{ fontWeight: 700 }}>
                  {highlight === "copy"
                    ? tr("share.tapCopy")
                    : tr("share.tapTo", { label: targets.find((t) => t.id === highlight)?.label })}
                </Typography>
              )}
            </DialogContent>
          </>
        )}

        {view === "email" && (
          <>
            <DialogTitle sx={{ textAlign: "center", fontSize: "1.5rem", fontWeight: 700, pt: 3.5, pb: 0.5 }}>
              {tr("share.emailTitle")}
            </DialogTitle>
            <DialogContent sx={{ pb: 3 }}>
              <Typography color="text.secondary" sx={{ textAlign: "center", mb: 2 }}>
                {tr("share.emailIntro")}
              </Typography>
              <Box component="form" noValidate onSubmit={sendEmail} sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                <TextField
                  label={tr("share.yourName")}
                  autoComplete="name"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  inputProps={{ maxLength: 60 }}
                  error={nameMissing}
                  helperText={nameMissing ? tr("share.nameHelp") : undefined}
                  fullWidth
                />
                <TextField
                  label={tr("share.friendEmail")}
                  type="email"
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  error={emailInvalid}
                  helperText={emailInvalid ? tr("common.invalidEmail") : undefined}
                  fullWidth
                />
                <TextField
                  label={tr("share.message")}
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
                  {tr("share.send")}
                </Button>
                <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
                  {tr("share.ownApp")} <Link href={mailtoHref}>{tr("share.openIt")}</Link>
                </Typography>
              </Box>
            </DialogContent>
          </>
        )}

        {view === "qr" && (
          <>
            <DialogTitle sx={{ textAlign: "center", fontSize: "1.5rem", fontWeight: 700, pt: 3.5, pb: 0.5 }}>
              {tr("share.qrTitle")}
            </DialogTitle>
            <DialogContent sx={{ textAlign: "center", pb: 3 }}>
              <Typography color="text.secondary" sx={{ mb: 2.5 }}>
                {tr("share.qrBefore")}<strong>{shownTitle}</strong>{tr("share.qrAfter")}
              </Typography>
              <Box sx={{ display: "inline-block", p: 1.5, bgcolor: "#fff", borderRadius: 2, lineHeight: 0 }}>
                <BrandedQr value={url} />
              </Box>
            </DialogContent>
          </>
        )}

        {view === "sent" && (
          <DialogContent sx={{ textAlign: "center", pt: 5, pb: 4 }}>
            <CheckCircleOutline color="primary" sx={{ fontSize: 56 }} />
            <Typography variant="h5" fontWeight={700} sx={{ mt: 1 }}>
              {tr("share.sentTitle")}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              {tr("share.sentBefore")}<strong>{toEmail.trim()}</strong>{tr("share.sentAfter")}
            </Typography>
            <SpamWarning>{tr("spam.share")}</SpamWarning>
            <Box sx={{ display: "flex", gap: 1, justifyContent: "center", mt: 3, flexWrap: "wrap" }}>
              <Button
                variant="outlined"
                // Slightly narrower sides: « Envoyer à quelqu'un d'autre » fits small phones (320 px).
                sx={{ borderRadius: 999, px: 1.5 }}
                onClick={() => {
                  setToEmail("");
                  setNote("");
                  setTouched(false);
                  setView("email");
                }}
              >
                {tr("share.sendAnother")}
              </Button>
              <Button variant="contained" sx={{ borderRadius: 999, px: 4 }} onClick={() => setOpen(false)}>
                {tr("common.done")}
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
