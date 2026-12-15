# Workout coach app: build brief for Claude Code

Dec 13, 2026 · @Someone

## How to use this brief

Export this doc as Markdown, save it as `BRIEF.md` in an empty project folder, and paste the prompt below into Claude Code. Build one milestone at a time and test each one on a phone before moving on.

```text
Read BRIEF.md in this folder. It specifies a phone-first app for logging and coaching strength workouts.
Start with Milestone 1 only. Before writing any code, reply with the stack you will use, the folder structure, and any place where the brief is ambiguous.
Then build Milestone 1, run its tests, and stop. Tell me how to open it on my phone.
Treat every "must" in the brief as a hard requirement, and ask before changing one.
```

## What the app does

The app lets one lifter log each set in the gym with two or three taps, starts the rest timer on its own, and always shows what to do next. It runs on the lifter's phone, works offline, and needs no account.

What a user can do:

- Answer a short goals questionnaire on first use, get a program built around those answers, and follow it as a rotation of superset days (not tied to weekdays).
- Log a set: weight, reps, and reps left in reserve at the end of the set.
- Rest with a timer that starts automatically and never interrupts their music.
- See the next exercise, including a heads-up when an exercise's last set is coming.
- Get the next session's target weights from simple progression rules, plus regular check-ins that revisit goals and suggest changes to the exercises themselves.
- See history and progress charts, and export everything.

Out of scope for version 1: accounts and cloud sync, social features, nutrition tracking, wearables, and video.

## Platform and tech stack

Build it as an installable progressive web app with all data stored on the phone; no backend in version 1.

| Need | Choice |
| --- | --- |
| App shell | React + TypeScript, built with Vite |
| Install and offline | vite-plugin-pwa (service worker + manifest) |
| Storage | IndexedDB through Dexie |
| Charts | Recharts |
| Unit tests | Vitest |
| End-to-end tests | Playwright, phone viewport 390 × 844 |
| Native alternative | Expo (React Native) with the same data model, if an app-store build is wanted later |

Requirements that shape the build:

- **The timer must never pause or lower the user's music.** The default end-of-rest alert is visual: the screen flashes and shows "Go". Add vibration where the phone supports it (Android).
- **Sound is optional and off by default.** If offered, play it through Web Audio with the page's audio session set to mix with other apps (`navigator.audioSession.type = 'ambient'` where supported). Test it on an iPhone playing Spotify; if the music pauses, remove sound.
- **The timer must keep correct time when the phone locks or the app is in the background.** Store the end time as a timestamp and recompute the countdown on every frame and on resume; never count down with a running counter.
- **The screen stays awake during a workout** (Screen Wake Lock API), with a setting to turn that off.
- **Every logged set is written to storage immediately**, so a reload or crash loses nothing.
- **Works fully offline** after the first load; gyms often have poor signal.

## Screens and navigation

Seven screens, reached from a bottom tab bar (Today, History, Progress, Program) with Settings behind a gear icon.

| Screen | Purpose | Main elements |
| --- | --- | --- |
| Today | Start the next workout | Next day in the rotation, its blocks at a glance, gym picker, Start button |
| Workout | Log sets and rest | See the next section |
| Finish | Review and save the session | Every set grouped by exercise, edit or delete any set, Add more sets, Save |
| History | Look back at sessions | Sessions newest first; tap one to see and edit its sets |
| Progress | See improvement | Per-exercise chart and bests, weekly sets per muscle |
| Program | Edit the plan | Days in rotation order, blocks, exercises, targets, gyms |
| Settings | Preferences and data | lb or kg, default rest times, alert style, keep screen awake, export and import |

## Workout screen

Logging a set takes at most three taps, and the screen always shows what comes next. Design for one thumb: every tap target at least 44 px.

Layout, top to bottom:

1. **Exercise chips**, one per exercise in today's plan, each showing sets done out of planned ("Row 2/4"). The current one is outlined; finished ones are dimmed.
2. **Current exercise** name and "set 3 of 4" (or "extra set" past the plan).
3. **Weight stepper** (− / + by the exercise's increment) and **reps stepper** (− / + by 1), side by side.
4. **Reps left chips**: 0, 1, 2, 3, 4+ (default 2).
5. **Log set** (largest button) and **Undo last**.
6. **Rest timer** at the bottom: large countdown, Pause/Resume, +15 s, Cancel.

Rules the build must follow:

- **Each exercise keeps its own draft.** Switching chips keeps the unsaved weight, reps and reps-left picks of every exercise.
- **Pre-fill** weight and reps from the program's target, or from the last session when there is no target.
- **After Log set**, that exercise keeps its weight and reps for its next set; reps left resets to 2.
- **Auto-advance through supersets.** If the logged exercise has a partner in its block with fewer sets done, select the partner and start the short transition rest. Otherwise start the block's round rest and select the first unfinished exercise in the same block; when the block is done, move to the next block.
- **Rest defaults**: 30 s between paired exercises; 60 s after a round of small isolation work (raises, calves, arms); 90 s after a compound round; 2–3 min for heavy sets. Each exercise can override.
- **Look-ahead**: on an exercise's second-to-last set, show "After the last set: \<next exercise>".
- **Timer end**: the screen flashes and shows "Go", plus vibration where supported. No sound by default (see the tech section).
- **Undo last** removes the most recent set and restores its values into the draft.
- **Extra sets and exercises**: logging past the planned sets is allowed, and an unplanned exercise can be added from the exercise list.
- **Notes**: an optional short note per set ("left arm failed the last rep").
- **Finishing never happens automatically.** Logging the last planned set opens a choice: "Add more sets" or "Finish". Lifters often add a few extra sets, so saving waits for their confirmation on the Finish screen.

## Program model and starter program

A program is an ordered list of days that rotates: the next workout is the day after the last one completed, whatever the weekday.

- **Day**: an ordered list of blocks.
- **Block**: one to three exercises done as a superset, lettered A, B, C, with a round rest.
- **Planned exercise**: exercise, sets, rep range, target weight (blank until the first session), target reps in reserve, rest override, a cue, and a lighter option for off days.
- **Gyms**: the same movement on different machines carries different numbers, so each machine version is its own exercise tagged with its gym. The plan names the movement, and the Workout screen uses the version for the gym picked on Today.

Default program for 4 days a week with strength and muscle goals. The onboarding answers adapt it (next section); weights start blank and are set in the first session:

| Day | Block A | Block B | Block C | Block D |
| --- | --- | --- | --- | --- |
| Upper A (bench focus) | Bench press 4 × 4–6 + lat pulldown 4 × 6–8 | Incline dumbbell press 2 × 8–10 + seated row 3 × 8–10 | Lateral raise 3 × 12–15 + overhead triceps extension 3 × 10–12 | Dumbbell curl 3 × 10–12 + face pull 3 × 12–15 |
| Lower A (squat focus) | Squat 4 × 4–6 | Single-leg Romanian deadlift 3 × 6–8 per leg | Seated leg curl 3 × 8–12 | Calf raise 5 × 10–12 + lateral raise 2 × 12–15 |
| Upper B (incline and overhead focus) | Incline dumbbell press 4 × 6–10 + seated row 4 × 8–10 | Seated dumbbell shoulder press 3 × 6–10 + lat pulldown 3 × 8–10 | Lateral raise 3 × 12–15 + rope pushdown 3 × 10–12 | Hammer curl 3 × 8–10 + face pull 3 × 12–15 |
| Lower B (leg press focus) | Leg press 4 × 10–12 | Single-leg Romanian deadlift 3 × 8–10 per leg | Seated leg curl 3 × 8–12 | Calf raise 5 × 10–12 + lateral raise 2 × 12–15 |

Rotation: Upper A, Lower A, Upper B, Lower B, then repeat. Users can rename, reorder, add or remove anything.

## Onboarding, goals and plan reviews

On first use the app asks about the user's goals and builds their program from the answers. It then checks back on a schedule and proposes changes, which the user accepts or skips; it never changes the plan silently.

First-run questions (one per screen, tap answers, all editable later in Settings):

1. Main goals, ranked: get stronger, build muscle, lose fat, perform better at a sport (which one), general health.
2. Experience: new (under 6 months), some (6 months to 2 years), experienced (2+ years).
3. Days per week (2–6) and minutes per session (30, 45, 60, 75, 90).
4. Where they train and what's there: barbell and rack, dumbbells (up to what weight), cable station, machines. More than one gym is allowed.
5. Injuries, pain or movements to avoid, by body area, with a free-text note.
6. Exercises they like and dislike.
7. Optional: current best sets on main lifts, body weight and a target.
8. Units: lb or kg.

How the answers shape the plan:

| Answer | Effect on the plan |
| --- | --- |
| Days per week | 2: full body twice. 3: full body three times, or upper / lower / full. 4: upper/lower (the default program). 5–6: upper/lower plus a sport or focus day |
| Minutes per session | Sets the number of blocks per day; opposing muscles are paired as supersets; the lowest-priority sets are trimmed first |
| Goal: strength | Main lifts at 4–6 reps with 2–3 min rest |
| Goal: muscle | Main lifts at 6–12 reps, accessories at 10–15 |
| Goal: fat loss | Keeps the lifting plan to hold on to muscle; shorter rests |
| Goal: sport | Adds single-arm and single-leg work, side-to-side movement and power work suited to the sport |
| Experience | New: 8–10 weekly sets per muscle and simpler lifts. Experienced: 10–16 |
| Equipment and gyms | Only exercises possible at their gyms, with gym-specific machine versions |
| Injuries and dislikes | Swaps to an alternative that trains the same muscles |

Review schedule:

- **After each workout**: at most one note on anything that stood out (a stall, a failed set, a pain note, a session that ran long), with a suggested change.
- **Weekly check** (first open of the week): a short summary and 1–3 suggested changes, each with its reason and Accept or Skip.
- **Every 4 weeks**: a progress review and the question "Have your goals changed?", which reopens the goal questions with the current answers filled in.
- **End of each training block** (8–12 weeks), or whenever goals change: a full re-plan from the updated answers, shown side by side with the current plan before the user accepts.

What triggers a suggestion:

- No progress on an exercise for 3 sessions: a variation or a different rep range.
- An exercise skipped or swapped 2 or more times: a replacement.
- A pain note: a swap that spares that area, and a prompt to see a clinician if it repeats.
- Sessions running more than 10 minutes over the target: trimmed or re-paired sets.
- A muscle under 10 weekly sets for 2 weeks: an added set where it fits.
- Repeated weaker-side notes: a single-arm or single-leg version.
- Stalls on several main lifts: the easy week.

Every accepted or skipped suggestion is stored with its reason, so the user can see how the plan changed over time.

## Progression and coaching rules

The app sets each session's target weights with double progression: add reps within a range, then add weight once every set reaches the top.

- **Double progression**: when every working set of an exercise reaches the top of its rep range at the target effort, raise the weight by the exercise's increment next session. Otherwise keep the weight and aim for more reps.
- **Effort**: compound lifts stop 2–3 reps short of failure; isolation lifts 0–2. Reps in reserve are logged on every set.
- **Missed sets**: a set below the bottom of the range keeps the weight. Two sessions in a row below the range suggest dropping 5–10%.
- **Weaker side**: a set note can mark which side failed first; that side sets the stopping point and the weight.
- **Warm-up sets** are marked and left out of progress and progression.
- **Weekly sets per muscle**: each working set counts 1 for the exercise's primary muscles and 0.5 for its secondary ones (a row counts half for biceps). Target 10 or more per muscle per week; Progress shows each muscle against that line.
- **Easy week** every 6–8 weeks, or when several main lifts stall: same weights, half the sets. The app suggests it; the user accepts or skips.
- **Monthly check**: 5–6 main lifts (user picks) get a best-set summary each month.

## Data model

Nine stored record types (Gym, Exercise, Program, Day, Session, SetLog, Settings, GoalProfile, PlanChange) cover everything; blocks and planned exercises live inside each Day, and no derived number is stored.

```ts
type Unit = 'lb' | 'kg';
type Muscle = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'forearms'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core';

interface Gym { id: string; name: string; }

interface Exercise {
  id: string;
  name: string;              // e.g. 'Seated row (Gym B machine)'
  movement: string;          // e.g. 'Seated row', shared across gym versions
  gymId?: string;            // set for machine versions tied to one gym
  equipment: 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight';
  increment: number;         // weight step for the stepper and progression
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  defaultRestSec: number;
  cue?: string;
}

interface PlannedExercise {
  movement: string;
  sets: number;
  repMin: number;
  repMax: number;
  targetWeight?: number;     // blank until the first session
  targetRir: number;         // reps in reserve to aim for
  restSec?: number;          // overrides the exercise default
  lightOption?: string;
}

interface Block { letter: string; items: PlannedExercise[]; roundRestSec: number; }
interface Day { id: string; programId: string; name: string; order: number; blocks: Block[]; }
interface Program { id: string; name: string; active: boolean; }

interface Session {
  id: string;
  dayId: string;
  gymId?: string;
  startedAt: string;         // ISO timestamp
  finishedAt?: string;       // set only when the user taps Finish
  notes?: string;
}

interface SetLog {
  id: string;
  sessionId: string;
  exerciseId: string;
  setIndex: number;
  weight: number;
  unit: Unit;
  reps: number;
  rir: 0 | 1 | 2 | 3 | 4;    // 4 means 4 or more
  isWarmup: boolean;
  loggedAt: string;
  note?: string;
}

interface Settings {
  unit: Unit;
  alert: 'flash' | 'flash+vibrate' | 'sound';
  keepAwake: boolean;
  transitionRestSec: number; // default 30
}
```

Onboarding and reviews add two more:

```ts
interface GoalProfile {
  goals: ('strength' | 'muscle' | 'fat-loss' | 'sport' | 'health')[]; // ranked, first = top
  sport?: string;
  experience: 'new' | 'some' | 'experienced';
  daysPerWeek: number;
  minutesPerSession: number;
  gymIds: string[];
  avoid: { area: string; note?: string }[];
  likes: string[];           // movement names
  dislikes: string[];
  bodyWeight?: number;
  targetBodyWeight?: number;
  updatedAt: string;
  nextReviewAt: string;      // drives the 4-week goal check
}

interface PlanChange {
  id: string;
  createdAt: string;
  kind: 'weekly' | 'four-week' | 'block-end' | 'after-workout';
  trigger: string;           // e.g. 'No progress on Seated row for 3 sessions'
  proposal: string;          // e.g. 'Swap to chest-supported row, 3 x 8-10'
  status: 'pending' | 'accepted' | 'skipped';
  decidedAt?: string;
}
```

## History, progress and export

Every number on these screens is computed from the stored sets, so editing a set in History updates every chart.

- **History**: sessions newest first, each with its day, gym, duration and set count. Tap a session to see, edit or delete its sets.
- **Progress per exercise**: a line chart over time of the top working weight per session and the estimated one-rep max (weight × (1 + reps ÷ 30)), plus latest, best and change since the first session. Warm-up sets are excluded.
- **Weekly sets per muscle**: a bar per muscle for the current week against the 10-set line, using the counting rule in the progression section.
- **Export**: one CSV of all sets with columns Date, Day, Exercise, Gym, Weight, Unit, Reps, Reps in reserve, Warm-up, Note, so it opens in any spreadsheet.
- **Backup**: a full JSON export and import of every record, for moving to a new phone.

## Build order

Eight milestones, each usable on a phone before the next begins; the workout screen comes second because it is the core of the app.

1. **Shell and data.** Installable app shell, Dexie schema for every record type, the default program seeded, Settings screen.
   - Check: installs to an iPhone and an Android home screen, opens offline, unit tests confirm the seed.
2. **Workout screen and timer.** Chips, steppers, per-exercise drafts, Log set, Undo last, auto-advance, look-ahead, the timestamp-based timer, flash and vibration, screen wake lock.
   - Check: unit tests for auto-advance (partner pending, round finished, last block, extra set); the timer stays correct after locking the phone for 2 minutes; a Playwright test logs a full superset at 390 × 844; a manual test with Spotify playing shows the music never pauses.
3. **Finish flow and History.** The Add more sets or Finish choice, the Finish screen with edits, History with set editing.
   - Check: a session is saved only after Finish; a reload mid-workout loses no sets.
4. **Program editor, rotation and gyms.** Edit days, blocks and exercises; next day by rotation; gym-specific exercise versions.
   - Check: picking a gym on Today swaps in that gym's machine versions.
5. **Progression and coaching.** Next-session targets, missed-set handling, warm-up exclusion, weekly sets per muscle, easy-week suggestion.
   - Check: unit tests cover every rule in the progression section.
6. **Onboarding and plan reviews.** First-run goal questions, the plan generator, the after-workout note, weekly check, 4-week goal check and block-end re-plan, with the PlanChange history.
   - Check: four sample profiles (2-day beginner, 3-day fat loss, 4-day strength, 5-day sport) each produce a plan that fits their days, minutes, equipment and limitations; each trigger produces a suggestion in unit tests; nothing changes until the user taps Accept.
7. **Progress and export.** Charts, bests, CSV export, JSON backup and restore.
   - Check: an exported CSV opens cleanly in a spreadsheet; a JSON backup restores onto a fresh install.
8. **Polish.** lb and kg, dark mode, screen-reader labels, contrast, 44 px tap targets throughout.
   - Check: a full workout can be logged one-handed without zooming.
