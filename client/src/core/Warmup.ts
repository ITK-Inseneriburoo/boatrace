/**
 * Soojendustööde järjekord kaadrieelarvega.
 *
 * Varade ALLALAADIMINE on asünkroonne ega sega renderdust, aga sellele järgnev
 * töö on sünkroonne ja käib pealõimes:
 *  - `renderer.initTexture()` laeb tekstuuri GPU-le ja genereerib mip-mapid
 *  - GLB-materjalide lisandumine stseeni toob kaasa shaderi kompileerimise
 *  - `installSplat` seab `needsUpdate` → maastikushaderi ümberkompileerimine
 *
 * Varem kukkus kuni 28 sellist tööd korraga sellesse kaadrisse, kus promise
 * juhtus lahenema — sellest tuli menüüs nähtav jõnks. Nüüd võtab iga kaader
 * ainult eelarve jagu ja ülejäänu ootab järgmist.
 *
 * NB: üksikut tööd ei saa poolitada (initTexture on üks blokeeriv kutse),
 * seega eelarve on pehme piir: viimane alustatud töö jookseb lõpuni.
 */
type Job = () => void;

const queue: Job[] = [];
const idleCallbacks: (() => void)[] = [];

export function enqueueWarmup(job: Job): void {
  queue.push(job);
}

/** Kutsutakse ÜKS kord iga kord, kui järjekord tühjaks saab (nt compileAsync) */
export function onWarmupIdle(fn: () => void): void {
  idleCallbacks.push(fn);
}

/**
 * Jooksuta töid kuni eelarve täis. Kutsu renderdussilmusest, aga MITTE
 * sõidu ajal — seal ei tohi ühtegi lisamillisekundit tekkida.
 */
export function drainWarmup(budgetMs: number): void {
  if (queue.length === 0) return;
  const t0 = performance.now();
  do {
    const job = queue.shift();
    if (!job) break;
    try {
      job();
    } catch (err) {
      console.warn("Soojendustöö ebaõnnestus:", err);
    }
  } while (queue.length > 0 && performance.now() - t0 < budgetMs);

  if (queue.length === 0) {
    for (const fn of idleCallbacks) fn();
  }
}
