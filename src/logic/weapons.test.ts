import { describe, expect, it } from 'vitest';
import { STARTING_WEAPON, WEAPONS } from './weapons.ts';

describe('weapons', () => {
  it('starts with the pistol', () => {
    expect(STARTING_WEAPON).toBe('pistol');
  });

  it('every entry is keyed by its own id', () => {
    for (const [key, weapon] of Object.entries(WEAPONS)) {
      expect(weapon.id).toBe(key);
    }
  });

  it('machine gun fires faster than the pistol at the same damage', () => {
    expect(WEAPONS.machineGun.damage).toBe(WEAPONS.pistol.damage);
    expect(WEAPONS.machineGun.fireRate).toBeGreaterThan(WEAPONS.pistol.fireRate);
  });
});
