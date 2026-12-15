import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod/v4';
import type { PlanAction } from '../db/types';
import { CATALOG } from './catalog';
import type { CoachData, Suggestion } from './triggers';
import { bestSet, weekStart, weeklySetsPerMuscle, working } from './progression';

export const COACH_MODEL = 'claude-opus-5-5';

const Review = z.object({
  summary: z.string(),
  suggestions: z.array(z.object({
    trigger: z.string(),
    proposal: z.string(),
    action: z.object({
      type: z.enum(['swap', 'set-reps', 'add-set', 'remove-set', 'easy-week', 'none']),
      movement: z.string().nullable(),
      to: z.string().nullable(),
      repMin: z.number().int().nullable(),
      repMax: z.number().int().nullable(),
    }),
  })),
});
export type ReviewOutput = z.infer<typeof Review>;

export interface WeeklyReview { summary: string; suggestions: Suggestion[]; byClaude: boolean }

const SYSTEM = `You are the strength coach inside a personal workout-logging app. Once a week you review the lifter's
training and write a short check-in.

Write "summary" as 2-4 plain sentences addressed to the lifter: what went well, what stood out, and what to focus on
this week. Use their numbers. No greetings, no emoji, no medical diagnosis.

Then give 0-3 "suggestions", each a concrete change to the plan with the reason ("trigger") and the change in plain
words ("proposal"). The app's rule engine has already found some candidate suggestions; prefer those, and add your own
only when the data clearly supports it. Fewer is better than weak ones. Each needs an "action" the app can apply:
- swap: replace "movement" with "to" everywhere. "to" must come from the exercise catalog and must not load an area the
  lifter avoids.
- set-reps: change "movement" to repMin-repMax.
- add-set / remove-set: one more or one fewer set of "movement".
- easy-week: same weights, half the sets for 7 days.
- none: advice with no plan change (for example, after repeated pain, see a doctor or physio).
"movement" must be an exercise in the current plan. Set fields an action doesn't use to null.`;

/** Plain-text snapshot of the last two weeks for the prompt. */
export function describeTraining(data: CoachData): string {
  const since = weekStart(data.now).getTime() - 7 * 24 * 3600 * 1000;
  const recent = data.sessions.filter((s) => Date.parse(s.startedAt) >= since);
  const name = (id: string) => data.exercises.find((e) => e.id === id)?.name ?? id;
  const lines: string[] = [];
  if (data.profile) {
    const p = data.profile;
    lines.push(`Goals (ranked): ${p.goals.join(', ')}${p.sport ? ` (sport: ${p.sport})` : ''}. Experience: ${p.experience}.`,
      `${p.daysPerWeek} days a week, ${p.minutesPerSession} min. Equipment: ${['bodyweight', ...p.equipment].join(', ')}.`,
      `Avoid: ${p.avoid.map((a) => a.area + (a.note ? ` (${a.note})` : '')).join(', ') || 'nothing'}. Dislikes: ${p.dislikes.join(', ') || 'none'}.`);
  }
  lines.push('', 'Current plan:');
  for (const d of data.days) {
    lines.push(`${d.name}: ${d.blocks.map((b) => `${b.letter} ${b.items.map((i) => `${i.movement} ${i.sets}x${i.repMin}-${i.repMax}`).join(' + ')}`).join('; ')}`);
  }
  lines.push('', `Sessions in the last two weeks: ${recent.length}`);
  for (const s of recent) {
    const sets = working(data.sets.filter((x) => x.sessionId === s.id));
    const byEx = new Map<string, typeof sets>();
    for (const x of sets) byEx.set(x.exerciseId, [...(byEx.get(x.exerciseId) ?? []), x]);
    const minutes = s.finishedAt ? Math.round((Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 60000) : '?';
    lines.push(`${s.startedAt.slice(0, 10)} ${s.title ?? data.days.find((d) => d.id === s.dayId)?.name ?? ''} (${minutes} min): ` +
      [...byEx].map(([id, xs]) => `${name(id)} ${xs.map((x) => `${x.weight}x${x.reps}@${x.rir}RIR${x.note ? ` "${x.note}"` : ''}`).join(', ')}`).join('; '));
  }
  const week = data.sets.filter((s) => Date.parse(s.loggedAt) >= since + 7 * 24 * 3600 * 1000);
  lines.push('', `Working sets per muscle this week: ${JSON.stringify(weeklySetsPerMuscle(week, data.exercises))}`);
  const bests = data.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.movement)));
  lines.push(`Best recent sets: ${[...new Set(bests)].map((m) => {
    const b = bestSet(data.sets.filter((s) => data.exercises.find((e) => e.id === s.exerciseId)?.movement === m));
    return b ? `${m} ${b.weight}x${b.reps}` : null;
  }).filter(Boolean).join(', ')}`);
  return lines.join('\n');
}

/** Turns Claude's action into one the app can apply, or `none` when it doesn't fit the plan. */
export function toAction(a: ReviewOutput['suggestions'][number]['action'], data: CoachData): PlanAction {
  const inPlan = (m: string | null): m is string => !!m && data.days.some((d) => d.blocks.some((b) => b.items.some((i) => i.movement === m)));
  const known = (m: string | null): m is string => !!m && (CATALOG.some((c) => c.movement === m) || data.exercises.some((e) => e.movement === m));
  const avoided = (m: string) => (CATALOG.find((c) => c.movement === m)?.stresses ?? [])
    .some((s) => data.profile?.avoid.some((x) => x.area === s));
  switch (a.type) {
    case 'swap': return inPlan(a.movement) && known(a.to) && !avoided(a.to) ? { type: 'swap', movement: a.movement, to: a.to } : { type: 'none' };
    case 'set-reps': return inPlan(a.movement) && a.repMin && a.repMax && a.repMin >= 1 && a.repMin <= a.repMax && a.repMax <= 30
      ? { type: 'set-reps', movement: a.movement, repMin: a.repMin, repMax: a.repMax } : { type: 'none' };
    case 'add-set':
    case 'remove-set': return inPlan(a.movement) ? { type: a.type, movement: a.movement } : { type: 'none' };
    case 'easy-week': return { type: 'easy-week' };
    default: return { type: 'none' };
  }
}

/**
 * The weekly check written by Claude, called straight from the phone with the lifter's own key.
 * Throws on network or API errors; the caller falls back to the rule-based check.
 */
export async function claudeWeeklyReview(apiKey: string, data: CoachData, ruleSuggestions: Suggestion[]): Promise<WeeklyReview> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 120_000 });
  const catalog = CATALOG.map((c) => `${c.movement} (${c.pattern}, ${c.gear}${c.stresses.length ? `, loads ${c.stresses.join('/')}` : ''})`).join('; ');
  const response = await client.messages.parse({
    model: COACH_MODEL,
    max_tokens: 4000,
    output_config: { effort: 'medium', format: zodOutputFormat(Review) },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: `${describeTraining(data)}\n\nCandidate suggestions from the rule engine:\n${
        ruleSuggestions.map((s) => `- ${s.trigger}: ${s.proposal}`).join('\n') || '- none'}\n\nExercise catalog for swaps: ${catalog}`,
    }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new Error(`No review (${response.stop_reason})`);
  const out = response.parsed_output;
  return {
    summary: out.summary,
    suggestions: out.suggestions.slice(0, 3).map((s) => ({ kind: 'weekly', trigger: s.trigger, proposal: s.proposal, action: toAction(s.action, data) })),
    byClaude: true,
  };
}

/** Checks a key with a tiny request. */
export async function checkKey(apiKey: string): Promise<void> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  await client.messages.create({ model: COACH_MODEL, max_tokens: 16, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Reply with OK.' }] });
}

/** The rule-based weekly check, used without a key or when Claude can't be reached. */
export function ruleWeeklyReview(data: CoachData, suggestions: Suggestion[]): WeeklyReview {
  const since = weekStart(data.now).getTime() - 7 * 24 * 3600 * 1000;
  const lastWeek = data.sessions.filter((s) => { const t = Date.parse(s.startedAt); return t >= since && t < since + 7 * 24 * 3600 * 1000; });
  const sets = working(data.sets.filter((x) => lastWeek.some((s) => s.id === x.sessionId))).length;
  const target = data.profile?.daysPerWeek;
  return {
    summary: `Last week: ${lastWeek.length} session${lastWeek.length === 1 ? '' : 's'}${target ? ` of ${target} planned` : ''}, ${sets} working sets.` +
      (suggestions.length ? '' : ' Nothing needs changing this week.'),
    suggestions: suggestions.slice(0, 3),
    byClaude: false,
  };
}
