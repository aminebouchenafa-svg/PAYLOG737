import { expect, test } from "bun:test";
import { parseAims, type Fragment } from "../src/engine/aims";

// Grille AIMS synthétique (positions comme le vrai rapport : une colonne par jour, lue de haut en bas)
function col(x: number, toks: string[]): Fragment[] { return toks.map((s, i) => ({ s, x: x + (i % 3), y: 468 - i * 8, p: 1 })); }
const frags: Fragment[] = [
  { s: "01/01/2030 - 31/01/2030 (All times in UTC)", x: 350, y: 531, p: 1 },
  ...["01/01", "02/01", "03/01", "04/01", "05/01", "06/01"].map((s, i) => ({ s, x: 25 + i * 26, y: 486, p: 1 })),
  ...col(25, ["DEB", "08:00", "15:00", "16:10", "2004", "A17:20", "ALG", "ALC", "A18:21", "[B38M]", "2005", "A19:21", "ALC", "ALG", "A20:15", "Delay", "00:10", "20:45"]),
  ...col(51, ["ING4", "17:45", "21:45"]),
  ...col(77, ["06:55", "1010", "A08:50", "ALG", "ORY", "A10:54", "(N)", "[B38M]", "21:30", "6142", "A22:48", "ALG", "→"]),
  ...col(103, ["↓", "AZR", "A00:45", "(N)", "[B738]", "/RH"]),
  ...col(129, ["15:40", "6257", "15:40", "*CZL", "ALG", "A16:55"]),
  ...col(155, ["ING2", "22:00", "→"]),
  { s: "F", x: 15, y: 155, p: 1 },
];

test("roster AIMS synthétique", () => {
  const r = parseAims(frags);
  expect(r.mois).toBe("2030-01");
  const t = r.activites.map((a) => `${a.date.slice(8)} ${a.type} ${a.vol ?? ""} ${a.de ?? ""}-${a.a ?? ""} ${a.depUtc ?? ""}-${a.arrUtc ?? ""} ${a.role ?? ""}`.trim());
  expect(t).toEqual([
    "01 DEB  - 08:00-15:00",
    "01 VOL 2004 ALG-ALC 17:20-18:21 L",
    "01 VOL 2005 ALC-ALG 19:21-20:15 L",
    "02 SIM  - 17:45-21:45 I",
    "03 VOL 1010 ALG-ORY 08:50-10:54 I",
    "03 VOL 6142 ALG-AZR 22:48-00:45 I",
    "05 MEP 6257 CZL-ALG 15:40-16:55 L",
    "06 SIM  - 22:00- I",
  ]);
});
