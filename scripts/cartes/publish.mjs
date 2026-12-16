// Publie une carte terminée : envoie ses images dans le stockage Supabase « cards »
// puis crée la carte et ses stocks en base (PRODUCTION), en une transaction.
//   node scripts/cartes/publish.mjs <dossier> --dry-run   vérifie tout, n'écrit rien
//   node scripts/cartes/publish.mjs <dossier>             publie, puis range le dossier dans cartes/publiees
//   node scripts/cartes/publish.mjs <dossier> --update    met à jour une carte déjà publiée (texte et images)
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { PrismaClient } from '@prisma/client';
import { DEFAULT_SCARCITY, PUBLIEES, RARITIES, ROOT, TYPES, cardDir, die, parseArgs, readCard } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const slug = args._[0];
if (!slug) die('Usage : node scripts/cartes/publish.mjs <dossier> [--dry-run | --update]');
const dir = cardDir(slug);
const card = readCard(dir);

// --- Validation : rien ne part tant que la carte n'est pas complète ---
const problems = [];
const isInt = (v) => Number.isInteger(v);
if (!/^card_\d{3,}$/.test(card.id ?? '')) problems.push('id doit ressembler à card_011');
for (const k of ['name', 'title', 'actionDescription', 'loreAlbum']) if (!card[k]?.trim?.()) problems.push(`${k} manquant`);
if (!TYPES.includes(card.type)) problems.push(`type doit valoir ${TYPES.join(', ')}`);
if (!isInt(card.overallScore) || card.overallScore < 0 || card.overallScore > 100) problems.push('overallScore : entier de 0 à 100');
if (!isInt(card.actionValue)) problems.push('actionValue : entier');
const scarcity = card.scarcity ?? DEFAULT_SCARCITY;
for (const [r, v] of Object.entries(scarcity)) {
  if (!RARITIES.includes(r)) problems.push(`rareté inconnue : ${r}`);
  else if (v !== null && (!isInt(v) || v < 1)) problems.push(`stock ${r} : null (illimité) ou entier ≥ 1`);
}
const choice = card.illustration?.choice;
const mainImg = choice ? path.join(dir, 'propositions', `${choice}.webp`) : null;
if (!mainImg || !fs.existsSync(mainImg)) problems.push('illustration.choice : numéro de la proposition retenue (propositions/N.webp)');
const variants = Object.entries(card.illustration?.variants ?? {});
for (const [r, rel] of variants) {
  if (!['SHINY', 'GOLD', 'ULTRA_RARE', 'RARE', 'COMMUNE'].includes(r)) problems.push(`variante inconnue : ${r}`);
  else if (!(r in scarcity)) problems.push(`variante ${r} sans stock ${r} dans scarcity`);
  if (!fs.existsSync(path.join(dir, rel))) problems.push(`image de variante introuvable : ${rel}`);
}
if (problems.length) die(`Carte incomplète (${slug}) :\n  - ${problems.join('\n  - ')}`);

const summary = `${card.id} · ${card.name} — ${card.title} · ${card.type} · score ${card.overallScore}` +
  `${card.family ? ` · famille « ${card.family} »` : ''} · série ${card.series ?? 1}\n` +
  `  stocks : ${Object.entries(scarcity).map(([r, v]) => `${r} ${v ?? '∞'}`).join(', ')}\n` +
  `  images : proposition ${choice}${variants.length ? ` + ${variants.map(([r]) => r).join(', ')}` : ''}`;
if (args['dry-run']) { console.log(`Prête à publier :\n  ${summary}`); process.exit(0); }

// --- Envoi des images ---
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) die('NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont nécessaires dans .env.local');
const supabase = createClient(url, key);
const stamp = Date.now();
const upload = async (file, suffix) => {
  const dest = `cards/${card.id}${suffix}-${stamp}.webp`;
  const { error } = await supabase.storage.from('cards').upload(dest, fs.readFileSync(file), { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
  if (error) die(`Envoi de ${path.basename(file)} impossible : ${error.message}`);
  return supabase.storage.from('cards').getPublicUrl(dest).data.publicUrl;
};
const mainUrl = await upload(mainImg, '');
const variantUrls = {};
for (const [r, rel] of variants) variantUrls[r] = await upload(path.join(dir, rel), `-${r}`);

// --- Écriture en base, tout ou rien ---
const prisma = new PrismaClient();
const fields = {
  name: card.name.trim(), title: card.title.trim(), type: card.type, overallScore: card.overallScore,
  actionDescription: card.actionDescription.trim(), actionValue: card.actionValue, loreAlbum: card.loreAlbum.trim(),
  family: card.family?.trim() || null, series: card.series ?? 1, illustrationUrl: mainUrl,
};
try {
  await prisma.$transaction(async (tx) => {
    const exists = await tx.card.findUnique({ where: { id: card.id }, select: { id: true } });
    if (exists && !args.update) throw new Error(`${card.id} existe déjà : relance avec --update pour la mettre à jour.`);
    if (exists) await tx.card.update({ where: { id: card.id }, data: fields });
    else await tx.card.create({ data: { id: card.id, ...fields } });
    for (const [rarity, maxSupply] of Object.entries(scarcity)) {
      const illustrationUrl = variantUrls[rarity] ?? null;
      // Une mise à jour ne touche jamais aux stocks déjà en place (des exemplaires peuvent être distribués).
      await tx.cardScarcity.upsert({
        where: { cardId_rarity: { cardId: card.id, rarity } },
        create: { cardId: card.id, rarity, maxSupply, currentSupply: 0, illustrationUrl },
        update: illustrationUrl ? { illustrationUrl } : {},
      });
    }
  });
} catch (e) {
  die(`Publication annulée, rien n'a été écrit en base : ${e.message}`);
} finally {
  await prisma.$disconnect();
}

// --- Rangement ---
fs.mkdirSync(PUBLIEES, { recursive: true });
let dest = path.join(PUBLIEES, slug);
if (fs.existsSync(dest)) dest = `${dest}-${stamp}`;
fs.renameSync(dir, dest);
console.log(`✓ Publiée : ${summary}\n  dossier rangé dans ${path.relative(ROOT, dest).replaceAll('\\', '/')}`);
