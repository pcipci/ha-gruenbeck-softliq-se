// Builds the single file that Home Assistant loads.
//
//   npm install      (once, fetches esbuild)
//   node build.mjs   -> ../custom_components/gruenbeck_cloud_se/frontend/
//                       gruenbeck-card.js    the card
//                       meter/reader.js      reads a photo of a water meter
//                       meter/types/*.json   the known water meters
//
// The version shown in the browser console is taken from the manifest of
// the integration, so there is only one place to change it.
// Optional arguments: node build.mjs <output file> <manifest.json>
import { build } from "esbuild";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const here = path.dirname(fileURLToPath(import.meta.url));
const integration = path.join(here, "..", "custom_components", "gruenbeck_cloud_se");
const out = process.argv[2] || path.join(integration, "frontend", "gruenbeck-card.js");
const manifest = process.argv[3] || path.join(integration, "manifest.json");
const version = JSON.parse(readFileSync(manifest, "utf8")).version;

// Every file in src/meter/types/ is a water meter, its name is the id
const typeDir = path.join(here, "src", "meter", "types");
const typeFiles = readdirSync(typeDir).filter((f) => f.endsWith(".json")).sort();
// The card itself needs only what it shows: the name and where rolls and dials are
const types = typeFiles.map((f) => {
  const { name, dials, digits, star } = JSON.parse(readFileSync(path.join(typeDir, f), "utf8"));
  return { id: f.slice(0, -5), name, dials, digits, star };
});

const banner = { js: "/* Gruenbeck card - built file. Edit the sources in card/src/, then run card/build.mjs. */" };
await build({
  entryPoints: [path.join(here, "src", "index.js")],
  bundle: true,
  format: "iife",
  target: "es2020",
  charset: "utf8",
  outfile: out,
  define: { __CARD_VERSION__: JSON.stringify(version), __METER_TYPES__: JSON.stringify(types) },
  banner,
});

const meterOut = path.join(path.dirname(out), "meter");
await build({
  entryPoints: [path.join(here, "src", "meter", "index.js")],
  bundle: true,
  format: "esm",
  target: "es2020",
  charset: "utf8",
  outfile: path.join(meterOut, "reader.js"),
  banner,
});
rmSync(path.join(meterOut, "types"), { recursive: true, force: true });
mkdirSync(path.join(meterOut, "types"), { recursive: true });
for (const f of typeFiles) copyFileSync(path.join(typeDir, f), path.join(meterOut, "types", f));
console.log("built", out, "version", version);
