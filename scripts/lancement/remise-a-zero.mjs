// Remise à zéro du jour du lancement : tout le monde repart de rien. Les cartes et leurs numéros ne bougent pas
// (les numéros se règlent avec scripts/cartes/classer.mjs).
//   node --env-file=.env scripts/lancement/remise-a-zero.mjs         simulation : affiche ce qui serait fait
//   node --env-file=.env scripts/lancement/remise-a-zero.mjs --go    exécute (base de PROD, irréversible)
//
// Efface pour tous les joueurs : exemplaires, boosters, poussière, vitrines, échanges, fil d'activité,
// duels, podiums et easter eggs trouvés ; remet à zéro les numéros de série tirés.
// Garde : les comptes (et leur statut), les réglages du jeu, toutes les cartes, leurs règles de duel et leurs easter eggs.
import { PrismaClient } from '@prisma/client';
import { parseArgs } from '../cartes/lib.mjs';

const args = parseArgs(process.argv.slice(2));
const GO = !!args.go;
const prisma = new PrismaClient();

try {
  // ---------------------------------------------------------------- état actuel
  const [userCards, boosters, trades, activities, duels, podiums, eggFinds, cards, users, minted] = await Promise.all([
    prisma.userCard.count(),
    prisma.boosterPack.count(),
    prisma.trade.count(),
    prisma.activity.count(),
    prisma.duel.count(),
    prisma.duelPodium.count(),
    prisma.easterEggFind.count(),
    prisma.card.count(),
    prisma.user.findMany({ select: { name: true, dustBalance: true, showcase: true } }),
    prisma.cardScarcity.count({ where: { currentSupply: { gt: 0 } } }),
  ]);

  // ---------------------------------------------------------------- résumé
  const line = (label, n) => console.log(`  ${label.padEnd(38)} ${n}`);
  console.log(GO ? '\nREMISE À ZÉRO (base de prod)\n' : '\nSIMULATION : rien n\'est modifié (ajoute --go pour exécuter)\n');
  console.log('Effacé pour tous les joueurs :');
  line('exemplaires de cartes', userCards);
  line('boosters (ouverts ou non)', boosters);
  line('échanges', trades);
  line('événements du fil d\'activité', activities);
  line('duels / podiums', `${duels} / ${podiums}`);
  line('easter eggs trouvés', eggFinds);
  line('variantes dont les numéros repartent à 1', minted);
  console.log('  poussière et vitrine remises à zéro :', users.map((u) => `${u.name ?? '?'} (${u.dustBalance} poussière, vitrine ${u.showcase.length})`).join(' · '));
  console.log(`\nCartes gardées telles quelles : ${cards}`);
  if (!GO) process.exit(0);

  // ---------------------------------------------------------------- exécution
  await prisma.$transaction(async (tx) => {
    await tx.trade.deleteMany({});
    await tx.duelPodium.deleteMany({});
    await tx.duel.deleteMany({});
    await tx.easterEggFind.deleteMany({});
    await tx.activity.deleteMany({});
    await tx.userCard.deleteMany({});
    await tx.boosterPack.deleteMany({});
    await tx.user.updateMany({ data: { dustBalance: 0, showcase: [] } });
    await tx.cardScarcity.updateMany({ data: { currentSupply: 0 } });
  }, { timeout: 60000 });

  console.log(`\nTerminé. Cartes en jeu : ${await prisma.card.count()}`);
  console.log('Reste à faire : distribuer les boosters de lancement depuis l\'admin.');
} finally {
  await prisma.$disconnect();
}
