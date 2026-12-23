import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Helpers for effects and icons that are drawn as instances of one merged low-poly geometry. */

/**
 * `renderOrder` of explosions, and of the number labels after them:
 * both come after everything solid, and an effect never covers a number (#28).
 */
export const EFFECT_ORDER = 1;
/** What was in a crate is drawn between them: the splinters around it never cover it (#42). */
export const CONTENT_ORDER = 1.5;
export const LABEL_ORDER = 2;

/** Range for `uploadFirst`, one per attribute and reused every frame. */
export interface UploadRange {
  start: number;
  count: number;
}

/**
 * Marks only the first `count` instances for upload instead of the whole
 * pool. `range` is reused; `addUpdateRange` would allocate one per call.
 */
export function uploadFirst(attribute: THREE.InstancedBufferAttribute, count: number, range: UploadRange): void {
  range.count = count * attribute.itemSize;
  attribute.clearUpdateRanges();
  attribute.updateRanges.push(range);
  attribute.needsUpdate = true;
}

/** `geometry` in one colour (as vertex colours), ready for `merge`. With `alpha` the colours get a fourth component. */
export function colored(geometry: THREE.BufferGeometry, color: THREE.Color, alpha?: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  const n = g.getAttribute('position').count;
  const size = alpha === undefined ? 3 : 4;
  const colors = new Float32Array(n * size);
  for (let i = 0; i < n; i++) {
    color.toArray(colors, i * size);
    if (alpha !== undefined) colors[i * size + 3] = alpha;
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, size));
  return g;
}

/** Joins `colored` parts into one flat-shaded geometry and frees them. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Could not merge the geometry');
  merged.computeVertexNormals();
  return merged;
}
