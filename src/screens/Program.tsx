import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { activeDays } from '../db/queries';
import BlockList from './BlockList';

export default function ProgramScreen() {
  const days = useLiveQuery(() => activeDays(db));
  if (!days) return null;
  return (
    <>
      <p className="muted small">Days rotate in this order, whatever the weekday. Editing arrives in Milestone 4.</p>
      {days.map((d) => (
        <section key={d.id} className="card">
          <h2>{d.order + 1}. {d.name}</h2>
          <BlockList blocks={d.blocks} />
        </section>
      ))}
    </>
  );
}
