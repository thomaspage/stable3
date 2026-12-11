import GetNotifiedButton from "components/GetNotified";
import ContactLink from "components/ContactLink";
import {
  Button,
  Divider,
  Slider,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  ButtonsContainer,
  Capitalized,
  FiltersContainer,
} from "./Filters.style";
import { FiltersProps } from "./Fitlers.types";
import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { PRICE_RANGE } from "../../../constants";

const Filters = ({ filters, setFilters, options, onClose, wide }: FiltersProps) => {
  const { t } = useTranslation();

  // ── Price ── (starts from the price already applied, if any, e.g. the screen-size
  // preview's "No units match" page; otherwise the full range)
  const [prices, setPrices] = useState<[number, number]>([
    filters.priceMin ?? PRICE_RANGE.MIN,
    filters.priceMax ?? PRICE_RANGE.MAX,
  ]);
  const [priceMinInput, setPriceMinInput] = useState(String(filters.priceMin ?? PRICE_RANGE.MIN));
  const [priceMaxInput, setPriceMaxInput] = useState(String(filters.priceMax ?? PRICE_RANGE.MAX));

  // ── Square footage ──
  const [sqft, setSqft] = useState<[number, number]>([
    options.sqftMin,
    options.sqftMax,
  ]);
  const [sqftMinInput, setSqftMinInput] = useState(String(options.sqftMin));
  const [sqftMaxInput, setSqftMaxInput] = useState(String(options.sqftMax));

  // Sync sqft range when real options arrive (useState only captured the
  // initial 0/5000 defaults on first render).
  useEffect(() => {
    if (options.sqftMin === 0 && options.sqftMax === 5000) return;
    setSqft([options.sqftMin, options.sqftMax]);
    setSqftMinInput(String(options.sqftMin));
    setSqftMaxInput(String(options.sqftMax));
  }, [options.sqftMin, options.sqftMax]);

  // ── Toggle filters ──
  const [bedrooms, setBedrooms] = useState<Set<number>>(new Set());
  const [bathrooms, setBathrooms] = useState<Set<number>>(new Set());
  const [cities, setCities] = useState<Set<string>>(new Set());
  const [availableDate, setAvailableDate] = useState<string>("");

  const timeout = useRef<NodeJS.Timeout | null>(null);
  const firstUpdate = useRef(true);

  const toggleSet = <T,>(set: Set<T>, value: T): Set<T> => {
    const next = new Set(set);
    next.has(value) ? next.delete(value) : next.add(value);
    return next;
  };

  // ── Debounced filter sync ──
  useEffect(() => {
    if (timeout.current) clearTimeout(timeout.current);
    if (firstUpdate.current) {
      firstUpdate.current = false;
      return;
    }

    timeout.current = setTimeout(() => {
      setFilters({
        bathroomsIn: bathrooms.size ? Array.from(bathrooms) : undefined,
        bedroomsIn: bedrooms.size ? Array.from(bedrooms) : undefined,
        cityIn: cities.size ? Array.from(cities) : undefined,
        priceMin: prices[0] === PRICE_RANGE.MIN ? undefined : prices[0],
        priceMax: prices[1] === PRICE_RANGE.MAX ? undefined : prices[1],
        sqftMin: sqft[0] === options.sqftMin ? undefined : sqft[0],
        sqftMax: sqft[1] === options.sqftMax ? undefined : sqft[1],
        availableDate: availableDate || undefined,
      });
    }, 1000);
  }, [bedrooms, prices, sqft, bathrooms, cities, availableDate, setFilters, options.sqftMin, options.sqftMax]);

  const resetToDefault = () => {
    setPrices([PRICE_RANGE.MIN, PRICE_RANGE.MAX]);
    setPriceMinInput(String(PRICE_RANGE.MIN));
    setPriceMaxInput(String(PRICE_RANGE.MAX));
    setSqft([options.sqftMin, options.sqftMax]);
    setSqftMinInput(String(options.sqftMin));
    setSqftMaxInput(String(options.sqftMax));
    setBedrooms(new Set());
    setBathrooms(new Set());
    setCities(new Set());
    setAvailableDate("");
    setFilters({});
  };

  // ── Input-box commit (on blur) ──
  const commitPriceInputs = () => {
    let min = parseInt(priceMinInput) || PRICE_RANGE.MIN;
    let max = parseInt(priceMaxInput) || PRICE_RANGE.MAX;
    min = Math.max(PRICE_RANGE.MIN, Math.min(min, PRICE_RANGE.MAX));
    max = Math.max(PRICE_RANGE.MIN, Math.min(max, PRICE_RANGE.MAX));
    if (min > max) [min, max] = [max, min];
    setPrices([min, max]);
    setPriceMinInput(String(min));
    setPriceMaxInput(String(max));
  };

  const commitSqftInputs = () => {
    let min = parseInt(sqftMinInput) || options.sqftMin;
    let max = parseInt(sqftMaxInput) || options.sqftMax;
    min = Math.max(options.sqftMin, Math.min(min, options.sqftMax));
    max = Math.max(options.sqftMin, Math.min(max, options.sqftMax));
    if (min > max) [min, max] = [max, min];
    setSqft([min, max]);
    setSqftMinInput(String(min));
    setSqftMaxInput(String(max));
  };

  // Toggle button styles: unselected uses regular text color (not orange),
  // selected keeps the contained primary fill.
  const toggleSx = {
    minWidth: "unset",
    fontWeight: 600,
    fontSize: "0.95rem",
    color: "text.primary",
    borderColor: "divider",
  };
  const toggleSelectedSx = {
    minWidth: "unset",
    fontWeight: 600,
    fontSize: "0.95rem",
  };

  /**
   * A bedroom/bathroom choice no available unit has: greyed out, not clickable, and a
   * hover message explains why. Returns null when the choice is available.
   */
  const unavailableChoice = (value: number, unavailable: boolean, reason: string) =>
    unavailable ? (
      <Tooltip key={value} title={reason} arrow>
        {/* span: disabled buttons don't fire hover events themselves */}
        <span style={{ display: "inline-flex", cursor: "not-allowed" }}>
          <Button variant="outlined" disabled sx={{ ...toggleSx, color: undefined, width: "100%" }}>
            {value}
          </Button>
        </span>
      </Tooltip>
    ) : null;

  const rangeBoxSx = (active: boolean) => ({
    flex: 1,
    "& .MuiOutlinedInput-root": {
      borderRadius: "10px",
      ...(active && {
        backgroundColor: "primary.main",
        "& fieldset": { borderColor: "primary.main" },
        "&:hover fieldset": { borderColor: "primary.dark" },
      }),
    },
    "& .MuiOutlinedInput-input": {
      textAlign: "center",
      padding: "10px 8px",
      fontWeight: 600,
      fontSize: "0.95rem",
      ...(active && { color: "#fff" }),
    },
    ...(active && {
      "& .MuiTypography-root": { color: "rgba(255,255,255,0.85)" },
    }),
  });

  // Phones held sideways (wide): everything on one screen, so less space between sections.
  const sectionTitle = (text: string, first?: boolean) => (
    <Capitalized style={wide ? { paddingTop: first ? 0 : 10 } : undefined}>{text}</Capitalized>
  );
  const sliderPadding = wide ? "6px 12px 0" : "16px 12px 4px";

  const ranges = (
    <>
      {/* ── PRICE ── */}
      {sectionTitle(t("common.monthlyRent"), true)}
      <div style={{ padding: sliderPadding }}>
        <Slider
          value={prices}
          valueLabelDisplay="off"
          step={10}
          onChange={(_e, v) => {
            const [min, max] = v as [number, number];
            setPrices([min, max]);
            setPriceMinInput(String(min));
            setPriceMaxInput(String(max));
          }}
          min={PRICE_RANGE.MIN}
          max={PRICE_RANGE.MAX}
        />
      </div>
      <div style={{ display: "flex", gap: 10, paddingBottom: 8 }}>
        <div style={{ flex: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ pl: 0.5 }}>{t("filters.min")}</Typography>
          <TextField
            size="small"
            value={priceMinInput}
            onChange={(e) => setPriceMinInput(e.target.value)}
            onBlur={commitPriceInputs}
            InputProps={{ endAdornment: <Typography variant="caption" color="text.secondary">{wide ? "$" : t("filters.perMonth")}</Typography> }}
            sx={rangeBoxSx(prices[0] !== PRICE_RANGE.MIN)}
            fullWidth
          />
        </div>
        <div style={{ flex: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ pl: 0.5 }}>{t("filters.max")}</Typography>
          <TextField
            size="small"
            value={priceMaxInput}
            onChange={(e) => setPriceMaxInput(e.target.value)}
            onBlur={commitPriceInputs}
            InputProps={{ endAdornment: <Typography variant="caption" color="text.secondary">{wide ? "$" : t("filters.perMonth")}</Typography> }}
            sx={rangeBoxSx(prices[1] !== PRICE_RANGE.MAX)}
            fullWidth
          />
        </div>
      </div>

      {/* ── SQUARE FOOTAGE ── */}
      {options.sqftMax > options.sqftMin && (
        <>
          {sectionTitle(t("filters.size"))}
          <div style={{ padding: sliderPadding }}>
            <Slider
              value={sqft}
              valueLabelDisplay="off"
              step={10}
              onChange={(_e, v) => {
                const [min, max] = v as [number, number];
                setSqft([min, max]);
                setSqftMinInput(String(min));
                setSqftMaxInput(String(max));
              }}
              min={options.sqftMin}
              max={options.sqftMax}
            />
          </div>
          <div style={{ display: "flex", gap: 10, paddingBottom: 8 }}>
            <div style={{ flex: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ pl: 0.5 }}>{t("filters.min")}</Typography>
              <TextField
                size="small"
                value={sqftMinInput}
                onChange={(e) => setSqftMinInput(e.target.value)}
                onBlur={commitSqftInputs}
                InputProps={{ endAdornment: <Typography variant="caption" color="text.secondary">{t("common.sqft")}</Typography> }}
                sx={rangeBoxSx(sqft[0] !== options.sqftMin)}
                fullWidth
              />
            </div>
            <div style={{ flex: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ pl: 0.5 }}>{t("filters.max")}</Typography>
              <TextField
                size="small"
                value={sqftMaxInput}
                onChange={(e) => setSqftMaxInput(e.target.value)}
                onBlur={commitSqftInputs}
                InputProps={{ endAdornment: <Typography variant="caption" color="text.secondary">{t("common.sqft")}</Typography> }}
                sx={rangeBoxSx(sqft[1] !== options.sqftMax)}
                fullWidth
              />
            </div>
          </div>
        </>
      )}

    </>
  );

  const choices = (
    <>
      {/* ── CITY / REGION ── */}
      {options.cities.length > 1 && (
        <>
          {sectionTitle(t("filters.city"), wide)}
          <ButtonsContainer>
            {options.cities.map((city) => (
              <Button
                key={city}
                variant={cities.has(city) ? "contained" : "outlined"}
                onClick={() => setCities(toggleSet(cities, city))}
                sx={cities.has(city) ? toggleSelectedSx : toggleSx}
              >
                {city}
              </Button>
            ))}
          </ButtonsContainer>
        </>
      )}

      {/* ── BEDROOMS ── */}
      {options.bedrooms.length > 0 && (
        <>
          {sectionTitle(t("common.bedrooms"), wide && options.cities.length < 2)}
          <ButtonsContainer>
            {options.bedrooms.map((bedroom) =>
              unavailableChoice(
                bedroom,
                !options.bedroomsAvailable.includes(bedroom),
                t("filters.noBedroom", { count: bedroom })
              ) || (
                <Button
                  key={bedroom}
                  variant={bedrooms.has(bedroom) ? "contained" : "outlined"}
                  onClick={() => setBedrooms(toggleSet(bedrooms, bedroom))}
                  sx={bedrooms.has(bedroom) ? toggleSelectedSx : toggleSx}
                >
                  {bedroom}
                </Button>
              )
            )}
          </ButtonsContainer>
        </>
      )}

      {/* ── BATHROOMS ── */}
      {options.bathrooms.length > 0 && (
        <>
          {sectionTitle(t("common.bathrooms"))}
          <ButtonsContainer>
            {options.bathrooms.map((bathroom) =>
              unavailableChoice(
                bathroom,
                !options.bathroomsAvailable.includes(bathroom),
                t("filters.noBathroom", { count: bathroom })
              ) || (
                <Button
                  key={bathroom}
                  variant={bathrooms.has(bathroom) ? "contained" : "outlined"}
                  onClick={() => setBathrooms(toggleSet(bathrooms, bathroom))}
                  sx={bathrooms.has(bathroom) ? toggleSelectedSx : toggleSx}
                >
                  {bathroom}
                </Button>
              )
            )}
          </ButtonsContainer>
        </>
      )}

    </>
  );

  const actions = (
      /* ── SEARCH + RESET ── */
      // Sideways: room above for the panel's X (top right corner).
      <div style={{ padding: wide ? "0" : 12, paddingTop: wide ? 52 : 26, display: "flex", flexDirection: "column", gap: 10 }}>
        {onClose && (
          <Button
            variant="contained"
            color="primary"
            size="large"
            disableElevation
            fullWidth
            onClick={onClose}
            sx={{ height: wide ? 44 : 48, fontSize: wide ? "0.9rem" : "1rem", padding: wide ? "8px 10px" : "10px 24px", whiteSpace: wide ? "nowrap" : undefined, boxSizing: "border-box", border: "1px solid transparent" }}
          >
            {t("filters.search")}
          </Button>
        )}
        <Button
          variant="outlined"
          size="large"
          fullWidth
          onClick={resetToDefault}
          sx={{ height: wide ? 44 : 48, fontSize: wide ? "0.9rem" : "1rem", padding: wide ? "8px 10px" : "10px 24px", whiteSpace: wide ? "nowrap" : undefined, boxSizing: "border-box" }}
        >
          {t("filters.reset")}
        </Button>

        {/* For visitors who don't find the unit they're looking for. */}
        <Divider sx={{ mt: wide ? 0.5 : 1.5, mb: 0.5 }} />
        <Typography color="text.secondary" sx={{ textAlign: "center" }}>
          {t("filters.cantFind")}
        </Typography>
        {/* Side action: orange outline, pill shape, icon (every filters panel: side panel,
            phones upright and sideways). Short label: "Get Notified" / "Créer une alerte". */}
        <GetNotifiedButton
          source="filters-panel"
          variant="outlined"
          sx={{ alignSelf: "center", borderRadius: 999, px: 2.5 }}
        />
        {/* Or write to us: a quiet text link under it. */}
        <ContactLink source="filters panel" sx={{ alignSelf: "center" }} />
      </div>
  );

  // Phones held sideways: the whole screen, in three columns (rent and size | area, bedrooms,
  // bathrooms | Search, Reset, Get notified), so it all fits without scrolling.
  if (wide) {
    return (
      <FiltersContainer
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.1fr) minmax(180px, 0.75fr)",
          columnGap: 20,
          alignItems: "start",
        }}
      >
        <div>{ranges}</div>
        <div>{choices}</div>
        <div>{actions}</div>
      </FiltersContainer>
    );
  }

  return (
    <FiltersContainer>
      {ranges}
      {choices}
      {actions}
    </FiltersContainer>
  );
};

export default Filters;
