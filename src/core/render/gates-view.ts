import * as THREE from 'three';
import type { GateEvent, GatePair, GateSide, ShootingGateState } from '../logic/gate-pairs.ts';
import { gateLabel, isGoodGate, type Gate, type ShootingGate } from '../logic/gates.ts';
import { ImpactDelay } from './impact-delay.ts';
import type { NumberLabels } from './number-label.ts';

const GATE_HEIGHT = 2.6;
const POST_SIZE = 0.22;
const BEAM_HEIGHT = 0.2;
const LABEL_Y = 1.4;
const LABEL_HEIGHT = 1.5;
/** The number of a shooting gate takes up at most this share of the gate's width. */
const LABEL_SHARE = 0.92;
const GOOD = new THREE.Color('#2f8bff');
const BAD = new THREE.Color('#ff3344');
const FRAME = new THREE.Color('#ffffff');
/** Beam of a shooting gate at its maximum: more shots do nothing here. */
const FULL = new THREE.Color('#ffc21a');
/** A full gate's beam is this much thicker. */
const FULL_BEAM = 1.8;
/** While shots land, the panel is this much brighter … */
const HIT_GLOW = 0.14;
/** … and its number jumps by this share of its size. */
const HIT_JUMP = 0.16;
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
  readonly side: GateSide;
  /** The gate as it was applied. */
  readonly gate: Gate;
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
 * A shooting gate counts up as the shots land (`hit`, see `ImpactDelay`) and
 * turns blue the moment its shown value is above 0; at its maximum the beam
 * becomes thick and golden. Passing it always shows the value that counted.
 *
 * Two draw calls for all gates (panels, frames) plus the shared label batch.
 * Logic coordinates as in `gate-pairs.ts`; the scene runs along −z.
 */
export class GatesView {
  readonly group = new THREE.Group();
  private readonly panels: THREE.InstancedMesh;
  private readonly frames: THREE.InstancedMesh;
  private readonly passed = new Map<number, Passed>();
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

  /** `shooting`: the live shooting gates of the pairs (`GateRunState.shooting`). */
  constructor(
    private readonly pairs: readonly GatePair[],
    private readonly shooting: readonly ShootingGateState[],
    private readonly trackWidth: number,
    private readonly labels: NumberLabels,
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

    // Unit box standing on y = 0: three posts and two coloured beams per pair.
    const frameGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const frameMat = new THREE.MeshLambertMaterial();
    this.frames = new THREE.InstancedMesh(frameGeo, frameMat, capacity * 5);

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
      if (e.type === 'gate') this.passed.set(e.pairIndex, { side: e.side, gate: e.gate, time });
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
  shownGate(pairIndex: number, side: GateSide): Gate {
    const pass = this.passed.get(pairIndex);
    if (pass?.side === side) return pass.gate;
    return this.shownShooting(pairIndex, side)?.gate ?? this.pairs[pairIndex]![side];
  }

  /** Advances the effects, positions gates around the army and adds their labels to the batch. */
  update(dt: number, armyDistance: number, time: number): void {
    this.updateShooting(dt);
    let panels = 0;
    let frames = 0;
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
      const split = pair.splitX ?? 0;

      this.post(frames++, -half, z, h);
      this.post(frames++, split, z, h);
      this.post(frames++, half, z, h);

      for (const side of ['left', 'right'] as const) {
        const gate = this.shownGate(i, side);
        const shot = this.shownShooting(i, side);
        const full = gate.op === 'shoot' && gate.value >= gate.max;
        const x0 = side === 'left' ? -half : split;
        const x1 = side === 'left' ? split : half;
        const cx = (x0 + x1) / 2;
        const w = x1 - x0 - POST_SIZE;
        const color = isGoodGate(gate) ? GOOD : BAD;

        this.place(this.panels, panels, cx, 0, z, w, h, 1);
        this.panels.setColorAt(panels++, shot ? this.color.copy(color).lerp(FRAME, shot.glow * HIT_GLOW) : color);
        const beam = BEAM_HEIGHT * (full ? FULL_BEAM : 1) * sy;
        this.place(this.frames, frames, cx, h - beam, z, w, beam, POST_SIZE);
        this.frames.setColorAt(frames++, full ? FULL : color);

        const jump = 1 + (shot?.jump ?? 0) * HIT_JUMP;
        this.label(gate, pass?.side === side, cx, z, k, sy, jump, shot?.chars, shot ? w * LABEL_SHARE : Infinity);
      }
    });

    for (const [mesh, n] of [
      [this.panels, panels],
      [this.frames, frames],
    ] as const) {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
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

  private shownShooting(pairIndex: number, side: GateSide): ShownShooting | undefined {
    for (let i = 0; i < this.shooting.length; i++) {
      const s = this.shooting[i]!;
      if (s.pairIndex === pairIndex && s.side === side) return this.shown[i];
    }
    return undefined;
  }

  private label(gate: Gate, chosen: boolean, x: number, z: number, k: number, sy: number, jump: number, chars = 0, maxWidth = Infinity): void {
    if (chosen) {
      // The chosen value pops up and grows while the gate sinks.
      const size = (1 + k * 0.6) * jump;
      this.labels.add(gateLabel(gate), x, LABEL_Y + k * 2.2, z, LABEL_HEIGHT * size, chars, maxWidth * size);
    } else if (sy > 0.35) {
      const size = sy * jump;
      this.labels.add(gateLabel(gate), x, LABEL_Y * sy, z, LABEL_HEIGHT * size, chars, maxWidth * size);
    }
  }

  private post(i: number, x: number, z: number, h: number): void {
    this.place(this.frames, i, x, 0, z, POST_SIZE, h, POST_SIZE);
    this.frames.setColorAt(i, FRAME);
  }

  private place(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    this.dummy.position.set(x, y, z);
    this.dummy.scale.set(sx, Math.max(sy, 1e-4), sz);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(i, this.dummy.matrix);
  }
}

/** Characters of the longest number a shooting gate can show on its way to its maximum. */
function longestLabel(gate: ShootingGate): number {
  return Math.max(gateLabel(gate).length, gateLabel({ ...gate, value: gate.max }).length);
}
