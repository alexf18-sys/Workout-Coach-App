import { useEffect, useState } from 'react';
import { addSeconds, format, idle, isDone, pause, remainingMs, resume, type TimerState } from './timer';

interface Props {
  timer: TimerState;
  setTimer: (t: TimerState) => void;
  onDone: () => void;
}

/** Recomputes the countdown from the stored end time on every frame and when the app returns. */
export default function RestTimer({ timer, setTimer, onDone }: Props) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    let frame = 0;
    const loop = () => { tick(); frame = requestAnimationFrame(loop); };
    if (timer.status === 'running') frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
    };
  }, [timer]);

  useEffect(() => {
    if (isDone(timer, now)) { setTimer(idle); onDone(); }
  }, [timer, now, setTimer, onDone]);

  if (timer.status === 'idle') return <div className="timer idle muted">Rest starts when you log a set</div>;

  const ms = remainingMs(timer, now);
  return (
    <div className="timer" role="timer" aria-label="Rest timer">
      <div className="countdown">{format(ms)}</div>
      <div className="timer-buttons">
        {timer.status === 'running'
          ? <button onClick={() => setTimer(pause(timer, Date.now()))}>Pause</button>
          : <button onClick={() => setTimer(resume(timer, Date.now()))}>Resume</button>}
        <button onClick={() => setTimer(addSeconds(timer, 15, Date.now()))}>+15 s</button>
        <button onClick={() => setTimer(idle)}>Cancel</button>
      </div>
    </div>
  );
}
