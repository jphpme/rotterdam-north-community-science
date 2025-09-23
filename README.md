# Rotterdam North Community Science

A modern, privacy-aware web application and Cloudflare Worker backend for sharing neighborhood environmental measurements collected by residents of Rotterdam North. The project pairs a static frontend (HTML, CSS, vanilla JavaScript) with a serverless API that enforces per-home visibility controls so only opted-in data is shown publicly.

## Features

- 📍 **Interactive Leaflet map** with custom markers for every participating home in Rotterdam North.
- 📈 **Historical charts** rendered with canvas and a responsive dashboard summarising neighborhood trends.
- 🔐 **Role-based authentication** with demo owner accounts and a public viewer profile handled via the Cloudflare Worker.
- 🕵️ **Granular privacy controls** – owners toggle each measurement between `public` and `private` visibility.
- 🧮 **CSV-driven data model** using [Papa Parse](https://www.papaparse.com/) on the client and a Worker-powered filter that hides private records from public users.
- ☁️ **Cloudflare-ready deployment** split between a static site (Pages/Workers Sites) and an API Worker with CI/CD guidance.

## Project structure

```
rotterdam-north-community-science/
├── public/
│   ├── index.html          # Frontend UI (map, dashboard, login)
│   ├── style.css           # Minimal, modern styling
│   └── app.js              # Leaflet, charts, auth + API integration
├── data/
│   └── sample-data.csv     # Seed dataset parsed by the Worker/frontend
├── worker/
│   └── src/worker.js       # Cloudflare Worker API (auth, CSV filtering)
├── wrangler.toml           # Worker configuration
├── package.json            # Wrangler dev dependency + scripts
├── README.md               # Project docs (this file)
└── .gitignore
```

## Demo accounts

| Role            | Username | Password       |
|-----------------|----------|----------------|
| Owner – Alex    | `alex`   | `harborlight`  |
| Owner – Fatima  | `fatima` | `greenhaven`   |
| Public viewer   | `public` | `openrotterdam`|

## Local development

1. **Install dependencies** (Wrangler is listed as a dev dependency):

   ```bash
   npm install
   ```

2. **Start the Worker API locally** (defaults to http://127.0.0.1:8787):

   ```bash
   npm run dev:worker
   ```

3. **Serve the static frontend** (in a second terminal):

   ```bash
   npx serve public
   # or python3 -m http.server --directory public 4173
   ```

4. **Configure the frontend API base URL** – the `<html>` element in `public/index.html` has a `data-api-base` attribute. Leave it as `http://127.0.0.1:8787` for local dev. Update it to your production Worker URL (e.g. `https://rncs-api.yourdomain.workers.dev`) after deployment.

5. Open the site (e.g. http://localhost:3000 if using `serve`) and log in with the demo accounts.

## Cloudflare Worker deployment

1. Authenticate Wrangler: `npx wrangler login`.
2. (Optional) Set a stricter CORS origin via `wrangler secret put ALLOWED_ORIGIN` or by editing `wrangler.toml`.
3. Deploy: `npm run deploy:worker` (calls `wrangler deploy`).
4. Note the published Worker URL (e.g. `https://rotterdam-north-community-science.your-handle.workers.dev`) and update `data-api-base` in `index.html`.
5. For persistent storage, connect Cloudflare KV/Durable Objects and replace the in-memory arrays inside `worker/src/worker.js`.

## Frontend hosting (Cloudflare Pages or static hosting)

1. Push this repository to GitHub (e.g. `https://github.com/<your-org>/rotterdam-north-community-science`).
2. In Cloudflare Pages, create a project and connect the GitHub repo.
3. Build settings:
   - Framework preset: **None**
   - Build command: `npm install` (optional) – the site is static but this installs Wrangler if you run checks.
   - Output directory: `public`
4. After the first deploy, set the Pages environment variable `VITE_API_BASE` (or edit the HTML) to point to your Worker if you prefer automation.
5. Use Pages → Deployments to obtain the **public preview URL** (e.g. `https://rotterdam-north-community-science.pages.dev`) and share it with stakeholders.

*The Cloudflare Pages deployment automatically builds on every push to the default branch, giving you GitHub → Cloudflare CI/CD.*

If Pages is not available, any static host (GitHub Pages, Netlify, Vercel static export, S3/CloudFront) works—just ensure CORS on the Worker allows the chosen domain.

## Architecture overview

```
┌────────────┐        fetch CSV (public/owner)        ┌──────────────────────┐
│  Frontend  │ ─────────────────────────────────────▶ │ Cloudflare Worker API │
│ (Leaflet,  │                                        │  /login /session      │
│  PapaParse)│ ◀──────── JSON responses + auth ◀──────│  /measurements        │
└────────────┘                                        └──────────────────────┘
     │                                                        │
     │ Charts + dashboard computed client-side                │ CSV seed parsed
     ▼                                                        ▼
Canvas visualisations, owner controls                In-memory dataset parsed from
                                                      `data/sample-data.csv`
```

- **Frontend**: Vanilla JS module that requests CSV data from the Worker, parses it with Papa Parse, renders Leaflet markers, and draws charts/dashboards. Auth tokens are stored in `localStorage` and sent via `Authorization: Bearer` headers.
- **Worker**: Validates credentials, mints session tokens, filters measurement rows by owner/visibility, and returns CSV responses. Updates to visibility mutate the in-memory dataset for demo purposes.
- **Security & privacy**: Private measurements never leave the Worker unless the authenticated owner requests them. Tokens expire after two hours.

## Data model

Each measurement row (from `data/sample-data.csv`) includes:

- `id`: unique identifier (`address-yyyy-mm-metric` style)
- `address`, `latitude`, `longitude`: used for grouping markers
- `date`: ISO date string
- `measurement_type`: Temperature, Humidity, CO2, PM2.5, Noise
- `value`: numeric reading
- `user_id`: owner account mapping
- `visibility`: `public` or `private`

Add additional columns or measurement types by editing the CSV and Worker seed data; the frontend automatically adapts units via `METRIC_UNITS` in `public/app.js`.

## Extending the project

- Replace the in-memory array with Cloudflare KV / D1 for persistence.
- Secure tokens with `Secure` cookies and CSRF protection for production deployments.
- Add realtime updates by emitting `fetch` events on visibility changes or integrating WebSockets (via Workers) if needed.
- Hook up real sensors by ingesting CSV uploads or streaming APIs into the Worker before writing to storage.

## Deployment checklist

- [ ] Update `data-api-base` in `public/index.html` to your Worker domain.
- [ ] Deploy Worker: `npm run deploy:worker`.
- [ ] Deploy static frontend (Cloudflare Pages or similar) pointing to the Worker API.
- [ ] Set `ALLOWED_ORIGIN` on the Worker to match the static site domain.
- [ ] Confirm owner logins only reveal their own private data and public users only see public rows.

## Public preview & repository links

- **Repository**: Push to `https://github.com/<your-org>/rotterdam-north-community-science` (replace with your GitHub namespace).
- **Public preview**: Publish via Cloudflare Pages to obtain `https://rotterdam-north-community-science.pages.dev` (or custom domain). Update this section with the live URL after deployment.

## License

This repository is provided as a demo template. Adapt licensing as needed for your organisation.
