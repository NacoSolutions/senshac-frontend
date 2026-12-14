// Maps a plain vertical wheel to horizontal travel for viewport-fit strips (home carousel, project story).
// Returns pixels to move the strip forward (positive = towards later content), or 0 to leave the wheel to the browser.
// Native behavior is kept for: zoom/modified wheels, horizontal-dominant deltas (trackpads, Shift+wheel are handled by callers),
// pages whose document really scrolls vertically (short or zoomed screens), open dialogs, and scrollable or interactive targets.
const LINE_PX = 16;
const interactive = 'input, textarea, select, [contenteditable], [role="menu"], [role="listbox"]';

export function verticalWheelToHorizontal(event, boundary) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return 0;
  const { deltaX, deltaY } = event;
  if (!deltaY || Math.abs(deltaY) <= Math.abs(deltaX)) return 0; // dominant axis only: no double counting
  const root = document.scrollingElement;
  if (!root || root.scrollHeight > root.clientHeight + 1) return 0;
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return 0;
  for (let el = event.target; el instanceof Element; el = el.parentElement) {
    if (el.matches(interactive)) return 0;
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) return 0;
    if (el === boundary) break;
  }
  const unit = event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? window.innerHeight : 1;
  return deltaY * unit;
}
