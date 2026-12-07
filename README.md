# Feed Finder

A web application that discovers RSS and Atom feeds from any website URL.

**Demo:** https://feedfinder.takuan-osho.com

## Features

- **Automatic feed discovery**: Enter a website URL to find its RSS and Atom feeds
- **Multi-strategy search**: Runs HTML meta-tag analysis and common-path probing in parallel
- **Security-focused**: Built-in SSRF protection, URL scheme validation, and strict CSP headers
- **Responsive & accessible**: Works on mobile and desktop with light/dark theme support

## Quick Start

Requires Node.js (see `.node-version` and `engines` in `package.json`).

```bash
git clone https://github.com/takuan-osho/feed-finder.git
cd feed-finder
npm install
npm run dev
```

Open http://localhost:5173 in your browser.

## Development Commands

See `package.json` for the full script list. Common commands:

```bash
npm run dev        # Start local dev server
npm run check      # Format & lint checks
npm run typecheck  # Generate Cloudflare types & run TypeScript check
npm run test:run   # Run test suite once (avoid `npm test` in CI; it watches)
npm run build      # Typecheck & production build
npm run deploy     # Build & deploy to Cloudflare Workers
```

## Architecture & Configuration

- `src/` — Frontend React application
- `shared/` — Shared TypeScript contracts between frontend and worker
- `worker/` — Cloudflare Workers API (feed discovery, URL/SSRF validation, CORS, rate limiting)

Key configuration files:

- `cloudflare.config.ts` — Cloudflare Workers & static asset settings (`cf` CLI)
- `worker/config.ts` — Allowed CORS origins (`ALLOWED_ORIGINS`), feed MIME types, and request limits
- `vite.config.ts` — Vite, formatter, and linter configuration

## Contributing

1. Fork the repository
2. Create a branch (`git checkout -b feat/your-change`)
3. Verify changes with `npm run check && npm run typecheck && npm run test:run && npm run build`
4. Push your branch and open a Pull Request

## License

Licensed under the [GNU Affero General Public License v3](LICENSE).
