import * as THREE from 'three';
import {
  gateOf,
  glideX,
  isGliding,
  type GateEvent,
  type GatePlace,
  type GateRow,
  type GlidingGate,
  type ShootingGateState,
} from '../logic/gate-pairs.ts';
import { gateLabel, isGoodGate, type Gate, type ShootingGate } from '../logic/gates.ts';
import { STARTING_WEAPON, carriedLabel, stageBehindGate, type CarriedWeapon } from '../logic/weapons.ts';
import { ImpactDelay } from './impact-delay.ts';
import { CROSSHAIR, GLIDE_ARROWS, GLIDE_CROSSHAIR, SHIELD, type NumberLabels } from './number-label.ts';
import { WEAPON_ICONS } from './weapon-icons.ts';

const GATE_HEIGHT = 2.6;
const POST_SIZE = 0.22;
const BEAM_HEIGHT = 0.2;
const LABEL_Y = 1.4;
const LABEL_HEIGHT = 1.5;
const GOOD = new THREE.Color('#2f8bff');
const BAD = new THREE.Color('#ff3344');
/** A weapon gate is neither good nor bad: violet, with the weapon's name instead of a number (#26). */
const WEAPON_GATE = new THREE.Color('#a24dff');
const FRAME = new THREE.Color('#ffffff');
/** Its symbol (#28) and the name below it: heights of their centres and line heights. Both keep to the gate's width. */
const ICON_Y = 1.6;
const ICON_HEIGHT = 1.35;
const NAME_Y = 0.55;
const NAME_HEIGHT = 0.8;
/** Posts of a shooting gate: stripes of these two, yellow at the bottom and the top. */
const STRIPES = [new THREE.Color('#ffd60a'), new THREE.Color('#14161c')] as const;
const STRIPE_COUNT = 7;
/** The beam of a shooting gate is a bar that fills up with the hits. */
const BAR_HEIGHT = 0.36;
/** The part of the bar that is still empty: dark up to the mark, dark blue where the gate will be blue. */
const BAR_EMPTY = new THREE.Color('#2a3040');
const BAR_EMPTY_GOOD = new THREE.Color('#1c4c94');
/** Bar of a shooting gate at its maximum: more shots do nothing here. */
const BAR_FULL = new THREE.Color('#ffc21a');
/** The mark on the bar where the gate turns blue: its width, and how far it stands out at the top, bottom and front. */
const MARK_WIDTH = 0.13;
const MARK_OUT = 0.07;
/** The crosshair over a shooting gate: line height, and its centre above the gate. */
const CROSSHAIR_SIZE = 1.5;
const CROSSHAIR_Y = 0.75;
/** The arrows over a gliding gate: line height, and their centre above the gate. */
const ARROWS_SIZE = 1.4;
const ARROWS_Y = 0.62;
/** The shield over a pair of weapon gates and the HP behind it: line height, and their centre above the gate. */
const SHIELD_SIZE = 1.15;
const SHIELD_Y = 0.6;
/** The rail a gliding gate runs on, across all of its way: seen from afar, and the free part looks free on purpose. */
const RAIL = new THREE.Color('#3a4356');
const RAIL_HEIGHT = 0.07;
const RAIL_DEPTH = 0.5;
/** While shots land, the panel is this much brighter … */
const HIT_GLOW = 0.14;
/** … and its number jumps by this share of its size. */
const HIT_JUMP = 0.16;
/** A number takes up at most this share of its gate's width, so it stays inside even while it jumps. */
const LABEL_SHARE = 1 / (1 + HIT_JUMP);
/** Numbers and crosshairs are in front of everything that belongs to the gate, also the marks on the bar (#132). */
const LABEL_FRONT = POST_SIZE / 2 + MARK_OUT + 0.02;
/** How fast glow and jump fade, per second. */
const HIT_FADE = 7;
/** In a stream of shots the number jumps again once the last jump has faded to this. */
const HIT_AGAIN = 0.25;
const PANEL_OPACITY = 0.42;
/** Seconds a passed pair takes to sink into the bridge. */
const PASS_DURATION = 0.45;
/** Pairs are drawn from this far behind the army … */
const DRAW_BEHIND = 12;
/** … up to this far ahead (fog hides the rest). */
const DRAW_AHEAD = 85;

interface Passed {
  readonly side: GatePlace;
  /** The gate as it was applied. */
  readonly gate: Gate;
  /** The stage a weapon gate gave. */
  readonly stage: number | undefined;
  readonly time: number;
}

/** What is shown of a shooting gate. */
interface ShownShooting {
  /** The gate with the shown value: the logic's without the shots still in flight. */
  gate: ShootingGate;
  /** 1 when a shot lands, fades to 0. */
  glow: number;
  /** Characters of the longest number it can show: the number keeps its size while it counts. */
  readonly chars: number;
  /** Like `glow`, but fades before it starts again, so the number keeps jumping under steady fire. */
  jump: number;
}

/**
 * Draws the gate pairs of a track as blue (good) or red (bad) transparent
 * panels in white frames, with the gate's value as a big number label.
 * A passed pair sinks into the bridge while the chosen gate's number pops up.
 *
 * A weapon gate is violet and shows its weapon as a symbol above its name ("SCHROT"),
 * the army's own weapon with the stage it would get ("MG 2", #164). If thick
 * shields wait behind it, a shield with their HP stands above the pair, so the
 * player sees what the weapon has to break.
 *
 * A shooting gate has a crosshair above it and posts with yellow and black
 * stripes (#129). It counts up as the shots land (`hit`, see `ImpactDelay`)
 * and turns blue the moment its shown value is above 0. Its beam is a bar that
 * fills up with the shown value: a mark shows where the gate turns blue, at the
 * maximum it is all golden. Passing it always shows the value that counted.
 *
 * A gliding gate (#25) stands alone on a dark rail that spans its way, with two
 * arrows above it. It is drawn where the logic has it at `levelTime`. If the
 * army goes past it, it stays as it is and keeps gliding.
 *
 * Two draw calls for all gates (panels, frames) plus the shared label batch.
 * Logic coordinates as in `gate-pairs.ts`; the scene runs along −z.
 */
export class GatesView {
  readonly group = new THREE.Group();
  private readonly panels: THREE.InstancedMesh;
  private readonly frames: THREE.InstancedMesh;
  private readonly passed = new Map<number, Passed>();
  /** Boxes of the frames placed so far in this `update`. */
  private boxes = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  /** Shots the logic has counted but that have not landed yet, per shooting gate. */
  private readonly impacts = new ImpactDelay();
  /** Same order as `shooting`. */
  private readonly shown: ShownShooting[];
  private readonly onLand = (index: number): void => {
    const s = this.shown[index]!;
    s.glow = 1;
    if (s.jump <= HIT_AGAIN) s.jump = 1;
  };

  /** `shooting`: the live shooting gates of the pairs (`GateRunState.shooting`). `carried`: what the army is seen with now. `shields`: HP to show above each pair, 0 for none. */
  constructor(
    private readonly pairs: readonly GateRow[],
    private readonly shooting: readonly ShootingGateState[],
    private readonly trackWidth: number,
    private readonly labels: NumberLabels,
    private readonly carried: CarriedWeapon = { weapon: STARTING_WEAPON, stage: 1 },
    private readonly shields: readonly number[] = [],
  ) {
    const capacity = Math.max(1, pairs.length);
    this.shown = shooting.map(({ gate }) => ({ gate, glow: 0, jump: 0, chars: longestLabel(gate) }));

    const panelMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: PANEL_OPACITY,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Flat panels need no back-then-front pass: one draw call instead of two.
      forceSinglePass: true,
    });
    // Unit plane standing on y = 0, scaled per gate.
    const panelGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.panels = new THREE.InstancedMesh(panelGeo, panelMat, capacity * 2);

    // Unit box standing on y = 0. Most boxes per pair: four striped posts (the
    // middle one may be two halves) and two bars of filled part, two empty parts and mark.
    const frameGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const frameMat = new THREE.MeshLambertMaterial();
    this.frames = new THREE.InstancedMesh(frameGeo, frameMat, capacity * (4 * STRIPE_COUNT + 2 * 4));

    for (const mesh of [this.panels, this.frames]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      // Allocate instance colours up front.
      mesh.setColorAt(0, FRAME);
    }
    this.group.add(this.panels, this.frames);
  }

  /** Forgets which pairs were passed and what is in flight (new run). */
  reset(): void {
    this.passed.clear();
    this.impacts.clear();
    for (const s of this.shown) s.glow = s.jump = 0;
  }

  /** Feed the events of `updateGatePairs` so passed pairs react. */
  handle(events: readonly GateEvent[], time: number): void {
    for (const e of events) {
      if (e.type === 'gate') this.passed.set(e.pairIndex, { side: e.side, gate: e.gate, stage: e.stage, time });
    }
  }

  /**
   * Reports a `HitEvent` on shooting gate `index`: the logic has raised it by
   * `shots`, the tracers need `delay` seconds to get there (`shotFlightTime`).
   */
  hit(index: number, shots: number, delay: number): void {
    this.impacts.report(index, shots, delay);
  }

  /** The gate as it is on screen (as of the last `update`). */
  shownGate(pairIndex: number, side: GatePlace): Gate {
    const pass = this.passed.get(pairIndex);
    if (pass?.side === side) return pass.gate;
    return this.shownShooting(pairIndex, side)?.gate ?? gateOf(this.pairs[pairIndex]!, side);
  }

  /**
   * Advances the effects, positions gates around the army and adds their
   * labels to the batch. `time` is the clock of the effects (as in `handle`),
   * `levelTime` the logic's: where gliding gates are.
   */
  update(dt: number, armyDistance: number, time: number, levelTime = 0): void {
    this.updateShooting(dt);
    let panels = 0;
    this.boxes = 0;
    const half = this.trackWidth / 2;

    this.pairs.forEach((pair, i) => {
      const ahead = pair.distance - armyDistance;
      if (ahead < -DRAW_BEHIND || ahead > DRAW_AHEAD) return;

      const pass = this.passed.get(i);
      const k = pass ? Math.min(1, (time - pass.time) / PASS_DURATION) : 0;
      if (k >= 1) return;

      // Sinks into the bridge, ease-in.
      const sy = 1 - k * k;
      const h = GATE_HEIGHT * sy;
      const z = -pair.distance;
      if (isGliding(pair)) {
        this.gliding(pair, i, glideX(pair, levelTime), panels++, k, sy);
        return;
      }
      const split = pair.splitX ?? 0;

      const left = pair.left.op === 'shoot';
      const right = pair.right.op === 'shoot';
      this.post(-half, z, h, POST_SIZE, left);
      if (left === right) {
        this.post(split, z, h, POST_SIZE, left);
      } else {
        // Each gate keeps a whole frame of its own kind: the shared post is half and half.
        this.post(split - POST_SIZE / 4, z, h, POST_SIZE / 2, left);
        this.post(split + POST_SIZE / 4, z, h, POST_SIZE / 2, right);
      }
      this.post(half, z, h, POST_SIZE, right);

      this.gate(pair, i, 'left', -half, split, panels++, k, sy);
      this.gate(pair, i, 'right', split, half, panels++, k, sy);
      const shield = this.shields[i];
      // Gone at once behind the army, or it would cover its number.
      if (shield && !pass) this.labels.add(`${SHIELD}${shield}`, split, h + SHIELD_Y, z, SHIELD_SIZE, 0, Infinity, LABEL_FRONT);
    });

    for (const [mesh, n] of [
      [this.panels, panels],
      [this.frames, this.boxes],
    ] as const) {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** A gliding gate with its posts and rail; its centre is at `x` now. */
  private gliding(row: GlidingGate, i: number, x: number, panel: number, k: number, sy: number): void {
    const z = -row.distance;
    const x0 = x - row.width / 2;
    const x1 = x + row.width / 2;
    const striped = row.gate.op === 'shoot';
    this.box(row.x, 0, z, row.width + 2 * row.amplitude, RAIL_HEIGHT * sy, RAIL_DEPTH, RAIL);
    this.post(x0, z, GATE_HEIGHT * sy, POST_SIZE, striped);
    this.post(x1, z, GATE_HEIGHT * sy, POST_SIZE, striped);
    this.gate(row, i, 'through', x0, x1, panel, k, sy);
  }

  /** Panel, beam or bar, number and symbol of one gate between the posts at `x0` and `x1`. */
  private gate(row: GateRow, i: number, side: GatePlace, x0: number, x1: number, panel: number, k: number, sy: number): void {
    const gate = this.shownGate(i, side);
    const shot = this.shownShooting(i, side);
    const z = -row.distance;
    const h = GATE_HEIGHT * sy;
    const cx = (x0 + x1) / 2;
    const w = x1 - x0 - POST_SIZE;
    const color = gateColor(gate);

    this.place(this.panels, panel, cx, 0, z, w, h, 1);
    this.panels.setColorAt(panel, shot ? this.color.copy(color).lerp(FRAME, shot.glow * HIT_GLOW) : color);
    const start = gateOf(row, side);
    if (gate.op === 'shoot' && start.op === 'shoot') this.bar(gate, start.value, cx - w / 2, w, h, z, sy, color);
    else this.box(cx, h - BEAM_HEIGHT * sy, z, w, BEAM_HEIGHT * sy, POST_SIZE, color);

    const jump = 1 + (shot?.jump ?? 0) * HIT_JUMP;
    const chosen = this.passed.get(i)?.side === side;
    if (gate.op === 'weapon') {
      const stage = this.passed.get(i)?.stage;
      if (chosen || !this.passed.has(i)) this.weaponLabel({ weapon: gate.weapon, stage: stage ?? stageBehindGate(this.carried, gate.weapon) }, chosen, cx, z, k, sy, w * LABEL_SHARE);
    } else this.label(gate, chosen, cx, z, k, sy, jump, shot?.chars, w * LABEL_SHARE);
    // Sinks with the gate, but makes way at once for the number that pops up.
    if (chosen) return;
    if (shot) {
      const symbol = side === 'through' ? GLIDE_CROSSHAIR : CROSSHAIR;
      this.labels.add(symbol, cx, h + CROSSHAIR_Y * sy, z, CROSSHAIR_SIZE * sy, 0, Infinity, LABEL_FRONT);
    } else if (side === 'through') {
      this.labels.add(GLIDE_ARROWS, cx, h + ARROWS_Y * sy, z, ARROWS_SIZE * sy, 0, Infinity, LABEL_FRONT);
    }
  }

  /** Lets shots land: the shown values follow, hit gates light up. */
  private updateShooting(dt: number): void {
    const fade = dt * HIT_FADE;
    for (const s of this.shown) {
      s.glow = Math.max(0, s.glow - fade);
      s.jump = Math.max(0, s.jump - fade);
    }
    this.impacts.update(dt, this.onLand);
    this.shown.forEach((s, i) => {
      const { gate } = this.shooting[i]!;
      const value = gate.value - this.impacts.pending(i);
      if (value !== s.gate.value) s.gate = { ...gate, value };
    });
  }

  private shownShooting(pairIndex: number, side: GatePlace): ShownShooting | undefined {
    for (let i = 0; i < this.shooting.length; i++) {
      const s = this.shooting[i]!;
      if (s.pairIndex === pairIndex && s.side === side) return this.shown[i];
    }
    return undefined;
  }

  private label(gate: Gate, chosen: boolean, x: number, z: number, k: number, sy: number, jump: number, chars = 0, maxWidth: number): void {
    if (chosen) {
      // The chosen value pops up and grows while the gate sinks.
      const size = (1 + k * 0.6) * jump;
      this.labels.add(gateLabel(gate), x, LABEL_Y + k * 2.2, z, LABEL_HEIGHT * size, chars, maxWidth * size, LABEL_FRONT);
    } else if (sy > 0.35) {
      const size = sy * jump;
      this.labels.add(gateLabel(gate), x, LABEL_Y * sy, z, LABEL_HEIGHT * size, chars, maxWidth * size, LABEL_FRONT);
    }
  }

  /** Symbol and name of a weapon gate. Chosen, both rise while the gate sinks; they stay as wide as the gate, or they would run off the screen. */
  private weaponLabel(offer: CarriedWeapon, chosen: boolean, x: number, z: number, k: number, sy: number, maxWidth: number): void {
    if (!chosen && sy <= 0.35) return;
    const size = chosen ? 1 : sy;
    const rise = chosen ? k * 2.2 : 0;
    this.labels.add(WEAPON_ICONS[offer.weapon], x, ICON_Y * size + rise, z, ICON_HEIGHT * size, 0, maxWidth * size, LABEL_FRONT);
    this.labels.add(carriedLabel(offer), x, NAME_Y * size + rise, z, NAME_HEIGHT * size, 0, maxWidth * size, LABEL_FRONT);
  }

  private post(x: number, z: number, h: number, w: number, striped: boolean): void {
    if (!striped) {
      this.box(x, 0, z, w, h, POST_SIZE, FRAME);
      return;
    }
    const stripe = h / STRIPE_COUNT;
    for (let i = 0; i < STRIPE_COUNT; i++) this.box(x, i * stripe, z, w, stripe, POST_SIZE, STRIPES[i % 2]!);
  }

  /** The beam of a shooting gate that started at `start`, from `x0` on `w` wide, hanging from height `h`. */
  private bar(gate: ShootingGate, start: number, x0: number, w: number, h: number, z: number, sy: number, color: THREE.Color): void {
    const height = BAR_HEIGHT * sy;
    const y = h - height;
    const full = gate.value >= gate.max;
    const filled = w * barShare(gate.value, start, gate.max);
    // Blue begins at +1; a gate that never gets there stays dark to the end.
    const blue = gate.max > 0 ? w * barShare(1, start, gate.max) : w;
    this.barPart(x0, 0, filled, y, height, z, full ? BAR_FULL : color);
    this.barPart(x0, filled, blue, y, height, z, BAR_EMPTY);
    this.barPart(x0, Math.max(filled, blue), w, y, height, z, BAR_EMPTY_GOOD);
    if (full || blue <= 0 || blue >= w) return;
    const out = MARK_OUT * sy;
    this.box(x0 + blue, y - out, z, MARK_WIDTH, height + 2 * out, POST_SIZE + 2 * MARK_OUT, FRAME);
  }

  /** The part of a bar between `from` and `to`, measured from its left end at `x0`; nothing if that is empty. */
  private barPart(x0: number, from: number, to: number, y: number, height: number, z: number, color: THREE.Color): void {
    if (to > from) this.box(x0 + (from + to) / 2, y, z, to - from, height, POST_SIZE, color);
  }

  /** Adds a box of the frames, standing on height `y`. */
  private box(x: number, y: number, z: number, w: number, h: number, depth: number, color: THREE.Color): void {
    const i = this.boxes++;
    this.place(this.frames, i, x, y, z, w, h, depth);
    this.frames.setColorAt(i, color);
  }

  private place(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    this.dummy.position.set(x, y, z);
    this.dummy.scale.set(sx, Math.max(sy, 1e-4), sz);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(i, this.dummy.matrix);
  }
}

/** Colour of a gate's panel and beam: blue if good, red if bad, violet for a weapon gate. */
export function gateColor(gate: Gate): THREE.Color {
  if (gate.op === 'weapon') return WEAPON_GATE;
  return isGoodGate(gate) ? GOOD : BAD;
}

/** How full the bar of a shooting gate is at `value`: 0 at its start value, 1 at its maximum. */
export function barShare(value: number, start: number, max: number): number {
  return max > start ? Math.min(1, Math.max(0, (value - start) / (max - start))) : 1;
}

/** Characters of the longest number a shooting gate can show on its way to its maximum. */
function longestLabel(gate: ShootingGate): number {
  return Math.max(gateLabel(gate).length, gateLabel({ ...gate, value: gate.max }).length);
}
