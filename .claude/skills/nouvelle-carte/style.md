# Guide de style des illustrations — La Milf TCG

Ce fichier est la source unique du style : `scripts/cartes/generate.mjs` lit les blocs `text` sous chaque titre `##` et les envoie au modèle d'image (en anglais, langue où il suit le mieux les consignes).
Modifie le texte des blocs pour faire évoluer le style ; garde les titres tels quels.

Les images de `cartes/_style/refs/` (2 ou 3 illustrations validées) sont envoyées avec chaque génération : ce sont elles qui rendent la série cohérente. La première est T-Max, la référence du style : seuls le trait et l’intensité sont à reprendre, pas la scène ni le rouge.

## STYLE

```text
Epic illustration for a private trading-card game made by a group of adult friends about their inside jokes. An ordinary moment staged like the poster of a legend: grand, intense, charged with aura. The comedy comes from how seriously it is treated.
Art style: cartoon for adults, graphic-novel look. Confident black ink outlines of varying weight, visible ink hatching and texture in folds, hair and shadows, painterly color underneath. Realistic body proportions and believable faces with strong, intense expressions. Never childish, cute, chibi, goofy, toy-like, 3D-rendered or photographic.
Lighting: one powerful light source that belongs to the scene (flare, neon, headlights, bonfire, sunset, fridge light...), strong contrast, deep black shadows, bright rim light carving the subject out of the background, atmosphere in the air (smoke, dust, sparks, rain, steam).
Palette: one dominant saturated color chosen for the scene, plus blacks and one hot highlight color. Each card has its own dominant color. No beige, pastel or washed-out palette.
Mood: epic, funny, affectionate. Never mean, vulgar or sexualized.
Do not use Japanese writing, manga sound effects or other Japanese symbols. No real club crests, brand logos or sponsor names: leave clothing and objects plain.
```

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

```text
Create the SHINY version of the provided card illustration (the first image).
Keep exactly the same composition, characters, faces, poses and framing.
Transform the rendering into a holographic edition: iridescent rainbow sheen on surfaces, prismatic light refractions, sparkles and soft chromatic glints, a subtle cosmic shimmer in the background. Colors become more vivid and luminous, while the people stay perfectly recognizable.
```

## VARIANTE GOLD

```text
Create the GOLD (legendary, one-of-a-kind) version of the provided card illustration (the first image).
Keep exactly the same composition, characters, faces, poses and framing.
Transform it into a majestic golden masterpiece: gilded light, a radiant golden aura and god rays behind the subject, ornate floating gold particles and filigree, rich gold and warm amber tones everywhere, like a sacred relic. The people stay perfectly recognizable.
```
