import { activeProfile, dbName } from '../profiles';
import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  BodyLog, CoachMessage, Day, Exercise, GoalProfile, Gym, PlanChange, Program, Session, SetLog, Settings,
} from './types';

// Settings and GoalProfile are single records stored under a fixed key.
export const SINGLETON = 'main';

export class CoachDB extends Dexie {
  gyms!: EntityTable<Gym, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  programs!: EntityTable<Program, 'id'>;
  days!: EntityTable<Day, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  setLogs!: EntityTable<SetLog, 'id'>;
  settings!: Table<Settings, string>;
  goalProfile!: Table<GoalProfile, string>;
  planChanges!: EntityTable<PlanChange, 'id'>;
  bodyLogs!: EntityTable<BodyLog, 'date'>;
  coachMessages!: EntityTable<CoachMessage, 'id'>;

  constructor(name = 'workout-coach') {
    super(name);
    this.version(1).stores({
      gyms: 'id',
      exercises: 'id, movement, gymId',
      programs: 'id',
      days: 'id, programId, [programId+order]',
      sessions: 'id, dayId, startedAt, finishedAt',
      setLogs: 'id, sessionId, exerciseId, loggedAt',
      settings: '',
      goalProfile: '',
      planChanges: 'id, createdAt, status',
    });
    this.version(2).stores({ bodyLogs: 'date' });
    this.version(3).stores({ coachMessages: 'id, at' });
  }
}

// The person picked on this phone (see profiles.ts); each person has their own database.
export const db = new CoachDB(dbName(activeProfile().id));
