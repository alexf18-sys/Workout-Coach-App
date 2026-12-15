import type { Block } from '../db/types';

export default function BlockList({ blocks }: { blocks: Block[] }) {
  return (
    <ol className="blocks">
      {blocks.map((b) => (
        <li key={b.letter}>
          <span className="letter" data-l={b.letter}>{b.letter}</span>
          <div>
            {b.items.map((i) => (
              <div key={i.movement}>{i.movement} <span className="muted">{i.sets} × {i.repMin}–{i.repMax}</span></div>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}
