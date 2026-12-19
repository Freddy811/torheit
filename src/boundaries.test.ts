import { describe, expect, it } from 'vitest';

/**
 * Guards the structure described in the README ("Aufbau von `src/`"):
 *
 *   core  ←  app  ←  modes/<name>  ←  main.ts
 *
 * - `core` imports nothing but itself, above all no mode.
 * - `app` (menu, HUD, flow, stage) knows no mode either.
 * - A mode may use `core` and `app`, but no other mode.
 * - Code in a `logic/` folder is pure: no Three.js, no DOM.
 */

/** Browser globals pure logic must not touch. */
const DOM =
  /(?<![\w.$])(?:document|window|self|globalThis|navigator|location|localStorage|sessionStorage|performance|matchMedia|getComputedStyle|requestAnimationFrame|cancelAnimationFrame|addEventListener|setTimeout|setInterval|HTML\w*Element|\w*Event(?:Target|Listener)|ResizeObserver|Image|Audio)(?![\w$:?])/;

const isTest = (file: string): boolean => file.endsWith('.test.ts');
const inLogic = (file: string): boolean => file.includes('/logic/');

/** 'core', 'app', 'modes/runner' … or '' for files directly in `src/`. */
function layer(file: string): string {
  return /^(?:modes\/[^/]+|[^/]+)(?=\/)/.exec(file)?.[0] ?? '';
}

function mayImport(from: string, to: string): boolean {
  if (from === '' || from === to) return true;
  if (from === 'core') return false;
  return to === 'core' || (to === 'app' && from.startsWith('modes/'));
}

/** Every module named in an import, export … from, or dynamic import. */
function importsOf(code: string): string[] {
  return [...code.matchAll(/\b(?:from|import)\s*\(?\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1]!);
}

/** Path of the module `spec` names, relative to `src/`; null for a package. */
function resolve(file: string, spec: string): string | null {
  return spec.startsWith('.') ? new URL(spec, `file:///${file}`).pathname.slice(1) : null;
}

/** What is wrong with `file` (path relative to `src/`). */
function violations(file: string, source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const pure = inLogic(file) && !isTest(file);
  const found: string[] = [];
  for (const spec of importsOf(code)) {
    const target = resolve(file, spec);
    if (target !== null && !mayImport(layer(file), layer(target))) found.push(`${file} must not import ${target}`);
    if (pure && (target === null || !inLogic(target))) found.push(`${file} is pure logic and must not import ${spec}`);
  }
  const dom = pure ? DOM.exec(code) : null;
  if (dom) found.push(`${file} is pure logic and must not use ${dom[0]}`);
  return found;
}

const sources = import.meta.glob<string>('./**/*.ts', { query: '?raw', import: 'default', eager: true });

describe('boundaries between core, app and modes', () => {
  it('hold in every file', () => {
    const files = Object.entries(sources).map(([path, source]) => [path.replace(/^\.\//, ''), source] as const);
    const layers = new Set(files.map(([file]) => layer(file)));
    expect([...layers].sort()).toEqual(expect.arrayContaining(['app', 'core', 'modes/runner']));
    expect(files.flatMap(([file, source]) => violations(file, source))).toEqual([]);
  });

  it.each([
    ['core → mode', 'core/render/a.ts', "import type { T } from '../../modes/runner/logic/track.ts';"],
    ['core → app', 'core/logic/a.ts', "export { x } from '../../app/logic/game-flow.ts';"],
    ['core → main', 'core/render/a.ts', "import '../../main.ts';"],
    ['app → mode', 'app/render/a.ts', "const m = await import('../../modes/runner/runner.ts');"],
    ['mode → other mode', 'modes/cannon/a.ts', "import {\n  x,\n} from '../runner/runner.ts';"],
    ['core test → mode', 'core/logic/a.test.ts', "import { x } from '../../modes/runner/logic/track.ts';"],
    ['logic → Three.js', 'core/logic/a.ts', "import * as THREE from 'three';"],
    ['logic → render', 'modes/runner/logic/a.ts', "import { x } from '../render/track.ts';"],
    ['logic → DOM', 'app/logic/a.ts', "const el = document.createElement('div');"],
  ])('catch %s', (_, file, source) => {
    expect(violations(file, source)).toHaveLength(1);
  });

  it.each([
    ['mode → core and app', 'modes/runner/runner.ts', "import '../../core/logic/army.ts';\nimport '../../app/render/stage.ts';"],
    ['Three.js outside logic', 'core/render/a.ts', "import * as THREE from 'three';"],
    ['DOM words in comments', 'core/logic/a.ts', '/** No document here. */\nexport const a = 1; // nor window'],
  ])('allow %s', (_, file, source) => {
    expect(violations(file, source)).toEqual([]);
  });
});
