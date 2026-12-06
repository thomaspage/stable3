import { ReactNode, useEffect, useState } from "react";
import {
  Box,
  Button,
  ButtonProps,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Snackbar,
  Tooltip,
  Typography,
} from "@mui/material";
import { Close, ContentCopy, Email, Facebook, IosShare, Share, Sms, WhatsApp, X as XIcon } from "@mui/icons-material";

type ShareButtonProps = Omit<ButtonProps, "onClick" | "href"> & {
  /** Link to share (the unit page). */
  url: string;
  /** Short title, e.g. the unit address. */
  title: string;
  /** Message sent with the link. */
  text?: string;
  label?: string;
  /** Round icon button instead of a labelled button. */
  iconOnly?: boolean;
  /** Open the share window right away (e.g. arriving from an email's "More ways to share"). */
  openOnLoad?: boolean;
};

type Target = { label: string; icon: ReactNode; color: string; href: string };

const isTouchDevice = () =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches;

/**
 * "Share" button for a unit.
 * - Phones/tablets: opens the device's own share sheet (Messenger, Instagram, WhatsApp, Texts, Mail…).
 * - Computers (or if the share sheet isn't available): a window with Facebook, WhatsApp,
 *   Text, Email, X and Copy link.
 */
const ShareButton = ({
  url,
  title,
  text,
  label = "Share",
  iconOnly,
  openOnLoad,
  ...buttonProps
}: ShareButtonProps) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const message = text || `Check out this unit for rent: ${title}`;
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    if (openOnLoad) setOpen(true);
  }, [openOnLoad]);

  /** Returns true when the share sheet handled it (shared or dismissed). */
  const nativeShare = async () => {
    try {
      await navigator.share({ title, text: message, url });
      return true;
    } catch (err: any) {
      return err?.name === "AbortError";
    }
  };

  const handleClick = async () => {
    if (canNativeShare && isTouchDevice() && (await nativeShare())) return;
    setOpen(true);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link:", url);
      return;
    }
    setCopied(true);
  };

  const enc = encodeURIComponent;
  const targets: Target[] = [
    { label: "Facebook", icon: <Facebook />, color: "#1877f2", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
    { label: "WhatsApp", icon: <WhatsApp />, color: "#25d366", href: `https://wa.me/?text=${enc(`${message} ${url}`)}` },
    { label: "Text", icon: <Sms />, color: "#5c6bc0", href: `sms:?&body=${enc(`${message} ${url}`)}` },
    { label: "Email", icon: <Email />, color: "#757575", href: `mailto:?subject=${enc(title)}&body=${enc(`${message}\n\n${url}`)}` },
    { label: "X", icon: <XIcon />, color: "#000000", href: `https://twitter.com/intent/tweet?text=${enc(message)}&url=${enc(url)}` },
  ];

  return (
    <>
      {iconOnly ? (
        <Tooltip title="Share this unit">
          <IconButton aria-label="Share this unit" onClick={handleClick} color="primary" {...(buttonProps as any)}>
            <Share />
          </IconButton>
        </Tooltip>
      ) : (
        <Button startIcon={<Share />} {...buttonProps} onClick={handleClick}>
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
        <DialogTitle sx={{ textAlign: "center", fontWeight: 700, pt: 3.5, pb: 0.5 }}>Share this unit</DialogTitle>
        <DialogContent sx={{ textAlign: "center", pb: 3 }}>
          <Typography color="text.secondary" sx={{ mb: 2.5 }}>
            Know someone looking for a place? Send them <strong>{title}</strong>.
          </Typography>

          <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 2, mb: 2.5 }}>
            {targets.map((t) => (
              <Box
                key={t.label}
                component="a"
                href={t.href}
                target={t.href.startsWith("http") ? "_blank" : undefined}
                rel="noopener noreferrer"
                sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0.5, width: 64, textDecoration: "none", color: "text.primary" }}
              >
                <Box
                  sx={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    bgcolor: t.color,
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    transition: "transform .15s",
                    "&:hover": { transform: "scale(1.08)" },
                  }}
                >
                  {t.icon}
                </Box>
                <Typography variant="body2" sx={{ fontWeight: 400 }}>{t.label}</Typography>
              </Box>
            ))}
          </Box>

          <Box sx={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "center" }}>
            <Button variant="outlined" startIcon={<ContentCopy />} onClick={copyLink} sx={{ borderRadius: 999, px: 3 }}>
              Copy link
            </Button>
            {canNativeShare && (
              <Button startIcon={<IosShare />} onClick={nativeShare} sx={{ borderRadius: 999 }}>
                More apps (Messenger, Instagram…)
              </Button>
            )}
          </Box>
        </DialogContent>
      </Dialog>

      <Snackbar
        open={copied}
        autoHideDuration={2500}
        onClose={() => setCopied(false)}
        message="Link copied"
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </>
  );
};

export default ShareButton;
