import type { ActivityType, Bareme, MonthRecord, Version } from "./types";

export const TYPES_DEFAUT: ActivityType[] = [
  { code: "VOL", libelle: "Vol", couleur: "#29d3ff", traitement: "ligne" },
  { code: "SIM", libelle: "Simulateur", couleur: "#b46cff", traitement: "simu" },
  { code: "DEB", libelle: "Bureau base", couleur: "#ffa63d", traitement: "sol" },
  { code: "STG", libelle: "Stage / cours", couleur: "#ffa63d", traitement: "sol" },
  { code: "RES", libelle: "Réserve", couleur: "#ff5f6d", traitement: "adefinir" },
  { code: "MEP", libelle: "Mise en place (DH)", couleur: "#29d3ff", traitement: "adefinir" },
  { code: "RH", libelle: "Repos", couleur: "#3ee08f", traitement: "repos" },
  { code: "CP", libelle: "Congé", couleur: "#3ee08f", traitement: "conge" },
];

// Barème IRG mensuel (loi de finances 2022), en centimes. Vérifié sur 2 bulletins réels.
export const IRG_DEFAUT: NonNullable<Bareme["irg"]> = {
  tranches: [
    { jusqua: 2_000_000, taux: 0 },
    { jusqua: 4_000_000, taux: 2300 },
    { jusqua: 8_000_000, taux: 2700 },
    { jusqua: 16_000_000, taux: 3000 },
    { jusqua: 32_000_000, taux: 3300 },
    { jusqua: null, taux: 3500 },
  ],
  arrondiBase: 1000,
  abattement: { taux: 4000, min: 100_000, max: 150_000 },
};

/** Gabarit vide pour les données personnelles : toutes les valeurs propres à l'utilisateur sont à saisir. */
export function baremeVide(validFrom: string): Bareme {
  return {
    id: "perso-" + validFrom,
    libelle: "Mon barème (à compléter)",
    validFrom,
    decalageMois: 2,
    baseMensuel: null,
    phv: null,
    horsBaseDiviseur: 9.6,
    zonePct: 2450,
    ssPct: 900,
    garantie: { minutes: null, mode: "instructeur" },
    simCreditMin: 285,
    arrondiEtapeMin: 5,
    conversion: "parElement",
    tvtRoutes: {},
    zoneAeroports: ["GHA", "AZR", "INZ", "DJG", "TMR", "OGX", "IAM", "BMW", "TIN", "ELU", "HME", "VVZ", "INF"],
    rattachement: null,
    irg: IRG_DEFAUT,
    cotisation303: null,
    assuranceDeces: 50_000,
    types: TYPES_DEFAUT,
  };
}

// =====================================================================
// DÉMONSTRATION — barème FICTIF à chiffres ronds, vérifiable à la main.
// =====================================================================

export const BAREME_DEMO: Bareme = {
  id: "demo",
  libelle: "BARÈME FICTIF — démonstration",
  validFrom: "2000-01",
  demo: true,
  source: "Valeurs inventées pour tester l'application",
  decalageMois: 2,
  baseMensuel: 30_000_000, // 300 000,00
  phv: 1_000_000, // 10 000,00 / h
  horsBaseDiviseur: 10, // 1 000,00 / h
  zonePct: 2000, // 20 %
  ssPct: 900,
  garantie: { minutes: 80 * 60, mode: "instructeur" },
  simCreditMin: 285,
  arrondiEtapeMin: 5,
  conversion: "parElement",
  tvtRoutes: {
    "ALG-ORY": 150, "ORY-ALG": 150,
    "ALG-LYS": 120, "LYS-ALG": 120,
    "ALG-TMR": 120, "TMR-ALG": 120,
    "ALG-GHA": 60, "GHA-ALG": 60,
  },
  zoneAeroports: ["TMR", "GHA"],
  rattachement: "depart",
  irg: IRG_DEFAUT,
  cotisation303: 500_000, // 5 000,00
  assuranceDeces: 50_000, // 500,00
  types: TYPES_DEFAUT,
};

const DM = "2030-01"; // mois d'essai (fictif) → paie mars 2030

function vol(id: string, j: number, no: string, de: string, a: string, dep: string, arr: string, role: "L" | "I" | "C") {
  return { id, date: `${DM}-${String(j).padStart(2, "0")}`, type: "VOL", vol: no, de, a, depUtc: dep, arrUtc: arr, role };
}

export function moisDemo(): MonthRecord {
  const prevu: Version = {
    joursTravail: 30,
    joursConges: 0,
    congesMontant: null,
    horsBase: 1000, // 10,00 h
    zone: 400, // 4,00 h
    vehicule: null,
    activites: [
      vol("d1", 3, "1000", "ALG", "ORY", "07:00", "09:35", "L"),
      vol("d2", 3, "1001", "ORY", "ALG", "10:30", "12:55", "L"),
      { id: "d3", date: `${DM}-05`, type: "SIM", depUtc: "08:45", arrUtc: "13:15", role: "I", note: "Séance QT" },
      vol("d4", 8, "1036", "ALG", "LYS", "08:40", "10:42", "I"),
      vol("d5", 8, "1037", "LYS", "ALG", "11:40", "13:38", "I"),
      vol("d6", 12, "6200", "ALG", "TMR", "06:00", "08:05", "L"),
      vol("d7", 12, "6201", "TMR", "ALG", "09:00", "11:02", "L"),
      { id: "d8", date: `${DM}-15`, type: "SIM", depUtc: "17:15", arrUtc: "21:45", role: "I" },
      vol("d9", 19, "1010", "ALG", "ORY", "08:50", "11:22", "C"),
      vol("d10", 19, "1011", "ORY", "ALG", "12:20", "14:48", "C"),
      { id: "d11", date: `${DM}-22`, type: "DEB", depUtc: "08:00", arrUtc: "15:00" },
      { id: "d12", date: `${DM}-25`, type: "RES", depUtc: "06:00", arrUtc: "14:00", note: "Réserve : traitement paie à définir" },
      vol("d13", 27, "6194", "ALG", "GHA", "16:00", "17:02", "L"),
      vol("d14", 27, "6195", "GHA", "ALG", "18:00", "19:01", "L"),
    ],
  };
  return {
    key: DM,
    prevu,
    realise: null,
    bulletin: {
      net: 90_175_200,
      lignes: [
        { code: "001", libelle: "Salaire de base", montant: 30_000_000, sens: "gain" },
        { code: "063", libelle: "Temps de vol décompté", montant: 93_500_000, sens: "gain" },
        { code: "218", libelle: "Ind. zone / salaire de base", montant: 6_000_000, sens: "gain" },
        { code: "219", libelle: "Ind. zone TV décompté", montant: 18_700_000, sens: "gain" },
        { code: "229", libelle: "Maj. HV zone inhospitalière", montant: 4_000_000, sens: "gain" },
        { code: "231", libelle: "Ind. temps abs. hors base", montant: 1_000_000, sens: "gain" },
        { code: "090", libelle: "Ind. forfait. véhicule", montant: 700_000, sens: "gain" },
        { code: "006", libelle: "Abattement S.B", montant: 6_000_000, sens: "retenue" },
        { code: "012", libelle: "Abattement T.V.D", montant: 18_700_000, sens: "retenue" },
        { code: "101", libelle: "Sécurité sociale", montant: 8_892_000, sens: "retenue" },
        { code: "303", libelle: "Cot. PN perte licence", montant: 500_000, sens: "retenue" },
        { code: "398", libelle: "Assurance décès", montant: 50_000, sens: "retenue" },
        { code: "399", libelle: "I.R.G.", montant: 29_582_800, sens: "retenue" },
      ],
    },
    maj: new Date(0).toISOString(),
  };
}
