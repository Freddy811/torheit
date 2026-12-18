import * as THREE from 'three';

const SEGMENT_LENGTH = 10;
const SEGMENTS = 10;
const STRIPES_PER_SEGMENT = 2;

/**
 * A light floating bridge that scrolls endlessly: deck segments and stripes
 * are recycled ahead of the army as it moves forward (towards −z).
 */
export class Track {
  readonly group = new THREE.Group();
  private readonly deck: THREE.InstancedMesh;
  private readonly stripes: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();

  constructor(readonly width: number) {
    const deckGeo = new THREE.BoxGeometry(width, 0.6, SEGMENT_LENGTH);
    const deckMat = new THREE.MeshLambertMaterial({ color: '#f4f1ea' });
    this.deck = new THREE.InstancedMesh(deckGeo, deckMat, SEGMENTS);

    const stripeGeo = new THREE.BoxGeometry(width * 0.98, 0.02, 0.5);
    const stripeMat = new THREE.MeshLambertMaterial({ color: '#d9d4c8' });
    this.stripes = new THREE.InstancedMesh(stripeGeo, stripeMat, SEGMENTS * STRIPES_PER_SEGMENT);

    this.deck.frustumCulled = false;
    this.stripes.frustumCulled = false;
    this.group.add(this.deck, this.stripes);
    this.update(0);
  }

  /** Repositions the segments around the army's forward position z. */
  update(armyZ: number): void {
    const first = Math.floor((armyZ + 2 * SEGMENT_LENGTH) / SEGMENT_LENGTH);
    for (let i = 0; i < SEGMENTS; i++) {
      const z = (first - i) * SEGMENT_LENGTH - SEGMENT_LENGTH / 2;
      this.deck.setMatrixAt(i, this.matrix.makeTranslation(0, -0.3, z));
      for (let s = 0; s < STRIPES_PER_SEGMENT; s++) {
        const sz = z - SEGMENT_LENGTH / 2 + (s + 0.5) * (SEGMENT_LENGTH / STRIPES_PER_SEGMENT);
        this.stripes.setMatrixAt(i * STRIPES_PER_SEGMENT + s, this.matrix.makeTranslation(0, 0.005, sz));
      }
    }
    this.deck.instanceMatrix.needsUpdate = true;
    this.stripes.instanceMatrix.needsUpdate = true;
  }
}
