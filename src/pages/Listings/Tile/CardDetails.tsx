import { Box, Typography } from "@mui/material";
import { BedOutlined, ShowerOutlined, SpaceDashboardOutlined } from "@mui/icons-material";
import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Description, TileContent, Title } from "./Tile.style";
import { formatCurrency, measureText, unitTitle } from "../../../utils";
import { fitTitle, TITLE_WIDTH_EM } from "../../../components/unitTitleFit";

// The facts line (bedrooms · bathrooms · size · price) stays on one line: at 1 em of text it is
// at most about 19.5 em wide (4-digit size and price, "month" in English), so on narrow cards
// its size follows the card's width like the title. Up to a 420 px wide text area the sizes
// stop at 0.95 rem (facts, highlights) and 1.5 rem (title); on wider cards (big screens) all
// the text grows with the card, in proportion, so nothing wraps differently, until a 440 px
// text area (about a 455 px card): the largest it gets (title ~25 px, facts ~16 px).
const FACTS_WIDTH_EM = 19.5;
const GROW_FROM_PX = 420;
const GROW_UNTIL_PX = 440;
const grow = (rem: number) => (rem * 16) / GROW_FROM_PX; // px of text per px of card width
const largest = (rem: number) => (grow(rem) * GROW_UNTIL_PX).toFixed(1);
const SMALL_TEXT_SIZE = `max(min(0.95rem, calc(100cqw / ${FACTS_WIDTH_EM})), min(${largest(0.95)}px, calc(100cqw * ${grow(0.95).toFixed(4)})))`;
const TITLE_SIZE = `max(min(1.5rem, calc(100cqw / ${TITLE_WIDTH_EM})), min(${largest(1.5)}px, calc(100cqw * ${grow(1.5).toFixed(4)})))`;

/**
 * The text under a unit's photo, the same everywhere it's shown (listings page cards, the
 * "Which unit would you like to visit?" picker): the title on one line, the facts on one line
 * (same icons as the unit's page; the price in bold, its "$" says what it is), then the
 * highlights, exactly as wide as the facts line.
 */
const CardDetails = ({
  title,
  link,
  bedrooms,
  bathrooms,
  squareFootage,
  price,
  description,
  ghostPrice,
}: {
  title?: string;
  /** The title links here (the listings cards); without it, plain text (the whole card is the link). */
  link?: string;
  bedrooms?: number;
  bathrooms?: number;
  squareFootage?: number;
  /** Left out for rented units. */
  price?: number;
  /** Rented units: their price, not shown but used to size the text block, so the highlights
   *  wrap exactly as they would with the price on the facts line. */
  ghostPrice?: number;
  description?: string;
}) => {
  const {
    i18n: { language },
    t,
  } = useTranslation();

  type Fact = { icon?: typeof BedOutlined; text: string; label?: string; bold?: boolean };
  const priceFact = (amount: number): Fact => ({ text: `${formatCurrency({ amount, language })}/${t("common.month")}`, bold: true });
  const baseFacts = [
    bedrooms ? { icon: BedOutlined, text: String(bedrooms), label: `${bedrooms} ${t("common.bed")}` } : null,
    bathrooms ? { icon: ShowerOutlined, text: String(bathrooms), label: `${bathrooms} ${t("common.bath")}` } : null,
    squareFootage ? { icon: SpaceDashboardOutlined, text: `${squareFootage} ${t("common.sqft")}` } : null,
  ].filter(Boolean) as Fact[];
  const facts = price ? [...baseFacts, priceFact(price)] : baseFacts;
  // Rented: the full line (with the price), invisible, only to give the block its width.
  const ghostFacts = !price && ghostPrice ? [...baseFacts, priceFact(ghostPrice)] : null;

  // Highlights: how many lines they take at the facts line's width. One line if they fit;
  // two "full" lines (both stretched to the width) when there's at least 1.6 lines of text;
  // otherwise two balanced, centred lines. Measured again when the card changes size.
  const factsRef = useRef<HTMLDivElement>(null);
  const blockRef = useRef<HTMLDivElement>(null);
  const [descLines, setDescLines] = useState<1 | 2 | "full">(1);
  useEffect(() => {
    const el = factsRef.current;
    const block = blockRef.current;
    if (!el || !block || !description) return;
    const update = () => {
      const cs = getComputedStyle(el);
      const width = block.getBoundingClientRect().width;
      const text = measureText(description, `italic 500 ${cs.fontSize} ${cs.fontFamily}`);
      setDescLines(text <= width ? 1 : text >= width * 1.6 ? "full" : 2);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(block);
    return () => observer.disconnect();
  }, [description, language]);

  const factsLine = (list: Fact[], ghost?: boolean) => (
    <Typography
      ref={ghost ? undefined : factsRef}
      component="div"
      aria-hidden={ghost || undefined}
      sx={{
        gridArea: "1 / 1",
        justifySelf: "center",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        whiteSpace: "nowrap",
        fontSize: SMALL_TEXT_SIZE,
        mt: 0.25,
        // A little air before the highlights.
        mb: "5px",
        ...(ghost && { visibility: "hidden" }),
      }}
    >
      {list.map((f, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <Box component="span" aria-hidden="true" sx={{ mx: "0.45em", color: "text.secondary" }}>
              ·
            </Box>
          )}
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "0.2em", fontWeight: f.bold ? 700 : undefined }}>
            {f.icon && <f.icon sx={{ fontSize: "1.15em", color: "text.secondary" }} />}
            {f.label && !ghost ? (
              <>
                <span aria-hidden="true">{f.text}</span>
                {/* Read by screen readers only. "1px", not 1: in sx, 1 means 100%, which made
                    this invisible box as wide as the card and let phones swipe the page sideways. */}
                <Box component="span" sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" }}>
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
  );

  const titleText = title && (
    <Title color="text" sx={{ ...fitTitle(1.5), fontSize: TITLE_SIZE, ...(link && { "&:hover": { textDecoration: "underline" } }) }}>
      {unitTitle(title, language)}
    </Title>
  );

  return (
    <TileContent>
      {titleText &&
        (link ? (
          <Link to={link} style={{ textDecoration: "none", color: "inherit" }}>
            {titleText}
          </Link>
        ) : (
          titleText
        ))}
      {(facts.length > 0 || description) && (
        // A one-column grid: the facts line (and, for rented units, the invisible full line
        // with the price) in the same first cell, so the block is as wide as the wider of the
        // two; the highlights under them take exactly that width.
        <Box
          ref={blockRef}
          sx={{ width: facts.length ? "fit-content" : "auto", maxWidth: "100%", mx: "auto", display: "grid", gridTemplateColumns: "minmax(0, auto)" }}
        >
          {facts.length > 0 && factsLine(facts)}
          {ghostFacts && factsLine(ghostFacts, true)}
          {description && (
            <Description
              color="text"
              sx={{
                gridArea: "2 / 1",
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
  );
};

export default CardDetails;
