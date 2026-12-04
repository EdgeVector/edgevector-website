# Edge Vector

The public website at https://www.edgevector.org, hosted on Vercel from
`EdgeVector/edgevector-website`. A merge to `main` deploys production after
the required GitHub checks.

## Development

Use the Node version in `.nvmrc`:

```bash
npm ci
npm run dev
```

The four public pages live in `site/content/`. Their shared layout is in
`scripts/render-pages.mjs`, which renders ignored `.generated/` HTML before
Vite starts. Styles and the persistent WebGL sculpture live in `src/marketing/`.
The sculpture morphs with the visible section, supports pause and reduced
motion, and provides an SVG fallback when WebGL is unavailable.
Navigation between public pages keeps the same canvas alive: Home zooms into
the chrome background, and each interior page morphs to its own form. The
rendered HTML still supports direct links and full page loads.

```bash
npm run build
npm run preview
```

Vite bundles the pages and assets into ignored `dist/`. The build includes
the existing PostHog analytics (gated to production hosts, proxied via
`/ingest`, and respecting Do Not Track) and optional Sentry browser error
reporting through `src/marketing.js`. Sentry uses
`VITE_SENTRY_DSN`, with optional `VITE_SENTRY_ENVIRONMENT` and
`VITE_SENTRY_RELEASE` build variables. No secrets belong in source.

## Publication

Pull requests require `ci-required`, which runs `.lastgit/ci.sh` (`npm ci` and
`npm run build`). The old LastGit and Forgejo copies are frozen. Vercel builds
the accepted `main` revision and assigns both `edgevector.org` and
`www.edgevector.org`; the apex redirects to `www`.

Public routes are `/`, `/purpose`, `/projects`, and `/involved`. Vercel serves
extensionless HTML and the custom 404 page. Old `/about` and `/technology`
bookmarks redirect to the corresponding new pages. The old internal area,
document viewers, PDFs, and video library are retired and return 404.

## Brain workflow recording

The homepage walkthrough shows public sample data saved and retrieved by the
actual Brain CLI on an isolated LastDB development node. Its recording link
names the run and source version; it does not connect visitors to a live node.

To record the same workflow again in CI:

```bash
gh workflow run ci-required.yml -R EdgeVector/edgevector-website \
  --ref main -f record_brain_demo=true
```

The optional `record-brain-demo` job uses the pinned Brain source in the
workflow and a verified LastDB nightly on a fresh Apple Silicon runner. It
records ordinary save/read operations, versions and provenance under the
runner's temporary directory, then stops and deletes its owned node. The CI
summary links the recording artifact, checksum and seven-day retention. Raw
captures stay outside Git. Review the real output before updating the curated
homepage demonstration. This job is manual-only; normal website build and
merge gates remain unchanged.
