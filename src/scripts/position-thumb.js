// Binds a PositionThumb element: renders a thumb from a 0..1 fraction and turns pointer, touch and keyboard input into
// fractions. The host supplies how a fraction maps to its content (read/write) and what to hold while the visitor drags.
const THUMB_MIN = 32;
const STEP = 0.05;
const PAGE = 0.2;

export function bindPositionThumb(el, { read, write, share, wrap = false, onGrab = () => {}, onRelease = () => {} }) {
  const bar = el.querySelector('.position-thumb__bar');
  let dragging = false;
  let shown = false;
  let lastFraction = 0;

  const geometry = () => {
    const trackW = el.clientWidth;
    const width = Math.min(trackW, Math.max(THUMB_MIN, share() * trackW));
    return { trackW, width };
  };
  const render = (fraction = read()) => {
    const f = Math.min(1, Math.max(0, fraction));
    if (!shown) el.hidden = false; // a hidden element has no width to measure
    const { trackW, width } = geometry();
    const visible = trackW > 0 && share() > 0 && share() < 1.0001 && Number.isFinite(f);
    if (!visible) { el.hidden = true; shown = false; return; }
    shown = true;
    bar.style.width = `${width}px`;
    bar.style.transform = `translateX(${f * (trackW - width)}px)`;
    const now = String(Math.round(f * 100));
    if (el.getAttribute('aria-valuenow') !== now) el.setAttribute('aria-valuenow', now);
    lastFraction = f;
  };
  const fractionAt = (clientX) => {
    const rect = el.getBoundingClientRect();
    const { width } = geometry();
    return Math.min(1, Math.max(0, (clientX - rect.left - width / 2) / Math.max(1, rect.width - width)));
  };

  el.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation(); // never starts a carousel drag or a tap-to-open
    el.setPointerCapture(event.pointerId);
    dragging = true;
    el.dataset.dragging = '';
    onGrab();
    write(fractionAt(event.clientX));
    render(fractionAt(event.clientX));
  });
  el.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const f = fractionAt(event.clientX);
    write(f);
    render(f);
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    delete el.dataset.dragging;
    onRelease();
    // The click that ends a drag must not reach the page's tap handler.
    const swallow = (event) => { event.stopPropagation(); event.preventDefault(); };
    document.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => document.removeEventListener('click', swallow, true), 0);
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
  el.addEventListener('click', (event) => event.stopPropagation());

  el.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let next;
    const move = (delta) => { next = lastFraction + delta; if (wrap) next = ((next % 1) + 1) % 1; };
    switch (event.key) {
      case 'ArrowRight': case 'ArrowUp': move(STEP); break;
      case 'ArrowLeft': case 'ArrowDown': move(-STEP); break;
      case 'PageUp': move(PAGE); break;
      case 'PageDown': move(-PAGE); break;
      case 'Home': next = 0; break;
      case 'End': next = wrap ? 1 - STEP : 1; break;
      default: return;
    }
    event.preventDefault();
    onGrab();
    write(Math.min(1, Math.max(0, next)));
    render(Math.min(1, Math.max(0, next)));
    onRelease();
  });

  return { render, isDragging: () => dragging };
}
