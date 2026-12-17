import { useId } from 'react';

/*
 * Identité visuelle « Le Casier » : le logo (une carte inclinée aux écailles du maillot, médaillon au M)
 * passé en tubes néon, et le dos de carte du jeu, même dessin. Dessinés en SVG ; les couleurs sont celles
 * de l'image elle-même, comme dans un fichier .svg (src/app/icon.svg reprend le même dessin).
 */

const M_PATH = 'M0 30V0h9l11 14L31 0h9v30h-8V12L20 27 8 12v18z';
const SPARK_PATH = 'M0-6 1.5-1.5 6 0 1.5 1.5 0 6-1.5 1.5-6 0-1.5-1.5Z';
const scalesPath = (s: number) => `M0 ${s / 2}a${s / 2} ${s / 2} 0 0 1 ${s} 0M-${s / 2} ${s}a${s / 2} ${s / 2} 0 0 1 ${s} 0M${s / 2} ${s}a${s / 2} ${s / 2} 0 0 1 ${s} 0`;

const INK = '#0b0c10';
const NIGHT = '#1c1f2c';
const PINK = '#ff3d8b';
const PINK_LIGHT = '#ff8fbd';
const CYAN = '#33e1ff';
const YELLOW = '#ffe34d';

/** Identifiants uniques par instance : plusieurs logos ou dos sur une même page ne se marchent pas dessus. */
function useSvgId() {
  return useId().replace(/[^\w-]/g, '');
}

/** Halo d'un tube néon : le trait flouté deux fois sous le trait net. */
function NeonGlow({ id }: { id: string }) {
  return (
    <filter id={id} x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="2" result="b" />
      <feMerge>
        <feMergeNode in="b" />
        <feMergeNode in="b" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  );
}

/** Écailles du maillot en fil cyan sur fond de nuit. */
function Scales({ id, size }: { id: string; size: number }) {
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
      <rect width={size} height={size} fill={NIGHT} />
      <path d={scalesPath(size)} fill="none" stroke={CYAN} strokeOpacity=".4" strokeWidth={size / 9} />
    </pattern>
  );
}

/** Le dessin du logo dans un repère 64×64 : carte inclinée, cadre et médaillon en néon rose, M en néon clair. */
function LogoMark({ scales, glow }: { scales: string; glow: string }) {
  const neon = `url(#${glow})`;
  return (
    <g transform="rotate(-8 32 32)">
      <rect x="11.5" y="2.5" width="41" height="59" rx="7" fill={INK} />
      <rect x="15.5" y="6.5" width="33" height="51" rx="4.5" fill={`url(#${scales})`} />
      <rect x="15.5" y="6.5" width="33" height="51" rx="4.5" fill="none" stroke={PINK} strokeWidth="2.6" filter={neon} />
      <circle cx="32" cy="32" r="14.2" fill={INK} />
      <circle cx="32" cy="32" r="12.4" fill={INK} stroke={PINK} strokeWidth="2.6" filter={neon} />
      <path d={M_PATH} transform="translate(24.5 26.4) scale(.375)" fill="none" stroke={PINK_LIGHT} strokeWidth="3.6" strokeLinejoin="round" filter={neon} />
    </g>
  );
}

export function Logo({ size = 32, title, className }: { size?: number; title?: string; className?: string }) {
  const id = useSvgId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="-2 -4 70 70"
      overflow="visible"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <Scales id={`${id}s`} size={6} />
        <NeonGlow id={`${id}n`} />
      </defs>
      <LogoMark scales={`${id}s`} glow={`${id}n`} />
      <path d={SPARK_PATH} transform="translate(56 7) scale(1.45)" fill={YELLOW} stroke={INK} strokeWidth="1" />
    </svg>
  );
}

/**
 * Dos de carte : écailles du maillot dans la nuit, cadre en néon rose, médaillon cyan au logo,
 * enseigne « La Milf ». Remplit son conteneur (ratio 5:7). `bare` retire l'enseigne,
 * quand on superpose des infos en bas de la carte.
 */
export function CardBackArt({ className, bare = false }: { className?: string; bare?: boolean }) {
  const id = useSvgId();
  const neon = `url(#${id}n)`;
  return (
    <svg viewBox="0 0 140 196" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true" focusable="false">
      <defs>
        <Scales id={`${id}s`} size={6} />
        <Scales id={`${id}f`} size={14} />
        <NeonGlow id={`${id}n`} />
        <radialGradient id={`${id}r`} cx=".5" cy=".44" r=".55">
          <stop offset="0" stopColor={PINK} stopOpacity=".35" />
          <stop offset="1" stopColor="#000" stopOpacity=".5" />
        </radialGradient>
      </defs>
      <rect width="140" height="196" fill={`url(#${id}f)`} />
      <rect width="140" height="196" fill={`url(#${id}r)`} />
      <rect x="8" y="8" width="124" height="180" rx="8" fill="none" stroke={PINK} strokeWidth="2.2" filter={neon} />
      <circle cx="70" cy="86" r="32" fill={INK} stroke={CYAN} strokeWidth="1.6" filter={neon} />
      <g transform="translate(70 86) scale(.82) translate(-32 -32)">
        <LogoMark scales={`${id}s`} glow={`${id}n`} />
      </g>
      {!bare && (
        <text x="70" y="156" textAnchor="middle" fontSize="19" fill="#fff7fb" filter={neon} style={{ fontFamily: 'var(--font-neon)' }}>
          La Milf
        </text>
      )}
    </svg>
  );
}
