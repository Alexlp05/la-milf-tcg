---
name: idees-cartes
description: Range une liste d'idées de cartes de La Milf TCG (note de téléphone, capture d'écran, message, liste tapée) en dossiers prêts dans cartes/a-faire — type, famille, pistes de duel, points sensibles et questions à trancher — et vérifie l'équilibre de la série pour les duels. À utiliser quand l'utilisateur tape /idees-cartes ou partage une liste d'idées de cartes à préparer.
argument-hint: "[liste d'idées, ou capture d'écran jointe]"
---

# /idees-cartes : de la liste d'idées aux dossiers de cartes

Réponds en français et tutoie l'utilisateur. Ce skill prépare le travail de `/nouvelle-carte` : il ne rédige pas les cartes, ne génère aucune image et n'écrit rien dans la base.

## Préférence de l'utilisateur

**Ne pose pas les questions propres à une carte** (orthographe d'un nom, qui est qui, une anecdote floue, un doublon possible). Note-les dans la rubrique « À trancher » du dossier concerné. `/nouvelle-carte` les posera au moment d'écrire cette carte. Avance sans attendre : seul un choix qui change tout le lot mérite une question avant de créer les dossiers.

## Déroulé

1. **État des lieux** : `node scripts/cartes/list.mjs`. Regarde les cartes en jeu, les familles existantes (à réutiliser avec la même orthographe) et les dossiers déjà dans `cartes/a-faire`. N'en recrée aucun.
2. **Lire la liste** : les captures avec l'outil Read. Une idée donne une carte. Écarte les doublons avec une carte en jeu ou un dossier existant, et signale-les.
3. **Classer chaque idée**
   - **Type** :
     - une personne de la bande, un animal ou une personne extérieure : `PERSONNAGE` ;
     - un endroit : `LIEU` ;
     - une chose : `OBJET` ;
     - un moment, une vidéo, une soirée : `SOUVENIR` ;
     - une phrase culte, un running gag, un mème de la bande : `REFERENCE`.
   - **Famille** : un thème de 3 à 15 cartes, le nom court et drôle (« La Ménagerie », « Les QG »). Au duel, une équipe compte une seule carte par rôle : perso, objet, lieu, joker. Le bonus de famille demande donc des cartes de rôles différents. Mélange les types dans une famille quand c'est possible. Une famille d'un seul type compte seulement pour l'album.
   - **Slug** : le nom du dossier, en minuscules, sans accent, mots séparés par des tirets (`plage-plougoulm`).
4. **Équilibre de la série** : il faut au moins 3 cartes par rôle pour que le draft propose un choix, idéalement 8 objets, 8 lieux et 8 jokers (souvenirs et références). Les persos sont toujours nombreux. S'il manque un rôle, propose des idées tirées de la liste elle-même : un objet caché dans un surnom (« X la cagette » donne la cagette), l'accessoire d'une anecdote, une phrase culte. Signale ces cartes comme des ajouts dans le résumé.
5. **Pistes de duel** : relie les idées qui vont ensemble avec un combo évident (une personne et son animal, un surnom et son objet, une personne et son moment culte), et une faiblesse si une rivalité est connue. Cite l'autre carte par son slug.
6. **Points sensibles**, dans « À éviter » :
   - hommage à un disparu : une carte tendre, pas une vanne ;
   - enfants et alcool : jamais ensemble sur une illustration ;
   - blague crue : on la garde sans la montrer ;
   - personne extérieure à la bande : son accord pour la photo, sinon un dessin d'après description.
7. **Plan, puis dossiers**
   - Écris le plan dans `cartes/_plans/AAAA-MM-JJ.json`. C'est une liste d'objets avec `slug`, `qui` (obligatoire), et selon le cas `type`, `famille`, `anecdote`, `illustration`, `eviter`, `duel`, `trancher`.
   - Recopie dans `qui` et `anecdote` ce que dit la liste, sans rien inventer. Le reste viendra de l'utilisateur.
   - Lance `node scripts/cartes/preparer.mjs cartes/_plans/<plan>.json --dry-run`, vérifie, puis relance sans `--dry-run`. Le script ne touche jamais à un dossier existant.
8. **Résumé**
   - Un tableau compact par famille : les cartes, leur type, les ajouts.
   - L'équilibre des rôles affiché par le script.
   - Ce qu'il reste à faire à l'utilisateur dans chaque dossier : 2 ou 3 photos nettes, l'anecdote, puis `/nouvelle-carte <dossier>` ou `/nouvelle-carte tout`.
   - Le nombre de dossiers qui ont des questions « À trancher ». Ne les détaille pas un par un.

## Garde-fous

- `cartes/` est ignoré par Git, parce que le dépôt est public. Les noms des potes et leurs anecdotes ne vont que là, jamais dans un fichier versionné, y compris ce skill.
- Pas de photo ici : c'est l'utilisateur qui les dépose dans les dossiers.
