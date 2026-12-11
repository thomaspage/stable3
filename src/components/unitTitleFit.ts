/**
 * Unit titles always fit on one line, at the same size for every unit.
 *
 * The longest title allowed is 34 characters as shown ("459 La Verendrye Est. Unité #2" plus
 * 4): 33 typed in Contentful, plus the "é" of "Unité" in French. Each place that shows a title
 * sizes it so 34 characters fill its width: the font is the place's usual size, made smaller
 * only when its box is too narrow (phones). An unusually wide title would end with "…".
 *
 * Use: put `titleBox` on the element whose width the title may use (it must get its width
 * from the page, not from its text), and `fitTitle(usual size in rem)` on the title itself.
 */

/** A 34-character title in the site's bold font is about 16.4 times as wide as its font size. */
export const TITLE_WIDTH_EM = 16.4;

export const titleBox = { containerType: "inline-size" } as const;

export const fitTitle = (maxRem: number) =>
  ({
    fontSize: `min(${maxRem}rem, calc(100cqw / ${TITLE_WIDTH_EM}))`,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: "100%",
  }) as const;
