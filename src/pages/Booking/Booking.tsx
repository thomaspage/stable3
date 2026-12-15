import Header from "components/Header";
import { useTranslation } from "react-i18next";
import { useState, useMemo, useEffect, FormEvent } from "react";
import {
  Alert,
  AlertColor,
  Avatar,
  Button,
  Chip,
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
import { formatCurrency, formatDateWithOrdinal, unitTitle } from "../../utils";
import { fitTitle, titleBox } from "../../components/unitTitleFit";
import { BookingContainer, FormRow } from "./Booking.styles";
import { useParams, useNavigate } from "react-router-dom";
import ImageCarousel from "../../components/ImageCarousel";
import Map from "../../components/Map";
import { PAGE_TITLES, usePageTitle } from "../../hooks/usePageTitle";
import { track } from "../../analytics";
import NavigateBefore from "@mui/icons-material/NavigateBefore";
import { gql, useQuery } from "@apollo/client";
import { EXTERNAL_URLS } from "../../constants";
import VisitSentDialog from "./VisitSentDialog";
import { DRAFT_PREFIX, loadBookingDraft } from "./bookingDraft";
import i18n from "../../i18n";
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
const SECTION_ORDER = ["contact", "occupants", "moveIn", "reason", "leaseHolders", "animals", "smokers"] as const;
type SectionKey = typeof SECTION_ORDER[number];
type SectionErrors = Partial<Record<SectionKey, string>>;

// Occupant labels: the main ones, then family members (grouped under "Family member").
const MAIN_OCCUPANTS = ["Myself", "Spouse/Partner", "Child", "Friend"];
const FAMILY_OCCUPANTS = ["Mother", "Father", "Brother", "Sister", "Cousin"];

// Phone numbers: a North American number (10 digits, a leading 1 allowed, any spacing,
// dashes, dots or brackets), or an international one written with "+" (8 to 15 digits).
const PHONE_CHARS = /^[+\d\s().-]+$/;
function isValidPhone(value: string) {
  const v = value.trim();
  if (!v || !PHONE_CHARS.test(v) || v.lastIndexOf("+") > 0) return false;
  const digits = v.replace(/\D/g, "");
  if (v.startsWith("+") && !v.startsWith("+1")) return digits.length >= 8 && digits.length <= 15;
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  // Area code and exchange can't start with 0 or 1.
  return local.length === 10 && /^[2-9]\d{2}[2-9]/.test(local);
}
/** "(819) 555 1234" / "+1 819.555.1234" → "819-555-1234"; an international number stays as typed. */
function formatPhone(value: string) {
  const v = value.trim().replace(/\s+/g, " ");
  if (!isValidPhone(v) || (v.startsWith("+") && !v.startsWith("+1"))) return v;
  const local = v.replace(/\D/g, "").slice(-10);
  return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
}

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


const LISTING_QUERY = gql`
  query BookingListing($id: String!, $locale: String) {
    listing(id: $id, locale: $locale) {
      sys { id }
      title(locale: "en") # the address: the same in every language
      rented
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
      <IconButton size="small" onClick={onDecrement} aria-label={i18n.t("booking.previous", { what: label.toLowerCase() })} sx={{ p: { xs: 0, sm: 0.5 } }}>
        <KeyboardArrowLeft fontSize="small" />
      </IconButton>
      <Typography sx={{ minWidth: { xs: 56, sm: 90 }, textAlign: "center", color: "primary.main", fontSize: { xs: "0.9rem", sm: "1rem" } }}>
        {display}
      </Typography>
      <IconButton size="small" onClick={onIncrement} aria-label={i18n.t("booking.next", { what: label.toLowerCase() })} sx={{ p: { xs: 0, sm: 0.5 } }}>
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
      deleteIcon={<RemoveCircleIcon titleAccess={i18n.t("booking.oneLess", { label })} />}
      aria-label={on ? `${label}: ${count}` : i18n.t("booking.add", { label })}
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
          label={v === "yes" ? i18n.t("booking.yes") : i18n.t("booking.no")}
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
  // What the visitor sees for each stored value (the form keeps the English values, so a
  // draft survives switching languages; src/locale → booking.*Names).
  const occupantNames = t("booking.occupantNames", { returnObjects: true }) as Record<string, string>;
  const occupationNames = t("booking.occupationNames", { returnObjects: true }) as Record<string, string>;
  const incomeNames = t("booking.incomeNames", { returnObjects: true }) as Record<string, string>;
  // "February" / "Février" (the month stepper)
  const monthName = (m: number) => {
    const name = new Date(2000, m - 1, 1).toLocaleDateString(language === "fr" ? "fr-CA" : "en-CA", { month: "long" });
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const { id } = useParams();
  const theme = useTheme();

  const occupantTypesList = [
    "Myself", "Spouse/Partner", "Friend", "Child",
    "Mother", "Father", "Brother", "Sister", "Cousin", "Other",
  ];

  // Draft of this form, kept in the browser tab (sessionStorage) while it's being filled in,
  // so nothing is lost on a reload or a Back press. Cleared once the request is sent, and
  // gone when the tab is closed (nothing personal stays on a shared computer). See bookingDraft.ts.
  const draftKey = `${DRAFT_PREFIX}${id}`;
  const [draft] = useState<Record<string, any>>(() => loadBookingDraft(draftKey));

  const [email, setEmail] = useState<string>(draft.email ?? "");
  const [emailTouched, setEmailTouched] = useState(false);
  const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  const [phone, setPhone] = useState<string>(draft.phone ?? "");
  const [phoneTouched, setPhoneTouched] = useState(false);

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
          email, phone, occupantCounts, occupantOtherText, dateDay, dateMonth, dateYear, reasonForMove,
          leaseHolders, hasAnimals, dogCount, catCount, otherAnimalCount, otherAnimalText, smokerAny, additional,
          savedAt: Date.now(),
        })
      );
    } catch {
      // Storage full or blocked (private mode): the form still works, just without a draft.
    }
  }, [
    draftKey, email, phone, occupantCounts, occupantOtherText, dateDay, dateMonth, dateYear, reasonForMove,
    leaseHolders, hasAnimals, dogCount, catCount, otherAnimalCount, otherAnimalText, smokerAny, additional,
  ]);

  const { data: listingData, loading: listingLoading } = useQuery(LISTING_QUERY, {
    variables: { id, locale: language },
    skip: !id,
    errorPolicy: "all",
  });
  usePageTitle(listingData?.listing?.title ? PAGE_TITLES.booking(unitTitle(listingData.listing.title, language)) : null);
  const navigate = useNavigate();

  // Book a Visit for a unit that is rented or gone (an old email's button): same as its page,
  // to the listings page with "Sorry, this unit is no longer available".
  useEffect(() => {
    if (!listingLoading && listingData && (!listingData.listing || listingData.listing.rented)) {
      navigate("/listings", { replace: true, state: { unitGone: listingData.listing ? "rented" : "missing" } });
    }
  }, [listingData, listingLoading, navigate]);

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

  // Test page only (npm start): ?preview=errors marks every missed section in red, without
  // sending anything.
  const previewMode = process.env.NODE_ENV === "development"
    ? new URLSearchParams(window.location.search).get("preview")
    : null;
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot: real visitors never fill this

  // Every check, in the order the questions appear. All problems are found at once so the
  // form can mark every section that needs attention (in red), not just the first one.
  const totalOccupants = Object.values(occupantCounts).reduce((a, b) => a + b, 0);
  const validate = (): SectionErrors => {
    const errors: SectionErrors = {};

    // Contact information: email and phone number. The message under each box says what's
    // wrong with it; this one sums up the section (shown when it's the only one missed).
    const emailOk = isValidEmail(email);
    const phoneOk = isValidPhone(phone);
    if (!emailOk && !phoneOk) errors.contact = t("booking.err.contact");
    else if (!emailOk) errors.contact = email.trim() ? t("common.invalidEmail") : t("booking.err.emailRequired");
    else if (!phoneOk) errors.contact = phone.trim() ? t("booking.err.phoneInvalid") : t("booking.err.phoneRequired");

    if (totalOccupants < 1) {
      errors.occupants = t("booking.err.occupants");
    } else if ((occupantCounts["Other"] || 0) > 0 && !occupantOtherText.trim()) {
      errors.occupants = t("booking.err.occupantsOther");
    }

    if (!allDateSet) {
      errors.moveIn = t("booking.err.moveIn");
    } else {
      // "Today" is fine whatever the time of day.
      const selectedDate = new Date(dateYear!, dateMonth! - 1, dateDay!);
      const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (selectedDate < todayMidnight) errors.moveIn = t("booking.err.moveInPast");
    }

    if (!reasonForMove.trim()) errors.reason = t("booking.err.reason");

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
      errors.leaseHolders = t("booking.err.leaseHolders");
    } else if (startedLeaseHolders.length > completeLeaseHolders.length) {
      errors.leaseHolders = t("booking.err.leaseHoldersEach");
    }

    const totalAnimals = dogCount + catCount + otherAnimalCount;
    if (!hasAnimals) {
      errors.animals = t("booking.err.animals");
    } else if (hasAnimals === "yes" && totalAnimals === 0) {
      errors.animals = t("booking.err.animalsYes");
    } else if (otherAnimalCount > 0 && !otherAnimalText.trim()) {
      errors.animals = t("booking.err.animalsOther");
    }

    if (!smokerAny) errors.smokers = t("booking.err.smokers");

    return errors;
  };

  // Shown once the applicant has tried to send; each section clears as soon as it's fixed.
  const [showErrors, setShowErrors] = useState(previewMode === "errors");
  const errors: SectionErrors = showErrors ? validate() : {};
  // A box's own message: once it's been left (or the form was sent) and it isn't right.
  const emailInvalid = (emailTouched || showErrors) && !isValidEmail(email);
  const phoneInvalid = (phoneTouched || showErrors) && !isValidPhone(phone);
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
      setPhoneTouched(true);
      showSnack("error", missing.length === 1
        ? found[missing[0]]!
        : t("booking.err.many", { count: missing.length }));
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

    // The answers as "label: answer", in one language (src/locale → visitFields and the
    // booking.*Names lists): English for you (your email, the Visit Requests tab, Formbold and
    // the email-app backup), the visitor's language for their own confirmation email.
    const buildFields = (lng: "en" | "fr"): Record<string, string | number> => {
      const tl = i18n.getFixedT(lng);
      const L = (key: string) => tl(`visitFields.${key}`);
      const names = (key: string) => tl(key, { returnObjects: true }) as Record<string, string>;
      const occupantNames = names("booking.occupantNames");
      const occupationNames = names("booking.occupationNames");
      const incomeNames = names("booking.incomeNames");
      const locale = lng === "fr" ? "fr-CA" : "en-CA";
      const moveIn = new Date(dateYear!, dateMonth! - 1, dateDay!).toLocaleDateString(locale, {
        weekday: "long", year: "numeric", month: "long", day: "numeric",
      });
      const submittedAt = new Date().toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

      // Only occupant types that have a count; the "Other" description goes on its line.
      const occupantLines = Object.entries(occupantCounts)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => {
          const name = occupantNames[k] ?? k;
          return k === "Other" && occupantOtherText.trim() ? `  - ${name}: ${v} (${occupantOtherText.trim()})` : `  - ${name}: ${v}`;
        });

      // Animals: only the kinds that are present.
      const animalLines = [
        dogCount > 0 ? `  - ${L("dogs")}: ${dogCount}` : null,
        catCount > 0 ? `  - ${L("cats")}: ${catCount}` : null,
        otherAnimalCount > 0
          ? `  - ${L("otherAnimals")}: ${otherAnimalCount}${otherAnimalText.trim() ? ` (${otherAnimalText.trim()})` : ""}`
          : null,
      ].filter(Boolean);

      // Only lease holders the applicant filled in. Income is optional.
      const leaseHoldersText = leaseHolders
        .filter(lh => lh.name.trim() || lh.occupation)
        .map((lh, i) => {
          const role = lh.role === "co-signer" ? L("coSigner") : L("tenant");
          const parts = [`  ${i + 1}. ${role}: ${lh.name.trim() || L("unnamed")}`];
          if (lh.role === "co-signer" && lh.linkWithApplicant.trim()) {
            parts.push(`     ${L("link")}: ${lh.linkWithApplicant.trim()}`);
          }
          const occupation = lh.occupation === "Other"
            ? `${occupationNames.Other ?? "Other"} (${lh.occupationOther.trim()})`
            : occupationNames[lh.occupation] ?? lh.occupation;
          parts.push(`     ${L("occupation")}: ${occupation || "—"}`);
          if (lh.yearlyIncome) parts.push(`     ${L("income")}: ${incomeNames[lh.yearlyIncome] ?? lh.yearlyIncome}`);
          return parts.join("\n");
        })
        .join("\n\n");

      return {
        [L("listing")]: listingTitle,
        [L("location")]: locationLink || L("noMap"),
        [L("email")]: email,
        [L("phone")]: formatPhone(phone),
        [L("moveIn")]: moveIn,
        [L("reason")]: reasonForMove.trim(),
        [L("totalOccupants")]: totalOccupants,
        [L("occupants")]: "\n" + (occupantLines.length ? occupantLines.join("\n") : `  ${L("none")}`),
        [L("leaseHolders")]: "\n" + leaseHoldersText,
        [L("animals")]: animalLines.length ? "\n" + animalLines.join("\n") : L("noAnimals"),
        [L("smokers")]: smokerAny === "yes" ? L("yes") : L("no"),
        [L("notes")]: additional.trim() || L("none"),
        [L("submittedAt")]: submittedAt,
      };
    };
    const visitorLanguage: "en" | "fr" = language === "fr" ? "fr" : "en";
    const payload = buildFields("en");
    const visitorFields = visitorLanguage === "en" ? payload : buildFields(visitorLanguage);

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
          phone: formatPhone(phone),
          // Shown as the sender of the request email you receive (first tenant's name).
          applicantName: (
            leaseHolders.find((lh) => lh.role === "tenant" && lh.name.trim()) ||
            leaseHolders.find((lh) => lh.name.trim())
          )?.name.trim(),
          moveIn: `${dateYear}-${String(dateMonth).padStart(2, "0")}-${String(dateDay).padStart(2, "0")}`,
          language: visitorLanguage,
          fields: payload, // English: your email and the Visit Requests tab
          visitorFields, // the visitor's language: their confirmation email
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
      showSnack("warning", t("booking.failedFallback"));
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
          // Starts right under the header (it used to be pulled up into it and covered the
          // bottom of the header's buttons).
          // Page-coloured backing 8 px past each side, so the photo cards' drop shadow (which
          // reaches past their edges) doesn't show as a thin border beside the row while they
          // scroll under it.
          "&::before": { content: '""', position: "absolute", left: -8, right: -8, top: 0, bottom: 0, zIndex: -1, bgcolor: "background.default" },
        }}
      >
        <Button
          onClick={() => { if (id) navigate(`/listings/${id}`); else navigate("/listings"); }}
          startIcon={<NavigateBefore sx={{ fontSize: { xs: 24, sm: 28 } }} />}
          sx={{ fontSize: { xs: "0.875rem", sm: "1rem" }, textTransform: "none", ml: "-12px" }}
        >
          {t("booking.back")}
        </Button>
      </Box>

      {/* The page's main heading (h1); looks the same as before. */}
      <Typography variant="h4" component="h1" sx={{ m: "0 0 16px", textAlign: "center" }}>
        {t("booking.heading")}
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
            <Paper elevation={3} sx={{ borderRadius: 3, overflow: "hidden", padding: "12px 16px 14px", display: "flex", flexDirection: "column", gap: 0.75, ...titleBox }}>
              <Typography
                variant="h6"
                fontWeight={700}
                onClick={() => navigate(`/listings/${id}`)}
                sx={{ ...fitTitle(1.25), textAlign: "center", cursor: "pointer", "&:hover": { textDecoration: "underline" } }}
              >
                {unitTitle(listingData.listing.title, language)}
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

            {/* Map: overlay opens Google Maps on click. Phones: a fixed height under the details.
                Side by side: it takes whatever height is left beside the photos, so both columns
                end on the same line (it's drawn in an inner box that fills it, so it never makes
                the column taller; at least 100 px, for narrow tablets in French). */}
            {features && (
              <Box sx={{ borderRadius: 3, overflow: "hidden", position: "relative", height: { xs: 170, sm: "auto" }, minHeight: { sm: 100 }, flex: { xs: "0 0 auto", sm: "1 1 0" } }}>
                <Box sx={{ position: "absolute", inset: 0 }}>
                  <Map features={features} allowMarkerPopups={false} />
                </Box>
                {googleMapsUrl && (
                  <Box
                    component="a"
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t("booking.openMaps")}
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

        <FormRow id="booking-contact">
          <Typography style={questionStyle("contact")}>
            1. <span style={{ textDecoration: "underline" }}>{t("booking.q1")}</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              {t("booking.q1Sub")}
            </span>
          </Typography>
          {/* Email and phone side by side; one under the other on phones (also sideways) and
              narrow windows. Each box says under it what's wrong. */}
          <Box
            sx={{
              display: "flex",
              gap: ANSWER_GAP,
              alignItems: "flex-start",
              "@media (max-width: 899.95px), (max-height: 500px)": { flexDirection: "column", alignItems: "stretch" },
              // The message under a box lines up with the box (no indent), like the other answers.
              "& .MuiFormHelperText-root": { mx: 0 },
            }}
          >
            <TextField
              required
              type="email"
              name="email"
              autoComplete="email"
              placeholder={t("booking.emailPlaceholder")}
              inputProps={{ "aria-label": t("booking.emailLabel") }}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setEmailTouched(true)}
              error={emailInvalid}
              helperText={emailInvalid ? (email.trim() ? t("common.invalidEmail") : t("booking.err.emailRequired")) : undefined}
              sx={{ flex: "3 1 0", minWidth: 0 }}
            />
            <TextField
              required
              type="tel"
              name="phone"
              autoComplete="tel"
              placeholder="555-555-5555"
              inputProps={{ inputMode: "tel", maxLength: 25, "aria-label": t("booking.phoneLabel") }}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => { setPhoneTouched(true); setPhone(p => formatPhone(p)); }}
              error={phoneInvalid}
              helperText={phoneInvalid ? (phone.trim() ? t("booking.err.phoneInvalid") : t("booking.err.phoneRequired")) : undefined}
              sx={{ flex: "2 1 0", minWidth: 0 }}
            />
          </Box>
        </FormRow>

        <FormRow id="booking-occupants">
          <Typography style={questionStyle("occupants")}>
            2. <span style={{ textDecoration: "underline" }}>{t("booking.q2")}</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              {t("booking.q2SubBefore")}<u>{t("booking.q2SubLiving")}</u>{t("booking.q2SubAfter")}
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
                label={occupantNames[type] ?? type}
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
                    label={t("booking.familyMember")}
                    clickable
                    color="primary"
                    variant={familyTotal > 0 ? "filled" : "outlined"}
                    onClick={() => setFamilyOpen(o => !o)}
                    avatar={familyTotal > 0 ? <Avatar>{familyTotal}</Avatar> : undefined}
                    onDelete={() => setFamilyOpen(o => !o)}
                    deleteIcon={familyOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                    aria-expanded={familyOpen}
                    aria-label={`${t("booking.familyMember")}${familyTotal ? `: ${familyTotal}` : ""}, ${familyOpen ? t("booking.hideChoices") : t("booking.showChoices")}`}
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
                      {t("booking.occupantCount", { count: totalOccupants })}{" "}
                    </Box>
                  )}
                  {t("booking.occupantHint")}
                </Typography>
                {(occupantCounts["Other"] || 0) > 0 && (
                  <TextField
                    fullWidth
                    placeholder={t("booking.describeOccupants")}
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
            3. <span style={{ textDecoration: "underline" }}>{t("booking.q3")}</span>{" "}
            {/* No subtitle in French: the question says it all. */}
            {t("booking.q3Sub") && <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>{t("booking.q3Sub")}</span>}
          </Typography>
          <Box sx={{ display: "flex", gap: { xs: 0.5, sm: 3 }, alignItems: "center", flexWrap: "nowrap", justifyContent: { xs: "space-between", sm: "flex-start" } }}>
            <DateStepper
              label={t("booking.day")}
              display={dateDay !== null ? String(dateDay) : "—"}
              onDecrement={() => setDateDay(d => d === null ? today.getDate() : d <= 1 ? maxDay : d - 1)}
              onIncrement={() => setDateDay(d => d === null ? today.getDate() : d >= maxDay ? 1 : d + 1)}
            />
            <DateStepper
              label={t("booking.month")}
              display={dateMonth !== null ? monthName(dateMonth) : "—"}
              onDecrement={() => setDateMonth(m => m === null ? today.getMonth() + 1 : m <= 1 ? 12 : m - 1)}
              onIncrement={() => setDateMonth(m => m === null ? today.getMonth() + 1 : m >= 12 ? 1 : m + 1)}
            />
            <DateStepper
              label={t("booking.year")}
              display={dateYear !== null ? String(dateYear) : "—"}
              onDecrement={() => setDateYear(y => y === null ? today.getFullYear() : Math.max(today.getFullYear(), y - 1))}
              onIncrement={() => setDateYear(y => y === null ? today.getFullYear() : y + 1)}
            />
          </Box>
          {errorNote("moveIn")}
        </FormRow>

        <FormRow id="booking-reason">
          <Typography style={questionStyle("reason")}>4. <span style={{ textDecoration: "underline" }}>{t("booking.q4")}</span></Typography>
          <TextField value={reasonForMove} onChange={(e) => setReasonForMove(e.target.value)} multiline rows={2} error={!!errors.reason} />
          {errorNote("reason")}
        </FormRow>

        {/* Lease-holders: role dropdown first, then name / occupation / income on one line */}
        <FormRow id="booking-leaseHolders">
          <Typography style={questionStyle("leaseHolders")}>
            5. <span style={{ textDecoration: "underline" }}>{t("booking.q5")}</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              {t("booking.q5Sub")}
            </span>
          </Typography>
          {(() => {
            // Number each row by counting prior occurrences of its role:
            // Tenant 1 → Co-signer 1 → Tenant 2 → Co-signer 2, etc.
            const counts: Record<string, number> = { tenant: 0, "co-signer": 0 };
            return leaseHolders.map((lh, index) => {
              counts[lh.role] = (counts[lh.role] || 0) + 1;
              const roleLabel = lh.role === "tenant" ? t("booking.tenant") : t("booking.coSigner");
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
                  <MenuItem value="tenant">{t("booking.tenant")}</MenuItem>
                  <MenuItem value="co-signer">{t("booking.coSigner")}</MenuItem>
                </Select>

                <TextField
                  size="small"
                  placeholder={t("booking.fullName")}
                  value={lh.name}
                  onChange={(e) => updateLeaseHolder(index, "name", e.target.value)}
                  sx={{ flex: 2, minWidth: 110 }}
                />
                <Select
                  size="small"
                  displayEmpty
                  value={lh.occupation}
                  onChange={(e) => updateLeaseHolder(index, "occupation", e.target.value)}
                  renderValue={(v) => (v ? occupationNames[v] ?? v : <span style={{ opacity: 0.65 }}>{t("booking.occupation")}</span>)}
                  inputProps={{ "aria-label": `${numberedLabel} ${t("booking.occupation").toLowerCase()}` }}
                  sx={{ flex: 2, minWidth: 170 }}
                >
                  {OCCUPATIONS.map((o) => <MenuItem key={o} value={o}>{occupationNames[o] ?? o}</MenuItem>)}
                </Select>
                <Select
                  size="small"
                  displayEmpty
                  value={lh.yearlyIncome}
                  onChange={(e) => updateLeaseHolder(index, "yearlyIncome", e.target.value)}
                  renderValue={(v) => (v ? incomeNames[v] ?? v : <span style={{ opacity: 0.65 }}>{t("booking.income")}</span>)}
                  inputProps={{ "aria-label": `${numberedLabel} ${t("booking.income").toLowerCase()}` }}
                  sx={{ flex: 2, minWidth: 170 }}
                >
                  {lh.yearlyIncome && <MenuItem value=""><em>{t("booking.notSpecified")}</em></MenuItem>}
                  {INCOME_RANGES.map((r) => <MenuItem key={r} value={r}>{incomeNames[r] ?? r}</MenuItem>)}
                </Select>
                {/* Only show remove on entries beyond the first two */}
                {index >= 2 && (
                  <IconButton
                    size="small"
                    aria-label={t("booking.removeHolder")}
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
                  placeholder={t("booking.describeOccupation")}
                  value={lh.occupationOther}
                  onChange={(e) => updateLeaseHolder(index, "occupationOther", e.target.value)}
                />
              )}

              {/* Link with applicant — shown only when co-signer is selected */}
              {lh.role === "co-signer" && (
                <TextField
                  size="small"
                  fullWidth
                  placeholder={t("booking.link")}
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
            {t("booking.addHolder")}
          </Button>
          {errorNote("leaseHolders")}
        </FormRow>

        <FormRow id="booking-animals">
          <Typography style={questionStyle("animals")}>
            6. <span style={{ textDecoration: "underline" }}>{t("booking.q6")}</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              {t("booking.q6Sub")}
            </span>
          </Typography>
          <YesNoChips
            label={t("booking.q6")}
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
                <CountChip label={t("booking.dog")} count={dogCount} onAdd={() => setDogCount(n => n + 1)} onRemove={() => setDogCount(n => Math.max(0, n - 1))} />
                <CountChip label={t("booking.cat")} count={catCount} onAdd={() => setCatCount(n => n + 1)} onRemove={() => setCatCount(n => Math.max(0, n - 1))} />
                <CountChip label={t("booking.otherAnimal")} count={otherAnimalCount} onAdd={() => setOtherAnimalCount(n => n + 1)} onRemove={() => setOtherAnimalCount(n => Math.max(0, n - 1))} />
              </Box>
              <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                {t("booking.animalHint")}
              </Typography>
              {otherAnimalCount > 0 && (
                <TextField
                  placeholder={t("booking.describeAnimals")}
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
          <Typography style={questionStyle("smokers")}>7. <span style={{ textDecoration: "underline" }}>{t("booking.q7")}</span></Typography>
          <YesNoChips label={t("booking.q7")} value={smokerAny} onChange={setSmokerAny} />
          {errorNote("smokers")}
        </FormRow>

        <FormRow>
          <Typography style={{ color: theme.palette.text.primary, fontWeight: 600 }}>
            8. <span style={{ textDecoration: "underline" }}>{t("booking.q8")}</span>{" "}
            <span style={{ fontWeight: 400, fontSize: "0.88rem" }}>
              {t("booking.q8Sub")}
            </span>
          </Typography>
          <TextField
            value={additional}
            onChange={(e) => setAdditional(e.target.value)}
            multiline
            rows={4}
            placeholder={t("booking.q8Placeholder")}
          />
        </FormRow>

        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
          <Button type="submit" variant="contained" disabled={sending} sx={{ textTransform: "uppercase" }}>
            {sending ? t("booking.sending") : t("booking.send")}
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

      {/* Success window: opens after a successful submission */}
      <VisitSentDialog
        open={submitted}
        onClose={() => setSubmitted(false)}
        onBack={() => {
          setSubmitted(false);
          if (id) navigate(`/listings/${id}`);
          else navigate("/listings");
        }}
      />
    </BookingContainer>
  );
};

export default Booking;
