import { useState } from "react";
import { Alert, Box, Button, CircularProgress, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";

/**
 * Email system tests (local /test page only). Each button asks the backend (Apps Script) to run
 * one scenario through src/setupProxy.js, which adds the private key from .env.local. Test
 * emails only ever go to you (the backend's REPORT_TO / owner address).
 */

type Test = { id: string; label: string; sends: string; expect: string };

const TESTS: Test[] = [
  { id: "status", label: "Check status", sends: "No email", expect: "Each channel's allowance today, alerts waiting, the last checks." },
  {
    id: "alert-auto",
    label: "Unit alert: normal",
    sends: "1 email to you",
    expect: "Goes through Resend, from rentals@stabl3.ca.",
  },
  {
    id: "alert-resend-full",
    label: "Resend is full",
    sends: "1 email to you",
    expect: "Gmail takes over: it comes from stabl3.rental@gmail.com.",
  },
  { id: "alert-gmail-full", label: "Gmail is full", sends: "1 email to you", expect: "Resend only: from rentals@stabl3.ca." },
  {
    id: "alert-both-full",
    label: "Both are full",
    sends: "No email",
    expect: "Nothing can go out: a real alert waits in the Outbox and goes out when the allowance refreshes.",
  },
  {
    id: "alert-resend-error",
    label: "Resend refuses (bad key)",
    sends: "1 email to you",
    expect: "Gmail takes over, and the refusal is written in the Email Log.",
  },
  { id: "welcome", label: "Welcome email", sends: "1 email to you", expect: "The “you're on the list” email, through Resend (rentals@stabl3.ca)." },
  {
    id: "share",
    label: "Shared-unit email",
    sends: "1 email to you",
    expect: "The “Marie shared a unit with you” email, through Resend.",
  },
  {
    id: "visit",
    label: "Visit request",
    sends: "2 emails to you",
    expect:
      "Saved in the Visit Requests tab as “[Test]”, then the “Visit Request” email from “Test Person via STABL3” (replying answers the applicant) and the “We received your visit request” confirmation.",
  },
  {
    id: "canary",
    label: "Full delivery check",
    sends: "2 emails (to you, and to your check address)",
    expect:
      "One straight to your Gmail (the path subscribers' emails take: Spam here is a real warning), one through canary@stabl3.ca → ImprovMX (proves mail to @stabl3.ca reaches you). Both are filed under the label STABL3-checks. Press “Check delivery” a minute later.",
  },
  { id: "canary-check", label: "Check delivery", sends: "No email", expect: "Arrived, still on its way, in Spam, or missing." },
  {
    id: "health",
    label: "Run the health check now",
    sends: "1 report to you",
    expect: "Problems found (or all good), allowances and the last 7 days, like the Monday report.",
  },
];

const ERRORS: Record<string, string> = {
  unknown_action: "The backend doesn't know these tests yet: the new version of the Apps Script isn't published.",
  unauthorized: "The backend refused the test key (NOTIFY_SELFTEST_KEY in .env.local doesn't match Code.gs).",
  rate_limited: "Daily test limit reached (40). Try again tomorrow.",
};

const channelText = (sent: any) =>
  sent?.channel === "resend"
    ? "Sent through Resend (from your @stabl3.ca address)."
    : sent?.channel === "gmail"
    ? "Sent through Gmail (from stabl3.rental@gmail.com)."
    : sent?.waiting
    ? "Not sent: no channel could take it. A real alert would wait in the Outbox."
    : "";

function describe(r: any): { severity: "success" | "info" | "warning" | "error"; lines: string[] } {
  if (!r) return { severity: "info", lines: [] };
  if (!r.ok) return { severity: "error", lines: [ERRORS[r.error] || `Failed: ${r.error}${r.detail ? ` — ${r.detail}` : ""}`] };
  if (r.status) {
    const s = r.status;
    const re = s.capacity?.resend || {};
    return {
      severity: "info",
      lines: [
        re.configured
          ? `Resend (${re.from}): ${re.usedToday} sent today (${re.leftToday} left), ${re.usedMonth} of 3,000 this month${re.fullToday ? " — full today" : ""}.`
          : "Resend: not set up yet (Gmail only).",
        `Gmail: ${s.capacity?.gmail?.left} of 100 left today.`,
        `Subscribers: ${s.subscribers} · alerts waiting: ${s.alertsWaiting}.`,
        `Delivery check: ${s.canaryTo ? `${s.canary?.result || "none yet"}${s.canary?.day ? ` (${s.canary.day})` : ""}` : "not set up (CANARY_TO)"}.`,
        `Hourly health check: ${s.healthCheckScheduled ? "on" : "off (run setup)"}${s.lastHealthCheck ? `, last run ${new Date(s.lastHealthCheck).toLocaleString()}` : ""}.`,
        `Reports go to ${s.reportTo}; replies to ${s.replyTo}.`,
      ],
    };
  }
  if (r.owner !== undefined) {
    const bad = !/^sent/.test(r.owner) || !/^sent/.test(r.confirmation);
    return {
      severity: bad ? "warning" : "success",
      lines: [
        "Saved in the Visit Requests tab.",
        `Email to you: ${r.owner}.`,
        `Confirmation to the applicant: ${r.confirmation}.`,
      ],
    };
  }
  if (r.canary) {
    return {
      severity: r.canary.problems?.length ? "warning" : "success",
      lines: [`Delivery check: ${r.canary.status}.`].concat(r.canary.problems || []),
    };
  }
  if (r.problems) {
    return {
      severity: r.problems.length ? "warning" : "success",
      lines: [
        r.problems.length ? `${r.problems.length} problem(s):` : "No problems found.",
        ...r.problems.map((p: string) => `• ${p}`),
        r.reportSent ? `Report emailed (through ${r.reportChannel}).` : "Report not sent.",
      ],
    };
  }
  if (r.sent) {
    const notes: string[] = r.sent.notes || [];
    return {
      severity: r.sent.waiting ? "warning" : "success",
      lines: [channelText(r.sent), ...(notes.length ? [`Notes: ${notes.join("; ")}`] : []), ...(r.to ? [`To: ${r.to}`] : [])],
    };
  }
  return { severity: "info", lines: [JSON.stringify(r).slice(0, 300)] };
}

// "Test all": every test in this order. The delivery check is read last, a minute after its
// emails were sent, so they have time to arrive.
const ALL_ORDER = [
  "status", "alert-auto", "alert-resend-full", "alert-gmail-full", "alert-both-full", "alert-resend-error",
  "welcome", "share", "visit", "canary", "health", "canary-check",
];
const CANARY_WAIT_MS = 60_000;

/** Did this test do what it should? (Some tests are meant to fall back or hold the email.) */
function passed(id: string, r: any): boolean {
  if (!r?.ok) return false;
  const channel = r.sent?.channel;
  switch (id) {
    case "alert-resend-full":
    case "alert-resend-error":
      return channel === "gmail";
    case "alert-auto":
    case "alert-gmail-full":
    case "welcome":
    case "share":
      return channel === "resend";
    case "alert-both-full":
      return !!r.sent?.waiting;
    case "visit":
      return /^sent/.test(r.owner) && /^sent/.test(r.confirmation);
    case "canary-check":
    case "canary":
      return !r.canary?.problems?.length;
    case "health":
      return !r.problems?.length;
    case "status":
      return !!r.status;
    default:
      return !!channel && !r.sent?.waiting;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const EmailTests = () => {
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, any>>({});
  const [all, setAll] = useState<{ step: string; done: number; summary?: string; failed?: string[] } | null>(null);
  // Language of the alert, welcome, shared-unit and visit emails (the others are for you: English).
  const [lang, setLang] = useState<"en" | "fr">("en");

  const call = async (id: string) => {
    try {
      const res = await fetch("/__selftest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: id, lang }),
      });
      return await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  };

  const run = async (id: string) => {
    setBusy(id);
    const json = await call(id);
    setResults((prev) => ({ ...prev, [id]: json }));
    setBusy(null);
  };

  const runAll = async () => {
    setBusy("all");
    setResults({});
    const failed: string[] = [];
    let canarySentAt = 0;
    for (let i = 0; i < ALL_ORDER.length; i++) {
      const id = ALL_ORDER[i];
      const label = TESTS.find((t) => t.id === id)?.label || id;
      if (id === "canary-check") {
        const wait = Math.max(0, CANARY_WAIT_MS - (Date.now() - canarySentAt));
        setAll({ step: `Waiting ${Math.round(wait / 1000)} s for the delivery check emails to arrive…`, done: i });
        await sleep(wait);
      }
      setAll({ step: `Running: ${label}`, done: i });
      const json = await call(id);
      if (id === "canary") canarySentAt = Date.now();
      setResults((prev) => ({ ...prev, [id]: json }));
      if (!passed(id, json)) failed.push(label);
      if (json?.error === "rate_limited" || json?.error === "unauthorized" || json?.error === "unknown_action") break;
    }
    setAll({
      step: "",
      done: ALL_ORDER.length,
      summary: failed.length
        ? `${ALL_ORDER.length - failed.length} of ${ALL_ORDER.length} did what they should.`
        : `All ${ALL_ORDER.length} tests did what they should. 11 test emails are on their way to you.`,
      failed,
    });
    setBusy(null);
  };

  return (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Each button runs one situation on the real backend. Test emails only go to you, with the situation in the
        subject (e.g. “[Test: Resend full, Gmail takes over]”). Every email also appears in the Email Log tab of the
        notification sheet. Needs the dev server restarted after changes to <code>src/setupProxy.js</code>.
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap", mb: 1 }}>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={lang}
          onChange={(_, v) => v && setLang(v)}
          disabled={!!busy}
          aria-label="Language of the test emails"
        >
          <ToggleButton value="en">English</ToggleButton>
          <ToggleButton value="fr">Français</ToggleButton>
        </ToggleButtonGroup>
        <Typography variant="caption" color="text.secondary">
          Language of the unit alert, welcome, shared-unit and visit confirmation emails (as a visitor using the
          website in that language gets them), and of the visit request to you. Your email check reports stay in
          English.
        </Typography>
      </Box>
      <Box sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
          <Button variant="contained" size="small" onClick={runAll} disabled={!!busy} sx={{ minWidth: 210 }}>
            {busy === "all" ? <CircularProgress size={18} color="inherit" /> : "Test all"}
          </Button>
          <Typography variant="caption" color="text.secondary">
            11 emails to you · about 2 minutes · uses 12 of the 40 tests allowed per day
          </Typography>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Runs every test below in order and reads the delivery check last (a minute after its emails leave). Each
          result appears under its own button.
        </Typography>
        {all && (all.step || all.summary) && (
          <Alert
            severity={all.summary ? (all.failed?.length ? "warning" : "success") : "info"}
            sx={{ mt: 1, py: 0, "& .MuiAlert-message": { whiteSpace: "pre-line" } }}
          >
            {all.summary
              ? [all.summary, ...(all.failed?.length ? [`Check: ${all.failed.join(", ")}.`] : [])].join("\n")
              : `${all.step} (${all.done} of ${ALL_ORDER.length} done)`}
          </Alert>
        )}
      </Box>
      {TESTS.map((t) => {
        const d = describe(results[t.id]);
        return (
          <Box key={t.id} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
              <Button variant="outlined" size="small" onClick={() => run(t.id)} disabled={!!busy} sx={{ minWidth: 210 }}>
                {busy === t.id || (busy === "all" && all?.step.endsWith(t.label)) ? <CircularProgress size={18} /> : t.label}
              </Button>
              <Typography variant="caption" color="text.secondary">
                {t.sends}
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Expected: {t.expect}
            </Typography>
            {d.lines.length > 0 && (
              <Alert severity={d.severity} sx={{ mt: 1, py: 0, "& .MuiAlert-message": { whiteSpace: "pre-line" } }}>
                {d.lines.join("\n")}
              </Alert>
            )}
          </Box>
        );
      })}
    </Box>
  );
};

export default EmailTests;
