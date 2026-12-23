// Module chargé à la demande pour lire les PDF (pdf.js, sans worker séparé).
// @ts-nocheck
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import * as worker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
globalThis.pdfjsWorker = worker;

export async function fragments(buf: ArrayBuffer): Promise<{ s: string; x: number; y: number; p: number }[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    for (const it of tc.items) if (it.str && it.str.trim()) out.push({ s: it.str, x: it.transform[4], y: it.transform[5], p });
  }
  return out;
}
