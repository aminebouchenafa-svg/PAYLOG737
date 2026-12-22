import { describe, expect, test } from "bun:test";
import { estimer, comparerBulletin, comparerEstimations, calculerIRG, diffActivites } from "../src/engine/calc";
import { BAREME_DEMO, IRG_DEFAUT, moisDemo } from "../src/engine/defaults";
import { parseCsv, exporter, importer, CSV_MODELE } from "../src/engine/io";
import { parseDZD, fmtDZD, parseDuree, minutesEnCentiemes } from "../src/engine/units";
import type { Bareme, MonthRecord } from "../src/engine/types";

const montant = (e: ReturnType<typeof estimer>, code: string) => e.rubriques.find((r) => r.code === code)?.montant;

describe("unités", () => {
  test("durées et montants", () => {
    expect(parseDuree("4.45")).toBe(285);
    expect(parseDuree("85:58")).toBe(5158);
    expect(minutesEnCentiemes(98 * 60 + 30)).toBe(9850);
    expect(parseDZD("1 197 057,70")).toBe(119705770);
    expect(fmtDZD(119705770)).toBe("1\u202f197\u202f057,70");
  });
});

describe("mois d'essai — calcul vérifiable à la main", () => {
  // Barème fictif : base 300 000 ; PHV 10 000/h ; hors base 1 000/h ; zone 20 % ; SS 9 %.
  // Programme : ligne 2:30+2:30 + 2:00+2:00 + 1:00+1:00 = 11:00
  //             instruction 2:00+2:00 (I) + 2:30+2:30 (C) = 9:00 ; simus 2 × 4:45 = 9:30
  // Décompté = max(80:00 ; 11:00) + 9:00 + 9:30 = 98:30 = 98,50 h
  const rec = moisDemo();
  const e = estimer(rec, "prevu", [BAREME_DEMO], true);

  test("heures décomptées", () => {
    expect(e.credits.ligneMin).toBe(11 * 60);
    expect(e.credits.instructionMin).toBe(9 * 60);
    expect(e.credits.simuMin).toBe(9 * 60 + 30);
    expect(e.credits.decompteMin).toBe(98 * 60 + 30);
    expect(e.moisPaie).toBe("2030-03");
  });

  test("rubriques", () => {
    expect(montant(e, "001")).toBe(30_000_000); // 300 000,00
    expect(montant(e, "063")).toBe(98_500_000); // 98,50 × 10 000
    expect(montant(e, "218")).toBe(6_000_000); // 20 % × 300 000
    expect(montant(e, "219")).toBe(19_700_000); // 20 % × 985 000
    expect(montant(e, "229")).toBe(4_000_000); // 4 h × 10 000
    expect(montant(e, "231")).toBe(1_000_000); // 10 h × 1 000
    expect(montant(e, "101")).toBe(9_252_000); // 9 % × 1 028 000
    expect(montant(e, "399")).toBe(30_611_800); // 92 200 + 35 % × 615 480 − 1 500
  });

  test("net", () => {
    expect(e.gains).toBe(159_200_000);
    expect(e.retenues).toBe(66_113_800);
    expect(e.net).toBe(93_086_200); // 930 862,00
    expect(e.partielle).toBe(false);
  });

  test("réalisé : contrôle en ligne du 19 annulé → écart", () => {
    const r: MonthRecord = { ...rec, realise: { ...rec.prevu, activites: rec.prevu.activites.filter((a) => a.date !== "2030-01-19") } };
    const er = estimer(r, "realise", [BAREME_DEMO], true);
    expect(er.credits.decompteMin).toBe(93 * 60 + 30);
    expect(er.net).toBe(89_720_200); // 897 202,00
    const ec = comparerEstimations(e, er);
    expect(ec.find((l) => l.code === "063")?.ecart).toBe(-5_000_000);
    expect(er.net - e.net).toBe(-3_366_000);
    const d = diffActivites(r.prevu, r.realise!);
    expect(d.filter((x) => x.kind === "suppression").length).toBe(2);

    // bulletin fictif : véhicule non prévu → « À rapprocher » et écart d'IRG
    r.realise!.vehicule = null;
    const cb = comparerBulletin(er, rec.bulletin!);
    expect(cb.find((l) => l.code === "090")?.statut).toBe("À rapprocher");
    expect(cb.find((l) => l.code === "063")?.ecart).toBe(0);
    expect(cb.find((l) => l.code === "399")?.ecart).toBe(29_582_800 - 29_337_800);
  });

  test("règle manquante → estimation partielle", () => {
    const b: Bareme = { ...BAREME_DEMO, phv: null };
    const p = estimer(rec, "prevu", [b], true);
    expect(p.partielle).toBe(true);
    expect(p.rubriques.find((r) => r.code === "063")?.statut).toBe("aconfirmer");
    expect(p.rubriques.find((r) => r.code === "399")?.statut).toBe("aconfirmer");
    expect(p.aConfirmer).toContain("Prix de l'heure de vol (PHV)");
    const b2: Bareme = { ...BAREME_DEMO, cotisation303: null };
    expect(estimer(rec, "prevu", [b2], true).partielle).toBe(true);
  });

  test("route sans TVT → bloc réel arrondi, à confirmer", () => {
    const b: Bareme = { ...BAREME_DEMO, tvtRoutes: { ...BAREME_DEMO.tvtRoutes } };
    delete b.tvtRoutes["ALG-LYS"];
    const p = estimer(rec, "prevu", [b], true);
    const l = p.credits.lignes.find((x) => x.id === "d4")!;
    expect(l.minutes).toBe(120); // 08:40→10:42 = 2:02 → 2:00
    expect(l.aConfirmer).toBe(true);
    expect(p.partielle).toBe(true);
  });
});

describe("IRG", () => {
  test("barème mensuel + abattement plafonné", () => {
    expect(calculerIRG(96_288_051, IRG_DEFAUT).net).toBe(31_570_800);
  });
});

describe("import / sauvegarde", () => {
  test("CSV avec aperçu et erreurs", () => {
    const r = parseCsv(CSV_MODELE + "\n31/01/2030;VOL;9;ALG;ORY;25:00;;;L;", ["VOL", "SIM", "DEB"]);
    expect(r.lignes.length).toBe(4);
    expect(r.lignes[0].activite?.de).toBe("ALG");
    expect(r.lignes[1].activite?.type).toBe("SIM");
    expect(r.lignes[3].erreurs.length).toBeGreaterThan(0);
    expect(r.lignes[3].activite).toBeNull();
    expect(parseCsv("date;type\n35/12/2026;VOL", ["VOL"]).lignes[0].activite).toBeNull();
  });
  test("export → import", () => {
    const s = exporter([moisDemo()], [BAREME_DEMO]);
    const i = importer(s);
    expect(i.ok).toBe(true);
    if (i.ok) expect(i.data.mois[0].prevu.activites.length).toBe(14);
    expect(importer("{}").ok).toBe(false);
  });
});
