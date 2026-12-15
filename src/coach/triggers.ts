import type { Day, Exercise, GoalProfile, Muscle, PlanAction, PlanChange, Session, SetLog } from '../db/types';
import { alternative, catalogEntry, type Area } from './catalog';
import { isStalled, weekStart, weeklySetsPerMuscle, working, type SessionSets } from './progression';

export interface Suggestion {
  kind: PlanChange['kind'];
  trigger: string;
  proposal: string;
  action: PlanAction;
}

/** Everything the triggers look at, loaded once. Sessions are finished ones, newest first. */
export interface CoachData {
  days: Day[];
  sessions: Session[];
  sets: SetLog[];
  exercises: Exercise[];
  profile?: GoalProfile;
  now: Date;
}

const DAY_MS = 24 * 3600 * 1000;
const planned = (days: Day[]) => days.flatMap((d) => d.blocks.flatMap((b) => b.items));
const plannedMovements = (days: Day[]) => [...new Set(planned(days).map((i) => i.movement))];

function movementOf(data: CoachData, exerciseId: string): string | undefined {
  return data.exercises.find((e) => e.id === exerciseId)?.movement;
}

/** Working sets of a movement (all gym versions) per session, newest session first. */
function historyOf(data: CoachData, movement: string): SessionSets[] {
  return data.sessions
    .map((s) => working(data.sets).filter((x) => x.sessionId === s.id && movementOf(data, x.exerciseId) === movement))
    .filter((x) => x.length > 0);
}

function swapTo(movement: string, opts: { avoid?: Area[]; unilateral?: boolean }, data: CoachData) {
  const gear = data.profile ? ['bodyweight' as const, ...data.profile.equipment] : undefined;
  return alternative(movement, { ...opts, exclude: plannedMovements(data.days), gear });
}

/** No progress on an exercise for 3 sessions: a different rep range. */
export function stallTriggers(data: CoachData): Suggestion[] {
  return plannedMovements(data.days).flatMap((m) => {
    if (!isStalled(historyOf(data, m))) return [];
    const item = planned(data.days).find((i) => i.movement === m)!;
    const [repMin, repMax] = item.repMax <= 8 ? [8, 12] : [5, 8];
    return [{ kind: 'weekly' as const, trigger: `No progress on ${m} for 3 sessions`,
      proposal: `Change ${m} to ${repMin}–${repMax} reps for a fresh stimulus.`, action: { type: 'set-reps' as const, movement: m, repMin, repMax } }];
  });
}

/** An exercise skipped in the last 2 sessions of its day: a replacement. */
export function skipTriggers(data: CoachData): Suggestion[] {
  return data.days.flatMap((day) => {
    const recent = data.sessions.filter((s) => s.dayId === day.id).slice(0, 2);
    if (recent.length < 2) return [];
    const done = (s: Session) => new Set(working(data.sets).filter((x) => x.sessionId === s.id).map((x) => movementOf(data, x.exerciseId)));
    const doneSets = recent.map(done);
    if (doneSets.some((d) => d.size === 0)) return [];
    return day.blocks.flatMap((b) => b.items).flatMap((i) => {
      if (doneSets.some((d) => d.has(i.movement))) return [];
      const alt = swapTo(i.movement, {}, data);
      return alt ? [{ kind: 'weekly' as const, trigger: `${i.movement} skipped in the last 2 ${day.name} sessions`,
        proposal: `Replace ${i.movement} with ${alt.movement}.`, action: { type: 'swap' as const, movement: i.movement, to: alt.movement } }] : [];
    });
  });
}

const PAIN = /\b(pain|painful|hurt|hurts|tweak|tweaked|sharp|ache|aching|pinch)/i;

/** A pain note: a swap that spares that area, and a prompt to see a clinician if it repeats. */
export function painTriggers(data: CoachData, since = new Date(data.now.getTime() - 28 * DAY_MS)): Suggestion[] {
  const notes = data.sets.filter((s) => s.note && PAIN.test(s.note) && new Date(s.loggedAt) >= since);
  const byMovement = new Map<string, SetLog[]>();
  for (const s of notes) {
    const m = movementOf(data, s.exerciseId);
    if (m) byMovement.set(m, [...(byMovement.get(m) ?? []), s]);
  }
  return [...byMovement].flatMap(([m, list]) => {
    const repeats = new Set(list.map((s) => s.sessionId)).size >= 2;
    const clinician = repeats ? ' It has come up more than once: please get it checked by a doctor or physio.' : '';
    const alt = swapTo(m, { avoid: catalogEntry(m)?.stresses ?? [] }, data);
    return [{
      kind: 'after-workout' as const, trigger: `Pain noted on ${m}: "${list.at(-1)!.note}"`,
      proposal: alt ? `Swap ${m} for ${alt.movement}, which spares that area.${clinician}` : `Go lighter or skip ${m} until it settles.${clinician}`,
      action: alt ? { type: 'swap' as const, movement: m, to: alt.movement } : { type: 'none' as const },
    }];
  });
}

/** Sessions running more than 10 minutes over the target: trim the lowest-priority set. */
export function longSessionTriggers(data: CoachData): Suggestion[] {
  if (!data.profile) return [];
  const limit = data.profile.minutesPerSession + 10;
  const minutes = (s: Session) => (Date.parse(s.finishedAt!) - Date.parse(s.startedAt)) / 60000;
  const recent = data.sessions.slice(0, 2);
  if (recent.length < 2 || !recent.every((s) => minutes(s) > limit)) return [];
  const day = data.days.find((d) => d.id === recent[0].dayId);
  const last = day?.blocks.at(-1)?.items.filter((i) => i.sets > 1).at(-1);
  if (!last) return [];
  return [{ kind: 'weekly', trigger: `Last 2 sessions ran over ${limit} minutes`,
    proposal: `Drop one set of ${last.movement} to bring ${day!.name} back toward ${data.profile.minutesPerSession} minutes.`,
    action: { type: 'remove-set', movement: last.movement } }];
}

/** A muscle under 10 weekly sets for 2 weeks: an added set where it fits. */
export function lowVolumeTriggers(data: CoachData): Suggestion[] {
  const thisWeek = weekStart(data.now).getTime();
  const weeks = [1, 2].map((n) => {
    const from = thisWeek - n * 7 * DAY_MS, to = from + 7 * DAY_MS;
    const sets = data.sets.filter((s) => { const t = Date.parse(s.loggedAt); return t >= from && t < to; });
    return sets.length ? weeklySetsPerMuscle(sets, data.exercises) : undefined;
  });
  if (weeks.some((w) => !w)) return [];
  const trained = new Set(planned(data.days).flatMap((i) => catalogOrExercise(data, i.movement)));
  return [...trained].flatMap((m) => {
    if (!weeks.every((w) => (w![m] ?? 0) < 10)) return [];
    const item = planned(data.days).find((i) => catalogOrExercise(data, i.movement).includes(m));
    return item ? [{ kind: 'weekly' as const, trigger: `${m} under 10 sets a week for 2 weeks`,
      proposal: `Add a set of ${item.movement}.`, action: { type: 'add-set' as const, movement: item.movement } }] : [];
  });
}

function catalogOrExercise(data: CoachData, movement: string): Muscle[] {
  return data.exercises.find((e) => e.movement === movement)?.primaryMuscles ?? catalogEntry(movement)?.primary ?? [];
}

/** Repeated weaker-side notes on the same exercise: a single-arm or single-leg version. */
export function weakerSideTriggers(data: CoachData): Suggestion[] {
  const recent = new Set(data.sessions.slice(0, 3).map((s) => s.id));
  const counts = new Map<string, number>();
  for (const s of data.sets) {
    if (!recent.has(s.sessionId) || !/(left|right) side failed first/i.test(s.note ?? '')) continue;
    const m = movementOf(data, s.exerciseId);
    if (m) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 2).flatMap(([m]) => {
    if (catalogEntry(m)?.unilateral) return [];
    const alt = swapTo(m, { unilateral: true }, data);
    return alt ? [{ kind: 'weekly' as const, trigger: `One side keeps failing first on ${m}`,
      proposal: `Switch to ${alt.movement} so each side works on its own.`, action: { type: 'swap' as const, movement: m, to: alt.movement } }] : [];
  });
}

/** All rule-based suggestions, minus any decided in the last 14 days. */
export function allSuggestions(data: CoachData, decided: PlanChange[]): Suggestion[] {
  const recent = new Set(decided.filter((c) => c.decidedAt && data.now.getTime() - Date.parse(c.decidedAt) < 14 * DAY_MS).map((c) => c.trigger));
  return [...painTriggers(data), ...stallTriggers(data), ...skipTriggers(data), ...weakerSideTriggers(data),
    ...longSessionTriggers(data), ...lowVolumeTriggers(data)].filter((s) => !recent.has(s.trigger));
}

/** At most one note after a workout, about something that happened in that session. */
export function afterWorkoutNote(data: CoachData, sessionId: string, decided: PlanChange[]): Suggestion | undefined {
  const session = data.sessions.find((s) => s.id === sessionId);
  if (!session) return undefined;
  const pain = painTriggers(data, new Date(session.startedAt)).filter((s) =>
    data.sets.some((x) => x.sessionId === sessionId && x.note && s.trigger.includes(x.note)));
  const inSession = new Set(data.sets.filter((x) => x.sessionId === sessionId).map((x) => movementOf(data, x.exerciseId)));
  const stalled = stallTriggers(data).filter((s) => s.action.type === 'set-reps' && inSession.has(s.action.movement));
  const recent = new Set(decided.map((c) => c.trigger));
  const pick = [...pain, ...stalled, ...longSessionTriggers(data)].find((s) => !recent.has(s.trigger));
  return pick && { ...pick, kind: 'after-workout' };
}
