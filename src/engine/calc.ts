import type {
  Activity, ActivityType, Bareme, Cents, CreditLigne, Credits, Estimation,
  MonthKey, MonthRecord, Rubrique, Version,
} from "./types";
import {
  addMonths, arrondiMultiple, dureeEntre, fmtCentiemes, fmtDuree, fmtDZD,
  joursDuMois, minutesEnCentiemes, mulDivTronque, pct, traverseMinuit,
} from "./units";

export function choisirBareme(baremes: Bareme[], moisPaie: MonthKey, demo: boolean): Bareme | null {
  const c = baremes
    .filter((b) => !!b.demo === demo && b.validFrom <= moisPaie)
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
  return c[0] ?? null;
}

export function typeDe(b: Bareme | null, code: string): ActivityType | undefined {
  return b?.types.find((t) => t.code === code);
}

export function blocDe(a: Activity): number | null {
  return a.blocMin ?? dureeEntre(a.depUtc, a.arrUtc);
}

// ---- Heures décomptées ---------------------------------------------------

export function calculerCredits(v: Version, b: Bareme | null, moisKey: MonthKey): Credits {
  const lignes: CreditLigne[] = [];
  const aConfirmer: string[] = [];
  const dernierJour = `${moisKey}-${String(joursDuMois(moisKey)).padStart(2, "0")}`;

  for (const a of [...v.activites].sort((x, y) => (x.date + (x.depUtc ?? "")).localeCompare(y.date + (y.depUtc ?? "")))) {
    const t = typeDe(b, a.type);
    const trait = t?.traitement ?? "adefinir";
    const lib = [t?.libelle ?? a.type, a.vol, a.de && a.a ? `${a.de}–${a.a}` : ""].filter(Boolean).join(" ");
    if (trait === "ligne") {
      const route = a.de && a.a ? `${a.de.toUpperCase()}-${a.a.toUpperCase()}` : "";
      let minutes = 0;
      let source = "";
      let conf = false;
      if (a.tvtMin != null) {
        minutes = a.tvtMin;
        source = "TVT saisie";
      } else if (b && route && b.tvtRoutes[route] != null) {
        minutes = b.tvtRoutes[route];
        source = `TVT ${route}`;
      } else {
        const bloc = blocDe(a);
        if (bloc == null) {
          conf = true;
          source = "bloc inconnu";
        } else {
          minutes = arrondiMultiple(bloc, b?.arrondiEtapeMin ?? 5);
          source = `bloc réel ${fmtDuree(bloc)} → TVT ${route || "?"} à confirmer`;
          conf = true;
        }
      }
      if (conf) aConfirmer.push(`TVT de la route ${route || lib} (${a.date})`);
      if (a.date === dernierJour && traverseMinuit(a.depUtc, a.arrUtc) && !b?.rattachement) {
        aConfirmer.push(`Rattachement du vol ${a.vol ?? route} à cheval sur la fin du mois`);
        conf = true;
      }
      const role = a.role ?? "L";
      const categorie = role === "I" || role === "C" ? "instruction" : role === "E" ? "ligne" : "ligne";
      lignes.push({ id: a.id, date: a.date, libelle: `${lib} (${role})`, minutes, centiemes: minutesEnCentiemes(minutes), categorie, source, aConfirmer: conf });
    } else if (trait === "simu") {
      if (a.role === "I" || a.role === "C" || a.role == null) {
        if (b?.simCreditMin == null) {
          aConfirmer.push("Crédit d'une séance simulateur instructeur");
          lignes.push({ id: a.id, date: a.date, libelle: lib, minutes: 0, centiemes: minutesEnCentiemes(0), categorie: "simu", source: "forfait inconnu", aConfirmer: true });
        } else {
          lignes.push({ id: a.id, date: a.date, libelle: lib, minutes: b.simCreditMin, centiemes: minutesEnCentiemes(b.simCreditMin), categorie: "simu", source: `forfait simu ${fmtDuree(b.simCreditMin)}`, aConfirmer: false });
        }
      } else {
        aConfirmer.push(`Simulateur en tant qu'élève (${a.date})`);
        lignes.push({ id: a.id, date: a.date, libelle: lib, minutes: 0, centiemes: minutesEnCentiemes(0), categorie: "adefinir", source: "élève : traitement à définir", aConfirmer: true });
      }
    } else if (trait === "adefinir") {
      lignes.push({ id: a.id, date: a.date, libelle: lib, minutes: 0, centiemes: minutesEnCentiemes(0), categorie: "adefinir", source: "traitement paie à définir", aConfirmer: false });
    } else {
      lignes.push({ id: a.id, date: a.date, libelle: lib, minutes: 0, centiemes: minutesEnCentiemes(0), categorie: "aucune", source: "pas d'heures de vol", aConfirmer: false });
    }
  }

  const sum = (c: CreditLigne["categorie"]) => lignes.filter((l) => l.categorie === c).reduce((s, l) => s + l.minutes, 0);
  const sumC = (c: CreditLigne["categorie"]) => lignes.filter((l) => l.categorie === c).reduce((s, l) => s + l.centiemes, 0);
  const parEl = (b?.conversion ?? "parElement") === "parElement";
  const C = (cat: CreditLigne["categorie"], min: number) => (parEl ? sumC(cat) : minutesEnCentiemes(min));
  const ligneMin = sum("ligne");
  const instructionMin = sum("instruction");
  const simuMin = sum("simu");
  let decompteMin: number | null = null;
  let decompteCent: number | null = null;
  let formule = "";
  let garantieAppliquee = false;
  const g = b?.garantie;
  if (!b || !g) {
    aConfirmer.push("Barème absent");
  } else if (g.mode === "aucune") {
    decompteMin = ligneMin + instructionMin + simuMin;
    decompteCent = C("ligne", ligneMin) + C("instruction", instructionMin) + C("simu", simuMin);
    formule = `ligne ${fmtDuree(ligneMin)} + instruction ${fmtDuree(instructionMin)} + simu ${fmtDuree(simuMin)}`;
  } else if (g.minutes == null) {
    aConfirmer.push("Durée du minimum garanti");
  } else if (g.mode === "instructeur") {
    const base = Math.max(g.minutes, ligneMin);
    garantieAppliquee = g.minutes > ligneMin;
    decompteMin = base + instructionMin + simuMin;
    const lc = C("ligne", ligneMin), gc = minutesEnCentiemes(g.minutes);
    decompteCent = (garantieAppliquee ? gc : lc) + C("instruction", instructionMin) + C("simu", simuMin);
    formule = `max(garantie ${fmtDuree(g.minutes)} ; ligne ${fmtDuree(ligneMin)}) + instruction ${fmtDuree(instructionMin)} + simu ${fmtDuree(simuMin)}`;
  } else {
    const tot = ligneMin + instructionMin + simuMin;
    garantieAppliquee = g.minutes > tot;
    decompteMin = Math.max(g.minutes, tot);
    const tc = C("ligne", ligneMin) + C("instruction", instructionMin) + C("simu", simuMin);
    decompteCent = garantieAppliquee ? minutesEnCentiemes(g.minutes) : tc;
    formule = `max(garantie ${fmtDuree(g.minutes)} ; total ${fmtDuree(tot)})`;
  }
  return { lignes, ligneMin, instructionMin, simuMin, garantieAppliquee, decompteMin, decompteCent, formule, aConfirmer };
}

// ---- IRG ----------------------------------------------------------------

export function calculerIRG(baseImposable: Cents, irg: NonNullable<Bareme["irg"]>): { base: Cents; brut: Cents; abattement: Cents; net: Cents } {
  const base = Math.max(0, Math.floor(baseImposable / irg.arrondiBase) * irg.arrondiBase);
  let brut = 0;
  let bas = 0;
  for (const t of irg.tranches) {
    const haut = t.jusqua ?? Number.MAX_SAFE_INTEGER;
    if (base > bas) brut += mulDivTronque(Math.min(base, haut) - bas, t.taux, 10000);
    bas = haut;
    if (base <= haut) break;
  }
  let abattement = 0;
  if (irg.abattement) {
    abattement = Math.min(irg.abattement.max, Math.max(irg.abattement.min, pct(brut, irg.abattement.taux)));
    abattement = Math.min(abattement, brut);
  }
  return { base, brut, abattement, net: brut - abattement };
}

// ---- Rubriques ------------------------------------------------------------

function pdbTxt(p: number): string {
  return `${(p / 100).toFixed(2).replace(".", ",").replace(/,00$/, "")} %`;
}

export function estimer(rec: MonthRecord, version: "prevu" | "realise", baremes: Bareme[], demo: boolean): Estimation {
  const v = (version === "realise" ? rec.realise : null) ?? rec.prevu;
  const probe = baremes.find((x) => !!x.demo === demo);
  const decal = probe?.decalageMois ?? 2;
  const moisPaie = addMonths(rec.key, decal);
  const b = choisirBareme(baremes, moisPaie, demo);
  const credits = calculerCredits(v, b, rec.key);
  const R: Rubrique[] = [];
  const conf: string[] = v.decompteForce != null ? credits.aConfirmer.filter((x) => !x.startsWith("TVT")) : [...credits.aConfirmer];
  const manque = (r: string) => { conf.push(r); return r; };

  const allIds = v.activites.map((a) => a.id);
  const volIds = credits.lignes.filter((l) => l.minutes > 0).map((l) => l.id);

  // 001 Salaire de base
  let base: Cents | null = null;
  if (b?.baseMensuel != null) {
    base = mulDivTronque(b.baseMensuel, v.joursTravail, 30);
    R.push({ code: "001", libelle: "Salaire de base", sens: "gain", quantite: `${v.joursTravail} j`, taux: `${fmtDZD(b.baseMensuel)} / 30`, formule: `base mensuelle × ${v.joursTravail} / 30`, montant: base, statut: "ok", raisons: [], activites: [], cotisable: true, imposable: true });
  } else {
    R.push({ code: "001", libelle: "Salaire de base", sens: "gain", formule: "base mensuelle × jours / 30", montant: null, statut: "aconfirmer", raisons: [manque("Salaire de base mensuel")], activites: [], cotisable: true, imposable: true });
  }

  // 010 Congés payés
  let cp: Cents = 0;
  let cpManque = false;
  if (v.joursConges > 0) {
    if (v.congesMontant != null) {
      cp = v.congesMontant;
      R.push({ code: "010", libelle: "Congés payés", sens: "gain", quantite: `${v.joursConges} j`, formule: "montant saisi (règle de calcul à confirmer)", montant: cp, statut: "saisi", raisons: ["Règle de calcul des congés payés non renseignée : montant saisi"], activites: [], cotisable: true, imposable: true });
    } else {
      cpManque = true;
      R.push({ code: "010", libelle: "Congés payés", sens: "gain", quantite: `${v.joursConges} j`, formule: "règle inconnue", montant: null, statut: "aconfirmer", raisons: [manque("Règle des congés payés (ou montant à saisir)")], activites: [], cotisable: true, imposable: true });
    }
  }

  // 063 Temps de vol décompté
  let tv: Cents | null = null;
  const dec = credits.decompteMin;
  const force = v.decompteForce ?? null;
  const decC = force ?? credits.decompteCent;
  const tvConf = v.decompteForce == null && credits.lignes.some((l) => l.aConfirmer);
  if (b?.phv != null && dec != null && decC != null) {
    const c = decC;
    tv = mulDivTronque(c, b.phv, 100);
    R.push({ code: "063", libelle: "Temps de vol décompté", sens: "gain", quantite: force != null ? `${fmtCentiemes(c)} h` : `${fmtCentiemes(c)} h (${fmtDuree(dec)})`, taux: `${fmtDZD(b.phv)} / h`, formule: force != null ? "heures décomptées saisies (portail)" : credits.formule, montant: tv, statut: force != null ? "saisi" : tvConf ? "aconfirmer" : "ok", raisons: force != null ? [] : tvConf ? ["Certaines étapes utilisent une TVT à confirmer"] : [], activites: volIds, cotisable: true, imposable: true });
  } else {
    R.push({ code: "063", libelle: "Temps de vol décompté", sens: "gain", formule: credits.formule || "heures décomptées × PHV", montant: null, statut: "aconfirmer", raisons: [manque(b?.phv == null ? "Prix de l'heure de vol (PHV)" : "Heures décomptées")], activites: volIds, cotisable: true, imposable: true });
  }

  // Indemnités de zone (218/219) et abattements (006/012)
  let z006: Cents | null = null, z012: Cents | null = null, z219cp: Cents = 0;
  if (b?.zonePct != null) {
    if (base != null) {
      z006 = pct(base, b.zonePct);
      R.push({ code: "218", libelle: "Ind. zone / salaire de base", sens: "gain", taux: pdbTxt(b.zonePct), formule: "zone × salaire de base", montant: z006, statut: "ok", raisons: [], activites: [], cotisable: false, imposable: false });
      R.push({ code: "006", libelle: "Abattement S.B = ind. de zone", sens: "retenue", taux: pdbTxt(b.zonePct), formule: "retiré de l'assiette cotisable", montant: z006, statut: "ok", raisons: [], activites: [] });
    }
    if (tv != null) {
      z012 = pct(tv, b.zonePct);
      if (cp > 0) z219cp = mulDivTronque(cp, b.zonePct, 10000 - b.zonePct);
      const z219 = z012 + z219cp;
      R.push({ code: "219", libelle: "Ind. zone TV décompté", sens: "gain", taux: pdbTxt(b.zonePct), formule: cp > 0 ? `zone × TV + congés × ${pdbTxt(b.zonePct)} / (100 % − ${pdbTxt(b.zonePct)})` : "zone × temps de vol décompté", montant: z219, statut: tvConf ? "aconfirmer" : "ok", raisons: [], activites: volIds, cotisable: false, imposable: false });
      R.push({ code: "012", libelle: "Abattement T.V.D = ind. de zone", sens: "retenue", taux: pdbTxt(b.zonePct), formule: "retiré de l'assiette cotisable", montant: z012, statut: tvConf ? "aconfirmer" : "ok", raisons: [], activites: [] });
    }
  } else {
    R.push({ code: "218", libelle: "Indemnités de zone", sens: "gain", formule: "taux de zone", montant: null, statut: "aconfirmer", raisons: [manque("Taux de l'indemnité de zone")], activites: [] });
  }

  // 229 Majoration zone inhospitalière
  if (v.zone != null && v.zone > 0) {
    if (b?.phv != null) {
      const c = v.zone;
      R.push({ code: "229", libelle: "Maj. HV zone inhospitalière", sens: "gain", quantite: `${fmtCentiemes(c)} h`, taux: `${fmtDZD(b.phv)} / h`, formule: "heures en zone × PHV (non cotisable, non imposable)", montant: mulDivTronque(c, b.phv, 100), statut: "ok", raisons: [], activites: [], cotisable: false, imposable: false });
    } else conf.push("PHV pour la zone inhospitalière");
  } else if (v.zone == null) {
    const zs = new Set((b?.zoneAeroports ?? []).map((x) => x.toUpperCase()));
    const sud = v.activites.some((a) => typeDe(b, a.type)?.traitement === "ligne" && (zs.has((a.de ?? "").toUpperCase()) || zs.has((a.a ?? "").toUpperCase())));
    if (sud) R.push({ code: "229", libelle: "Maj. HV zone inhospitalière", sens: "gain", formule: "heures en zone × PHV", montant: null, statut: "aconfirmer", raisons: [manque("Heures en zone inhospitalière du mois")], activites: [] });
  }

  // 231 Indemnité temps d'absence hors base
  if (v.horsBase != null) {
    if (b?.phv != null && b.horsBaseDiviseur) {
      const taux = Math.round(b.phv / b.horsBaseDiviseur);
      const c = v.horsBase;
      R.push({ code: "231", libelle: "Ind. temps abs. hors base", sens: "gain", quantite: `${fmtCentiemes(c)} h`, taux: `${fmtDZD(taux)} / h (PHV ÷ ${String(b.horsBaseDiviseur).replace(".", ",")})`, formule: "heures hors base × taux (non cotisable, non imposable)", montant: mulDivTronque(c, taux, 100), statut: "ok", raisons: [], activites: [], cotisable: false, imposable: false });
    } else R.push({ code: "231", libelle: "Ind. temps abs. hors base", sens: "gain", formule: "heures × PHV ÷ diviseur", montant: null, statut: "aconfirmer", raisons: [manque("Taux hors base")], activites: [] });
  } else if (v.activites.some((a) => typeDe(b, a.type)?.traitement === "ligne")) {
    R.push({ code: "231", libelle: "Ind. temps abs. hors base", sens: "gain", formule: "heures hors base × PHV ÷ 9,6", montant: null, statut: "aconfirmer", raisons: [manque("Heures d'absence hors base du mois")], activites: [] });
  }

  // 090 Véhicule
  const veh = v.vehicule ?? 0;
  if (v.vehicule != null) R.push({ code: "090", libelle: "Ind. forfait. véhicule", sens: "gain", formule: "montant saisi (imposable, non cotisable)", montant: veh, statut: "saisi", raisons: [], activites: [], cotisable: false, imposable: true });

  // 101 Sécurité sociale
  let assiette: Cents | null = null, ss: Cents | null = null;
  if (base != null && tv != null && z006 != null && z012 != null && !cpManque) {
    assiette = base + cp + tv - z006 - z012;
    if (b?.ssPct != null) {
      ss = pct(assiette, b.ssPct);
      R.push({ code: "101", libelle: "Sécurité sociale CASORAL", sens: "retenue", quantite: `assiette ${fmtDZD(assiette)}`, taux: pdbTxt(b.ssPct), formule: "(base + congés + TV − abattements de zone) × taux", montant: ss, statut: "ok", raisons: [], activites: [] });
    } else R.push({ code: "101", libelle: "Sécurité sociale", sens: "retenue", formule: "assiette × taux", montant: null, statut: "aconfirmer", raisons: [manque("Taux de sécurité sociale")], activites: [] });
  } else {
    R.push({ code: "101", libelle: "Sécurité sociale CASORAL", sens: "retenue", formule: "(base + congés + TV − abattements) × 9 %", montant: null, statut: "aconfirmer", raisons: [manque("Assiette incomplète (rubriques en amont à confirmer)")], activites: [] });
  }

  // 303 / 398
  if (b?.cotisation303 != null) R.push({ code: "303", libelle: "Cot. PN ass. perte licence", sens: "retenue", formule: "montant fixe du barème", montant: b.cotisation303, statut: "ok", raisons: [], activites: [] });
  else R.push({ code: "303", libelle: "Cot. PN ass. perte licence", sens: "retenue", formule: "règle inconnue", montant: null, statut: "aconfirmer", raisons: [manque("Cotisation perte de licence (303)")], activites: [] });
  if (b?.assuranceDeces != null) R.push({ code: "398", libelle: "Assurance groupe décès", sens: "retenue", formule: "montant fixe", montant: b.assuranceDeces, statut: "ok", raisons: [], activites: [] });
  else R.push({ code: "398", libelle: "Assurance groupe décès", sens: "retenue", formule: "montant fixe", montant: null, statut: "aconfirmer", raisons: [manque("Assurance groupe décès")], activites: [] });

  // 399 IRG
  if (assiette != null && ss != null && b?.irg) {
    const netFiscal = assiette - ss + veh;
    const i = calculerIRG(netFiscal, b.irg);
    R.push({ code: "399", libelle: "I.R.G.", sens: "retenue", quantite: `base ${fmtDZD(i.base)}`, taux: "barème mensuel", formule: `net fiscal ${fmtDZD(netFiscal)} arrondi → IRG ${fmtDZD(i.brut)} − abattement ${fmtDZD(i.abattement)}`, montant: i.net, statut: "ok", raisons: [], activites: [] });
  } else {
    R.push({ code: "399", libelle: "I.R.G.", sens: "retenue", formule: "barème sur net fiscal", montant: null, statut: "aconfirmer", raisons: [manque(b?.irg ? "Net fiscal incomplet" : "Barème IRG")], activites: [] });
  }

  // Activités au traitement non défini (info)
  const ad = credits.lignes.filter((l) => l.categorie === "adefinir");
  if (ad.length) R.push({ code: "—", libelle: "Activités sans traitement paie", sens: "info", quantite: `${ad.length}`, formule: "présentes au programme, non valorisées", montant: null, statut: "aconfirmer", raisons: ["Traitement paie à définir dans le barème"], activites: ad.map((l) => l.id) });

  const gains = R.filter((r) => r.sens === "gain" && r.montant != null).reduce((s, r) => s + (r.montant as number), 0);
  const retenues = R.filter((r) => r.sens === "retenue" && r.montant != null).reduce((s, r) => s + (r.montant as number), 0);
  const partielle = R.some((r) => r.statut === "aconfirmer" && r.sens !== "info") || conf.length > 0;
  const uniq = [...new Set(conf)];
  void allIds;
  return {
    moisProgramme: rec.key,
    moisPaie,
    bareme: b,
    credits,
    rubriques: R,
    gains,
    retenues,
    net: gains - retenues,
    partielle,
    perimetre: partielle
      ? "Net partiel : somme des rubriques calculées seulement. Les rubriques « À confirmer » ne sont pas comptées."
      : "Net à payer estimé : toutes les rubriques connues du barème sont calculées (hors rubriques absentes de l'app : rappels, régularisations, primes non décrites).",
    aConfirmer: uniq,
  };
}

// ---- Comparaisons -----------------------------------------------------------

export interface LigneEcart { code: string; libelle: string; a: Cents | null; b: Cents | null; ecart: Cents | null; statut: string }

export function comparerEstimations(p: Estimation, r: Estimation): LigneEcart[] {
  const codes = [...new Set([...p.rubriques, ...r.rubriques].filter((x) => x.sens !== "info").map((x) => x.code))];
  return codes.map((code) => {
    const a = p.rubriques.find((x) => x.code === code);
    const c = r.rubriques.find((x) => x.code === code);
    const va = a?.montant ?? null, vb = c?.montant ?? null;
    return { code, libelle: (a ?? c)!.libelle, a: va, b: vb, ecart: va != null && vb != null ? vb - va : null, statut: (a?.statut === "aconfirmer" || c?.statut === "aconfirmer") ? "À confirmer" : "" };
  });
}

export function comparerBulletin(e: Estimation, bul: { lignes: { code: string; libelle: string; montant: Cents; sens: "gain" | "retenue" }[] }): LigneEcart[] {
  const out: LigneEcart[] = [];
  for (const r of e.rubriques.filter((x) => x.sens !== "info")) {
    const l = bul.lignes.find((x) => x.code === r.code);
    out.push({ code: r.code, libelle: r.libelle, a: r.montant, b: l ? l.montant : null, ecart: l && r.montant != null ? l.montant - r.montant : null, statut: !l ? "Absent du bulletin" : r.statut === "aconfirmer" ? "À confirmer" : "" });
  }
  for (const l of bul.lignes) {
    if (!e.rubriques.some((r) => r.code === l.code)) out.push({ code: l.code, libelle: l.libelle, a: null, b: l.montant, ecart: null, statut: "À rapprocher" });
  }
  return out;
}

export interface DiffActivite { kind: "ajout" | "suppression" | "modif"; prevu?: Activity; realise?: Activity; champs: string[] }

export function diffActivites(p: Version, r: Version): DiffActivite[] {
  const out: DiffActivite[] = [];
  const champs: (keyof Activity)[] = ["date", "type", "vol", "de", "a", "depUtc", "arrUtc", "blocMin", "nuitMin", "tvtMin", "role"];
  for (const a of p.activites) {
    const b = r.activites.find((x) => x.id === a.id);
    if (!b) out.push({ kind: "suppression", prevu: a, champs: [] });
    else {
      const ch = champs.filter((k) => (a[k] ?? null) !== (b[k] ?? null)).map(String);
      if (ch.length) out.push({ kind: "modif", prevu: a, realise: b, champs: ch });
    }
  }
  for (const b of r.activites) if (!p.activites.some((x) => x.id === b.id)) out.push({ kind: "ajout", realise: b, champs: [] });
  return out;
}
