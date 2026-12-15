import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, SINGLETON } from '../db/db';
import { getSettings, updateSettings } from '../db/queries';
import { decide, FOUR_WEEKS, loadCoachData, mondayIso, reviewsDue } from '../coach/changes';
import { allSuggestions, type Suggestion } from '../coach/triggers';
import { claudeWeeklyReview, ruleWeeklyReview, type WeeklyReview } from '../coach/claude';
import { generatePlan, type GeneratedPlan } from '../coach/generate';
import type { GoalProfile } from '../db/types';

interface Props {
  onEditGoals: (profile: GoalProfile) => void;
  onReplan: (plan: GeneratedPlan, reason: string) => void;
}

/** The 4-week goal check, the block-end re-plan and the weekly check, shown on Today when due. */
export default function Reviews({ onEditGoals, onReplan }: Props) {
  const due = useLiveQuery(async () => ({
    ...(await reviewsDue(db)),
    profile: await db.goalProfile.get(SINGLETON),
    hasSessions: (await db.sessions.filter((s) => !!s.finishedAt).count()) > 0,
  }));
  if (!due?.profile) return null;
  const profile = due.profile;

  return (
    <>
      {due.goalCheck && (
        <section className="card suggestion" aria-label="Goal check">
          <h2>Have your goals changed?</h2>
          <p className="small">It has been 4 weeks. Your monthly best sets are under Progress.</p>
          <div className="log-row">
            <button className="primary compact" onClick={() => onEditGoals(profile)}>Yes, update</button>
            <button className="secondary" onClick={() => db.goalProfile.put(
              { ...profile, nextReviewAt: new Date(Date.now() + FOUR_WEEKS).toISOString() }, SINGLETON)}>No</button>
          </div>
        </section>
      )}
      {!due.goalCheck && due.blockEnd && (
        <section className="card suggestion" aria-label="Block end">
          <h2>Training block done</h2>
          <p className="small">You've run this plan for 10 weeks. See a fresh plan built from your answers next to it.</p>
          <button className="primary compact wide-btn" onClick={() => onReplan(generatePlan(profile), 'Your 10-week training block is done.')}>
            See the new plan
          </button>
        </section>
      )}
      {due.weeklyCheck && due.hasSessions && <WeeklyCheck />}
    </>
  );
}

function WeeklyCheck() {
  const week = mondayIso(new Date());
  const cacheKey = `weekly-review:${week}`;
  const [review, setReview] = useState<WeeklyReview | undefined>(() => {
    try { return JSON.parse(localStorage.getItem(cacheKey) ?? '') as WeeklyReview; } catch { return undefined; }
  });
  const [decided, setDecided] = useState<string[]>([]);
  const [note, setNote] = useState<string>();

  useEffect(() => {
    if (review) return;
    let cancelled = false;
    (async () => {
      const data = await loadCoachData(db);
      const rules = allSuggestions(data, await db.planChanges.toArray());
      const { anthropicApiKey } = await getSettings(db);
      let result = ruleWeeklyReview(data, rules);
      if (anthropicApiKey && navigator.onLine) {
        try { result = await claudeWeeklyReview(anthropicApiKey, data, rules); }
        catch { setNote("Couldn't reach Claude, so this is the built-in check."); }
      }
      if (cancelled) return;
      localStorage.setItem(cacheKey, JSON.stringify(result));
      setReview(result);
    })();
    return () => { cancelled = true; };
  }, [review, cacheKey]);

  const choose = async (s: Suggestion, accept: boolean) => {
    await decide(db, s, accept);
    setDecided((d) => [...d, s.trigger]);
  };

  return (
    <section className="card suggestion" aria-label="Weekly check">
      <h2>Weekly check</h2>
      {!review ? <p className="muted small">Looking at last week…</p> : (
        <>
          <p className="small">{review.summary}</p>
          {review.byClaude && <p className="by-claude">Written by Claude</p>}
          {note && <p className="muted small">{note}</p>}
          {review.suggestions.filter((s) => !decided.includes(s.trigger)).map((s) => (
            <div key={s.trigger} className="review-item">
              <p className="small"><strong>{s.trigger}.</strong> {s.proposal}</p>
              <div className="log-row">
                <button className="primary compact" onClick={() => choose(s, true)}>{s.action.type === 'none' ? 'Got it' : 'Accept'}</button>
                <button className="secondary" onClick={() => choose(s, false)}>Skip</button>
              </div>
            </div>
          ))}
          <button className="secondary wide" onClick={() => updateSettings(db, { lastWeeklyCheck: week })}>Done</button>
        </>
      )}
    </section>
  );
}
