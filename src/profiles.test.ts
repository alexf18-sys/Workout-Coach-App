import { describe, expect, it } from 'vitest';
import { activeProfile, addProfile, dbName, listProfiles, MAX_PEOPLE, renameProfile } from './profiles';

describe('profiles', () => {
  it('starts with one person on the original database, and adds more with their own', () => {
    expect(activeProfile().id).toBe('main');
    expect(dbName('main')).toBe('workout-coach');
    const b = addProfile('  Sam  ')!;
    const c = addProfile('')!;
    expect(b.name).toBe('Sam');
    expect(c.name).toBe('Person 3');
    expect(dbName(b.id)).toBe(`workout-coach-${b.id}`);
    renameProfile('main', 'Sean');
    renameProfile(b.id, '   ');
    expect(listProfiles().map((p) => p.name)).toEqual(['Sean', 'Sam', 'Person 3']);
  });

  it('holds at most ten people', () => {
    while (listProfiles().length < MAX_PEOPLE) addProfile('');
    expect(listProfiles()).toHaveLength(10);
    expect(addProfile('One too many')).toBeUndefined();
    expect(listProfiles()).toHaveLength(10);
  });
});
