import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Local test pages only (npm start): tells password managers (Bitwarden, 1Password, LastPass,
 * Dashlane) to leave the forms alone on /test, /test/popups and the ?preview= pages, so a page
 * full of sign-up and share windows doesn't set off autofill. The live site is untouched:
 * visitors' email fields still autofill as usual.
 */
const IGNORE_ATTRS: Record<string, string> = {
  "data-bwignore": "true", // Bitwarden
  "data-1p-ignore": "true", // 1Password
  "data-lpignore": "true", // LastPass
  "data-form-type": "other", // Dashlane
};

const tag = (root: ParentNode) => {
  root.querySelectorAll("form, input, textarea").forEach((el) => {
    Object.entries(IGNORE_ATTRS).forEach(([k, v]) => el.setAttribute(k, v));
    if (el.tagName === "INPUT") el.setAttribute("autocomplete", "off");
  });
};

const IgnorePasswordManagers = () => {
  const { pathname, search } = useLocation();
  const active = pathname.startsWith("/test") || /[?&]preview=/.test(search);

  useEffect(() => {
    if (!active) return;
    tag(document);
    // Windows open later (and in a portal at the end of the page): tag them as they appear.
    const observer = new MutationObserver(() => tag(document));
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [active]);

  return null;
};

export default IgnorePasswordManagers;
