// Build : un seul index.html autonome (JS + CSS en ligne) + service worker + manifest.
// Usage : bun run scripts/build.ts   (sortie : dist/ et docs/ pour GitHub Pages)
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";

const out = await Bun.build({
  entrypoints: ["src/main.tsx"],
  minify: true,
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
});
if (!out.success) { console.error(out.logs); process.exit(1); }
const js = await out.outputs[0].text();
const css = readFileSync("src/ui/styles.css", "utf8");
const outPdf = await Bun.build({ entrypoints: ["src/pdf-entry.ts"], minify: true, target: "browser", format: "esm" });
if (!outPdf.success) { console.error(outPdf.logs); process.exit(1); }
const pdfJs = await outPdf.outputs[0].text();
const version = createHash("sha256").update(js + css + pdfJs).digest("hex").slice(0, 10);


const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#05060a">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="PayLog 737">
<meta name="description" content="PayLog 737 — du roster à la paie.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<title>PayLog 737</title>
<meta name="claude:search" content="PayLog 737 est une application d'estimation de paie pour pilote de Boeing 737. On saisit ou importe le programme du mois, on compare le prévu et le réalisé, puis l'estimation au bulletin. Interface sombre façon cadran de montre, avec chiffres 7 segments néon.">
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>window.PAYLOG_VERSION=${JSON.stringify(version)};</script>
<script type="module">${js.replace(/<\/script/g, "<\\/script")}</script>
</body>
</html>`;

const manifest = {
  name: "PayLog 737",
  short_name: "PayLog 737",
  description: "Du roster à la paie.",
  start_url: "./",
  scope: "./",
  display: "standalone",
  orientation: "any",
  background_color: "#05060a",
  theme_color: "#05060a",
  lang: "fr",
  icons: [
    { src: "icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

const sw = `// PayLog 737 — service worker : tout est mis en cache au premier chargement.
const CACHE = "paylog737-${version}";
const FILES = ["./", "./index.html", "./pdf-aims.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request).then((res) => {
    if (res.ok && new URL(e.request.url).origin === location.origin) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return res;
  }).catch(() => caches.match("./index.html"))));
});
`;

for (const dir of ["dist", "docs"]) {
  if (existsSync(dir)) rmSync(dir, { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/index.html`, html);
  writeFileSync(`${dir}/sw.js`, sw);
  writeFileSync(`${dir}/pdf-aims.js`, pdfJs);
  writeFileSync(`${dir}/manifest.webmanifest`, JSON.stringify(manifest, null, 2));
  for (const f of ["icon-192.png", "icon-512.png", "apple-touch-icon.png"]) copyFileSync(`public/${f}`, `${dir}/${f}`);
  writeFileSync(`${dir}/.nojekyll`, "");
}
console.log(`OK · version ${version} · index.html ${(html.length / 1024).toFixed(0)} Ko · pdf-aims.js ${(pdfJs.length / 1024).toFixed(0)} Ko`);
