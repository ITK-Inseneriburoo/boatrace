import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { GradeShader } from "./GradeShader";

export interface PipelineConfig {
  /** false = otse-render ilma composer'ita (madal aste); tone mapping teeb renderer */
  composer: boolean;
  /** MSAA sämplite arv composer'i värvi-RT-l (0 = väljas, siis kasuta fxaa/smaa) */
  samples: number;
  aa: "none" | "fxaa" | "smaa";
  bloom: boolean;
  gtao: boolean;
  /** Värvigrade + vinjett lõpus (üks täisekraani lugemine) */
  grade: boolean;
}

/** Ilmapõhine grade — WeatherPresets annab need ette */
export interface GradeParams {
  vignette: number;
  saturation: number;
  contrast: number;
  lift: [number, number, number];
}

export const DEFAULT_PIPELINE: PipelineConfig = {
  composer: true,
  samples: 4,
  aa: "smaa",
  bloom: true,
  gtao: false,
  grade: true,
};

/**
 * Post-processing torustik. Pass'ide järjekord:
 *   RenderPass → [GTAO] → [Bloom] → OutputPass → [SMAA/FXAA]
 * OutputPass rakendab renderer'i tone mapping'u + sRGB teisenduse lõpus;
 * AA jookseb selle JÄREL (LDR sRGB pildil, nagu peab).
 * HalfFloat + multisample RT: HDR väärtused (>1) säilivad bloom'i jaoks
 * ja WebGL2 MSAA ei kao composer'iga.
 * Ookeani shaderi tonemapping/colorspace chunk'id kompileeruvad RT-sse
 * renderdades automaatselt no-op'ideks — topelt-tonemappingut ei teki.
 */
export class PostPipeline {
  private composer: EffectComposer | null = null;
  private fxaaPass: ShaderPass | null = null;
  private gradePass: ShaderPass | null = null;
  private cfg: PipelineConfig = { ...DEFAULT_PIPELINE };
  private grade: GradeParams = {
    vignette: 0.35,
    saturation: 1.06,
    contrast: 1.04,
    lift: [0, 0.006, 0.014],
  };

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {
    // Teadlikult EI ehita siin: Game.applyGraphics kutsub kohe configure'i
    // päris astmega. Varem ehitati composer (koos SMAA ja bloom'iga) kaks
    // korda järjest, esimene kohe ka maha. render() taluvab null-composer'it.
  }

  configure(cfg: PipelineConfig): void {
    this.cfg = { ...cfg };
    this.rebuild();
  }

  private rebuild(): void {
    this.composer?.dispose();
    this.composer = null;
    this.fxaaPass = null;
    this.gradePass = null;
    if (!this.cfg.composer) return;

    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: this.cfg.samples,
    });
    const c = new EffectComposer(this.renderer, target);
    c.addPass(new RenderPass(this.scene, this.camera));

    if (this.cfg.gtao) {
      // GTAO teeb oma depth/normal RT-d ise, seega sobib multisample värvi-RT kõrvale
      const gtao = new GTAOPass(this.scene, this.camera, 1, 1);
      gtao.output = GTAOPass.OUTPUT.Default;
      c.addPass(gtao);
    }

    if (this.cfg.bloom) {
      // threshold 1.0 = ainult HDR-väärtused säravad (päikese glitter, välk),
      // mitte vaht ega valged paadid
      c.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.25, 0.4, 1.0));
    }

    c.addPass(new OutputPass());

    // Grade JÄRGNEB OutputPass'ile: vinjett ja kontrast peavad käima
    // tone-mappitud LDR-pildil, muitu sööks ACES kogu efekti ära.
    if (this.cfg.grade) {
      this.gradePass = new ShaderPass(GradeShader);
      this.applyGrade();
      c.addPass(this.gradePass);
    }

    if (this.cfg.aa === "smaa") {
      c.addPass(new SMAAPass(1, 1));
    } else if (this.cfg.aa === "fxaa") {
      this.fxaaPass = new ShaderPass(FXAAShader);
      c.addPass(this.fxaaPass);
    }

    this.composer = c;
    this.syncSize();
  }

  /** Ilma vahetumisel; väärtused jäävad alles ka pipeline'i ümberehitusel */
  setGrade(p: GradeParams): void {
    this.grade = { ...p };
    this.applyGrade();
  }

  /** Lühiajaline löögiefekt 0..1 (ChaseCamera trauma) */
  setPunch(v: number): void {
    if (this.gradePass) this.gradePass.material.uniforms.uPunch.value = v;
  }

  private applyGrade(): void {
    const u = this.gradePass?.material.uniforms;
    if (!u) return;
    u.uVignette.value = this.grade.vignette;
    u.uSaturation.value = this.grade.saturation;
    u.uContrast.value = this.grade.contrast;
    u.uLift.value = this.grade.lift;
  }

  /** Peab jooksma nii resize'il kui pixel ratio muutusel, muidu pilt udune. */
  syncSize(): void {
    if (!this.composer) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    const pr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(size.x, size.y);
    if (this.fxaaPass) {
      (this.fxaaPass.material.uniforms.resolution.value as THREE.Vector2).set(
        1 / (size.x * pr),
        1 / (size.y * pr),
      );
    }
  }

  render(_frameDt: number): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
