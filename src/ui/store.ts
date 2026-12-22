import React from "react";
import type { Bareme, MonthRecord, Version } from "../engine/types";
import { BAREME_DEMO, baremeVide, moisDemo } from "../engine/defaults";

// Deux espaces de stockage séparés : la démonstration ne touche jamais aux données personnelles.
const K_USER = "paylog737.user.v1";
const K_DEMO = "paylog737.demo.v1";
const K_PREFS = "paylog737.prefs.v1";

export interface Espace { mois: MonthRecord[]; baremes: Bareme[] }
export interface Prefs { demo: boolean; theme: "auto" | "sombre" | "clair"; mois: string | null; version: "prevu" | "realise" }

function lire<T>(k: string, def: T): T {
  try { const s = localStorage.getItem(k); return s ? (JSON.parse(s) as T) : def; } catch { return def; }
}
function ecrire(k: string, v: unknown): boolean {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
}

export function espaceDemoInitial(): Espace { return { mois: [], baremes: [BAREME_DEMO] }; }
function moisCourant(): string { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }
export function espaceUserInitial(): Espace { return { mois: [], baremes: [baremeVide("2026-01")] }; }

export function versionVide(): Version {
  return { activites: [], joursTravail: 30, joursConges: 0, congesMontant: null, horsBase: null, zone: null, vehicule: null, decompteForce: null };
}
export function moisVide(key: string): MonthRecord {
  return { key, prevu: versionVide(), realise: null, bulletin: null, maj: new Date().toISOString() };
}

export function useStore() {
  const [prefs, setPrefs] = React.useState<Prefs>(() => lire<Prefs>(K_PREFS, { demo: false, theme: "auto", mois: null, version: "prevu" }));
  const [user, setUser] = React.useState<Espace>(() => lire<Espace>(K_USER, espaceUserInitial()));
  const [demo, setDemo] = React.useState<Espace>(() => lire<Espace>(K_DEMO, espaceDemoInitial()));
  const [saveOk, setSaveOk] = React.useState(true);

  React.useEffect(() => { setSaveOk(ecrire(K_PREFS, prefs)); }, [prefs]);
  React.useEffect(() => { setSaveOk(ecrire(K_USER, user)); }, [user]);
  React.useEffect(() => { setSaveOk(ecrire(K_DEMO, demo)); }, [demo]);

  const espace = prefs.demo ? demo : user;
  const setEspace = prefs.demo ? setDemo : setUser;
  const moisKey = prefs.mois ?? espace.mois[espace.mois.length - 1]?.key ?? (prefs.demo ? "2030-01" : moisCourant());

  return {
    prefs, setPrefs, espace, setEspace, moisKey, saveOk,
    reinitDemo() { setDemo(espaceDemoInitial()); },
    chargerMoisDemo() {
      setDemo((d) => ({ ...d, mois: [...d.mois.filter((m) => m.key !== "2030-01"), moisDemo()] }));
      setPrefs((p) => ({ ...p, mois: "2030-01", version: "prevu" }));
    },
    majMois(key: string, f: (m: MonthRecord) => MonthRecord) {
      setEspace((e) => {
        const cur = e.mois.find((m) => m.key === key) ?? moisVide(key);
        const n = { ...f(cur), maj: new Date().toISOString() };
        const mois = [...e.mois.filter((m) => m.key !== key), n].sort((a, b) => a.key.localeCompare(b.key));
        return { ...e, mois };
      });
    },
  };
}
export type Store = ReturnType<typeof useStore>;
