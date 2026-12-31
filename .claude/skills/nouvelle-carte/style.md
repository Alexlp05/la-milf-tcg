# Guide de style des illustrations — La Milf TCG

Ce fichier est la source unique du style : `scripts/cartes/generate.mjs` lit les blocs `text` sous chaque titre `##` et les envoie au modèle d'image (en anglais, langue où il suit le mieux les consignes).
Modifie le texte des blocs pour faire évoluer le style ; garde les titres tels quels.

Les images de `cartes/_style/refs/` (2 ou 3 illustrations validées) sont envoyées avec chaque génération : ce sont elles qui rendent la série cohérente. Ce sont des cartes jugées très réussies : seuls le trait, la richesse du décor et l’intensité sont à reprendre, pas la scène ni la couleur.

## STYLE

```text
Epic illustration for a private trading-card game made by a group of adult friends about their inside jokes. An ordinary moment staged like the poster of a legend: grand, intense, charged with aura. The comedy comes from how seriously it is treated.
Art style: cartoon for adults, graphic-novel look. Confident black ink outlines of varying weight, visible ink hatching and texture in folds, hair and shadows, painterly color underneath. Realistic body proportions and believable faces with strong, intense expressions. Never childish, cute, chibi, goofy, toy-like, 3D-rendered or photographic.
Lighting: one powerful light source that belongs to the scene (flare, neon, headlights, bonfire, sunset, fridge light...), strong contrast, deep black shadows, bright rim light carving the subject out of the background, atmosphere in the air (smoke, dust, sparks, rain, steam). The position, shape and type of the light come from this scene and its composition (side beam, light from below, lamps in a corner, reflections on the ground, lightning far away...). Day, dawn, sunset or night, whichever suits the scene: never dull or gloomy. The setting is rich and precise and tells the story: never a plain portrait in front of a background. One saturated color of light floods the whole scene from a real source and slams against inky blacks. The scene stays believable, with a natural pose: fantasy only in small details, never magic, energy lines or supernatural effects. Never default to a star-shaped burst, halo or sun rays behind the head.
Palette: one dominant saturated color chosen for the scene, plus blacks and one hot highlight color. Each card has its own dominant color. No beige, pastel or washed-out palette.
Mood: epic, funny, affectionate. Never mean, vulgar or sexualized.
Do not use Japanese writing, manga sound effects or other Japanese symbols. No real club crests, brand logos or sponsor names: leave clothing and objects plain.
```

<!-- Lumière : même niveau d'impact sur toutes les cartes, mais jamais la même recette. Varier aussi le moment (plein jour, aube, coucher de soleil, nuit) : la nuit n'est pas le réglage par défaut. Le décor doit raconter l'histoire (lieu précis, objets, figurants, action en cours) : jamais un simple portrait devant un fond. Avant d'écrire la scène, regarde les cartes déjà faites et choisis une source, un endroit et une forme de lumière qui ne servent pas encore. -->

## CADRAGE

```text
Composition rules (the image will be cropped to a 5:7 portrait trading card and text will be overlaid):
- Portrait orientation. Main subject centered horizontally.
- Keep the face(s) and the key action inside the middle of the image: between 22% and 65% of the height from the top.
- The top 18% and the bottom 25% will be partly covered by the card name and description: put only background there (sky, scenery, light, texture), never faces or important details.
- Leave a little margin on the left and right edges: they may be trimmed by about 3%.
- Full-bleed illustration: no border, no frame, no card template, no rounded corners.
- Absolutely no text, letters, numbers, captions, logos, watermarks or signatures anywhere in the image.
```

## PERSONNES

```text
Likeness: the people shown must stay recognizable as the real people in the reference photos — same face shape, hairstyle, facial hair, skin tone, glasses and distinctive features. Exaggerate expressions and poses, not identities. Do not copy the photos' background, lighting or clothing unless the scene asks for it.
```

## LIEUX ET OBJETS

```text
Real place or object: it must stay recognizable from its reference photos: same overall shape, proportions, materials, colors and distinctive details (wear, stickers, odd parts), without copying any readable text or logo. Stage it in the scene's own lighting and mood, not the photo's. Do not depict people who happen to appear in these photos.
```

## TYPE PERSONNAGE

```text
Card type: CHARACTER. A hero portrait of the person, waist-up or three-quarter body, striking a pose that tells their legend. Face large and well lit.
```

## TYPE SOUVENIR

```text
Card type: MEMORY. A memorable moment frozen like an epic movie still: the people involved in action, with the setting that makes the moment instantly recognizable to the friends.
```

## TYPE LIEU

```text
Card type: PLACE. The place itself is the hero, shown as a legendary location (dramatic light, sense of history); people may appear small or as silhouettes if the idea calls for it.
```

## TYPE OBJET

```text
Card type: OBJECT. The object is the hero, presented like a legendary artifact on a pedestal or in a dramatic close-up, glowing, with a hint of its story around it.
```

## TYPE REFERENCE

```text
Card type: REFERENCE. A visual gag or running joke of the group, staged like a famous epic scene, instantly readable without any text.
```

## VARIANTE SHINY

Comme un « shiny » de jeu vidéo : la même image, mais dans des **couleurs alternatives**, au premier coup d'œil. Décris la palette de la carte dans `illustration.palettes.SHINY` (ce qui était rouge devient…).

```text
Create the SHINY version of the provided card illustration (the first image): the ultra-rare alternate-color edition.
Keep exactly the same composition, characters, faces, poses, framing, line work and any sign lettering, letter for letter.
Recolor the picture itself with a completely different palette: the main objects, the sky and the light all change to clearly different, unexpected hues. The local colors themselves change; this is not a filter, a rainbow overlay or a tint. Placed next to the normal card, one glance must be enough to see it is another edition. Human skin tones stay natural.
The new colors must be flashy, vivid and punchy, louder than the normal card. The colors do the work: add no new effects, objects or fireworks to the scene. Keep deep blacks and strong contrast. Finish with a few crisp star-shaped glints on the edges, nothing more.
```

## VARIANTE ULTRA_RARE

Pour une carte qui existe en Rare **et** en Ultra Rare : la même scène à son paroxysme. Précise ce qui se déchaîne dans `illustration.palettes.ULTRA_RARE`.

```text
Create the ULTRA RARE version of the provided card illustration (the first image): the same scene at its absolute peak, the legendary moment.
Keep the same place, composition, characters, poses, framing and line work, instantly recognizable.
Push everything else much further: far more dramatic light and sky, a bolder and more saturated palette, much stronger contrast, powerful energy and atmosphere, moving elements in the air. Placed next to the normal card, it must look clearly more powerful and more precious. No rainbow or holographic effect, no lettering.
```

## VARIANTE GOLD

```text
Create the GOLD (legendary, one-of-a-kind) version of the provided card illustration (the first image).
Keep exactly the same composition, characters, faces, poses and framing.
Transform it into a majestic golden masterpiece: the light keeps exactly the same source, place and shape as in the provided card but turns into blazing molten gold against deep blacks (never add a halo, star burst or god rays behind the head), fine floating gold particles, delicate engraved filigree on objects and clothing, rich gold and warm amber tones everywhere, like a sacred relic. Clothing, props, ground and sky all turn to shades of gold: no other color remains except deep warm blacks and natural skin tones. The people stay perfectly recognizable.
```
