/**
 * DEV SERVER ONLY (npm start). Create React App runs this file inside the local dev server;
 * it is never part of the website's build, so nothing here goes online.
 *
 * Email previews for /loading-devices.html → Emails, built from backend/get-notified/Code.gs
 * on every request (edit Code.gs, refresh, see the change; nothing is sent):
 *   /__emails/list.json?listing=<id>              subjects, senders and plain text of each email
 *   /__emails/<key>.html?theme=dark&listing=<id>  one email (key: alert, shared, welcome, …;
 *                                                 French versions end in -fr, e.g. alert-fr)
 * Without ?listing= the newest listing in Contentful is used.
 *
 * Changes to this file or to render-emails.js need the dev server restarted.
 */
const fs = require("fs");
const path = require("path");
const { loadListing, renderEmails, readEnv } = require("../backend/get-notified/render-emails");

// The backend's address, read from src/constants.ts (NOTIFY_API).
function notifyApi() {
  const src = fs.readFileSync(path.join(__dirname, "constants.ts"), "utf8");
  const m = src.match(/NOTIFY_API:\s*"(https:\/\/script\.google\.com\/[^"]+)"/);
  return m ? m[1] : "";
}

const LISTING_CACHE_MS = 2 * 60 * 1000;
const listingCache = new Map(); // listing id ("" = newest) → { at, promise }

function cachedListing(id) {
  const hit = listingCache.get(id);
  if (hit && Date.now() - hit.at < LISTING_CACHE_MS) return hit.promise;
  const promise = loadListing(id || undefined);
  listingCache.set(id, { at: Date.now(), promise });
  return promise;
}

const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The email the way a mail app opens it: the subject and sender on top (drawn here, in a
 * mail-app style, not part of the email), then the email itself. Code.gs builds only the
 * email's content; the mail app supplies the page around it. Links open in a new tab so a
 * click doesn't replace the email inside its frame.
 */
function mailAppPage(email, dark) {
  const bg = dark ? "#121212" : "#f4f4f4"; // same as the email's outer background
  const text = dark ? "#e8eaed" : "#202124";
  const muted = dark ? "#9aa0a6" : "#5f6368";
  const line = dark ? "#3c4043" : "#dadce0";
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<base target="_blank"><style>body{margin:0;background:' + bg + "}" +
    ".mailapp{font-family:Roboto,Arial,sans-serif;padding:14px 16px 12px;background:" + (dark ? "#1f1f1f" : "#fff") +
    ";border-bottom:1px solid " + line + "}" +
    ".mailapp .s{font-size:20px;line-height:1.3;color:" + text + ";margin:0 0 8px}" +
    ".mailapp .f{font-size:13px;color:" + muted + "}.mailapp .f b{color:" + text + ";font-weight:500}" +
    "</style></head><body>" +
    '<div class="mailapp"><p class="s">' + esc(email.subject) + "</p>" +
    '<div class="f"><b>' + esc(email.name) + "</b> · to you" + (email.replyTo ? " · replies go to " + esc(email.replyTo) : "") +
    "</div></div>" +
    (dark ? email.darkHtml : email.html) +
    "</body></html>"
  );
}

module.exports = function setupDevRoutes(app) {
  // Email system self-tests (/test page → 5). Adds the private key from .env.local
  // (NOTIFY_SELFTEST_KEY) here on your computer, so it never reaches the browser.
  app.post("/__selftest", (req, res) => {
    let raw = "";
    req.on("data", (d) => { raw += d; });
    req.on("end", async () => {
      try {
        const asked = JSON.parse(raw || "{}");
        const scenario = String(asked.scenario || "").replace(/[^a-z-]/g, "");
        const lang = asked.lang === "fr" ? "fr" : "en"; // "fr": the French version of the email
        const key = readEnv().NOTIFY_SELFTEST_KEY;
        const api = notifyApi();
        if (!key) return res.status(500).json({ ok: false, error: "NOTIFY_SELFTEST_KEY missing in .env.local" });
        if (!api) return res.status(500).json({ ok: false, error: "NOTIFY_API not found in src/constants.ts" });
        const r = await fetch(api, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "selftest", key, scenario, lang }),
        });
        const text = await r.text();
        try {
          res.set("Cache-Control", "no-store").json(JSON.parse(text));
        } catch {
          res.status(502).json({ ok: false, error: `Backend answered HTTP ${r.status} (not JSON)`, detail: text.slice(0, 300) });
        }
      } catch (err) {
        res.status(500).json({ ok: false, error: String((err && err.message) || err) });
      }
    });
  });

  app.get("/__emails/list.json", async (req, res) => {
    try {
      const { listing, note } = await cachedListing(String(req.query.listing || ""));
      const emails = renderEmails(listing).map(({ key, label, name, replyTo, subject, preheader, text }) => ({
        key, label, name, replyTo, subject, preheader, text,
      }));
      res.set("Cache-Control", "no-store").json({ listing: { id: listing.sys.id, title: listing.title }, note, emails });
    } catch (err) {
      res.status(500).json({ error: String(err && err.message ? err.message : err) });
    }
  });

  app.get("/__emails/:key.html", async (req, res) => {
    try {
      const { listing } = await cachedListing(String(req.query.listing || ""));
      const email = renderEmails(listing).find((e) => e.key === req.params.key);
      if (!email) return res.status(404).send("No email called " + req.params.key);
      const dark = req.query.theme === "dark";
      res.set("Cache-Control", "no-store").type("html").send(mailAppPage(email, dark));
    } catch (err) {
      res.status(500).type("text").send("Preview failed: " + (err && err.message ? err.message : err));
    }
  });
};
