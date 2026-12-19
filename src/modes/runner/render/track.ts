import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TrackRect } from '../../../core/logic/collision.ts';
import { obstacleReach } from '../../../core/logic/obstacles.ts';
import { sectionStart, trackLength, trackObstacles, type Track as TrackData } from '../logic/track.ts';

/** Bridge before the start line, so the camera never looks into the void. */
const LEAD_IN = 25;
const DECK_THICKNESS = 0.6;
const STRIPE_EVERY = 5;
const CURB_WIDTH = 0.22;
const CURB_HEIGHT = 0.16;
const KEEL_DEPTH = 0.9;

const DECK = ['#f4f1ea', '#ebe6dc'];
const LEAD_DECK = '#e2ddd2';
const FINALE_DECK = '#ffe6b0';
const STRIPE = '#dcd6c9';
const BOUNDARY = '#7fa2d6';
const START_LINE = '#ffffff';
const CURB = '#c8bfae';
const KEEL = '#8d9bb5';

/**
 * The track as a light floating bridge (GDD "Look & Feel"), built once from
 * the track model: it starts a little before the start line, ends after the
 * finale zone and shows each section boundary as a blue band. Sections
 * alternate in shade, the finale zone is warm.
 *
 * The deck has real holes where the abysses are (#32); obstacles-view.ts draws
 * what is inside them.
 *
 * Everything is one merged mesh with vertex colours: one draw call. Logic
 * `distance` d is drawn at z = −d.
 */
export class Track {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;

  constructor(track: TrackData) {
    const w = track.width;
    const end = trackLength(track);
    const boxes: THREE.BufferGeometry[] = [];
    const color = new THREE.Color();

    const holes = trackObstacles(track).filter((o) => o.kind === 'abyss').map(obstacleReach);
    /** Like `box`, but leaves out the holes. Boxes `width` wide around the middle of the track. */
    const deck = (from: number, to: number, width: number, top: number, height: number, hex: string) => {
      for (const r of cutHoles({ x: 0, distance: (from + to) / 2, width, depth: to - from }, holes)) {
        box(r.distance - r.depth / 2, r.distance + r.depth / 2, r.x, r.width, top, height, hex);
      }
    };
    /** Adds a box spanning `from`..`to` along the track (logic distance), centred at x, with its top at `top`. */
    const box = (from: number, to: number, x: number, width: number, top: number, height: number, hex: string) => {
      const g = new THREE.BoxGeometry(width, height, to - from).toNonIndexed();
      g.translate(x, top - height / 2, -(from + to) / 2);
      color.set(hex);
      const n = g.getAttribute('position').count;
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      boxes.push(g);
    };

    // Deck: lead-in, sections in alternating shades, finale zone.
    deck(-LEAD_IN, 0, w, 0, DECK_THICKNESS, LEAD_DECK);
    const starts: number[] = [];
    for (let i = 0; i < track.sections.length; i++) {
      const s = sectionStart(track, i);
      starts.push(s);
      deck(s, s + track.sections[i]!.length, w, 0, DECK_THICKNESS, DECK[i % 2]!);
    }
    const finale = sectionStart(track, track.sections.length);
    deck(finale, end, w, 0, DECK_THICKNESS, FINALE_DECK);

    // Cross stripes, skipping the section boundaries.
    for (let d = STRIPE_EVERY - LEAD_IN; d < end; d += STRIPE_EVERY) {
      if (starts.some((s) => Math.abs(s - d) < 1) || Math.abs(finale - d) < 1) continue;
      deck(d - 0.2, d + 0.2, w * 0.96, 0.01, 0.02, STRIPE);
    }
    // Section boundaries: start line and a blue band at every section start and the finale.
    for (const s of starts) deck(s - 0.35, s + 0.35, w, 0.015, 0.03, s === 0 ? START_LINE : BOUNDARY);
    deck(finale - 0.35, finale + 0.35, w, 0.015, 0.03, BOUNDARY);

    // Low curbs along both edges and a narrower keel underneath: the floating look.
    for (const side of [-1, 1]) {
      box(-LEAD_IN, end, side * (w / 2 - CURB_WIDTH / 2), CURB_WIDTH, CURB_HEIGHT, CURB_HEIGHT, CURB);
    }
    deck(-LEAD_IN + 1, end - 1, w * 0.7, -DECK_THICKNESS, KEEL_DEPTH, KEEL);

    const geometry = mergeGeometries(boxes);
    for (const g of boxes) g.dispose();
    if (!geometry) throw new Error('Could not build bridge geometry');
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.group.add(this.mesh);
  }
}

/** What is left of `rect` without the `holes`: rectangles that do not overlap. */
export function cutHoles(rect: TrackRect, holes: readonly TrackRect[]): TrackRect[] {
  let left = [rect];
  for (const h of holes) left = left.flatMap((r) => cutHole(r, h));
  return left;
}

function cutHole(r: TrackRect, h: TrackRect): TrackRect[] {
  const near = r.distance - r.depth / 2;
  const far = r.distance + r.depth / 2;
  const left = r.x - r.width / 2;
  const right = r.x + r.width / 2;
  const holeNear = Math.max(near, h.distance - h.depth / 2);
  const holeFar = Math.min(far, h.distance + h.depth / 2);
  const holeLeft = Math.max(left, h.x - h.width / 2);
  const holeRight = Math.min(right, h.x + h.width / 2);
  if (holeNear >= holeFar || holeLeft >= holeRight) return [r];
  const span = (x0: number, x1: number, d0: number, d1: number): TrackRect => ({
    x: (x0 + x1) / 2,
    distance: (d0 + d1) / 2,
    width: x1 - x0,
    depth: d1 - d0,
  });
  return [
    span(left, right, near, holeNear),
    span(left, holeLeft, holeNear, holeFar),
    span(holeRight, right, holeNear, holeFar),
    span(left, right, holeFar, far),
  ].filter((p) => p.width > 1e-6 && p.depth > 1e-6);
}
