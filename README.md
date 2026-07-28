# Zambia Farm Health Explorer (DE Africa)

Real satellite vegetation-health monitoring over farmland east of Lusaka, Zambia, powered by [Navara](https://navara.app/) 3D globe engine and [Digital Earth Africa](https://www.digitalearthafrica.org/) NDVI data.

## Quick Start

```bash
pnpm install
pnpm run dev
```

Opens at `http://localhost:8081`.

## Screenshots

| Intro & Overview | Field Inspector |
|:---:|:---:|
| ![Intro overview](public/screenshots/intro-overview.png) | ![Field inspector](public/screenshots/field-inspector.png) |

## Features

- **Real NDVI Data** — Digital Earth Africa's 30m-resolution vegetation index, bulk-downloaded via WCS for August of every year, 2019-2025
- **Year Picker** — Dropdown to instantly swap which year's NDVI overlay is displayed
- **Field Inspector** — Hold Shift and drag a box over any patch of land to read real mean/min/max NDVI for that exact area, computed instantly from a precomputed local grid (no network round trip)
- **Country + Province Boundaries** — Real Zambia national and provincial outlines for geographic context
- **Intro Modal** — Explains the project and the Digital Earth Africa / Rinato Space article that inspired it
- **Fly-to-Farmland** — One-click camera reset back to the farmland view after panning/zooming away
- **Real Terrain + Imagery** — Re:Earth quantized-mesh terrain draped with EOX Sentinel-2 cloudless imagery

## Tech Stack

| Layer | Technology |
|-------|------------|
| 3D Engine | [Navara](https://github.com/reearth/navara) (`@navaramap/three`) |
| Rendering | Three.js |
| Terrain | Re:Earth quantized-mesh (`terrain.reearth.land`) |
| Imagery | EOX Sentinel-2 cloudless WMTS |
| Vegetation Data | Digital Earth Africa `ndvi_anomaly` WCS (`ows.digitalearth.africa`) |
| Boundaries | geoBoundaries.org (Zambia ADM0/ADM1) |
| Build | Vite + TypeScript |

## Project Structure

```
src/
└── main.ts                  # Entry point — scene setup, layers, camera, and all UI wiring
public/
├── tiles/<year>/{z}/{x}/{y}.png   # Pre-tiled NDVI rasters, one folder per year (2019-2025)
├── data/
│   ├── ndvi-grid-<year>.bin       # Precomputed NDVI value grid per year, used by the field inspector
│   ├── zambia-adm0.geojson        # Zambia country boundary
│   └── zambia-adm1.geojson        # Zambia province (ADM1) boundaries
└── screenshots/              # README images
```

## Where the Data Comes From

All the vegetation data is real, sourced directly from Digital Earth Africa's satellite archive rather than generated or simulated. For each year from 2019 to 2025, we downloaded that August's NDVI (vegetation health) reading over the farmland area, turned it into a map image colored from tan (bare or stressed soil) to green (dense, healthy vegetation), and cut it into the small map tiles the app loads on demand.

Alongside those images, we kept a lightweight copy of the actual underlying numbers for each year. That's what powers the field inspector — when you drag a box on the map, the app isn't guessing from the picture, it's reading the real recorded vegetation values for that exact patch of ground.

2026's August data isn't available yet from Digital Earth Africa, which is why the year range stops at 2025.

## Usage

- **Drag** to rotate/pan the globe · **Scroll** to zoom
- **Year dropdown**: Pick any year from 2019-2025 to see that August's NDVI overlay
- **Shift + Drag**: Draw a box over any patch of farmland to read its real mean/min/max NDVI
- **Fly to farmland**: Snap the camera back to the farmland view from anywhere
- **Info (ⓘ)**: Attribution for terrain, imagery, NDVI data, and boundaries

## License

Dual-licensed under Apache 2.0 or MIT at your option.
