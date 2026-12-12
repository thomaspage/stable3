import { pageType, track } from "../../analytics";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import Content from "../Content";
import GetNotifiedButton from "../GetNotified";
import { LayoutContainer } from "./Layout.styles";
import { useTheme } from "@mui/material";

/**
 * Main layout wrapper component
 * Handles page view tracking and provides consistent layout structure
 */
const Layout = () => {
  const location = useLocation();
  const { pathname } = location;
  const navigationType = useNavigationType();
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

  // The pages scroll inside the Content box, so the browser doesn't reset it between pages:
  // opening another page (e.g. « Réserver une visite » at the bottom of a listing) starts at
  // the top. Back and Forward go back to where that page was left (tried again for up to a
  // second while the page fills in, unless the visitor scrolls first). Same page with other
  // settings in the address (filters, language): no change.
  const scrollBox = useRef<HTMLDivElement>(null);
  const savedScroll = useRef(new Map<string, number>());
  const lastPath = useRef(pathname);
  useLayoutEffect(() => {
    const box = scrollBox.current;
    if (!box) return;
    const key = location.key;
    let frame = 0;
    const stopRestoring = () => cancelAnimationFrame(frame);
    if (pathname !== lastPath.current) {
      lastPath.current = pathname;
      const saved = navigationType === "POP" ? savedScroll.current.get(key) : undefined;
      box.scrollTop = saved ?? 0;
      if (saved) {
        const until = performance.now() + 1000;
        const retry = () => {
          if (Math.abs(box.scrollTop - saved) <= 1 || performance.now() > until) return;
          box.scrollTop = saved;
          frame = requestAnimationFrame(retry);
        };
        frame = requestAnimationFrame(retry);
      }
    } else {
      // Same page, new address (e.g. ?lang=fr tidied away after loading): keep its place.
      savedScroll.current.set(key, box.scrollTop);
    }
    const onScroll = () => savedScroll.current.set(key, box.scrollTop);
    const userEvents = ["wheel", "touchstart", "keydown", "pointerdown"];
    box.addEventListener("scroll", onScroll, { passive: true });
    userEvents.forEach((type) => box.addEventListener(type, stopRestoring, { passive: true }));
    return () => {
      stopRestoring();
      box.removeEventListener("scroll", onScroll);
      userEvents.forEach((type) => box.removeEventListener(type, stopRestoring));
    };
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <LayoutContainer className={`theme-${theme.palette.mode}`}>
      <Content ref={scrollBox}>
        <Outlet />
      </Content>
      {notifyFromLink && <GetNotifiedButton source="email-link" openOnLoad hideButton />}
    </LayoutContainer>
  );
};

export default Layout;
