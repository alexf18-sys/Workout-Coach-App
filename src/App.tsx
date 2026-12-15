import { useState } from 'react';
import Today from './screens/Today';
import ProgramScreen from './screens/Program';
import SettingsScreen from './screens/Settings';
import Placeholder from './screens/Placeholder';
import Workout from './screens/Workout';

type Tab = 'today' | 'history' | 'progress' | 'program' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'history', label: 'History' },
  { id: 'progress', label: 'Progress' },
  { id: 'program', label: 'Program' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [workoutId, setWorkoutId] = useState<string>();
  const title = tab === 'settings' ? 'Settings' : TABS.find((t) => t.id === tab)!.label;

  if (workoutId) {
    return <div className="app"><Workout sessionId={workoutId} onExit={() => setWorkoutId(undefined)} /></div>;
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>{title}</h1>
        <button className="icon-btn" aria-label="Settings" onClick={() => setTab('settings')}>⚙︎</button>
      </header>
      <main className="content">
        {tab === 'today' && <Today onOpenWorkout={setWorkoutId} />}
        {tab === 'history' && <Placeholder text="Past sessions will show here once logging is built (Milestone 3)." />}
        {tab === 'progress' && <Placeholder text="Charts and bests arrive in Milestone 7." />}
        {tab === 'program' && <ProgramScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === tab ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </nav>
    </div>
  );
}
