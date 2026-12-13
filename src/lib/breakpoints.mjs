// Canonical viewport breakpoints (CSS px). CSS media queries cannot read JS values, so the
// literals in src/styles and src/components mirror this scale; keep them in step when adding one.
export const BREAKPOINTS = {
  xxs: 360, // footer bottom row stacks
  xs: 374, // header nav tightens
  sm: 640, // compact: footer grid, legal card, not-found shell, photo mobile position
  md: 768, // tablet and up: editorial 12-column grid, contact/consultation two-column rows
  header: 900, // header collapses to two rows
  lg: 1024, // grid picks three columns
  xl: 1200, // content image reaches full column width
};

export const minWidth = (bp) => `(min-width: ${bp}px)`;
export const maxWidth = (bp) => `(max-width: ${bp - 1}px)`;
