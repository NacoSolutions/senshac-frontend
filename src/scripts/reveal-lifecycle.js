(() => {
  if (window['__senshacRevealLifecycleBound']) return;
  window['__senshacRevealLifecycleBound'] = true;

  const applyRevealClass = () => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('has-reveal');
    }
  };
  const observeRevealTargets = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    applyRevealClass();
    const targets = [...document.querySelectorAll('main section, .works-index__card, .contact-block__card')]
      .filter((element) => !element.classList.contains('is-revealed'));
    if (!targets.length) return;
    if (!('IntersectionObserver' in window)) {
      targets.forEach((element) => element.classList.add('is-revealed'));
      return;
    }
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -30px 0px' });
    targets.forEach((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.top < vh && rect.bottom > 0) element.classList.add('is-revealed');
      else observer.observe(element);
    });
  };

  applyRevealClass();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observeRevealTargets, { once: true });
  else observeRevealTargets();
  document.addEventListener('astro:after-swap', observeRevealTargets);
  document.addEventListener('astro:page-load', observeRevealTargets);
})();
