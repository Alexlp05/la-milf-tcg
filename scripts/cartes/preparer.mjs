// Prépare des dossiers de cartes dans cartes/a-faire à partir d'un plan d'idées (skill /idees-cartes).
//   node scripts/cartes/preparer.mjs cartes/_plans/<plan>.json --dry-run   montre ce qui serait créé
//   node scripts/cartes/preparer.mjs cartes/_plans/<plan>.json             crée les dossiers manquants
//
// Le plan est une liste JSON : [{ "slug": "falzar", "qui": "…", "type": "PERSONNAGE", "famille": "…",
//   "anecdote": "…", "illustration": "…", "eviter": "…", "duel": "…", "trancher": "…" }, …]
// Un dossier qui existe déjà (à faire ou publié) n'est jamais modifié. Rien n'est écrit dans la base.
import fs from 'node:fs';
import path from 'node:path';
import { A_FAIRE, IDEA_FIELDS, PUBLIEES, ROLES, ROLE_OF_TYPE, ROOT, TYPES, die, ideaMarkdown, parseArgs, readIdea } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const planFile = args._[0];
if (!planFile) die('Indique le plan : node scripts/cartes/preparer.mjs cartes/_plans/<plan>.json [--dry-run]');
const plan = JSON.parse(fs.readFileSync(path.resolve(ROOT, planFile), 'utf8'));
if (!Array.isArray(plan)) die('Le plan doit être une liste JSON.');

// ---------------------------------------------------------------- validation
const problems = [];
const seen = new Set();
for (const [i, idea] of plan.entries()) {
  const where = `idée ${i + 1}${idea.slug ? ` (${idea.slug})` : ''}`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(idea.slug ?? '')) problems.push(`${where} : slug en minuscules sans accent, mots séparés par des tirets`);
  if (seen.has(idea.slug)) problems.push(`${where} : slug en double`);
  seen.add(idea.slug);
  if (!idea.qui?.trim()) problems.push(`${where} : « qui » est obligatoire`);
  if (idea.type && !TYPES.includes(idea.type)) problems.push(`${where} : type parmi ${TYPES.join(', ')}`);
  const unknown = Object.keys(idea).filter((k) => k !== 'slug' && !(k in IDEA_FIELDS));
  if (unknown.length) problems.push(`${where} : champs inconnus ${unknown.join(', ')}`);
}
if (problems.length) die(`Plan invalide :\n  ${problems.join('\n  ')}`);

// ---------------------------------------------------------------- création
const exists = (slug) => fs.existsSync(path.join(A_FAIRE, slug)) || fs.existsSync(path.join(PUBLIEES, slug));
const created = [];
const skipped = [];
for (const idea of plan) {
  if (exists(idea.slug)) { skipped.push(idea.slug); continue; }
  created.push(idea.slug);
  if (args['dry-run']) continue;
  const dir = path.join(A_FAIRE, idea.slug);
  fs.mkdirSync(dir, { recursive: true });
  const fields = Object.fromEntries(Object.entries(idea).filter(([k]) => k !== 'slug'));
  fs.writeFileSync(path.join(dir, 'idee.md'),
    ideaMarkdown(fields, 'Préparé par /idees-cartes : dépose 2 ou 3 photos nettes dans ce dossier, complète l\'anecdote, puis lance /nouvelle-carte.'));
}

console.log(args['dry-run'] ? '\nSIMULATION : aucun dossier créé\n' : '');
console.log(`${args['dry-run'] ? 'À créer' : 'Créés'} : ${created.length}${created.length ? ` (${created.join(', ')})` : ''}`);
if (skipped.length) console.log(`Déjà là, laissés tels quels : ${skipped.length} (${skipped.join(', ')})`);

// ---------------------------------------------------------------- équilibre de l'atelier
// Tous les dossiers à faire (y compris ceux d'avant), d'après carte.json ou, à défaut, idee.md.
const drafts = fs.existsSync(A_FAIRE)
  ? fs.readdirSync(A_FAIRE, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => {
    const dir = path.join(A_FAIRE, d.name);
    const card = fs.existsSync(path.join(dir, 'carte.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'carte.json'), 'utf8')) : null;
    const idea = readIdea(dir) ?? {};
    return { slug: d.name, type: card?.type ?? idea.type ?? null, family: card?.family ?? idea.famille ?? null };
  })
  : [];
// En simulation, les dossiers pas encore créés comptent aussi.
if (args['dry-run']) for (const slug of created) {
  const idea = plan.find((p) => p.slug === slug);
  drafts.push({ slug, type: idea.type ?? null, family: idea.famille ?? null });
}

const byRole = Object.fromEntries(ROLES.map((r) => [r, 0]));
let untyped = 0;
for (const d of drafts) {
  if (d.type) byRole[ROLE_OF_TYPE[d.type]]++;
  else untyped++;
}
const families = new Map();
for (const d of drafts) if (d.family) families.set(d.family, [...(families.get(d.family) ?? []), d]);

console.log(`\nAtelier : ${drafts.length} cartes en préparation`);
console.log(`  Rôles en duel : ${ROLES.map((r) => `${r} ${byRole[r]}`).join(' · ')}${untyped ? ` · type à choisir ${untyped}` : ''}`);
const short = ROLES.filter((r) => r !== 'Perso' && byRole[r] < 8);
if (short.length) console.log(`  ⚠ Moins de 8 cartes pour : ${short.join(', ')} (au moins 3 par rôle pour que le draft offre un choix)`);
console.log('  Familles :');
for (const [name, list] of [...families.entries()].sort((a, b) => b[1].length - a[1].length)) {
  const roles = new Set(list.map((d) => d.type && ROLE_OF_TYPE[d.type]).filter(Boolean));
  console.log(`    ${name} : ${list.length}${roles.size < 2 ? ' (un seul rôle : bonus de famille impossible en duel, compte pour l\'album)' : ''}`);
}
