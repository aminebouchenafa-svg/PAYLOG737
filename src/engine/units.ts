import type { Cents, Minutes, MonthKey } from "./types";

// ---- Durées -------------------------------------------------------------

/** "4:45", "04:45", "4.45" (h.mm du portail), "4h45" → minutes. */
export function parseDuree(s: string | undefined | null): Minutes | null {
  if (s == null) return null;
  const t = String(s).trim().toLowerCase().replace("h", ":").replace(/\s/g, "");
  if (t === "") return null;
  const m = /^(\d{1,3})[:.](\d{1,2})$/.exec(t);
  if (m) {
    const mm = Number(m[2]);
    if (mm >= 60) return null;
    return Number(m[1]) * 60 + mm;
  }
  if (/^\d{1,3}$/.test(t)) return Number(t) * 60;
  return null;
}

export function fmtDuree(min: Minutes | null | undefined): string {
  if (min == null) return "—";
  const neg = min < 0;
  const a = Math.abs(min);
  return `${neg ? "−" : ""}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

/** Heures décimales au centième, comme sur le bulletin (85,96). */
export function minutesEnCentiemes(min: Minutes): number {
  return Math.round((min * 100) / 60);
}

export function fmtCentiemes(c: number): string {
  const s = (c / 100).toFixed(2).replace(".", ",");
  return s;
}

/** Durée entre deux heures "HH:MM" ; gère le passage de minuit. */
export function dureeEntre(dep?: string, arr?: string): Minutes | null {
  if (!dep || !arr) return null;
  const a = /^(\d{1,2}):(\d{2})$/.exec(dep);
  const b = /^(\d{1,2}):(\d{2})$/.exec(arr);
  if (!a || !b) return null;
  const d = Number(a[1]) * 60 + Number(a[2]);
  let r = Number(b[1]) * 60 + Number(b[2]);
  if (r < d) r += 24 * 60;
  return r - d;
}

export function traverseMinuit(dep?: string, arr?: string): boolean {
  if (!dep || !arr) return false;
  return arr < dep;
}

export function arrondiMultiple(min: Minutes, pas: number): Minutes {
  if (pas <= 1) return min;
  return Math.round(min / pas) * pas;
}

// ---- Montants -----------------------------------------------------------

/** a × b / d en entiers exacts, tronqué vers zéro (mode observé sur les bulletins). */
export function mulDivTronque(a: number, b: number, d: number): Cents {
  const r = (BigInt(Math.trunc(a)) * BigInt(Math.trunc(b))) / BigInt(Math.trunc(d));
  return Number(r);
}

/** Montant × taux (points de base), tronqué au centime. */
export function pct(montant: Cents, pdb: number): Cents {
  return mulDivTronque(montant, pdb, 10000);
}

export function fmtDZD(c: Cents | null | undefined, opts: { signe?: boolean } = {}): string {
  if (c == null) return "—";
  const neg = c < 0;
  const a = Math.abs(c);
  const ent = Math.floor(a / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  const dec = String(a % 100).padStart(2, "0");
  const sign = neg ? "−" : opts.signe && c > 0 ? "+" : "";
  return `${sign}${ent},${dec}`;
}

/** "1 197 057,70" / "1197057.70" / "319200" → centimes. */
export function parseDZD(s: string | null | undefined): Cents | null {
  if (s == null) return null;
  let t = String(s).trim().replace(/[\s\u202f\u00a0]/g, "").replace(/DZD|DA/gi, "");
  if (t === "") return null;
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  const neg = t.startsWith("-");
  const [e, d = ""] = t.replace("-", "").split(".");
  const v = Number(e) * 100 + Number((d + "00").slice(0, 2));
  return neg ? -v : v;
}

// ---- Mois ---------------------------------------------------------------

const MOIS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

export function addMonths(key: MonthKey, n: number): MonthKey {
  const [y, m] = key.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

export function moisLibelle(key: MonthKey, court = false): string {
  const [y, m] = key.split("-").map(Number);
  const n = MOIS[m - 1] ?? "?";
  return court ? `${n.slice(0, 4)}. ${y}` : `${n} ${y}`;
}

export function joursDuMois(key: MonthKey): number {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Heures saisies « 40:45 » (h:mm) ou « 165,17 » (décimales) → centièmes d'heure. */
export function parseHeuresCent(s: string | null | undefined): number | null {
  if (s == null) return null;
  const t = String(s).trim().replace(/\s/g, "").replace("h", ":");
  if (t === "") return null;
  if (t.includes(":")) { const m = parseDuree(t); return m == null ? null : minutesEnCentiemes(m); }
  const m = /^(\d{1,4})(?:[,.](\d{1,2}))?$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 100 + Number(((m[2] ?? "") + "00").slice(0, 2));
}
