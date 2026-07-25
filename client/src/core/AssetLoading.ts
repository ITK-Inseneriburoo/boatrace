/**
 * Käivituse ajal alustatud väliste asset'ide register. Laadijad lisavad siia
 * oma promise'id, et esimene nähtav kaader ei võistleks dekodeerimise ja
 * parsimisega samas pealõimes.
 *
 * Kaks prioriteeti:
 *  - "critical": menüü taust ei näe ilma nendeta õige välja (PBR-tekstuurid,
 *    ookeani vahutekstuur). Ainult neid ootab waitForAssetLoads().
 *  - "optional": progressiivsed täiendused, millel on juba protseduuriline
 *    või madalama detailiga vaste (GLB-mudelid, HDRI, logo-SVG-d). Varem
 *    ootas käivitus ka neid — üks aeglane SVG hoidis kogu mängu kinni.
 */
export type AssetPriority = "critical" | "optional";

const pending = new Set<Promise<unknown>>();

let started = 0;
let finished = 0;
let onProgress: ((done: number, total: number) => void) | null = null;

/** Käivituskuva progressiriba kuular (üks korraga) */
export function setAssetProgressHandler(
  fn: ((done: number, total: number) => void) | null,
): void {
  onProgress = fn;
}

export function trackAsset<T>(
  promise: Promise<T>,
  priority: AssetPriority = "critical",
): Promise<T> {
  started++;
  onProgress?.(finished, started);
  if (priority === "critical") pending.add(promise);
  const done = (): void => {
    finished++;
    pending.delete(promise);
    onProgress?.(finished, started);
  };
  void promise.then(done, done);
  return promise;
}

/**
 * Oota kriitiliste varade valmimiseni. Tsükkel on vajalik, sest ühe asset'i
 * valmimine võib käivitada järgmise (nt 2k puudumisel 1k).
 */
export async function waitForAssetLoads(): Promise<void> {
  while (pending.size > 0) {
    await Promise.allSettled([...pending]);
    await Promise.resolve();
  }
}
