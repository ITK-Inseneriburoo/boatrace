import * as THREE from "three";
import type { TrackId, VehicleId, WeatherId } from "@shared/types";
import { angleLerp, lerp } from "@shared/math";
import { getTrack } from "@shared/tracks";
import { buildBoatModel } from "../boats/BoatFactory";
import type { BoatPhysics } from "./BoatPhysics";

/** Üks salvestuspunkt: [aeg s, x, y, z, yaw, pitch, roll] */
type Sample = [number, number, number, number, number, number, number];

export interface GhostData {
  vehicle: VehicleId;
  weather: WeatherId;
  lapMs: number;
  samples: Sample[];
}

const SAMPLE_HZ = 15;

function key(trackId: TrackId, weatherId: WeatherId, vehicle: VehicleId): string {
  const version = getTrack(trackId).ghostVersion;
  const trackKey = version === undefined ? trackId : `${trackId}.v${version}`;
  return `boatrace.ghost.${trackKey}.${weatherId}.${vehicle}`;
}

export function loadGhostData(
  trackId: TrackId,
  weatherId: WeatherId,
  vehicle: VehicleId,
): GhostData | null {
  try {
    const raw = localStorage.getItem(key(trackId, weatherId, vehicle));
    if (!raw) return null;
    const d = JSON.parse(raw) as GhostData;
    if (!Array.isArray(d.samples) || d.samples.length < 4) return null;
    return d;
  } catch {
    return null;
  }
}

/**
 * Salvestab jooksva ringi trajektoori (15Hz). Ringi lõpus, kui see oli
 * senisest parim ja puhas (ilma respawnita), salvestatakse localStorage'i.
 */
export class GhostRecorder {
  private samples: Sample[] = [];
  private accum = 0;
  private lapTime = 0;
  private dirty = false;

  constructor(
    private trackId: TrackId,
    private weatherId: WeatherId,
    private vehicle: VehicleId,
  ) {}

  startLap(): void {
    this.samples = [];
    this.accum = 0;
    this.lapTime = 0;
    this.dirty = false;
  }

  /** Respawn rikub ringi — seda ei salvestata */
  markDirty(): void {
    this.dirty = true;
  }

  record(p: BoatPhysics, dt: number): void {
    this.lapTime += dt;
    this.accum += dt;
    if (this.accum < 1 / SAMPLE_HZ) return;
    this.accum %= 1 / SAMPLE_HZ;
    const r2 = (x: number): number => Math.round(x * 100) / 100;
    const r3 = (x: number): number => Math.round(x * 1000) / 1000;
    this.samples.push([
      Math.round(this.lapTime * 1000) / 1000,
      r2(p.pos.x), r2(p.pos.y), r2(p.pos.z),
      r3(p.yaw), r3(p.pitch), r3(p.roll),
    ]);
    // Kaitse: üle 5 min ringi ei salvesta
    if (this.samples.length > SAMPLE_HZ * 300) this.dirty = true;
  }

  /** Ringi lõpp → salvesta kui parim. Tagastab true, kui uus rekord. */
  finishLap(lapMs: number): boolean {
    const wasDirty = this.dirty;
    const samples = this.samples;
    this.startLap();
    if (wasDirty || samples.length < 4) return false;
    const existing = loadGhostData(this.trackId, this.weatherId, this.vehicle);
    if (existing && existing.lapMs <= lapMs) return false;
    try {
      localStorage.setItem(
        key(this.trackId, this.weatherId, this.vehicle),
        JSON.stringify({
          vehicle: this.vehicle,
          weather: this.weatherId,
          lapMs,
          samples,
        } satisfies GhostData),
      );
      return true;
    } catch {
      return false; // localStorage täis vms
    }
  }
}

/** Poolläbipaistev kummituspaat, mis mängib parima ringi salvestust */
export class GhostBoat {
  readonly mesh: THREE.Group;
  readonly lapMs: number;
  private samples: Sample[];
  /** progress-bin → aeg (s); vt buildProgressIndex */
  private progressTime: Float32Array | null = null;

  constructor(data: GhostData) {
    this.samples = data.samples;
    this.lapMs = data.lapMs;
    this.mesh = buildBoatModel(data.vehicle, 0xbfd4de);
    // GLB asendus toimub asünkroonselt — factory kutsub hooki, kui uued
    // materjalid on kohal (materjalid on kloonipõhised, teisi paate ei mõjuta)
    this.mesh.userData.onModelSwapped = () => this.makeTranslucent();
    this.makeTranslucent();
  }

  private makeTranslucent(): void {
    this.mesh.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          m.transparent = true;
          m.opacity = 0.35;
          m.depthWrite = false;
        }
        o.castShadow = false;
      }
    });
  }

  /**
   * Ehita tabel "raja edenemine → kummituse aeg". Ilma selleta arvutati deltat
   * kujul `lapElapsed - parimRing * progress`, mis eeldab ühtlast tempot kogu
   * ringi ulatuses — kurvides näitas see valet vahet.
   */
  buildProgressIndex(progressOf: (x: number, z: number) => number): void {
    const BINS = 180;
    const table = new Float32Array(BINS).fill(-1);
    for (const s of this.samples) {
      const bin = Math.min(BINS - 1, Math.max(0, Math.floor(progressOf(s[1], s[3]) * BINS)));
      // Sämplid on ajajärjestuses; ise ennast lõikaval rajal võtame varaseima
      if (table[bin] < 0) table[bin] = s[0];
    }
    let last = 0;
    for (let i = 0; i < BINS; i++) {
      if (table[i] < 0) table[i] = last;
      else last = table[i];
    }
    this.progressTime = table;
  }

  /** Kummituse aeg (s) sellel raja edenemisel; null kui indeksit pole ehitatud */
  timeAtProgress(p: number): number | null {
    const t = this.progressTime;
    if (!t) return null;
    const x = Math.min(0.9999, Math.max(0, p)) * t.length;
    const i = Math.floor(x);
    return lerp(t[i], t[Math.min(t.length - 1, i + 1)], x - i);
  }

  /** @param lapElapsed aeg ringi algusest (s) */
  update(lapElapsed: number): void {
    const s = this.samples;
    const t = lapElapsed % Math.max(this.lapMs / 1000, 0.001);
    // Binaarotsing oleks kiirem, aga ~2000 punkti lineaarne otsing algusest
    // oleks kallis — hoia kursorit? Lihtne: binaarotsing.
    let lo = 0, hi = s.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (s[mid][0] <= t) lo = mid;
      else hi = mid;
    }
    const a = s[lo], b = s[Math.min(lo + 1, s.length - 1)];
    const k = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
    this.mesh.position.set(
      lerp(a[1], b[1], k),
      lerp(a[2], b[2], k),
      lerp(a[3], b[3], k),
    );
    this.mesh.rotation.set(
      -lerp(a[5], b[5], k),
      angleLerp(a[4], b[4], k),
      -lerp(a[6], b[6], k),
      "YXZ",
    );
  }

  dispose(): void {
    this.mesh.removeFromParent();
  }
}
