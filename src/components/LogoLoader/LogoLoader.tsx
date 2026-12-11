import { Box } from "@mui/material";
import i18n from "../../i18n";

/**
 * Loading indicator: the STABL3 house mark, ringing like the header's Get Notified bell.
 * Styles live in public/loading.css (shared with the first-load screen in index.html).
 *
 * fullScreen: covers the whole page (header included) with the mark in the exact centre,
 * like the screen shown before the app starts. Otherwise it sits in place.
 */
const LogoLoader = ({ fullScreen = false, minHeight = 400 }: { fullScreen?: boolean; minHeight?: number | string }) =>
  fullScreen ? (
    <Box
      className="stabl3-loader"
      role="status"
      aria-label={i18n.t("common.loading")}
      sx={{ position: "fixed", inset: 0, zIndex: (t) => t.zIndex.modal + 1, bgcolor: "background.default" }}
    >
      <img src="/email/stabl3-mark.png" alt="" />
    </Box>
  ) : (
    <div className="stabl3-loader" role="status" aria-label={i18n.t("common.loading")} style={{ minHeight, padding: 40 }}>
      <img src="/email/stabl3-mark.png" alt="" />
    </div>
  );

export default LogoLoader;
