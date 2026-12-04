// Progressive navigation keeps the one chrome canvas alive between public pages.
const pages = new Set(['/', '/purpose', '/projects', '/involved']);
const cache = new Map();
const positions = new Map();
let currentEntry = history.state?.evfEntry || crypto.randomUUID();
let renderedPath = location.pathname;
let renderedSearch = location.search;
let currentHref = location.href;
let sequence = 0;
let controller;
let saveTimer;
let stageAnimation;
let contentAnimation;
let navigating = false;

const positionKey = (entry = currentEntry, href = currentHref) => `${entry}|${href}`;
const scrollState = () => ({ ...(history.state || {}), evfEntry: currentEntry, evfScroll: [scrollX, scrollY] });
const saveScroll = () => {
  clearTimeout(saveTimer);
  if (!navigating && currentHref === location.href) history.replaceState(scrollState(), '');
};
const active = () => pages.has(renderedPath) && document.querySelector('[data-metal-stage]');
if (active()) {
  history.scrollRestoration = 'manual';
  history.replaceState(scrollState(), '');
}

function readPage(html) {
  const source = new DOMParser().parseFromString(html, 'text/html');
  const selectors = ['.site-header', '.mobile-menu', '[data-metal-stage]', 'main', '.site-footer'];
  if (!source.body.classList.contains('metal-story') || selectors.some(selector => !source.querySelector(selector))) {
    throw new Error('Incomplete page');
  }
  return source;
}

async function loadPage(url, signal) {
  const key = url.pathname + url.search;
  if (cache.has(key)) return readPage(cache.get(key));
  const response = await fetch(key, { signal, credentials: 'same-origin', headers: { Accept: 'text/html' } });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('Page unavailable');
  const html = await response.text();
  const source = readPage(html);
  cache.set(key, html);
  return source;
}

function updateHead(source) {
  document.title = source.title;
  for (const selector of ['meta[name="description"]', 'meta[name="theme-color"]', 'link[rel="canonical"]',
    'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:url"]']) {
    const incoming = source.querySelector(selector);
    const current = document.head.querySelector(selector);
    if (incoming && current) current.replaceWith(document.importNode(incoming, true));
  }
}

function restoreScroll(url, state) {
  if (state?.evfScroll) {
    scrollTo({ left: state.evfScroll[0], top: state.evfScroll[1], behavior: 'instant' });
    return;
  }
  let target;
  try { target = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1))); } catch (_) { /* Invalid hash stays at the opening. */ }
  if (target) target.scrollIntoView({ block: 'start', behavior: 'instant' });
  else scrollTo({ top: 0, left: 0, behavior: 'instant' });
}

async function navigate(url, { pop = false, state = null } = {}) {
  const navigation = ++sequence;
  controller?.abort();
  controller = new AbortController();
  clearTimeout(saveTimer);
  dispatchEvent(new CustomEvent('evf-close-menu'));
  navigating = true;
  try {
    const source = await loadPage(url, controller.signal);
    if (navigation !== sequence) return;
    const stage = document.querySelector('[data-metal-stage]');
    const incomingStage = source.querySelector('[data-metal-stage]');
    const before = stage.getBoundingClientRect();
    stageAnimation?.cancel();
    contentAnimation?.cancel();

    currentEntry = pop && state?.evfEntry || crypto.randomUUID();
    if (!pop) history.pushState({ evfEntry: currentEntry, evfScroll: null }, '', url);
    else history.replaceState({ ...state, evfEntry: currentEntry }, '');
    currentHref = location.href;
    renderedPath = url.pathname;
    renderedSearch = url.search;
    document.body.className = source.body.className;
    delete document.body.dataset.metalTheme;
    stage.inert = false;
    stage.className = incomingStage.className;
    for (const name of ['data-metal-backdrop', 'data-liquid-backdrop', 'aria-hidden', 'aria-label']) {
      if (incomingStage.hasAttribute(name)) stage.setAttribute(name, incomingStage.getAttribute(name));
      else stage.removeAttribute(name);
    }
    if (!stage.querySelector('.metal-caption') && incomingStage.querySelector('.metal-caption')) {
      stage.append(document.importNode(incomingStage.querySelector('.metal-caption'), true));
    }
    for (const selector of ['.site-header', '.mobile-menu', 'main', '.site-footer']) {
      document.querySelector(selector).replaceWith(document.importNode(source.querySelector(selector), true));
    }
    updateHead(source);
    const main = document.querySelector('main');
    main.focus({ preventScroll: true });
    restoreScroll(url, pop ? state : null);
    dispatchEvent(new CustomEvent('evf-page-change', { detail: { pathname: url.pathname } }));

    const motion = window.evfMotionEnabled !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (motion && stage.animate) {
      const after = stage.getBoundingClientRect();
      const box = rect => ({ left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, right: 'auto', bottom: 'auto' });
      stageAnimation = stage.animate([box(before), box(after)], { duration: 1250, easing: 'cubic-bezier(.22,.7,.22,1)' });
      contentAnimation = main.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 650, easing: 'ease-out' });
    }
    navigating = false;
    if (!pop) history.replaceState(scrollState(), '');
  } catch (error) {
    if (navigation !== sequence || error.name === 'AbortError') return;
    navigating = false;
    location.assign(url.href);
  }
}

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !active()) return;
  const link = event.target.closest?.('a[href]');
  if (!link || link.hasAttribute('download') || link.target && link.target !== '_self') return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || !pages.has(url.pathname) || url.search !== location.search) return;
  if (url.pathname === renderedPath && url.search === renderedSearch) return;
  event.preventDefault();
  saveScroll();
  navigate(url);
});

addEventListener('popstate', event => {
  if (!active() || !pages.has(location.pathname)) return;
  clearTimeout(saveTimer);
  const url = new URL(location.href);
  const saved = event.state?.evfEntry && positions.get(positionKey(event.state.evfEntry, url.href));
  const state = saved ? { ...event.state, evfScroll: saved } : event.state;
  if (url.pathname === renderedPath && url.search === renderedSearch) {
    ++sequence;
    controller?.abort();
    navigating = false;
    currentEntry = state?.evfEntry || crypto.randomUUID();
    currentHref = location.href;
    restoreScroll(url, state);
    history.replaceState({ ...state, evfEntry: currentEntry }, '');
    return;
  }
  navigate(url, { pop: true, state });
});
addEventListener('hashchange', () => { currentHref = location.href; });
addEventListener('scroll', () => {
  if (!navigating && currentHref === location.href) positions.set(positionKey(), [scrollX, scrollY]);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveScroll, 100);
}, { passive: true });
addEventListener('pagehide', saveScroll);
addEventListener('evf-motion-change', event => {
  if (!event.detail.enabled) { stageAnimation?.cancel(); contentAnimation?.cancel(); }
});
