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
}

export interface GoalProfile {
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

export interface PlanChange {
  id: string;
  createdAt: string;
  kind: 'weekly' | 'four-week' | 'block-end' | 'after-workout';
  trigger: string;
  proposal: string;
  status: 'pending' | 'accepted' | 'skipped';
  decidedAt?: string;
}
