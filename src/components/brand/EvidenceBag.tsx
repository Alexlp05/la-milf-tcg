import type { PackTone } from '@/lib/packs';

/*
 * Le booster du Casier : un sachet de pièce à conviction, scellé par une bande rouge,
 * avec le paquet de cartes à l'intérieur. La couleur du paquet dit le type de booster.
 */

const SPARK_PATH = 'M0-6 1.5-1.5 6 0 1.5 1.5 0 6-1.5 1.5-6 0-1.5-1.5Z';
/** Bords dentelés du paquet : dents vers le haut en partant à droite, vers le bas en revenant. */
const TEETH_TOP = 'l1.5-2l1.5 2'.repeat(12);
const TEETH_BOTTOM = 'l-1.5 2l-1.5-2'.repeat(12);

export type BagTone = PackTone;

const PACK: Record<BagTone, { body: string; band: string }> = {
  standard: { body: '#ff3d8b', band: '#c9246a' },
  premium: { body: '#ffe34d', band: '#d9a91f' },
  welcome: { body: '#33e1ff', band: '#1a9fc0' },
  viree: { body: '#7ee04a', band: '#4f9e27' },
  refs: { body: '#a78bff', band: '#6c4fd0' },
};

export function EvidenceBag({ tone = 'standard', size = 80, className }: { tone?: BagTone; size?: number; className?: string }) {
  const c = PACK[tone];
  return (
    <svg viewBox="0 0 80 104" width={size} height={(size * 104) / 80} className={className} aria-hidden="true" focusable="false">
      {/* le paquet, un peu de travers dans le sachet */}
      <g transform="rotate(-6 40 58)" stroke="#0b0c10" strokeWidth="2.5" strokeLinejoin="round">
        <path d={`M22 30${TEETH_TOP}V86${TEETH_BOTTOM}Z`} fill={c.body} />
        <path d="M22 30h36v9H22ZM22 77h36v9H22Z" fill={c.band} />
        <circle cx="40" cy="58" r="9.5" fill="#0b0c10" />
        <path d={SPARK_PATH} transform="translate(40 58) scale(1.25)" fill={c.body} strokeWidth="1.2" />
      </g>
      {/* le sachet transparent */}
      <path d="M6 14h68v80a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6Z" fill="rgba(200,220,240,.16)" stroke="#0b0c10" strokeWidth="3" />
      <path d="M13 24c-.5 20 .5 40 2.5 58" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" />
      {/* étiquette de saisie */}
      <g transform="rotate(-2 40 85)">
        <rect x="14" y="77" width="52" height="16" rx="2" fill="#f4ecd9" stroke="#0b0c10" strokeWidth="2" />
        <path d="M18 82.5h30M18 87.5h40" stroke="rgba(11,12,16,.45)" strokeWidth="1.2" />
      </g>
      {/* bande de scellé */}
      <rect x="4.5" y="4.5" width="71" height="14" rx="3" fill="#d8332a" stroke="#0b0c10" strokeWidth="3" />
      <text x="40" y="14.6" textAnchor="middle" fontSize="6.6" fill="#f4ecd9" style={{ fontFamily: 'var(--font-type)' }}>PIÈCE À CONVICTION</text>
    </svg>
  );
}
