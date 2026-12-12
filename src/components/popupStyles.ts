/**
 * One look for every pop-up (Get Notified, Share, the visit "Thank you!" window, the unit
 * picker) and the floating "no units available" card, so they all match:
 *
 * - Buttons: MUI's large size (42 px tall, 15 px text) and pill-shaped, whether filled,
 *   outlined or a text link. Use size="large" with POPUP_BUTTON_SX.
 * - Titles: 24 px bold, lines balanced. A title level with the back arrow or the close X
 *   (top corners: 40 px buttons, 8 px from the edges) keeps 56 px free on both sides, so it
 *   never runs into them; on the smallest phones (under 360 px) it goes just below them
 *   instead, full width, rather than three short lines between them.
 * - Window: orange top edge, rounded corners, 16 px from the screen's sides on phones (32 px
 *   from tablets up), so the text and buttons get room on small screens.
 */

// Smallest phones (under 360 px): slightly narrower sides, so the longest label
// (« Envoyer à quelqu'un d'autre ») stays on one line and every button keeps the same height.
export const POPUP_BUTTON_SX = { borderRadius: 999, px: 3, "@media (max-width: 359.95px)": { px: 2 } } as const;

export const POPUP_TITLE_SX = {
  textAlign: "center",
  fontSize: "1.5rem",
  fontWeight: 700,
  lineHeight: 1.3,
  textWrap: "balance",
} as const;

/** For a title at the top of a pop-up, level with its back arrow and/or close X. */
export const POPUP_TITLE_BESIDE_BUTTONS_SX = {
  ...POPUP_TITLE_SX,
  px: 7,
  "@media (max-width: 359.95px)": { px: 3, pt: 6.5 },
} as const;

export const POPUP_PAPER_SX = {
  borderRadius: 3,
  borderTop: "6px solid",
  borderColor: "primary.main",
  mx: { xs: 2, sm: 4 },
  width: { xs: "calc(100% - 32px)", sm: "calc(100% - 64px)" },
} as const;
