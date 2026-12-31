// Génère les illustrations d'une carte avec Gemini (Nano Banana).
//
//   node scripts/cartes/generate.mjs <dossier> [--n 2]                    propositions (propositions/N.webp)
//   node scripts/cartes/generate.mjs <dossier> --edit 2 "plus de barbe"   retouche de la proposition 2 → nouvelle proposition
//   node scripts/cartes/generate.mjs <dossier> --variant SHINY [--from 2] variante Shiny ou Gold (variantes/SHINY-N.webp)
//   options : --model gemini-3-pro-image   --size 1K|2K|4K (1K par défaut)   --no-style-refs
//             --dry-run (montre le prompt et les images jointes, sans appeler Gemini)
//
// Le style vient de .claude/skills/nouvelle-carte/style.md et des images de cartes/_style/refs.
import fs from 'node:fs';
import path from 'node:path';
import {
  BUDGET_USD, DEFAULT_MODEL, ROOT, STYLE_GUIDE, addSpending, cardDir, costOf, die, generateImage, listPhotos, listStyleRefs,
  nextIndex, parseArgs, pool, readBudget, readCard, toCardWebp, toInlineImage, toBaseImage,
} from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const slug = args._[0];
if (!slug) die('Usage : node scripts/cartes/generate.mjs <dossier> [--n 2 | --edit N "consigne" | --variant SHINY|GOLD]');

const dir = cardDir(slug);
const card = readCard(dir);
const model = typeof args.model === 'string' ? args.model : DEFAULT_MODEL;
const size = typeof args.size === 'string' ? args.size : '1K';

// --- Guide de style : blocs ```text sous chaque titre ## ---
const guide = fs.readFileSync(STYLE_GUIDE, 'utf8');
const section = (name) => {
  const m = guide.match(new RegExp(`^## ${name}\\s*$[\\s\\S]*?\`\`\`text\\n([\\s\\S]*?)\`\`\``, 'm'));
  if (!m) die(`Section « ## ${name} » introuvable dans style.md`);
  return m[1].trim();
};

// --- Photos du dossier : personnes (illustration.people) et lieux ou objets (illustration.decor) ---
// Une photo citée dans aucune des deux listes va aux personnes, ou au décor pour une carte LIEU ou OBJET.
const listed = (key) => {
  const files = card.illustration?.[key];
  if (!Array.isArray(files)) return [];
  return files.map((f) => { const p = path.join(dir, f); if (!fs.existsSync(p)) die(`Photo introuvable (illustration.${key}) : ${f}`); return p; });
};
const people = listed('people');
const decor = listed('decor');
const rest = listPhotos(dir).filter((p) => !people.includes(p) && !decor.includes(p));
if (['LIEU', 'OBJET'].includes(card.type)) { if (!decor.length) decor.push(...rest); }
else if (!people.length) people.push(...rest);
const photos = [...people, ...decor];
const unused = listPhotos(dir).filter((p) => !photos.includes(p));
const photoRules = () => [people.length ? section('PERSONNES') : '', decor.length ? section('LIEUX ET OBJETS') : ''];
const styleRefs = args['no-style-refs'] ? [] : listStyleRefs();

const subject = `Card subject, for context only (never write it in the image): "${card.name} — ${card.title}".`;
const legend = (first, firstLabel) => {
  const lines = [];
  let i = 1;
  if (first) lines.push(`- Image ${i++}: ${firstLabel}`);
  if (styleRefs.length) { lines.push(`- Images ${i}–${i + styleRefs.length - 1}: style references. Match their ink line, rendering, contrast and intensity only. Do not copy their people, clothing, crests, setting, pose or dominant color.`); i += styleRefs.length; }
  if (people.length) { lines.push(`- Images ${i}–${i + people.length - 1}: photos of the real people to depict.`); i += people.length; }
  if (decor.length) lines.push(`- Images ${i}–${i + decor.length - 1}: photos of the real place or object to depict.`);
  return lines.length ? `Reference images, in this order:\n${lines.join('\n')}` : '';
};

const inline = async (files) => Promise.all(files.map(toInlineImage));
const [styleImgs, photoImgs] = await Promise.all([inline(styleRefs), inline(photos)]);

let jobs; // [{ prompt, images, out }]
if (args.variant) {
  const rarity = String(args.variant).toUpperCase();
  if (!['SHINY', 'GOLD', 'ULTRA_RARE'].includes(rarity)) die('--variant attend SHINY, GOLD ou ULTRA_RARE');
  const palette = card.illustration?.palettes?.[rarity]; // consigne propre à la carte : couleurs du shiny, effets de l'ultra rare
  if (!(rarity in (card.scarcity ?? {}))) die(`Cette carte n’a pas la rareté ${rarity} dans scarcity : inutile de payer cette image.`);
  const from = Number(args.from ?? card.illustration?.choice);
  const base = path.join(dir, 'propositions', `${from}.webp`);
  if (!from || !fs.existsSync(base)) die(`Proposition de départ introuvable (--from ${args.from ?? '?'}) : choisis-en une avec --from N ou illustration.choice.`);
  const prompt = [section(`VARIANTE ${rarity}`), palette ? `For this card:\n${palette}` : '', section('CADRAGE'), ...photoRules(), subject,
    legend(true, 'the card illustration to transform.')].filter(Boolean).join('\n\n');
  const out = path.join(dir, 'variantes');
  const n = Number(args.n ?? 1);
  const first = nextIndex(out, `${rarity}-`);
  const baseImg = await toBaseImage(base);
  jobs = Array.from({ length: n }, (_, k) => ({ prompt, images: [baseImg, ...styleImgs, ...photoImgs], out: path.join(out, `${rarity}-${first + k}.webp`) }));
} else if (args.edit) {
  const from = Number(args.edit);
  const instruction = args._.slice(1).join(' ').trim();
  const base = path.join(dir, 'propositions', `${from}.webp`);
  if (!fs.existsSync(base)) die(`Proposition ${from} introuvable.`);
  if (!instruction) die('Donne la retouche après le numéro, ex. : --edit 2 "ajoute une barbe de trois jours"');
  const prompt = [`Edit the first image: ${instruction}.`, 'Keep everything else identical: composition, style, characters, faces and framing.',
    section('CADRAGE'), ...photoRules(), subject, legend(true, 'the illustration to edit.')].filter(Boolean).join('\n\n');
  const out = path.join(dir, 'propositions');
  jobs = [{ prompt, images: [await toBaseImage(base), ...styleImgs, ...photoImgs], out: path.join(out, `${nextIndex(out)}.webp`) }];
} else {
  const type = card.type ?? 'PERSONNAGE';
  const scene = card.illustration?.scene;
  if (!scene) die('illustration.scene manquant dans carte.json : décris la scène à illustrer.');
  const prompt = [section('STYLE'), section('CADRAGE'), ...photoRules(), section(`TYPE ${type}`),
    `Scene to illustrate:\n${scene}`, subject, legend(false)].filter(Boolean).join('\n\n');
  const out = path.join(dir, 'propositions');
  const n = Number(args.n ?? 2);
  const first = nextIndex(out);
  jobs = Array.from({ length: n }, (_, k) => ({ prompt, images: [...styleImgs, ...photoImgs], out: path.join(out, `${first + k}.webp`) }));
}

const unit = costOf(model, size);
console.log(`${card.id ?? slug} · ${jobs.length} image(s) · ${model} ${size} · ${styleRefs.length} réf. de style · ${people.length} photo(s) de personnes · ${decor.length} de lieu ou d'objet` +
  (unit ? ` · ≈ ${(unit * jobs.length).toFixed(2)} $` : ''));

if (unused.length) console.log(`  ⚠ Photos non envoyées : ${unused.map((p) => path.basename(p)).join(', ')} (ajoute-les à illustration.people ou illustration.decor)`);

if (args['dry-run']) {
  console.log(`Images jointes : ${[...styleRefs, ...photos].map((p) => path.basename(p)).join(', ') || 'aucune'}\n\n${jobs[0].prompt}`);
  process.exit(0);
}

// Plafond : le lot entier est réservé avant l'appel ; seules les images refusées par l'API (erreur HTTP) sont rendues.
if (!process.env.GEMINI_API_KEY) die('GEMINI_API_KEY manquante : ajoute-la dans .env.local (clé Google AI Studio, facturation activée).');
if (unit === null) die(`Prix inconnu pour ${model} en ${size} : ajoute-le dans PRICES (lib.mjs) pour que le budget soit suivi.`);
const { spent } = readBudget();
if (spent + unit * jobs.length > BUDGET_USD) {
  die(`Plafond atteint : ${spent.toFixed(2)} $ déjà dépensés sur ${BUDGET_USD} $, ce lot coûterait ${(unit * jobs.length).toFixed(2)} $.`);
}
addSpending(unit * jobs.length, jobs.length);

const t0 = Date.now();
const results = await pool(jobs, 4, async (job) => {
  const buf = await generateImage({ model, prompt: job.prompt, images: job.images, imageSize: size });
  await toCardWebp(buf, job.out);
  return job.out;
});

let failed = 0;
for (const r of results) {
  if (r instanceof Error) { failed++; console.log(`  ✖ ${r.message}`); }
  else console.log(`  ✓ ${path.relative(ROOT, r).replaceAll('\\', '/')}`);
}
console.log(`Terminé en ${Math.round((Date.now() - t0) / 1000)} s${failed ? ` — ${failed} échec(s)` : ''}.`);
const refused = results.filter((r) => r instanceof Error && /^Gemini \d+/.test(r.message)).length;
const budget = refused ? addSpending(-unit * refused, -refused) : readBudget();
console.log(`Budget : ${budget.spent.toFixed(2)} $ sur ${BUDGET_USD} $ (${budget.images} images, estimation).`);
if (failed === results.length) process.exit(1);
