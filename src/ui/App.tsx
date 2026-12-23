import React from "react";
import type { Activity, Bareme, BulletinLigne, Estimation, MonthRecord, Role, Version } from "../engine/types";
import { comparerBulletin, comparerEstimations, diffActivites, estimer, typeDe, blocDe } from "../engine/calc";
import { CSV_MODELE, exporter, importer, parseCsv, type CsvLigne } from "../engine/io";
import { parseAims, type ResultatAims } from "../engine/aims";
import { addMonths, fmtCentiemes, fmtDuree, fmtDZD, joursDuMois, moisLibelle, parseDuree, parseDZD, parseHeuresCent, uid } from "../engine/units";
import { baremeVide } from "../engine/defaults";
import { Arc, SevenSeg } from "./SevenSeg";
import { moisVide, useStore, versionVide, type Store } from "./store";

const COUL = ["#29d3ff", "#ff5a5f", "#b46cff", "#ffa63d", "#3ee08f", "#ff4fd8", "#4f7dff", "#00e5c0"];
const COUL_RUB: Record<string, string> = { "001": "#4f7dff", "063": "#29d3ff", "218": "#00e5c0", "219": "#00e5c0", "229": "#ffa63d", "231": "#b46cff", "090": "#3ee08f", "010": "#3ee08f", "006": "#5d6b8a", "012": "#5d6b8a", "101": "#ff5a5f", "303": "#ff4fd8", "398": "#ff4fd8", "399": "#ff5a5f" };
const C_PREVU = "#29d3ff", C_REAL = "#ff5a5f";
type Tab = "programme" | "estimation" | "bulletin";

function useWide() {
  const q = "(min-width: 900px)";
  const [w, setW] = React.useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
  React.useEffect(() => { const m = matchMedia(q); const f = () => setW(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}

function download(nom: string, texte: string, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texte], { type }));
  a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
}

export function App() {
  const st = useStore();
  const wide = useWide();
  const [tab, setTab] = React.useState<Tab>("programme");
  const [reglages, setReglages] = React.useState(false);
  const { prefs, espace, moisKey } = st;
  const rec: MonthRecord = espace.mois.find((m) => m.key === moisKey) ?? moisVide(moisKey);
  const version = prefs.version === "realise" && rec.realise ? "realise" : "prevu";
  const estP = React.useMemo(() => estimer(rec, "prevu", espace.baremes, prefs.demo), [rec, espace.baremes, prefs.demo]);
  const estR = React.useMemo(() => (rec.realise ? estimer(rec, "realise", espace.baremes, prefs.demo) : null), [rec, espace.baremes, prefs.demo]);
  const est = version === "realise" && estR ? estR : estP;

  React.useEffect(() => {
    const dark = prefs.theme === "sombre" || (prefs.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "sombre" : "clair";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#05060a" : "#eef1f7");
  }, [prefs.theme]);

  const ctx: Ctx = { st, rec, version, est, estP, estR };
  return (
    <div className={`app ${wide ? "wide" : "narrow"}`}>
      {prefs.demo && <div className="demo-band">DÉMONSTRATION · barème et mois fictifs · vos données personnelles ne sont pas touchées</div>}
      <Hero ctx={ctx} onReglages={() => setReglages(true)} />
      {wide ? (
        <div className="split">
          <section className="col"><Programme ctx={ctx} /></section>
          <section className="col">
            <div className="seg-tabs">
              <button className={tab !== "bulletin" ? "on" : ""} onClick={() => setTab("estimation")}>Estimation</button>
              <button className={tab === "bulletin" ? "on" : ""} onClick={() => setTab("bulletin")}>Bulletin</button>
            </div>
            {tab === "bulletin" ? <BulletinVue ctx={ctx} /> : <EstimationVue ctx={ctx} />}
          </section>
        </div>
      ) : (
        <main className="page">
          {tab === "programme" && <Programme ctx={ctx} />}
          {tab === "estimation" && <EstimationVue ctx={ctx} />}
          {tab === "bulletin" && <BulletinVue ctx={ctx} />}
        </main>
      )}
      {!wide && (
        <nav className="tabbar">
          {([["programme", "Programme", "▦"], ["estimation", "Estimation", "◔"], ["bulletin", "Bulletin", "≡"]] as const).map(([k, l, i]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><span className="ti">{i}</span>{l}</button>
          ))}
        </nav>
      )}
      {reglages && <Reglages st={st} onClose={() => setReglages(false)} />}
      {!st.saveOk && <div className="toast err">Enregistrement local impossible (stockage plein ou privé). Exportez une sauvegarde.</div>}
    </div>
  );
}

interface Ctx { st: Store; rec: MonthRecord; version: "prevu" | "realise"; est: Estimation; estP: Estimation; estR: Estimation | null }

// ======================================================================== HERO

function Hero({ ctx, onReglages }: { ctx: Ctx; onReglages: () => void }) {
  const { st, rec, version, est } = ctx;
  const go = (n: number) => st.setPrefs((p) => ({ ...p, mois: addMonths(st.moisKey, n) }));
  const col = version === "realise" ? C_REAL : C_PREVU;
  const net = fmtDZD(est.net);
  const [ent, dec] = net.split(",");
  const aucuneActivite = (version === "realise" ? rec.realise : rec.prevu)?.activites.length === 0;
  const rien = !est.rubriques.some((r) => r.sens === "gain" && r.montant != null);
  return (
    <header className="hero">
      <div className="hero-top">
        <div className="brand"><b>PAYLOG</b><span>737</span><i>Du roster à la paie.</i></div>
        <button className="icon-btn" aria-label="Réglages" onClick={onReglages}>⚙</button>
      </div>
      <div className="month-row">
        <button className="nav" aria-label="Mois précédent" onClick={() => go(-1)}>‹</button>
        <div className="month">
          <div className="m-name">{moisLibelle(rec.key)}</div>
          <div className="m-sub">programme · payé en <b>{moisLibelle(est.moisPaie)}</b></div>
        </div>
        <button className="nav" aria-label="Mois suivant" onClick={() => go(1)}>›</button>
      </div>
      <div className="dial">
        <div className={`status ${est.partielle ? "warn" : "ok"}`}>{est.partielle ? "ESTIMATION PARTIELLE" : "NET ESTIMÉ"}</div>
        <div className="amount">
          <SevenSeg text={rien ? "-------" : ent} color={col} height={58} label={rien ? "aucune estimation" : `${net} DZD`} />
          {!rien && <span className="cents" style={{ color: col }}>,{dec}</span>}
          <span className="cur">DZD</span>
        </div>
        <div className="hero-chips">
          <Chip c="#29d3ff" l="TV décompté" v={est.credits.decompteCent != null ? `${fmtCentiemes((version === "realise" ? rec.realise : rec.prevu)?.decompteForce ?? est.credits.decompteCent)} h` : "—"} />
          <Chip c="#3ee08f" l="Gains" v={fmtDZD(est.gains)} />
          <Chip c="#ff5a5f" l="Retenues" v={fmtDZD(est.retenues)} />
        </div>
        {!est.bareme && <p className="hint">Aucun barème pour {moisLibelle(est.moisPaie)} : ouvrez ⚙ Réglages.</p>}
        {est.bareme && est.bareme.baseMensuel == null && <p className="hint">Barème à compléter (base, PHV…) : ⚙ Réglages, ou importez votre fichier barème.</p>}
        {aucuneActivite && est.bareme && <p className="hint">Aucune activité ce mois-ci.</p>}
      </div>
      <div className="pr-switch" role="tablist">
        <button className={version === "prevu" ? "on p" : ""} onClick={() => st.setPrefs((p) => ({ ...p, version: "prevu" }))}>Prévu</button>
        <button className={version === "realise" ? "on r" : ""} onClick={() => {
          if (!rec.realise) st.majMois(rec.key, (m) => ({ ...m, realise: structuredClone(m.prevu) }));
          st.setPrefs((p) => ({ ...p, version: "realise" }));
        }}>{rec.realise ? "Réalisé" : "Réalisé (créer)"}</button>
      </div>
    </header>
  );
}

function Chip({ c, l, v }: { c: string; l: string; v: string }) {
  return <div className="chip" style={{ ["--c" as string]: c }}><span>{l}</span><b>{v}</b></div>;
}

// ================================================================== PROGRAMME

function useVersion(ctx: Ctx): [Version, (f: (v: Version) => Version) => void] {
  const { st, rec, version } = ctx;
  const v = (version === "realise" ? rec.realise : rec.prevu) ?? versionVide();
  const set = (f: (v: Version) => Version) => st.majMois(rec.key, (m) => (version === "realise" ? { ...m, realise: f(m.realise ?? structuredClone(m.prevu)) } : { ...m, prevu: f(m.prevu) }));
  return [v, set];
}

function Programme({ ctx }: { ctx: Ctx }) {
  const { rec, est, version } = ctx;
  const [v, setV] = useVersion(ctx);
  const [vue, setVue] = React.useState<"cal" | "liste">("cal");
  const [jour, setJour] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<Activity | null>(null);
  const [csv, setCsv] = React.useState(false);
  const b = est.bareme;
  const modifs = rec.realise ? diffActivites(rec.prevu, rec.realise) : [];
  const idsModif = new Set(modifs.flatMap((d) => [d.prevu?.id, d.realise?.id]).filter(Boolean) as string[]);
  const credit = (id: string) => est.credits.lignes.find((l) => l.id === id);

  const nouvelle = (date: string): Activity => ({ id: uid(), date, type: "VOL", role: "L" });
  const save = (a: Activity) => setV((x) => ({ ...x, activites: [...x.activites.filter((y) => y.id !== a.id), a] }));
  const del = (id: string) => setV((x) => ({ ...x, activites: x.activites.filter((y) => y.id !== id) }));

  const jours = joursDuMois(rec.key);
  const first = new Date(`${rec.key}-01T00:00:00Z`).getUTCDay(); // 0 = dim
  const offset = (first + 6) % 7;
  const parJour = (d: string) => v.activites.filter((a) => a.date === d).sort((a, c) => (a.depUtc ?? "").localeCompare(c.depUtc ?? ""));

  return (
    <div className="programme">
      <div className="toolbar">
        <div className="seg-mini">
          <button className={vue === "cal" ? "on" : ""} onClick={() => setVue("cal")}>Calendrier</button>
          <button className={vue === "liste" ? "on" : ""} onClick={() => setVue("liste")}>Liste</button>
        </div>
        <button className="btn ghost" onClick={() => setCsv(true)}>Importer AIMS / CSV</button>
        <button className="btn" onClick={() => setEdit(nouvelle(`${rec.key}-01`))}>+ Activité</button>
      </div>
      {version === "realise" && <p className="hint">Réalisé : modifiez seulement ce qui a changé. {modifs.length ? `${modifs.length} différence(s) avec le prévu.` : "Identique au prévu pour l'instant."}</p>}

      {vue === "cal" ? (
        <div className="cal">
          {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <div key={i} className="dow">{d}</div>)}
          {Array.from({ length: offset }).map((_, i) => <div key={"o" + i} />)}
          {Array.from({ length: jours }).map((_, i) => {
            const d = `${rec.key}-${String(i + 1).padStart(2, "0")}`;
            const acts = parJour(d);
            const cr = acts.reduce((s, a) => s + (credit(a.id)?.minutes ?? 0), 0);
            const chg = acts.some((a) => idsModif.has(a.id));
            return (
              <button key={d} className={`day ${jour === d ? "sel" : ""} ${chg ? "chg" : ""}`} onClick={() => setJour(d)}>
                <span className="dn">{i + 1}</span>
                <span className="dots">{acts.slice(0, 4).map((a) => <i key={a.id} style={{ background: typeDe(b, a.type)?.couleur ?? "#888" }} />)}</span>
                {cr > 0 && <span className="dh">{fmtDuree(cr)}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="liste">
          {v.activites.length === 0 && <p className="hint">Aucune activité. Ajoutez-en ou importez un CSV.</p>}
          {[...new Set(v.activites.map((a) => a.date))].sort().map((d) => (
            <div key={d} className="liste-jour">
              <div className="lj-date">{new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</div>
              {parJour(d).map((a) => <ActRow key={a.id} a={a} b={b} cr={credit(a.id)} chg={idsModif.has(a.id)} onClick={() => setEdit(a)} />)}
            </div>
          ))}
        </div>
      )}

      {jour && vue === "cal" && (
        <div className="panel day-detail">
          <div className="panel-h">
            <b>{new Date(jour + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</b>
            <button className="btn small" onClick={() => setEdit(nouvelle(jour))}>+ Ajouter</button>
          </div>
          {parJour(jour).length === 0 && <p className="hint">Rien ce jour-là.</p>}
          {parJour(jour).map((a) => <ActRow key={a.id} a={a} b={b} cr={credit(a.id)} chg={idsModif.has(a.id)} onClick={() => setEdit(a)} />)}
        </div>
      )}

      <DonneesMois v={v} setV={setV} />
      {modifs.length > 0 && version === "realise" && (
        <div className="panel">
          <div className="panel-h"><b>Changements par rapport au prévu</b></div>
          {modifs.map((d, i) => (
            <div key={i} className={`diff ${d.kind}`}>
              <span className="tag">{d.kind === "ajout" ? "Ajout" : d.kind === "suppression" ? "Supprimé" : "Modifié"}</span>
              <span>{actLib(d.realise ?? d.prevu!)}{d.champs.length ? ` · ${d.champs.join(", ")}` : ""}</span>
            </div>
          ))}
        </div>
      )}

      {edit && <ActiviteForm a={edit} b={b} existe={v.activites.some((x) => x.id === edit.id)} onSave={(a) => { save(a); setEdit(null); }} onDelete={() => { del(edit.id); setEdit(null); }} onClose={() => setEdit(null)} />}
      {csv && <CsvImport b={b} moisKey={rec.key} onClose={() => setCsv(false)} onImport={(acts, remplacer, cible) => {
        if (cible === rec.key) setV((x) => ({ ...x, activites: remplacer ? acts : [...x.activites, ...acts] }));
        else {
          ctx.st.majMois(cible, (m) => {
            const maj = (v0: Version) => ({ ...v0, activites: remplacer ? acts : [...v0.activites, ...acts] });
            return version === "realise" && m.realise ? { ...m, realise: maj(m.realise) } : { ...m, prevu: maj(m.prevu) };
          });
          ctx.st.setPrefs((p) => ({ ...p, mois: cible }));
        }
        setCsv(false);
      }} />}
    </div>
  );
}

function actLib(a: Activity): string {
  return [a.date.slice(8), a.type, a.vol, a.de && a.a ? `${a.de}→${a.a}` : "", a.role].filter(Boolean).join(" · ");
}

function ActRow({ a, b, cr, chg, onClick }: { a: Activity; b: Bareme | null; cr?: { minutes: number; source: string; aConfirmer: boolean }; chg: boolean; onClick: () => void }) {
  const t = typeDe(b, a.type);
  const c = t?.couleur ?? "#888";
  return (
    <button className={`act ${chg ? "chg" : ""}`} style={{ ["--c" as string]: c }} onClick={onClick}>
      <span className="act-type">{t?.libelle ?? a.type}{a.role ? <em>{a.role}</em> : null}</span>
      <span className="act-main">{a.de && a.a ? `${a.de} → ${a.a}` : a.note ?? ""}{a.vol ? <small> · {a.vol}</small> : null}</span>
      <span className="act-time">{a.depUtc ?? ""}{a.arrUtc ? `–${a.arrUtc}` : ""}{a.depUtc ? " UTC" : ""}</span>
      <span className={`act-cr ${cr?.aConfirmer ? "warn" : ""}`}>{cr && cr.minutes > 0 ? fmtDuree(cr.minutes) : t?.traitement === "adefinir" ? "à définir" : ""}</span>
    </button>
  );
}

function Champ({ label, children, aide }: { label: string; children: React.ReactNode; aide?: string }) {
  return <label className="champ"><span>{label}</span>{children}{aide && <small>{aide}</small>}</label>;
}

function DonneesMois({ v, setV }: { v: Version; setV: (f: (v: Version) => Version) => void }) {
  const [open, setOpen] = React.useState(false);
  const txtH = (c: number | null | undefined) => (c == null ? "" : fmtCentiemes(c));
  return (
    <div className="panel">
      <button className="panel-h link" onClick={() => setOpen(!open)}><b>Données du mois</b><span>{open ? "▴" : "▾"}</span></button>
      {open && (
        <div className="grid2">
          <Champ label="Jours payés (base)"><input inputMode="numeric" defaultValue={v.joursTravail} onBlur={(e) => setV((x) => ({ ...x, joursTravail: Math.max(0, Math.min(30, Number(e.target.value) || 0)) }))} /></Champ>
          <Champ label="Jours de congé"><input inputMode="numeric" defaultValue={v.joursConges} onBlur={(e) => setV((x) => ({ ...x, joursConges: Math.max(0, Number(e.target.value) || 0) }))} /></Champ>
          <Champ label="Montant congés payés" aide="Règle non renseignée : saisir le montant"><input inputMode="decimal" defaultValue={v.congesMontant == null ? "" : fmtDZD(v.congesMontant)} onBlur={(e) => setV((x) => ({ ...x, congesMontant: parseDZD(e.target.value) }))} /></Champ>
          <Champ label="Heures hors base" aide="40:45 ou 165,17"><input inputMode="decimal" defaultValue={txtH(v.horsBase)} onBlur={(e) => setV((x) => ({ ...x, horsBase: parseHeuresCent(e.target.value) }))} /></Champ>
          <Champ label="Heures zone inhospitalière" aide="vide = à confirmer"><input inputMode="decimal" defaultValue={txtH(v.zone)} onBlur={(e) => setV((x) => ({ ...x, zone: parseHeuresCent(e.target.value) }))} /></Champ>
          <Champ label="Indemnité véhicule (090)"><input inputMode="decimal" defaultValue={v.vehicule == null ? "" : fmtDZD(v.vehicule)} onBlur={(e) => setV((x) => ({ ...x, vehicule: parseDZD(e.target.value) }))} /></Champ>
          <Champ label="Heures décomptées imposées" aide="Total du portail ; vide = calcul automatique"><input inputMode="decimal" defaultValue={txtH(v.decompteForce)} onBlur={(e) => setV((x) => ({ ...x, decompteForce: parseHeuresCent(e.target.value) }))} /></Champ>
        </div>
      )}
    </div>
  );
}

function Modal({ titre, onClose, children }: { titre: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={titre} onClick={(e) => e.stopPropagation()}>
        <div className="modal-h"><b>{titre}</b><button className="icon-btn" aria-label="Fermer" onClick={onClose}>✕</button></div>
        <div className="modal-b">{children}</div>
      </div>
    </div>
  );
}

function ActiviteForm({ a, b, existe, onSave, onDelete, onClose }: { a: Activity; b: Bareme | null; existe: boolean; onSave: (a: Activity) => void; onDelete: () => void; onClose: () => void }) {
  const [f, setF] = React.useState<Activity>(a);
  const set = (k: keyof Activity, val: unknown) => setF((x) => ({ ...x, [k]: val === "" ? undefined : val }));
  const t = typeDe(b, f.type);
  const bloc = blocDe(f);
  const route = f.de && f.a ? `${f.de}-${f.a}` : "";
  const tvt = route && b?.tvtRoutes[route];
  return (
    <Modal titre={existe ? "Modifier l'activité" : "Nouvelle activité"} onClose={onClose}>
      <div className="grid2">
        <Champ label="Date"><input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></Champ>
        <Champ label="Type">
          <select value={f.type} onChange={(e) => set("type", e.target.value)}>
            {(b?.types ?? []).map((x) => <option key={x.code} value={x.code}>{x.libelle}</option>)}
            {!b?.types.some((x) => x.code === f.type) && <option value={f.type}>{f.type} (à définir)</option>}
          </select>
        </Champ>
        {t?.traitement === "ligne" && <>
          <Champ label="N° de vol"><input value={f.vol ?? ""} onChange={(e) => set("vol", e.target.value)} /></Champ>
          <Champ label="Rôle">
            <select value={f.role ?? "L"} onChange={(e) => set("role", e.target.value as Role)}>
              <option value="L">L · Ligne</option><option value="I">I · Instruction</option><option value="C">C · Contrôle</option><option value="E">E · Élève</option>
            </select>
          </Champ>
          <Champ label="De"><input value={f.de ?? ""} maxLength={4} onChange={(e) => set("de", e.target.value.toUpperCase())} /></Champ>
          <Champ label="À"><input value={f.a ?? ""} maxLength={4} onChange={(e) => set("a", e.target.value.toUpperCase())} /></Champ>
        </>}
        {t?.traitement === "simu" && <Champ label="Rôle"><select value={f.role ?? "I"} onChange={(e) => set("role", e.target.value as Role)}><option value="I">Instructeur</option><option value="C">Contrôleur</option><option value="E">Élève</option></select></Champ>}
        <Champ label="Début (UTC)"><input type="time" value={f.depUtc ?? ""} onChange={(e) => set("depUtc", e.target.value)} /></Champ>
        <Champ label="Fin (UTC)" aide={f.depUtc && f.arrUtc && f.arrUtc < f.depUtc ? "Passe minuit : horaires conservés" : undefined}><input type="time" value={f.arrUtc ?? ""} onChange={(e) => set("arrUtc", e.target.value)} /></Champ>
        {t?.traitement === "ligne" && <>
          <Champ label="Bloc réel" aide={bloc != null ? `calculé : ${fmtDuree(bloc)}` : undefined}><input placeholder="h:mm" defaultValue={f.blocMin != null ? fmtDuree(f.blocMin) : ""} onBlur={(e) => set("blocMin", parseDuree(e.target.value) ?? undefined)} /></Champ>
          <Champ label="TVT forcée" aide={tvt ? `barème ${route} : ${fmtDuree(tvt)}` : route ? `TVT ${route} inconnue au barème` : undefined}><input placeholder="h:mm" defaultValue={f.tvtMin != null ? fmtDuree(f.tvtMin) : ""} onBlur={(e) => set("tvtMin", parseDuree(e.target.value) ?? undefined)} /></Champ>
          <Champ label="Nuit"><input placeholder="h:mm" defaultValue={f.nuitMin != null ? fmtDuree(f.nuitMin) : ""} onBlur={(e) => set("nuitMin", parseDuree(e.target.value) ?? undefined)} /></Champ>
        </>}
        <Champ label="Fuseau affiché"><input value={f.tz ?? "UTC"} onChange={(e) => set("tz", e.target.value)} /></Champ>
      </div>
      <Champ label="Note"><input value={f.note ?? ""} onChange={(e) => set("note", e.target.value)} /></Champ>
      <div className="row-end">
        {existe && <button className="btn danger" onClick={onDelete}>Supprimer</button>}
        <button className="btn" onClick={() => onSave(f)}>Enregistrer</button>
      </div>
    </Modal>
  );
}

async function lirePdf(f: File): Promise<ResultatAims> {
  const url = new URL("pdf-aims.js", location.href).href;
  const mod = (await import(/* @vite-ignore */ url)) as { fragments: (b: ArrayBuffer) => Promise<{ s: string; x: number; y: number; p: number }[]> };
  return parseAims(await mod.fragments(await f.arrayBuffer()));
}

function CsvImport({ b, moisKey, onClose, onImport }: { b: Bareme | null; moisKey: string; onClose: () => void; onImport: (a: Activity[], remplacer: boolean, moisCible: string) => void }) {
  const [texte, setTexte] = React.useState("");
  const [remplacer, setRemplacer] = React.useState(false);
  const [aims, setAims] = React.useState<ResultatAims | null>(null);
  const [chargement, setChargement] = React.useState(false);
  const res = React.useMemo(() => {
    if (aims) return { colonnes: [], lignes: aims.activites.map((a, i): CsvLigne => ({ n: i + 1, activite: a, erreurs: [], brut: "" })) };
    return texte.trim() ? parseCsv(texte, (b?.types ?? []).map((t) => t.code)) : null;
  }, [texte, b, aims]);
  const ok = res?.lignes.filter((l) => l.activite) ?? [];
  const cible = aims?.mois ?? moisKey;
  const hors = ok.filter((l) => !l.activite!.date.startsWith(cible));
  const [msg, setMsg] = React.useState("");
  const lire = (f: File) => {
    setMsg("");
    if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") {
      setChargement(true); setAims(null);
      lirePdf(f).then((r) => { setAims(r); setRemplacer(true); setMsg(r.avertissements.join(" ")); }).catch((e) => setMsg(`Lecture du PDF impossible : ${e?.message ?? e}`)).finally(() => setChargement(false));
      return;
    }
    setAims(null);
    if (/\.(xlsx?|numbers|docx?)$/i.test(f.name)) { setMsg(`« ${f.name} » : exportez-le d'abord en CSV (Numbers/Excel → Exporter → CSV).`); return; }
    f.text().then(setTexte);
  };
  return (
    <Modal titre="Importer un programme" onClose={onClose}>
      <p className="hint"><b>PDF AIMS</b> (« Personal Crew Schedule Report ») ou <b>CSV</b>. Colonnes CSV reconnues : date ; type ; vol ; de ; a ; dep ; arr ; bloc ; tvt ; nuit ; role ; note. Séparateur « ; » ou « , ». Heures en UTC.</p>
      <div className="row">
        <label className="btn ghost file">Choisir un fichier<input type="file" onChange={(e) => { if (e.target.files?.[0]) lire(e.target.files[0]); e.target.value = ""; }} /></label>
        <button className="btn ghost" onClick={() => download("modele-programme.csv", CSV_MODELE, "text/csv")}>Modèle CSV</button>
      </div>
      {chargement && <p className="hint">Lecture du PDF…</p>}
      {aims && (
        <div className="aims-info">
          <b>Roster AIMS · {aims.periode ? `${aims.periode.debut.split("-").reverse().join("/")} → ${aims.periode.fin.split("-").reverse().join("/")}` : "période inconnue"}</b>
          <span>{aims.activites.length} activités reconnues · import dans <b>{moisLibelle(cible)}</b></span>
          {Object.keys(aims.totaux).length > 0 && <span className="mono small">{Object.entries(aims.totaux).map(([k, v]) => `${k} ${v}`).join(" · ")}</span>}
        </div>
      )}
      {msg && <p className="hint warn-t">{msg}</p>}
      {!aims && <textarea className="mono" rows={5} placeholder="…ou collez un CSV ici" value={texte} onChange={(e) => setTexte(e.target.value)} />}
      {res && (
        <>
          <div className="preview">
            <table>
              <thead><tr><th>#</th><th>Date</th><th>Type</th><th>Route</th><th>Heures</th><th>Rôle</th><th>État</th></tr></thead>
              <tbody>
                {res.lignes.map((l: CsvLigne) => (
                  <tr key={l.n} className={l.activite ? (l.erreurs.length ? "warn" : "") : "err"}>
                    <td>{l.n}</td><td>{l.activite?.date ?? "—"}</td><td>{l.activite?.type ?? ""}</td>
                    <td>{l.activite?.de ? `${l.activite.vol ? l.activite.vol + " " : ""}${l.activite.de}→${l.activite.a ?? ""}` : l.activite?.note ?? ""}</td>
                    <td>{l.activite?.depUtc ?? ""}{l.activite?.arrUtc ? `–${l.activite.arrUtc}` : ""}</td>
                    <td>{l.activite?.role ?? ""}</td>
                    <td>{l.erreurs.length ? l.erreurs.join(" ; ") : "OK"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">{ok.length} ligne(s) importable(s), {res.lignes.length - ok.length} rejetée(s).{hors.length ? ` Attention : ${hors.length} hors de ${moisLibelle(cible)}.` : ""}</p>
          <label className="check"><input type="checkbox" checked={remplacer} onChange={(e) => setRemplacer(e.target.checked)} /> Remplacer les activités existantes de cette version</label>
          <div className="row-end"><button className="btn" disabled={!ok.length} onClick={() => onImport(ok.map((l) => l.activite!), remplacer, cible)}>Valider l'import</button></div>
        </>
      )}
    </Modal>
  );
}

// ================================================================= ESTIMATION

function EstimationVue({ ctx }: { ctx: Ctx }) {
  const { est, estP, estR, version, rec } = ctx;
  const [open, setOpen] = React.useState<string | null>(null);
  const [ecart, setEcart] = React.useState<string | null>(null);
  const cr = est.credits;
  const v = (version === "realise" ? rec.realise : rec.prevu) ?? versionVide();
  const maxGain = Math.max(1, ...est.rubriques.filter((r) => r.sens === "gain").map((r) => r.montant ?? 0));
  const actsById = new Map(v.activites.map((a) => [a.id, a]));
  return (
    <div className="estimation">
      <div className="panel credits">
        <div className="panel-h"><b>Heures décomptées</b><span className="mono">{cr.decompteMin != null ? fmtDuree(cr.decompteMin) : "—"}</span></div>
        <div className="gauges">
          <Gauge c="#29d3ff" l="Ligne" v={cr.ligneMin} max={Math.max(cr.decompteMin ?? 1, 1)} />
          <Gauge c="#b46cff" l="Instruction" v={cr.instructionMin} max={Math.max(cr.decompteMin ?? 1, 1)} />
          <Gauge c="#ffa63d" l="Simulateur" v={cr.simuMin} max={Math.max(cr.decompteMin ?? 1, 1)} />
          <Gauge c="#3ee08f" l={cr.garantieAppliquee ? "Garantie ✓" : "Garantie"} v={est.bareme?.garantie.minutes ?? 0} max={Math.max(cr.decompteMin ?? 1, 1)} />
        </div>
        <p className="formule">{v.decompteForce != null ? `Imposé : ${fmtCentiemes(v.decompteForce)} h (saisi)` : cr.formule}</p>
      </div>

      <div className={`perimetre ${est.partielle ? "warn" : ""}`}>
        {est.partielle && <b>Estimation partielle · </b>}{est.perimetre}
        {est.aConfirmer.length > 0 && <ul>{est.aConfirmer.map((x) => <li key={x}>À confirmer : {x}</li>)}</ul>}
      </div>

      <div className="rubriques">
        {est.rubriques.map((r) => {
          const c = COUL_RUB[r.code] ?? "#8aa0c8";
          const isOpen = open === r.code + r.libelle;
          return (
            <div key={r.code + r.libelle} className={`rub ${r.sens} ${r.statut}`} style={{ ["--c" as string]: c }}>
              <button className="rub-h" onClick={() => setOpen(isOpen ? null : r.code + r.libelle)}>
                <Arc value={r.sens === "gain" ? (r.montant ?? 0) / maxGain : r.montant ? 1 : 0} color={c} size={44} stroke={5} />
                <span className="rub-t"><small>{r.code}</small>{r.libelle}</span>
                <span className="rub-m">{r.statut === "aconfirmer" && r.montant == null ? <em>À confirmer</em> : <>{r.sens === "retenue" ? "−" : ""}{fmtDZD(r.montant)}</>}
                  {r.statut === "saisi" && <small className="badge">saisi</small>}
                  {r.statut === "aconfirmer" && r.montant != null && <small className="badge warn">à confirmer</small>}
                </span>
              </button>
              {isOpen && (
                <div className="rub-d">
                  {r.quantite && <div><span>Quantité</span><b>{r.quantite}</b></div>}
                  {r.taux && <div><span>Taux</span><b>{r.taux}</b></div>}
                  <div><span>Formule</span><b>{r.formule}</b></div>
                  <div><span>Montant</span><b>{fmtDZD(r.montant)}</b></div>
                  {r.raisons.map((x) => <div key={x} className="warn-t">{x}</div>)}
                  {r.activites.length > 0 && (
                    <div className="rub-acts">
                      <span>Activités prises en compte ({r.activites.length})</span>
                      {r.activites.map((id) => { const l = cr.lignes.find((x) => x.id === id); const a = actsById.get(id); return a ? <div key={id} className="mono small">{actLib(a)} · {l ? `${fmtDuree(l.minutes)} (${l.source})` : ""}</div> : null; })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {estR && (
        <div className="panel">
          <div className="panel-h"><b>Prévu ↔ Réalisé</b><span className="mono" style={{ color: estR.net - estP.net < 0 ? C_REAL : "#3ee08f" }}>{fmtDZD(estR.net - estP.net, { signe: true })}</span></div>
          <div className="cmp-wrap"><table className="cmp">
            <thead><tr><th>Rubrique</th><th style={{ color: C_PREVU }}>Prévu</th><th style={{ color: C_REAL }}>Réalisé</th><th>Écart</th></tr></thead>
            <tbody>
              {comparerEstimations(estP, estR).map((l) => (
                <tr key={l.code} className={l.ecart ? "has" : ""} onClick={() => l.ecart && setEcart(ecart === l.code ? null : l.code)}>
                  <td><small>{l.code}</small> {l.libelle}</td><td>{fmtDZD(l.a)}</td><td>{fmtDZD(l.b)}</td>
                  <td className={l.ecart ? (l.ecart < 0 ? "neg" : "pos") : ""}>{l.ecart ? fmtDZD(l.ecart, { signe: true }) : l.statut || "="}</td>
                </tr>
              ))}
              <tr className="tot"><td>Net</td><td>{fmtDZD(estP.net)}</td><td>{fmtDZD(estR.net)}</td><td>{fmtDZD(estR.net - estP.net, { signe: true })}</td></tr>
            </tbody>
          </table></div>
          {ecart && <Explication code={ecart} ctx={ctx} />}
          {!ecart && <p className="hint">Touchez une ligne avec un écart pour voir ce qui l'explique.</p>}
        </div>
      )}
    </div>
  );
}

function Explication({ code, ctx }: { code: string; ctx: Ctx }) {
  const { estP, estR, rec } = ctx;
  if (!estR || !rec.realise) return null;
  const d = diffActivites(rec.prevu, rec.realise);
  const p = estP.credits, r = estR.credits;
  const q = (l: string, a: number, b: number) => (a !== b ? <li key={l}>{l} : {fmtDuree(a)} → {fmtDuree(b)} ({fmtDuree(b - a)})</li> : null);
  const rp = estP.rubriques.find((x) => x.code === code), rr = estR.rubriques.find((x) => x.code === code);
  return (
    <div className="explic">
      <b>Pourquoi {code} change</b>
      <ul>
        {rp?.quantite !== rr?.quantite && <li>Quantité : {rp?.quantite ?? "—"} → {rr?.quantite ?? "—"}</li>}
        {q("Heures de ligne", p.ligneMin, r.ligneMin)}
        {q("Heures d'instruction/contrôle", p.instructionMin, r.instructionMin)}
        {q("Simulateur", p.simuMin, r.simuMin)}
        {p.decompteMin != null && r.decompteMin != null && q("Décompté", p.decompteMin, r.decompteMin)}
        {p.garantieAppliquee !== r.garantieAppliquee && <li>La garantie {r.garantieAppliquee ? "s'applique désormais" : "ne s'applique plus"}</li>}
      </ul>
      {d.length > 0 && <><span>Activités concernées</span><ul>{d.map((x, i) => <li key={i}>{x.kind === "ajout" ? "Ajout" : x.kind === "suppression" ? "Supprimé" : "Modifié"} : {actLib(x.realise ?? x.prevu!)}{x.champs.length ? ` (${x.champs.join(", ")})` : ""}</li>)}</ul></>}
      {["101", "399", "219", "012"].includes(code) && <p className="hint">Cette rubrique dépend du temps de vol : l'écart découle des changements ci-dessus.</p>}
    </div>
  );
}

function Gauge({ c, l, v, max }: { c: string; l: string; v: number; max: number }) {
  return (
    <div className="gauge">
      <Arc value={v / max} color={c} size={64} stroke={6} />
      <div className="g-v" style={{ color: c }}>{fmtDuree(v)}</div>
      <div className="g-l">{l}</div>
    </div>
  );
}

// =================================================================== BULLETIN

function BulletinVue({ ctx }: { ctx: Ctx }) {
  const { st, rec, estP, estR } = ctx;
  const e = estR ?? estP;
  const bul = rec.bulletin ?? { lignes: [], net: null };
  const setBul = (f: (b: NonNullable<MonthRecord["bulletin"]>) => NonNullable<MonthRecord["bulletin"]>) => st.majMois(rec.key, (m) => ({ ...m, bulletin: f(m.bulletin ?? { lignes: [], net: null }) }));
  const [nl, setNl] = React.useState({ code: "", libelle: "", montant: "", sens: "gain" as "gain" | "retenue" });
  const cmp = comparerBulletin(e, bul);
  const prefill = () => setBul((b) => ({ ...b, lignes: [...b.lignes, ...e.rubriques.filter((r) => r.sens !== "info" && !b.lignes.some((l) => l.code === r.code)).map((r): BulletinLigne => ({ code: r.code, libelle: r.libelle, montant: 0, sens: r.sens === "retenue" ? "retenue" : "gain" }))] }));
  const ecartNet = bul.net != null ? bul.net - e.net : null;
  return (
    <div className="bulletin">
      <div className="panel">
        <div className="panel-h"><b>Bulletin de {moisLibelle(e.moisPaie)}</b><span className="small">comparé au {estR ? "réalisé" : "prévu"}</span></div>
        <div className="three">
          <div><span>Estimation</span><b style={{ color: estR ? C_REAL : C_PREVU }}>{fmtDZD(e.net)}</b></div>
          <div><span>Bulletin</span><b>{fmtDZD(bul.net)}</b></div>
          <div><span>Écart</span><b className={ecartNet ? (ecartNet < 0 ? "neg" : "pos") : ""}>{ecartNet == null ? "—" : fmtDZD(ecartNet, { signe: true })}</b></div>
        </div>
        <Champ label="Net à payer du bulletin"><input inputMode="decimal" key={rec.key + "net"} defaultValue={bul.net == null ? "" : fmtDZD(bul.net)} onBlur={(ev) => setBul((b) => ({ ...b, net: parseDZD(ev.target.value) }))} /></Champ>
      </div>

      <div className="panel">
        <div className="panel-h"><b>Rubriques du bulletin</b><button className="btn small ghost" onClick={prefill}>Reprendre les rubriques</button></div>
        {bul.lignes.map((l, i) => (
          <div key={l.code + i} className="bl-row">
            <input className="code" value={l.code} onChange={(ev) => setBul((b) => ({ ...b, lignes: b.lignes.map((x, j) => (j === i ? { ...x, code: ev.target.value } : x)) }))} />
            <input className="lib" value={l.libelle} onChange={(ev) => setBul((b) => ({ ...b, lignes: b.lignes.map((x, j) => (j === i ? { ...x, libelle: ev.target.value } : x)) }))} />
            <select value={l.sens} onChange={(ev) => setBul((b) => ({ ...b, lignes: b.lignes.map((x, j) => (j === i ? { ...x, sens: ev.target.value as "gain" | "retenue" } : x)) }))}><option value="gain">Gain</option><option value="retenue">Retenue</option></select>
            <input className="mt" inputMode="decimal" key={rec.key + l.code + i + l.montant} defaultValue={fmtDZD(l.montant)} onBlur={(ev) => setBul((b) => ({ ...b, lignes: b.lignes.map((x, j) => (j === i ? { ...x, montant: parseDZD(ev.target.value) ?? 0 } : x)) }))} />
            <button className="icon-btn" aria-label="Supprimer" onClick={() => setBul((b) => ({ ...b, lignes: b.lignes.filter((_, j) => j !== i) }))}>✕</button>
          </div>
        ))}
        <div className="bl-row add">
          <input className="code" placeholder="Code" value={nl.code} onChange={(ev) => setNl({ ...nl, code: ev.target.value })} />
          <input className="lib" placeholder="Libellé" value={nl.libelle} onChange={(ev) => setNl({ ...nl, libelle: ev.target.value })} />
          <select value={nl.sens} onChange={(ev) => setNl({ ...nl, sens: ev.target.value as "gain" | "retenue" })}><option value="gain">Gain</option><option value="retenue">Retenue</option></select>
          <input className="mt" placeholder="Montant" inputMode="decimal" value={nl.montant} onChange={(ev) => setNl({ ...nl, montant: ev.target.value })} />
          <button className="icon-btn" aria-label="Ajouter" disabled={!nl.code || parseDZD(nl.montant) == null} onClick={() => { setBul((b) => ({ ...b, lignes: [...b.lignes, { code: nl.code, libelle: nl.libelle || nl.code, sens: nl.sens, montant: parseDZD(nl.montant) ?? 0 }] })); setNl({ code: "", libelle: "", montant: "", sens: "gain" }); }}>＋</button>
        </div>
      </div>

      {bul.lignes.length > 0 && (
        <div className="panel">
          <div className="panel-h"><b>Estimation · Bulletin · Écart</b></div>
          <div className="cmp-wrap"><table className="cmp">
            <thead><tr><th>Rubrique</th><th>Estimation</th><th>Bulletin</th><th>Écart</th></tr></thead>
            <tbody>
              {cmp.map((l) => (
                <tr key={l.code + l.libelle} className={l.statut === "À rapprocher" ? "rap" : ""}>
                  <td><small>{l.code}</small> {l.libelle}</td><td>{fmtDZD(l.a)}</td><td>{fmtDZD(l.b)}</td>
                  <td className={l.ecart ? (l.ecart < 0 ? "neg" : "pos") : ""}>{l.statut === "À rapprocher" ? <span className="badge warn">À rapprocher</span> : l.ecart != null ? (l.ecart === 0 ? "=" : fmtDZD(l.ecart, { signe: true })) : <small>{l.statut}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}
    </div>
  );
}

// =================================================================== RÉGLAGES

function Reglages({ st, onClose }: { st: Store; onClose: () => void }) {
  const { prefs, espace, setEspace } = st;
  const [sel, setSel] = React.useState(espace.baremes[espace.baremes.length - 1]?.id ?? "");
  const b = espace.baremes.find((x) => x.id === sel) ?? null;
  const [json, setJson] = React.useState(b ? JSON.stringify(b, null, 2) : "");
  const [msg, setMsg] = React.useState("");
  React.useEffect(() => { setJson(b ? JSON.stringify(b, null, 2) : ""); }, [sel]); // eslint-disable-line
  const majB = (f: (x: Bareme) => Bareme) => setEspace((e) => ({ ...e, baremes: e.baremes.map((x) => (x.id === sel ? f(x) : x)) }));
  const lireFichier = (f: File) => f.text().then((t) => {
    const r = importer(t);
    if (!r.ok) { setMsg(r.erreur); return; }
    if (prefs.demo && r.data.mois.length) { setMsg("Import refusé en mode démonstration : quittez la démo pour importer vos données."); return; }
    setEspace((e) => ({
      mois: r.data.mois.length ? [...e.mois.filter((m) => !r.data.mois.some((n) => n.key === m.key)), ...r.data.mois].sort((x, y) => x.key.localeCompare(y.key)) : e.mois,
      baremes: [...e.baremes.filter((x) => !r.data.baremes.some((n) => n.id === x.id)), ...r.data.baremes.map((x) => ({ ...x, demo: prefs.demo || undefined }))],
    }));
    setMsg(`Importé : ${r.data.mois.length} mois, ${r.data.baremes.length} barème(s).`);
  });
  const h = (m: number | null) => (m == null ? "" : fmtDuree(m));
  return (
    <Modal titre="Réglages" onClose={onClose}>
      <section className="set">
        <h3>Mode</h3>
        <div className="seg-mini wide">
          <button className={!prefs.demo ? "on" : ""} onClick={() => st.setPrefs((p) => ({ ...p, demo: false, mois: null }))}>Mes données</button>
          <button className={prefs.demo ? "on" : ""} onClick={() => st.setPrefs((p) => ({ ...p, demo: true, mois: null }))}>Démonstration</button>
        </div>
        {prefs.demo && <div className="row"><button className="btn" onClick={() => { st.chargerMoisDemo(); onClose(); }}>Importer le mois d'essai</button><button className="btn ghost" onClick={() => st.reinitDemo()}>Réinitialiser la démo</button></div>}
        <h3>Apparence</h3>
        <div className="seg-mini wide">
          {(["auto", "sombre", "clair"] as const).map((t) => <button key={t} className={prefs.theme === t ? "on" : ""} onClick={() => st.setPrefs((p) => ({ ...p, theme: t }))}>{t === "auto" ? "Auto" : t === "sombre" ? "Sombre" : "Clair"}</button>)}
        </div>
      </section>

      <section className="set">
        <h3>Barème {prefs.demo && <span className="badge warn">fictif</span>}</h3>
        <div className="row">
          <select value={sel} onChange={(e) => setSel(e.target.value)}>{espace.baremes.map((x) => <option key={x.id} value={x.id}>{x.libelle} · dès {x.validFrom}</option>)}</select>
          <button className="btn ghost small" onClick={() => { const n = { ...(b ?? baremeVide("2026-01")), id: "b" + uid(), libelle: "Nouveau barème", validFrom: addMonths(b?.validFrom ?? "2026-01", 1), demo: prefs.demo || undefined }; setEspace((e) => ({ ...e, baremes: [...e.baremes, n] })); setSel(n.id); }}>Dupliquer daté</button>
        </div>
        {b && (
          <div className="grid2">
            <Champ label="Libellé"><input key={b.id + "l"} defaultValue={b.libelle} onBlur={(e) => majB((x) => ({ ...x, libelle: e.target.value }))} /></Champ>
            <Champ label="Valable dès la paie de" aide="AAAA-MM"><input key={b.id + "v"} defaultValue={b.validFrom} onBlur={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && majB((x) => ({ ...x, validFrom: e.target.value }))} /></Champ>
            <Champ label="Salaire de base mensuel"><input inputMode="decimal" key={b.id + "b"} defaultValue={b.baseMensuel == null ? "" : fmtDZD(b.baseMensuel)} onBlur={(e) => majB((x) => ({ ...x, baseMensuel: parseDZD(e.target.value) }))} /></Champ>
            <Champ label="Prix de l'heure de vol (PHV)"><input inputMode="decimal" key={b.id + "p"} defaultValue={b.phv == null ? "" : fmtDZD(b.phv)} onBlur={(e) => majB((x) => ({ ...x, phv: parseDZD(e.target.value) }))} /></Champ>
            <Champ label="Garantie (h:mm)"><input key={b.id + "g"} defaultValue={h(b.garantie.minutes)} onBlur={(e) => majB((x) => ({ ...x, garantie: { ...x.garantie, minutes: parseDuree(e.target.value) } }))} /></Champ>
            <Champ label="Mode de garantie">
              <select value={b.garantie.mode} onChange={(e) => majB((x) => ({ ...x, garantie: { ...x.garantie, mode: e.target.value as Bareme["garantie"]["mode"] } }))}>
                <option value="instructeur">Garantie + instruction en plus</option><option value="plancher">Plancher simple</option><option value="aucune">Aucune</option>
              </select>
            </Champ>
            <Champ label="Crédit simu instructeur"><input key={b.id + "s"} defaultValue={h(b.simCreditMin)} onBlur={(e) => majB((x) => ({ ...x, simCreditMin: parseDuree(e.target.value) }))} /></Champ>
            <Champ label="Cotisation 303" aide="vide = à confirmer"><input inputMode="decimal" key={b.id + "3"} defaultValue={b.cotisation303 == null ? "" : fmtDZD(b.cotisation303)} onBlur={(e) => majB((x) => ({ ...x, cotisation303: parseDZD(e.target.value) }))} /></Champ>
          </div>
        )}
        <details>
          <summary>Barème complet (JSON : taux, IRG, TVT des routes, types d'activité)</summary>
          <textarea className="mono" rows={12} value={json} onChange={(e) => setJson(e.target.value)} />
          <button className="btn small" onClick={() => { try { const n = JSON.parse(json) as Bareme; majB(() => ({ ...n, id: sel })); setMsg("Barème mis à jour."); } catch { setMsg("JSON invalide."); } }}>Appliquer le JSON</button>
        </details>
      </section>

      <section className="set">
        <h3>Sauvegarde locale</h3>
        <p className="hint">Tout reste sur cet appareil. Exportez régulièrement pour garder vos mois et barèmes.</p>
        <div className="row">
          <button className="btn" onClick={() => download(`paylog737-sauvegarde-${prefs.demo ? "demo-" : ""}${new Date().toISOString().slice(0, 10)}.json`, exporter(espace.mois, espace.baremes))}>Exporter</button>
          <button className="btn ghost" onClick={() => { navigator.clipboard?.writeText(exporter(espace.mois, espace.baremes)).then(() => setMsg("Sauvegarde copiée dans le presse-papiers."), () => setMsg("Copie impossible ici.")); }}>Copier</button>
          <label className="btn ghost file">Importer (sauvegarde ou barème)<input type="file" onChange={(e) => { if (e.target.files?.[0]) lireFichier(e.target.files[0]); e.target.value = ""; }} /></label>
        </div>
        {msg && <p className="hint ok">{msg}</p>}
      </section>
      <p className="foot">PayLog 737 · estimation indicative, ne remplace pas le bulletin officiel.</p>
    </Modal>
  );
}
