import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const userCards = await prisma.userCard.findMany({
      where: { ownerId: session.user.id, isDusted: false },
      include: {
        card: true,
      },
      orderBy: { acquiredAt: 'desc' },
    });

    // Toutes les variantes (carte × rareté) à collectionner
    const allVariants = await prisma.cardScarcity.findMany({
      where: { card: { secret: false } },
      orderBy: [{ cardId: 'asc' }, { rarity: 'asc' }],
    });
    // Seuls l'identifiant, le type et la famille sortent d'ici (voir l'anti-spoil plus bas).
    // Les cartes secrètes (easter eggs) n'apparaissent dans l'album qu'une fois trouvées.
    const cardRows = await prisma.card.findMany({ select: { id: true, type: true, family: true, secret: true }, orderBy: { id: 'asc' } });

    const variantMap = new Map(allVariants.map(v=> [`${v.cardId}-${v.rarity}`, v]));

    const grouped: Record<string, {
      card: any;
      rarity: string;
      mintNumber: number | null;
      maxMint: number | null;
      quantity: number;
      instances: string[];
      dustValue: number;
    }> = {};

    for (const uc of userCards) {
      const key = `${uc.cardId}-${uc.pulledRarity}`;
      const variant = variantMap.get(key);
      const cardWithVariant = {
        ...uc.card,
        // illustration par variante prioritaire
        illustrationUrl: variant?.illustrationUrl || uc.card.illustrationUrl,
      };
      if (!grouped[key]) {
        grouped[key] = {
          card: cardWithVariant,
          rarity: uc.pulledRarity,
          mintNumber: uc.mintNumber,
          maxMint: uc.maxMint,
          quantity: 0,
          instances: [],
          dustValue: uc.dustValue,
        };
      }
      grouped[key].quantity++;
      grouped[key].instances.push(uc.instanceId);
    }

    // Anti-spoil : on n'envoie au navigateur que l'identifiant, le type et la famille des cartes.
    // Le contenu (nom, illustration, lore…) n'arrive que via `collection`, donc uniquement pour les cartes possédées,
    // ou via `previews` pour les admins, qui voient toutes les cartes de l'album.
    const ownedCardIds = new Set(userCards.map(u => u.cardId));
    const allCards = cardRows.filter(c => !c.secret);
    const secretCards = cardRows.filter(c => c.secret);
    const album = cardRows.filter(c => !c.secret || ownedCardIds.has(c.id)).map(c => ({ id: c.id, type: c.type, family: c.family }));
    const missing = album.filter(c => !ownedCardIds.has(c.id));

    const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, status: true } });
    const isAdmin = me?.role === 'ADMIN' && me.status === 'APPROVED';
    // Une carte possédée dans une rareté peut encore manquer dans une autre : elle a aussi son aperçu.
    const incompleteIds = [...new Set(allVariants.filter(v => !grouped[`${v.cardId}-${v.rarity}`]).map(v => v.cardId))];
    const previewCards = isAdmin && incompleteIds.length
      ? await prisma.card.findMany({
          where: { id: { in: incompleteIds } },
          select: {
            id: true, name: true, title: true, type: true, overallScore: true, illustrationUrl: true, iconUrl: true,
            actionDescription: true, actionValue: true, loreAlbum: true, family: true,
          },
        })
      : [];
    const previews = Object.fromEntries(previewCards.map(card => [card.id, {
      card,
      variants: allVariants.filter(v => v.cardId === card.id)
        .map(v => ({ rarity: v.rarity, illustrationUrl: v.illustrationUrl || card.illustrationUrl })),
    }]));

    // Duels : duos et bêtes noires des cartes possédées. L'autre carte et le nom du lien restent cachés tant qu'elle est inconnue.
    const ownedIds = [...ownedCardIds];
    const links = await prisma.cardLink.findMany({
      where: { OR: [{ cardAId: { in: ownedIds } }, { cardBId: { in: ownedIds } }] },
      include: { cardA: { select: { name: true, secret: true } }, cardB: { select: { name: true, secret: true } } },
      orderBy: { id: 'asc' },
    });
    const duel: Record<string, { duos: object[]; fears: object[]; fearedBy: object[] }> = {};
    for (const l of links) {
      for (const [id, otherId, other] of [[l.cardAId, l.cardBId, l.cardB], [l.cardBId, l.cardAId, l.cardA]] as const) {
        const known = ownedCardIds.has(otherId);
        if (!ownedCardIds.has(id) || (other.secret && !known)) continue; // une carte secrète ne se devine pas ici
        const info = (duel[id] ??= { duos: [], fears: [], fearedBy: [] });
        const line = { card: known ? other.name : null, name: known ? l.name : null, value: Math.abs(l.value) };
        if (l.kind === 'COMBO') info.duos.push({ ...line, effect: l.effect });
        else (id === l.cardAId ? info.fears : info.fearedBy).push(line);
      }
    }

    // Récompense de l'album complet : annoncée à tous, mais son contenu reste caché tant qu'on ne l'a pas.
    const albumEgg = await prisma.easterEgg.findFirst({
      where: { trigger: 'album', active: true },
      select: { finds: { where: { userId: session.user.id }, select: { foundAt: true } } },
    });

    return NextResponse.json({
      collection: Object.values(grouped),
      duel,
      stats: {
        totalCards: userCards.length,
        uniqueCards: Object.keys(grouped).length,
        byRarity: userCards.reduce((acc, uc) => {
          acc[uc.pulledRarity] = (acc[uc.pulledRarity] || 0) + 1;
          return acc;
        }, {} as Record<string, number>),
      },
      allCards: album,
      missing,
      previews,
      isAdmin,
      totalInGame: allCards.length,
      albumReward: albumEgg ? { unlocked: albumEgg.finds.length > 0 } : null,
      secrets: { found: secretCards.filter(c => ownedCardIds.has(c.id)).length, total: secretCards.length },
      allVariants: allVariants.map(v => ({
        cardId: v.cardId,
        rarity: v.rarity,
        maxSupply: v.maxSupply,
        // stock restant (null = illimité) — sert à l'atelier de fabrication
        remaining: v.maxSupply === null ? null : Math.max(0, v.maxSupply - v.currentSupply),
      })),
      totalVariants: allVariants.length,
    });
  } catch (e: any) {
    console.error('Collection error:', e);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}