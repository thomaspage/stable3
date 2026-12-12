import { ReactNode } from "react";
import { Backdrop, Box } from "@mui/material";
import GetNotifiedButton from "components/GetNotified";
import ShareButton from "components/ShareButton";
import VisitSentDialog from "../pages/Booking/VisitSentDialog";
import UnitGoneDialog from "../pages/Listings/UnitGoneDialog";
import NoUnitsCard from "../pages/Listings/NoUnitsCard";
import i18n from "../i18n";

/**
 * Every pop-up / confirmation of the site, for the local test pages (npm start only).
 * Either drawn on its own, already in the given state (render), or a page that opens with it
 * (page). Nothing is sent and no one is signed up.
 */
export type Unit = { sys: { id: string }; title: string };

export type PopupPreview = {
  id: string;
  group: string;
  label: string;
  /** Drawn in place; close() hides it. */
  render?: (close: () => void, unit?: Unit) => ReactNode;
  /** A page that opens showing it (needs a unit for the booking pages). */
  page?: (unit?: Unit) => string | undefined;
};

// errorKey: the message (a translation key), shown in the page's current language.
const share = (view: "targets" | "email" | "sent" | "qr", extra: { toEmail?: string; errorKey?: string } = {}) =>
  (_close: () => void, unit?: Unit) => (
    <ShareButton
      hideButton
      preview={{ view, toEmail: extra.toEmail, error: extra.errorKey ? i18n.t(extra.errorKey) : undefined }}
      url={`https://stabl3.ca/listings/${unit?.sys.id ?? ""}`}
      title={unit?.title ?? "Sample unit"}
      listingId={unit?.sys.id}
    />
  );

export const POPUPS: PopupPreview[] = [
  {
    id: "notify-form", group: "Get Notified", label: "Sign-up form",
    render: () => <GetNotifiedButton source="test-page" hideButton preview={{ status: "idle" }} />,
  },
  {
    id: "notify-success", group: "Get Notified", label: "“You're on the list!”",
    render: () => <GetNotifiedButton source="test-page" hideButton preview={{ status: "success", email: "you@example.com" }} />,
  },
  {
    id: "notify-error", group: "Get Notified", label: "Sign-up failed",
    render: () => <GetNotifiedButton source="test-page" hideButton preview={{ status: "error", email: "you@example.com" }} />,
  },
  { id: "share-targets", group: "Share", label: "Share options", render: share("targets") },
  { id: "share-email", group: "Share", label: "Email a friend", render: share("email", { toEmail: "friend@example.com" }) },
  { id: "share-sent", group: "Share", label: "“Sent!”", render: share("sent", { toEmail: "friend@example.com" }) },
  {
    id: "share-error", group: "Share", label: "Send failed",
    render: share("email", { toEmail: "friend@example.com", errorKey: "share.errFailed" }),
  },
  { id: "share-qr", group: "Share", label: "QR code", render: share("qr") },
  {
    id: "visit-sent", group: "Book a Visit", label: "“Thank you!” window",
    render: (close) => <VisitSentDialog open onClose={close} onBack={close} />,
  },
  {
    id: "visit-errors", group: "Book a Visit", label: "Missed sections in red",
    page: (unit) => (unit ? `/listings/${unit.sys.id}/book?preview=errors` : undefined),
  },
  { id: "pick-unit", group: "Book a Visit", label: "Unit picker (header button)", page: () => "/listings?preview=pick-unit" },
  {
    id: "unit-gone", group: "Listings", label: "“No longer available” (old link to a rented unit)",
    render: (close) => <UnitGoneDialog open reason="rented" availableCount={1} onClose={close} />,
  },
  {
    id: "unit-gone-missing", group: "Listings", label: "“No longer available” (deleted unit, none available)",
    render: (close) => <UnitGoneDialog open reason="missing" availableCount={0} onClose={close} />,
  },
  {
    id: "no-units", group: "Listings", label: "“No units available” card",
    render: (close) => (
      <Backdrop open onClick={close} sx={{ zIndex: (t) => t.zIndex.modal, bgcolor: "rgba(0,0,0,0.45)", px: 2 }}>
        <Box onClick={(e) => e.stopPropagation()} sx={{ width: "100%", display: "flex", justifyContent: "center" }}>
          <NoUnitsCard />
        </Box>
      </Backdrop>
    ),
  },
];
