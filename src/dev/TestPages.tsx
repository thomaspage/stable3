import { gql, useQuery } from "@apollo/client";
import { Box, Button, Chip, Container, Link as MuiLink, PaletteMode, Paper, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import ThemeSelector from "components/ThemeSelector";
import { usePageTitle } from "../hooks/usePageTitle";
import { getTestMode, setTestModeAndReload, TestMode, TEST_MODES } from "./testMode";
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
  const current = getTestMode();
  const { data } = useQuery(LISTING_IDS_QUERY);
  const items: any[] = data?.listingCollection?.items?.filter(Boolean) ?? [];
  const available = items.find((l) => !l.rented);
  const rented = items.find((l) => l.rented);

  const openListings = (view: "list" | "map") => () => localStorage.setItem("listingsView", view);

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
      note: "Submitting sends a real visit request to Formbold, so use your own email.",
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
                onClick={() => setTestModeAndReload(s.mode, "/listings")}
                sx={{
                  p: 2,
                  borderRadius: 2,
                  cursor: "pointer",
                  borderWidth: 2,
                  borderColor: active ? "primary.main" : "divider",
                  "&:hover": { borderColor: "primary.main" },
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
                  <Typography fontWeight={700}>{s.title}</Typography>
                  {active && <Chip size="small" color="primary" label="Current" />}
                </Box>
                <Typography variant="body2" color="text.secondary">
                  {s.description}
                </Typography>
              </Paper>
            );
          })}
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          Clicking a scenario opens the listings page. While a test scenario is on, a red “TEST MODE” badge
          shows in the bottom-left corner of every page.
        </Typography>
      </Section>

      <Section title={`2. Pages to check — ${current ? TEST_MODES[current] : "real data"}`}>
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

      <Section title="3. Loading screen">
        {[
          {
            label: "Phone / tablet / computer",
            href: "/loading-devices.html",
            note: "The loading screen or the real site in phone, tablet and computer frames (upright and sideways), all on one screen. With Mirror on, going to a page, scrolling or pressing a button in one frame does the same in all of them.",
          },
        ].map((p) => (
          <Box key={p.href} sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
            <MuiLink href={p.href} fontWeight={700}>
              {p.label}
            </MuiLink>
            <Typography variant="body2" color="text.secondary">
              {p.note}
            </Typography>
          </Box>
        ))}
      </Section>

      <Section title="4. Email previews">
        <Box sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
          <MuiLink href="/loading-devices.html?source=emails" fontWeight={700}>
            Emails on phone / tablet / computer
          </MuiLink>
          <Typography variant="body2" color="text.secondary">
            The “unit available”, “shared by a friend” and “you're on the list” emails in phone, tablet and computer
            frames, light or dark, built from your current <code>backend/get-notified/Code.gs</code> each time you
            reload (nothing is sent). Shows the subject and preview line the inbox shows, and the plain-text version.
            Only works here, with <code>npm start</code> running.
          </Typography>
        </Box>
        <Box sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
          <Typography variant="body2" color="text.secondary">
            Without the dev server: <code>npm run preview:emails</code> writes the same emails to files and opens
            them.
          </Typography>
        </Box>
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
