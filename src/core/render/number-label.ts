import * as THREE from 'three';
import { LABEL_ORDER } from './instances.ts';
import { ICONS, drawIcon, type IconId } from './weapon-icons.ts';

/**
 * Big, bold, white numbers with a dark outline (GDD "Look & Feel > Zahlen"),
 * for the army, gates, crates, enemies and the boss.
 *
 * All labels of one `NumberLabels` batch are drawn in a single draw call:
 * every character is one instanced quad that samples a shared glyph atlas.
 * The atlas texture is drawn once per page and never regenerated, so
 * changing a value only rewrites a few numbers in the instance buffers.
 * Labels always face the camera and fade with the scene's fog. None is ever
 * wider than `MAX_LABEL_SHARE` of the picture (#110).
 *
 * Usage, once per frame:
 *   labels.begin();
 *   labels.add('+20', x, y, z, 1.2);
 *   labels.end(camera); // after the camera moved
 */

/** A label takes up at most this share of the picture's width. */
export const MAX_LABEL_SHARE = 0.7;

/**
 * Line height of a label that is `width` wide per unit of height: `height`,
 * or as much less as it takes to fit into `MAX_LABEL_SHARE` of `visibleWidth`
 * (what the camera sees at the label's depth).
 */
export function fitHeight(height: number, width: number, visibleWidth: number): number {
  return Math.min(height, (Math.max(0, visibleWidth) * MAX_LABEL_SHARE) / width);
}

/** The crosshair over shooting gates (#129): drawn like a character, so it needs no draw call of its own. */
export const CROSSHAIR = '⌖';
/** Two arrows pointing outwards, over gliding gates (#25), and with the crosshair in between if it is a shooting gate, too. */
export const GLIDE_ARROWS = '◀▶';
export const GLIDE_CROSSHAIR = `◀${CROSSHAIR}▶`;
/** A shield over weapon gates, with the HP of the shield bearers to come (#164). */
export const SHIELD = '⛨';
/** Drawn by hand: the font's own looks like a "+" from afar (#145). */
const DIVIDE = '÷';
/** Characters the atlas can draw; anything else becomes a gap. Capitals for weapon names on gates and crates (#26). */
const CHARS = `0123456789+−×${DIVIDE}-%${GLIDE_ARROWS}${CROSSHAIR}${SHIELD}ABCDEFGHIJKLMNOPQRSTUVWXYZ`;
const COLS = 8;
const CELL = 128; // px per atlas cell (square)
const FONT_PX = 100;
const OUTLINE_PX = 16;
const FILL = '#ffffff';
const OUTLINE = '#1b2233';
/** Letters overlap by part of their outline, which keeps numbers compact. */
const KERNING = -0.04;

interface Glyph {
  /** Quad width relative to the line height. */
  readonly width: number;
  /** Atlas sub-rectangle in UV space: u0, v0, du, dv. */
  readonly uv: readonly [number, number, number, number];
}

interface Atlas {
  readonly texture: THREE.Texture;
  readonly glyphs: ReadonlyMap<string, Glyph>;
  readonly spaceWidth: number;
  /** Width of the widest digit. */
  readonly digitWidth: number;
}

let sharedAtlas: Atlas | null = null;

/** Draws every glyph once into a canvas texture, shared by all batches. */
function getAtlas(): Atlas {
  if (sharedAtlas) return sharedAtlas;

  const icons = Object.keys(ICONS) as IconId[];
  // The icons take up two cells each, in rows of their own below the characters.
  const charRows = Math.ceil(CHARS.length / COLS);
  const iconsPerRow = COLS / 2;
  const rows = charRows + Math.ceil(icons.length / iconsPerRow);
  const canvas = document.createElement('canvas');
  canvas.width = COLS * CELL;
  canvas.height = rows * CELL;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available for number labels');

  ctx.font = `900 ${FONT_PX}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const glyphs = new Map<string, Glyph>();
  [...CHARS].forEach((ch, i) => {
    const cx = (i % COLS) * CELL + CELL / 2;
    const cy = Math.floor(i / COLS) * CELL + CELL / 2;
    // For every character anew: the crosshair needs other pens and leaves them behind (#145).
    ctx.lineWidth = OUTLINE_PX;
    ctx.strokeStyle = OUTLINE;
    ctx.fillStyle = FILL;
    if (ch === CROSSHAIR) {
      drawCrosshair(ctx, cx, cy);
      glyphs.set(ch, glyphAt(cx, cy, CELL, canvas));
      return;
    }
    if (ch === SHIELD) {
      drawShield(ctx, cx, cy);
      glyphs.set(ch, glyphAt(cx, cy, CELL * 0.85, canvas));
      return;
    }
    if (GLIDE_ARROWS.includes(ch)) {
      drawArrow(ctx, cx, cy, ch === GLIDE_ARROWS[0] ? -1 : 1);
      glyphs.set(ch, glyphAt(cx, cy, CELL * 0.75, canvas));
      return;
    }
    const px = Math.min(CELL, Math.ceil(ctx.measureText(ch).width + OUTLINE_PX));
    if (ch === DIVIDE) {
      drawDivide(ctx, cx, cy, px);
    } else {
      // Digits ascend higher than they descend; nudge them to the cell centre.
      ctx.strokeText(ch, cx, cy + FONT_PX * 0.04);
      ctx.fillText(ch, cx, cy + FONT_PX * 0.04);
    }
    glyphs.set(ch, glyphAt(cx, cy, px, canvas));
  });

  icons.forEach((icon, i) => {
    const left = (i % iconsPerRow) * 2 * CELL;
    const top = (charRows + Math.floor(i / iconsPerRow)) * CELL;
    drawIcon(ctx, icon, left, top, CELL, FILL, OUTLINE, OUTLINE_PX);
    glyphs.set(ICONS[icon], glyphAt(left + CELL, top + CELL / 2, 2 * CELL, canvas));
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const digitWidth = Math.max(...[...'0123456789'].map((ch) => glyphs.get(ch)!.width));
  sharedAtlas = { texture, glyphs, spaceWidth: 0.3, digitWidth };
  return sharedAtlas;
}

/** The glyph in the atlas cell around (cx, cy), `px` wide. */
function glyphAt(cx: number, cy: number, px: number, canvas: HTMLCanvasElement): Glyph {
  const u0 = (cx - px / 2) / canvas.width;
  // Canvas textures are flipped: v = 0 is the bottom row of the canvas.
  const v0 = 1 - (cy + CELL / 2) / canvas.height;
  return { width: px / CELL, uv: [u0, v0, px / canvas.width, CELL / canvas.height] };
}

/** A triangle pointing left (`dir` −1) or right (1), in the colours of the numbers. */
function drawArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, dir: number): void {
  const reach = CELL * 0.22;
  ctx.beginPath();
  ctx.moveTo(cx + dir * reach, cy);
  ctx.lineTo(cx - dir * reach, cy - CELL * 0.3);
  ctx.lineTo(cx - dir * reach, cy + CELL * 0.3);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
}

/** A shield: flat top, round sides that end in a point, and a dark rib down the middle. */
function drawShield(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const top = cy - CELL * 0.34;
  const right = [[0.3, -0.34], [0.29, 0], [0.24, 0.16], [0.14, 0.28], [0, 0.38]] as const; // prettier-ignore
  ctx.beginPath();
  ctx.moveTo(cx - CELL * 0.3, top);
  for (const [x, y] of right) ctx.lineTo(cx + CELL * x, cy + CELL * y);
  for (const [x, y] of [...right].reverse().slice(1)) ctx.lineTo(cx - CELL * x, cy + CELL * y);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.fillStyle = OUTLINE;
  ctx.beginPath();
  for (const [x, y] of [[-0.03, -0.24], [0.03, -0.24], [0.03, 0.22], [-0.03, 0.22]] as const) ctx.lineTo(cx + CELL * x, cy + CELL * y); // prettier-ignore
  ctx.closePath();
  ctx.fill();
}

/**
 * A division sign as wide as the font's (`px` with its outline), but with a
 * thinner bar and bigger dots further away from it: from afar the gaps stay
 * dark, so it reads neither as "+" nor, thanks to the big dots, as "−".
 */
function drawDivide(ctx: CanvasRenderingContext2D, cx: number, cy: number, px: number): void {
  const bar = CELL * 0.1;
  const reach = px / 2 - 1.2 * OUTLINE_PX;
  const dot = CELL * 0.095;
  const dotY = CELL * 0.27;
  ctx.beginPath();
  ctx.moveTo(cx - reach, cy - bar / 2);
  ctx.lineTo(cx + reach, cy - bar / 2);
  ctx.lineTo(cx + reach, cy + bar / 2);
  ctx.lineTo(cx - reach, cy + bar / 2);
  ctx.closePath();
  for (const y of [cy - dotY, cy + dotY]) {
    ctx.moveTo(cx + dot, y);
    ctx.arc(cx, y, dot, 0, 2 * Math.PI);
    ctx.closePath();
  }
  ctx.stroke();
  ctx.fill();
}

/** Ring, four ticks and a dot that fill the cell; white with a dark outline like the numbers. */
function drawCrosshair(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const ring = CELL * 0.3;
  const inner = CELL * 0.17;
  const outer = CELL * 0.43;
  const line = CELL * 0.085;
  const outline = OUTLINE_PX * 0.75;
  for (const [color, grow] of [
    [OUTLINE, outline],
    [FILL, 0],
  ] as const) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = line + grow;
    ctx.beginPath();
    ctx.arc(cx, cy, ring, 0, 2 * Math.PI);
    ctx.stroke();
    const end = grow / 2;
    ctx.beginPath();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      ctx.moveTo(cx + dx * (inner - end), cy + dy * (inner - end));
      ctx.lineTo(cx + dx * (outer + end), cy + dy * (outer + end));
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, CELL * 0.05 + end, 0, 2 * Math.PI);
    ctx.fill();
  }
}

const vertexShader = /* glsl */ `
  attribute vec3 labelCenter;
  attribute vec4 glyphRect; // x, y offset and width, height, in line heights
  attribute vec4 glyphUv;   // u0, v0, du, dv
  attribute float labelHeight;
  attribute float labelFront;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    vUv = glyphUv.xy + uv * glyphUv.zw;
    // Billboard: offset the corner in view space so the label faces the camera.
    vec4 mvPosition = modelViewMatrix * vec4(labelCenter, 1.0);
    vec2 corner = (glyphRect.xy + position.xy * glyphRect.zw) * labelHeight;
    mvPosition.xy += corner;
    gl_Position = projectionMatrix * mvPosition;
    if (labelFront > 0.0) {
      // The quad leans back with the camera, so its upper half would be behind an
      // upright panel. Keep the picture, but take the depth from where the view ray
      // meets the upright plane labelFront before the centre (scene runs along -z).
      float cornerZ = labelCenter.z + dot(viewMatrix[2].xy, corner);
      float ratio = (cornerZ - cameraPosition.z) / (labelCenter.z + labelFront - cameraPosition.z);
      gl_Position.z += projectionMatrix[3][2] * (ratio - 1.0);
    }
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  #include <fog_pars_fragment>
  void main() {
    vec4 texel = texture2D(map, vUv);
    if (texel.a < 0.02) discard;
    gl_FragColor = texel;
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/** A batch of camera-facing number labels drawn in one draw call. */
export class NumberLabels {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly atlas = getAtlas();
  private readonly center: THREE.InstancedBufferAttribute;
  private readonly rect: THREE.InstancedBufferAttribute;
  private readonly uv: THREE.InstancedBufferAttribute;
  private readonly height: THREE.InstancedBufferAttribute;
  private readonly front: THREE.InstancedBufferAttribute;
  private count = 0;
  /** Labels of this frame, 3 numbers each: end of its glyphs, line height, width per line height. */
  private readonly sizes: Float32Array;
  private labelCount = 0;
  private readonly view = new THREE.Vector3();

  /** `maxGlyphs` caps the characters of all labels together per frame. */
  constructor(readonly maxGlyphs = 256) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);

    const dynamic = (size: number) => {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(maxGlyphs * size), size);
      attr.setUsage(THREE.DynamicDrawUsage);
      return attr;
    };
    this.center = dynamic(3);
    this.rect = dynamic(4);
    this.uv = dynamic(4);
    this.height = dynamic(1);
    this.front = dynamic(1);
    this.sizes = new Float32Array(maxGlyphs * 3);
    geometry.setAttribute('labelCenter', this.center);
    geometry.setAttribute('glyphRect', this.rect);
    geometry.setAttribute('glyphUv', this.uv);
    geometry.setAttribute('labelHeight', this.height);
    geometry.setAttribute('labelFront', this.front);
    geometry.instanceCount = 0;

    const material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
      vertexShader,
      fragmentShader,
      fog: true,
      // Opaque pass with alpha-to-coverage: smooth edges with MSAA, and
      // correct depth against transparent gates in front of or behind it.
      alphaToCoverage: true,
    });
    material.uniforms.map!.value = this.atlas.texture;

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = LABEL_ORDER;
    this.mesh.visible = false;
  }

  /** Starts a new frame: forgets all labels added before. */
  begin(): void {
    this.count = 0;
    this.labelCount = 0;
  }

  /**
   * Adds a label centred at (x, y, z); `height` is the line height in world
   * units; `end` makes it smaller if the label would not fit the picture.
   * A number that counts down passes the `digits` it started with: it is then
   * fitted as if it still had them, so it does not jump with every digit it
   * loses. `maxWidth` (world units) makes the label smaller if it would be
   * wider, also counting `digits`. A label on an upright panel across the track
   * passes `front`: it is then hidden by others, and hides them, as if it stood
   * upright this far before `z`, but looks the same. Characters beyond
   * `maxGlyphs` for this frame are dropped.
   */
  add(text: string, x: number, y: number, z: number, height: number, digits = 0, maxWidth = Infinity, front = 0): void {
    const { glyphs, spaceWidth, digitWidth } = this.atlas;
    const first = this.count;
    let total = 0;
    for (const ch of text) total += (glyphs.get(ch)?.width ?? spaceWidth) + KERNING;
    total -= KERNING;

    let cursor = -total / 2;
    for (const ch of text) {
      const glyph = glyphs.get(ch);
      if (glyph && this.count < this.maxGlyphs) {
        const i = this.count++;
        this.center.setXYZ(i, x, y, z);
        this.rect.setXYZW(i, cursor, -0.5, glyph.width, 1);
        this.uv.setXYZW(i, ...glyph.uv);
        this.front.setX(i, front);
      }
      cursor += (glyph?.width ?? spaceWidth) + KERNING;
    }
    if (this.count === first) return;
    // All digits count as the widest one: else the fit would change with every digit.
    const widest = Math.max(text.length, digits) * (digitWidth + KERNING) - KERNING;
    const l = 3 * this.labelCount++;
    this.sizes[l] = this.count;
    const width = Math.max(total, widest);
    this.sizes[l + 1] = Math.min(height, maxWidth / width);
    this.sizes[l + 2] = width;
  }

  /**
   * Fits this frame's labels into the picture of `camera` and uploads them;
   * call after the last `add` and after the camera moved.
   */
  end(camera: THREE.PerspectiveCamera): void {
    camera.updateMatrixWorld();
    for (let l = 0, i = 0; l < this.labelCount; l++) {
      const end = this.sizes[3 * l]!;
      const height = this.sizes[3 * l + 1]!;
      const width = this.sizes[3 * l + 2]!;
      const depth = -this.view.fromBufferAttribute(this.center, i).applyMatrix4(camera.matrixWorldInverse).z;
      const fitted = fitHeight(height, width, (2 * depth) / camera.projectionMatrix.elements[0]!);
      for (; i < end; i++) this.height.setX(i, fitted);
    }
    const n = this.count;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    for (const [attr, size] of [
      [this.center, 3],
      [this.rect, 4],
      [this.uv, 4],
      [this.height, 1],
      [this.front, 1],
    ] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * size);
      attr.needsUpdate = true;
    }
  }
}
