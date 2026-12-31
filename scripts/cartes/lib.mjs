// Outils communs de l'atelier de cartes (skill /nouvelle-carte).
// Les photos et les images générées vivent dans /cartes (ignoré par Git : le dépôt est public).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CARTES = path.join(ROOT, 'cartes');
export const A_FAIRE = path.join(CARTES, 'a-faire');
export const PUBLIEES = path.join(CARTES, 'publiees');
export const STYLE_REFS = path.join(CARTES, '_style', 'refs');
export const STYLE_GUIDE = path.join(ROOT, '.claude', 'skills', 'nouvelle-carte', 'style.md');

// .env.local d'abord (prioritaire, comme Next.js), puis .env ; aucune valeur n'est jamais affichée.
for (const f of ['.env.local', '.env']) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) process.loadEnvFile(p);
}

export const RARITIES = ['COMMUNE', 'RARE', 'ULTRA_RARE', 'SHINY', 'GOLD'];
export const TYPES = ['PERSONNAGE', 'SOUVENIR', 'LIEU', 'OBJET', 'REFERENCE'];

// Format des cartes : 5:7 (CardFrame 280×392). Exporté en 1000×1400 (net jusqu'à ~3,5× sur mobile).
export const CARD_W = 1000;
export const CARD_H = 1400;

export const DEFAULT_MODEL = 'gemini-nano-banana-3';
// Prix indicatifs par image générée (USD, doc Google, décembre 2026) : pour estimer le coût d'un lot.
const PRICES = {
  'gemini-nano-banana-3': { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 },
  'gemini-3-pro-image': { '1K': 0.134, '2K': 0.134, '4K': 0.24 },
};
export const priceOf = (model, size) => PRICES[model]?.[size] ?? null;

// --- Budget : plafond de dépense Gemini, suivi dans cartes/_budget.json (local) ---
// 15 € TTC maximum, ramenés à 13 $ hors taxes par prudence (TVA, change). Chaque image est comptée 10 % plus cher
// que son prix pour couvrir les photos jointes. C'est une estimation : la facture Google fait foi.
export const BUDGET_USD = 13;
const BUDGET_FILE = path.join(CARTES, '_budget.json');
export const costOf = (model, size) => { const p = priceOf(model, size); return p === null ? null : p * 1.1; };
export function readBudget() {
  return fs.existsSync(BUDGET_FILE) ? JSON.parse(fs.readFileSync(BUDGET_FILE, 'utf8')) : { spent: 0, images: 0 };
}
/** Ajoute (ou rend, avec des valeurs négatives) une dépense au suivi. */
export function addSpending(usd, images) {
  const b = readBudget();
  const next = { spent: Math.max(0, Number((b.spent + usd).toFixed(4))), images: Math.max(0, b.images + images) };
  fs.mkdirSync(CARTES, { recursive: true });
  fs.writeFileSync(BUDGET_FILE, JSON.stringify(next, null, 2) + '\n');
  return next;
}

export function die(msg) {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
}

/** Lit les options --cle valeur / --drapeau d'une ligne de commande. */
export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[key] = true;
      else { args[key] = next; i++; }
    } else args._.push(a);
  }
  return args;
}

/** Rôle de chaque type de carte dans le draft des duels (il faut au moins 3 cartes par rôle, idéalement 8). */
export const ROLE_OF_TYPE = { PERSONNAGE: 'Perso', OBJET: 'Objet', LIEU: 'Lieu', SOUVENIR: 'Joker', REFERENCE: 'Joker' };
export const ROLES = ['Perso', 'Objet', 'Lieu', 'Joker'];

/** Rubriques de idee.md (« **Libellé :** valeur ») et leur clé dans un plan d'idées. */
export const IDEA_FIELDS = {
  qui: 'Qui / quoi',
  anecdote: "L'anecdote",
  type: 'Type',
  famille: 'Famille',
  photos: 'Photos',
  illustration: "Ce que tu imagines pour l'illustration",
  eviter: 'À éviter',
  duel: 'Pistes de duel',
  trancher: 'À trancher',
};
const FIELD_LINE = /^\*\*(.+?)\s*:\*\*(.*)$/;

/** Lit les rubriques remplies d'un idee.md (les commentaires <!-- --> comptent comme vides). */
export function readIdea(dir) {
  const p = path.join(dir, 'idee.md');
  if (!fs.existsSync(p)) return null;
  const byLabel = Object.fromEntries(Object.entries(IDEA_FIELDS).map(([k, label]) => [label, k]));
  const idea = {};
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = FIELD_LINE.exec(line);
    const key = m && byLabel[m[1].trim()];
    const value = m?.[2].replace(/<!--[\s\S]*?-->/g, '').trim();
    if (key && value) idea[key] = value;
  }
  return idea;
}

/** Écrit un idee.md à partir du modèle du skill, rubriques remplies avec `idea` (les autres gardent leur aide). */
export function ideaMarkdown(idea, note) {
  const model = fs.readFileSync(path.join(ROOT, '.claude', 'skills', 'nouvelle-carte', 'idee-modele.md'), 'utf8');
  const labels = Object.fromEntries(Object.entries(IDEA_FIELDS).map(([k, label]) => [label, k]));
  return model
    // Le premier commentaire du modèle explique comment copier le dossier : inutile pour un dossier déjà préparé.
    .replace(/<!--[\s\S]*?-->/, `<!-- ${note} -->`)
    .split(/\r?\n/)
    .map((line) => {
      const m = FIELD_LINE.exec(line);
      const key = m && labels[m[1].trim()];
      return key && idea[key] ? `**${m[1].trim()} :** ${idea[key]}` : line;
    })
    .join('\n');
}

export function cardDir(slug) {
  const dir = path.join(A_FAIRE, slug);
  if (!fs.existsSync(dir)) die(`Dossier introuvable : cartes/a-faire/${slug}`);
  return dir;
}

export function readCard(dir) {
  const p = path.join(dir, 'carte.json');
  if (!fs.existsSync(p)) die(`Pas de carte.json dans ${path.relative(ROOT, dir)} : rédige d'abord le texte de la carte.`);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function writeCard(dir, card) {
  fs.writeFileSync(path.join(dir, 'carte.json'), JSON.stringify(card, null, 2) + '\n');
}

const IMG_EXT = /\.(jpe?g|png|webp)$/i;
/** Photos sources d'une carte : les images posées à la racine de son dossier. */
export function listPhotos(dir) {
  return fs.readdirSync(dir).filter((f) => IMG_EXT.test(f)).sort().map((f) => path.join(dir, f));
}
export function listStyleRefs() {
  if (!fs.existsSync(STYLE_REFS)) return [];
  return fs.readdirSync(STYLE_REFS).filter((f) => IMG_EXT.test(f)).sort().map((f) => path.join(STYLE_REFS, f));
}

/** Prochain numéro libre dans un dossier de sortie (1.webp, 2.webp… ou SHINY-1.webp…). */
export function nextIndex(dir, prefix = '') {
  if (!fs.existsSync(dir)) return 1;
  const re = new RegExp(`^${prefix}(\\d+)\\.webp$`);
  const nums = fs.readdirSync(dir).map((f) => f.match(re)?.[1]).filter(Boolean).map(Number);
  return nums.length ? Math.max(...nums) + 1 : 1;
}

/** Charge sharp (installé avec Next.js). */
export async function loadSharp() {
  try { return (await import('sharp')).default; }
  catch { die('Le module sharp est introuvable : lance « npm install » à la racine du projet.'); }
}

/** Photo → JPEG ≤ 1536 px, orientée correctement, en base64 (requête plus légère). */
export async function toInlineImage(file) {
  const sharp = await loadSharp();
  const buf = await sharp(file).rotate().resize(1536, 1536, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  return { mime_type: 'image/jpeg', data: buf.toString('base64') };
}

/**
 * Carte 5:7 à retoucher → élargie en 3:4 par des bords en miroir. Sans ça, Gemini étire l'image de 5 %
 * en largeur à chaque passage (têtes déformées) ; toCardWebp recoupe ensuite ces bords.
 */
export async function toBaseImage(file) {
  const sharp = await loadSharp();
  const { width, height } = await sharp(file).metadata();
  const pad = Math.max(0, Math.round((height * 3 / 4 - width) / 2));
  const buf = await sharp(file).extend({ left: pad, right: pad, extendWith: 'mirror' }).jpeg({ quality: 95 }).toBuffer();
  return { mime_type: 'image/jpeg', data: buf.toString('base64') };
}

/** Image générée (3:4) → recadrage centré au format carte 5:7, export WebP 1000×1400. */
export async function toCardWebp(buf, outFile) {
  const sharp = await loadSharp();
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await sharp(buf).resize(CARD_W, CARD_H, { fit: 'cover', position: 'centre' }).webp({ quality: 88 }).toFile(outFile);
  return outFile;
}

/**
 * Appelle l'API Interactions de Gemini et renvoie l'image produite (Buffer).
 * images : [{ mime_type, data(base64) }] dans l'ordre annoncé par le texte du prompt.
 */
export async function generateImage({ model = DEFAULT_MODEL, prompt, images = [], aspectRatio = '3:4', imageSize = '2K' }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) die('GEMINI_API_KEY manquante : ajoute-la dans .env.local (clé Google AI Studio, facturation activée).');

  const body = {
    model,
    input: [{ type: 'text', text: prompt }, ...images.map((im) => ({ type: 'image', ...im }))],
    response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: aspectRatio, image_size: imageSize },
  };
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Gemini ${res.status} : ${text.slice(0, 600)}`);
  const json = JSON.parse(text);

  // Réponse attendue : steps[].content[] { type: 'image', data, mime_type } ; repli sur d'autres formes connues.
  const contents = (json.steps ?? []).flatMap((s) => s.content ?? []);
  const img = contents.find((c) => c.type === 'image' && c.data)
    ?? (json.output_image?.data ? json.output_image : null)
    ?? json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!img?.data) {
    const said = contents.filter((c) => c.type === 'text').map((c) => c.text).join(' ').slice(0, 400);
    throw new Error(`Aucune image renvoyée${said ? ` — le modèle a répondu : « ${said} »` : ''} (début de réponse : ${text.slice(0, 300)})`);
  }
  return Buffer.from(img.data, 'base64');
}

/** Exécute des tâches asynchrones avec au plus `limit` en parallèle. */
export async function pool(items, limit, fn) {
  const out = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k).catch((e) => e); }
  });
  await Promise.all(workers);
  return out;
}
