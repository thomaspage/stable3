import { Box, Typography } from "@mui/material";
import { BedOutlined, ShowerOutlined, SpaceDashboardOutlined } from "@mui/icons-material";
import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Description, TileContent, Title } from "./Tile.style";
import { formatCurrency, measureText, unitTitle } from "../../../utils";
import { fitTitle } from "../../../components/unitTitleFit";

// The facts line (bedrooms · bathrooms · size · price) stays on one line: at 1 em of text it is
// at most about 19.5 em wide (4-digit size and price, "month" in English), so its size follows
// the card's width like the title, never above 0.95 rem. The highlights use the same size.
const FACTS_WIDTH_EM = 19.5;
const SMALL_TEXT_SIZE = `min(0.95rem, calc(100cqw / ${FACTS_WIDTH_EM}))`;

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
}: {
  title?: string;
  /** The title links here (the listings cards); without it, plain text (the whole card is the link). */
  link?: string;
  bedrooms?: number;
  bathrooms?: number;
  squareFootage?: number;
  /** Left out for rented units. */
  price?: number;
  description?: string;
}) => {
  const {
    i18n: { language },
    t,
  } = useTranslation();

  const facts = [
    bedrooms ? { icon: BedOutlined, text: String(bedrooms), label: `${bedrooms} ${t("common.bed")}` } : null,
    bathrooms ? { icon: ShowerOutlined, text: String(bathrooms), label: `${bathrooms} ${t("common.bath")}` } : null,
    squareFootage ? { icon: SpaceDashboardOutlined, text: `${squareFootage} ${t("common.sqft")}` } : null,
    price ? { text: `${formatCurrency({ amount: price, language })}/${t("common.month")}`, bold: true } : null,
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

  const titleText = title && (
    <Title color="text" sx={{ ...fitTitle(1.5), ...(link && { "&:hover": { textDecoration: "underline" } }) }}>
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
  );
};

export default CardDetails;
