// Copies the static front end into dist/ for the Capacitor wrapper (npm run build:web).
// The website itself is served by Flask from the repo root; this only builds the native bundle.
//   CC_API_BASE=https://example.onrender.com npm run build:web   (default: live site)
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist");
const apiBase = (process.env.CC_API_BASE || "https://slot-yqoa.onrender.com").replace(/\/$/, "");
if (!/^https:\/\//.test(apiBase)) throw new Error("CC_API_BASE must be an https:// URL");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const files = readdirSync(root).filter((f) => f === "index.html" || f === "fx.css" || f === "styles.css" || f === "manifest.webmanifest" || (f.endsWith(".js") && f !== "sw.js"));
for (const f of files) cpSync(join(root, f), join(out, f));
for (const d of ["css", "assets", "i18n"]) { // i18n/: string catalogs fetched by i18n.js (/i18n/<code>.json)
  if (!existsSync(join(root, d))) continue;
  cpSync(join(root, d), join(out, d), {
    recursive: true,
    filter: (src) => !/[\\/]assets[\\/]_src([\\/]|$)/.test(src) && !/\.(psd|blend|xcf)$/i.test(src),
  });
}

// Native shell: loaded first in <head>, before app.js.
const shell = readFileSync(join(root, "native", "native-shell.js"), "utf8");
writeFileSync(join(out, "native-shell.js"), `window.__CC_API_BASE__=${JSON.stringify(apiBase)};\n${shell}`);
const idx = join(out, "index.html");
let html = readFileSync(idx, "utf8");
if (!html.includes("native-shell.js")) html = html.replace("<head>", '<head>\n  <script src="native-shell.js"></script>');
// Optional free-coin reminders (Android only): its own file, never loaded by the website.
cpSync(join(root, "native", "reminders.js"), join(out, "reminders.js"));
if (!html.includes("reminders.js")) html = html.replace("</body>", '  <script src="reminders.js"></script>\n</body>');
writeFileSync(idx, html);

console.log(`dist/ ready: ${files.length} root files + css/ + assets/ (API base ${apiBase})`);
