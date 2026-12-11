import { ReactNode } from "react";
import { Box, SxProps, Theme, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

/**
 * "⚠️ Unfortunately, our emails are likely to land in junk or spam. …" — the same warning in
 * every window that promises an email (Share "Sent!", Get Notified "You're on the list!",
 * Book a Visit "Thank you!"). `children` is what to do about it, e.g. "Let your friend know
 * to check there and mark it as "Safe"." Marking it safe teaches the mail app to trust us.
 */
// Same text as the window's other lines (grey, regular weight, same size and spacing): only the
// ⚠️ and the bold "junk or spam" stand out.
const SpamWarning = ({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) => {
  const { t } = useTranslation();
  return (
  <Typography color="text.secondary" sx={{ mt: 1, ...(sx as object) }}>
    <Box
      component="span"
      role="img"
      aria-label={t("spam.warning")}
      sx={{ fontSize: "1.3em", lineHeight: 1, verticalAlign: "-0.1em", mr: 0.5 }}
    >
      ⚠️
    </Box>
    {t("spam.before")}<strong>{t("spam.bold")}</strong>{t("spam.after")} {children}
  </Typography>
  );
};

export default SpamWarning;
