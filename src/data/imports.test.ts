import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { CoachDB } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { nextDay } from '../db/queries';
import { saveBodyDay } from '../body/body';
import { HealthParser } from './health';
import { bodyColumn, importCsv, importFile, parseCsv, toDay } from './imports';

let db: CoachDB;
beforeEach(async () => { db = new CoachDB(`test-${crypto.randomUUID()}`); await ensureSeeded(db); });
afterEach(async () => { await db.delete(); });

describe('CSV basics', () => {
  it('parses quotes, doubled quotes, CRLF and semicolons', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    expect(parseCsv('Date;Weight\n2026-12-01;80,5\n')).toEqual([['Date', 'Weight'], ['2026-12-01', '80,5']]);
  });
  it('reads common date formats as the written day', () => {
    expect(toDay('2026-12-01')).toBe('2026-12-01');
    expect(toDay('2026-12-01 07:15:00')).toBe('2026-12-01');
    expect(toDay('12/1/2026')).toBe('2026-12-01');
    expect(toDay('nope')).toBeUndefined();
  });
  it('matches columns by their words and converts units', () => {
    expect(bodyColumn('Weight (kg)')?.scale(80)).toBe(80);
    expect(bodyColumn('Weight')?.scale(176.37)).toBeCloseTo(80, 1);
    expect(bodyColumn('Goal Weight')).toBeUndefined();
    expect(bodyColumn('Body Fat %')?.field).toBe('bodyFatPct');
    expect(bodyColumn('Sleep (minutes)')?.scale(450)).toBe(7.5);
    expect(bodyColumn('Active Calories')?.field).toBe('activeKcal');
    expect(bodyColumn('Calories')?.field).toBe('kcalEaten');
    expect(bodyColumn('Protein (g)')?.field).toBe('proteinG');
  });
});

describe('daily CSV import', () => {
  it('adds up per-meal rows, keeps typed values, and fills the rest', async () => {
    await saveBodyDay(db, '2026-12-01', { weightKg: 79 }, 'typed');
    const r = await importCsv(db, [
      'Date,Meal,Calories,Protein (g),Weight (kg),Steps',
      '2026-12-01,Breakfast,500,40,80,',
      '2026-12-01,Lunch,700,"1,0",,9120',
      '2026-12-02,Dinner,800,50,79.5,11003',
      'bad,Dinner,1,1,1,1',
    ].join('\n'), 'lb');
    expect(r).toMatchObject({ days: 2, skipped: 1 });
    expect(await db.bodyLogs.get('2026-12-01')).toMatchObject({ weightKg: 79, kcalEaten: 1200, proteinG: 41, steps: 9120 });
    expect(await db.bodyLogs.get('2026-12-02')).toMatchObject({ weightKg: 79.5, steps: 11003 });
  });
  it('explains a file it cannot read', async () => {
    await expect(importCsv(db, 'Name,Color\nA,red', 'lb')).rejects.toThrow('No date column');
    await expect(importCsv(db, 'Date,Color\n2026-12-01,red', 'lb')).rejects.toThrow('No columns this app reads');
  });
});

const STRONG = [
  'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
  '2026-11-03 18:02:11,Push,1h 5m,Bench Press,1,135,8,0,0,,,',
  '2026-11-03 18:02:11,Push,1h 5m,Bench Press,2,145,6,0,0,felt good,,',
  '2026-11-03 18:02:11,Push,1h 5m,Cable Fly,1,30,12,0,0,,,',
  '2026-11-05 18:00:00,Legs,50m,Squat,1,185,5,0,0,,,',
].join('\n');

describe('workout CSV import (Strong, Hevy)', () => {
  it('adds finished workouts with their sets, matching exercises by name and adding new ones', async () => {
    const r = await importCsv(db, STRONG, 'lb');
    expect(r).toMatchObject({ workouts: 2, sets: 4 });
    const sessions = await db.sessions.orderBy('startedAt').toArray();
    expect(sessions.map((s) => s.title)).toEqual(['Push', 'Legs']);
    expect(Date.parse(sessions[0].finishedAt!) - Date.parse(sessions[0].startedAt)).toBe(65 * 60000);
    const bench = (await db.exercises.where('movement').equals('Bench press').first())!;
    const benchSets = await db.setLogs.where('exerciseId').equals(bench.id).sortBy('setIndex');
    expect(benchSets.map((s) => [s.weight, s.reps, s.setIndex, s.unit])).toEqual([[135, 8, 0, 'lb'], [145, 6, 1, 'lb']]);
    expect(benchSets[1].note).toBe('felt good');
    expect((await db.exercises.toArray()).filter((e) => e.name === 'Cable Fly')).toHaveLength(1);
  });
  it('skips days already logged, and never moves the program rotation', async () => {
    const before = (await nextDay(db))!.name;
    await importCsv(db, STRONG, 'lb');
    expect((await importCsv(db, STRONG, 'lb')).workouts).toBe(0);
    expect(await db.sessions.count()).toBe(2);
    expect((await nextDay(db))!.name).toBe(before);
  });
  it('reads Hevy columns and skips warm-ups', async () => {
    const r = await importCsv(db, [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps',
      '"Upper","6 Jan 2026, 18:00","6 Jan 2026, 19:00",,"Lat Pulldown",,,0,warmup,20,10',
      '"Upper","6 Jan 2026, 18:00","6 Jan 2026, 19:00",,"Lat Pulldown",,,1,normal,60,8',
    ].join('\n'), 'lb');
    expect(r).toMatchObject({ workouts: 1, sets: 1 });
    expect((await db.setLogs.toArray())[0]).toMatchObject({ weight: 60, unit: 'kg', reps: 8 });
  });
});

describe('Apple Health', () => {
  const rec = (type: string, value: string, start: string, end = start, unit = '', source = 'iPhone') =>
    `<Record type="${type}" sourceName="${source}" unit="${unit}" creationDate="${end}" startDate="${start}" endDate="${end}" value="${value}">\n <MetadataEntry key="x" value="y"/>\n</Record>\n`;
  const xml = [
    '<?xml version="1.0"?><HealthData>',
    rec('HKQuantityTypeIdentifierBodyMass', '181', '2026-12-01 07:10:00 -0500', undefined, 'lb'),
    rec('HKQuantityTypeIdentifierBodyMass', '183', '2026-12-01 20:00:00 -0500', undefined, 'lb'),
    rec('HKQuantityTypeIdentifierBodyFatPercentage', '0.18', '2026-12-01 07:10:00 -0500', undefined, '%'),
    rec('HKQuantityTypeIdentifierStepCount', '4000', '2026-12-01 09:00:00 -0500', undefined, 'count', 'iPhone'),
    rec('HKQuantityTypeIdentifierStepCount', '3000', '2026-12-01 12:00:00 -0500', undefined, 'count', 'iPhone'),
    rec('HKQuantityTypeIdentifierStepCount', '6500', '2026-12-01 09:00:00 -0500', undefined, 'count', 'Watch'),
    rec('HKCategoryTypeIdentifierSleepAnalysis', 'HKCategoryValueSleepAnalysisInBed', '2026-11-30 22:30:00 -0500', '2026-12-01 06:30:00 -0500'),
    rec('HKCategoryTypeIdentifierSleepAnalysis', 'HKCategoryValueSleepAnalysisAsleepCore', '2026-11-30 23:00:00 -0500', '2026-12-01 03:00:00 -0500'),
    rec('HKCategoryTypeIdentifierSleepAnalysis', 'HKCategoryValueSleepAnalysisAsleepREM', '2026-12-01 03:00:00 -0500', '2026-12-01 06:00:00 -0500'),
    rec('HKQuantityTypeIdentifierRestingHeartRate', '58', '2026-12-01 10:00:00 -0500', undefined, 'count/min'),
    rec('HKQuantityTypeIdentifierRestingHeartRate', '62', '2026-12-01 18:00:00 -0500', undefined, 'count/min'),
    rec('HKQuantityTypeIdentifierHeartRate', '120', '2026-12-01 18:00:00 -0500'),
    rec('HKQuantityTypeIdentifierBodyMass', '200', '2020-01-01 07:00:00 -0500', undefined, 'lb'),
    '</HealthData>',
  ].join('');

  it('keeps daily totals: first weigh-in, the larger step source, sleep on the morning it ends', () => {
    const p = new HealthParser('2025-12-15');
    for (let i = 0; i < xml.length; i += 37) p.push(xml.slice(i, i + 37)); // split mid-tag on purpose
    const days = p.finish();
    expect([...days.keys()]).toEqual(['2026-12-01']);
    const d = days.get('2026-12-01')!;
    expect(d.weightKg).toBeCloseTo(181 / 2.2046226, 1);
    expect(d).toMatchObject({ bodyFatPct: 18, steps: 7000, sleepH: 7, restingHr: 60 });
  });

  it('imports export.zip from the Health app', async () => {
    const zip = zipSync({ 'apple_health_export/export.xml': strToU8(xml), 'apple_health_export/export_cda.xml': strToU8('<x/>') });
    const file = new File([zip], 'export.zip');
    const r = await importFile(db, file, 'lb');
    expect(r.days).toBe(1);
    expect(await db.bodyLogs.get('2026-12-01')).toMatchObject({ steps: 7000, sleepH: 7 });
  });

  it('imports a zip of CSVs, like a MyFitnessPal export', async () => {
    const zip = zipSync({
      'Nutrition-Summary.csv': strToU8('Date,Meal,Calories,Protein (g)\n2026-12-01,Lunch,700,50\n'),
      'Measurement-Summary.csv': strToU8('Date,Weight\n2026-12-01,180\n'),
      'readme.txt': strToU8('hi'),
    });
    const r = await importFile(db, new File([zip], 'mfp.zip'), 'lb');
    expect(r.files.sort()).toEqual(['Measurement-Summary.csv', 'Nutrition-Summary.csv']);
    expect(await db.bodyLogs.get('2026-12-01')).toMatchObject({ kcalEaten: 700, proteinG: 50 });
  });
});
