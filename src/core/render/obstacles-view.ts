import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  FIGURE_RADIUS,
  hammerLift,
  obstacleReach,
  obstacleShift,
  type Obstacle,
  type ObstacleKind,
} from '../logic/obstacles.ts';

const STEEL = '#8b95a8';
const STEEL_DARK = '#3b4356';
const GROOVE = '#232938';
const PLATE = '#7a8296';
const RED = '#e0322b';
const YELLOW = '#ffc91f';
const BLACK = '#22252e';
const WOOD = '#8a5a32';
const PIT_TOP = '#333a4e';
const PIT_BOTTOM = '#05060a';

/** Plates and warning stripes lie this high, above the stripes of the bridge. */
const PLATE_TOP = 0.035;
/** The walls of an abyss reach down this far, below the deck and its keel. */
const PIT_DEPTH = 1.6;
/** Length of one warning stripe. */
const STRIPE = 0.35;

/** The blade is round, so its widest part is this high above the ground (share of its width). */
const SAW_HEIGHT = 0.16;
const SAW_SPIN = 14; // radians/s

/** Head height, and the way from the hinge to the middle of the head (shares of the hammer's width). */
const HEAD_HEIGHT = 0.55;
const ARM = 0.95;
/** Angle of the arm when the hammer is all the way up. */
const ARM_UP = 1.15;

/** Moving parts further ahead than this (at zoom 1) are lost in the fog, further behind out of the picture. */
const AHEAD = 95;
const BEHIND = 14;

/**
 * Obstacles (GDD "Hindernisse", #32). The logic (logic/obstacles.ts) decides
 * where they are and when they hurt, this only draws it, at the time it is
 * given: what looks dangerous has the size of the ground it covers. The
 * warning stripes reach `FIGURE_RADIUS` further, as far as a figure is touched.
 *
 * Draw calls: one for everything that stays in place, abysses included, and
 * one for each kind of moving part in sight (saw, hammer, roller). None
 * without obstacles. Nothing is allocated per frame.
 */
export class ObstaclesView {
  readonly group = new THREE.Group();
  /** The moving parts of each kind in the level, as one mesh. */
  readonly parts: Partial<Record<ObstacleKind, THREE.InstancedMesh>> = {};
  private readonly dummy = new THREE.Object3D();

  constructor(
    private readonly obstacles: readonly Obstacle[],
    trackWidth: number,
  ) {
    if (obstacles.length === 0) return;
    this.dummy.rotation.order = 'YXZ'; // a hammer on the left is turned round first
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.group.add(new THREE.Mesh(createGround(obstacles, trackWidth), material));
    for (const kind of Object.keys(PART_GEOMETRY) as (keyof typeof PART_GEOMETRY)[]) {
      const count = obstacles.filter((o) => o.kind === kind).length;
      if (count === 0) continue;
      const mesh = new THREE.InstancedMesh(PART_GEOMETRY[kind](), material, count);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      this.parts[kind] = mesh;
      this.group.add(mesh);
    }
  }

  /** Places the moving parts where they are at `time` (`level.shown.time`). `zoom`: the camera's, it sees further then. */
  update(time: number, armyDistance: number, zoom = 1): void {
    const { parts, dummy } = this;
    for (const kind in parts) parts[kind as ObstacleKind]!.count = 0;
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i]!;
      const mesh = parts[o.kind];
      if (!mesh || o.z - armyDistance > AHEAD * zoom || armyDistance - o.z > BEHIND * zoom) continue;
      const shift = obstacleShift(o, time);
      if (o.kind === 'saw') {
        dummy.position.set(o.x + shift, SAW_HEIGHT * o.width, -o.z);
        dummy.rotation.set(0, 0, -time * SAW_SPIN);
        dummy.scale.set(o.width, o.width, o.depth);
      } else if (o.kind === 'hammer') {
        const right = hingeSide(o) > 0;
        dummy.position.set(hingeX(o), (HEAD_HEIGHT / 2) * o.width, -o.z);
        dummy.rotation.set(0, right ? 0 : Math.PI, -ARM_UP * hammerLift(o, time));
        dummy.scale.set(o.width, o.width, o.depth);
      } else {
        dummy.position.set(o.x, o.depth / 2, -o.z - shift);
        dummy.rotation.set(-shift / (o.depth / 2), 0, 0); // rolls without slipping
        dummy.scale.set(o.width, o.depth, o.depth);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++, dummy.matrix);
    }
    for (const kind in parts) {
      const mesh = parts[kind as ObstacleKind]!;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.visible;
    }
  }
}

/** A hammer swings up over the nearer edge of the bridge: away from the side the army escapes to. */
function hingeSide(o: Obstacle): 1 | -1 {
  return o.x < 0 ? -1 : 1;
}

function hingeX(o: Obstacle): number {
  return o.x + hingeSide(o) * ARM * o.width;
}

// --- Moving parts. Each covers 1 × 1 on the ground and is scaled to its obstacle.

const PART_GEOMETRY = { saw: createSaw, hammer: createHammer, roller: createRoller };

/** A disc facing the camera, its middle at the origin, with red marks so that one sees it spin. */
function createSaw(): THREE.BufferGeometry {
  const teeth = 14;
  const outline = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * 2 * Math.PI;
    const b = ((i + 0.75) / teeth) * 2 * Math.PI; // leaning teeth
    outline[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * 0.4, Math.sin(a) * 0.4);
    outline.lineTo(Math.cos(b) * 0.5, Math.sin(b) * 0.5);
  }
  outline.closePath();
  const disc = new THREE.ExtrudeGeometry(outline, { depth: 0.4, bevelEnabled: false }).translate(0, 0, -0.2);
  const hub = new THREE.CylinderGeometry(0.13, 0.13, 1, 8).rotateX(Math.PI / 2);
  const marks = [0, 1, 2].map((i) =>
    new THREE.BoxGeometry(0.2, 0.07, 0.5).translate(0.26, 0, 0).rotateZ((i / 3) * 2 * Math.PI),
  );
  return merge([painted(disc, STEEL), painted(hub, RED), ...marks.map((m) => painted(m, RED))]);
}

/** Head down, the hinge at the origin, the head to its left. */
function createHammer(): THREE.BufferGeometry {
  const head = new THREE.BoxGeometry(0.92, HEAD_HEIGHT * 0.6, 0.92).translate(-ARM, 0, 0);
  const cap = (side: number) => new THREE.BoxGeometry(1, HEAD_HEIGHT * 0.2, 1).translate(-ARM, side * HEAD_HEIGHT * 0.4, 0);
  const arm = new THREE.BoxGeometry(ARM - 0.4, 0.14, 0.16).translate(-(ARM - 0.4) / 2, 0, 0);
  const hinge = new THREE.CylinderGeometry(0.12, 0.12, 0.34, 8).rotateX(Math.PI / 2);
  return merge([painted(head, STEEL_DARK), painted(cap(-1), RED), painted(cap(1), RED), painted(arm, WOOD), painted(hinge, STEEL)]);
}

/** A drum across the track with its middle at the origin and spikes as far out as it touches. */
function createRoller(): THREE.BufferGeometry {
  const radius = 0.4;
  const drum = new THREE.CylinderGeometry(radius, radius, 0.96, 10).rotateZ(Math.PI / 2);
  const parts = [painted(drum, STEEL_DARK)];
  for (const side of [-1, 1]) {
    parts.push(painted(new THREE.CylinderGeometry(radius + 0.03, radius + 0.03, 0.08, 10).rotateZ(Math.PI / 2).translate(side * 0.46, 0, 0), RED));
  }
  const rows = 5;
  const around = 6;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < around; i++) {
      const spike = new THREE.ConeGeometry(0.1, 0.16, 4).scale(0.5, 1, 1); // the drum is twice as wide as deep
      spike.translate(-0.34 + r * 0.17, 0.42, 0).rotateX(((i + (r % 2) / 2) / around) * 2 * Math.PI);
      parts.push(painted(spike, STEEL));
    }
  }
  return merge(parts);
}

// --- Everything that stays in place.

function createGround(obstacles: readonly Obstacle[], trackWidth: number): THREE.BufferGeometry {
  const edge = trackWidth / 2;
  const parts: THREE.BufferGeometry[] = [];

  /** A flat box spanning x0..x1 sideways and d0..d1 along the track, cut off at the edge of the bridge. */
  const slab = (x0: number, x1: number, d0: number, d1: number, top: number, height: number, hex: string) => {
    const left = Math.max(-edge, x0);
    const right = Math.min(edge, x1);
    if (right - left < 1e-3) return;
    const g = new THREE.BoxGeometry(right - left, height, d1 - d0);
    parts.push(painted(g.translate((left + right) / 2, top - height / 2, -(d0 + d1) / 2), hex));
  };
  /** Yellow and black stripes around x0..x1, d0..d1, as wide as a figure standing there is touched. */
  const warning = (x0: number, x1: number, d0: number, d1: number) => {
    const r = FIGURE_RADIUS;
    const across = Math.max(2, Math.round((x1 - x0 + 2 * r) / STRIPE));
    const along = Math.max(1, Math.round((d1 - d0) / STRIPE));
    for (let i = 0; i < across; i++) {
      const from = x0 - r + ((x1 - x0 + 2 * r) * i) / across;
      const to = x0 - r + ((x1 - x0 + 2 * r) * (i + 1)) / across;
      const hex = i % 2 === 0 ? YELLOW : BLACK;
      slab(from, to, d0 - r, d0, PLATE_TOP, 0.04, hex);
      slab(from, to, d1, d1 + r, PLATE_TOP, 0.04, hex);
    }
    for (let i = 0; i < along; i++) {
      const from = d0 + ((d1 - d0) * i) / along;
      const to = d0 + ((d1 - d0) * (i + 1)) / along;
      const hex = i % 2 === 0 ? BLACK : YELLOW;
      slab(x0 - r, x0, from, to, PLATE_TOP, 0.04, hex);
      slab(x1, x1 + r, from, to, PLATE_TOP, 0.04, hex);
    }
  };

  for (const o of obstacles) {
    const reach = obstacleReach(o);
    const x0 = reach.x - reach.width / 2;
    const x1 = reach.x + reach.width / 2;
    const d0 = reach.distance - reach.depth / 2;
    const d1 = reach.distance + reach.depth / 2;
    warning(x0, x1, d0, d1);
    if (o.kind === 'abyss') {
      parts.push(createPit(reach.width - 0.02, reach.depth - 0.02).translate(reach.x, 0, -reach.distance));
      continue;
    }
    // The ground it sweeps over: a slot for the saw, a landing place for the hammer, a lane for the roller.
    slab(x0, x1, d0, d1, PLATE_TOP - 0.01, 0.03, o.kind === 'saw' ? GROOVE : PLATE);
    if (o.kind === 'hammer') {
      // The hinge is held by a beam that comes out from under the bridge.
      const x = hingeX(o);
      const height = (HEAD_HEIGHT / 2 + 0.1) * o.width;
      const post = new THREE.BoxGeometry(0.3, height + 0.5, 0.12);
      for (const side of [-1, 1]) {
        parts.push(painted(post.clone().translate(x, (height - 0.5) / 2, -o.z + side * 0.24 * o.depth), STEEL_DARK));
      }
      post.dispose();
      const beam = new THREE.BoxGeometry(Math.abs(x) - edge + 1, 0.25, 0.6 * o.depth);
      if (Math.abs(x) > edge) {
        parts.push(painted(beam.translate(Math.sign(x) * ((Math.abs(x) + edge - 0.7) / 2), -0.42, -o.z), STEEL_DARK));
      }
    }
  }
  return merge(parts);
}

/** The inside of a hole in the ground (a little smaller, to hide the cut edges of the bridge), darker and darker. A figure that fell is hidden by its floor. */
function createPit(width: number, depth: number): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(width, PIT_DEPTH, depth).toNonIndexed().translate(0, -PIT_DEPTH / 2, 0);
  const top = new THREE.Color(PIT_TOP);
  const bottom = new THREE.Color(PIT_BOTTOM);
  const color = new THREE.Color();
  const from = box.getAttribute('position');
  const positions: number[] = [];
  const colors: number[] = [];
  for (let v = 0; v < from.count; v += 3) {
    if (from.getY(v) === 0 && from.getY(v + 1) === 0 && from.getY(v + 2) === 0) continue; // no lid
    for (const k of [v, v + 2, v + 1]) {
      // The other way round: seen from the inside.
      positions.push(from.getX(k), from.getY(k), from.getZ(k));
      color.lerpColors(top, bottom, -from.getY(k) / PIT_DEPTH);
      colors.push(color.r, color.g, color.b);
    }
  }
  box.dispose();
  const pit = new THREE.BufferGeometry();
  pit.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  pit.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  pit.computeVertexNormals();
  return pit;
}

/** `geometry` in one colour, ready for `merge`. */
function painted(geometry: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.deleteAttribute('uv');
  const color = new THREE.Color(hex);
  const colors = new Float32Array(g.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  if (!merged) throw new Error('Could not build obstacle geometry');
  merged.computeVertexNormals();
  return merged;
}
