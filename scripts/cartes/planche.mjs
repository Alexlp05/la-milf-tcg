// Planche-contact : toutes les propositions et variantes des cartes en préparation, sur une page HTML.
// Les bandes sombres montrent les zones couvertes par le texte sur les cartes Ultra Rare et plus.
//   node scripts/cartes/planche.mjs [dossier…]   → cartes/planche.html
import fs from 'node:fs';
import path from 'node:path';
import { A_FAIRE, CARTES } from './lib.mjs';

const only = process.argv.slice(2);
const slugs = (fs.existsSync(A_FAIRE) ? fs.readdirSync(A_FAIRE, { withFileTypes: true }) : [])
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && (!only.length || only.includes(d.name)))
  .map((d) => d.name).sort();

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const imgs = (dir, sub) => (fs.existsSync(path.join(dir, sub)) ? fs.readdirSync(path.join(dir, sub)).filter((f) => f.endsWith('.webp'))
  .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })) : []);

const sections = slugs.map((slug) => {
  const dir = path.join(A_FAIRE, slug);
  const p = path.join(dir, 'carte.json');
  const card = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  const choice = card.illustration?.choice;
  const chosenVariants = Object.values(card.illustration?.variants ?? {});
  const tile = (sub, f, label, picked) => `
    <figure class="${picked ? 'picked' : ''}">
      <div class="card"><img src="a-faire/${encodeURIComponent(slug)}/${sub}/${encodeURIComponent(f)}" loading="lazy" alt=""><span class="band top"></span><span class="band bottom"></span></div>
      <figcaption>${esc(label)}${picked ? ' ✓' : ''}</figcaption>
    </figure>`;
  const props = imgs(dir, 'propositions').map((f) => tile('propositions', f, `n° ${f.replace('.webp', '')}`, String(choice) === f.replace('.webp', '')));
  const vars = imgs(dir, 'variantes').map((f) => tile('variantes', f, f.replace('.webp', ''), chosenVariants.includes(`variantes/${f}`)));
  return `
  <section>
    <header>
      <h2>${esc(card.name ?? slug)} <small>${esc(card.id ?? '')} · ${esc(card.type ?? '')}${card.family ? ` · ${esc(card.family)}` : ''}</small></h2>
      <p class="title">${esc(card.title)}</p>
      ${card.actionDescription ? `<p>⚡ ${esc(card.actionDescription)} <b>${esc(card.actionValue)}</b> · score ${esc(card.overallScore)}</p>` : ''}
      ${card.loreAlbum ? `<p class="lore">📜 ${esc(card.loreAlbum)}</p>` : ''}
      <p class="slug">dossier : ${esc(slug)}</p>
    </header>
    <div class="grid">${props.join('') || '<p class="empty">Pas encore de proposition.</p>'}</div>
    ${vars.length ? `<h3>Variantes</h3><div class="grid">${vars.join('')}</div>` : ''}
  </section>`;
});

const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Planche — atelier de cartes</title>
<style>
  body{margin:0;padding:24px;background:#f8f6f2;color:#1a1612;font:15px/1.45 Inter,system-ui,sans-serif}
  h1{font:800 1.6rem Outfit,system-ui,sans-serif;margin:0 0 4px} .intro{color:#6b5e52;margin:0 0 24px}
  section{background:#fff;border:1px solid rgba(26,22,18,.08);border-radius:16px;padding:20px;margin-bottom:24px}
  h2{font:800 1.25rem Outfit,system-ui,sans-serif;margin:0} h2 small{font:500 .8rem Inter,sans-serif;color:#8b7634;margin-left:8px}
  h3{font:700 .95rem Outfit,sans-serif;margin:18px 0 8px;color:#8b7634}
  header p{margin:4px 0} .title{font-style:italic;color:#6b5e52} .lore{color:#6b5e52} .slug{font-size:.75rem;color:#a09486}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px;margin-top:12px}
  figure{margin:0} .card{position:relative;aspect-ratio:5/7;border-radius:12px;overflow:hidden;background:#eee;box-shadow:0 4px 14px rgba(26,22,18,.15)}
  .card img{width:100%;height:100%;object-fit:cover;display:block}
  .band{position:absolute;left:0;right:0;background:rgba(26,22,18,.28);pointer-events:none}
  .band.top{top:0;height:18%} .band.bottom{bottom:0;height:25%}
  figcaption{text-align:center;font-weight:700;margin-top:6px} .picked .card{outline:4px solid #c9a84c;outline-offset:2px} .picked figcaption{color:#8b7634}
  .empty{color:#a09486}
</style></head><body>
<h1>Planche — atelier de cartes</h1>
<p class="intro">${slugs.length} carte(s) en préparation · bandes sombres = zones couvertes par le nom (haut) et la description (bas) sur les cartes Ultra Rare et plus.</p>
${sections.join('\n')}
</body></html>`;

const out = path.join(CARTES, 'planche.html');
fs.mkdirSync(CARTES, { recursive: true });
fs.writeFileSync(out, html);
console.log(`Planche : cartes/planche.html (${slugs.length} carte(s))`);
