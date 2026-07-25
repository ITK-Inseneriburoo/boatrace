import * as THREE from "three";

/**
 * Protseduurilised tekstuurid radadel olevatele "sihtmärk"-propidele
 * (rambid, poid, boost-padjad). Need on objektid, mida mängija kõige rohkem
 * vaatab, aga mis olid ainsana ühtlast värvi — sadamapropid, kivid ja maastik
 * said PBR-katte juba varem.
 *
 * Kõik on canvas'ilt genereeritud: faile ei lisandu ja värv jääb materjali
 * `color`-tindi teha (map × color), et poide instance-värvid edasi töötaksid.
 */

/** Väike kordumatu müra — kulumise ja mustuse jaoks */
function grain(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453;
  return n - Math.floor(n);
}

let chevron: THREE.CanvasTexture | null = null;

/**
 * Rambi kaldpind: ohumärgistuse "noolekiired" ülessõidu suunas + valged
 * ääreribad. v-telg jookseb piki rampi (BoxGeometry pealmine tahk).
 */
export function rampDeckTexture(): THREE.CanvasTexture {
  if (chevron) return chevron;
  const W = 128, H = 128;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;

  g.fillStyle = "#b84a26";
  g.fillRect(0, 0, W, H);

  // Nooled ülessõidu suunas. NB: BoxGeometry pealmise tahu v-telg jookseb
  // -Z suunas ja CanvasTexture pöörab flipY-ga — seega tipp peab canvas'el
  // olema ALLPOOL, et mängus osutada ülesmäge.
  g.strokeStyle = "#f2ede2";
  g.lineWidth = 13;
  g.lineCap = "butt";
  for (let i = -1; i < 3; i++) {
    const y = i * (H / 2) + H / 4;
    g.beginPath();
    g.moveTo(W * 0.06, y - H * 0.16);
    g.lineTo(W * 0.5, y + H * 0.1);
    g.lineTo(W * 0.94, y - H * 0.16);
    g.stroke();
  }

  // Ääreribad — piiravad sõidupinna selgelt ära
  g.fillStyle = "#efe9dd";
  g.fillRect(0, 0, 5, H);
  g.fillRect(W - 5, 0, 5, H);

  // Kulumine: hõre tume müra, tugevam keskel (rehvirada)
  const img = g.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const wear = 1 - Math.abs(x / W - 0.5) * 1.6;
      const n = grain(x, y, 7) * Math.max(0, wear) * 28;
      const o = (y * W + x) * 4;
      img.data[o] -= n;
      img.data[o + 1] -= n;
      img.data[o + 2] -= n;
    }
  }
  g.putImageData(img, 0, 0);

  chevron = new THREE.CanvasTexture(c);
  chevron.colorSpace = THREE.SRGBColorSpace;
  chevron.wrapS = chevron.wrapT = THREE.RepeatWrapping;
  return chevron;
}

let buoyTex: THREE.CanvasTexture | null = null;

/**
 * Poi kate: hele peegeldusriba, tume põhi ja vertikaalsed mustusetriibud.
 * Peab jääma valkjaks — poi tegelik värv (punane/roheline/valge) tuleb
 * InstancedMesh'i instance-värvist ja korrutatakse selle peale.
 */
export function buoyTexture(): THREE.CanvasTexture {
  if (buoyTex) return buoyTex;
  const W = 64, H = 128;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;

  // Ülalt alla: veidi tumedam allosas (varjus ja vee ligi)
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.55, "#f0f0f0");
  grad.addColorStop(1, "#b9bcbd");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Märgistusriba. NB: InstancedMesh'i instance-värv KORRUTAB selle peale,
  // seega valge ei saa poi värvist heledam olla — riba peab lugema TUMEDA
  // kraena, mille keskel on hele triip. Nii on see nähtav nii punasel,
  // rohelisel kui valgel poil.
  const bandY = Math.round(H * 0.4);
  const bandH = Math.round(H * 0.13);
  g.fillStyle = "#7c8288";
  g.fillRect(0, bandY, W, bandH);
  g.fillStyle = "#ffffff";
  g.fillRect(0, bandY + Math.round(bandH * 0.34), W, Math.round(bandH * 0.32));

  // Vertikaalsed mustusetriibud alaosas — veepiiri kulumine
  const img = g.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    const low = Math.max(0, (y / H - 0.55) / 0.45);
    for (let x = 0; x < W; x++) {
      const streak = grain(x, Math.floor(y / 9), 3) > 0.72 ? 1 : 0;
      const n = (grain(x, y, 11) * 26 + streak * 34) * low;
      const o = (y * W + x) * 4;
      img.data[o] -= n;
      img.data[o + 1] -= n * 0.94;
      img.data[o + 2] -= n * 0.86;
    }
  }
  g.putImageData(img, 0, 0);

  buoyTex = new THREE.CanvasTexture(c);
  buoyTex.colorSpace = THREE.SRGBColorSpace;
  buoyTex.wrapS = buoyTex.wrapT = THREE.RepeatWrapping;
  return buoyTex;
}

let boostTex: THREE.CanvasTexture | null = null;

/**
 * Boost-padja rõngas: läbipaistev taust + heledad nooled sõidusuunas.
 * Alfa-kanaliga, et rõngas ei oleks ühtlane plaat. Materjal kerib u-telge,
 * nii et nooled jooksevad.
 */
export function boostRingTexture(): THREE.CanvasTexture {
  if (boostTex) return boostTex;
  const W = 128, H = 32;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, W, H);

  g.strokeStyle = "#fff3d6";
  g.lineWidth = 7;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (let i = 0; i < 4; i++) {
    const x = i * (W / 4) + 6;
    g.globalAlpha = 0.45 + i * 0.18;
    g.beginPath();
    g.moveTo(x, H * 0.2);
    g.lineTo(x + W / 9, H * 0.5);
    g.lineTo(x, H * 0.8);
    g.stroke();
  }
  g.globalAlpha = 1;

  boostTex = new THREE.CanvasTexture(c);
  boostTex.colorSpace = THREE.SRGBColorSpace;
  boostTex.wrapS = THREE.RepeatWrapping;
  boostTex.wrapT = THREE.ClampToEdgeWrapping;
  return boostTex;
}

let checkerTex: THREE.CanvasTexture | null = null;

/** Ruudumuster stardi/finiši kaarele — must-valge, 8×2 ruutu tiili kohta */
export function checkerTexture(): THREE.CanvasTexture {
  if (checkerTex) return checkerTex;
  const N = 64;
  const c = document.createElement("canvas");
  c.width = N;
  c.height = N;
  const g = c.getContext("2d")!;
  const cell = N / 4;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? "#f4f6f7" : "#1b2026";
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  checkerTex = new THREE.CanvasTexture(c);
  checkerTex.colorSpace = THREE.SRGBColorSpace;
  checkerTex.wrapS = checkerTex.wrapT = THREE.RepeatWrapping;
  // Terav muster — ruudud ei tohi hägustuda
  checkerTex.magFilter = THREE.NearestFilter;
  return checkerTex;
}
