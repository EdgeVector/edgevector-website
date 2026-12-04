#!/usr/bin/env node
// Shared layout for the four public pages. Vite bundles the rendered HTML.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('.generated/', root);
const origin = 'https://www.edgevector.org';
const pages = {
  index: ['Your data. Your tools.', 'Edge Vector builds open-source software for data you own. Start with LastDB on your Mac, with optional encrypted cloud sharing, sync, and backup.'],
  purpose: ['Our purpose', 'Learn why Edge Vector builds open-source infrastructure that keeps people in control of their data and the tools they choose.'],
  projects: ['Our projects', 'Explore LastDB: encrypted local records, cloud sharing, device sync, recovery, and open-source apps built around data you own.'],
  involved: ['Get involved', 'Try the LastDB alpha on an Apple Silicon Mac, read the developer documentation, or find an open issue to contribute to.'],
  '404': ['Page not found', 'Find your way back to Edge Vector.'],
};
const nav = [['purpose', 'Purpose'], ['projects', 'Projects'], ['involved', 'Get involved']];
const escape = value => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const pathFor = page => page === 'index' ? '/' : `/${page}`;
const links = (page, mobile = false) => (mobile ? [['index', 'Home'], ...nav] : nav)
  .map(([key, label]) => `<a href="${pathFor(key)}"${key === page ? ' aria-current="page"' : ''}>${label}</a>`).join('');
const cleanLinks = html => html.replace(/href="(index|purpose|projects|involved)\.html([#?][^"]*)?"/g,
  (_, page, suffix = '') => `href="${pathFor(page)}${suffix}"`);
const stage = await readFile(new URL('site/content/metal-stage.html', root), 'utf8');
const workflow = await readFile(new URL('site/content/brain-workflow.html', root), 'utf8');
const backdropStage = stage
  .replace('class="metal-stage"', 'class="metal-stage interior-liquid" data-metal-backdrop data-liquid-backdrop')
  .replace('aria-label="A liquid-metal sculpture that changes with the story"', 'aria-hidden="true"');

await mkdir(output, { recursive: true });
await Promise.all(Object.entries(pages).map(async ([page, [title, description]]) => {
  const body = cleanLinks((await readFile(new URL(`site/content/${page}.html`, root), 'utf8')).replace('<!-- brain-workflow -->', workflow));
  const story = page !== '404';
  const sculpture = page === 'index';
  const interior = story && !sculpture;
  const backdrop = interior ? backdropStage : '';
  const motionControl = interior ? '<div class="liquid-toolbar"><button class="liquid-motion" type="button" data-metal-motion>Pause background</button></div>' : '';
  const canonical = `${origin}${pathFor(page)}`;
  const header = `<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header"><a class="home-link" href="/" aria-label="Edge Vector home"${page === 'index' ? ' aria-current="page"' : ''}>Edge Vector</a><nav class="desktop-nav" aria-label="Main navigation">${links(page)}</nav><a class="header-action" href="https://thelastdb.com/docs/install" target="_blank" rel="noopener">Try LastDB alpha</a><button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-menu">Menu <span aria-hidden="true">+</span></button></header>
<div class="mobile-menu" id="site-menu" hidden><nav aria-label="Mobile navigation">${links(page, true)}</nav><div><p>Your data. Your tools.</p><a class="button" href="https://thelastdb.com/docs/install" target="_blank" rel="noopener">Try LastDB alpha</a></div></div>`;
  const footerStory = page === 'index' ? ' data-metal-shape="closing" data-metal-theme="dark"' : '';
  const footer = `<footer class="site-footer"${footerStory}><div class="footer-top"><div><p class="footer-intent">Open infrastructure for data you own and tools you control.</p><p class="footer-maintainer"><a href="/purpose#behind-edge-vector">Meet the maintainer</a></p></div><nav class="footer-nav" aria-label="Footer navigation"><a href="/purpose">Our purpose</a><a href="https://github.com/EdgeVector" target="_blank" rel="noopener">GitHub</a><a href="/projects">Our projects</a><a href="https://thelastdb.com/docs" target="_blank" rel="noopener">Documentation</a><a href="/involved">Get involved</a><a href="https://thelastdb.com/apps" target="_blank" rel="noopener">App Registry</a></nav></div><div class="footer-bottom"><span>© 2026 Edge Vector</span><span>Change your tools. Keep your data.</span></div></footer>`;
  const structured = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Edge Vector', url: origin, sameAs: ['https://github.com/EdgeVector'] });
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f1f2ef"><title>${escape(title)} — Edge Vector</title><meta name="description" content="${escape(description)}">${page === '404' ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${canonical}">`}<link rel="icon" href="/ev-icon.svg" type="image/svg+xml"><meta property="og:type" content="website"><meta property="og:title" content="${escape(title)} — Edge Vector"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${canonical}"><link rel="stylesheet" href="/src/marketing/foundation.css">${story ? '<link rel="stylesheet" href="/src/marketing/scroll-metal.css">' : ''}${story ? '<link rel="stylesheet" href="/src/marketing/interior.css">' : ''}${story ? '<link rel="stylesheet" href="/src/marketing/workflow.css">' : ''}<script type="application/ld+json">${structured}</script><script type="module" src="/src/marketing.js"></script></head><body class="page-${page} ${story ? 'metal-story' : ''}${interior ? ' interior-story' : ''}">${header}${sculpture ? stage : ''}${backdrop}<main id="main" tabindex="-1">${motionControl}${body}</main>${footer}</body></html>`;
  await writeFile(new URL(`${page}.html`, output), html);
}));
console.log('Rendered Home, Purpose, Projects, Get involved, and the error page.');
