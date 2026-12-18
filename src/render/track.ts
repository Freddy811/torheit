import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sectionStart, trackLength, type Track as TrackData } from '../logic/track.ts';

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
    box(-LEAD_IN, 0, 0, w, 0, DECK_THICKNESS, LEAD_DECK);
    const starts: number[] = [];
    for (let i = 0; i < track.sections.length; i++) {
      const s = sectionStart(track, i);
      starts.push(s);
      box(s, s + track.sections[i]!.length, 0, w, 0, DECK_THICKNESS, DECK[i % 2]!);
    }
    const finale = sectionStart(track, track.sections.length);
    box(finale, end, 0, w, 0, DECK_THICKNESS, FINALE_DECK);

    // Cross stripes, skipping the section boundaries.
    for (let d = STRIPE_EVERY - LEAD_IN; d < end; d += STRIPE_EVERY) {
      if (starts.some((s) => Math.abs(s - d) < 1) || Math.abs(finale - d) < 1) continue;
      box(d - 0.2, d + 0.2, 0, w * 0.96, 0.01, 0.02, STRIPE);
    }
    // Section boundaries: start line and a blue band at every section start and the finale.
    for (const s of starts) box(s - 0.35, s + 0.35, 0, w, 0.015, 0.03, s === 0 ? START_LINE : BOUNDARY);
    box(finale - 0.35, finale + 0.35, 0, w, 0.015, 0.03, BOUNDARY);

    // Low curbs along both edges and a narrower keel underneath: the floating look.
    for (const side of [-1, 1]) {
      box(-LEAD_IN, end, side * (w / 2 - CURB_WIDTH / 2), CURB_WIDTH, CURB_HEIGHT, CURB_HEIGHT, CURB);
    }
    box(-LEAD_IN + 1, end - 1, 0, w * 0.7, -DECK_THICKNESS, KEEL_DEPTH, KEEL);

    const geometry = mergeGeometries(boxes);
    for (const g of boxes) g.dispose();
    if (!geometry) throw new Error('Could not build bridge geometry');
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.group.add(this.mesh);
  }
}
