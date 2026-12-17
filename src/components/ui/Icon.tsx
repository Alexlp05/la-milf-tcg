import type { CSSProperties, ReactNode } from 'react';

/*
 * Icônes dessinées de la DA « Le Casier » : trait d'encre épais et aplats, comme un dessin animé.
 * Repère 48×48. Les couleurs viennent de variables CSS (classe globale .ci dans globals.css) :
 *   --if  aplat principal (papier)      --if2 aplat secondaire (kraft)
 *   --acc accent (rose néon)            --il  trait (encre)
 * Ex. : <Icon name="booster" size={28} style={{ '--acc': 'var(--neon-yellow)' } as CSSProperties} />
 */

const PATHS = {
  home: <><path d="M11 21v19h26V21" /><path className="b" d="M5 23 24 7l19 16-3 3.5L24 13 8 26.5Z" /><rect className="a" x="20" y="28" width="8" height="12" rx="1.5" /></>,
  collection: <><rect className="b" x="5" y="13" width="17" height="24" rx="2.5" transform="rotate(-15 13.5 25)" /><rect className="b" x="26" y="13" width="17" height="24" rx="2.5" transform="rotate(15 34.5 25)" /><rect x="15" y="8" width="18" height="27" rx="2.5" /><path className="a" d="M24 14.5l4 6.5-4 6.5-4-6.5Z" /></>,
  booster: <><path d="M12 8l3-2.2 3 2.2 3-2.2 3 2.2 3-2.2 3 2.2 3-2.2 3 2.2V40l-3 2.2-3-2.2-3 2.2-3-2.2-3 2.2-3-2.2-3 2.2-3-2.2Z" /><path className="b" d="M12 8l3-2.2 3 2.2 3-2.2 3 2.2 3-2.2 3 2.2 3-2.2 3 2.2V14H12ZM12 34h24v6l-3 2.2-3-2.2-3 2.2-3-2.2-3 2.2-3-2.2-3 2.2-3-2.2Z" /><circle className="a" cx="24" cy="24" r="5.5" /><rect className="h" x="15" y="16.5" width="3" height="15" rx="1.5" /></>,
  shop: <><path d="M10 21h28v19H10Z" /><rect className="b" x="19" y="28" width="10" height="12" rx="1" /><path className="a" d="M6 12l4-6h28l4 6v6.5c0 2.5-2 4-4.5 4S33 21 33 18.5c0 2.5-2 4-4.5 4s-4.5-1.5-4.5-4c0 2.5-2 4-4.5 4S15 21 15 18.5c0 2.5-2 4-4.5 4S6 21 6 18.5Z" /><path className="n" d="M15 12v6.5M24 12v6.5M33 12v6.5M6 12h36" /></>,
  trade: <><rect x="6" y="14" width="15" height="22" rx="2.5" transform="rotate(-8 13.5 25)" /><rect className="b" x="27" y="14" width="15" height="22" rx="2.5" transform="rotate(8 34.5 25)" /><path className="n" d="M16 8.5c5-4.5 11-4.5 16 0M28.5 9H33V4.5" /><path className="n" d="M32 40c-5 4.5-11 4.5-16 0M19.5 39.5H15V44" /></>,
  dust: <><path className="a" d="M20 5C22 16 25 19 36 21 25 23 22 26 20 37 18 26 15 23 4 21 15 19 18 16 20 5Z" /><path d="M37 28C37.7 32 38.4 32.7 42.5 33.5 38.4 34.3 37.7 35 37 39 36.3 35 35.6 34.3 31.5 33.5 35.6 32.7 36.3 32 37 28Z" /></>,
  crown: <><path className="b" d="M8 35 6 15l10 8L24 10l8 13 10-8-2 20Z" /><rect x="8" y="35" width="32" height="6" rx="2" /><circle className="a" cx="24" cy="26.5" r="3.5" /><circle cx="6" cy="13.5" r="2.5" /><circle cx="42" cy="13.5" r="2.5" /><circle cx="24" cy="8" r="2.5" /></>,
  duel: <><path d="M11 34.5 34.5 11l4.5-2-2 4.5L13.5 37Z" /><path d="M37 34.5 13.5 11 9 9l2 4.5L34.5 37Z" /><path className="b" d="M6.5 31.5 9 29l10 10-2.5 2.5ZM41.5 31.5 39 29 29 39l2.5 2.5Z" /><circle className="a" cx="8" cy="40" r="3" /><circle className="a" cx="40" cy="40" r="3" /></>,
  lore: <><path d="M24 13c-5-4-12-4-18-2v27c6-2 13-2 18 2 5-4 12-4 18-2V11c-6-2-13-2-18 2Z" /><path className="n" d="M24 13v27" /><path className="a" d="M30 9h6v14l-3-2.5-3 2.5Z" /></>,
  play: <><circle className="a" cx="24" cy="24" r="18" /><path d="M19.5 15.5 33 24l-13.5 8.5Z" /></>,
  profile: <><path className="b" d="M7 42c0-9 7.5-15 17-15s17 6 17 15Z" /><circle cx="24" cy="16" r="9" /><rect className="a" x="16" y="33" width="16" height="6" rx="1" /></>,
  badge: <><path className="b" d="M24 5 39 10v13c0 10-6.5 17-15 20C15.5 40 9 33 9 23V10Z" /><path className="a" d="M24 14l2.6 5.4 5.9.8-4.3 4.1 1 5.8L24 27.3l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8Z" /></>,
  megaphone: <><path className="b" d="M16 30l3.5 10h6L23 31.5Z" /><path d="M8 18h8l20-10v32L16 30H8Z" /><path className="a" d="M36 8c3.5 0 6 7 6 16s-2.5 16-6 16Z" /><rect className="h" x="11" y="21" width="3" height="6" rx="1.5" /></>,
  chart: <><path className="n" d="M4 41h40" /><rect className="b" x="7" y="24" width="9" height="16" rx="1.5" /><rect className="a" x="19.5" y="11" width="9" height="29" rx="1.5" /><rect x="32" y="18" width="9" height="22" rx="1.5" /></>,
  folder: <><path className="b" d="M5 10h14l4 4h20v26H5Z" /><path d="M5 20h38v20H5Z" /></>,
  hourglass: <><path d="M14 10c0 9 8 11 8 14s-8 5-8 14h20c0-9-8-11-8-14s8-5 8-14Z" /><path className="a" d="M18 38c1-4 6-5 6-8 0 3 5 4 6 8Z" /><path className="a" d="M19 15h10c-1 3-5 4-5 6 0-2-4-3-5-6Z" /><path className="b" d="M11 5h26v5H11ZM11 38h26v5H11Z" /></>,
  ban: <><circle className="a" cx="24" cy="24" r="18" /><circle cx="24" cy="24" r="11" /><path className="a" d="M14.6 18.8 18.8 14.6 33.4 29.2 29.2 33.4Z" /></>,
  gift: <><rect className="b" x="8" y="21" width="32" height="20" rx="2" /><rect x="6" y="14" width="36" height="8" rx="2" /><rect className="a" x="20.5" y="14" width="7" height="27" /><path className="a" d="M24 14c-3-7-12-8-12-3s8 3 12 3c4 0 12 2 12-3s-9-4-12 3Z" /></>,
  egg: <><path d="M24 5c-8 0-15 13-15 23a15 15 0 0 0 30 0C39 18 32 5 24 5Z" /><path className="a" d="M10 25l5-4 4.5 4 4.5-4 4.5 4 4.5-4 5 4v5l-5-4-4.5 4-4.5-4-4.5 4-4.5-4-5 4Z" /><ellipse className="h" cx="17" cy="16" rx="2.5" ry="4.5" transform="rotate(20 17 16)" /></>,
  medal: <><path className="a" d="M14 4h8l6 15h-8Z" /><path className="a" d="M34 4h-8l-6 15h8Z" /><circle className="b" cx="24" cy="30" r="12" /><path d="M24 23.5l2 4.1 4.5.6-3.3 3.1.8 4.4-4-2.1-4 2.1.8-4.4-3.3-3.1 4.5-.6Z" /></>,
  back: <path d="M21 8 5 24l16 16v-9h20V17H21Z" />,
  check: <path className="a" d="M5 25l6-6 8 8L36 10l6 6-23 23Z" />,
  close: <path d="M10 16l6-6 8 8 8-8 6 6-8 8 8 8-6 6-8-8-8 8-6-6 8-8Z" />,
  lock: <><path d="M14 22v-6a10 10 0 0 1 20 0v6h-5v-6a5 5 0 0 0-10 0v6Z" /><rect className="b" x="9" y="21" width="30" height="21" rx="3" /><path className="a" d="M24 27a3 3 0 0 1 1.5 5.6V37h-3v-4.4A3 3 0 0 1 24 27Z" /></>,
  search: <><path className="b" d="M29 32.5 32.5 29 43 39.5 39.5 43Z" /><circle cx="20" cy="20" r="13" /><circle className="a" cx="20" cy="20" r="7.5" /></>,
  hammer: <><path className="b" d="M26 20l4 4L12.5 41.5a2.8 2.8 0 0 1-4-4Z" /><rect x="18" y="7" width="24" height="11" rx="2.5" transform="rotate(45 30 12.5)" /><rect className="a" x="27" y="7" width="5" height="11" transform="rotate(45 30 12.5)" /></>,
  target: <><circle className="a" cx="24" cy="24" r="18" /><circle cx="24" cy="24" r="12" /><circle className="a" cx="24" cy="24" r="6" /></>,
  burst: <path className="a" d="M24 3l5 11 12-4-4 12 11 5-11 5 4 12-12-4-5 11-5-11-12 4 4-12-11-5 11-5-4-12 12 4Z" />,
  trash: <><path className="b" d="M12 17h24l-2.5 24h-19Z" /><path className="n" d="M20 22v14M28 22v14" /><path d="M19 12V7h10v5" /><rect x="9" y="12" width="30" height="5" rx="1.5" /></>,
  camera: <><path className="b" d="M6 15h9l3-5h12l3 5h9v24H6Z" /><circle cx="24" cy="26" r="8" /><circle className="a" cx="24" cy="26" r="4" /></>,
  pin: <><path className="a" d="M24 44S10 29 10 19a14 14 0 0 1 28 0c0 10-14 25-14 25Z" /><circle cx="24" cy="19" r="5.5" /></>,
  bag: <><path d="M16 17v-4a8 8 0 0 1 16 0v4h-4v-4a4 4 0 0 0-8 0v4Z" /><path className="b" d="M8 16h32l-3 26H11Z" /><rect className="a" x="18" y="23" width="12" height="5" rx="1" /></>,
  bubble: <><path d="M8 10h32a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H22l-9 8v-8H8a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3Z" /><circle className="a" cx="16" cy="21.5" r="2.5" /><circle className="a" cx="24" cy="21.5" r="2.5" /><circle className="a" cx="32" cy="21.5" r="2.5" /></>,
  logout: <><path className="b" d="M7 6h21v36H7Z" /><circle cx="22" cy="24" r="2" /><path className="a" d="M29 19h7v-6l10 11-10 11v-6h-7Z" /></>,
  diamond: <><path className="a" d="M12 8h24l8 10-20 24L4 18Z" /><path className="n" d="M4 18h40M18 8l-4 10 10 24 10-24-4-10" /></>,
  plus: <path className="a" d="M19 6h10v13h13v10H29v13H19V29H6V19h13Z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, title, className, style }: {
  name: IconName;
  size?: number;
  /** Texte lu par les lecteurs d'écran ; sans titre, l'icône est décorative. */
  title?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={className ? `ci ${className}` : 'ci'}
      style={style}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
