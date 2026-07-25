import * as THREE from "three";
import type { TrackDef } from "@shared/tracks";
import { getWaveHeight, type WaveSet } from "@shared/waves";
import { mulberry32 } from "@shared/math";
import { Terrain } from "./Terrain";
import { BuoyField, type BuoyInstance } from "./props/Buoys";
import { buildRampMesh, rampSurfaceHeight, type RampInstance } from "./props/Ramp";
import { buildObstacleMeshes, obstacleTopY, type PlacedObstacle } from "./props/Obstacles";
import { buildVegetation } from "./props/Vegetation";
import { buildProp } from "./props/Harbor";
import { buildFlagPole, updateFlags } from "./props/Flags";
import { TrackScenery } from "./props/Scenery";
import { bannerTexture } from "../core/Brand";
import { boostRingTexture, checkerTexture } from "./props/propTextures";
import { fitToBox, loadModel, wrapRotated } from "../core/Assets";
import type { ColliderSet } from "../sim/Collisions";

export interface Gate {
  index: number;
  center: THREE.Vector3;
  /** sõidusuund väravas (ühikvektor XZ) */
  dirX: number;
  dirZ: number;
  width: number;
  left: THREE.Vector2;
  right: THREE.Vector2;
}

export interface BoostPad {
  index: number;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  radius: number;
  power: number;
  phase: number;
  mesh: THREE.Group;
}

/**
 * Ehitab rajadefinitsioonist maailma: maastik, väravad (poipaarid),
 * rambid, takistused, propid, kollisioonid, spawn-punktid.
 */
export class TrackWorld {
  readonly group = new THREE.Group();
  readonly terrain: Terrain;
  readonly gates: Gate[] = [];
  readonly colliders: ColliderSet = { circles: [], segments: [] };
  readonly ramps: RampInstance[] = [];
  readonly boosts: BoostPad[] = [];
  readonly curve: THREE.CatmullRomCurve3;
  /** minimapi jaoks */
  readonly polyline: THREE.Vector2[] = [];

  private punaneField: BuoyField;
  private rohelineField: BuoyField;
  private startField: BuoyField;
  private scenery: TrackScenery;
  /** Boost-padjade noolte materjal — tekstuuri nihe keritakse update'is */
  private boostStrip: THREE.MeshBasicMaterial | null = null;
  /** Stardipuu lampide materjalid (kaar laaditakse asünkroonselt) */
  private startLamps: THREE.MeshStandardMaterial[] = [];
  private startLightState: { lit: number; go: boolean } | null = null;

  constructor(public def: TrackDef) {
    this.curve = new THREE.CatmullRomCurve3(
      def.route.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      "catmullrom",
      0.5,
    );

    const SAMPLES = 512;
    for (let i = 0; i < SAMPLES; i++) {
      const p = this.curve.getPointAt(i / SAMPLES);
      this.polyline.push(new THREE.Vector2(p.x, p.z));
    }

    // Maastik
    this.terrain = new Terrain(def, this.polyline);
    this.group.add(this.terrain.mesh);
    this.scenery = new TrackScenery(def.id, def.seed, this.terrain);
    this.group.add(this.scenery.group);

    // Väravad: stardijoon (t=0, ruuduline) + tavaväravad def-ist
    const punane: BuoyInstance[] = [];
    const roheline: BuoyInstance[] = [];
    const start: BuoyInstance[] = [];
    const rnd = mulberry32(def.seed + 1);

    const gateDefs = [{ t: 0, offset: 0, width: def.routeWidth + 4 }, ...def.gates];
    gateDefs.forEach((gd, index) => {
      const center = this.curve.getPointAt(gd.t);
      const tangent = this.curve.getTangentAt(gd.t).normalize();
      // Sõidusuunas vasakule: (+dirZ, -dirX); paremale: (-dirZ, +dirX)
      const nx = tangent.z, nz = -tangent.x;
      const offset = gd.offset ?? 0;
      const p = center.clone().add(new THREE.Vector3(nx * offset, 0, nz * offset));
      const w = gd.width ?? 22;
      const left = new THREE.Vector2(p.x + nx * (w / 2), p.z + nz * (w / 2));
      const right = new THREE.Vector2(p.x - nx * (w / 2), p.z - nz * (w / 2));
      this.gates.push({
        index,
        center: p.clone(),
        dirX: tangent.x,
        dirZ: tangent.z,
        width: w,
        left,
        right,
      });
      if (index === 0) {
        start.push({ x: left.x, z: left.y, phase: rnd() * 6, gateIndex: 0 });
        start.push({ x: right.x, z: right.y, phase: rnd() * 6, gateIndex: 0 });
      } else {
        // Meresõidu loogika: punane vasakul, roheline paremal
        punane.push({ x: left.x, z: left.y, phase: rnd() * 6, gateIndex: index });
        roheline.push({ x: right.x, z: right.y, phase: rnd() * 6, gateIndex: index });
      }
      // Poid pehmete takistustena
      this.colliders.circles.push({ x: left.x, z: left.y, r: 0.7, soft: true });
      this.colliders.circles.push({ x: right.x, z: right.y, r: 0.7, soft: true });
    });

    this.punaneField = new BuoyField(punane, 0xd7263d, 0xff7a8a);
    this.rohelineField = new BuoyField(roheline, 0x1b9e4b, 0x7dffab);
    this.startField = new BuoyField(start, 0xf2f2f2, 0xfff8c4);
    this.group.add(this.punaneField.mesh, this.rohelineField.mesh, this.startField.mesh);

    // Finišikaar stardijoonele (Kenney gate-finish, kui saadaval)
    const g0 = this.gates[0];
    void loadModel("gate-finish").then((m) => {
      if (!m) return;
      // Kaare ava peab jääma risti sõidusuunaga: pikem horisontaaltelg = sild
      const box = new THREE.Box3().setFromObject(m);
      const dims = new THREE.Vector3();
      box.getSize(dims);
      const spanRot = dims.z > dims.x ? Math.PI / 2 : 0;
      const wrapped = wrapRotated(m, spanRot);
      // Lai värav ühtlase skaalaga veniks 20m kõrguseks — piira kõrgus
      fitToBox(wrapped, g0.width * 1.05, 7.5, 2.6);
      wrapped.position.y -= 0.25;
      const place = new THREE.Group();
      place.add(wrapped);
      place.position.set(g0.center.x, 0, g0.center.z);
      place.rotation.y = Math.atan2(g0.dirX, g0.dirZ);
      this.group.add(place);
      this.buildStartGantry(place, g0.width);

      // ITK bänner kaare alla — kaks kihti, et logo oleks mõlemalt poolt
      // õigetpidi (DoubleSide näitas tagant peegelpilti)
      void bannerTexture().then((tex) => {
        if (!tex) return;
        const bGeo = new THREE.PlaneGeometry(g0.width * 0.5, g0.width * 0.0625);
        const banner = new THREE.Mesh(
          bGeo,
          new THREE.MeshStandardMaterial({ map: tex, side: THREE.FrontSide, roughness: 0.7 }),
        );
        const mirrored = tex.clone();
        mirrored.wrapS = THREE.RepeatWrapping;
        mirrored.repeat.x = -1;
        mirrored.needsUpdate = true;
        banner.add(
          new THREE.Mesh(
            bGeo,
            new THREE.MeshStandardMaterial({ map: mirrored, side: THREE.BackSide, roughness: 0.7 }),
          ),
        );
        banner.position.y = 4.9;
        // Esikülg lähenevate sõitjate poole (nad tulevad -Z suunast)
        banner.rotation.y = Math.PI;
        place.add(banner);
      });
    });

    // ITK lipumastid stardijoone kõrvale
    {
      const nx = g0.dirZ, nz = -g0.dirX;
      for (const s of [-1, 1]) {
        const flag = buildFlagPole(7);
        flag.position.set(
          g0.center.x + s * nx * (g0.width / 2 + 3.5),
          0,
          g0.center.z + s * nz * (g0.width / 2 + 3.5),
        );
        flag.rotation.y = Math.atan2(g0.dirX, g0.dirZ);
        this.group.add(flag);
      }
    }

    // Rambid
    for (const rd of def.ramps) {
      const p = this.curve.getPointAt(rd.t);
      const tangent = this.curve.getTangentAt(rd.t).normalize();
      const nx = tangent.z, nz = -tangent.x;
      const inst: RampInstance = {
        x: p.x + nx * rd.offset,
        z: p.z + nz * rd.offset,
        dirX: tangent.x,
        dirZ: tangent.z,
        width: rd.width ?? 7,
        length: rd.length ?? 13,
        height: rd.height ?? 2.2,
      };
      this.ramps.push(inst);
      this.group.add(buildRampMesh(inst));
    }

    // Kiirusboostid: risk-reward liinid kurvidest väljumiseks
    const boostMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff9f1c,
      emissiveIntensity: 0.55,
      roughness: 0.38,
      transparent: true,
      opacity: 0.88,
    });
    const ringGeo = new THREE.TorusGeometry(1, 0.065, 8, 36);
    const arrowGeo = new THREE.ConeGeometry(0.65, 1.5, 3);
    // Vee peal kerivad nooled padja sees — rõngas üksi ei näidanud suunda.
    // Alfaga tekstuur, seega ristküliku serva ei ole näha.
    const stripTex = boostRingTexture();
    const stripMat = new THREE.MeshBasicMaterial({
      map: stripTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    });
    // u-telg peab osutama sõidusuunda (grupi lokaalne +Z)
    const stripGeo = new THREE.PlaneGeometry(2, 1);
    stripGeo.rotateX(-Math.PI / 2);
    stripGeo.rotateY(-Math.PI / 2);
    this.boostStrip = stripMat;
    (def.boosts ?? []).forEach((bd, index) => {
      const p = this.curve.getPointAt(bd.t);
      const tangent = this.curve.getTangentAt(bd.t).normalize();
      const nx = tangent.z, nz = -tangent.x;
      const radius = bd.radius ?? 5.5;
      const mesh = new THREE.Group();
      const ring = new THREE.Mesh(ringGeo, boostMat);
      ring.scale.setScalar(radius);
      ring.rotation.x = Math.PI / 2;
      const arrow = new THREE.Mesh(arrowGeo, boostMat);
      arrow.position.y = 0.45;
      arrow.rotation.x = Math.PI / 2;
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.scale.set(radius * 0.95, 1, radius * 0.75);
      strip.position.y = 0.06;
      strip.renderOrder = 2;
      mesh.add(ring, arrow, strip);
      mesh.position.set(p.x + nx * bd.offset, 0, p.z + nz * bd.offset);
      mesh.rotation.y = Math.atan2(tangent.x, tangent.z);
      this.boosts.push({
        index,
        x: mesh.position.x,
        z: mesh.position.z,
        dirX: tangent.x,
        dirZ: tangent.z,
        radius,
        power: bd.power ?? 8,
        phase: rnd() * Math.PI * 2,
        mesh,
      });
      this.group.add(mesh);
    });

    // Takistused
    const placed: PlacedObstacle[] = def.obstacles.map((o) => {
      const p = this.curve.getPointAt(o.t);
      const tangent = this.curve.getTangentAt(o.t).normalize();
      const nx = tangent.z, nz = -tangent.x;
      const scale = o.scale ?? 1;
      const x = p.x + nx * o.offset;
      const z = p.z + nz * o.offset;
      const rot = rnd() * Math.PI * 2;
      const r = o.kind === "kivi" ? 1.6 * scale : 0.38 * scale;
      const topY = obstacleTopY(o.kind, scale);
      if (o.kind === "kivi") {
        this.colliders.circles.push({ x, z, r, topY });
      } else {
        // Palk on 6 m pikk silinder piki lokaalset X-telge. Kapsli
        // kesklõik lõpeb raadiuse võrra enne visuaalse palgi otsi.
        const halfSegment = (3 - 0.38) * scale;
        const dx = Math.cos(rot) * halfSegment;
        const dz = -Math.sin(rot) * halfSegment;
        this.colliders.segments.push({
          ax: x - dx,
          az: z - dz,
          bx: x + dx,
          bz: z + dz,
          r,
          topY,
        });
      }
      return { kind: o.kind, x, z, scale, rot, r };
    });
    this.group.add(buildObstacleMeshes(placed, def.seed));

    // Puud + propid. Maapealsed propid tõstetakse maastiku pinnale
    // (kai/muul/laev/majakas on vees ja jäävad veetasapinnale)
    this.group.add(buildVegetation(def, this.terrain));
    const maaPropid = new Set(["kraana", "konteinerivirn", "ladu", "tuletorn", "lipp"]);
    def.props.forEach((pd, i) => {
      const mesh = buildProp(pd, this.colliders, def.seed + i * 17);
      mesh.name = `prop-${pd.kind}-${i}`;
      if (maaPropid.has(pd.kind)) {
        mesh.position.y = Math.max(0, this.terrain.getHeight(pd.x, pd.z) - 0.1);
      }
      this.group.add(mesh);
    });
  }

  setWeather(weather: import("@shared/types").WeatherId): void {
    this.scenery.setWeather(weather);
  }

  /**
   * Stardipuu kaare ette: ruudulipu-riba ja kolm lampi. Sõitjad lähenevad
   * -Z suunast (vt bänneri kommentaari), seega kogu värk on kaarest ettepoole
   * nihutatud ja vaatab -Z poole — muidu jääks see kaare toru sisse.
   *
   * Stardituled olid seni ainult HUD-is; päris värava peal loeb loendus
   * ka siis, kui mängija vaatab rada, mitte ekraaninurka.
   */
  private buildStartGantry(place: THREE.Group, gateWidth: number): void {
    // Kaar on KUMER: sirge riba üle kogu laiuse jääks äärtes kaarest kõrgemale
    // õhku rippuma. Kõik elemendid kasutavad seetõttu bänneri laiust (50%),
    // mis mahub kaare lameda tipuosa alla, ja sama tasapinda (z = 0).
    const w = gateWidth * 0.5;
    const bannerH = gateWidth * 0.0625;
    const bannerBottom = 4.9 - bannerH / 2;

    // Ruudulipu-riba
    const stripH = 0.5;
    const stripTex = checkerTexture().clone();
    stripTex.needsUpdate = true;
    stripTex.repeat.set(Math.max(2, Math.round(w / (stripH * 2))), 1);
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(w, stripH),
      new THREE.MeshStandardMaterial({ map: stripTex, roughness: 0.75, side: THREE.DoubleSide }),
    );
    // Bänneri alläärde, mitte kohale: kaare ülemine toru katab selle ära
    strip.position.set(0, bannerBottom - stripH * 0.6, 0);
    strip.rotation.y = Math.PI;
    strip.castShadow = true;
    place.add(strip);

    // Stardipuu bänneri all, kergelt lähenejate poole (nad tulevad -Z suunast)
    const lampY = bannerBottom - 1.35;
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 0.7, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x1a1f25, roughness: 0.6, metalness: 0.3 }),
    );
    housing.position.set(0, lampY, -0.25);
    housing.castShadow = true;
    place.add(housing);

    // Riputustorud korpuse ja bänneri vahel
    for (const sx of [-1, 1]) {
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.62, 6),
        new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.4, metalness: 0.8 }),
      );
      rod.position.set(sx * 1.1, lampY + 0.42, -0.25);
      place.add(rod);
    }

    const lampGeo = new THREE.SphereGeometry(0.24, 14, 10);
    this.startLamps = [-1, 0, 1].map((i) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x2a3038,
        emissive: 0x000000,
        emissiveIntensity: 1.4,
        roughness: 0.35,
      });
      const lamp = new THREE.Mesh(lampGeo, mat);
      lamp.position.set(i * 0.85, lampY, -0.45);
      lamp.scale.z = 0.7;
      place.add(lamp);
      return mat;
    });
    // Kaar võib laadida pärast seda, kui loendus on juba alanud
    this.applyStartLights();
  }

  /**
   * Stardituled: `lit` = mitu punast põleb (0..3), `go` = kõik roheliseks,
   * null = kustu. Kutsutakse Game'ist koos HUD-i tuledega.
   */
  setStartLights(lit: number | null, go = false): void {
    this.startLightState = lit === null ? null : { lit, go };
    this.applyStartLights();
  }

  private applyStartLights(): void {
    const st = this.startLightState;
    this.startLamps.forEach((mat, i) => {
      const on = st !== null && (st.go || i < st.lit);
      mat.emissive.setHex(on ? (st?.go ? 0x35e07a : 0xe2394b) : 0x000000);
      mat.color.setHex(on ? (st?.go ? 0x2f6f47 : 0x6e2029) : 0x2a3038);
    });
  }

  setSceneryDetail(scale: number): void {
    this.scenery.setDetailScale(scale);
  }

  /**
   * Vabasta GPU-ressursid rajavahetusel. Tekstuure EI vabastata: PBR-setid ja
   * GLB-mudelid tulevad jagatud cache'ist (Textures.ts / Assets.ts) ja järgmine
   * rada kasutab neid edasi. Geomeetria ja materjalid on rajaspetsiifilised.
   */
  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      geometries.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m) materials.add(m);
      }
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    // Maastiku sügavuskaart on selle raja oma (Float32 DataTexture)
    this.terrain.depthTexture.dispose();
    this.group.clear();
  }

  /** Rambipind füüsika overrideks */
  surfaceOverride = (x: number, z: number): number => {
    let best = -Infinity;
    for (const r of this.ramps) {
      const h = rampSurfaceHeight(r, x, z);
      if (h > best) best = h;
    }
    return best;
  };

  /** Stardikoht n-ndale mängijale (rivi stardijoone taga) */
  spawnPoint(slot: number): { x: number; z: number; yaw: number } {
    const gate = this.gates[0];
    const back = 12 + Math.floor(slot / 2) * 9;
    const side = (slot % 2 === 0 ? -1 : 1) * (gate.width / 5) * (1 + Math.floor(slot / 4));
    const nx = gate.dirZ, nz = -gate.dirX;
    return {
      x: gate.center.x - gate.dirX * back + nx * side,
      z: gate.center.z - gate.dirZ * back + nz * side,
      yaw: Math.atan2(gate.dirX, gate.dirZ),
    };
  }

  /** Lähima splainipunkti tangent (vale suuna tuvastuseks) */
  nearestTangent(x: number, z: number): [number, number] {
    let bestD = Infinity, bestI = 0;
    for (let i = 0; i < this.polyline.length; i += 4) {
      const p = this.polyline[i];
      const d = (p.x - x) * (p.x - x) + (p.y - z) * (p.y - z);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    const a = this.polyline[bestI];
    const b = this.polyline[(bestI + 4) % this.polyline.length];
    const dx = b.x - a.x, dz = b.y - a.y;
    const len = Math.hypot(dx, dz) || 1;
    return [dx / len, dz / len];
  }

  /** Lähima splainipunkti põhjal ligikaudne edenemine ringil [0..1). */
  nearestProgress(x: number, z: number): number {
    let bestD = Infinity, bestI = 0;
    for (let i = 0; i < this.polyline.length; i += 2) {
      const p = this.polyline[i];
      const d = (p.x - x) * (p.x - x) + (p.y - z) * (p.y - z);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    return bestI / this.polyline.length;
  }

  update(waves: WaveSet, time: number, nextGate: number): void {
    this.terrain.update(time);
    this.punaneField.update(waves, time, nextGate);
    this.rohelineField.update(waves, time, nextGate);
    this.startField.update(waves, time, nextGate === 0 ? 0 : -1);
    // Nooled kerivad sõidusuunas; kõik padjad jagavad üht tekstuuri
    if (this.boostStrip?.map) this.boostStrip.map.offset.x = -time * 0.55;
    for (const b of this.boosts) {
      const y = getWaveHeight(waves, b.x, b.z, time);
      b.mesh.position.y = y + 0.28 + Math.sin(time * 2.1 + b.phase) * 0.08;
      const pulse = 1 + Math.sin(time * 5.5 + b.phase) * 0.06;
      b.mesh.scale.setScalar(pulse);
    }
    updateFlags(this.group, time);
    this.scenery.update(waves, time);
  }
}
