import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, SINGLETON } from './db/db';
import Today from './screens/Today';
import ProgramScreen from './screens/Program';
import SettingsScreen from './screens/Settings';
import Workout from './screens/Workout';
import Finish from './screens/Finish';
import History from './screens/History';
import Progress from './screens/Progress';
import Body from './screens/Body';
import Coach from './screens/Coach';
import Onboarding from './screens/Onboarding';
import PlanCompare from './screens/PlanCompare';
import AfterWorkout from './screens/AfterWorkout';
import { loadCoachData } from './coach/changes';
import { afterWorkoutNote, type Suggestion } from './coach/triggers';
import type { GoalProfile } from './db/types';
import type { GeneratedPlan } from './coach/generate';
import { getSettings } from './db/queries';
import { useTheme } from './theme';
import { ProfileSwitcher } from './screens/People';
import { lastSync } from './data/healthSync';

type Tab = 'today' | 'history' | 'body' | 'coach' | 'progress' | 'program' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'history', label: 'History' },
  { id: 'body', label: 'Body' },
  { id: 'coach', label: 'Coach' },
  { id: 'progress', label: 'Progress' },
  { id: 'program', label: 'Program' },
];

type Overlay =
  | { kind: 'onboarding'; initial: GoalProfile }
  | { kind: 'compare'; plan: GeneratedPlan; reason: string }
  | { kind: 'note'; suggestion: Suggestion };

export default function App() {
  const [tab, setTab] = useState<Tab>(lastSync.message ? 'body' : 'today');
  const [workout, setWorkout] = useState<{ id: string; screen: 'log' | 'finish' }>();
  const [overlay, setOverlay] = useState<Overlay>();
  const [firstRun, setFirstRun] = useState<'unknown' | 'active' | 'done'>('unknown');
  const profile = useLiveQuery(async () => ({ value: await db.goalProfile.get(SINGLETON) }));
  useTheme(useLiveQuery(() => getSettings(db))?.theme);
  const title = tab === 'settings' ? 'Settings' : TABS.find((t) => t.id === tab)!.label;
  const close = () => setOverlay(undefined);

  if (!profile) return null;
  // First run: hold the questions open until the user finishes them, even after the profile is saved.
  if (!profile.value && firstRun === 'unknown') setFirstRun('active');
  if (firstRun === 'active') return <div className="app"><Onboarding onDone={() => setFirstRun('done')} /></div>;
  if (!profile.value) return null;
  if (overlay?.kind === 'onboarding') return <div className="app"><Onboarding initial={overlay.initial} onDone={close} /></div>;
  if (overlay?.kind === 'compare') return <div className="app"><PlanCompare plan={overlay.plan} reason={overlay.reason} onDone={close} /></div>;

  if (workout) {
    const closeWorkout = () => setWorkout(undefined);
    const saved = async () => {
      const sessionId = workout.id;
      closeWorkout();
      setTab('history');
      const note = afterWorkoutNote(await loadCoachData(db), sessionId, await db.planChanges.toArray());
      if (note) setOverlay({ kind: 'note', suggestion: note });
    };
    return (
      <div className="app">
        {workout.screen === 'log'
          ? <Workout sessionId={workout.id} onExit={closeWorkout} onFinish={() => setWorkout({ id: workout.id, screen: 'finish' })} />
          : <Finish sessionId={workout.id} onBack={() => setWorkout({ id: workout.id, screen: 'log' })} onSaved={saved} />}
      </div>
    );
  }

  const editGoals = (initial: GoalProfile) => setOverlay({ kind: 'onboarding', initial });
  return (
    <div className="app">
      <header className="topbar">
        <h1>{title}</h1>
        <ProfileSwitcher />
        <button className="icon-btn" aria-label="Settings" onClick={() => setTab('settings')}>⚙︎</button>
      </header>
      <main className="content">
        {tab === 'today' && <Today onOpenWorkout={(id) => setWorkout({ id, screen: 'log' })}
          onEditGoals={editGoals} onReplan={(plan, reason) => setOverlay({ kind: 'compare', plan, reason })} />}
        {tab === 'history' && <History />}
        {tab === 'body' && <Body />}
        {tab === 'coach' && <Coach onSettings={() => setTab('settings')} />}
        {tab === 'progress' && <Progress />}
        {tab === 'program' && <ProgramScreen />}
        {tab === 'settings' && <SettingsScreen onEditGoals={() => editGoals(profile.value!)} />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </nav>
      {overlay?.kind === 'note' && <AfterWorkout suggestion={overlay.suggestion} onDone={close} />}
    </div>
  );
}
