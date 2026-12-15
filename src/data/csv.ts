import type { CoachDB } from '../db/db';

const HEADER = ['Date', 'Day', 'Exercise', 'Gym', 'Weight', 'Unit', 'Reps', 'Reps in reserve', 'Warm-up', 'Note'];

/** Quotes a cell when it holds a comma, quote or line break. Cells that a spreadsheet would run as a formula get a leading apostrophe. */
export function cell(v: string | number): string {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** Local date and time as YYYY-MM-DD HH:MM, which spreadsheets read as a date. */
const localStamp = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** One row per logged set, oldest first. */
export async function setsCsv(db: CoachDB): Promise<string> {
  const [sets, sessions, days, exercises, gyms] = await Promise.all([
    db.setLogs.orderBy('loggedAt').toArray(), db.sessions.toArray(), db.days.toArray(), db.exercises.toArray(), db.gyms.toArray(),
  ]);
  const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
  const S = byId(sessions), D = byId(days), E = byId(exercises), G = byId(gyms);
  const rows = sets.map((s) => {
    const session = S.get(s.sessionId);
    return [
      localStamp(s.loggedAt), session?.title ?? D.get(session?.dayId ?? '')?.name ?? '', E.get(s.exerciseId)?.name ?? '',
      G.get(session?.gymId ?? '')?.name ?? '', s.weight, s.unit, s.reps, s.rir === 4 ? '4+' : s.rir,
      s.isWarmup ? 'yes' : 'no', s.note ?? '',
    ].map(cell).join(',');
  });
  return [HEADER.map(cell).join(','), ...rows].join('\r\n') + '\r\n';
}
