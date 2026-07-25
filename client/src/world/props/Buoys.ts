import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WaveSet } from "@shared/waves";
import { getWaveHeight } from "@shared/waves";
import { buoyTexture } from "./propTextures";

export interface BuoyInstance {
  x: number;
  z: number;
  /** juhuslik faasinihe õõtsumisele */
  phase: number;
  /** väravaindeks, mille juurde kuulub (esiletõsteks), -1 = muu */
  gateIndex: number;
}

function buoyGeometry(): THREE.BufferGeometry {
  const base = new THREE.CylinderGeometry(0.55, 0.65, 0.55, 12);
  base.translate(0, 0.28, 0);
  // Kaitserõngas ujuki ümber — annab poile siluetti ja varju
  const fender = new THREE.TorusGeometry(0.62, 0.09, 6, 14);
  fender.rotateX(Math.PI / 2);
  fender.translate(0, 0.24, 0);
  const cone = new THREE.ConeGeometry(0.42, 1.25, 12);
  cone.translate(0, 1.15, 0);
  // Latern: kitsas kael + klaas tipus
  const neck = new THREE.CylinderGeometry(0.09, 0.12, 0.2, 8);
  neck.translate(0, 1.83, 0);
  const top = new THREE.SphereGeometry(0.15, 10, 8);
  top.translate(0, 2.0, 0);
  return mergeGeometries([base, fender, cone, neck, top]);
}

/**
 * Kõik ühte värvi poid ühe InstancedMesh'ina; õõtsuvad lainetel.
 * Järgmise värava poid helendavad (instance-värv).
 */
export class BuoyField {
  readonly mesh: THREE.InstancedMesh;
  private baseColor: THREE.Color;
  private brightColor: THREE.Color;
  private dummy = new THREE.Object3D();

  constructor(
    public instances: BuoyInstance[],
    color: number,
    bright: number,
  ) {
    this.baseColor = new THREE.Color(color);
    this.brightColor = new THREE.Color(bright);
    // map jääb valkjaks (peegeldusriba + kulumistriibud) — poi tegelik värv
    // tuleb instance-värvist ja korrutatakse selle peale.
    const mat = new THREE.MeshStandardMaterial({
      map: buoyTexture(),
      roughness: 0.55,
      metalness: 0.05,
      color: 0xffffff,
    });
    this.mesh = new THREE.InstancedMesh(buoyGeometry(), mat, Math.max(instances.length, 1));
    // Instantsimaatriksid seatakse alles update'is ja liiguvad lainetega.
    // Esimene soojendusrender arvutaks muidu bounding sphere'i nullpunktis
    // ning kogu poiväli kaoks, kui see vale piir jääb kaamera frustumist välja.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    for (let i = 0; i < instances.length; i++) {
      this.mesh.setColorAt(i, this.baseColor);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(waves: WaveSet, time: number, highlightGate: number): void {
    for (let i = 0; i < this.instances.length; i++) {
      const b = this.instances[i];
      const y = getWaveHeight(waves, b.x, b.z, time);
      this.dummy.position.set(b.x, y - 0.15, b.z);
      this.dummy.rotation.set(
        Math.sin(time * 1.1 + b.phase) * 0.09,
        b.phase,
        Math.cos(time * 0.9 + b.phase * 2) * 0.09,
      );
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      const isNext = b.gateIndex >= 0 && b.gateIndex === highlightGate;
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 5) : 0;
      this.mesh.setColorAt(
        i,
        isNext ? this.brightColor.clone().lerp(this.baseColor, 1 - pulse) : this.baseColor,
      );
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
