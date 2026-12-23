// Module chargé à la demande pour lire les PDF (pdf.js, sans worker séparé).
// @ts-nocheck
// Safari (iOS) ne sait pas parcourir un ReadableStream avec « for await » : on ajoute ce qui manque.
if (typeof ReadableStream !== "undefined" && !ReadableStream.prototype[Symbol.asyncIterator]) {
  ReadableStream.prototype[Symbol.asyncIterator] = async function* () {
    const r = this.getReader();
    try { for (;;) { const { done, value } = await r.read(); if (done) return; yield value; } } finally { r.releaseLock(); }
  };
}
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import * as worker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
globalThis.pdfjsWorker = worker;

async function texte(page) {
  // Lecture du flux à la main (getReader), compatible avec tous les navigateurs.
  const reader = page.streamTextContent().getReader();
  const items = [];
  for (;;) { const { done, value } = await reader.read(); if (done) break; items.push(...value.items); }
  return items;
}

export async function fragments(buf: ArrayBuffer): Promise<{ s: string; x: number; y: number; p: number }[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    for (const it of await texte(await doc.getPage(p))) if (it.str && it.str.trim()) out.push({ s: it.str, x: it.transform[4], y: it.transform[5], p });
  }
  return out;
}
