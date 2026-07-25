import * as THREE from "three";
import { loadPbrSet } from "../../core/Textures";
import { rampDeckTexture } from "./propTextures";

export interface RampInstance {
  /** sissesõiduserva keskpunkt veepiiril */
  x: number;
  z: number;
  /** sõidusuund (ühikvektor) */
  dirX: number;
  dirZ: number;
  width: number;
  length: number;
  height: number;
}

/** Pinnakõrgus rambi peal või -Infinity kui punkt pole rambil */
export function rampSurfaceHeight(r: RampInstance, x: number, z: number): number {
  const px = x - r.x, pz = z - r.z;
  const u = px * r.dirX + pz * r.dirZ; // piki rampi
  const v = px * -r.dirZ + pz * r.dirX; // risti
  if (u < 0 || u > r.length || Math.abs(v) > r.width / 2) return -Infinity;
  return (u / r.length) * r.height;
}

// Jagatud materjalid: kõik rambid kasutavad samu, seega üks tekstuuri
// üleslaadimine ja üks shaderi kompileerimine kogu raja peale.
const deckTex = rampDeckTexture();
// Rambid on ~7 m laiad ja ~13 m pikad — kaks korrust nooli piki rampi hoiab
// need umbes ruudukujulisena. Tekstuur on jagatud, seega üks repeat kõigile.
deckTex.repeat.set(1, 2);
const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.72 });
const sideMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.5 });
const railMat = new THREE.MeshStandardMaterial({
  color: 0xb8bec4,
  roughness: 0.35,
  metalness: 0.85,
});
const pontoonMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c6, roughness: 0.72 });
// Puidusüü reljeef pontoonidele ja kurbidele; 404 → jääb lihtvärv
void loadPbrSet("/textures/harbor/planks").then((set) => {
  if (!set?.normal) return;
  for (const m of [sideMat, pontoonMat]) {
    m.normalMap = set.normal;
    m.needsUpdate = true;
  }
});

/** Ujuv hüpperamp: märgistatud kaldpind + kurbid + reelingud + pontoonid */
export function buildRampMesh(r: RampInstance): THREE.Group {
  const g = new THREE.Group();
  const slopeLen = Math.hypot(r.length, r.height);
  const angle = Math.atan2(r.height, r.length);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.22, slopeLen), deckMat);
  deck.position.set(0, r.height / 2 - 0.11, r.length / 2);
  deck.rotation.x = -angle;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Äärekurbid
  for (const s of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, slopeLen), sideMat);
    curb.position.set((s * r.width) / 2, r.height / 2 + 0.12, r.length / 2);
    curb.rotation.x = -angle;
    curb.castShadow = true;
    curb.receiveShadow = true;
    g.add(curb);

    // Torureeling kurbi kohal — annab rambile siluetti ja mastaabi
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, slopeLen, 6),
      railMat,
    );
    rail.rotation.x = Math.PI / 2 - angle;
    rail.position.set((s * r.width) / 2, r.height / 2 + 0.62, r.length / 2);
    rail.castShadow = true;
    g.add(rail);

    // Reelingu postid
    for (const t of [0.2, 0.55, 0.9]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.42, 6),
        railMat,
      );
      post.position.set((s * r.width) / 2, r.height * t + 0.18, r.length * t);
      post.castShadow = true;
      g.add(post);
    }
  }

  // Pontoonid tagaservas
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, r.width * 0.45, 12),
      pontoonMat,
    );
    p.rotation.z = Math.PI / 2;
    p.position.set((s * r.width) / 4, r.height - 0.4, r.length - 0.6);
    p.castShadow = true;
    p.receiveShadow = true;
    g.add(p);
  }

  // Sissesõiduserva kaldtald — pehmendab üleminekut veest rambile ka visuaalselt
  const lip = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.12, 0.9), sideMat);
  lip.position.set(0, 0.02, 0.35);
  lip.rotation.x = -angle * 0.5;
  lip.receiveShadow = true;
  g.add(lip);

  g.position.set(r.x, 0, r.z);
  g.rotation.y = Math.atan2(r.dirX, r.dirZ);
  // NB: Kenney ramp-wide venib jalajäljele skaleerides katki — jääb protseduuriline
  return g;
}
