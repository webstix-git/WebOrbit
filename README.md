# WebOrbit

Portal for Webstix and Midwest Family Support: one React + Supabase codebase serving
**crm.webstix.com** and **app.midwestfamilyportal.com**, each with a staff area (`/admin`) and a customer area (`/portal`).

- **Start here (agents and developers):** [CLAUDE.md](CLAUDE.md) → [docs/engineering/](docs/engineering/README.md)
- **Architecture (v1.4):** [docs/architecture/weborbit-architecture-v1.html](docs/architecture/weborbit-architecture-v1.html)
- **Current phase:** [P0 Foundation](docs/engineering/p0-foundation.md)
- **Screen prototypes** (kept out of the build): [docs/product/prototypes.md](docs/product/prototypes.md)

## Run it

```bash
npm install
cp .env.example .env.local   # fill in the Supabase URL + anon key
npm run dev                  # Webstix site; `npm run dev:midwest` for Midwest
```

## Checks

```bash
npm run check     # lint, module contract, unit tests, both builds
npm run db:test   # database security tests (needs SUPABASE_ACCESS_TOKEN)
```
