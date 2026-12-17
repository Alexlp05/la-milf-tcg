// Calendrier de la bande : jours et semaines à l'heure de Paris (plafond quotidien, podium hebdomadaire).

function parisParts(at: Date) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** Décalage de Paris par rapport à UTC à un instant donné (heure d'été comprise). */
function parisOffset(at: Date): number {
  const p = parisParts(at);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(at.getTime() / 1000) * 1000;
}

function parisMidnight(y: number, m: number, d: number): Date {
  const guess = Date.UTC(y, m - 1, d);
  return new Date(guess - parisOffset(new Date(guess)));
}

export function parisHour(at = new Date()): number {
  return parisParts(at).h;
}

/** Minuit (heure de Paris) du jour en cours. */
export function parisDayStart(at = new Date()): Date {
  const p = parisParts(at);
  return parisMidnight(p.y, p.m, p.d);
}

/** Semaine ISO (lundi → lundi, heure de Paris), ex. { key: '2026-W51', start, end }. */
export function isoWeek(at = new Date()): { key: string; start: Date; end: Date } {
  const p = parisParts(at);
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const monday = new Date(day);
  monday.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const year = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week1Monday = Date.UTC(year, 0, 4 - ((jan4.getUTCDay() + 6) % 7));
  const week = 1 + Math.round((monday.getTime() - week1Monday) / (7 * 86_400_000));
  const next = new Date(monday);
  next.setUTCDate(monday.getUTCDate() + 7);
  return {
    key: `${year}-W${String(week).padStart(2, '0')}`,
    start: parisMidnight(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate()),
    end: parisMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()),
  };
}
