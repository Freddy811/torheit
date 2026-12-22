/**
 * `npm run levels`: searches the generated levels anew and writes
 * generated-levels.json and best-armies.json. `npm run levels -- 21 30` only
 * searches levels 21 to 30 and keeps the others as they are.
 *
 * One attempt of the generator does not depend on another, so half of the
 * processor's cores try them side by side. The result is the same as one after
 * the other: the first attempt that passes counts, not the first to be done.
 *
 * `--dry` writes nothing, `--seed 7` takes another seed than the level number.
 */

import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const LOGIC = fileURLToPath(new URL('../src/modes/runner/logic/', import.meta.url));
const OUT = fileURLToPath(new URL('../node_modules/.cache/torheit-levels/', import.meta.url));
const MAX_ATTEMPTS = 20_000;

if (isMainThread) await main();
else {
  const { attemptLevel } = await import(pathToFileURL(`${workerData.dir}level-generator.js`).href);
  parentPort.on('message', ({ number, seed, attempt }) => {
    parentPort.postMessage({ attempt, level: attemptLevel(number, seed, attempt) });
  });
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const seedAt = args.indexOf('--seed');
  const seed = seedAt < 0 ? null : Number(args.splice(seedAt, 2)[1]);
  const [from, to = from] = args.filter((a) => a !== '--dry').map(Number);
  const stored = JSON.parse(readFileSync(`${LOGIC}generated-levels.json`, 'utf8'));
  const numbers = from ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : stored.map((l) => l.number);

  const { build } = await import('vite');
  const dir = `${OUT}${process.pid}/`;
  const input = Object.fromEntries(['level-generator', 'level-check', 'level-format', 'levels'].map((name) => [name, `${LOGIC}${name}.ts`]));
  const workers = [];
  try {
    await build({ logLevel: 'error', build: { ssr: true, outDir: dir, rollupOptions: { input, output: { entryFileNames: '[name].js' } } } });
    for (let i = 0; i < Math.max(1, Math.floor(availableParallelism() / 2)); i++) {
      workers.push(new Worker(new URL(import.meta.url), { workerData: { dir } }));
    }

    const found = new Map(stored.map((l) => [l.number, l]));
    for (const number of numbers) {
      const start = Date.now();
      const level = await search(workers, number, seed ?? number);
      const { check, lateCheck, attempt, blocks, data } = level;
      found.set(number, { number, attempt, data });
      console.log(
        `Level ${number}: attempt ${attempt}, wins ${check.wins} (late ${lateCheck.wins}), best ${check.best.army} left after ${check.best.seconds.toFixed(1)} s, found in ${Math.round((Date.now() - start) / 1000)} s\n` +
          blocks.map(([gates, targets]) => `  ${gates} | ${targets}`).join('\n'),
      );
    }
    if (dry) return;

    const levels = [...found.values()].sort((a, b) => a.number - b.number);
    const load = (name) => import(pathToFileURL(`${dir}${name}.js`).href);
    const [{ LEVEL_DATA }, { checkLevel }, { loadLevel }] = await Promise.all(['levels', 'level-check', 'level-format'].map(load));
    const best = [...LEVEL_DATA, ...levels.map(({ data }) => data)].map((data) => checkLevel(loadLevel(data)).best.army);
    writeFileSync(`${LOGIC}generated-levels.json`, `${JSON.stringify(levels, null, 1)}\n`);
    writeFileSync(`${LOGIC}best-armies.json`, `${JSON.stringify(best)}\n`);
  } finally {
    for (const worker of workers) worker.terminate();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The first attempt that passes. Attempts are handed out in order, so all before it are done when the last worker is. */
function search(workers, number, seed) {
  return new Promise((resolve, reject) => {
    let next = 0;
    let busy = 0;
    let best = null;
    const give = (worker) => {
      if (best || next >= MAX_ATTEMPTS) return;
      busy++;
      worker.postMessage({ number, seed, attempt: next++ });
    };
    for (const worker of workers) {
      worker.removeAllListeners();
      worker.on('error', reject);
      worker.on('message', ({ attempt, level }) => {
        busy--;
        if (level && (!best || attempt < best.attempt)) best = level;
        give(worker);
        if (busy > 0) return;
        if (best) resolve(best);
        else reject(new Error(`no fair level ${number} with seed ${seed} in ${MAX_ATTEMPTS} attempts`));
      });
      give(worker);
    }
  });
}
