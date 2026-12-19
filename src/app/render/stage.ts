import * as THREE from 'three';

/** Renderer, scene, camera and lights, sized to the 9:16 container. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly fog: THREE.Fog;
  readonly camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 200);
  private readonly resizeObserver: ResizeObserver;

  constructor(readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    const sky = new THREE.Color('#9fd3ff');
    this.scene.background = sky;
    this.fog = new THREE.Fog(sky, 40, 90);
    this.scene.fog = this.fog;

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#7a8fb0', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.8);
    sun.position.set(4, 10, 6);
    this.scene.add(sun);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
