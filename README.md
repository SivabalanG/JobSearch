# SOLO JOB HUNTER

**Your Personal AI Job Hunting Machine.**

A full-stack React + TypeScript + Vite + Express + Google Gemini (`@google/genai`) personal job discovery and recruitment intelligence workspace tailored for software engineering roles in India (`.NET`, `C#`, `ASP.NET Core`, `EF Core`, `React`, `SQL Server`).

## Core Modules

1. **My Profile** — Predefined static candidate profile (experience, Syncfusion Bold BI achievements, separate trainee stint, technical skills), Current/Expected CTC, preferred cities, Apify & Gemini readiness, and one-click **START AI JOB HUNT**.
2. **Job Expectations** — Editable target titles, experience range, INR CTC targets, India locations, work modes, and undisclosed salary policy persisted in `localStorage`.
3. **Job Sources** — Unified **Apify** job collection integration (`APIFY_API_TOKEN`) running verified Apify Store Actors for **LinkedIn** (`bebity~linkedin-jobs-scraper`), **Naukri** (`muhammetakkurtt~naukri-job-scraper`), and **Indeed** (`misceres~indeed-scraper`), plus an opt-in **Mock Demonstration** toggle.
4. **AI Job Hunt** — One-click discovery, deduplication, URL verification, Apify usage & cost reporting, Gemini 40/25/15/10/10 explainable scoring, priority tiers, saved/applied tracking, and manual original-link application.
5. **Search History** — Saved hunt reports, run-over-run discovery comparisons, repost/seen detection, and saved/applied opportunity review.

## Environment Variables (Server-Side Only)

Configure secrets in AI Studio Settings → Secrets or `.env`:

- `GEMINI_API_KEY` — Google Gemini API key for server-side analysis
- `AI_PROVIDER` — Defaults to `gemini`
- `APIFY_API_TOKEN` — Apify API token for collecting LinkedIn, Naukri, and Indeed job listings via verified Actors

## Local Development

```bash
npm install
npm run dev
npm run build
```