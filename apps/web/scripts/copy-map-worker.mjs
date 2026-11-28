// MapLibre 6 builds its worker URL at runtime, which bundlers can't follow.
// Copy the worker next to the app's static files so `setWorkerUrl` can point at it.
// Runs before `dev` and `build`; the copy is git-ignored.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgPath = require.resolve("maplibre-gl/package.json");
const { version } = JSON.parse(readFileSync(pkgPath, "utf8"));
const from = join(dirname(pkgPath), "dist", "maplibre-gl-worker.mjs");
const to = join(import.meta.dirname, "..", "public", "vendor", `maplibre-gl-worker-${version}.mjs`);
mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
console.log(`map worker ready: /vendor/maplibre-gl-worker-${version}.mjs`);
