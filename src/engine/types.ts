// PayLog 737 — modèle de données.
// Conventions : durées en minutes entières, montants en centimes entiers (DZD × 100),
// taux en points de base (1 % = 100). Aucun nombre à virgule flottante pour l'argent.

export type Cents = number;
export type Minutes = number;
export type MonthKey = string; // "YYYY-MM"

export type Role = "L" | "I" | "C" | "E"; // Ligne, Instructeur, Contrôle, Élève

export type Traitement =
  | "ligne" // vol : rôle L = ligne, rôle I/C = instruction
  | "simu" // séance simulateur : forfait si instructeur
  | "sol" // bureau, cours, stage : pas d'heures de vol
  | "repos"
  | "conge"
  | "adefinir"; // existe dans le programme, traitement paie inconnu

export interface ActivityType {
  code: string;
  libelle: string;
  couleur: string; // couleur d'accent (hex)
  traitement: Traitement;
}

export interface Activity {
  id: string;
  date: string; // "YYYY-MM-DD" — jour de début (UTC, comme AIMS)
  type: string; // code ActivityType
  vol?: string;
  de?: string; // OACI/IATA départ
  a?: string; // arrivée
  depUtc?: string; // "HH:MM" horaires d'origine conservés
  arrUtc?: string;
  tz?: string; // fuseau affiché (défaut UTC)
  blocMin?: Minutes; // temps bloc réel
  nuitMin?: Minutes;
  tvtMin?: Minutes; // forçage manuel du temps de vol théorique
  role?: Role;
  note?: string;
}

export interface Version {
  activites: Activity[];
  joursTravail: number; // jours payés au salaire de base (sur 30)
  joursConges: number;
  congesMontant: Cents | null; // règle CP inconnue → saisie manuelle
  horsBase: number | null; // heures d'absence hors base, en centièmes d'heure (165,17 h → 16517)
  zone: number | null; // heures en zone inhospitalière, en centièmes d'heure
  vehicule: Cents | null; // indemnité forfaitaire véhicule (090)
  decompteForce?: number | null; // heures décomptées imposées (centièmes), ex. total lu sur le portail
}

export interface BulletinLigne {
  code: string;
  libelle: string;
  montant: Cents; // toujours positif ; le sens vient du code
  sens: "gain" | "retenue";
}

export interface Bulletin {
  lignes: BulletinLigne[];
  net: Cents | null;
}

export interface MonthRecord {
  key: MonthKey; // mois du programme (roster)
  prevu: Version;
  realise: Version | null;
  bulletin: Bulletin | null;
  maj: string; // ISO
}

export interface Tranche {
  jusqua: Cents | null; // borne haute (incluse) ; null = au-delà
  taux: number; // points de base
}

export interface Bareme {
  id: string;
  libelle: string;
  validFrom: MonthKey; // mois de PAIE à partir duquel il s'applique
  demo?: boolean;
  source?: string;
  decalageMois: number; // la paie du mois M paie les heures du mois M − décalage
  baseMensuel: Cents | null;
  phv: Cents | null; // prix de l'heure de vol
  horsBaseDiviseur: number | null; // taux hors base = PHV / diviseur
  zonePct: number | null; // indemnité de zone (pdb)
  ssPct: number | null; // sécurité sociale (pdb)
  garantie: { minutes: Minutes | null; mode: "instructeur" | "plancher" | "aucune" };
  simCreditMin: Minutes | null; // crédit forfaitaire d'une séance simu instructeur
  arrondiEtapeMin: number;
  conversion: "parElement" | "total"; // minutes → heures décimales : élément par élément (observé) ou sur le total // arrondi du bloc réel quand la TVT de la route est inconnue
  tvtRoutes: Record<string, Minutes>; // "ALG-ORY" → minutes
  zoneAeroports: string[]; // escales qui déclenchent la zone inhospitalière (indicatif)
  rattachement: "depart" | null; // vol à cheval sur fin de mois
  irg: {
    tranches: Tranche[];
    arrondiBase: Cents; // base arrondie au multiple inférieur
    abattement: { taux: number; min: Cents; max: Cents } | null;
  } | null;
  cotisation303: Cents | null; // COT. PN assurance perte de licence
  assuranceDeces: Cents | null; // 398
  types: ActivityType[];
}

export type Statut = "ok" | "saisi" | "aconfirmer";

export interface Rubrique {
  code: string;
  libelle: string;
  sens: "gain" | "retenue" | "info";
  quantite?: string;
  taux?: string;
  formule: string;
  montant: Cents | null;
  statut: Statut;
  raisons: string[];
  activites: string[]; // ids des activités prises en compte
  cotisable?: boolean;
  imposable?: boolean;
}

export interface CreditLigne {
  id: string;
  date: string;
  libelle: string;
  minutes: Minutes;
  centiemes: number;
  categorie: "ligne" | "instruction" | "simu" | "aucune" | "adefinir";
  source: string; // "TVT ALG-ORY", "bloc réel arrondi", "forfait simu"…
  aConfirmer: boolean;
}

export interface Credits {
  lignes: CreditLigne[];
  ligneMin: Minutes;
  instructionMin: Minutes;
  simuMin: Minutes;
  garantieAppliquee: boolean;
  decompteMin: Minutes | null;
  decompteCent: number | null; // heures décimales × 100, base du calcul de la rubrique 063
  formule: string;
  aConfirmer: string[];
}

export interface Estimation {
  moisProgramme: MonthKey;
  moisPaie: MonthKey;
  bareme: Bareme | null;
  credits: Credits;
  rubriques: Rubrique[];
  gains: Cents;
  retenues: Cents;
  net: Cents;
  partielle: boolean;
  perimetre: string;
  aConfirmer: string[];
}
