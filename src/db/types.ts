// Record types from BRIEF.md "Data model". Additions are marked "Added:".

export type Unit = 'lb' | 'kg';
export type Muscle = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'forearms'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core';

export interface Gym { id: string; name: string; }

export interface Exercise {
  id: string;
  name: string;              // e.g. 'Seated row (Gym B machine)'
  movement: string;          // e.g. 'Seated row', shared across gym versions
  gymId?: string;            // set for machine versions tied to one gym
  equipment: 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight';
  increment: number;         // weight step for the stepper and progression
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  defaultRestSec: number;
  isHeavy: boolean;          // Added: user tag; heavy lifts get the 2–3 min rest
  cue?: string;
}

export interface PlannedExercise {
  movement: string;
  sets: number;
  repMin: number;
  repMax: number;
  targetWeight?: number;     // blank until the first session
  targetRir: number;         // reps in reserve to aim for
  restSec?: number;          // overrides the exercise default
  lightOption?: string;
  coachWeight?: { weight: number; unit: Unit; at: string }; // Added: a weight accepted from the coach chat, used next session
}

export interface Block { letter: string; items: PlannedExercise[]; roundRestSec: number; }
export interface Day { id: string; programId: string; name: string; order: number; blocks: Block[]; }
export interface Program { id: string; name: string; active: boolean; }

export interface Session {
  id: string;
  dayId: string;
  gymId?: string;
  startedAt: string;         // ISO timestamp
  finishedAt?: string;       // set only when the user taps Finish
  notes?: string;
  title?: string;            // Added: name of a workout that isn't a program day (imported); its dayId is ''
}

export interface SetLog {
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

export interface Settings {
  unit: Unit;
  alert: 'flash' | 'flash+vibrate' | 'sound';
  keepAwake: boolean;
  transitionRestSec: number; // default 30
  // Added: the Settings screen edits "default rest times" (brief, Workout screen rest defaults).
  isolationRestSec: number;  // default 60
  compoundRestSec: number;   // default 90
  heavyRestSec: number;      // default 150 (2–3 min)
  // Added for progression (Milestone 5):
  mainLifts: string[];       // movements in the monthly check and stall watch (user picks 5–6)
  easyWeekUntil?: string;    // ISO time; while in the future, days run at half the sets
  anthropicApiKey?: string;  // Added (Milestone 6): the lifter's own key for the Claude coach; stays on this phone
  lastWeeklyCheck?: string;  // Added: Monday of the week whose check was shown
  theme?: 'system' | 'light' | 'dark'; // Added (Milestone 8): defaults to following the phone
  programRevision?: number;  // Added: which starting program this phone has been given (see seed.ts)
  body?: BodyTargets;        // Added: body log details and daily targets
  trainingDays?: number[];   // Added: weekdays the lifter plans to train, 0 = Monday; defaults from days per week
  skippedDays?: string[];    // Added: YYYY-MM-DD days marked "Can't go today"
}

/** Added: what the body log needs to estimate body fat, and the goal lines on its charts. Metric. */
export interface BodyTargets {
  sex?: 'm' | 'f';
  heightCm?: number;
  goalWeightKg?: number;
  goalWaistCm?: number;
  proteinG?: number;
  steps?: number;
  sleepH?: number;
}

/** Added: one day of the body log. Stored metric; shown in lb/in or kg/cm by Settings.unit. */
export interface BodyLog {
  date: string;              // YYYY-MM-DD, local day
  weightKg?: number;
  waistCm?: number;
  neckCm?: number;
  hipsCm?: number;
  bodyFatPct?: number;       // typed or imported; otherwise estimated from tape measurements
  sleepH?: number;
  steps?: number;
  restingHr?: number;
  proteinG?: number;
  kcalEaten?: number;
  activeKcal?: number;
  typed?: string[];          // fields the user typed in, which imports never overwrite
}

export interface GoalProfile {
  goals: ('strength' | 'muscle' | 'fat-loss' | 'sport' | 'health')[]; // ranked, first = top
  sport?: string;
  experience: 'new' | 'some' | 'experienced';
  daysPerWeek: number;
  minutesPerSession: number;
  gymIds: string[];
  // Added: what's available ("Where they train and what's there"); bodyweight is always allowed.
  equipment: ('barbell' | 'dumbbell' | 'cable' | 'machine')[];
  maxDumbbell?: number;
  avoid: { area: string; note?: string }[];
  likes: string[];           // movement names
  dislikes: string[];
  bodyWeight?: number;
  targetBodyWeight?: number;
  updatedAt: string;
  nextReviewAt: string;      // drives the 4-week goal check
}

export interface PlanChange {
  id: string;
  createdAt: string;
  kind: 'weekly' | 'four-week' | 'block-end' | 'after-workout';
  trigger: string;
  proposal: string;
  status: 'pending' | 'accepted' | 'skipped';
  decidedAt?: string;
  action?: PlanAction;       // Added: what Accept does to the plan
}

/** Added: the concrete edit behind a suggestion, applied only when the user taps Accept. */
export type PlanAction =
  | { type: 'swap'; movement: string; to: string }
  | { type: 'set-reps'; movement: string; repMin: number; repMax: number }
  | { type: 'add-set'; movement: string }
  | { type: 'remove-set'; movement: string }
  | { type: 'easy-week' }
  | { type: 'none' };

/** Added: one message in the coach chat. */
export interface CoachMessage {
  id: string;
  at: string;
  role: 'user' | 'coach';
  text: string;
  changes?: WeightChange[];   // weights the coach proposed; applied only when the user accepts
  decided?: 'accepted' | 'skipped';
}
export interface WeightChange { movement: string; weight: number; unit: Unit; reason: string }
