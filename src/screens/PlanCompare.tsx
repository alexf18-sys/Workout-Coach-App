import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { activeDays } from '../db/queries';
import type { GeneratedPlan } from '../coach/generate';
import { adoptPlan } from '../coach/changes';
import BlockList from './BlockList';

/** The proposed plan next to the current one; nothing changes until the user picks. */
export default function PlanCompare({ plan, reason, onDone }: { plan: GeneratedPlan; reason: string; onDone: () => void }) {
  const current = useLiveQuery(() => activeDays(db));
  if (!current) return null;

  async function decide(accept: boolean) {
    if (accept) await adoptPlan(db, plan, `Plan from ${new Date().toLocaleDateString()}`);
    const now = new Date().toISOString();
    await db.planChanges.add({
      id: crypto.randomUUID(), createdAt: now, decidedAt: now, kind: 'block-end', trigger: reason,
      proposal: `New ${plan.days.length}-day plan: ${plan.days.map((d) => d.name).join(', ')}`,
      status: accept ? 'accepted' : 'skipped',
    });
    onDone();
  }

  return (
    <div className="workout">
      <header className="topbar"><h1>New plan</h1></header>
      <div className="workout-body" tabIndex={0} aria-label="Proposed and current plans">
        <p className="muted small">{reason} Here is a plan built from your answers, next to your current one. Your history stays either way.</p>
        <div className="compare">
          <div>
            <h2>Proposed</h2>
            {plan.days.map((d) => <section key={d.name} className="card"><h3>{d.name}</h3><BlockList blocks={d.blocks} /></section>)}
          </div>
          <div>
            <h2>Current</h2>
            {current.map((d) => <section key={d.id} className="card"><h3>{d.name}</h3><BlockList blocks={d.blocks} /></section>)}
          </div>
        </div>
      </div>
      <div className="finish-bar">
        <button className="secondary" onClick={() => decide(false)}>Keep current</button>
        <button className="primary compact" onClick={() => decide(true)}>Use new plan</button>
      </div>
    </div>
  );
}
