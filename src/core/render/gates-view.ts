import * as THREE from 'three';
import type { GateEvent, GatePair, GateSide } from '../logic/gate-pairs.ts';
import { gateLabel, isGoodGate, type Gate } from '../logic/gates.ts';
import type { NumberLabels } from './number-label.ts';

const GATE_HEIGHT = 2.6;
const POST_SIZE = 0.22;
const BEAM_HEIGHT = 0.2;
const LABEL_Y = 1.4;
const LABEL_HEIGHT = 1.5;
const GOOD = new THREE.Color('#2f8bff');
const BAD = new THREE.Color('#ff3344');
const FRAME = new THREE.Color('#ffffff');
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

/**
 * Draws the gate pairs of a track as blue (good) or red (bad) transparent
 * panels in white frames, with the gate's value as a big number label.
 * A passed pair sinks into the bridge while the chosen gate's number pops up.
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

  constructor(
    private readonly pairs: readonly GatePair[],
    private readonly trackWidth: number,
    private readonly labels: NumberLabels,
  ) {
    const capacity = Math.max(1, pairs.length);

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

  /** Forgets which pairs were passed (new run). */
  reset(): void {
    this.passed.clear();
  }

  /** Feed the events of `updateGatePairs` so passed pairs react. */
  handle(events: readonly GateEvent[], time: number): void {
    for (const e of events) {
      if (e.type === 'gate') this.passed.set(e.pairIndex, { side: e.side, gate: e.gate, time });
    }
  }

  /** Positions gates around the army and adds their labels to the batch. */
  update(armyDistance: number, time: number): void {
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
        // A shooting gate shows its start value until it is passed; its live value comes with #24.
        const gate = pass?.side === side ? pass.gate : pair[side];
        const x0 = side === 'left' ? -half : split;
        const x1 = side === 'left' ? split : half;
        const cx = (x0 + x1) / 2;
        const w = x1 - x0 - POST_SIZE;
        const color = isGoodGate(gate) ? GOOD : BAD;

        this.place(this.panels, panels, cx, 0, z, w, h, 1);
        this.panels.setColorAt(panels++, color);
        this.place(this.frames, frames, cx, h - BEAM_HEIGHT * sy, z, w, BEAM_HEIGHT * sy, POST_SIZE);
        this.frames.setColorAt(frames++, color);

        this.label(gate, pass?.side === side, cx, z, k, sy);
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

  private label(gate: Gate, chosen: boolean, x: number, z: number, k: number, sy: number): void {
    if (chosen) {
      // The chosen value pops up and grows while the gate sinks.
      this.labels.add(gateLabel(gate), x, LABEL_Y + k * 2.2, z, LABEL_HEIGHT * (1 + k * 0.6));
    } else if (sy > 0.35) {
      this.labels.add(gateLabel(gate), x, LABEL_Y * sy, z, LABEL_HEIGHT * sy);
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
