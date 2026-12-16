// Génère les illustrations d'une carte avec Gemini (Nano Banana).
//
//   node scripts/cartes/generate.mjs <dossier> [--n 4]                    propositions (propositions/N.webp)
//   node scripts/cartes/generate.mjs <dossier> --edit 2 "plus de barbe"   retouche de la proposition 2 → nouvelle proposition
//   node scripts/cartes/generate.mjs <dossier> --variant SHINY [--from 2] variante Shiny ou Gold (variantes/SHINY-N.webp)
//   options : --model gemini-3-pro-image   --size 1K|2K|4K   --no-style-refs
//
// Le style vient de .claude/skills/nouvelle-carte/style.md et des images de cartes/_style/refs.
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_MODEL, ROOT, STYLE_GUIDE, cardDir, die, generateImage, listPhotos, listStyleRefs,
  nextIndex, parseArgs, pool, priceOf, readCard, toCardWebp, toInlineImage,
} from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const slug = args._[0];
if (!slug) die('Usage : node scripts/cartes/generate.mjs <dossier> [--n 4 | --edit N "consigne" | --variant SHINY|GOLD]');

const dir = cardDir(slug);
const card = readCard(dir);
const model = typeof args.model === 'string' ? args.model : DEFAULT_MODEL;
const size = typeof args.size === 'string' ? args.size : '2K';

// --- Guide de style : blocs ```text sous chaque titre ## ---
const guide = fs.readFileSync(STYLE_GUIDE, 'utf8');
const section = (name) => {
  const m = guide.match(new RegExp(`^## ${name}\\s*$[\\s\\S]*?\`\`\`text\\n([\\s\\S]*?)\`\`\``, 'm'));
  if (!m) die(`Section « ## ${name} » introuvable dans style.md`);
  return m[1].trim();
};

// --- Photos des personnes : toutes les images du dossier, ou la liste illustration.people ---
const wanted = card.illustration?.people;
const photos = Array.isArray(wanted) && wanted.length
  ? wanted.map((f) => { const p = path.join(dir, f); if (!fs.existsSync(p)) die(`Photo introuvable : ${f}`); return p; })
  : listPhotos(dir);
const styleRefs = args['no-style-refs'] ? [] : listStyleRefs();

const subject = `Card subject, for context only (never write it in the image): "${card.name} — ${card.title}".`;
const legend = (first, firstLabel) => {
  const lines = [];
  let i = 1;
  if (first) lines.push(`- Image ${i++}: ${firstLabel}`);
  if (styleRefs.length) { lines.push(`- Images ${i}–${i + styleRefs.length - 1}: style references (match their art style, palette and finish, not their content).`); i += styleRefs.length; }
  if (photos.length) lines.push(`- Images ${i}–${i + photos.length - 1}: photos of the real people to depict.`);
  return lines.length ? `Reference images, in this order:\n${lines.join('\n')}` : '';
};

const inline = async (files) => Promise.all(files.map(toInlineImage));
const [styleImgs, photoImgs] = await Promise.all([inline(styleRefs), inline(photos)]);

let jobs; // [{ prompt, images, out }]
if (args.variant) {
  const rarity = String(args.variant).toUpperCase();
  if (!['SHINY', 'GOLD'].includes(rarity)) die('--variant attend SHINY ou GOLD');
  const from = Number(args.from ?? card.illustration?.choice);
  const base = path.join(dir, 'propositions', `${from}.webp`);
  if (!from || !fs.existsSync(base)) die(`Proposition de départ introuvable (--from ${args.from ?? '?'}) : choisis-en une avec --from N ou illustration.choice.`);
  const prompt = [section(`VARIANTE ${rarity}`), section('CADRAGE'), photos.length ? section('PERSONNES') : '', subject,
    legend(true, 'the card illustration to transform.')].filter(Boolean).join('\n\n');
  const out = path.join(dir, 'variantes');
  const n = Number(args.n ?? 1);
  const first = nextIndex(out, `${rarity}-`);
  const baseImg = await toInlineImage(base);
  jobs = Array.from({ length: n }, (_, k) => ({ prompt, images: [baseImg, ...styleImgs, ...photoImgs], out: path.join(out, `${rarity}-${first + k}.webp`) }));
} else if (args.edit) {
  const from = Number(args.edit);
  const instruction = args._.slice(1).join(' ').trim();
  const base = path.join(dir, 'propositions', `${from}.webp`);
  if (!fs.existsSync(base)) die(`Proposition ${from} introuvable.`);
  if (!instruction) die('Donne la retouche après le numéro, ex. : --edit 2 "ajoute une barbe de trois jours"');
  const prompt = [`Edit the first image: ${instruction}.`, 'Keep everything else identical: composition, style, characters, faces and framing.',
    section('CADRAGE'), photos.length ? section('PERSONNES') : '', subject, legend(true, 'the illustration to edit.')].filter(Boolean).join('\n\n');
  const out = path.join(dir, 'propositions');
  jobs = [{ prompt, images: [await toInlineImage(base), ...styleImgs, ...photoImgs], out: path.join(out, `${nextIndex(out)}.webp`) }];
} else {
  const type = card.type ?? 'PERSONNAGE';
  const scene = card.illustration?.scene;
  if (!scene) die('illustration.scene manquant dans carte.json : décris la scène à illustrer.');
  const prompt = [section('STYLE'), section('CADRAGE'), photos.length ? section('PERSONNES') : '', section(`TYPE ${type}`),
    `Scene to illustrate:\n${scene}`, subject, legend(false)].filter(Boolean).join('\n\n');
  const out = path.join(dir, 'propositions');
  const n = Number(args.n ?? 4);
  const first = nextIndex(out);
  jobs = Array.from({ length: n }, (_, k) => ({ prompt, images: [...styleImgs, ...photoImgs], out: path.join(out, `${first + k}.webp`) }));
}

const unit = priceOf(model, size);
console.log(`${card.id ?? slug} · ${jobs.length} image(s) · ${model} ${size} · ${styleRefs.length} réf. de style · ${photos.length} photo(s)` +
  (unit ? ` · ≈ ${(unit * jobs.length).toFixed(2)} $` : ''));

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
if (failed === results.length) process.exit(1);
