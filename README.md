# Tracker

A small React app made for phones. Entries are saved in the browser on your device and are not sent anywhere.

Live at https://alaspaa.github.io/Aibuildtest/

## Publishing

Every push or merge to `main` runs the lint, tests and build, then publishes to GitHub Pages. If a check fails, the live version stays as it was. Pull requests run the same checks without publishing.

This needs one setting, once: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Running it locally

Needs Node 22.22.2 or newer.

```
npm install
npm run dev
npm test
```
