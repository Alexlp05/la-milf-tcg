---
name: nouvelle-carte
description: Crée des cartes de La Milf TCG à partir de photos et d'une anecdote déposées dans cartes/a-faire — texte de la carte, illustrations générées avec Gemini (Nano Banana), variantes Shiny et Gold, puis publication en base. À utiliser quand l'utilisateur tape /nouvelle-carte ou demande de créer, générer, illustrer ou publier une nouvelle carte du jeu.
argument-hint: "[dossier… | tout]"
---

# /nouvelle-carte — l'atelier de cartes

Réponds en français et tutoie l'utilisateur. Arguments : un ou plusieurs noms de dossiers de `cartes/a-faire/`, ou `tout` (toutes les cartes en préparation). Sans argument, affiche l'état de l'atelier et demande par quelles cartes commencer.

## Organisation des fichiers

```
cartes/                      ignoré par Git (dépôt public) : photos privées et images générées
  _style/refs/               2-3 illustrations validées, envoyées à chaque génération (cohérence de la série)
  a-faire/<dossier>/         une carte en préparation
    idee.md                  l'anecdote (modèle : .claude/skills/nouvelle-carte/idee-modele.md)
    *.jpg|png|webp           les photos : personnes, lieu ou objet
    carte.json               le texte de la carte, écrit par toi (format plus bas)
    propositions/N.webp      illustrations proposées, au format carte 5:7
    variantes/SHINY-N.webp   variantes Shiny et Gold
  publiees/<dossier>/        rangé automatiquement après publication
  planche.html               planche-contact pour choisir
```

Guide de style des illustrations : `.claude/skills/nouvelle-carte/style.md` (lu par le script ; à modifier pour faire évoluer le style).

## Prérequis (vérifie-les au premier lancement)

- `GEMINI_API_KEY` dans `.env.local` (clé Google AI Studio, facturation activée). Ne lis ni n'affiche jamais sa valeur : en cas d'erreur « clé manquante », demande à l'utilisateur de l'ajouter lui-même.
- La base de production a les colonnes `family` et `series` sur `cards` (sinon `list.mjs` échoue sur une colonne inconnue : signale-le, ne modifie pas la base de toi-même).
- Si `cartes/a-faire` n'existe pas, crée-le avec un dossier `_exemple` contenant une copie de `idee-modele.md`, et explique comment préparer une carte. Pour toute une liste d'idées d'un coup, c'est `/idees-cartes` qui prépare les dossiers.

## Déroulé

1. **État des lieux** — `node scripts/cartes/list.mjs --full` : cartes en jeu (ton, familles, prochain identifiant libre) et cartes en préparation.
2. **Texte** — pour chaque dossier ciblé : lis `idee.md` et regarde les photos (outil Read). **Fais ensuite raconter le lore et demande les raretés** (deux sections suivantes, dans le même message) et attends la réponse. Écris alors `carte.json`. Les identifiants se suivent à partir du prochain libre ; ne réutilise jamais un identifiant existant. Présente ensuite toutes les cartes du lot dans un tableau compact (identifiant, nom, titre, type, famille, raretés et stocks, action, lore, combo et faiblesse de duel) et ajuste selon les retours avant de générer la moindre image.
3. **Illustrations** — `node scripts/cartes/generate.mjs <dossier> --n 2` pour chaque carte (environ 0,04 $ l'image en 1K, assez net pour le format des cartes). **Budget : 15 € maximum pour toute la série**, fixé par l'utilisateur. Le script suit la dépense dans `cartes/_budget.json` et refuse de dépasser 13 $ hors taxes. Prévois au plus 4 images par carte (2 propositions, plus Shiny et Gold si la carte existe dans ces raretés) ; le reste, environ 90 images, sert aux retouches. Donne la dépense cumulée après chaque lot, et ne relève jamais le plafond ni la taille sans son accord. Pour un lot, lance les cartes l'une après l'autre en tâche de fond et continue pendant ce temps.
4. **Choix** — `node scripts/cartes/planche.mjs [dossiers]`, puis montre `cartes/planche.html` à l'utilisateur. Il répond par exemple « tmax 2, kebab 4, canape refais ». Note le choix dans `illustration.choice`. Retouche : `generate.mjs <dossier> --edit N "consigne en anglais"` ; nouvelle série : relance avec `--n 2` (la numérotation continue). Si rien ne va, retravaille `illustration.scene` plutôt que d'enchaîner les essais.
5. **Variantes** — pour chaque carte choisie, seulement pour les raretés Shiny et Gold que l'utilisateur lui a données : `generate.mjs <dossier> --variant SHINY` et `--variant GOLD` (à partir de `illustration.choice`). Montre la planche, puis note les retenues dans `illustration.variants`, par exemple `{ "SHINY": "variantes/SHINY-1.webp", "GOLD": "variantes/GOLD-1.webp" }`. Les autres raretés utilisent l'illustration principale.
6. **Références de style** — après les 2 ou 3 premières cartes validées, propose de copier les meilleures illustrations dans `cartes/_style/refs/` : les suivantes leur ressembleront.
7. **Publication** — `node scripts/cartes/publish.mjs <dossier> --dry-run` pour chaque carte, montre le résumé, puis **demande une confirmation explicite** : la publication écrit dans la base de production et rend la carte tirable par tous les joueurs. Après accord : `publish.mjs <dossier>`. Pour corriger une carte déjà publiée, remets son dossier dans `cartes/a-faire/` puis lance `publish.mjs <dossier> --update` (les stocks existants ne sont jamais modifiés).

## Faire raconter le lore

À chaque création de carte, avant d'écrire `carte.json`, demande à l'utilisateur de raconter le lore, même si `idee.md` contient déjà une anecdote : pars alors de ce qui est écrit et demande ce qui manque. C'est la matière de l'action, du combo, de la faiblesse et de la scène.

- Pose la demande en texte libre dans le chat, sans choix multiples : il doit pouvoir raconter à sa façon.
- Adapte 3 à 5 questions courtes à la carte, par exemple :
  - l'histoire culte : que s'est-il passé, où, avec qui ?
  - sa phrase, son tic ou sa manie : de quoi tirer **l'action** (l'attaque de la carte) ;
  - avec qui ou quoi ça fait la paire : de quoi tirer **le combo** ;
  - son point faible, sa bête noire, son rival : de quoi tirer **la faiblesse** ;
  - le détail visuel à ne pas oublier, et ce qu'il vaut mieux éviter.
- Ajoute dans le même message les questions « À trancher » de `idee.md`.
- Pour un lot, avance par groupes de 3 à 5 cartes, une rubrique par carte, pour que ça reste facile à raconter.
- Si la réponse est maigre, relance une seule fois sur le détail le plus prometteur. S'il dit « invente » ou « passe », avance avec ce que tu as et signale ce que tu as inventé.
- Note ses réponses dans `idee.md` (« L'anecdote », « Pistes de duel », « À éviter ») et vide les questions réglées, pour ne jamais les reposer.
- Dans le tableau de présentation, indique de quel élément du lore viennent l'action, le combo et la faiblesse. N'attribue pas à la bande un souvenir qu'il n'a pas raconté.

## Demander les raretés

Pour chaque carte, demande à l'utilisateur dans quelles raretés elle doit exister. C'est son choix : ne le fais jamais à sa place, même s'il dit « invente » ou « passe » pour le lore. S'il oublie d'y répondre, repose seulement cette question avant d'écrire `carte.json`.

- Pose la question à la fin de la rubrique de chaque carte, dans le même message que le lore : « Raretés ? C · R · UR · S · G », avec en une ligne ta suggestion et sa raison (statut dans la bande, force de l'anecdote, équilibre du lot).
- Rappelle une fois par lot les stocks habituels : Commune et Rare illimitées, Ultra Rare 20, Shiny 3, Gold 1. Ils s'appliquent sauf s'il donne un autre nombre (« UR 10 »).
- Il peut répondre en abrégé : « toutes », « C R UR », « tout sauf Gold », ou une même réponse pour tout le lot.
- Écris dans `scarcity` seulement les raretés choisies. Une carte sans Commune ni Rare est plus dure à obtenir : signale-le, sans bloquer.
- `list.mjs` compte les raretés déjà choisies. Préviens si la série manque de Communes ou de Rares, qui remplissent les boosters.
- `publish.mjs --update` peut ajouter une rareté à une carte publiée, mais n'en retire pas et ne change pas les stocks. Fais donc confirmer les raretés avant la publication.

## Format de `carte.json`

```json
{
  "id": "card_011",
  "name": "T-Max",
  "title": "Le bouffeur de fumigène",
  "type": "PERSONNAGE",
  "overallScore": 94,
  "actionDescription": "Écarte les bras dans la passion pour récupérer le rare.",
  "actionValue": 15,
  "loreAlbum": "Les savants disent qu'il n'existe pas meilleur crâne rasé que celui de Ludo.",
  "family": "Biarritz 2026",
  "series": 1,
  "secret": false,
  "duel": {
    "combos": [{ "with": "card_004", "name": "Le duo du dimanche", "effect": "ATT", "value": 20 }],
    "weaknesses": [{ "fears": "card_007", "name": "Allergie au réveil", "value": 15 }]
  },
  "scarcity": { "COMMUNE": null, "RARE": null, "ULTRA_RARE": 20, "SHINY": 3, "GOLD": 1 },
  "illustration": {
    "scene": "In English: who does what, where, with which expression and key props.",
    "people": ["ludo-1.jpg", "ludo-2.jpg"],
    "decor": ["tribune.jpg"],
    "choice": null,
    "variants": {}
  }
}
```

- `scarcity` : `null` = illimité, un nombre = exemplaires numérotés ; une rareté absente n'existe pas pour cette carte. Toujours rempli d'après la réponse de l'utilisateur (section « Demander les raretés »).
- `series` : 1 pour toutes les cartes du lancement du 2 janvier 2027.
- `secret` : `true` pour une carte secrète, jamais en booster ni en fabrication. Elle ne s'obtient que par un easter egg, à créer ensuite dans l'admin (onglet « Combos & secrets »). Propose-le seulement si `idee.md` le demande ou si l'anecdote est un vrai délire d'initiés.
- `duel` : règles du mini-jeu de duel. Pour chaque nouvelle carte, propose **un combo et une faiblesse** tirés de l'anecdote, avec des cartes déjà en jeu ou du même lot. `list.mjs` liste les règles existantes ; évite les doublons. Pars des « Pistes de duel » de `idee.md` : elles citent l'autre carte par son nom de dossier. Un lien ne s'enregistre que vers une carte qui a déjà un identifiant (en jeu ou dans le même lot) ; sinon, garde la piste pour la carte publiée en second.
  - `combos` : la carte et `with` dans la même équipe donnent un bonus. `effect` vaut `ATT` (attaque), `DEF` (défense), `HEAL` (points de vie) ou `CRIT` (premier coup critique, sans `value`). `value` va de 10 à 25 en général.
  - `weaknesses` : la carte « craint » `fears`. Face à elle, l'équipe perd `value` d'attaque (10 à 20) et l'action de la carte est bloquée.
  - Le nom est court et drôle, comme un titre de carte (« Le duo du dimanche », « Allergie au réveil »). Un combo relie des cartes qui vont ensemble dans les souvenirs de la bande, une faiblesse une rivalité ou une gêne connue.
  - Au duel, un perso est l'attaquant, un objet ajoute la moitié de sa note, un lieu fait la défense, un souvenir ou une référence sert de joker.
- `illustration.decor` : facultatif, les photos d'un lieu, d'un objet ou d'une tenue à garder reconnaissable. Regarde chaque photo et range-la dans `people` ou `decor`. Sans liste, toutes les photos vont dans `decor` pour une carte LIEU ou OBJET, et dans `people` pour les autres types. `generate.mjs` signale les photos qui ne seraient pas envoyées ; `--dry-run` montre le prompt et les images jointes sans rien dépenser.
- `scene` : nomme la source de lumière et la couleur dominante de la carte, et varie cette couleur d'une carte à l'autre. Jamais d'enfant avec de l'alcool.
- `illustration.people` : facultatif (par défaut, toutes les photos du dossier, dans l'ordre alphabétique). Avec plusieurs personnes, désigne-les dans `scene` par leur rang dans cette liste, par exemple « the bald man with a beard from people photo 1 ».

## Le ton des cartes

Inspire-toi des cartes en jeu (`list.mjs --full`) :
- **name** : court, comme la bande appelle la personne ou la chose (« T-Max », « Le Kebab du Dimanche »).
- **title** : un surnom épique de 2 à 5 mots (« Le bouffeur de fumigène », « Maître de la Playlist », « Zone de Non-Droit »).
- **actionDescription** : une phrase, un faux effet de jeu absurde, souvent chiffré (« Restaure 30 points de dignité après une soirée trop arrosée. »). Le chiffre cité est égal à `actionValue`.
- **actionValue** : entier de 1 à 50.
- **overallScore** : de 50 à 99, selon le statut de légende dans la bande (les incontournables au-dessus de 85).
- **loreAlbum** : une ou deux phrases de fausse légende (« On raconte que… », « Les savants disent… », « Certains affirment… »). Varie les tournures d'une carte à l'autre.
- **family** : celle de `idee.md`. Réutilise exactement l'orthographe d'une famille existante.
- Humour complice, jamais humiliant, jamais sexuel ni vulgaire, même si l'anecdote s'y prête. Respecte la rubrique « À éviter » de `idee.md`.

## Garde-fous

- Ne commite jamais rien de `cartes/`, et n'envoie aucune photo ailleurs qu'à l'API Gemini.
- Rappelle une fois, au premier lot, que chaque pote doit être d'accord pour que sa photo serve à générer une carte.
- Si Gemini refuse une image (photo d'une vraie personne, contenu jugé sensible), reformule `scene` de façon plus neutre. Ne tente pas de contourner le filtre.
- Les images générées portent un filigrane invisible SynthID : c'est normal.
