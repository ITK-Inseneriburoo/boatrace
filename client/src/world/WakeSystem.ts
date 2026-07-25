import * as THREE from "three";

/**
 * Kiiluvee jälg: maailmafikseeritud ülalt-alla render-target kogu raja ala
 * kohta. Iga paat templib ahtrisse heledaid laike; kaader haaval hääbub
 * poolläbipaistva musta quadiga. Ookeanishader loeb sealt vahuintensiivsust.
 */
/** Hääbumise ajakonstant (s): jälg langeb ~5%-ni umbes 8 sekundiga */
const FADE_TAU = 2.4;
/** Kelvini kiiluvee poolnurk ~19,5° → tan ≈ 0,354 */
const KELVIN_SPREAD = 0.354;
/** Templite arv: 3 paati × ~8 mängijat + varu */
const STAMP_COUNT = 32;

export class WakeSystem {
  readonly texture: THREE.Texture;
  readonly worldMin: number;
  readonly worldSize: number;
  /** RT külg pikslites — astmevahetusel on vaja teada, kas ehitada uus */
  readonly res: number;

  private rt: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private fadeQuad: THREE.Mesh;
  private stamps: THREE.Mesh[] = [];
  private stampCursor = 0;
  private stampGeo: THREE.PlaneGeometry;
  private wedgeTex: THREE.CanvasTexture;

  constructor(worldSize: number, res = 2048) {
    this.res = res;
    this.worldSize = worldSize;
    this.worldMin = -worldSize / 2;
    this.rt = new THREE.WebGLRenderTarget(res, res, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.texture = this.rt.texture;

    const half = worldSize / 2;
    this.camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 50);
    this.camera.position.set(0, 10, 0);
    // Ülalt alla: ekraani parem = +X, tekstuuri v=1 = maailma -Z
    // (ookeanishaderis kompenseeritakse negatiivse v-skaalaga)
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(0, 0, 0);

    // Hääbumiskiht. Läbipaistmatus arvutatakse kaadri kestusest (vt render),
    // muidu elaks jälg 120 Hz ekraanil poole lühemalt kui 60 Hz omal.
    this.fadeQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(worldSize, worldSize),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0,
        depthTest: false,
      }),
    );
    this.fadeQuad.rotation.x = -Math.PI / 2;
    this.fadeQuad.position.y = 1;
    this.fadeQuad.renderOrder = 0;
    this.scene.add(this.fadeQuad);

    // Templid: taaskasutatav hulk Kelvini kiiluvee kiile.
    // NB: igal templil on OMA materjal. Varem jagasid kõik üht ja `stamp()`
    // seadis sellele opacity — nii määras viimasena tembeldatud paat kogu
    // kaadri kõigi paatide jälje tugevuse.
    this.stampGeo = new THREE.PlaneGeometry(1, 1);
    this.wedgeTex = kelvinWedgeTexture();
    for (let i = 0; i < STAMP_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.wedgeTex,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthTest: false,
      });
      const m = new THREE.Mesh(this.stampGeo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 2;
      m.visible = false;
      m.renderOrder = 1;
      this.scene.add(m);
      this.stamps.push(m);
    }
  }

  /** Alusta kaadrit: peida templid */
  begin(): void {
    for (const s of this.stamps) s.visible = false;
    this.stampCursor = 0;
  }

  /**
   * Templi paadi kiiluvesi (kutsu iga paadi kohta).
   *
   * Tempel on Kelvini kiil: tipp ahtris, kaks haru laiali taha. Järjestikused
   * templid kattuvad ja moodustavad pideva V. Varem oli see ümar laik, millest
   * tekkis lihtsalt lai vahutriip ilma suunata.
   */
  stamp(x: number, z: number, yaw: number, speedRatio: number, slip = 0): void {
    if (speedRatio < 0.15 || this.stampCursor >= this.stamps.length) return;
    const s = this.stamps[this.stampCursor++];
    s.visible = true;

    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    // Kiil ulatub ahtrist taha; quad'i kese on poole pikkuse võrra tagapool
    const len = 7.5 + speedRatio * 7;
    const back = 2.2 + len / 2;
    s.position.set(x - fx * back, 2, z - fz * back);
    s.rotation.z = -yaw;
    // Triivides läheb jälg laiemaks ja tugevamaks — kere lükkab vett külje ette
    const widen = 1 + slip * 0.9;
    s.scale.set(len * KELVIN_SPREAD * 2 * widen, len, 1);
    (s.material as THREE.MeshBasicMaterial).opacity =
      0.14 + speedRatio * 0.26 + slip * 0.12;
  }

  /** Renderda jälje uuendus (kutsu pärast kõiki stamp() kutseid) */
  render(renderer: THREE.WebGLRenderer, dt: number): void {
    // Eksponentsiaalne hääbumine ajas, mitte kaadrites: jälje eluiga jääb
    // samaks 30, 60 ja 144 Hz juures.
    const fade = this.fadeQuad.material as THREE.MeshBasicMaterial;
    fade.opacity = 1 - Math.exp(-Math.min(dt, 0.25) / FADE_TAU);

    const prev = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.rt);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
    renderer.autoClear = prevAutoClear;
  }

  /** Vabasta RT ja abigeomeetria (rajavahetus loob uue süsteemi) */
  dispose(): void {
    this.rt.dispose();
    this.fadeQuad.geometry.dispose();
    (this.fadeQuad.material as THREE.Material).dispose();
    // Geomeetria ja tekstuur on jagatud, materjalid templipõhised
    this.stampGeo.dispose();
    this.wedgeTex.dispose();
    for (const s of this.stamps) (s.material as THREE.Material).dispose();
    this.stamps.length = 0;
  }

  clear(renderer: THREE.WebGLRenderer): void {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, false, false);
    renderer.setRenderTarget(prev);
  }
}

/**
 * Kelvini kiiluvee tempel. Tekstuuri v-telg jookseb ahtrist (v=0) taha (v=1);
 * see langeb kokku templi kohaliku +Y-ga pärast pöördeid (vt stamp()).
 *
 * Kiil koosneb kahest lahknevast harust (~19,5° Kelvini poolnurk) ja
 * pehmemast keskrajast nende vahel.
 */
function kelvinWedgeTexture(): THREE.CanvasTexture {
  const N = 128;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  const img = g.createImageData(N, N);

  for (let j = 0; j < N; j++) {
    // Canvas'e rida 0 on ülemine; CanvasTexture pöörab (flipY) → v = 1 seal.
    const behind = 1 - j / (N - 1); // 0 = ahtri juures, 1 = kõige kaugemal
    for (let i = 0; i < N; i++) {
      const u = (i / (N - 1)) * 2 - 1; // -1..1 külgsuunas

      // Haru asub sellel kaugusel positsioonil ±behind
      const armDist = Math.abs(Math.abs(u) - behind);
      // Haru läheb kaugemale minnes laiemaks ja tuhmimaks
      const armWidth = 0.05 + behind * 0.13;
      const arm =
        Math.max(0, 1 - armDist / armWidth) ** 1.7 * (1 - behind * 0.72);

      // Keskrada: kitsas ahtri taga, hajub laiali
      const trailWidth = 0.1 + behind * 0.42;
      const trail = Math.max(0, 1 - Math.abs(u) / trailWidth) ** 2 * (1 - behind) * 0.55;

      // Pehme sulgemine servades, et quad'i piir ei jääks nähtavaks
      const edge = Math.max(0, 1 - Math.abs(u)) ** 0.5 * (1 - behind ** 3);
      const a = Math.min(1, (arm + trail) * edge);

      const o = (j * N + i) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 255;
      img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}
