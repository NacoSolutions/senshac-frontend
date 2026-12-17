const STORAGE_KEY = 'senshac-about-motion';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
type MotionSubscriber = (isPlaying: boolean) => void;

interface AboutMotionController {
  isPlaying: () => boolean;
  setPlaying: (isPlaying: boolean, explicit?: boolean) => void;
  subscribe: (subscriber: MotionSubscriber) => () => void;
}

declare global {
  interface Window {
    __senshacAboutMotion?: AboutMotionController;
  }
}

const readChoice = (): boolean | null => {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (stored === 'playing') return true;
    if (stored === 'paused') return false;
  } catch {
    // Storage can be disabled; the in-memory preference still works for this page.
  }
  return null;
};

export const getAboutMotion = (): AboutMotionController => {
  if (window.__senshacAboutMotion) return window.__senshacAboutMotion;

  const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
  let explicitChoice = readChoice();
  let playing = explicitChoice ?? !reducedMotion.matches;
  const subscribers = new Set<MotionSubscriber>();

  const renderControls = () => {
    document.querySelectorAll<HTMLButtonElement>('[data-about-motion-toggle]').forEach((button) => {
      const label = playing ? button.dataset.pauseLabel : button.dataset.resumeLabel;
      if (label) {
        button.setAttribute('aria-label', label);
        button.title = label;
      }
      button.querySelector<SVGElement>('[data-motion-pause]')?.toggleAttribute('hidden', !playing);
      button.querySelector<SVGElement>('[data-motion-resume]')?.toggleAttribute('hidden', playing);
      button.dataset.motionState = playing ? 'playing' : 'paused';
    });
  };

  const setPlaying = (next: boolean, explicit = false) => {
    if (explicit) {
      explicitChoice = next;
      try {
        sessionStorage.setItem(STORAGE_KEY, next ? 'playing' : 'paused');
      } catch {
        // Preserve the choice in memory for the rest of this page if storage is unavailable.
      }
    }
    if (playing === next) {
      renderControls();
      return;
    }
    playing = next;
    renderControls();
    subscribers.forEach((subscriber) => subscriber(playing));
  };

  const controller: AboutMotionController = {
    isPlaying: () => playing,
    setPlaying,
    subscribe: (subscriber) => {
      subscribers.add(subscriber);
      subscriber(playing);
      return () => subscribers.delete(subscriber);
    },
  };

  window.__senshacAboutMotion = controller;
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('[data-about-motion-toggle]');
    if (!button) return;
    event.preventDefault();
    setPlaying(!playing, true);
  });
  document.addEventListener('astro:page-load', renderControls);
  reducedMotion.addEventListener('change', (event) => {
    if (explicitChoice !== null) return;
    setPlaying(!(event as MediaQueryListEvent).matches);
  });
  renderControls();
  return controller;
};
