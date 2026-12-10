import { useState } from "react";
import { gql, useApolloClient, useQuery } from "@apollo/client";
import { Box, Button, Chip, Container, Link as MuiLink, PaletteMode, Paper, Typography } from "@mui/material";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { Link } from "react-router-dom";
import ThemeSelector from "components/ThemeSelector";
import GetNotifiedButton from "components/GetNotified";
import ShareButton from "components/ShareButton";
import { usePageTitle } from "../hooks/usePageTitle";
import { getTestMode, setTestMode, TestMode, TEST_MODES } from "./testMode";
import EmailTests from "./EmailTests";

/**
 * LOCAL TEST PAGES — http://localhost:3000/test
 * Only exists under `npm start`; it is not part of the live site's build.
 */

const SCENARIOS: { mode: TestMode | null; title: string; description: string }[] = [
  {
    mode: "some",
    title: TEST_MODES.some,
    description:
      "About half of the units show as available, the rest as rented. The normal site: available tiles first, map pins, the Book a Visit popup.",
  },
  {
    mode: "all",
    title: TEST_MODES.all,
    description: "Every unit shows as available. Good for checking the full map and the Book a Visit popup.",
  },
  {
    mode: "none",
    title: TEST_MODES.none,
    description:
      "Every unit shows as rented: greyed-out tiles, the floating “no units available” card, and CONTACT US instead of BOOK A VISIT.",
  },
  {
    mode: null,
    title: "Real data (test mode off)",
    description: "Exactly what is in Contentful right now, the same as the live site.",
  },
];

const LISTING_IDS_QUERY = gql`
  query TestPagesListings {
    listingCollection(limit: 200) {
      items {
        sys {
          id
        }
        title
        rented
      }
    }
  }
`;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Paper elevation={2} sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 3, mt: 3 }}>
    <Typography variant="h5" fontWeight={700} sx={{ mb: 1.5 }}>
      {title}
    </Typography>
    {children}
  </Paper>
);

const TestPages = ({ setMode }: { setMode: (mode: PaletteMode) => void }) => {
  usePageTitle("Test pages | STABL3");
  // The picked scenario is saved (localStorage), so it's still selected after Back.
  const [current, setCurrent] = useState<TestMode | null>(getTestMode());
  const client = useApolloClient();
  const choose = (mode: TestMode | null) => {
    if (mode === current) return;
    setTestMode(mode);
    setCurrent(mode);
    // Drop data fetched under the old scenario: section 3 and every page re-fetch with the new one.
    client.resetStore().catch(() => {});
  };
  const { data } = useQuery(LISTING_IDS_QUERY);
  const items: any[] = data?.listingCollection?.items?.filter(Boolean) ?? [];
  const available = items.find((l) => !l.rented);
  const rented = items.find((l) => l.rented);

  const openListings = (view: "list" | "map") => () => localStorage.setItem("listingsView", view);

  // Section 4: pop-ups shown right here in a given state; nothing is sent. Each click remounts
  // the window (new key) so it opens fresh.
  const [popup, setPopup] = useState<{ id: string; n: number } | null>(null);
  const show = (id: string) => setPopup((p) => ({ id, n: (p?.n ?? 0) + 1 }));
  const anyUnit = available || items[0];
  const notifyPreviews: Record<string, { status: "idle" | "success" | "error"; email?: string }> = {
    "notify-form": { status: "idle" },
    "notify-success": { status: "success", email: "you@example.com" },
    "notify-error": { status: "error", email: "you@example.com" },
  };
  const sharePreviews: Record<string, { view: "targets" | "email" | "sent" | "qr"; toEmail?: string; error?: string }> = {
    "share-targets": { view: "targets" },
    "share-email": { view: "email", toEmail: "friend@example.com" },
    "share-sent": { view: "sent", toEmail: "friend@example.com" },
    "share-error": { view: "email", toEmail: "friend@example.com", error: "Sorry, it didn't go through. Try again, or use your own email app." },
    "share-qr": { view: "qr" },
  };
  const popupGroups: { title: string; note?: string; items: { label: string; id?: string; to?: string; state?: any }[] }[] = [
    {
      title: "Get Notified",
      items: [
        { label: "Sign-up form", id: "notify-form" },
        { label: "“You're on the list!”", id: "notify-success" },
        { label: "Sign-up failed", id: "notify-error" },
      ],
    },
    {
      title: "Share",
      note: "On the share options, “Copy link” shows the “Link copied” message.",
      items: [
        { label: "Share options", id: "share-targets" },
        { label: "Email a friend", id: "share-email" },
        { label: "“Sent!”", id: "share-sent" },
        { label: "Send failed", id: "share-error" },
        { label: "QR code", id: "share-qr" },
      ],
    },
    {
      title: "Book a Visit",
      note: anyUnit ? undefined : "Needs a unit (loading…).",
      items: anyUnit
        ? [
            { label: "“Thank you!” window", to: `/listings/${anyUnit.sys.id}/book?preview=sent` },
            { label: "Missed sections in red", to: `/listings/${anyUnit.sys.id}/book?preview=errors` },
            { label: "Unit picker (header button)", to: "/listings", state: { openBookVisit: true } },
          ]
        : [],
    },
  ];

  const pages: { label: string; to?: string; onClick?: () => void; note: string }[] = [
    { label: "Listings — list view", to: "/listings", onClick: openListings("list"), note: "Tiles, the no-units card, the header button." },
    { label: "Listings — map view", to: "/listings", onClick: openListings("map"), note: "Pins for available units, the card over the map." },
    {
      label: available ? `Listing page — ${available.title}` : "Listing page (needs an available unit)",
      to: available ? `/listings/${available.sys.id}` : undefined,
      note: "Bottom row: Book a Visit, Apply, email, and “Not the right fit? Get notified”.",
    },
    {
      label: available ? `Booking page — ${available.title}` : "Booking page (needs an available unit)",
      to: available ? `/listings/${available.sys.id}/book` : undefined,
      note: "Submitting sends a real visit request (an email to you and one to the address entered), so use your own email.",
    },
    {
      label: rented ? `Rented listing — ${rented.title}` : "Rented listing (needs a rented unit)",
      to: rented ? `/listings/${rented.sys.id}` : undefined,
      note: "Should send you straight back to the listings page.",
    },
    { label: "404 page", to: "/this-page-does-not-exist", note: "Get Notified + View Listings. BOOK A VISIT should open the listings page with the unit picker." },
  ];

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
        <Box>
          <Typography variant="h4" fontWeight={700}>
            STABL3 test pages
          </Typography>
          <Typography color="text.secondary">
            Only on your computer (<code>npm start</code>). Never part of the live site. Contentful is never changed.
          </Typography>
        </Box>
        <ThemeSelector setMode={setMode} />
      </Box>

      <Section title="1. Pick a scenario">
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
          {SCENARIOS.map((s) => {
            const active = s.mode === current;
            return (
              <Paper
                key={s.title}
                variant="outlined"
                role="button"
                aria-pressed={active}
                tabIndex={0}
                onClick={() => choose(s.mode)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(s.mode); } }}
                sx={{
                  position: "relative",
                  p: 2,
                  pb: active ? 7 : 2,
                  borderRadius: 2,
                  cursor: "pointer",
                  borderWidth: 2,
                  borderColor: active ? "primary.main" : "divider",
                  bgcolor: active ? "action.selected" : "transparent",
                  "&:hover": { borderColor: "primary.main" },
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
                  <Typography fontWeight={700}>{s.title}</Typography>
                  {active && <Chip size="small" color="primary" label="Selected" />}
                </Box>
                <Typography variant="body2" color="text.secondary">
                  {s.description}
                </Typography>
                {active && (
                  <Button
                    variant="contained"
                    size="small"
                    endIcon={<ArrowForwardIcon />}
                    // A new tab (fresh load, so the listings page starts with this scenario's data);
                    // this page stays open with the scenario selected.
                    onClick={(e) => { e.stopPropagation(); window.open("/listings", "_blank", "noopener"); }}
                    sx={{ position: "absolute", right: 12, bottom: 12, borderRadius: 999, boxShadow: 3 }}
                  >
                    Open
                  </Button>
                )}
              </Paper>
            );
          })}
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          Click a scenario to select it: section 3 follows it, and it stays selected when you come back. “Open”
          goes to the listings page with it. While a test scenario is on, a red “TEST MODE” badge shows in the
          bottom-left corner of every page.
        </Typography>
      </Section>

      <Section title="2. Preview: website and emails on every screen size">
        <Box sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
          <Button
            variant="contained"
            href="/loading-devices.html?source=site&device=all&mirror=on&theme=light"
            sx={{ mb: 1 }}
          >
            Open the preview
          </Button>
          <Typography variant="body2" color="text.secondary">
            The one page for most checks: the website, the loading screen and every email, on phones, tablets and a
            computer (upright and sideways) side by side. It opens on the listings page, all devices, light mode,
            Mirror on (going to a page, scrolling or tapping in one frame does the same in all of them). The buttons
            at the top switch devices, website / loading screen / emails, light or dark, Mirror, and which units
            show as available (the same scenarios as above).
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            The emails are built from your current <code>backend/get-notified/Code.gs</code> each time you reload;
            nothing is sent. Without the dev server, <code>npm run preview:emails</code> writes them to files.
          </Typography>
        </Box>
      </Section>

      <Section title={`3. Pages to check — ${current ? TEST_MODES[current] : "real data"}`}>
        {pages.map((p) => (
          <Box key={p.label} sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
            {p.to ? (
              <MuiLink component={Link} to={p.to} onClick={p.onClick} fontWeight={700}>
                {p.label}
              </MuiLink>
            ) : (
              <Typography fontWeight={700} color="text.disabled">
                {p.label}
              </Typography>
            )}
            <Typography variant="body2" color="text.secondary">
              {p.note}
            </Typography>
          </Box>
        ))}
        <Box sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
          <Typography fontWeight={700}>“No units match your criterias”</Typography>
          <Typography variant="body2" color="text.secondary">
            On the listings page, open Filters and choose something nothing matches (for example a very low max
            price).
          </Typography>
        </Box>
      </Section>

      <Section title="4. Pop-ups and confirmations">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Every window and confirmation, already in the state you pick. Nothing is sent and no one is signed up.
        </Typography>
        {popupGroups.map((g) => (
          <Box key={g.title} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}>
            <Typography fontWeight={700} sx={{ mb: 1 }}>
              {g.title}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {g.items.map((it) =>
                it.to ? (
                  <Button key={it.label} size="small" variant="outlined" component={Link} to={it.to} state={it.state}>
                    {it.label}
                  </Button>
                ) : (
                  <Button key={it.label} size="small" variant="outlined" onClick={() => show(it.id!)}>
                    {it.label}
                  </Button>
                )
              )}
            </Box>
            {g.note && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                {g.note}
              </Typography>
            )}
          </Box>
        ))}
        <Box sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}>
          <Typography fontWeight={700}>“No units available” card</Typography>
          <Typography variant="body2" color="text.secondary">
            Pick “No units available” in section 1, then Open.
          </Typography>
        </Box>
        {popup && notifyPreviews[popup.id] && (
          <GetNotifiedButton key={popup.n} source="test-page" hideButton preview={notifyPreviews[popup.id]} />
        )}
        {popup && sharePreviews[popup.id] && (
          <ShareButton
            key={popup.n}
            hideButton
            preview={sharePreviews[popup.id]}
            url={`https://stabl3.ca/listings/${anyUnit?.sys.id ?? ""}`}
            title={anyUnit?.title ?? "Sample unit"}
            listingId={anyUnit?.sys.id}
          />
        )}
      </Section>

      <Section title="5. Email system tests">
        <EmailTests />
        <Box sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}>
          <Typography fontWeight={700}>Book a Visit backups</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Opens the booking form pretending something is down. Fill it in and send: with the backend
            “down” it goes to Formbold (a real Formbold email reaches stabl3.rental); with both “down” your
            email app opens with the request.
          </Typography>
          {available ? (
            <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
              <Button size="small" variant="outlined" component={Link} to={`/listings/${available.sys.id}/book?simulate=backend-down`}>
                Backend down → Formbold
              </Button>
              <Button size="small" variant="outlined" component={Link} to={`/listings/${available.sys.id}/book?simulate=both-down`}>
                Both down → email app
              </Button>
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Needs an available unit (switch test mode to “some” or “all” above).
            </Typography>
          )}
        </Box>
      </Section>

      <Box sx={{ textAlign: "center", mt: 3 }}>
        <Button component={Link} to="/listings" variant="outlined">
          Back to the site
        </Button>
      </Box>
    </Container>
  );
};

export default TestPages;
