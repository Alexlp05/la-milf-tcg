// Sauvegarde de la base sur ce PC (l'offre gratuite Supabase n'en fait aucune). Lecture seule : ne modifie rien en base.
//   node scripts/sauvegarde/sauvegarder.mjs        (Docker Desktop doit être lancé)
//
// Le fichier contient les comptes des joueurs (e-mails, jetons) : il est rangé hors du dépôt, qui est public.
// Pour restaurer dans une base vide : pg_restore --no-owner --no-acl -d <adresse de la base> <fichier>
// (le message « schema public already exists » est alors normal)
import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

if (!process.env.DIRECT_URL) process.loadEnvFile('.env');
const url = new URL(process.env.DIRECT_URL);
url.search = ''; // pg_dump refuse les options propres à Prisma

const dir = process.env.DOSSIER_SAUVEGARDE ?? join(homedir(), 'Documents', 'Sauvegardes La Milf TCG');
mkdirSync(dir, { recursive: true });
const file = join(dir, `base-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.dump`);
const out = openSync(file, 'wx');
// L'adresse passe par l'environnement : le mot de passe n'apparaît pas dans la ligne de commande.
const { status } = spawnSync('docker', [
  'run', '--rm', '-e', 'SOURCE', 'postgres:18-alpine',
  'sh', '-c', 'exec pg_dump "$SOURCE" --schema=public --format=custom --no-owner --no-acl',
], { env: { ...process.env, SOURCE: url.toString() }, stdio: ['ignore', out, 'inherit'] });
closeSync(out);
if (status !== 0 || statSync(file).size === 0) {
  rmSync(file, { force: true });
  console.error('Sauvegarde ratée : rien n’a été gardé.');
  process.exit(1);
}
console.log(`Sauvegarde faite : ${file} (${Math.round(statSync(file).size / 1024)} Ko)`);
