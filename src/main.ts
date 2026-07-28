import ThreeView, { vector3ToGeodetic, Color } from "@navaramap/three";
import {
  DefaultDescriptions,
  DefaultPlugin,
} from "@navaramap/three_default_plugin";

const view = new ThreeView<DefaultDescriptions>({ picking: true });

const defaultPlugin = new DefaultPlugin();
view.addPlugin(defaultPlugin);

await view.init();

defaultPlugin.addDefaultPhotorealScene();
view.atmosphere.date.setHours(10);
view.toneMappingExposure = 10;

// Real terrain (kept well under the maxZoom=18 black-screen threshold found
// earlier this session).
const terrain = view.addSource({
  type: "quantized-mesh",
  url: "https://terrain.reearth.land/cesium-mesh/ellipsoid/{z}/{x}/{y}.terrain",
  maxZoom: 12,
  requestVertexNormals: true,
});
view.addLayer({ type: "terrain", source: terrain, terrain: {} });

// Real satellite imagery base.
const imagery = view.addSource({
  type: "raster-tile",
  url:
    "https://tiles.maps.eox.at/wmts?layer=s2cloudless-2020_3857&style=default" +
    "&tilematrixset=g&Service=WMTS&Request=GetTile" +
    "&Version=1.0.0&Format=image%2Fjpeg" +
    "&TileMatrix={z}&TileCol={x}&TileRow={y}",
  maxZoom: 15,
});
view.addLayer({ type: "raster", source: imagery });

// Real Zambia country + province (ADM1) boundaries, so the wide overview
// during the intro has geographic context before flying into the farmland.
// Source: geoBoundaries.org (CC BY / CC BY 4.0 IGO), downloaded once and
// served locally as static assets — no live API dependency.
const [countryBoundaryData, provinceBoundaryData] = await Promise.all([
  fetch("/data/zambia-adm0.geojson").then((r) => r.json()),
  fetch("/data/zambia-adm1.geojson").then((r) => r.json()),
]);

// Polygon `outline`/`outlineShow` (per the type declarations, "supported
// only in GeoJSON") did not actually render any stroke here, despite the
// fill (`polygon.show`) rendering correctly — a real, currently-undocumented
// limitation, not a bug in this data. Converting each polygon ring to a
// LineString and rendering it as a `polyline` layer (the same approach
// nakasendo-trail/traffic-sim use for their routes/roads, proven working)
// sidesteps it.
function polygonRingsToLines(geojson: {
  features: { geometry: { type: string; coordinates: unknown } }[];
}) {
  const lines: {
    type: "Feature";
    geometry: { type: "LineString"; coordinates: unknown };
  }[] = [];
  for (const feature of geojson.features) {
    const { type, coordinates } = feature.geometry;
    const polygons =
      type === "MultiPolygon"
        ? (coordinates as unknown[])
        : type === "Polygon"
          ? [coordinates]
          : [];
    for (const polygon of polygons) {
      for (const ring of polygon as unknown[]) {
        lines.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: ring },
        });
      }
    }
  }
  return { type: "FeatureCollection" as const, features: lines };
}

view.addLayer({
  type: "geojson",
  data: polygonRingsToLines(countryBoundaryData),
  polyline: {
    color: new Color().setStyle("#ffffff"),
    width: 3,
    clampToGround: true,
  },
});

view.addLayer({
  type: "geojson",
  data: polygonRingsToLines(provinceBoundaryData),
  polyline: {
    color: new Color().setStyle("#ffdd33"),
    width: 1.5,
    clampToGround: true,
  },
});

// Digital Earth Africa's real NDVI mean product (datacube-ows, 30m native
// resolution over the same Lusaka farmland as the GIBS version).
// Note: DE Africa's own WMTS is unusable directly from a browser — its
// GetTile responses carry CORS headers, but its OPTIONS preflight response
// doesn't, so the fetch gets blocked. Its WCS (bulk-download) endpoint works,
// but only when requesting `format=application/x-netcdf` — the same
// GetCoverage request with `format=image/geotiff` silently returns NaN for
// the ndvi_mean/ndvi_std_anomaly bands (a clear_count band in the same file
// returns real values either way, which is what made this so confusing to
// track down). Downloaded NetCDF for every August 2019-2025 (2026's August
// isn't out yet — the coverage's time axis currently ends 2026-05-01),
// extracted ndvi_mean with gdal_translate, applied a color ramp with
// gdaldem color-relief, and tiled with gdal2tiles.py (zoom 8-12, matching
// the data's native ~30m/pixel resolution) — served locally from
// /public/tiles.
function ndviUrl(year: string) {
  return `/tiles/${year}/{z}/{x}/{y}.png`;
}

const YEARS = ["2019", "2020", "2021", "2022", "2023", "2024", "2025"];

// Pre-create one source per year; a single shared layer (below) swaps
// between them. Navara's raster material caps out at a handful of stacked
// texture layers, so creating 7 separate layers (one per year, all at once)
// isn't an option — swapping one layer's `source` is the same pattern used
// for the RainViewer radar frames in the okayama-weather demo this session.
const ndviSources = YEARS.map((year) =>
  view.addSource({ type: "raster-tile", url: ndviUrl(year), maxZoom: 12 }),
);

const ndviLayer = view.addLayer({
  type: "raster",
  source: ndviSources[0],
  raster: { opacity: 0.75, show: true },
});

// Start on a wide overview of Zambia and its provinces, so the intro modal
// has real geographic context behind it. The farmland fly-in happens once
// the user dismisses the modal (see below).
view.setCamera({
  lng: 27.8,
  lat: -13.5,
  height: 500000,
  heading: 0,
  pitch: -70,
  roll: 0,
});

// Pulled back a bit further (and pitched flatter/more top-down) than the
// original 25000/-55 so the whole downloaded NDVI bbox (28.2-28.6 lng,
// -15.5..-15.2 lat) fits in frame instead of running off the edges.
const FARM_CAMERA = {
  lng: 28.4,
  lat: -15.54,
  height: 45000,
  heading: 0,
  pitch: -65,
  roll: 0,
};

// Intro modal: explains the project and what inspired it. Dismissing it
// flies the camera in from the country overview to the farmland — this data
// is native ~30m resolution, so we can fly in close and still see real
// field-scale detail rather than a blur.
const introModal = document.querySelector<HTMLDivElement>("#intro-modal")!;
const introStartBtn =
  document.querySelector<HTMLButtonElement>("#intro-start")!;
introStartBtn.addEventListener("click", () => {
  introModal.style.display = "none";
  view.flyTo(FARM_CAMERA, 4000, 1600000);
});

// Lets the user get back to the farmland view after panning/zooming away —
// same target the intro modal flies to on dismiss.
const recenterBtn = document.querySelector<HTMLButtonElement>("#recenter-btn")!;
recenterBtn.addEventListener("click", () => {
  view.flyTo(FARM_CAMERA, 2500, 1600000);
});

// UI: pick a year from the dropdown to show its August NDVI.

const yearSelect = document.querySelector<HTMLSelectElement>("#year-select")!;

let currentYearIndex = 0;

function showYear(index: number) {
  currentYearIndex = index;
  ndviLayer.update({ source: ndviSources[index] });
}

yearSelect.addEventListener("change", () => {
  showYear(Number(yearSelect.value));
});

showYear(0);

// Field inspector: shift+drag a rectangle over the map to read real NDVI
// stats for that patch (coordinates + mean/min/max NDVI). The numbers come
// from a small precomputed grid exported from the same ndvi_mean GeoTIFF the
// tiles were rendered from (gdal_translate -outsize 400 0 -r average -of
// ENVI), not a live query — instant client-side lookup, no network round
// trip, at the cost of being limited to the area we already downloaded.
const GRID = {
  west: 28.2,
  north: -15.2,
  dLng: 0.001,
  dLat: -0.000808625336927226,
  width: 400,
  height: 371,
};
const RAD2DEG = 180 / Math.PI;

async function loadGrid(year: string): Promise<Float32Array> {
  const buf = await fetch(`/data/ndvi-grid-${year}.bin`).then((r) =>
    r.arrayBuffer(),
  );
  return new Float32Array(buf);
}

const grids = await Promise.all(YEARS.map(loadGrid));

function meanNdviInBbox(
  grid: Float32Array,
  minLng: number,
  minLat: number,
  maxLng: number,
  maxLat: number,
) {
  const colStart = Math.max(0, Math.floor((minLng - GRID.west) / GRID.dLng));
  const colEnd = Math.min(
    GRID.width - 1,
    Math.ceil((maxLng - GRID.west) / GRID.dLng),
  );
  const rowStart = Math.max(0, Math.floor((maxLat - GRID.north) / GRID.dLat));
  const rowEnd = Math.min(
    GRID.height - 1,
    Math.ceil((minLat - GRID.north) / GRID.dLat),
  );

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (let row = rowStart; row <= rowEnd; row++) {
    for (let col = colStart; col <= colEnd; col++) {
      const v = grid[row * GRID.width + col];
      if (!Number.isFinite(v)) continue;
      sum += v;
      min = Math.min(min, v);
      max = Math.max(max, v);
      count++;
    }
  }
  return count > 0 ? { mean: sum / count, min, max, count } : null;
}

const inspectPanel = document.querySelector<HTMLDivElement>("#inspect-panel")!;
const selectBox = document.querySelector<HTMLDivElement>("#select-box")!;
const uiEl = document.querySelector<HTMLDivElement>("#ui")!;

let dragStart: { x: number; y: number } | null = null;

function ndviLabel(v: number) {
  if (v < 0.2) return "bare / stressed soil";
  if (v < 0.4) return "sparse vegetation";
  if (v < 0.6) return "moderate vegetation";
  return "dense, healthy vegetation";
}

// Navara renders into its own `#navara-root` element appended elsewhere in
// the DOM, not inside `#main` (which stays empty/zero-height) — so this
// listener has to be on `window`, not `#main`, to actually see real drags
// over the visible map.
window.addEventListener("pointerdown", (e) => {
  if (!e.shiftKey || uiEl.contains(e.target as Node)) return;
  dragStart = { x: e.clientX, y: e.clientY };
  view.camera.options = {
    enableSpin: false,
    enableTilt: false,
    enableZoom: false,
  };
  selectBox.style.display = "block";
  selectBox.style.left = `${e.clientX}px`;
  selectBox.style.top = `${e.clientY}px`;
  selectBox.style.width = "0px";
  selectBox.style.height = "0px";
});

window.addEventListener("pointermove", (e) => {
  if (!dragStart) return;
  const left = Math.min(dragStart.x, e.clientX);
  const top = Math.min(dragStart.y, e.clientY);
  const width = Math.abs(e.clientX - dragStart.x);
  const height = Math.abs(e.clientY - dragStart.y);
  selectBox.style.left = `${left}px`;
  selectBox.style.top = `${top}px`;
  selectBox.style.width = `${width}px`;
  selectBox.style.height = `${height}px`;
});

window.addEventListener("pointerup", (e) => {
  if (!dragStart) return;
  const start = dragStart;
  dragStart = null;
  view.camera.options = {
    enableSpin: true,
    enableTilt: true,
    enableZoom: true,
  };
  selectBox.style.display = "none";

  const p1 = view.pickTerrainPosition(start.x, start.y);
  const p2 = view.pickTerrainPosition(e.clientX, e.clientY);
  if (!p1 || !p2) {
    inspectPanel.textContent =
      "That drag didn't land on terrain — try again over the map.";
    inspectPanel.style.display = "block";
    return;
  }
  const g1 = vector3ToGeodetic(p1);
  const g2 = vector3ToGeodetic(p2);
  const lng1 = g1.lng * RAD2DEG;
  const lat1 = g1.lat * RAD2DEG;
  const lng2 = g2.lng * RAD2DEG;
  const lat2 = g2.lat * RAD2DEG;
  const minLng = Math.min(lng1, lng2);
  const maxLng = Math.max(lng1, lng2);
  const minLat = Math.min(lat1, lat2);
  const maxLat = Math.max(lat1, lat2);

  const grid = grids[currentYearIndex];
  const stats = meanNdviInBbox(grid, minLng, minLat, maxLng, maxLat);

  if (!stats) {
    inspectPanel.textContent =
      "No NDVI data available for that patch (outside the downloaded bbox).";
  } else {
    inspectPanel.innerHTML =
      `<div style="opacity: 0.7; font-size: 11px;">Area (SW corner → NE corner, lat/lng)</div>` +
      `<b>${minLat.toFixed(4)}, ${minLng.toFixed(4)}</b> → <b>${maxLat.toFixed(4)}, ${maxLng.toFixed(4)}</b><br>` +
      `<div style="opacity: 0.7; font-size: 11px; margin-top: 8px;">` +
      `Mean NDVI — average vegetation-health score (−1 to 1) across the box; higher = greener/healthier` +
      `</div>` +
      `<b>${stats.mean.toFixed(3)} (${ndviLabel(stats.mean)})</b><br>` +
      `<div style="opacity: 0.7; font-size: 11px; margin-top: 8px;">` +
      `Range — lowest to highest NDVI among the ${stats.count} individual 30m pixels in the box (shows how uniform the patch is)` +
      `</div>` +
      `<b>${stats.min.toFixed(3)} – ${stats.max.toFixed(3)}</b>`;
  }
  inspectPanel.style.display = "block";
});

// Attribution

view.attribution?.add([
  {
    attributionHtml: `<a href="https://s2maps.eu">Sentinel-2 cloudless 2020</a> by <a href="https://eox.at">EOX IT Services GmbH</a> (contains modified Copernicus Sentinel data 2020)`,
  },
  {
    attribution: "© Re:Earth Terrain",
    attributionUrl: "https://terrain.reearth.land/",
  },
  {
    attribution: "NDVI: Digital Earth Africa (ndvi_anomaly WCS, 30m)",
    attributionUrl: "https://www.digitalearthafrica.org/",
  },
  {
    attribution: "Boundaries: geoBoundaries.org (CC BY 4.0 / CC BY 3.0 IGO)",
    attributionUrl: "https://www.geoboundaries.org/",
  },
]);
