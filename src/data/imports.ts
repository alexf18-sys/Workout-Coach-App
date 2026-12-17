import { Unzip, UnzipInflate, unzipSync, strFromU8 } from 'fflate';
import type { CoachDB } from '../db/db';
import type { Exercise, SetLog, Unit } from '../db/types';
import { CM_PER_IN, LB_PER_KG, saveBodyDay, type BodyField } from '../body/body';
import { HealthParser } from './health';
import { importClaudeApp, parseClaudeText } from './claudeApp';

export interface ImportResult { days: number; workouts: number; sets: number; skipped: number; files: string[] }
const empty = (): ImportResult => ({ days: 0, workouts: 0, sets: 0, skipped: 0, files: [] });

/** RFC 4180-ish: quoted fields, doubled quotes, commas or semicolons, CRLF. */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const firstLine = text.slice(0, text.indexOf('\n') >>> 0);
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** A date cell as YYYY-MM-DD: ISO, "2026-12-01 07:00", or US "12/1/2026". */
export function toDay(s: string): string | undefined {
  s = s.trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return undefined;
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const num = (s: string | undefined) => {
  if (s === undefined) return undefined;
  const n = Number(s.replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
  return s.trim() === '' || !Number.isFinite(n) ? undefined : n;
};

type Col = { field: BodyField; scale: (n: number) => number; summed: boolean };
/** Matches a column name by its words. Returns how to read it into the metric body log. */
export function bodyColumn(header: string): Col | undefined {
  const h = header.toLowerCase();
  const id = (n: number) => n;
  if (/goal|target/.test(h)) return undefined;
  if (/fat/.test(h) && /%|percent|body/.test(h)) return { field: 'bodyFatPct', scale: (n) => (n <= 1 ? n * 100 : n), summed: false };
  if (/waist/.test(h)) return { field: 'waistCm', scale: /cm/.test(h) ? id : (n) => n * CM_PER_IN, summed: false };
  if (/weight|body ?mass/.test(h)) return { field: 'weightKg', scale: /kg/.test(h) ? id : (n) => n / LB_PER_KG, summed: false };
  if (/step/.test(h)) return { field: 'steps', scale: Math.round, summed: true };
  if (/sleep/.test(h)) return { field: 'sleepH', scale: /min/.test(h) ? (n) => n / 60 : id, summed: false };
  if (/resting/.test(h)) return { field: 'restingHr', scale: Math.round, summed: false };
  if (/protein/.test(h)) return { field: 'proteinG', scale: id, summed: true };
  if (/active/.test(h) && /cal|energy/.test(h)) return { field: 'activeKcal', scale: Math.round, summed: true };
  if (/calorie|energy|kcal/.test(h)) return { field: 'kcalEaten', scale: Math.round, summed: true };
  return undefined;
}

const isWorkoutCsv = (h: string[]) => h.some((x) => /exercise/i.test(x)) && h.some((x) => /^reps$/i.test(x.trim()));

/** One CSV: a workout log (Strong, Hevy, Fitbod) or one row per day of body data. */
export async function importCsv(db: CoachDB, text: string, unit: Unit, out = empty()): Promise<ImportResult> {
  const rows = parseCsv(text);
  if (rows.length < 2) return out;
  const header = rows[0].map((h) => h.trim());
  if (isWorkoutCsv(header)) return importWorkouts(db, header, rows.slice(1), unit, out);

  const dateCol = header.findIndex((h) => /date|day|time/i.test(h));
  if (dateCol < 0) throw new Error('No date column found. Name one column "Date".');
  const cols = header.map(bodyColumn);
  if (!cols.some(Boolean)) throw new Error('No columns this app reads (weight, waist, body fat, steps, sleep, resting heart rate, calories or protein).');
  const days = new Map<string, Partial<Record<BodyField, number>>>();
  for (const r of rows.slice(1)) {
    const day = toDay(r[dateCol] ?? '');
    if (!day) { out.skipped++; continue; }
    const d = days.get(day) ?? {};
    cols.forEach((c, i) => {
      const n = num(r[i]);
      if (!c || n === undefined) return;
      const v = c.scale(n);
      d[c.field] = c.summed ? (d[c.field] ?? 0) + v : v;
    });
    days.set(day, d);
  }
  for (const [day, values] of days) {
    if (Object.keys(values).length) { await saveBodyDay(db, day, values, 'import'); out.days++; }
  }
  return out;
}

/**
 * Workout CSVs: one row per set. Each date + workout name becomes a finished session. Exercises are
 * matched by name; unknown ones are added to the exercise list. Days already logged here are skipped.
 */
export async function importWorkouts(db: CoachDB, header: string[], rows: string[][], unit: Unit, out: ImportResult): Promise<ImportResult> {
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const cDate = col(/^(date|start_time|start time)$/i) >= 0 ? col(/^(date|start_time|start time)$/i) : col(/date|time/i);
  const cEnd = col(/^end_time$/i);
  const cName = col(/workout name|^title$/i);
  const cEx = col(/^exercise( name|_title)?$/i) >= 0 ? col(/^exercise( name|_title)?$/i) : col(/exercise/i);
  const cW = col(/weight/i);
  const cReps = col(/^reps$/i);
  const cType = col(/set_type|set order|set type/i);
  const cNote = col(/^notes?$/i);
  const cDur = col(/^duration$/i);
  const wUnit: Unit = /kg/i.test(header[cW] ?? '') ? 'kg' : /lb/i.test(header[cW] ?? '') ? 'lb' : unit;

  const exercises = await db.exercises.toArray();
  const byName = new Map<string, Exercise>();
  for (const e of exercises) { byName.set(e.name.toLowerCase(), e); if (!byName.has(e.movement.toLowerCase())) byName.set(e.movement.toLowerCase(), e); }
  const loggedDays = new Set((await db.sessions.toArray()).filter((s) => s.finishedAt).map((s) => s.startedAt.slice(0, 10)));

  const groups = new Map<string, string[][]>();
  for (const r of rows) {
    const reps = num(r[cReps]);
    const day = toDay(r[cDate] ?? '');
    if (!day || !r[cEx]?.trim() || !reps) { out.skipped++; continue; }
    if (/warm/i.test(r[cType] ?? '')) continue;
    const key = `${r[cDate]}|${r[cName] ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  await db.transaction('rw', db.sessions, db.setLogs, db.exercises, async () => {
    for (const [key, sets] of groups) {
      const raw = key.split('|')[0];
      const day = toDay(raw)!;
      if (loggedDays.has(day)) { out.skipped += sets.length; continue; }
      const start = parseTime(raw) ?? new Date(`${day}T12:00:00`);
      const end = parseTime(sets[0][cEnd] ?? '') ?? new Date(start.getTime() + (durationMin(sets[0][cDur]) ?? 60) * 60000);
      const sessionId = crypto.randomUUID();
      await db.sessions.add({ id: sessionId, dayId: '', title: sets[0][cName]?.trim() || 'Imported workout',
        startedAt: start.toISOString(), finishedAt: end.toISOString(), notes: 'Imported' });
      const perEx = new Map<string, number>();
      const logs: SetLog[] = [];
      for (const r of sets) {
        const name = r[cEx].trim();
        let ex = byName.get(name.toLowerCase());
        if (!ex) {
          ex = { id: crypto.randomUUID(), name, movement: name, equipment: guessEquipment(name), increment: 5,
            primaryMuscles: [], secondaryMuscles: [], defaultRestSec: 90, isHeavy: false };
          await db.exercises.add(ex);
          byName.set(name.toLowerCase(), ex);
        }
        const i = perEx.get(ex.id) ?? 0;
        perEx.set(ex.id, i + 1);
        logs.push({ id: crypto.randomUUID(), sessionId, exerciseId: ex.id, setIndex: i, weight: num(r[cW]) ?? 0, unit: wUnit,
          reps: Math.round(num(r[cReps])!), rir: 2, isWarmup: false, loggedAt: new Date(start.getTime() + logs.length * 60000).toISOString(),
          note: r[cNote]?.trim() || undefined });
      }
      await db.setLogs.bulkAdd(logs);
      out.workouts++;
      out.sets += logs.length;
      loggedDays.add(day);
    }
  });
  return out;
}

function parseTime(s: string): Date | undefined {
  s = s.trim();
  if (!/\d{1,2}:\d\d/.test(s)) return undefined;
  const t = Date.parse(s.replace(/^(\d{4}-\d\d-\d\d) /, '$1T'));
  if (!Number.isNaN(t)) return new Date(t);
  const t2 = Date.parse(s); // "6 Jan 2026, 18:02"
  return Number.isNaN(t2) ? undefined : new Date(t2);
}
function durationMin(s?: string): number | undefined {
  if (!s) return undefined;
  const h = /(\d+)\s*h/.exec(s)?.[1], m = /(\d+)\s*m/.exec(s)?.[1];
  if (h || m) return Number(h ?? 0) * 60 + Number(m ?? 0);
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? (n > 600 ? n / 60 : n) : undefined;
}
function guessEquipment(name: string): Exercise['equipment'] {
  const n = name.toLowerCase();
  if (/dumbbell|\bdb\b/.test(n)) return 'dumbbell';
  if (/barbell|\bbb\b/.test(n)) return 'barbell';
  if (/cable|rope/.test(n)) return 'cable';
  if (/machine|smith|press \(|leg press|pulldown/.test(n)) return 'machine';
  return /push.?up|pull.?up|chin.?up|dip|plank/.test(n) ? 'bodyweight' : 'machine';
}

/** Picks the right reader for a file: Health export (.zip or .xml), a zip of CSVs, or one CSV. */
export async function importFile(db: CoachDB, file: File, unit: Unit, onProgress?: (fraction: number) => void): Promise<ImportResult> {
  const name = file.name.toLowerCase();
  const out = empty();
  if (name.endsWith('.xml')) return importHealthStream(db, file, false, onProgress);
  if (name.endsWith('.json')) return importClaudeApp(db, parseClaudeText(await file.text()));
  if (name.endsWith('.zip')) {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head[0] !== 0x50 || head[1] !== 0x4b) throw new Error('This file is not a zip.');
    // Health exports are large; read them as a stream. Other zips are small sets of CSVs.
    const names = await zipNames(file);
    if (names.some((n) => /(^|\/)export\.xml$/.test(n))) return importHealthStream(db, file, true, onProgress);
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /\.csv$/i.test(f.name) && !f.name.startsWith('__MACOSX') });
    for (const [n, data] of Object.entries(files)) {
      try {
        await importCsv(db, strFromU8(data), unit, out);
        out.files.push(n.split('/').pop()!);
      } catch { /* a CSV in the zip with nothing this app reads */ }
    }
    if (!out.files.length) throw new Error('No CSV files in this zip have data this app reads.');
    return out;
  }
  await importCsv(db, await file.text(), unit, out);
  out.files.push(file.name);
  return out;
}

/** File names in a zip, from its central directory at the end of the file. */
async function zipNames(file: File): Promise<string[]> {
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
  const dv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return [];
  let count = dv.getUint16(eocd + 10, true);
  let size = dv.getUint32(eocd + 12, true);
  let offset = dv.getUint32(eocd + 16, true);
  if (offset === 0xffffffff || count === 0xffff) {
    // Zip64 (exports over 4 GB): read the zip64 end record.
    const loc = eocd - 20;
    if (loc < 0 || dv.getUint32(loc, true) !== 0x07064b50) return [];
    const z64 = Number(dv.getBigUint64(loc + 8, true));
    const rec = new DataView(await file.slice(z64, z64 + 56).arrayBuffer());
    count = Number(rec.getBigUint64(32, true));
    size = Number(rec.getBigUint64(40, true));
    offset = Number(rec.getBigUint64(48, true));
  }
  const cd = new DataView(await file.slice(offset, offset + size).arrayBuffer());
  const names: string[] = [];
  const dec = new TextDecoder();
  for (let p = 0, i = 0; i < count && p + 46 <= cd.byteLength; i++) {
    const n = cd.getUint16(p + 28, true), x = cd.getUint16(p + 30, true), c = cd.getUint16(p + 32, true);
    names.push(dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, n)));
    p += 46 + n + x + c;
  }
  return names;
}

async function importHealthStream(db: CoachDB, file: File, zipped: boolean, onProgress?: (f: number) => void): Promise<ImportResult> {
  const since = new Date();
  since.setFullYear(since.getFullYear() - 1);
  const parser = new HealthParser(since.toISOString().slice(0, 10));
  const dec = new TextDecoder();
  let found = !zipped;
  const unzip = new Unzip((f) => {
    if (!/(^|\/)export\.xml$/.test(f.name)) return;
    found = true;
    f.ondata = (err, chunk, final) => {
      if (err) throw err;
      parser.push(dec.decode(chunk, { stream: !final }));
    };
    f.start();
  });
  unzip.register(UnzipInflate);
  const reader = file.stream().getReader();
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.length;
    if (zipped) unzip.push(value); else parser.push(dec.decode(value, { stream: true }));
    onProgress?.(read / file.size);
    await new Promise((r) => setTimeout(r)); // let the progress bar paint
  }
  if (zipped) unzip.push(new Uint8Array(0), true);
  if (!found) throw new Error('No export.xml in this zip. Pick the export.zip that Health made.');
  const days = parser.finish();
  for (const [day, values] of days) await saveBodyDay(db, day, values, 'import');
  return { days: days.size, workouts: 0, sets: 0, skipped: 0, files: [file.name] };
}
