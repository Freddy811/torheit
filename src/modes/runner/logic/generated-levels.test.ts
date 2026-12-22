import { expect, it } from 'vitest';
import { GENERATED_LEVELS, type StoredLevel } from './generated-levels.ts';
import { checkLevel } from './level-check.ts';
import { loadLevel } from './level-format.ts';
import { FIRST_GENERATED_LEVEL, attemptLevel, generateLevel } from './level-generator.ts';
import { LEVEL_DATA } from './levels.ts';

const COUNT = 10;

/** `npm run levels`: search the levels anew and write the files instead of comparing with them. */
const WRITE = import.meta.env.MODE === 'levels';

it('generated-levels.json is what the generator makes, and every level passes its checks', { timeout: WRITE ? 1_200_000 : 120_000 }, async () => {
  const levels: StoredLevel[] = [];
  for (let i = 0; i < COUNT; i++) {
    const number = FIRST_GENERATED_LEVEL + i;
    const stored = GENERATED_LEVELS[i];
    const level = WRITE || !stored ? generateLevel(number) : attemptLevel(number, number, stored.attempt);
    if (!level) throw new Error(`level ${number} is out of date: run \`npm run levels\``);
    levels.push({ number, attempt: level.attempt, data: level.data });
    if (WRITE) {
      const { check, lateCheck, attempt, blocks } = level;
      const seconds = check.best!.seconds.toFixed(1);
      console.log(
        `Level ${number}: attempt ${attempt}, wins ${check.wins} (late ${lateCheck.wins}), best ${check.best!.army} left after ${seconds} s\n` +
          blocks.map(([gates, targets]) => `  ${gates} | ${targets}`).join('\n'),
      );
    }
  }
  await expect(`${JSON.stringify(levels, null, 1)}\n`, 'run `npm run levels`').toMatchFileSnapshot('./generated-levels.json');
  if (!WRITE) return; // levels.test.ts compares the best armies: it plays all routes anyway
  const bestArmies = [...LEVEL_DATA, ...levels.map(({ data }) => data)].map((data) => checkLevel(loadLevel(data)).best!.army);
  await expect(`${JSON.stringify(bestArmies)}\n`).toMatchFileSnapshot('./best-armies.json');
});
