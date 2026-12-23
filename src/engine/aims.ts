// Lecture du « Personal Crew Schedule Report » AIMS (PDF) à partir des fragments de texte positionnés.
// Le calendrier est une grille : une colonne par jour (en-tête « jj/mm »), lue de haut en bas.
import type { Activity, Role } from "./types";
import { uid } from "./units";

export interface Fragment { s: string; x: number; y: number; p: number }
export interface ResultatAims {
  periode: { debut: string; fin: string } | null;
  mois: string | null; // "YYYY-MM" du début de période
  activites: Activity[];
  avertissements: string[];
  totaux: Record<string, string>;
}

const RE_TIME = /^A?(\d{2}):(\d{2})$/;
const RE_FLT = /^\d{3,4}[A-Z]?$/;
const RE_APT = /^\*?[A-Z]{3}$/;
const RE_ROLE = /^\((N|E|n|e)\)$/;
const RE_TYPE = /^\[.+\]$/;

function heure(t: string): string { const m = RE_TIME.exec(t)!; return `${m[1]}:${m[2]}`; }

function typeSol(code: string): { type: string; role?: Role; note?: string } | null {
  const c = code.replace(/^\//, "").toUpperCase();
  if (c === "" || c === "RH" || c === "OFF" || c === "REP") return null; // repos : rien à valoriser
  if (/^ING\d*$/.test(c) || /^SIM/.test(c) || /^FFS/.test(c)) return { type: "SIM", role: "I", note: `Simulateur ${c}` };
  if (c === "DEB") return { type: "DEB", note: "Bureau" };
  if (/^(CP|CA|CONG|CGE|CONGE)$/.test(c)) return { type: "CP", note: c };
  if (/^(RES|R\d|RSV)$/.test(c)) return { type: "RES", note: c };
  return { type: "STG", note: c };
}

export function parseAims(frags: Fragment[]): ResultatAims {
  const av: string[] = [];
  const titre = frags.find((f) => /\d{2}\/\d{2}\/\d{4}\s*-\s*\d{2}\/\d{2}\/\d{4}/.test(f.s));
  let periode: ResultatAims["periode"] = null;
  if (titre) {
    const m = /(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(titre.s)!;
    periode = { debut: `${m[3]}-${m[2]}-${m[1]}`, fin: `${m[6]}-${m[5]}-${m[4]}` };
  } else av.push("Période du rapport introuvable : vérifiez qu'il s'agit d'un « Personal Crew Schedule Report ».");
  const an0 = periode ? Number(periode.debut.slice(0, 4)) : new Date().getFullYear();
  const mois0 = periode ? Number(periode.debut.slice(5, 7)) : 1;

  // Page du calendrier : celle qui porte la rangée d'en-têtes « jj/mm »
  const pages = [...new Set(frags.map((f) => f.p))];
  const activites: Activity[] = [];
  const totaux: Record<string, string> = {};
  for (const p of pages) {
    const fp = frags.filter((f) => f.p === p);
    const hdrs = fp.filter((f) => /^\d{2}\/\d{2}$/.test(f.s.trim()));
    if (hdrs.length < 5) continue;
    const yH = mode(hdrs.map((h) => Math.round(h.y)));
    const cols = hdrs.filter((h) => Math.abs(h.y - yH) < 3).sort((a, b) => a.x - b.x).map((h) => {
      const [d, m] = h.s.trim().split("/").map(Number);
      const an = m < mois0 ? an0 + 1 : an0;
      return { x: h.x, date: `${an}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
    });
    const fRow = fp.find((f) => f.s.trim() === "F" && f.x < cols[0].x);
    const yBas = fRow ? fRow.y + 2 : 0;
    const yHaut = yH - 12; // sous la ligne des jours de la semaine
    const corps = fp.filter((f) => f.y < yHaut && f.y > yBas && f.x > cols[0].x - 15);
    const parCol = cols.map(() => [] as Fragment[]);
    for (const f of corps) {
      let best = 0, dist = Infinity;
      cols.forEach((c, i) => { const d = Math.abs(f.x - c.x); if (d < dist) { dist = d; best = i; } });
      if (dist < 20) parCol[best].push(f);
    }

    // Machine à états colonne par colonne (l'état « en attente » traverse minuit)
    let attenteVol: Activity | null = null;
    let attenteSol: Activity | null = null;
    cols.forEach((col, ci) => {
      const toks = parCol[ci].sort((a, b) => b.y - a.y || a.x - b.x).map((f) => f.s.trim()).filter((s) => s && s !== "N" && s !== "E");
      let i = 0;
      let dernier: Activity | null = null;
      const next = () => toks[i++];
      const peek = () => toks[i];
      while (i < toks.length) {
        const t = next();
        if (t === "↓") {
          if (attenteVol) {
            const v: Activity = attenteVol; attenteVol = null;
            if (peek() && RE_APT.test(peek())) v.a = next().replace("*", "");
            if (peek() && RE_TIME.test(peek())) v.arrUtc = heure(next());
            activites.push(v); dernier = v;
          } else if (attenteSol) {
            const g: Activity = attenteSol; attenteSol = null;
            if (peek() && RE_TIME.test(peek())) g.arrUtc = heure(next());
            activites.push(g); dernier = g;
          }
          continue;
        }
        if (t === "Delay") { if (peek() && RE_TIME.test(peek())) next(); continue; }
        if (RE_ROLE.test(t)) { if (dernier && dernier.type === "VOL") dernier.role = /n/i.test(t) ? "I" : "C"; continue; }
        if (RE_TYPE.test(t) || t === "/" || RE_TIME.test(t) || t === "→") continue; // appareil, heures de présentation/fin
        if (RE_FLT.test(t)) {
          const v: Activity = { id: uid(), date: col.date, type: "VOL", vol: t, role: "L" };
          if (peek() && RE_TIME.test(peek())) v.depUtc = heure(next());
          if (peek() && RE_APT.test(peek())) { const d = next(); if (d.startsWith("*")) { v.type = "MEP"; v.note = "Mise en place (DH)"; } v.de = d.replace("*", ""); }
          if (peek() === "→") { next(); attenteVol = v; continue; }
          if (peek() && RE_APT.test(peek())) v.a = next().replace("*", "");
          if (peek() && RE_TIME.test(peek())) v.arrUtc = heure(next());
          if (!v.de || !v.a) av.push(`Vol ${t} du ${col.date} incomplet : à vérifier.`);
          activites.push(v); dernier = v;
          continue;
        }
        // Code sol (DEB, ING2, SMS, /RH, CP…)
        const ts = typeSol(t);
        const deb = peek() && RE_TIME.test(peek()) ? heure(next()) : undefined;
        if (!ts) continue;
        const g: Activity = { id: uid(), date: col.date, type: ts.type, role: ts.role, note: ts.note, depUtc: deb };
        if (deb && peek() === "→") { next(); attenteSol = g; continue; }
        if (deb && peek() && RE_TIME.test(peek())) g.arrUtc = heure(next());
        activites.push(g); dernier = g;
      }
    });
    if (attenteVol) { av.push(`Vol ${(attenteVol as Activity).vol} sans arrivée (fin de période).`); activites.push(attenteVol); }
    if (attenteSol) activites.push(attenteSol);
  }

  // Totaux (Block Hours, Time Away From Base…) : valeurs « hh:mm » sous les libellés
  const lib = ["Block Hours", "Duty Hours", "Night Hours", "Dead Head", "Time Away", "Out Of Base"];
  for (const l of lib) {
    const f = frags.find((x) => x.s.startsWith(l));
    if (!f) continue;
    const v = frags.filter((x) => x.p === f.p && /^\d{1,3}:\d{2}$/.test(x.s.trim()) && Math.abs(x.x - f.x) < 12 && x.y < f.y && f.y - x.y < 40).sort((a, b) => b.y - a.y)[0]
      ?? frags.filter((x) => x.p === f.p + 1 && /^\d{1,3}:\d{2}$/.test(x.s.trim()) && Math.abs(x.x - f.x) < 12).sort((a, b) => b.y - a.y)[0];
    if (v) totaux[l] = v.s.trim();
  }
  if (activites.length === 0) av.push("Aucune activité reconnue dans le calendrier.");
  activites.sort((a, b) => (a.date + (a.depUtc ?? "")).localeCompare(b.date + (b.depUtc ?? "")));
  return { periode, mois: periode ? periode.debut.slice(0, 7) : null, activites, avertissements: av, totaux };
}

function mode(xs: number[]): number {
  const c = new Map<number, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0][0];
}
