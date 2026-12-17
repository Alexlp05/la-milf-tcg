import { useId } from 'react';

/*
 * Identité visuelle : le logo (une carte aux écailles roses du maillot sur blanc, médaillon au M)
 * et le dos de carte du jeu. Dessinés en SVG ; les couleurs sont celles de l'image elle-même,
 * comme dans un fichier .svg (le favicon src/app/icon.svg reprend le même dessin).
 */

const M_PATH = 'M0 30V0h9l11 14L31 0h9v30h-8V12L20 27 8 12v18z';
const SPARK_PATH = 'M0-6 1.5-1.5 6 0 1.5 1.5 0 6-1.5 1.5-6 0-1.5-1.5Z';
const scalesPath = (s: number) => `M0 ${s / 2}a${s / 2} ${s / 2} 0 0 1 ${s} 0M-${s / 2} ${s}a${s / 2} ${s / 2} 0 0 1 ${s} 0M${s / 2} ${s}a${s / 2} ${s / 2} 0 0 1 ${s} 0`;

const INK = '#1a1612';
const ROSE_LINE = '#eba5a5';
const ROSE_DARK = '#d98a8f';
const CREAM = '#fffaf3';
const FABRIC = '#fffafa';

/** Identifiants uniques par instance : plusieurs logos ou dos sur une même page ne se marchent pas dessus. */
function useSvgId() {
  return useId().replace(/[^\w-]/g, '');
}

function GoldGradient({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#f5e6a3" />
      <stop offset=".45" stopColor="#c9a84c" />
      <stop offset="1" stopColor="#8b7634" />
    </linearGradient>
  );
}

function Scales({ id, size, fill, stroke, strokeWidth, opacity = 1 }: { id: string; size: number; fill?: string; stroke: string; strokeWidth: number; opacity?: number }) {
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
      {fill && <rect width={size} height={size} fill={fill} />}
      <path d={scalesPath(size)} fill="none" stroke={stroke} strokeWidth={strokeWidth} opacity={opacity} />
    </pattern>
  );
}

/** Le dessin du logo dans un repère 64×64 (l'éclat est omis quand le logo est déjà entouré d'éclats). */
function LogoMark({ gold, scales, spark = true }: { gold: string; scales: string; spark?: boolean }) {
  return (
    <>
      <g transform="rotate(-8 32 32)">
        <rect x="13" y="4" width="38" height="56" rx="6" fill={INK} />
        <rect x="16.5" y="7.5" width="31" height="49" rx="4" fill={`url(#${scales})`} />
        <rect x="16.5" y="7.5" width="31" height="49" rx="4" fill="none" stroke={`url(#${gold})`} strokeWidth="1.8" />
        <circle cx="32" cy="32" r="11.5" fill={INK} stroke={`url(#${gold})`} strokeWidth="2" />
        <path d={M_PATH} transform="translate(25 27.5) scale(.35)" fill={`url(#${gold})`} />
      </g>
      {spark && <path d={SPARK_PATH} transform="translate(56 9) scale(.85)" fill="#f5e6a3" stroke="#8b7634" strokeWidth=".6" />}
    </>
  );
}

export function Logo({ size = 32, title, className }: { size?: number; title?: string; className?: string }) {
  const id = useSvgId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <GoldGradient id={`${id}g`} />
        <Scales id={`${id}s`} size={6} fill={FABRIC} stroke={ROSE_LINE} strokeWidth={0.5} />
      </defs>
      <LogoMark gold={`${id}g`} scales={`${id}s`} />
    </svg>
  );
}

/**
 * Dos de carte : le tissu du maillot (écailles roses sur blanc), filets or et rose,
 * médaillon au logo. Remplit son conteneur (ratio 5:7). `bare` retire le nom du jeu,
 * quand on superpose des infos en bas de la carte.
 */
export function CardBackArt({ className, bare = false }: { className?: string; bare?: boolean }) {
  const id = useSvgId();
  const gold = `url(#${id}g)`;
  return (
    <svg viewBox="0 0 140 196" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true" focusable="false">
      <defs>
        <GoldGradient id={`${id}g`} />
        <Scales id={`${id}s`} size={6} fill={FABRIC} stroke={ROSE_LINE} strokeWidth={0.5} />
        <Scales id={`${id}f`} size={14} fill={FABRIC} stroke={ROSE_LINE} strokeWidth={0.9} />
        <radialGradient id={`${id}h`} cx=".5" cy=".45" r=".5">
          <stop offset="0" stopColor={CREAM} stopOpacity=".95" />
          <stop offset="1" stopColor={CREAM} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="140" height="196" fill={`url(#${id}f)`} />
      <rect width="140" height="196" fill={`url(#${id}h)`} />
      <rect x="5" y="5" width="130" height="186" rx="8" fill="none" stroke={gold} strokeWidth="3" />
      <rect x="9.5" y="9.5" width="121" height="177" rx="5.5" fill="none" stroke={ROSE_DARK} strokeWidth="1" opacity=".8" />
      <circle cx="70" cy="88" r="34" fill={CREAM} stroke={gold} strokeWidth="3" />
      <circle cx="70" cy="88" r="29.5" fill="none" stroke={ROSE_DARK} strokeWidth=".8" opacity=".8" />
      <g transform="translate(45 63) scale(.78125)">
        <LogoMark gold={`${id}g`} scales={`${id}s`} spark={false} />
      </g>
      <path d={SPARK_PATH} transform="translate(27 36) scale(.9)" fill={gold} stroke="#8b7634" strokeWidth=".5" />
      <path d={SPARK_PATH} transform="translate(114 132) scale(.7)" fill={gold} stroke="#8b7634" strokeWidth=".5" />
      {!bare && (
        <>
          <text
            x="70"
            y="146"
            textAnchor="middle"
            fontSize="9"
            fontWeight="800"
            letterSpacing="2.2"
            fill={INK}
            stroke={CREAM}
            strokeWidth="3"
            strokeLinejoin="round"
            paintOrder="stroke"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            LA MILF TCG
          </text>
          <path d="M48 154h16M76 154h16" stroke={gold} strokeWidth="1" />
          <path d="M70 151.5l2.5 2.5-2.5 2.5-2.5-2.5Z" fill={gold} />
        </>
      )}
    </svg>
  );
}
