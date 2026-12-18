# Azure Resume

![Deploy](https://github.com/Josperdo/AzureResume/actions/workflows/deploy.yml/badge.svg)
![License](https://img.shields.io/github/license/Josperdo/AzureResume)
![Last Commit](https://img.shields.io/github/last-commit/Josperdo/AzureResume)

A personal resume/portfolio site that doubles as a hands-on cloud and security engineering case study. It integrates Azure Static Web Apps, Azure Functions, and Cosmos DB behind a serverless Python API, with every resource defined as Bicep Infrastructure-as-Code and deployed through a GitHub Actions CI/CD pipeline. The build is as much about the decisions as the demo: documenting a real cost-vs-security trade-off (see [Why these choices](#why-these-choices)) rather than defaulting to the most expensive, most locked-down option available.

**Live site:** [josperdo.com](https://josperdo.com)
**Status:** live — frontend, API, CI/CD, and custom domain are all deployed and working end-to-end.

---

## Features

- **Static Website Hosting** — the resume site is deployed to Azure Static Web Apps (Free tier), which provides global distribution and a free managed HTTPS certificate with no separate CDN or certificate resource needed.
- **Visitor Tracking** — a serverless backend (Azure Functions, Python + Cosmos DB) tracks and serves a live visitor count via `GET /api/count`.
- **Infrastructure as Code** — Bicep provisions and manages every Azure resource; nothing was created through the Portal. Deployed and verified against a live resource group.
- **Secret-Free by Design** — the Cosmos DB connection string is resolved live at deploy time and injected directly into the Function App's settings. It never exists in git, a GitHub secret, or a parameter file.
- **CI/CD Pipeline** — GitHub Actions deploys the frontend and API together on push to `main`, plus a separate Bicep `what-if`/deploy pipeline for infrastructure changes.
- **Custom Domain** — `josperdo.com` (apex), validated via DNS TXT token and bound to the Static Web App, with `www.josperdo.com` redirecting to the apex.

## Architecture

```mermaid
flowchart LR
    User(["Visitor"]) -->|HTTPS| SWA

    subgraph Azure["Azure — rg-azureresume"]
        direction TB
        subgraph Frontend["Frontend"]
            SWA["Static Web App<br/>(Free tier, managed cert)"]
        end
        subgraph Backend["Backend"]
            Func["Azure Functions<br/>(Python, SWA-managed)"]
            Cosmos[("Cosmos DB<br/>(NoSQL, provisioned, free tier)")]
            Func -->|"patch/read via connection string"| Cosmos
        end
        SWA -->|"/api/* same-origin proxy"| Func
    end

    subgraph CICD["CI/CD"]
        direction TB
        GHA["GitHub Actions"]
        WhatIf["Bicep what-if + deploy"]
        GHA -->|"deploy.yml"| SWA
        GHA -->|"infra.yml"| WhatIf
    end

    WhatIf -.->|provisions| Azure
```

The connection string flowing from Cosmos DB into the Function is resolved live by Bicep at deploy time (`listConnectionStrings()`) — it's never stored in a GitHub secret, a parameter file, or git history. See [Why these choices](#why-these-choices) for the full reasoning.

| Layer | Choice |
|---|---|
| Frontend | Static HTML/CSS/vanilla JS, no framework, no build step; self-hosted fonts |
| Hosting | Azure Static Web Apps — Free tier, managed Functions (no separate Function App resource) |
| API | Python, Azure Functions v2 programming model |
| Database | Azure Cosmos DB (NoSQL API), provisioned throughput with `enableFreeTier: true` |
| IaC | Bicep |
| CI/CD | GitHub Actions — one workflow deploys frontend + API together, a second handles Bicep `what-if`/deploy |

**Budget:** ~$20-25/year, essentially all of it the custom domain registration (Cloudflare Registrar) — everything else runs on Azure free tiers.

## Why these choices

- **SWA Free tier, not Standard.** Standard (~$9-12/mo) would allow a standalone Function App with managed identity authenticating to Cosmos via RBAC — zero keys anywhere. Free tier's managed-Functions model can't use managed identity at all (confirmed against Microsoft's own docs, not assumed) — a real platform limitation, not an oversight. Traded that off for a 4-6x cheaper budget: Bicep resolves the Cosmos connection string live via `listConnectionStrings()` straight into the Function App's settings, so it never touches a GitHub secret, a parameter file, or git history.
- **Cosmos provisioned throughput with `enableFreeTier: true`, not serverless.** The free tier (1000 RU/s + 25GB, genuinely $0) only applies to provisioned/autoscale accounts — serverless is cheap, not free.

## Project Structure

```
.
├── LICENSE
├── README.md
├── .github/
│   └── workflows/
│       ├── deploy.yml
│       └── infra.yml
├── infra/
│   ├── main.bicep
│   ├── main.bicepparam
│   └── modules/
│       ├── cosmos.bicep
│       ├── staticWebApp.bicep
│       └── monitoring.bicep
├── src/
│   ├── frontend/
│   │   ├── index.html
│   │   ├── css/styles.css
│   │   ├── js/
│   │   │   ├── counter.js
│   │   │   └── path.js
│   │   ├── fonts/            # self-hosted woff2 + OFL licenses
│   │   ├── og-image.png      # link-preview card (1200x630)
│   │   ├── favicon.svg
│   │   ├── robots.txt
│   │   └── staticwebapp.config.json
│   └── api/
│       ├── function_app.py
│       ├── requirements.txt
│       └── host.json
├── design/
│   └── og-image.html         # source for og-image.png (not deployed)
├── tests/
│   ├── conftest.py
│   ├── requirements.txt
│   └── api/
│       └── test_get_count.py
└── docs/
    ├── architecture.md
    └── decisions/
        └── README.md
```

## Explanation of Directories and Files

- **`.github/workflows/`** — GitHub Actions definitions. `deploy.yml` deploys the frontend and Python API together; `infra.yml` runs a Bicep `what-if` diff on pull requests and deploys on merge to `main` via GitHub OIDC (no static secret) — see [docs/decisions](docs/decisions/README.md) #5 for why the manual-approval reviewer gate was evaluated and deliberately dropped.
- **`infra/`** — Bicep IaC. `main.bicep` orchestrates the `cosmos.bicep` (account, database, container, free tier) and `staticWebApp.bicep` (Static Web App + the connection-string and CORS-origin app settings) modules. `monitoring.bicep` is a Phase 2 stub, not yet wired in.
- **`src/frontend/`** — the static resume site: plain HTML/CSS/JS, no framework. `js/path.js` draws the scroll-driven career "privilege path"; `js/counter.js` pings the visitor-counter API.
- **`design/`** — source for the link-preview image (`og-image.png`). Kept outside `src/frontend` so it isn't deployed; regeneration steps are in the file's header comment.
- **`src/api/`** — the Python Azure Functions API (`function_app.py`) that reads/increments the visitor counter.
- **`tests/`** — pytest unit tests for the API, with a mocked Cosmos client.
- **`docs/`** — [architecture notes](docs/architecture.md) and [architecture decision records](docs/decisions/README.md).

## Implementation Details

**1. Static Website Hosting**
Technology: Azure Static Web Apps (Free tier)
Deployed directly into the SWA resource, which provides global distribution and a free managed HTTPS certificate out of the box.

**2. Design**
Technology: vanilla HTML/CSS/JS, inline SVG
The site is framed as an identity "privilege path": a career timeline where roles and credentials are nodes, and an SVG line draws itself through them as you scroll (`js/path.js`, no dependencies). It degrades cleanly: without JavaScript the full content is still readable, and with `prefers-reduced-motion` the path is drawn immediately. Text colours meet WCAG AA contrast. Fonts (Fraunces, IBM Plex Mono, both SIL OFL) are self-hosted, so a visit never sends the visitor's IP to a third-party font CDN, and Open Graph/Twitter meta tags plus `og-image.png` give the site a proper link preview when shared.

**3. Visitor Tracking**
Technology: Azure Functions (Python, SWA-managed), Cosmos DB
The frontend calls `/api/count` as a relative path, proxied same-origin through the Static Web App to the managed Function. The Function atomically increments a counter document in Cosmos DB and returns the current count.

**4. Infrastructure as Code**
Technology: Bicep
Every resource — the Cosmos DB account, database, container, and the Static Web App — is defined in Bicep and deployed via `az deployment group create`. No resource was created through the Portal.

**5. CI/CD Pipeline**
Technology: GitHub Actions
One workflow deploys the frontend and API together on push to `main` (and to a temporary staging environment for every pull request, torn down when the PR closes); a second runs a Bicep `what-if` diff on pull requests and deploys infrastructure changes on merge, authenticating via GitHub OIDC federated credentials rather than a stored secret.

**6. Secret Handling**
Technology: Bicep `listConnectionStrings()`
The Cosmos DB connection string is never stored anywhere — Bicep resolves it live at deploy time and writes it directly into the Static Web App's Function App settings. It doesn't appear in a GitHub secret, a `.bicepparam` file, or git history at any point.

## Running locally

**Frontend:**
```
cd src/frontend
python -m http.server 8080
```

**API tests:**
```
python -m venv .venv
.venv/Scripts/activate   # or source .venv/bin/activate on macOS/Linux
pip install -r tests/requirements.txt
pytest tests/
```

## Security considerations

- CORS is same-origin by design (the frontend calls `/api/*` as a relative path through the Static Web App's proxy), with an explicit origin lock as defense-in-depth — the allowed origin is derived from the SWA resource's own hostname in Bicep, not hardcoded.
- Infrastructure changes go through a `what-if` diff on every pull request before merge, so the exact resource delta is visible ahead of any apply.
- See the [architecture decision records](docs/decisions/README.md) for the full list of deliberate trade-offs, including the ones that weren't free.

## Future Improvements

- Wire up Application Insights for monitoring
- Expand automated test coverage

## License

MIT — see [LICENSE](LICENSE).
