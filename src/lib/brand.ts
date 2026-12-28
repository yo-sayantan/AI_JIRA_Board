/**
 * The board's own gradient — "flow": a sweep through the board's three most vivid lanes, In Progress blue → In Review
 * purple → Up next pink (`columns.ts`: `#2f86ff`, `#b05cff`, `#ec4899`). They are the lane hues that stay saturated with a
 * white label on top — a green or teal dark enough for a white label goes muddy — so the primary buttons can pop and still
 * read. It replaces the stock dusty-indigo → blue every primary surface used to carry; the logo, the primary buttons and
 * the empty and error screens now share the lane palette every card, pill and lane tint is already built from.
 *
 *  • `FLOW` carries text: each stop is its lane colour with only the OKLCH lightness lowered, so a white label clears
 *    4.79:1 on every stop (AA). Buttons with words use it.
 *  • `FLOW_GLYPH` is the lanes' own colours, for icon-only tiles (the logo, an empty screen's mark): a white glyph needs
 *    3:1 there (3.5–3.6:1).
 *  • `FLOW_GLOW` is the pop: a two-colour glow (blue left, pink right) and a 1px top light — the glass kind of depth
 *    (docs/AGENTS.md), never a bevel, and never a sheen laid over the label (a 10% white wash drops it under 4.5:1).
 *  • Buttons wear it through the `.jb-flow-btn` class (styles/index.css), which also cross-fades `FLOW_HOVER` in on hover.
 * Solid fills: the same in light and dark (a white label on a solid fill needs no lift — docs/AGENTS.md, dark mode).
 */
export const FLOW_STOPS = { from: '#106ee5', mid: '#9b44e7', to: '#d12b83' } as const
/** Hover: the button warms into the gradient's purple → pink end (still AA, 4.57:1) — a change of colour you can see,
 *  where a brightness step alone would be too small to notice under the AA ceiling. */
export const FLOW_HOVER_STOPS = { from: '#9e48eb', to: '#d53086' } as const
export const FLOW_GLYPH_STOPS = { from: '#2f86ff', mid: '#b05cff', to: '#ec4899' } as const

export const FLOW = `linear-gradient(135deg, ${FLOW_STOPS.from}, ${FLOW_STOPS.mid}, ${FLOW_STOPS.to})`
export const FLOW_HOVER = `linear-gradient(135deg, ${FLOW_HOVER_STOPS.from}, ${FLOW_HOVER_STOPS.to})`
export const FLOW_GLYPH = `linear-gradient(135deg, ${FLOW_GLYPH_STOPS.from}, ${FLOW_GLYPH_STOPS.mid}, ${FLOW_GLYPH_STOPS.to})`
/** The glow's middle colour (the violet), for a single-colour glow such as the logo tile's. */
export const FLOW_SHADOW = 'rgba(155, 68, 231, 0.55)'
/** A flow button's depth: a two-colour glow — the blue end spills left, the pink end right, so the light matches the fill —
 *  plus a 1px top light. Hover deepens both glows. */
export const FLOW_GLOW =
  '-6px 8px 20px -10px rgba(47, 134, 255, 0.6), 6px 8px 20px -10px rgba(236, 72, 153, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.3)'
export const FLOW_GLOW_HOVER =
  '-7px 10px 26px -10px rgba(47, 134, 255, 0.8), 7px 10px 26px -10px rgba(236, 72, 153, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.35)'

/** Shipped's own fill for an icon-only control (the archive rebuild): the Done lane green, deepened to 3:1 for a white icon. */
export const SHIPPED_GLYPH = 'linear-gradient(135deg, #00a551, #008540)'
export const SHIPPED_SHADOW = 'rgba(0, 133, 64, 0.55)'
