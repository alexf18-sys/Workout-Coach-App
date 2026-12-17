import { describe, expect, it } from 'vitest';
import { activeProfile, dbName, listProfiles, renameProfile } from './profiles';

describe('profiles', () => {
  it('starts with four people, the first on the original database', () => {
    expect(activeProfile().id).toBe('main');
    expect(dbName('main')).toBe('workout-coach');
    const all = listProfiles();
    expect(all.map((p) => p.name)).toEqual(['Me', 'Person 2', 'Person 3', 'Person 4']);
    expect(dbName(all[1].id)).toBe('workout-coach-p2');
    renameProfile('main', 'Sean');
    renameProfile(all[1].id, '   ');
    expect(listProfiles().map((p) => p.name)).toEqual(['Sean', 'Person 2', 'Person 3', 'Person 4']);
  });
});
