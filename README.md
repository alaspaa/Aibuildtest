# Tracker

A live map of Helsinki region (HSL) buses, trams, metro, trains and ferries, made for phones. It is a personal project and not an HSL product.

Live at https://alaspaa.github.io/Aibuildtest/

## Data

- Vehicle positions come from HSL's open [high-frequency positioning feed](https://digitransit.fi/en/developers/apis/5-realtime-api/vehicle-positions/high-frequency-positioning/), licensed under CC BY 4.0. The browser connects to it directly, without a key.
- Stops, times and route paths come from HSL's [timetable package](https://www.hsl.fi/en/opendata) (GTFS), also CC BY 4.0. `npm run routes` turns it into one small file per route.
- The background map comes from [OpenStreetMap](https://www.openstreetmap.org/copyright)'s own tile server, under its [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- "Near me" uses your location only inside your browser. Once the browser allows it, the map also opens there. Otherwise it opens at the last view, which is saved in the browser.
- Without a location, no vehicles are loaded until you choose a type or a line. The chosen types are saved in the browser.

## Publishing

Every push or merge to `main` runs the lint, tests and build, then publishes to GitHub Pages. If a check fails, the live version stays as it was. Pull requests run the same checks without publishing.

It also publishes every morning, to pick up the day's timetable. GitHub pauses this after 60 days without activity in the repository, and the Actions tab can turn it back on.

This needs one setting, once: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Running it locally

Needs Node 22.22.2 or newer.

```
npm install
npm run routes  # needs unzip, downloads about 70 MB
npm run dev
npm test
```
