import { Box, Paper, Typography } from "@mui/material";
import ImageCarousel from "../../../components/ImageCarousel";
import {
  AvailabilityBadge,
  Description,
  RentedBadge,
  TileContainer,
  TileContent,
  TileInner,
  Title,
} from "./Tile.style";
import { TileProps } from "./Tile.types";
import { formatCurrency, formatDateWithOrdinal, measureText, unitTitle } from "../../../utils";
import { fitTitle } from "../../../components/unitTitleFit";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { BedOutlined, NoPhotography, PlayArrow, ShowerOutlined, SpaceDashboardOutlined } from "@mui/icons-material";
import { Fragment, useEffect, useRef, useState } from "react";

// The facts line (bedrooms · bathrooms · size · price) stays on one line: at 1 em of text it is
// at most about 19.5 em wide (4-digit size and price, "month" in English), so its size follows
// the card's width like the title, never above 0.95 rem. The highlights use the same size.
const FACTS_WIDTH_EM = 19.5;
const SMALL_TEXT_SIZE = `min(0.95rem, calc(100cqw / ${FACTS_WIDTH_EM}))`;

/**
 * Tile component for displaying a rental listing in grid view
 * Shows images, key details, and availability status
 */
const Tile = ({
  id,
  title,
  description,
  availableDate,
  price,
  bathrooms,
  bedrooms,
  images,
  squareFootage,
  active,
  rented,
  videoTourLink,
  swipeHint,
}: TileProps) => {
  const {
    i18n: { language },
    t,
  } = useTranslation();

  const navigate = useNavigate();

  /**
   * Format the availability date
   * Converts UTC date and shows "Available now" if date has passed
   */
  const today = new Date();
  const date = new Date(availableDate);
  const utcDate = new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
  const formattedDate =
    date < today
      ? t("common.availableNow")
      : formatDateWithOrdinal({ date: utcDate, language });

  // Facts line: bedrooms · bathrooms · size · price.
  const facts = [
    bedrooms ? { icon: BedOutlined, text: String(bedrooms), label: `${bedrooms} ${t("common.bed")}` } : null,
    bathrooms ? { icon: ShowerOutlined, text: String(bathrooms), label: `${bathrooms} ${t("common.bath")}` } : null,
    squareFootage ? { icon: SpaceDashboardOutlined, text: `${squareFootage} ${t("common.sqft")}` } : null,
    !rented && price ? { text: `${formatCurrency({ amount: price, language })}/${t("common.month")}`, bold: true } : null,
  ].filter(Boolean) as { icon?: typeof BedOutlined; text: string; label?: string; bold?: boolean }[];

  // Highlights: how many lines they take at the facts line's width. One line if they fit;
  // two "full" lines (both stretched to the width) when there's at least 1.6 lines of text;
  // otherwise two balanced, centred lines. Measured again when the card changes size.
  const factsRef = useRef<HTMLDivElement>(null);
  const [descLines, setDescLines] = useState<1 | 2 | "full">(1);
  useEffect(() => {
    const el = factsRef.current;
    if (!el || !description) return;
    const update = () => {
      const cs = getComputedStyle(el);
      const width = el.getBoundingClientRect().width;
      const text = measureText(description, `italic 500 ${cs.fontSize} ${cs.fontFamily}`);
      setDescLines(text <= width ? 1 : text >= width * 1.6 ? "full" : 2);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [description, language]);

  // Virtual Visit badge: this far above the photo's bottom edge (px).
  const virtualVisitBottom = 10;

  return (
    <TileContainer $active={active}>
      {rented ? (
        <RentedBadge>{t("common.rented")}</RentedBadge>
      ) : (
        <AvailabilityBadge>{formattedDate}</AvailabilityBadge>
      )}
      <TileInner $rented={rented}>
        <Box
          sx={{
            position: "relative",
            // Parent-level hover triggers the .hover-dim overlay below so the
            // dimming reaction fires whether the user hovers the image OR the
            // Virtual Visit badge — the badge no longer feels like a distinct item.
            "&:hover .hover-dim": { opacity: 1 },
            // Disable Swiper's per-slide :hover::after dimming inside the tile —
            // the wrapper's .hover-dim handles dimming for both image and badge,
            // and stacking both made the picture-hover noticeably darker than badge-hover.
            "& .swiper-slide:hover::after": { backgroundColor: "transparent" },
          }}
        >
          <Link to={`/listings/${id}`}>
            <Paper elevation={3} sx={{ borderRadius: 3, overflow: "hidden" }}>
              {images.length ? (
                <ImageCarousel
                  images={images}
                  onClick={(index) => navigate(`/listings/${id}`)}
                  // No thumbnail row: on the first cards, the photo gives a little slide to the
                  // left and back once it's on screen, to show it swipes.
                  showPreviews={false}
                  swipeHint={swipeHint}
                  // Arrow keys flip the photos of the card under the mouse (or the
                  // first available unit's card). Rented cards don't take part.
                  keyboard={rented ? undefined : "hover"}
                />
              ) : (
                <NoPhotography />
              )}
            </Paper>
          </Link>

          {/* Hover-dim overlay — fades in whenever the parent Box is hovered
              (image area or Virtual Visit badge). pointerEvents: none so it
              doesn't intercept clicks. Opacity matches the prior "stacked" feel
              of the picture-hover so badge-hover and picture-hover look identical. */}
          <Box
            className="hover-dim"
            sx={{
              position: "absolute",
              inset: 0,
              backgroundColor: "rgba(0, 0, 0, 0.2)",
              borderRadius: "12px",
              pointerEvents: "none",
              opacity: 0,
              transition: "opacity 0.15s ease",
              zIndex: 4,
            }}
          />

          {/* Video-tour badge — pill style matching the map popup's badge.
              Only shown when the listing has a YouTube link. */}
          {!rented && videoTourLink && (
            <Box
              onClick={() => navigate(`/listings/${id}`)}
              sx={{
                position: "absolute",
                // On screens that show the carousel preview thumbnails (md
                // and below), the badge sits just above them.
                bottom: virtualVisitBottom,
                right: 10,
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                bgcolor: "rgba(0, 0, 0, 0.65)",
                color: "#fff",
                pl: 0.75,
                pr: 1.25,
                py: 0.5,
                borderRadius: 999,
                cursor: "pointer",
                fontSize: "0.8rem",
                fontWeight: 700,
                letterSpacing: 0.3,
                border: "1.5px solid",
                borderColor: "primary.main",
              }}
            >
              <PlayArrow sx={{ fontSize: 18, color: "primary.main" }} />
              {t("common.virtualVisit")}
            </Box>
          )}
        </Box>

        <TileContent>
          {title && (
            <Link to={`/listings/${id}`} style={{ textDecoration: "none", color: "inherit" }}>
              <Title color="text" sx={{ ...fitTitle(1.5), "&:hover": { textDecoration: "underline" } }}>{unitTitle(title, language)}</Title>
            </Link>
          )}
          {/* Title, then the facts on one line (same icons as the unit's page; the price in
              bold, its "$" says what it is), then the highlights, exactly as wide as the facts
              line: one centred line, or two lines (full width when there's enough text). */}
          {(facts.length > 0 || description) && (
            <Box sx={{ width: facts.length ? "fit-content" : "auto", maxWidth: "100%", mx: "auto", display: "flex", flexDirection: "column", alignItems: "stretch" }}>
              {facts.length > 0 && (
                <Typography
                  ref={factsRef}
                  component="div"
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    whiteSpace: "nowrap",
                    fontSize: SMALL_TEXT_SIZE,
                    mt: 0.25,
                    // A little air before the highlights.
                    mb: "5px",
                  }}
                >
                  {facts.map((f, i) => (
                    <Fragment key={i}>
                      {i > 0 && (
                        <Box component="span" aria-hidden="true" sx={{ mx: "0.45em", color: "text.secondary" }}>
                          ·
                        </Box>
                      )}
                      <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "0.2em", fontWeight: f.bold ? 700 : undefined }}>
                        {f.icon && <f.icon sx={{ fontSize: "1.15em", color: "text.secondary" }} />}
                        {f.label ? (
                          <>
                            <span aria-hidden="true">{f.text}</span>
                            <Box component="span" sx={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
                              {f.label}
                            </Box>
                          </>
                        ) : (
                          f.text
                        )}
                      </Box>
                    </Fragment>
                  ))}
                </Typography>
              )}
              {description && (
                <Description
                  color="text"
                  sx={{
                    // Never wider than the facts line (it sets the block's width).
                    ...(facts.length ? { width: 0, minWidth: "100%" } : {}),
                    fontSize: SMALL_TEXT_SIZE,
                    lineHeight: 1.4,
                    textAlign: "center",
                    ...(descLines === 2 && { textWrap: "balance" }),
                    ...(descLines === "full" && { textWrap: "balance", textAlign: "justify", textAlignLast: "justify" }),
                  }}
                >
                  {description}
                </Description>
              )}
            </Box>
          )}
        </TileContent>
      </TileInner>
    </TileContainer>
  );
};

export default Tile;
