(() => {
  const params = new URLSearchParams(location.search);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const thumbnail = params.has('thumb');
  const motionStyle = document.createElement('style');
  motionStyle.textContent = 'html[data-motion="off"] *,html[data-motion="off"] *::before,html[data-motion="off"] *::after{animation-play-state:paused!important;transition:none!important;scroll-behavior:auto!important} :focus-visible{outline:3px solid currentColor;outline-offset:6px}';
  document.head.append(motionStyle);
  function setMotion(enabled, fromParent = false) {
    const next = Boolean(enabled) && !thumbnail;
    window.evfMotionEnabled = next;
    document.documentElement.dataset.motion = next ? 'on' : 'off';
    document.querySelectorAll('svg').forEach(svg => {
      if (next && svg.unpauseAnimations) svg.unpauseAnimations();
      if (!next && svg.pauseAnimations) svg.pauseAnimations();
    });
    dispatchEvent(new CustomEvent('evf-motion-change', {detail:{enabled:next}}));
    if (!fromParent && parent !== window && !thumbnail) parent.postMessage({type:'evf-motion-state',enabled:next},'*');
  }
  window.evfSetMotion = enabled => setMotion(enabled);
  setMotion(!reducedMotion.matches, true);
  reducedMotion.addEventListener('change', e => setMotion(!e.matches));
  addEventListener('keydown', e => {
    if (parent === window || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Escape') {
      e.preventDefault();
      parent.postMessage({type:'evf-key',key:e.key},'*');
    }
  });
  addEventListener('message', e => {
    if (e.source !== parent || !e.data || e.data.type !== 'evf-motion') return;
    setMotion(e.data.enabled, true);
  });
})();
