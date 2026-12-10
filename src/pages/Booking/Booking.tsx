import Header from "components/Header";
import { useTranslation } from "react-i18next";
import { useState, useMemo, useEffect, FormEvent } from "react";
import {
  Alert,
  AlertColor,
  Avatar,
  Button,
  Chip,
  Dialog,
  DialogContent,
  TextField,
  Typography,
  IconButton,
  Select,
  MenuItem,
  Box,
  Paper,
  PaletteMode,
  Divider,
  Snackbar,
  useTheme,
} from "@mui/material";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import CheckIcon from "@mui/icons-material/Check";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import RemoveCircleIcon from "@mui/icons-material/RemoveCircle";
import {
  BedOutlined,
  ShowerOutlined,
  SpaceDashboardOutlined,
  LocalAtm,
  KeyboardArrowLeft,
  KeyboardArrowRight,
} from "@mui/icons-material";
import { formatCurrency, formatDateWithOrdinal } from "../../utils";
import { BookingContainer, FormRow } from "./Booking.styles";
import { useParams, useNavigate } from "react-router-dom";
import ImageCarousel from "../../components/ImageCarousel";
import Map from "../../components/Map";
import { PAGE_TITLES, usePageTitle } from "../../hooks/usePageTitle";
import { track } from "../../analytics";
import NavigateBefore from "@mui/icons-material/NavigateBefore";
import { gql, useQuery } from "@apollo/client";
import { EXTERNAL_URLS } from "../../constants";
import GetNotifiedButton from "../../components/GetNotified";
import { useGeocodedLocation, useReverseGeocodedAddress } from "../../geocode";
import AddIcon from "@mui/icons-material/Add";
import RemoveIcon from "@mui/icons-material/Remove";

interface LeaseHolder {
  role: "tenant" | "co-signer";
  name: string;
  linkWithApplicant: string;
  occupation: string;      // one of OCCUPATIONS
  occupationOther: string; // their own words when occupation is "Other"
  yearlyIncome: string;    // one of INCOME_RANGES (optional)
}

const EMPTY_LEASE_HOLDER: LeaseHolder = {
  role: "tenant",
  name: "",
  linkWithApplicant: "",
  occupation: "",
  occupationOther: "",
  yearlyIncome: "",
};

const OCCUPATIONS = [
  "Employed full-time",
  "Employed part-time",
  "Self-employed",
  "Student",
  "Student and working",
  "Retired",
  "Looking for work",
  "Unable to work (disability)",
  "Other",
];

// Yearly income ranges. $10,000–$24,999 holds Quebec social assistance with the usual tax
// credits (aide sociale ≈ $845/month, solidarité sociale ≈ $1,318/month for one adult, plus
// GST and solidarity credits), well clear of the edge. $25,000–$34,999 tops out around a
// full-time minimum-wage job (40 h/week). From $80,000 up, every unit is affordable.
const INCOME_RANGES = [
  "Under $10,000 (with financial help)",
  "$10,000 – $24,999",
  "$25,000 – $34,999",
  "$35,000 – $44,999",
  "$45,000 – $54,999",
  "$55,000 – $64,999",
  "$65,000 – $79,999",
  "$80,000 or more",
];

// The form's sections, in the order they appear (errors are reported in this order).
const SECTION_ORDER = ["email", "occupants", "moveIn", "reason", "leaseHolders", "animals", "smokers"] as const;
type SectionKey = typeof SECTION_ORDER[number];
type SectionErrors = Partial<Record<SectionKey, string>>;

// Occupant labels: the main ones, then family members (grouped under "Family member").
const MAIN_OCCUPANTS = ["Myself", "Spouse/Partner", "Child", "Friend"];
const FAMILY_OCCUPANTS = ["Mother", "Father", "Brother", "Sister", "Cousin"];

/** A saved draft from before the dropdowns: free-text answers move to "Other" / are cleared. */
function migrateLeaseHolder(lh: Partial<LeaseHolder>): LeaseHolder {
  const merged = { ...EMPTY_LEASE_HOLDER, ...lh };
  if (merged.occupation && !OCCUPATIONS.includes(merged.occupation)) {
    merged.occupationOther = merged.occupationOther || merged.occupation;
    merged.occupation = "Other";
  }
  if (merged.yearlyIncome && !INCOME_RANGES.includes(merged.yearlyIncome)) merged.yearlyIncome = "";
  return merged;
}

const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const LISTING_QUERY = gql`
  query BookingListing($id: String!, $locale: String) {
    listing(id: $id, locale: $locale) {
      sys { id }
      title
      price
      bedrooms
      bathrooms
      squareFootage
      shortKeyDescription
      location { lat lon }
      availableDate
      imagesCollection { items { sys { id } title url } }
    }
  }
`;

// Arrow stepper for month / year (display only — not directly typeable)
const DateStepper = ({
  label,
  display,
  onDecrement,
  onIncrement,
}: {
  label: string;
  display: string;
  onDecrement: () => void;
  onIncrement: () => void;
}) => (
  <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0.5 }}>
    {/* lineHeight 1: no extra space above the label, so the gap under the question matches
        the other questions. */}
    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500, letterSpacing: 0.5, lineHeight: 1 }}>
      {label}
    </Typography>
    <Box sx={{ display: "flex", alignItems: "center" }}>
      {/* aria-label: what screen readers say for these arrow-only buttons. */}
      <IconButton size="small" onClick={onDecrement} aria-label={`Previous ${label.toLowerCase()}`} sx={{ p: { xs: 0, sm: 0.5 } }}>
        <KeyboardArrowLeft fontSize="small" />
      </IconButton>
      <Typography sx={{ minWidth: { xs: 56, sm: 90 }, textAlign: "center", color: "primary.main", fontSize: { xs: "0.9rem", sm: "1rem" } }}>
        {display}
      </Typography>
      <IconButton size="small" onClick={onIncrement} aria-label={`Next ${label.toLowerCase()}`} sx={{ p: { xs: 0, sm: 0.5 } }}>
        <KeyboardArrowRight fontSize="small" />
      </IconButton>
    </Box>
  </Box>
);

// Tap labels (occupants, animals, Yes/No): one look across the whole form.
const CHIP_SX = { fontSize: "0.95rem", height: 36, "& .MuiChip-label": { px: 1.5 } };
// The one spacing used between a question and its answers, and between parts of an answer.
const ANSWER_GAP = "10px";
const CHIP_ROW_SX = { display: "flex", flexWrap: "wrap", gap: ANSWER_GAP };
const ANSWER_STACK_SX = { display: "flex", flexDirection: "column", gap: ANSWER_GAP };

/**
 * A label that counts: tap to add one, tap again to add another; the − removes one.
 * With `single`, it's just on/off (Myself).
 */
const CountChip = ({
  label,
  count,
  onAdd,
  onRemove,
  single = false,
}: {
  label: string;
  count: number;
  onAdd: () => void;
  onRemove: () => void;
  single?: boolean;
}) => {
  const on = count > 0;
  return (
    <Chip
      label={label}
      clickable
      color="primary"
      variant={on ? "filled" : "outlined"}
      onClick={onAdd}
      icon={single && on ? <CheckIcon /> : undefined}
      avatar={on && !single ? <Avatar>{count}</Avatar> : undefined}
      onDelete={on ? onRemove : undefined}
      deleteIcon={<RemoveCircleIcon titleAccess={`One less: ${label}`} />}
      aria-label={on ? `${label}: ${count}` : `Add ${label}`}
      sx={CHIP_SX}
    />
  );
};

/** Yes / No as two labels; the picked one fills in with a check mark. */
const YesNoChips = ({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: "yes" | "no") => void;
  label: string;
}) => (
  <Box role="group" aria-label={label} sx={CHIP_ROW_SX}>
    {(["yes", "no"] as const).map((v) => {
      const on = value === v;
      return (
        <Chip
          key={v}
          label={v === "yes" ? "Yes" : "No"}
          clickable
          color="primary"
          variant={on ? "filled" : "outlined"}
          icon={on ? <CheckIcon /> : undefined}
          onClick={() => onChange(v)}
          aria-pressed={on}
          sx={{ ...CHIP_SX, minWidth: 76 }}
        />
      );
    })}
  </Box>
);


const Booking = ({ setMode }: { setMode: (mode: PaletteMode) => void }) => {
  const { t, i18n: { language } } = useTranslation();
  const { id } = useParams();
  const theme = useTheme();

  const occupantTypesList = [
    "Myself", "Spouse/Partner", "Friend", "Child",
    "Mother", "Father", "Brother", "Sister", "Cousin", "Other",
  ];

  // Draft of this form, kept in the browser tab (sessionStorage) while it's being filled in,
  // so nothing is lost on a reload or a Back press. Cleared once the request is sent, and
  // gone when the tab is closed (nothing personal stays on a shared computer).
  const draftKey = `stabl3:bookingDraft:${id}`;
  const [draft] = useState<Record<string, any>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(draftKey) || "{}") || {};
    } catch {
      return {};
    }
  });

  const [email, setEmail] = useState<string>(draft.email ?? "");
  const [emailTouched, setEmailTouched] = useState(false);
  const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  const emailInvalid = emailTouched && !isValidEmail(email);

  const [occupantCounts, setOccupantCounts] = useState<Record<string, number>>(
    // A new form starts with "Myself" picked: most applicants will live there.
    () => draft.occupantCounts ?? occupantTypesList.reduce((acc, cur) => ({ ...acc, [cur]: cur === "Myself" ? 1 : 0 }), {})
  );
  const [occupantOtherText, setOccupantOtherText] = useState<string>(draft.occupantOtherText ?? "");
  // The family members' line starts open when a saved draft already has some.
  const [familyOpen, setFamilyOpen] = useState<boolean>(
    () => FAMILY_OCCUPANTS.some(t => (draft.occupantCounts?.[t] || 0) > 0)
  );

  // Date stepper — initialise to today so arrows feel immediate
  const today = new Date();
  // Date steppers start empty (null) so the user is forced to interact with the
  // arrows. The first arrow click on each field initialises it to today's value
  // for that field; subsequent clicks increment / decrement normally.
  const [dateDay, setDateDay] = useState<number | null>(draft.dateDay ?? null);
  const [dateMonth, setDateMonth] = useState<number | null>(draft.dateMonth ?? null);
  const [dateYear, setDateYear] = useState<number | null>(draft.dateYear ?? null);

  const allDateSet = dateDay !== null && dateMonth !== null && dateYear !== null;
  const maxDay = new Date(
    dateYear ?? today.getFullYear(),
    dateMonth ?? today.getMonth() + 1,
    0,
  ).getDate();

  const [reasonForMove, setReasonForMove] = useState<string>(draft.reasonForMove ?? "");

  // Always start with two lease-holder rows
  const [leaseHolders, setLeaseHolders] = useState<LeaseHolder[]>(
    () => Array.isArray(draft.leaseHolders) && draft.leaseHolders.length
      ? draft.leaseHolders.map(migrateLeaseHolder)
      : [{ ...EMPTY_LEASE_HOLDER }, { ...EMPTY_LEASE_HOLDER }]
  );

  const [hasAnimals, setHasAnimals] = useState<string>(draft.hasAnimals ?? ""); // "" forces the user to pick yes/no
  const [dogCount, setDogCount] = useState<number>(draft.dogCount ?? 0);
  const [catCount, setCatCount] = useState<number>(draft.catCount ?? 0);
  const [otherAnimalCount, setOtherAnimalCount] = useState<number>(draft.otherAnimalCount ?? 0);
  const [otherAnimalText, setOtherAnimalText] = useState<string>(draft.otherAnimalText ?? "");

  const [smokerAny, setSmokerAny] = useState<string>(draft.smokerAny ?? ""); // "" forces the user to pick yes/no
  const [additional, setAdditional] = useState<string>(draft.additional ?? "");

  // Save the draft on every change.
  useEffect(() => {
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          email, occupantCounts, occupantOtherText, dateDay, dateMonth, dateYear, reasonForMove,
          leaseHolders, hasAnimals, dogCount, catCount, otherAnimalCount, otherAnimalText, smokerAny, additional,
        })
      );
    } catch {
      // Storage full or blocked (private mode): the form still works, just without a draft.
    }
  }, [
    draftKey, email, occupantCounts, occupantOtherText, dateDay, dateMonth, dateYear, reasonForMove,
    leaseHolders, hasAnimals, dogCount, catCount, otherAnimalCount, otherAnimalText, smokerAny, additional,
  ]);

  const { data: listingData } = useQuery(LISTING_QUERY, {
    variables: { id, locale: language },
    skip: !id,
    errorPolicy: "all",
  });
  usePageTitle(listingData?.listing?.title ? PAGE_TITLES.booking(listingData.listing.title) : null);
  const navigate = useNavigate();

  const images = listingData?.listing?.imagesCollection?.items?.filter(Boolean) ?? [];

  // Falls back to geocoding `address` when Contentful's `location` is empty.
  const resolvedLocation = useGeocodedLocation(
    listingData?.listing?.location,
    listingData?.listing?.address,
  );

  // Reverse-geocodes the pin when no explicit text `address` was set,
  // so editors can fill just the Location field and the UI still shows a title.
  const reverseResult = useReverseGeocodedAddress(resolvedLocation);
  const displayAddress: string | null =
    listingData?.listing?.address || reverseResult?.shortAddress || null;

  const features = useMemo(
    () =>
      resolvedLocation && listingData?.listing
        ? [
            {
              id: listingData.listing.sys.id,
              title: listingData.listing.title,
              location: resolvedLocation,
              images,
              price: listingData.listing.price,
              bedrooms: listingData.listing.bedrooms,
              bathrooms: listingData.listing.bathrooms,
              squareFootage: listingData.listing.squareFootage,
              address: displayAddress ?? undefined,
              availableDate: listingData.listing.availableDate,
            },
          ]
        : undefined,
    [listingData, resolvedLocation, displayAddress] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // GPS coordinates for precise Google Maps link (includes postal code context)
  const googleMapsUrl = resolvedLocation
    ? `https://maps.google.com/?q=${resolvedLocation.lat},${resolvedLocation.lon}`
    : displayAddress
    ? `https://maps.google.com/?q=${encodeURIComponent(displayAddress)}`
    : null;

  // Availability badge — same logic as Tile component
  const availabilityBadge = (() => {
    if (!listingData?.listing?.availableDate) return null;
    const date = new Date(listingData.listing.availableDate);
    if (date < today) return t("common.availableNow");
    const utcDate = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return formatDateWithOrdinal({ date: utcDate, language });
  })();

  const updateLeaseHolder = (index: number, field: keyof LeaseHolder, value: string) => {
    setLeaseHolders(prev => prev.map((lh, i) => i === index ? { ...lh, [field]: value } : lh));
  };

  // Snackbar for validation + soft errors; Dialog for the celebratory success state.
  const [snack, setSnack] = useState<{ open: boolean; severity: AlertColor; message: string }>({
    open: false,
    severity: "error",
    message: "",
  });
  const showSnack = (severity: AlertColor, message: string) =>
    setSnack({ open: true, severity, message });
  const closeSnack = () => setSnack(s => ({ ...s, open: false }));

  // Test page only (npm start): ?preview=sent opens the "Thank you!" window, ?preview=errors
  // marks every missed section in red, without sending anything.
  const previewMode = process.env.NODE_ENV === "development"
    ? new URLSearchParams(window.location.search).get("preview")
    : null;
  const [submitted, setSubmitted] = useState(previewMode === "sent");
  const [sending, setSending] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot: real visitors never fill this

  // Every check, in the order the questions appear. All problems are found at once so the
  // form can mark every section that needs attention (in red), not just the first one.
  const totalOccupants = Object.values(occupantCounts).reduce((a, b) => a + b, 0);
  const validate = (): SectionErrors => {
    const errors: SectionErrors = {};

    if (!isValidEmail(email)) errors.email = "Please enter a valid e-mail address.";

    if (totalOccupants < 1) {
      errors.occupants = "Please add at least one occupant.";
    } else if ((occupantCounts["Other"] || 0) > 0 && !occupantOtherText.trim()) {
      errors.occupants = "Please describe the occupant(s) listed as \"Other\".";
    }

    if (!allDateSet) {
      errors.moveIn = "Please choose a move-in date: use the arrows to set the day, month and year.";
    } else {
      // "Today" is fine whatever the time of day.
      const selectedDate = new Date(dateYear!, dateMonth! - 1, dateDay!);
      const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (selectedDate < todayMidnight) errors.moveIn = "The requested move-in date must be today or later.";
    }

    if (!reasonForMove.trim()) errors.reason = "Please enter a reason for the move.";

    // At least one lease-holder must be fully filled (name + occupation). Any other
    // row the user started must also be complete. Yearly income stays optional.
    const startedLeaseHolders = leaseHolders.filter(
      lh => lh.name.trim() || lh.occupation || lh.occupationOther.trim() || lh.yearlyIncome || lh.linkWithApplicant.trim()
    );
    const completeLeaseHolders = leaseHolders.filter(
      lh => lh.name.trim() && lh.occupation &&
        (lh.occupation !== "Other" || lh.occupationOther.trim()) &&
        (lh.role !== "co-signer" || lh.linkWithApplicant.trim())
    );
    if (completeLeaseHolders.length < 1) {
      errors.leaseHolders = "Please fill in at least one lease holder: name and occupation.";
    } else if (startedLeaseHolders.length > completeLeaseHolders.length) {
      errors.leaseHolders = "Each lease holder needs a name and an occupation (describe it if you picked \"Other\"; co-signers also need their link with you).";
    }

    const totalAnimals = dogCount + catCount + otherAnimalCount;
    if (!hasAnimals) {
      errors.animals = "Please answer whether any animals will live in with the occupants.";
    } else if (hasAnimals === "yes" && totalAnimals === 0) {
      errors.animals = "You answered \"Yes\": please add at least one dog, cat or other animal.";
    } else if (otherAnimalCount > 0 && !otherAnimalText.trim()) {
      errors.animals = "Please describe the other animals.";
    }

    if (!smokerAny) errors.smokers = "Please answer whether any of the occupants are smokers.";

    return errors;
  };

  // Shown once the applicant has tried to send; each section clears as soon as it's fixed.
  const [showErrors, setShowErrors] = useState(previewMode === "errors");
  const errors: SectionErrors = showErrors ? validate() : {};
  // A section with a problem: its question turns red and the problem is written under it.
  const questionStyle = (k: SectionKey) => ({
    color: errors[k] ? theme.palette.error.main : theme.palette.text.primary,
    fontWeight: 600,
  });
  const errorNote = (k: SectionKey) => errors[k]
    ? <Typography role="alert" sx={{ color: "error.main", fontSize: "0.85rem", fontWeight: 500 }}>{errors[k]}</Typography>
    : null;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;

    const found = validate();
    const missing = SECTION_ORDER.filter(k => found[k]);
    if (missing.length) {
      setShowErrors(true);
      setEmailTouched(true);
      showSnack("error", missing.length === 1
        ? found[missing[0]]!
        : `Please complete the ${missing.length} sections marked in red.`);
      document.getElementById(`booking-${missing[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const listingTitle = listingData?.listing?.title || id || "Unit";
    const listingAddress = displayAddress || "";
    const subject = `${listingTitle} Visit Request`;
    // Clickable Google Maps link — pin coordinates if available, otherwise the address text.
    const locationLink = resolvedLocation
      ? `https://maps.google.com/?q=${resolvedLocation.lat},${resolvedLocation.lon}`
      : listingAddress
      ? `https://maps.google.com/?q=${encodeURIComponent(listingAddress)}`
      : "";

    const locale = language === "fr" ? "fr-CA" : "en-CA";
    const moveDateObj = new Date(dateYear!, dateMonth! - 1, dateDay!);
    const humanMoveDate = moveDateObj.toLocaleDateString(locale, {
      weekday: "long", year: "numeric", month: "long", day: "numeric",
    });
    const humanSubmittedAt = new Date().toLocaleString(locale, {
      dateStyle: "medium", timeStyle: "short",
    });

    // Only include occupant types that have a count; tack on the "Other"
    // description inline so there's no orphan field in the email.
    const occupantLines = Object.entries(occupantCounts)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => {
        if (k === "Other" && occupantOtherText.trim()) {
          return `  - ${k}: ${v} (${occupantOtherText.trim()})`;
        }
        return `  - ${k}: ${v}`;
      });
    const occupantsBreakdown = occupantLines.length ? occupantLines.join("\n") : "  (none)";

    // Animals: only list kinds that are present, show "None" if zero total.
    const animalLines = [
      dogCount > 0 ? `  - Dogs: ${dogCount}` : null,
      catCount > 0 ? `  - Cats: ${catCount}` : null,
      otherAnimalCount > 0
        ? `  - Other: ${otherAnimalCount}${otherAnimalText.trim() ? ` (${otherAnimalText.trim()})` : ""}`
        : null,
    ].filter(Boolean);
    const animalsBreakdown = animalLines.length ? animalLines.join("\n") : "None";

    // Only include lease-holders the applicant actually filled in. Income is optional.
    const leaseHoldersText = leaseHolders
      .filter(lh => lh.name.trim() || lh.occupation)
      .map((lh, i) => {
        const role = lh.role === "co-signer" ? "Co-signer" : "Tenant";
        const parts = [`  ${i + 1}. ${role}: ${lh.name.trim() || "(unnamed)"}`];
        if (lh.role === "co-signer" && lh.linkWithApplicant.trim()) {
          parts.push(`     Link with applicant: ${lh.linkWithApplicant.trim()}`);
        }
        const occupation = lh.occupation === "Other" ? `Other (${lh.occupationOther.trim()})` : lh.occupation;
        parts.push(`     Occupation: ${occupation || "—"}`);
        if (lh.yearlyIncome) {
          parts.push(`     Yearly income: ${lh.yearlyIncome}`);
        }
        return parts.join("\n");
      })
      .join("\n\n");

    const payload = {
      "Listing":               listingTitle,
      "Location":              locationLink || "(no map link available)",
      "Applicant Email":       email,
      "Requested Move-In":     humanMoveDate,
      "Reason for the Move":   reasonForMove.trim(),
      "Total Occupants":       totalOccupants,
      "Occupants":             "\n" + occupantsBreakdown,
      "Lease Holders":         "\n" + leaseHoldersText,
      "Animals":               animalLines.length ? "\n" + animalsBreakdown : "None",
      "Any Smokers?":          smokerAny === "yes" ? "Yes" : "No",
      "Availability & Notes":  additional.trim() || "(none)",
      "Submitted At":          humanSubmittedAt,
    };

    // Where the request goes, in order:
    //   1. our backend (Apps Script): saved in the "Visit Requests" tab, emailed to STABL3
    //      (replying answers the applicant) and a "we got your request" email to the applicant;
    //   2. Formbold, if the backend can't be reached;
    //   3. the visitor's own email app, if both fail (the draft is kept).
    // On your computer only (npm start): ?simulate=backend-down or ?simulate=both-down tests 2 and 3.
    const simulate =
      process.env.NODE_ENV === "development"
        ? new URLSearchParams(window.location.search).get("simulate") || ""
        : "";
    const errMsg = (err: unknown) => String((err as any)?.message || err).slice(0, 120);

    const sendToBackend = async () => {
      if (!EXTERNAL_URLS.NOTIFY_API) throw new Error("no backend address");
      if (simulate === "backend-down" || simulate === "both-down") throw new Error("simulated: backend down");
      const res = await fetch(EXTERNAL_URLS.NOTIFY_API, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // no CORS preflight (Apps Script)
        body: JSON.stringify({
          action: "visit",
          listingId: id,
          listingTitle,
          email: email.trim(),
          // Shown as the sender of the request email you receive (first tenant's name).
          applicantName: (
            leaseHolders.find((lh) => lh.role === "tenant" && lh.name.trim()) ||
            leaseHolders.find((lh) => lh.name.trim())
          )?.name.trim(),
          moveIn: `${dateYear}-${String(dateMonth).padStart(2, "0")}-${String(dateDay).padStart(2, "0")}`,
          language,
          fields: payload,
          website,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`);
    };

    // Sent the way Formbold documents it: ordinary form fields (FormData) and
    // "Accept: application/json".
    const sendToFormbold = async () => {
      if (!EXTERNAL_URLS.BOOKING_API) throw new Error("no Formbold address");
      if (simulate === "both-down") throw new Error("simulated: Formbold down");
      const formData = new FormData();
      formData.append("subject", subject);
      Object.entries(payload).forEach(([key, value]) => formData.append(key, String(value)));
      const res = await fetch(EXTERNAL_URLS.BOOKING_API, {
        method: "POST",
        body: formData,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${detail.slice(0, 200)}`);
      }
    };

    const onSent = (via: string, backendError?: unknown) => {
      setSubmitted(true);
      // Sent: the draft is no longer needed. (On the email fallback it is kept, in case the
      // email isn't sent.)
      try {
        sessionStorage.removeItem(draftKey);
      } catch {}
      // Statistics only: no email, names or answers, just the unit and the broad facts.
      track("Visit Request Sent", {
        listing_id: id,
        title: listingTitle,
        occupants: totalOccupants,
        move_in_month: `${dateYear}-${String(dateMonth).padStart(2, "0")}`,
        animals: hasAnimals === "yes",
        via,
        ...(backendError ? { backend_error: errMsg(backendError) } : {}),
      });
    };

    const openEmailApp = (backendError: unknown, formboldError: unknown) => {
      track("Visit Request Failed", {
        listing_id: id,
        title: listingTitle,
        fallback: "email app",
        error: errMsg(backendError),
        formbold_error: errMsg(formboldError),
      });
      showSnack("warning", "Submission failed — opening your email client instead.");
      const body = Object.entries(payload).map(([k, v]) => `${k}: ${v}`).join("\n\n");
      window.location.href = `${EXTERNAL_URLS.EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    };

    setSending(true);
    (async () => {
      try {
        await sendToBackend();
        onSent("website");
      } catch (backendError) {
        console.warn("Visit request: backend failed, trying Formbold:", backendError);
        try {
          await sendToFormbold();
          onSent("formbold", backendError);
        } catch (formboldError) {
          console.error("Visit request failed:", backendError, formboldError);
          openEmailApp(backendError, formboldError);
        }
      } finally {
        setSending(false);
      }
    })();
  };

  return (
    <BookingContainer maxWidth="md">
      <Header setMode={setMode} alignWithContainer />

      {/* Same place as Back to Listings on a unit's page: arrow on the content's left edge,
          snug under the header; the title follows close under it. */}
      {/* Sticks to the top while scrolling, on a page-coloured band so the form doesn't show
          through it (same as on the unit's page). */}
      <Box
        sx={{
          position: "sticky",
          top: 0,
          // Above the photos' date label and carousel arrows (z-index 10).
          zIndex: 20,
          display: "flex",
          bgcolor: "background.default",
          mt: { xs: "-6px", sm: "-8px" },
          // Page-coloured backing a little bigger than the row: 8 px past each side, so the
          // photo cards' drop shadow (which reaches past their edges) doesn't show as a thin
          // border beside the row while they scroll under it, and up past the top of the screen
          // (hidden there), so no hairline of the form shows above it.
          "&::before": { content: '""', position: "absolute", left: -8, right: -8, top: -8, bottom: 0, zIndex: -1, bgcolor: "background.default" },
        }}
      >
        <Button
          onClick={() => { if (id) navigate(`/listings/${id}`); else navigate("/listings"); }}
          startIcon={<NavigateBefore sx={{ fontSize: { xs: 24, sm: 28 } }} />}
          sx={{ fontSize: { xs: "0.875rem", sm: "1rem" }, textTransform: "none", ml: "-12px" }}
        >
          Back to Listing
        </Button>
      </Box>

      {/* The page's main heading (h1); looks the same as before. */}
      <Typography variant="h4" component="h1" sx={{ m: "0 0 16px", textAlign: "center" }}>
        Submit a Visit Request
      </Typography>

      {/* Confirmation card — left: carousel, right: details + map link */}
      {listingData?.listing && (
        <Box sx={{ display: "flex", gap: 2, mb: 3, flexDirection: { xs: "column", sm: "row" } }}>

          {/* Left — carousel with availability badge */}
          <Paper elevation={3} sx={{ flex: 1, borderRadius: 3, overflow: "hidden", minWidth: 0 }}>
            <Box sx={{ position: "relative" }}>
              {images.length > 0 && (
                <ImageCarousel images={images} aspectRatio={1.3} showPreviews={images.length > 1} />
              )}
              {availabilityBadge && (
                <Box sx={{
                  position: "absolute", top: 10, left: 10, zIndex: 10,
                  bgcolor: "primary.main", color: "primary.contrastText",
                  px: 1.5, py: 0.5, borderRadius: 1,
                  fontSize: "0.85rem", fontWeight: 700, pointerEvents: "none",
                }}>
                  {availabilityBadge}
                </Box>
              )}
            </Box>
          </Paper>

          {/* Right — details on top, map below */}
          <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1.5 }}>

            {/* Details card */}
            <Paper elevation={3} sx={{ borderRadius: 3, overflow: "hidden", padding: "12px 16px 14px", display: "flex", flexDirection: "column", gap: 0.75 }}>
              <Typography
                variant="h6"
                fontWeight={700}
                onClick={() => navigate(`/listings/${id}`)}
                sx={{ textAlign: "center", cursor: "pointer", "&:hover": { textDecoration: "underline" } }}
              >
                {listingData.listing.title}
              </Typography>

              {listingData.listing.shortKeyDescription && (
                <Typography
                  variant="body2"
                  sx={{ textAlign: "center", fontStyle: "italic" }}
                >
                  {listingData.listing.shortKeyDescription}
                </Typography>
              )}

              <Divider sx={{ my: 0.25 }} />

              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, justifyContent: "center" }}>
                {!!listingData.listing.bedrooms && (
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <BedOutlined fontSize="small" />
                    <Typography variant="body2">
                      {listingData.listing.bedrooms} {listingData.listing.bedrooms > 1 ? t("common.bedrooms") : t("common.bedroom")}
                    </Typography>
                  </Box>
                )}
                {!!listingData.listing.bathrooms && (
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <ShowerOutlined fontSize="small" />
                    <Typography variant="body2">
                      {listingData.listing.bathrooms} {listingData.listing.bathrooms > 1 ? t("common.bathrooms") : t("common.bathroom")}
                    </Typography>
                  </Box>
                )}
                {listingData.listing.squareFootage && (
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <SpaceDashboardOutlined fontSize="small" />
                    <Typography variant="body2">{listingData.listing.squareFootage} {t("common.sqft")}</Typography>
                  </Box>
                )}
                {listingData.listing.price && (
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <LocalAtm fontSize="small" />
                    <Typography variant="body2">
                      {formatCurrency({ amount: listingData.listing.price, language })} / {t("common.month")}
                    </Typography>
                  </Box>
                )}
              </Box>
            </Paper>

            {/* Map — explicit height so Mapbox renders; overlay opens Google Maps on click */}
            {features && (
              <Box sx={{ borderRadius: 3, overflow: "hidden", position: "relative", height: { xs: 170, sm: 260 }, flexShrink: 0 }}>
                <Map features={features} allowMarkerPopups={false} />
                {googleMapsUrl && (
                  <Box
                    component="a"
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open in Google Maps"
                    sx={{ position: "absolute", inset: 0, display: "block", zIndex: 10, cursor: "pointer" }}
                  />
                )}
              </Box>
            )}
          </Box>
        </Box>
      )}

      <Box
        component="form"
        onSubmit={handleSubmit}
        // Our own check marks every missed section at once; the browser's pop-ups stop at the first.
        noValidate
        sx={{
          // Answers in brand orange (regular weight; only questions are bold).
          "& .MuiInputBase-input": { color: "primary.main" },
          "& .MuiSelect-select": { color: "primary.main" },
          // Placeholder hints share the same orange so they don't read as yellow.
          "& .MuiInputBase-input::placeholder": { color: "primary.main", opacity: 0.65 },
          // HelperText hints in orange too — except validation errors which stay red.
          "& .MuiFormHelperText-root:not(.Mui-error)": { color: "primary.main" },
        }}
      >
        {/* Honeypot: hidden from people, bots tend to fill it in. */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 }}
        />

        <FormRow id="booking-email">
          <Typography style={questionStyle("email")}>
            1. <span style={{ textDecoration: "underline" }}>E-mail</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              (We will e-mail you to schedule a visit quickly after receiving this short form)
            </span>
          </Typography>
          <TextField
            required
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setEmailTouched(true)}
            error={emailInvalid}
            helperText={emailInvalid ? "Please enter a valid e-mail address." : undefined}
          />
        </FormRow>

        <FormRow id="booking-occupants">
          <Typography style={questionStyle("occupants")}>
            2. <span style={{ textDecoration: "underline" }}>Select all occupants and their relationships</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              (People who will be <u>living</u> in the premises, co-signers will be added later)
            </span>
          </Typography>
          {(() => {
            // Tap a label to add a person, tap again to add another (Myself is just on/off);
            // the − on a selected label removes one. Family members sit under "Family member",
            // which opens a second line and shows how many were picked there.
            const addOne = (type: string) =>
              setOccupantCounts(prev => ({
                ...prev,
                [type]: type === "Myself" ? (prev[type] ? 0 : 1) : (prev[type] || 0) + 1,
              }));
            const removeOne = (type: string) =>
              setOccupantCounts(prev => ({ ...prev, [type]: Math.max(0, (prev[type] || 0) - 1) }));
            const familyTotal = FAMILY_OCCUPANTS.reduce((sum, t) => sum + (occupantCounts[t] || 0), 0);
            const occupantChip = (type: string) => (
              <CountChip
                key={type}
                label={type}
                count={occupantCounts[type] || 0}
                onAdd={() => addOne(type)}
                onRemove={() => removeOne(type)}
                single={type === "Myself"}
              />
            );

            return (
              <Box sx={ANSWER_STACK_SX}>
                <Box sx={CHIP_ROW_SX}>
                  {MAIN_OCCUPANTS.map(occupantChip)}
                  <Chip
                    label="Family member"
                    clickable
                    color="primary"
                    variant={familyTotal > 0 ? "filled" : "outlined"}
                    onClick={() => setFamilyOpen(o => !o)}
                    avatar={familyTotal > 0 ? <Avatar>{familyTotal}</Avatar> : undefined}
                    onDelete={() => setFamilyOpen(o => !o)}
                    deleteIcon={familyOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                    aria-expanded={familyOpen}
                    aria-label={`Family member${familyTotal ? `: ${familyTotal}` : ""}, ${familyOpen ? "hide" : "show"} choices`}
                    sx={CHIP_SX}
                  />
                </Box>
                {familyOpen && (
                  <Box sx={{ ...CHIP_ROW_SX, p: "10px", borderRadius: 2, bgcolor: "action.hover" }}>
                    {FAMILY_OCCUPANTS.map(occupantChip)}
                  </Box>
                )}
                <Box sx={CHIP_ROW_SX}>
                  {occupantChip("Other")}
                </Box>
                <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                  {totalOccupants > 0 && (
                    <Box component="span" sx={{ color: "primary.main", fontWeight: 600 }}>
                      {totalOccupants} occupant{totalOccupants > 1 ? "s" : ""}.{" "}
                    </Box>
                  )}
                  Tap a label to add a person, tap again to add another, − to remove one.
                </Typography>
                {(occupantCounts["Other"] || 0) > 0 && (
                  <TextField
                    fullWidth
                    placeholder="Describe other occupants"
                    value={occupantOtherText}
                    onChange={(e) => setOccupantOtherText(e.target.value)}
                    error={!!errors.occupants && !occupantOtherText.trim()}
                  />
                )}
              </Box>
            );
          })()}
          {errorNote("occupants")}
        </FormRow>

        {/* Date picker with left/right arrow steppers */}
        <FormRow id="booking-moveIn">
          <Typography style={questionStyle("moveIn")}>
            3. <span style={{ textDecoration: "underline" }}>Requested moving date</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>(Earliest move-in date possible)</span>
          </Typography>
          <Box sx={{ display: "flex", gap: { xs: 0.5, sm: 3 }, alignItems: "center", flexWrap: "nowrap", justifyContent: { xs: "space-between", sm: "flex-start" } }}>
            <DateStepper
              label="Day"
              display={dateDay !== null ? String(dateDay) : "—"}
              onDecrement={() => setDateDay(d => d === null ? today.getDate() : d <= 1 ? maxDay : d - 1)}
              onIncrement={() => setDateDay(d => d === null ? today.getDate() : d >= maxDay ? 1 : d + 1)}
            />
            <DateStepper
              label="Month"
              display={dateMonth !== null ? MONTHS_FULL[dateMonth - 1] : "—"}
              onDecrement={() => setDateMonth(m => m === null ? today.getMonth() + 1 : m <= 1 ? 12 : m - 1)}
              onIncrement={() => setDateMonth(m => m === null ? today.getMonth() + 1 : m >= 12 ? 1 : m + 1)}
            />
            <DateStepper
              label="Year"
              display={dateYear !== null ? String(dateYear) : "—"}
              onDecrement={() => setDateYear(y => y === null ? today.getFullYear() : Math.max(today.getFullYear(), y - 1))}
              onIncrement={() => setDateYear(y => y === null ? today.getFullYear() : y + 1)}
            />
          </Box>
          {errorNote("moveIn")}
        </FormRow>

        <FormRow id="booking-reason">
          <Typography style={questionStyle("reason")}>4. <span style={{ textDecoration: "underline" }}>What is the reason for the move?</span></Typography>
          <TextField value={reasonForMove} onChange={(e) => setReasonForMove(e.target.value)} multiline rows={2} error={!!errors.reason} />
          {errorNote("reason")}
        </FormRow>

        {/* Lease-holders: role dropdown first, then name / occupation / income on one line */}
        <FormRow id="booking-leaseHolders">
          <Typography style={questionStyle("leaseHolders")}>
            5. <span style={{ textDecoration: "underline" }}>Who will sign the lease?</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              (List all signing tenants and co-signers, if any)
            </span>
          </Typography>
          {(() => {
            // Number each row by counting prior occurrences of its role:
            // Tenant 1 → Co-signer 1 → Tenant 2 → Co-signer 2, etc.
            const counts: Record<string, number> = { tenant: 0, "co-signer": 0 };
            return leaseHolders.map((lh, index) => {
              counts[lh.role] = (counts[lh.role] || 0) + 1;
              const roleLabel = lh.role === "tenant" ? "Tenant" : "Co-signer";
              const numberedLabel = `${roleLabel} ${counts[lh.role]}`;
              return (
            <Box key={index} sx={ANSWER_STACK_SX}>
              <Typography sx={{ fontWeight: 600, fontSize: "0.95rem", lineHeight: 1.3 }}>
                {numberedLabel}
              </Typography>
              <Box sx={{ display: "flex", gap: ANSWER_GAP, alignItems: "center", flexWrap: "wrap" }}>
                {/* Role dropdown — leftmost */}
                <Select
                  size="small"
                  value={lh.role}
                  onChange={(e) => updateLeaseHolder(index, "role", e.target.value)}
                  sx={{ minWidth: 120 }}
                >
                  <MenuItem value="tenant">Tenant</MenuItem>
                  <MenuItem value="co-signer">Co-signer</MenuItem>
                </Select>

                <TextField
                  size="small"
                  placeholder="Full name"
                  value={lh.name}
                  onChange={(e) => updateLeaseHolder(index, "name", e.target.value)}
                  sx={{ flex: 2, minWidth: 110 }}
                />
                <Select
                  size="small"
                  displayEmpty
                  value={lh.occupation}
                  onChange={(e) => updateLeaseHolder(index, "occupation", e.target.value)}
                  renderValue={(v) => v || <span style={{ opacity: 0.65 }}>Occupation</span>}
                  inputProps={{ "aria-label": `${numberedLabel} occupation` }}
                  sx={{ flex: 2, minWidth: 170 }}
                >
                  {OCCUPATIONS.map((o) => <MenuItem key={o} value={o}>{o}</MenuItem>)}
                </Select>
                <Select
                  size="small"
                  displayEmpty
                  value={lh.yearlyIncome}
                  onChange={(e) => updateLeaseHolder(index, "yearlyIncome", e.target.value)}
                  renderValue={(v) => v || <span style={{ opacity: 0.65 }}>Yearly income</span>}
                  inputProps={{ "aria-label": `${numberedLabel} yearly income` }}
                  sx={{ flex: 2, minWidth: 170 }}
                >
                  {lh.yearlyIncome && <MenuItem value=""><em>Not specified</em></MenuItem>}
                  {INCOME_RANGES.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
                </Select>
                {/* Only show remove on entries beyond the first two */}
                {index >= 2 && (
                  <IconButton
                    size="small"
                    aria-label="Remove this lease holder"
                    onClick={() => setLeaseHolders(prev => prev.filter((_, i) => i !== index))}
                    sx={{ color: "text.secondary", flexShrink: 0 }}
                  >
                    <RemoveIcon fontSize="small" />
                  </IconButton>
                )}
              </Box>

              {/* Their own words when the occupation isn't in the list */}
              {lh.occupation === "Other" && (
                <TextField
                  size="small"
                  fullWidth
                  placeholder="Describe the occupation"
                  value={lh.occupationOther}
                  onChange={(e) => updateLeaseHolder(index, "occupationOther", e.target.value)}
                />
              )}

              {/* Link with applicant — shown only when co-signer is selected */}
              {lh.role === "co-signer" && (
                <TextField
                  size="small"
                  fullWidth
                  placeholder="Link with applicant (parent, friend, relative, etc.)"
                  value={lh.linkWithApplicant}
                  onChange={(e) => updateLeaseHolder(index, "linkWithApplicant", e.target.value)}
                />
              )}
            </Box>
              );
            });
          })()}
          <Button
            startIcon={<AddIcon />}
            onClick={() => setLeaseHolders(prev => [...prev, { ...EMPTY_LEASE_HOLDER }])}
            sx={{ textTransform: "none", alignSelf: "flex-start" }}
          >
            Add Tenant or Co-signer
          </Button>
          {errorNote("leaseHolders")}
        </FormRow>

        <FormRow id="booking-animals">
          <Typography style={questionStyle("animals")}>
            6. <span style={{ textDecoration: "underline" }}>Will any animals live in with the occupants?</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              (Add ALL animals that would live in the unit)
            </span>
          </Typography>
          <YesNoChips
            label="Animals"
            value={hasAnimals}
            onChange={(v) => {
              setHasAnimals(v);
              // Clear the animals when the answer is "No" so there can be no conflict.
              if (v === "no") {
                setDogCount(0);
                setCatCount(0);
                setOtherAnimalCount(0);
                setOtherAnimalText("");
              }
            }}
          />
          {hasAnimals === "yes" && (
            <>
              <Box sx={CHIP_ROW_SX}>
                <CountChip label="Dog" count={dogCount} onAdd={() => setDogCount(n => n + 1)} onRemove={() => setDogCount(n => Math.max(0, n - 1))} />
                <CountChip label="Cat" count={catCount} onAdd={() => setCatCount(n => n + 1)} onRemove={() => setCatCount(n => Math.max(0, n - 1))} />
                <CountChip label="Other" count={otherAnimalCount} onAdd={() => setOtherAnimalCount(n => n + 1)} onRemove={() => setOtherAnimalCount(n => Math.max(0, n - 1))} />
              </Box>
              <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                Tap a label to add an animal, tap again to add another, − to remove one.
              </Typography>
              {otherAnimalCount > 0 && (
                <TextField
                  placeholder="Describe other animals"
                  value={otherAnimalText}
                  onChange={(e) => setOtherAnimalText(e.target.value)}
                  error={!!errors.animals && !otherAnimalText.trim()}
                />
              )}
            </>
          )}
          {errorNote("animals")}
        </FormRow>

        <FormRow id="booking-smokers">
          <Typography style={questionStyle("smokers")}>7. <span style={{ textDecoration: "underline" }}>Are any of the occupants smokers?</span></Typography>
          <YesNoChips label="Smokers" value={smokerAny} onChange={setSmokerAny} />
          {errorNote("smokers")}
        </FormRow>

        <FormRow>
          <Typography style={{ color: theme.palette.text.primary, fontWeight: 600 }}>
            8. <span style={{ textDecoration: "underline" }}>Availability and anything else</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              (Preferred dates and times for a visit, any financial help, questions)
            </span>
          </Typography>
          <TextField
            value={additional}
            onChange={(e) => setAdditional(e.target.value)}
            multiline
            rows={4}
            placeholder={"e.g. Weekdays on my lunch break (12 to 1 p.m.) work best.\nMy parents help with the rent."}
          />
        </FormRow>

        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
          <Button type="submit" variant="contained" disabled={sending} sx={{ textTransform: "uppercase" }}>
            {sending ? "SENDING…" : "SEND VISIT REQUEST"}
          </Button>
        </Box>
      </Box>

      {/* Validation + soft-error snackbar */}
      <Snackbar
        open={snack.open}
        autoHideDuration={6000}
        onClose={closeSnack}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity={snack.severity}
          variant="filled"
          onClose={closeSnack}
          sx={{ width: "100%", borderRadius: 2, fontSize: "0.95rem" }}
        >
          {snack.message}
        </Alert>
      </Snackbar>

      {/* Success dialog — opens after a successful submission */}
      {/* Same spacing everywhere: 24 px between the blocks (text, separator, each button). */}
      <Dialog
        open={submitted}
        onClose={() => setSubmitted(false)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="visit-sent-title"
        PaperProps={{ sx: { borderRadius: 3, borderTop: "6px solid", borderColor: "primary.main" } }}
      >
        <DialogContent sx={{ textAlign: "center", px: { xs: 3, sm: 4 }, pt: 4, pb: 4 }}>
          <CheckCircleOutline sx={{ fontSize: 56, color: "primary.main", display: "block", mx: "auto", mb: 1.5 }} />
          <Typography id="visit-sent-title" variant="h5" component="h2" fontWeight={700}>
            Thank you!
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mt: 1.5 }}>
            Your visit request was sent. We'll reply to your email as soon as possible to schedule your visit.
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
            Please keep an eye on your inbox, and your{" "}
            <Box component="strong" sx={{ color: "text.primary" }}>spam</Box> folder just in case.
          </Typography>

          <Box sx={{ mt: 3, pt: 3, borderTop: 1, borderColor: "divider" }}>
            <Typography variant="body2" color="text.secondary">
              Want to hear about other units as they become available?
            </Typography>
            <GetNotifiedButton
              source="booking-confirmation"
              variant="outlined"
              sx={{ mt: 1.5, borderRadius: 999, px: 2.5 }}
            />
          </Box>

          <Button
            variant="contained"
            size="large"
            disableElevation
            onClick={() => {
              setSubmitted(false);
              if (id) navigate(`/listings/${id}`);
              else navigate("/listings");
            }}
            sx={{ mt: 3, textTransform: "uppercase", minWidth: 180 }}
          >
            Back to listing
          </Button>
        </DialogContent>
      </Dialog>
    </BookingContainer>
  );
};

export default Booking;
