import { h } from "../ScreenManager";
import { t } from "../i18n/et";
import { Minimap, type MinimapDot } from "../Minimap";
import { buildLegend } from "../Legend";
import type { TrackWorld } from "../../world/TrackBuilder";

export function formatMs(ms: number): string {
  if (!isFinite(ms)) return "–:––.–";
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const d = Math.floor((total % 1000) / 100);
  return `${m}:${String(s).padStart(2, "0")}.${d}`;
}

export interface SpectatorRow {
  name: string;
  position: number | null;
  speedKmh: number;
}

/** Sõiduaegne HUD: kiirus, ring, koht, ajad, minimap, teated */
export class Hud {
  readonly el: HTMLElement;
  private speedNum: HTMLElement;
  private boostEl: HTMLElement;
  private boostFill: HTMLElement;
  private lapEl: HTMLElement;
  private timesEl: HTMLElement;
  private ghostEl: HTMLElement;
  private posEl: HTMLElement;
  private wrongEl: HTMLElement;
  private centerEl: HTMLElement;
  private hintEl: HTMLElement;
  private spectatorEl: HTMLElement;
  private minimap: Minimap | null = null;
  private centerTimer = 0;
  private centerPriority = 0;
  private startLightsEl: HTMLElement;
  private startLamps: HTMLElement[];
  private legendEl: HTMLElement;
  private pauseEl: HTMLElement;
  private quitBtn: HTMLButtonElement;

  onResume: () => void = () => {};
  onQuit: () => void = () => {};

  constructor() {
    this.speedNum = h("div", { class: "num" }, "0");
    this.boostFill = h("div", { id: "hud-boost-fill" });
    this.boostEl = h(
      "div",
      { class: "hud-item", id: "hud-boost" },
      h("div", { id: "hud-boost-track" }, this.boostFill),
      h("div", { id: "hud-boost-label" }, t("hud.boost")),
    );
    this.lapEl = h("div", { class: "hud-item", id: "hud-lap" });
    this.timesEl = h("div", { class: "hud-item", id: "hud-times" });
    this.ghostEl = h("div", { class: "hud-item", id: "hud-ghost" });
    this.posEl = h("div", { class: "hud-item", id: "hud-pos" });
    this.wrongEl = h("div", { class: "hud-item", id: "hud-wrongway" }, t("hud.valesuund"));
    this.centerEl = h("div", { class: "hud-item", id: "hud-center" });
    this.hintEl = h("div", { class: "hud-item", id: "hud-hint" }, t("hud.respawn"));
    this.spectatorEl = h("div", { class: "hud-item panel", id: "hud-spectator" });
    // Stardituled: kolm lampi, mis süttivad loenduse jooksul ja lähevad
    // stardis korraga roheliseks. Varem oli stardil ainult number + piiks.
    this.startLamps = [0, 1, 2].map(() => h("div", { class: "start-lamp" }));
    this.startLightsEl = h(
      "div",
      { class: "hud-item", id: "hud-start-lights" },
      ...this.startLamps,
    );
    this.startLightsEl.style.display = "none";
    this.wrongEl.style.display = "none";
    this.spectatorEl.style.display = "none";

    // Pausimenüü (Esc)
    const resumeBtn = h("button", { class: "primary" }, t("paus.jatka")) as HTMLButtonElement;
    resumeBtn.onclick = () => this.onResume();
    this.quitBtn = h("button", {}, t("paus.katkesta")) as HTMLButtonElement;
    this.quitBtn.onclick = () => this.onQuit();
    this.pauseEl = h(
      "div",
      {
        class: "hud-item",
        style:
          "inset:0;display:none;align-items:center;justify-content:center;background:rgba(4,10,16,.55);pointer-events:auto",
      },
      h(
        "div",
        { class: "panel center-wrap", style: "gap:16px;padding:30px 44px" },
        h("h2", { style: "margin:0" }, t("paus.pealkiri")),
        h("div", { class: "row" }, resumeBtn, this.quitBtn),
      ),
    );

    this.legendEl = h(
      "div",
      {
        class: "hud-item panel",
        style: "right:24px;top:80px;padding:16px 20px;display:none",
      },
      buildLegend(),
    );
    this.el = h(
      "div",
      { id: "hud" },
      h("img", {
        class: "hud-item panel-brand",
        id: "hud-brand",
        src: "/brand/logo-ITK-white.svg",
        alt: "ITK Inseneribüroo",
      }),
      this.legendEl,
      this.pauseEl,
      h(
        "div",
        { class: "hud-item", id: "hud-speed" },
        this.speedNum,
        h("div", { class: "unit" }, t("hud.kmh")),
      ),
      this.boostEl,
      this.lapEl,
      this.timesEl,
      this.ghostEl,
      this.posEl,
      this.spectatorEl,
      this.wrongEl,
      this.startLightsEl,
      this.centerEl,
      this.hintEl,
    );
    this.el.style.display = "none";
  }

  attachTrack(track: TrackWorld): void {
    this.minimap?.canvas.remove();
    this.minimap = new Minimap(track);
    this.el.appendChild(this.minimap.canvas);
  }

  show(multiplayer = false): void {
    this.el.classList.toggle("multiplayer", multiplayer);
    this.el.style.display = "";
  }
  hide(): void {
    this.el.style.display = "none";
    this.el.classList.remove("multiplayer");
    this.legendEl.style.display = "none";
  }

  toggleLegend(): void {
    this.legendEl.style.display = this.legendEl.style.display === "none" ? "" : "none";
  }

  /** Pausimenüü; quitLabel: soolo "Katkesta sõit" / võrgus "Lahku sõidust" */
  setPaused(on: boolean, quitLabel?: string): void {
    this.pauseEl.style.display = on ? "flex" : "none";
    if (quitLabel) this.quitBtn.textContent = quitLabel;
  }

  /** Vaatlejavaade: peida sõitjaspetsiifiline (kiirus, ring, ajad, koht) */
  setSpectator(on: boolean, legend?: string): void {
    const d = on ? "none" : "";
    this.speedNum.parentElement!.style.display = d;
    this.boostEl.style.display = d;
    this.lapEl.style.display = d;
    this.timesEl.style.display = d;
    this.ghostEl.style.display = d;
    this.posEl.style.display = d;
    this.spectatorEl.style.display = on ? "" : "none";
    this.hintEl.textContent = on && legend ? legend : t("hud.respawn");
  }

  setSpectatorRows(rows: SpectatorRow[]): void {
    if (!rows.length) {
      this.spectatorEl.replaceChildren(h("div", { class: "spec-empty" }, t("hud.ootabPaate")));
      return;
    }
    this.spectatorEl.replaceChildren(
      h("div", { class: "spec-title" }, t("hud.vaatleja")),
      ...rows.map((r) =>
        h(
          "div",
          { class: "spec-row" },
          h("span", { class: "spec-pos" }, r.position === null ? "–" : `${r.position}.`),
          h("span", { class: "spec-name" }, r.name),
          h("span", { class: "spec-speed" }, `${Math.round(r.speedKmh)} km/h`),
        ),
      ),
    );
  }

  setSpeed(kmh: number): void {
    this.speedNum.textContent = String(Math.max(0, Math.round(kmh)));
  }

  /** Boostiriba: energy 0..1, active = kas hetkel boostitakse */
  setBoost(energy: number, active: boolean): void {
    const e = Math.max(0, Math.min(1, energy));
    this.boostFill.style.width = `${Math.round(e * 100)}%`;
    this.boostEl.classList.toggle("boosting", active);
    this.boostEl.classList.toggle("empty", e < 0.02);
  }

  setLap(lap: number, total: number, gate: number, gates: number): void {
    this.lapEl.textContent = `${t("hud.ring")} ${lap}/${total} · ${t("hud.varav")} ${gate}/${gates}`;
  }

  setTimes(currentMs: number, lastLapMs: number | null, bestMs: number): void {
    let s = `${t("hud.aeg")} ${formatMs(currentMs)}`;
    if (lastLapMs !== null) s += `\n${t("hud.ringiaeg")} ${formatMs(lastLapMs)}`;
    if (isFinite(bestMs)) s += `\n${t("hud.parim")} ${formatMs(bestMs)}`;
    this.timesEl.textContent = s;
  }

  setGhostDelta(deltaMs: number | null, bestMs: number | null): void {
    if (bestMs === null || !isFinite(bestMs)) {
      this.ghostEl.textContent = "";
      this.ghostEl.style.display = "none";
      return;
    }
    let s = `${t("hud.parim")} ${formatMs(bestMs)}`;
    if (deltaMs !== null && isFinite(deltaMs)) {
      const sign = deltaMs <= 0 ? "−" : "+";
      s += `\n${t("hud.vahe")} ${sign}${formatMs(Math.abs(deltaMs))}`;
      this.ghostEl.classList.toggle("ahead", deltaMs <= 0);
      this.ghostEl.classList.toggle("behind", deltaMs > 0);
    } else {
      this.ghostEl.classList.remove("ahead", "behind");
    }
    this.ghostEl.textContent = s;
    this.ghostEl.style.display = "";
  }

  setPosition(pos: number | null, total: number): void {
    this.posEl.textContent = pos === null ? "" : `${pos}./${total}.`;
  }

  /**
   * Stardituled. `lit` = mitu punast lampi põleb (0..3);
   * `go` = kõik roheliseks; null = peida.
   */
  setStartLights(lit: number | null, go = false): void {
    if (lit === null) {
      this.startLightsEl.style.display = "none";
      return;
    }
    this.startLightsEl.style.display = "";
    this.startLamps.forEach((lamp, i) => {
      lamp.classList.toggle("on", go || i < lit);
      lamp.classList.toggle("go", go);
    });
  }

  setWrongWay(on: boolean): void {
    this.wrongEl.style.display = on ? "" : "none";
  }

  /**
   * Suur keskteade (loendus, START, FINIŠ) — kaob ise.
   *
   * `priority` hoiab ära, et möödaminnes läbitud boost-padi pühiks ära äsja
   * kuvatud ringiaja või rekordi. Sama või kõrgem prioriteet kirjutab üle,
   * madalam ootab, kuni eelmine on kadunud.
   */
  flashCenter(text: string, seconds = 1, priority = 0): void {
    if (this.centerTimer > 0 && priority < this.centerPriority) return;
    this.centerEl.textContent = text;
    this.centerTimer = seconds;
    this.centerPriority = priority;
    this.centerEl.style.display = "";
    // Restardi pop-animatsioon ka siis, kui tekst vahetub järjest
    this.centerEl.classList.remove("pop");
    void this.centerEl.offsetWidth;
    this.centerEl.classList.add("pop");
  }

  update(dt: number, dots: MinimapDot[]): void {
    if (this.centerTimer > 0) {
      this.centerTimer -= dt;
      if (this.centerTimer <= 0) {
        this.centerEl.style.display = "none";
        this.centerPriority = 0;
      }
    }
    this.minimap?.render(dots);
  }
}
