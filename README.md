# Material Quality Inspection (QI) Management Suite

A client-side React + TypeScript + Vite web application for textile/apparel manufacturing supply chains using SAP ERP exports (`FR Req`, `MB52`, and `MB51`). All Excel/CSV processing and weekly target storage runs locally in the browser with zero external servers required.

## Core Workflows

1. **QI Requirement Generator**
   - Upload weekly **FR Req** workbooks (`.xlsx`, `.xls`, `.csv`) with automatic header detection and SAP prefix classification (`Fabric`, `Lace`, `Lace fabric`, `Elastic`, `Ribbon/code`).
   - Select one or more plan weeks and copy the deduplicated SAP Material List with **exact internal whitespace preserved** for SAP `MB52` clipboard paste.
   - Upload **MB52 Stock** to automatically isolate materials where `Unrestricted Stock < Total Requirement`.
   - Save weekly baseline targets locally and export formatted `.xlsx` release lists.

2. **Weekly Release Performance Tracking (MB51 321+ & 101+)**
   - Select any saved baseline target and upload the current week's **MB51** movements file.
   - Reconciles `Release Target` against positive **321 (+)** QI-to-Unrestricted releases, tracks **101 (+)** new plant arrivals, and computes completion rate and pending balances with SAP minus-aware parsing (`500-`, `-500`, `(500)`).

3. **Aging / Overdue Inspection Dashboard (> 7 Days)**
   - Automatically reuses uploaded `MB52` QI stock and `MB51` positive `101 (+)` Goods Receipt records.
   - Flags overdue lots still held in Quality Inspection stock past 7 days (with configurable threshold and High Priority escalation for `> 14 Days`).

4. **Backup & SAP Templates**
   - Export/import saved baseline targets as JSON backups across machines.
   - Download ready-to-use `.xlsx` sample templates for FR Req, MB52, and MB51 directly from the **Baselines** dialog.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Production Build

```bash
npm run build
```

Static assets are generated in `dist/` with relative asset paths (`base: './'`), ready for GitHub Pages, Netlify, Vercel, or any static web server.

## Deploying to GitHub Pages

This repository includes a ready-to-use GitHub Actions workflow at `.github/workflows/deploy.yml`:

1. Push this repository to GitHub (default branch `main`).
2. Open your repository **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Every push to `main` automatically builds and publishes the app to your GitHub Pages URL.
