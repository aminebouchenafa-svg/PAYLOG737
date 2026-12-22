import type { Activity, Bareme, MonthRecord, Role } from "./types";
import { parseDuree, uid } from "./units";

// ---- Import CSV ---------------------------------------------------------------

export interface CsvLigne { n: number; activite: Activity | null; erreurs: string[]; brut: string }

const ALIAS: Record<string, string> = {
  date: "date", jour: "date",
  type: "type", activite: "type", code: "type",
  vol: "vol", flight: "vol", numero: "vol",
  de: "de", from: "de", depart: "de", dep_apt: "de",
  a: "a", to: "a", arrivee: "a", arr_apt: "a",
  dep: "dep", std: "dep", heure_dep: "dep", off: "dep",
  arr: "arr", sta: "arr", heure_arr: "arr", on: "arr",
  bloc: "bloc", block: "bloc", tv: "bloc",
  nuit: "nuit", night: "nuit",
  tvt: "tvt",
  role: "role", position: "role",
  tz: "tz", fuseau: "tz",
  note: "note", remarque: "note",
};

function norm(h: string): string {
  return h.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z_]/g, "");
}

function splitLigne(l: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === sep && !q) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

function dateValide(y: number, mo: number, d: number): boolean {
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
function parseDate(s: string): string | null {
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return dateValide(+m[1], +m[2], +m[3]) ? s : null;
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s);
  if (m && dateValide(+m[3], +m[2], +m[1])) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

function heure(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s.replace(/^A/i, "").trim();
  const m = /^(\d{1,2})[:h]?(\d{2})$/.exec(t);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export function parseCsv(texte: string, typesConnus: string[]): { lignes: CsvLigne[]; colonnes: string[] } {
  const rows = texte.replace(/\r/g, "").split("\n").filter((l) => l.trim() !== "");
  if (rows.length === 0) return { lignes: [], colonnes: [] };
  const sep = (rows[0].match(/;/g)?.length ?? 0) >= (rows[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const head = splitLigne(rows[0], sep).map((h) => ALIAS[norm(h)] ?? norm(h));
  const lignes: CsvLigne[] = [];
  rows.slice(1).forEach((r, i) => {
    const cells = splitLigne(r, sep);
    const g = (k: string) => { const j = head.indexOf(k); return j >= 0 ? cells[j] ?? "" : ""; };
    const erreurs: string[] = [];
    const date = parseDate(g("date"));
    if (!date) erreurs.push(`date invalide « ${g("date")} »`);
    const type = (g("type") || "VOL").toUpperCase();
    if (!typesConnus.includes(type)) erreurs.push(`type inconnu « ${type} » (sera créé « à définir »)`);
    const dep = heure(g("dep")), arr = heure(g("arr"));
    if (g("dep") && !dep) erreurs.push(`heure départ invalide « ${g("dep")} »`);
    if (g("arr") && !arr) erreurs.push(`heure arrivée invalide « ${g("arr")} »`);
    const blocTxt = g("bloc"), bloc = parseDuree(blocTxt);
    if (blocTxt && bloc == null) erreurs.push(`bloc invalide « ${blocTxt} »`);
    const tvtTxt = g("tvt"), tvt = parseDuree(tvtTxt);
    const nuit = parseDuree(g("nuit"));
    const roleTxt = g("role").toUpperCase();
    const role = (["L", "I", "C", "E"].includes(roleTxt) ? roleTxt : undefined) as Role | undefined;
    if (roleTxt && !role) erreurs.push(`rôle inconnu « ${roleTxt} »`);
    const bloquant = erreurs.some((e) => !e.startsWith("type inconnu"));
    lignes.push({
      n: i + 2,
      brut: r,
      erreurs,
      activite: date && !bloquant ? {
        id: uid(), date, type, vol: g("vol") || undefined, de: g("de").toUpperCase() || undefined, a: g("a").toUpperCase() || undefined,
        depUtc: dep, arrUtc: arr, blocMin: bloc ?? undefined, tvtMin: tvt ?? undefined, nuitMin: nuit ?? undefined,
        role, tz: g("tz") || undefined, note: g("note") || undefined,
      } : null,
    });
  });
  return { lignes, colonnes: head };
}

export const CSV_MODELE = `date;type;vol;de;a;dep;arr;bloc;role;note
2030-01-03;VOL;1000;ALG;ORY;07:00;09:35;;L;
2030-01-05;SIM;;;;08:45;13:15;;I;Séance QT
2030-01-22;DEB;;;;08:00;15:00;;;Bureau`;

// ---- Sauvegarde --------------------------------------------------------------

export interface Sauvegarde { app: "PayLog737"; version: 1; exporteLe: string; mois: MonthRecord[]; baremes: Bareme[] }

export function exporter(mois: MonthRecord[], baremes: Bareme[]): string {
  const s: Sauvegarde = { app: "PayLog737", version: 1, exporteLe: new Date().toISOString(), mois, baremes };
  return JSON.stringify(s, null, 2);
}

export function importer(texte: string): { ok: true; data: Sauvegarde } | { ok: false; erreur: string } {
  let j: unknown;
  try { j = JSON.parse(texte); } catch { return { ok: false, erreur: "Fichier illisible (JSON invalide)." }; }
  const o = j as Partial<Sauvegarde> & { validFrom?: string };
  // Un barème seul est aussi accepté
  if (o && typeof o === "object" && "validFrom" in o && "phv" in o) {
    return { ok: true, data: { app: "PayLog737", version: 1, exporteLe: "", mois: [], baremes: [o as unknown as Bareme] } };
  }
  if (!o || o.app !== "PayLog737") return { ok: false, erreur: "Ce fichier n'est pas une sauvegarde PayLog 737." };
  if (!Array.isArray(o.mois) || !Array.isArray(o.baremes)) return { ok: false, erreur: "Sauvegarde incomplète." };
  for (const m of o.mois) {
    if (!/^\d{4}-\d{2}$/.test(m.key) || !m.prevu || !Array.isArray(m.prevu.activites)) return { ok: false, erreur: `Mois invalide : ${m.key}` };
  }
  return { ok: true, data: o as Sauvegarde };
}
