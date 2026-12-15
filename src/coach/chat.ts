import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';
import type { CoachDB } from '../db/db';
import type { BodyLog, CoachMessage, Settings, Unit, WeightChange } from '../db/types';
import { activeDays, getSettings } from '../db/queries';
import { cmTo, dayKey, kgTo, lengthUnit, bodyFatFor } from '../body/body';
import { describeTraining, COACH_MODEL } from './claude';
import { loadCoachData } from './changes';
import { nextTarget, working, type SessionSets } from './progression';
import { setsInUnit, stepIn, toUnit } from './series';

/**
 * The coach chat: the lifter asks a question and Claude answers from their own data. It can propose
 * new working weights, which change the plan only when the lifter taps Accept.
 */

const Answer = z.object({
  reply: z.string(),
  weightChanges: z.array(z.object({ movement: z.string(), weight: z.number(), reason: z.string() })),
});

const SYSTEM = `You are the strength and recomposition coach inside a personal workout app. The lifter asks you questions;
answer from the data below, using their numbers. Be direct and practical: short paragraphs or a few "- " bullet points,
no headings, no emoji, no greetings. You give coaching tips, not medical advice: for pain, injury or illness, say to see a
doctor or physio.

When the question calls for it, propose new working weights in "weightChanges": one entry per exercise, with the
movement name exactly as it appears in the plan, the weight in the lifter's unit (rounded to the exercise's step), and a
one-line reason. The app shows them as a card the lifter can accept; never claim you've changed anything yourself.
Leave weightChanges empty unless a change is clearly supported by their logged sets.`;

/** Everything Claude sees, as plain text. Also shown to the lifter under "What Claude sees". */
export async function coachContext(db: CoachDB, now = new Date()): Promise<string> {
  const [data, settings, days, logs] = await Promise.all([loadCoachData(db, now), getSettings(db), activeDays(db), db.bodyLogs.toArray()]);
  const unit = settings.unit;
  const lines = [`Today: ${dayKey(now)}. Units: ${unit}.`, describeTraining(data), '', 'Next session targets (weight x reps, step):'];
  const exercises = data.exercises.map((e) => ({ ...e, increment: stepIn(e.increment, unit) }));
  for (const d of days) {
    for (const item of d.blocks.flatMap((b) => b.items)) {
      const ex = exercises.find((e) => e.movement === item.movement && !e.gymId) ?? exercises.find((e) => e.movement === item.movement);
      if (!ex) continue;
      const sessions = new Map<string, SessionSets>();
      for (const s of working(data.sets.filter((x) => x.exerciseId === ex.id))) sessions.set(s.sessionId, [...(sessions.get(s.sessionId) ?? []), s]);
      const history = [...sessions.values()].map((ss) => setsInUnit(ss, unit, ex.increment)).sort((a, b) => b[0].loggedAt.localeCompare(a[0].loggedAt));
      const c = item.coachWeight && { ...item.coachWeight, weight: toUnit(item.coachWeight.weight, item.coachWeight.unit, unit) };
      const t = nextTarget({ ...item, coachWeight: c }, ex, history);
      lines.push(`- ${d.name}: ${item.movement} ${t.weight ?? '?'} x ${t.reps} (step ${ex.increment})`);
    }
  }
  lines.push('', describeBody(logs, settings, now));
  return lines.join('\n');
}

export function describeBody(logs: BodyLog[], settings: Settings, now = new Date()): string {
  const u: Unit = settings.unit;
  const t = settings.body ?? {};
  const since = new Date(now);
  since.setDate(since.getDate() - 28);
  const recent = logs.filter((l) => l.date >= dayKey(since)).sort((a, b) => a.date.localeCompare(b.date));
  const goals = [
    t.goalWeightKg !== undefined && `goal weight ${kgTo(t.goalWeightKg, u)} ${u}`,
    t.goalWaistCm !== undefined && `goal waist ${cmTo(t.goalWaistCm, u)} ${lengthUnit(u)}`,
    t.proteinG && `protein ${t.proteinG} g/day`, t.steps && `${t.steps} steps/day`, t.sleepH && `sleep ${t.sleepH} h`,
    t.heightCm && `height ${cmTo(t.heightCm, u)} ${lengthUnit(u)}`, t.sex && `sex ${t.sex}`,
  ].filter(Boolean);
  const out = [`Body targets: ${goals.join(', ') || 'none set'}.`, `Body log, last 4 weeks (${recent.length} days):`];
  for (const l of recent) {
    const bf = bodyFatFor(l, t.sex, t.heightCm);
    out.push(`${l.date}: ${[
      l.weightKg !== undefined && `${kgTo(l.weightKg, u)} ${u}`, l.waistCm !== undefined && `waist ${cmTo(l.waistCm, u)}`,
      bf && `bf ${bf.pct}%${bf.estimated ? ' (est.)' : ''}`, l.sleepH !== undefined && `sleep ${l.sleepH}h`,
      l.steps !== undefined && `${l.steps} steps`, l.restingHr !== undefined && `RHR ${l.restingHr}`,
      l.proteinG !== undefined && `protein ${l.proteinG}g`, l.kcalEaten !== undefined && `${l.kcalEaten} kcal eaten`,
      l.activeKcal !== undefined && `${l.activeKcal} active kcal`,
    ].filter(Boolean).join(', ')}`);
  }
  return out.join('\n');
}

/** Earlier messages of this chat, as text (each question is sent as one request). */
function transcript(history: CoachMessage[]): string {
  return history.slice(-12).map((m) => `${m.role === 'user' ? 'Lifter' : 'Coach'}: ${m.text}`).join('\n\n');
}

/** Movement names that exist in the plan, matched without caring about case. */
export function cleanChanges(raw: { movement: string; weight: number; reason: string }[], planMovements: string[], unit: Unit): WeightChange[] {
  return raw.flatMap((c) => {
    const movement = planMovements.find((m) => m.toLowerCase() === c.movement.trim().toLowerCase());
    return movement && c.weight > 0 && c.weight < 2000 ? [{ movement, weight: c.weight, unit, reason: c.reason }] : [];
  }).slice(0, 8);
}

export async function askCoach(apiKey: string, context: string, history: CoachMessage[], question: string, unit: Unit, planMovements: string[]):
  Promise<{ text: string; changes: WeightChange[] }> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 120_000 });
  const earlier = transcript(history);
  const response = await client.messages.parse({
    model: COACH_MODEL,
    max_tokens: 6000,
    output_config: { effort: 'medium', format: zodOutputFormat(Answer) },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: `<data>\n${context}\n</data>\n\n${earlier ? `<earlier_chat>\n${earlier}\n</earlier_chat>\n\n` : ''}Question: ${question}`,
    }],
  });
  if (response.stop_reason === 'refusal') return { text: "I can't help with that one. Try asking about your training, weights or body data.", changes: [] };
  if (!response.parsed_output) throw new Error(`No answer (${response.stop_reason})`);
  return { text: response.parsed_output.reply, changes: cleanChanges(response.parsed_output.weightChanges, planMovements, unit) };
}

/** Accepting puts each weight on every planned use of that movement, for the next session. */
export async function acceptChanges(db: CoachDB, messageId: string, now = new Date()): Promise<void> {
  await db.transaction('rw', db.days, db.coachMessages, db.programs, async () => {
    const msg = await db.coachMessages.get(messageId);
    if (!msg?.changes || msg.decided) return;
    for (const d of await activeDays(db)) {
      const blocks = d.blocks.map((b) => ({ ...b, items: b.items.map((i) => {
        const c = msg.changes!.find((x) => x.movement === i.movement);
        return c ? { ...i, coachWeight: { weight: c.weight, unit: c.unit, at: now.toISOString() } } : i;
      }) }));
      await db.days.update(d.id, { blocks });
    }
    await db.coachMessages.update(messageId, { decided: 'accepted' });
  });
}
