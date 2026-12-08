import { pageType, track } from "../../analytics";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useSearchParams } from "react-router-dom";
import Content from "../Content";
import GetNotifiedButton from "../GetNotified";
import { LayoutContainer } from "./Layout.styles";
import { useTheme } from "@mui/material";

/**
 * Main layout wrapper component
 * Handles page view tracking and provides consistent layout structure
 */
const Layout = () => {
  const { pathname } = useLocation();
  const {
    i18n: { language },
  } = useTranslation();
  const theme = useTheme();
  // "?notify=1" (e.g. the Get Notified button in a shared-unit email) opens the sign-up window.
  const [searchParams] = useSearchParams();
  const notifyFromLink = searchParams.get("notify") === "1";

  // Visitor statistics: every page opened (see src/analytics.ts).
  useEffect(() => {
    track("Page Viewed", { pathname, page: pageType(pathname), language });
  }, [pathname, language]);

  return (
    <LayoutContainer className={`theme-${theme.palette.mode}`}>
      <Content>
        <Outlet />
      </Content>
      {notifyFromLink && <GetNotifiedButton source="email-link" openOnLoad hideButton />}
    </LayoutContainer>
  );
};

export default Layout;
