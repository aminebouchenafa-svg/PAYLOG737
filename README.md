# PayLog 737 — *Du roster à la paie.*

Application web installable (PWA) pour iPhone et iPad : on saisit ou importe le programme du mois,
l'app estime la paie rubrique par rubrique, compare **Prévu / Réalisé**, puis l'estimation au **bulletin**.

- Hors ligne après le premier chargement (service worker).
- Données stockées **uniquement sur l'appareil** (localStorage), exportables en JSON.
- Barème séparé de l'interface, **daté** et modifiable (Réglages → Barème).
- Montants en centimes entiers, durées en minutes entières, arrondis par troncature comme sur les bulletins.
- Mode **Démonstration** séparé : barème fictif + mois d'essai, sans toucher aux données personnelles.

## Lancer

```bash
bun install        # ou npm install
bun run build      # produit dist/ (et docs/ pour GitHub Pages)
bun run start      # http://localhost:8737
bun test tests     # tests chiffrés vérifiables à la main
```

Le build utilise Bun (bundler intégré) et produit un `index.html` autonome. Ouvrir sur iPhone/iPad
→ Partager → « Sur l'écran d'accueil ».

## Données personnelles

Rien de réel n'est versionné : `private/`, `*.private.json` et les sauvegardes sont ignorés par Git.
Le barème réel se charge dans l'app via Réglages → Sauvegarde → Importer.

## Règles de calcul implémentées (rubriques)

| Code | Rubrique | Règle |
|---|---|---|
| 001 | Salaire de base | base × jours / 30 |
| 063 | Temps de vol décompté | heures décomptées × PHV |
| 218/006 | Zone / salaire de base | taux de zone × base (gain non imposable, abattu de l'assiette) |
| 219/012 | Zone / TV décompté | taux de zone × TV ; + congés × z / (1 − z) |
| 229 | Zone inhospitalière | heures × PHV (ni cotisé, ni imposé) |
| 231 | Absence hors base | heures × PHV ÷ 9,6 (ni cotisé, ni imposé) |
| 101 | Sécurité sociale | 9 % × (base + congés + TV − abattements) |
| 399 | IRG | barème mensuel sur net fiscal arrondi à 10, abattement 40 % (1 000–1 500) |
| 303/398 | Cotisations fixes | montants du barème |

Heures décomptées (mode « garantie instructeur ») :
`max(garantie ; heures de ligne) + instruction/contrôle + simulateur (forfait par séance)`,
chaque étape valant sa **TVT** (temps de vol théorique de la route) ; à défaut, bloc réel arrondi à 5 min, marqué « À confirmer ».
Toute donnée manquante passe la rubrique en « À confirmer » et l'estimation en « partielle ».
