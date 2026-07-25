import "./ui/styles/ui.css";
import { registerSW } from "virtual:pwa-register";
import { Game } from "./Game";
import { setAssetProgressHandler } from "./core/AssetLoading";
import { isAppleMobile } from "./core/Platform";
import { t } from "./ui/i18n/et";

document.documentElement.classList.toggle("apple-mobile", isAppleMobile());

registerSW({
  immediate: true,
  // Navigatsioon on network-first ja käivitas võimalusel juba serveri värske
  // bundle'i. Uus worker võtab cache'i üle taustal; automaatne reload tekitaks
  // kasutajale lihtsalt teise laadimiskuva.
  onNeedReload: () =>
    console.info("Offline-vahemälu uuendatud; uus worker on kasutusel."),
  onRegisterError: (err) => console.error("Offline-vahemälu käivitamine ebaõnnestus:", err),
});

const canvas = document.getElementById("game") as HTMLCanvasElement;
const uiRoot = document.getElementById("ui") as HTMLElement;
const bootLoader = document.getElementById("boot-loader") as HTMLElement;
const bootStatus = document.getElementById("boot-status") as HTMLElement;

async function boot(): Promise<void> {
  bootStatus.textContent = t("boot.laadimine");
  // Päris edenemine määramatu riba asemel. `total` kasvab jooksvalt (üks asset
  // võib käivitada järgmise), seega ainus aus asi on suhe — mitte tagasi
  // hüppav protsent: hoia seni saavutatud maksimumi.
  let shown = 0;
  setAssetProgressHandler((done, total) => {
    if (total === 0) return;
    bootLoader.classList.add("measured");
    shown = Math.max(shown, done / total);
    bootLoader.style.setProperty("--boot-progress", String(shown));
    bootStatus.textContent = `${t("boot.laadimine")} ${Math.round(shown * 100)}%`;
  });
  try {
    const game = new Game(canvas, uiRoot);
    await game.start();
    setAssetProgressHandler(null);
    bootLoader.classList.add("done");
    window.setTimeout(() => bootLoader.remove(), 450);
  } catch (err) {
    console.error("Mängu käivitamine ebaõnnestus:", err);
    setAssetProgressHandler(null);
    bootLoader.classList.add("failed");
    bootStatus.textContent = t("boot.viga");
  }
}

void boot();
