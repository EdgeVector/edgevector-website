// PostHog analytics for the Edge Vector public website (www.edgevector.org).
//
// Shares PostHog project 310814 (US Cloud, write-only project token) with
// thelastdb.com so cross-site journeys stitch into one funnel. Requests proxy
// through the site's first-party `/ingest` Vercel rewrite by default
// (overridable via VITE_POSTHOG_HOST) while honoring browser Do-Not-Track.
import posthog from 'posthog-js';

const POSTHOG_KEY =
  import.meta.env.VITE_POSTHOG_KEY || 'phc_gMzYLqfT6baay4Ve4q00PVRcCy4xUv3pCsQjreIt5aS';
const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST || '/ingest';
const POSTHOG_UI_HOST = 'https://us.posthog.com';
const PROD_HOSTS = new Set(['www.edgevector.org', 'edgevector.org']);
const LASTDB_HOSTS = new Set(['thelastdb.com', 'www.thelastdb.com']);

let initialized = false;
let sectionObserver = null;

// Respect the browser's Do-Not-Track signal. A full consent banner is out of
// scope (follow-up: EU/GDPR opt-in); default-on / opt-out matches the org
// telemetry posture, but DNT users are never tracked.
function doNotTrackEnabled() {
  if (typeof navigator === 'undefined' && typeof window === 'undefined') return false;
  const dnt =
    (typeof navigator !== 'undefined' && (navigator.doNotTrack || navigator.msDoNotTrack)) ||
    (typeof window !== 'undefined' && window.doNotTrack);
  return dnt === '1' || dnt === 'yes';
}

function isTrackableHost() {
  if (typeof window === 'undefined') return false;
  if (import.meta.env.VITE_POSTHOG_ALLOW_NON_PROD === '1') return true;
  return PROD_HOSTS.has(window.location.hostname);
}

function normalizePath(pathname = '/') {
  return (pathname || '/').replace(/\/+$/, '') || '/';
}

function experienceTrackForPath(pathname = '/') {
  const path = normalizePath(pathname);
  if (path === '/') return 'ev_home';
  if (path === '/purpose') return 'ev_purpose';
  if (path === '/projects') return 'ev_projects';
  if (path === '/involved') return 'ev_involved';
  return 'ev_other';
}

function pageSlug(pathname = '/') {
  const path = normalizePath(pathname);
  return path === '/' ? 'home' : path.replace(/^\//, '').replace(/[^a-z0-9_-]+/gi, '_');
}

function sectionIdFor(el, fallbackIndex = 0) {
  if (!el) return 'page';
  const id =
    el.id ||
    el.dataset?.metalShape ||
    (el.getAttribute('aria-labelledby') || '').replace(/-title$/, '');
  return (id || `section_${fallbackIndex + 1}`).replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
}

function observeStorySections() {
  if (!initialized || typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    return;
  }
  if (sectionObserver) {
    sectionObserver.disconnect();
    sectionObserver = null;
  }
  const sections = [...document.querySelectorAll('main section.story-section')];
  if (!sections.length) return;

  const page = normalizePath(window.location.pathname);
  const track = experienceTrackForPath(page);
  const seen = new Set();

  sectionObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const idx = sections.indexOf(entry.target);
        const section = sectionIdFor(entry.target, Math.max(0, idx));
        if (seen.has(section)) continue;
        seen.add(section);
        capture('section_viewed', {
          source: 'edgevector-site',
          page,
          experience_track: track,
          section,
          section_index: Math.max(0, idx),
        });
      }
    },
    { threshold: 0.45 },
  );

  for (const section of sections) {
    sectionObserver.observe(section);
  }
}

export function initAnalytics() {
  if (initialized) return;
  if (typeof window === 'undefined') return;
  if (!isTrackableHost()) return;
  if (doNotTrackEnabled()) return;
  if (!POSTHOG_KEY) return;

  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    ui_host: POSTHOG_UI_HOST,
    person_profiles: 'identified_only',
    // We capture SPA route changes manually (see capturePageview) so PostHog's
    // own history listener isn't needed; autocapture stays on for clicks/forms.
    capture_pageview: false,
    respect_dnt: true,
  });
  posthog.register({ site: 'www.edgevector.org' });
  initialized = true;
  installClickTracking();
}

// Manually record a $pageview and bind section scroll tracking to the current
// page's sections. Called on initial load and on every `evf-page-change`.
export function capturePageview() {
  if (!initialized) return;
  const page = normalizePath(window.location.pathname);
  posthog.capture('$pageview', {
    experience_track: experienceTrackForPath(page),
  });
  observeStorySections();
}

// Generic capture passthrough (no-op until init / when DNT opted-out).
export function capture(event, props) {
  if (!initialized) return;
  posthog.capture(event, props);
}

// Conversion click on an outbound link / CTA (thelastdb.com, GitHub, contact,
// downloads). `target` is the clean destination href, `page` the current path.
export function captureOutboundClick({ target, page, section, ctaLabel, linkKind }) {
  capture('outbound_click', {
    source: 'edgevector-site',
    target,
    page,
    experience_track: experienceTrackForPath(page),
    ...(section ? { section } : {}),
    ...(ctaLabel ? { cta_label: ctaLabel } : {}),
    ...(linkKind ? { link_kind: linkKind } : {}),
  });
}

function classifyOutbound(href, url) {
  if (href.startsWith('mailto:') || href.startsWith('tel:')) return 'contact';
  if (LASTDB_HOSTS.has(url.hostname)) return 'lastdb_site';
  if (url.hostname === 'github.com' || url.hostname.endsWith('.github.com')) {
    return url.pathname.includes('/issues') ? 'github_issue' : 'github_repo';
  }
  if (/\.(pdf|zip|dmg|tar\.gz|tgz)$/i.test(url.pathname)) return 'asset_download';
  return 'external';
}

function isOutbound(anchor) {
  const href = anchor.getAttribute('href') || '';
  if (!href || href.startsWith('#')) return false;
  if (href.startsWith('mailto:') || href.startsWith('tel:')) return true;
  try {
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return true;
    // Same-origin asset downloads (PDFs, etc.) still count as conversions.
    if (/\.(pdf|zip|dmg|tar\.gz|tgz)$/i.test(url.pathname)) return true;
  } catch {
    return false;
  }
  return false;
}

// Decorate cross-site clicks to thelastdb.com with UTM attribution and the
// anonymous PostHog distinct/session IDs so funnels stitch across domains.
// Restores the clean original href on the next tick.
function decorateLastdbHandoff(anchor, rawHref, url, page, section) {
  if (!LASTDB_HOSTS.has(url.hostname)) return;
  try {
    const decorated = new URL(url.href);
    if (!decorated.searchParams.has('utm_source')) {
      decorated.searchParams.set('utm_source', 'edgevector_org');
    }
    if (!decorated.searchParams.has('utm_medium')) {
      decorated.searchParams.set('utm_medium', 'site_cta');
    }
    if (!decorated.searchParams.has('utm_content')) {
      decorated.searchParams.set('utm_content', `${pageSlug(page)}_${section}`);
    }
    const did = typeof posthog.get_distinct_id === 'function' ? posthog.get_distinct_id() : '';
    const sid = typeof posthog.get_session_id === 'function' ? posthog.get_session_id() : '';
    if (did) decorated.searchParams.set('_ph_did', did);
    if (sid) decorated.searchParams.set('_ph_sid', sid);

    anchor.setAttribute('href', decorated.toString());
    window.setTimeout(() => {
      if (anchor.isConnected) anchor.setAttribute('href', rawHref);
    }, 0);
  } catch {
    // Keep original href on any URL error.
  }
}

function installClickTracking() {
  if (typeof document === 'undefined') return;
  document.addEventListener(
    'click',
    (e) => {
      const anchor = e.target?.closest?.('a[href]');
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#')) return;

      const page = normalizePath(window.location.pathname);
      const sectionEl = anchor.closest('section.story-section');
      const section = sectionIdFor(sectionEl);
      const ctaLabel = (anchor.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
      const outbound = isOutbound(anchor);

      if (anchor.closest('.story-links')) {
        capture('cta_clicked', {
          source: 'edgevector-site',
          page,
          experience_track: experienceTrackForPath(page),
          section,
          cta_label: ctaLabel,
          destination: rawHref,
          is_outbound: outbound,
        });
      }

      if (!outbound) return;

      let resolved = null;
      try {
        resolved = new URL(anchor.href, window.location.href);
      } catch {
        resolved = null;
      }

      captureOutboundClick({
        target: rawHref,
        page,
        section,
        ctaLabel,
        linkKind: resolved ? classifyOutbound(rawHref, resolved) : 'external',
      });

      if (resolved) {
        decorateLastdbHandoff(anchor, rawHref, resolved, page, section);
      }
    },
    // Capture phase so we record the click and decorate cross-site links before navigation.
    true,
  );
}

export default posthog;
