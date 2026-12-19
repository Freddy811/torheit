import * as THREE from 'three';

/**
 * Big, bold, white numbers with a dark outline (GDD "Look & Feel > Zahlen"),
 * for the army, gates, crates, enemies and the boss.
 *
 * All labels of one `NumberLabels` batch are drawn in a single draw call:
 * every character is one instanced quad that samples a shared glyph atlas.
 * The atlas texture is drawn once per page and never regenerated, so
 * changing a value only rewrites a few numbers in the instance buffers.
 * Labels always face the camera and fade with the scene's fog.
 *
 * Usage, once per frame:
 *   labels.begin();
 *   labels.add('+20', x, y, z, 1.2);
 *   labels.end();
 */

/** Characters the atlas can draw; anything else becomes a gap. */
const CHARS = '0123456789+−×÷-';
const COLS = 4;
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
}

let sharedAtlas: Atlas | null = null;

/** Draws every glyph once into a canvas texture, shared by all batches. */
function getAtlas(): Atlas {
  if (sharedAtlas) return sharedAtlas;

  const rows = Math.ceil(CHARS.length / COLS);
  const canvas = document.createElement('canvas');
  canvas.width = COLS * CELL;
  canvas.height = rows * CELL;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available for number labels');

  ctx.font = `900 ${FONT_PX}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = OUTLINE_PX;
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = FILL;

  const glyphs = new Map<string, Glyph>();
  [...CHARS].forEach((ch, i) => {
    const cx = (i % COLS) * CELL + CELL / 2;
    const cy = Math.floor(i / COLS) * CELL + CELL / 2;
    // Digits ascend higher than they descend; nudge them to the cell centre.
    ctx.strokeText(ch, cx, cy + FONT_PX * 0.04);
    ctx.fillText(ch, cx, cy + FONT_PX * 0.04);

    const px = Math.min(CELL, Math.ceil(ctx.measureText(ch).width + OUTLINE_PX));
    const u0 = (cx - px / 2) / canvas.width;
    // Canvas textures are flipped: v = 0 is the bottom row of the canvas.
    const v0 = 1 - (cy + CELL / 2) / canvas.height;
    glyphs.set(ch, { width: px / CELL, uv: [u0, v0, px / canvas.width, CELL / canvas.height] });
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  sharedAtlas = { texture, glyphs, spaceWidth: 0.3 };
  return sharedAtlas;
}

const vertexShader = /* glsl */ `
  attribute vec3 labelCenter;
  attribute vec4 glyphRect; // x, y offset and width, height, in line heights
  attribute vec4 glyphUv;   // u0, v0, du, dv
  attribute float labelHeight;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    vUv = glyphUv.xy + uv * glyphUv.zw;
    // Billboard: offset the corner in view space so the label faces the camera.
    vec4 mvPosition = modelViewMatrix * vec4(labelCenter, 1.0);
    mvPosition.xy += (glyphRect.xy + position.xy * glyphRect.zw) * labelHeight;
    gl_Position = projectionMatrix * mvPosition;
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
  private count = 0;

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
    geometry.setAttribute('labelCenter', this.center);
    geometry.setAttribute('glyphRect', this.rect);
    geometry.setAttribute('glyphUv', this.uv);
    geometry.setAttribute('labelHeight', this.height);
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
    this.mesh.visible = false;
  }

  /** Starts a new frame: forgets all labels added before. */
  begin(): void {
    this.count = 0;
  }

  /**
   * Adds a label centred at (x, y, z); `height` is the line height in world
   * units. Characters beyond `maxGlyphs` for this frame are dropped.
   */
  add(text: string, x: number, y: number, z: number, height: number): void {
    const { glyphs, spaceWidth } = this.atlas;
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
        this.height.setX(i, height);
      }
      cursor += (glyph?.width ?? spaceWidth) + KERNING;
    }
  }

  /** Uploads this frame's labels; call after the last `add`. */
  end(): void {
    const n = this.count;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    for (const [attr, size] of [
      [this.center, 3],
      [this.rect, 4],
      [this.uv, 4],
      [this.height, 1],
    ] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * size);
      attr.needsUpdate = true;
    }
  }
}
