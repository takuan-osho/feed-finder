# Feed Finder

React 19 + Cloudflare Workers RSS/Atom feed discovery app.

- Verify changes with `npm run check && npm run typecheck && npm run test:run && npm run build` (avoid `npm test`, which starts watch mode).
- Cloudflare tooling uses `cf` CLI (`cloudflare.config.ts`), not Wrangler.
- Preserve `validateTargetUrl` SSRF checks and `http(s)`-only URL validation; use `neverthrow` `ResultAsync` in `worker/`.
