#!/usr/bin/env node
// Shared layout for the four public pages. Vite bundles the rendered HTML.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('.generated/', root);
const origin = 'https://www.edgevector.org';
const pages = {
  index: ['Your data. Your tools.', 'Own your local data, share through an encrypted cloud relay, and build tools around your life. Explore LastDB with the Edge Vector Foundation.'],
  purpose: ['Our purpose', 'Individual data ownership is the foundation. Learn why Edge Vector builds open infrastructure for tools people can choose and change.'],
  projects: ['Our projects', 'Explore LastDB: encrypted local records, cloud sharing, device sync, recovery, and open-source apps built around data you own.'],
  involved: ['Get involved', 'Build a tool, contribute to an open project, or explore individual data ownership with the Edge Vector Foundation.'],
  '404': ['Page not found', 'Find your way back to the Edge Vector Foundation.'],
};
const nav = [['purpose', 'Purpose'], ['projects', 'Projects'], ['involved', 'Get involved']];
const mark = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 4H35L4 35Z" fill="none" stroke="currentColor" stroke-width="4"/><path d="M15 15H35L15 35Z" fill="currentColor"/></svg>';
const brand = `<a class="site-brand" href="/" aria-label="Edge Vector Foundation home">${mark}<span>Edge Vector<br>Foundation</span></a>`;
const escape = value => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const pathFor = page => page === 'index' ? '/' : `/${page}`;
const links = (page, mobile = false) => (mobile ? [['index', 'Home'], ...nav] : nav)
  .map(([key, label]) => `<a href="${pathFor(key)}"${key === page ? ' aria-current="page"' : ''}>${label}</a>`).join('');
const cleanLinks = html => html.replace(/href="(index|purpose|projects|involved)\.html([#?][^"]*)?"/g,
  (_, page, suffix = '') => `href="${pathFor(page)}${suffix}"`);
const stage = await readFile(new URL('site/content/metal-stage.html', root), 'utf8');
const backdropStage = stage
  .replace('class="metal-stage"', 'class="metal-stage interior-liquid" data-metal-backdrop data-liquid-backdrop')
  .replace('aria-label="A liquid-metal sculpture that changes with the story"', 'aria-hidden="true"');

await mkdir(output, { recursive: true });
await Promise.all(Object.entries(pages).map(async ([page, [title, description]]) => {
  const body = cleanLinks(await readFile(new URL(`site/content/${page}.html`, root), 'utf8'));
  const story = page !== '404';
  const sculpture = page === 'index';
  const interior = story && !sculpture;
  const backdrop = interior ? backdropStage : '';
  const motionControl = interior ? '<div class="liquid-toolbar"><button class="liquid-motion" type="button" data-metal-motion>Pause background</button></div>' : '';
  const canonical = `${origin}${pathFor(page)}`;
  const header = `<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">${brand}<nav class="desktop-nav" aria-label="Main navigation">${links(page)}</nav><a class="header-action" href="https://thelastdb.com/" target="_blank" rel="noopener">Explore LastDB</a><button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-menu">Menu <span aria-hidden="true">+</span></button></header>
<div class="mobile-menu" id="site-menu" hidden><nav aria-label="Mobile navigation">${links(page, true)}</nav><div><p>Your data. Your tools.</p><a class="button" href="https://thelastdb.com/" target="_blank" rel="noopener">Explore LastDB</a></div></div>`;
  const footerStory = page === 'index' ? ' data-metal-shape="closing" data-metal-theme="dark"' : '';
  const footer = `<footer class="site-footer"${footerStory}><div class="footer-top"><div>${brand}<p class="footer-intent">Open infrastructure for data you own and tools you control.</p></div><nav class="footer-nav" aria-label="Footer navigation"><a href="/purpose">Our purpose</a><a href="https://github.com/EdgeVector" target="_blank" rel="noopener">GitHub</a><a href="/projects">Our projects</a><a href="https://thelastdb.com/docs" target="_blank" rel="noopener">Documentation</a><a href="/involved">Get involved</a><a href="https://thelastdb.com/apps" target="_blank" rel="noopener">App Registry</a></nav></div><div class="footer-wordmark" aria-hidden="true">EDGE <span>VECTOR</span></div><div class="footer-bottom"><span>© 2026 Edge Vector Foundation</span><span>Change your tools. Keep your data.</span></div></footer>`;
  const structured = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Edge Vector Foundation', url: origin, sameAs: ['https://github.com/EdgeVector'] });
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f1f2ef"><title>${escape(title)} — Edge Vector Foundation</title><meta name="description" content="${escape(description)}">${page === '404' ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${canonical}">`}<link rel="icon" href="/icon.svg" type="image/svg+xml"><meta property="og:type" content="website"><meta property="og:title" content="${escape(title)} — Edge Vector Foundation"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${canonical}"><link rel="stylesheet" href="/src/marketing/foundation.css">${story ? '<link rel="stylesheet" href="/src/marketing/scroll-metal.css">' : ''}${story ? '<link rel="stylesheet" href="/src/marketing/interior.css">' : ''}<script type="application/ld+json">${structured}</script><script type="module" src="/src/marketing.js"></script></head><body class="page-${page} ${story ? 'metal-story' : ''}${interior ? ' interior-story' : ''}">${header}${sculpture ? stage : ''}${backdrop}<main id="main" tabindex="-1">${motionControl}${body}</main>${footer}</body></html>`;
  await writeFile(new URL(`${page}.html`, output), html);
}));
console.log('Rendered Home, Purpose, Projects, Get involved, and the error page.');
