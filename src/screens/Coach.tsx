import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { activeDays, getSettings } from '../db/queries';
import type { CoachMessage } from '../db/types';
import { acceptChanges, askCoach, coachContext } from '../coach/chat';

const QUESTIONS = [
  'How did my last workout go?',
  'Should I add weight anywhere next session?',
  'Am I losing fat or just weight?',
  'What should I focus on this week?',
  'Is my protein and sleep good enough?',
];

/** Claude answers questions about the lifter's own workouts, body log and plan. */
export default function Coach({ onSettings }: { onSettings: () => void }) {
  const data = useLiveQuery(async () => ({
    messages: await db.coachMessages.orderBy('at').toArray(),
    settings: await getSettings(db),
  }));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [context, setContext] = useState<string>();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { void coachContext(db).then(setContext); }, [data?.messages.length]);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [data?.messages.length, busy]);
  if (!data) return null;
  const { messages, settings } = data;
  const key = settings.anthropicApiKey;

  const ask = async (q: string) => {
    q = q.trim();
    if (!q || busy || !key) return;
    setError('');
    setText('');
    setBusy(true);
    const history = messages;
    await db.coachMessages.add({ id: crypto.randomUUID(), at: new Date().toISOString(), role: 'user', text: q });
    try {
      const ctx = await coachContext(db);
      const plan = [...new Set((await activeDays(db)).flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.movement))))];
      const a = await askCoach(key, ctx, history, q, settings.unit, plan);
      await db.coachMessages.add({ id: crypto.randomUUID(), at: new Date().toISOString(), role: 'coach', text: a.text,
        changes: a.changes.length ? a.changes : undefined });
    } catch (e) {
      setError(`Couldn't reach Claude${e instanceof Error && e.message ? ` (${e.message})` : ''}. Check your connection and API key, then try again.`);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(text); };

  return (
    <>
      <section className="card chat">
        <div className="card-head">
          <h2>Ask your coach</h2>
          {messages.length > 0 && <button className="link" onClick={() => db.coachMessages.clear()}>New chat</button>}
        </div>
        <p className="muted small">Claude reads your workouts, plan and body log and answers with your numbers. Coaching tips, not medical advice.</p>
        {!key ? (
          <>
            <p className="small">The coach chat uses your own Anthropic API key. Add one in Settings to start.</p>
            <button className="secondary wide" onClick={onSettings}>Open Settings</button>
          </>
        ) : (
          <>
            <div className="msgs" aria-live="polite">
              {messages.map((m) => <Message key={m.id} m={m} />)}
              {busy && <p className="muted small">Your coach is thinking…</p>}
              {error && <p className="warn small" role="alert">{error}</p>}
              <div ref={end} />
            </div>
            {messages.length === 0 && (
              <div className="quick-chips">
                {QUESTIONS.map((q) => <button key={q} onClick={() => void ask(q)} disabled={busy}>{q}</button>)}
              </div>
            )}
            <form className="chat-input" onSubmit={submit}>
              <textarea aria-label="Message your coach" rows={2} value={text} placeholder="Ask your coach"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(text); } }} />
              <button className="primary compact" type="submit" disabled={busy || !text.trim()}>Send</button>
            </form>
          </>
        )}
      </section>
      <section className="card">
        <h2>What Claude sees</h2>
        <p className="muted small">Sent to Anthropic with each question you ask, straight from this phone, and not otherwise.</p>
        <details>
          <summary>Show the exact data</summary>
          <pre className="context">{context ?? 'Loading…'}</pre>
        </details>
      </section>
    </>
  );
}

function Message({ m }: { m: CoachMessage }) {
  if (m.role === 'user') return <p className="msg user">{m.text}</p>;
  const paras = m.text.split(/\n{2,}/);
  return (
    <div className="msg coach">
      {paras.map((p, i) => {
        const lines = p.split('\n');
        return lines.every((l) => /^\s*[-•*] /.test(l))
          ? <ul key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^\s*[-•*] /, '')}</li>)}</ul>
          : <p key={i}>{p}</p>;
      })}
      {m.changes && (
        <div className="proposal">
          <h3>New weights for next session</h3>
          {m.changes.map((c) => (
            <div key={c.movement} className="proposal-row">
              <b>{c.movement}</b><span>{c.weight} {c.unit}</span>
              <small className="muted">{c.reason}</small>
            </div>
          ))}
          {m.decided ? <p className="muted small">{m.decided === 'accepted' ? 'Accepted. Your next session starts at these weights.' : 'Skipped.'}</p> : (
            <div className="editor-buttons two">
              <button className="primary compact" onClick={() => void acceptChanges(db, m.id)}>Accept</button>
              <button className="secondary" onClick={() => void db.coachMessages.update(m.id, { decided: 'skipped' })}>Skip</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
