import { h, type Screen } from "../ScreenManager";
import { t } from "../i18n/et";
import { buildLegend } from "../Legend";
import { PLAYER_COLORS } from "@shared/constants";
import { VEHICLES, VEHICLE_IDS } from "@shared/vehicles";
import { TRACKS, TRACK_IDS } from "@shared/tracks";
import type { TrackId, VehicleId, WeatherId } from "@shared/types";
import { WEATHERS } from "../../world/WeatherPresets";
import type { GraphicsLevel } from "../../core/Quality";
import { isTouchDevice } from "../../core/Platform";
import { PwaInstall } from "../PwaInstall";

export type { GraphicsLevel };

export interface MenuChoices {
  name: string;
  color: number;
  vehicle: VehicleId;
  track: TrackId;
  weather: WeatherId;
  laps: number;
  graphics: GraphicsLevel;
}

const LS_KEY = "boatrace.menu";
const DEFAULT_LAPS = 2;

/** Peamenüü: nimi, värv, sõiduk, ilm → proovisõit (võrgumäng faasis 6) */
export class MainMenu implements Screen {
  readonly el: HTMLElement;
  onSolo: (c: MenuChoices) => void = () => {};
  onMultiplayer: (c: MenuChoices) => void = () => {};
  onGraphics: (level: GraphicsLevel) => void = () => {};
  /** Rajavalik muutus — taustamaailm saab kohe kaasa vahetuda */
  onTrack: (id: TrackId) => void = () => {};
  /** Ilmavalik muutus — taust vahetab ilma kohe */
  onWeather: (id: WeatherId) => void = () => {};
  /** Sõidukivalik muutus — mudel saab eelnevalt soojaks laadida */
  onVehicle: (id: VehicleId) => void = () => {};
  multiplayerEnabled = false;

  private choices: MenuChoices = {
    name: "",
    color: PLAYER_COLORS[0],
    vehicle: "kiirpaat",
    track: "saarestik",
    weather: "paike",
    laps: DEFAULT_LAPS,
    graphics: isTouchDevice() ? "keskmine" : "korge",
  };
  private nameInput: HTMLInputElement;
  private mpButton: HTMLButtonElement;

  constructor() {
    // Taasta viimased valikud
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}") as Partial<MenuChoices> & {
        defaultLapsVersion?: number;
      };
      Object.assign(this.choices, saved);
      // Vana vaikimisi 3 ringi salvestus viiakse üks kord uuele vaikeväärtusele.
      if (!saved.defaultLapsVersion && saved.laps === 3) this.choices.laps = DEFAULT_LAPS;
    } catch { /* tühi */ }
    this.choices.laps = this.choices.laps || TRACKS[this.choices.track]?.defaultLaps || DEFAULT_LAPS;

    this.nameInput = h("input", { type: "text", placeholder: t("menu.nimi.placeholder"), maxlength: "20" });
    this.nameInput.value = this.choices.name;

    const selectByData = (items: HTMLElement[], key: string, value: string): void => {
      for (const e of items) e.classList.toggle("selected", e.dataset[key] === value);
    };

    // Värvivalik
    const swatches = h("div", { class: "row menu-colors" });
    const swatchEls: HTMLElement[] = [];
    for (const c of PLAYER_COLORS) {
      const sw = h("div", { class: "swatch" });
      sw.dataset.color = String(c);
      sw.style.background = `#${c.toString(16).padStart(6, "0")}`;
      if (c === this.choices.color) sw.classList.add("selected");
      sw.onclick = () => {
        swatchEls.forEach((e) => e.classList.remove("selected"));
        sw.classList.add("selected");
        this.choices.color = c;
        this.persist();
      };
      swatchEls.push(sw);
      swatches.appendChild(sw);
    }

    // Sõidukikaardid
    const vehicles = h("div", { class: "row menu-vehicles" });
    const cardEls: HTMLElement[] = [];
    for (const id of VEHICLE_IDS) {
      const v = VEHICLES[id];
      const stat = (label: string, val: number): HTMLElement => {
        const fill = h("div");
        fill.style.width = `${Math.round(val * 100)}%`;
        return h(
          "div",
          { class: "statrow" },
          h("span", { class: "statlabel" }, label),
          h("div", { class: "statbar" }, fill),
        );
      };
      const card = h(
        "div",
        { class: "vehicle-card" },
        h("div", { class: "vname" }, v.nimi),
        h("div", { class: "vability" }, `Shift: ${v.abilityName}`),
        h("div", { class: "vdesc" }, v.kirjeldus),
        h(
          "div",
          { class: "vstats" },
          stat(t("menu.stat.kiirus"), v.topSpeed / 35),
          stat(t("menu.stat.kiirendus"), v.accel / 11),
          stat(t("menu.stat.haarduvus"), v.grip),
        ),
      );
      card.dataset.vehicle = id;
      if (id === this.choices.vehicle) card.classList.add("selected");
      card.onclick = () => {
        cardEls.forEach((e) => e.classList.remove("selected"));
        card.classList.add("selected");
        this.choices.vehicle = id;
        this.persist();
        this.onVehicle(id);
      };
      cardEls.push(card);
      vehicles.appendChild(card);
    }

    // Rajavalik
    const tracks = h("div", { class: "row menu-choice-row" });
    const trEls: HTMLElement[] = [];
    const lapEls: HTMLElement[] = [];
    for (const id of TRACK_IDS) {
      const chip = h("div", { class: "chip" }, TRACKS[id]!.nimi);
      chip.dataset.track = id;
      chip.title = TRACKS[id]!.kirjeldus;
      if (id === this.choices.track) chip.classList.add("selected");
      chip.onclick = () => {
        const oldDefault = TRACKS[this.choices.track]?.defaultLaps;
        trEls.forEach((e) => e.classList.remove("selected"));
        chip.classList.add("selected");
        this.choices.track = id;
        if (this.choices.laps === oldDefault) {
          this.choices.laps = TRACKS[id]?.defaultLaps ?? this.choices.laps;
          selectByData(lapEls, "laps", String(this.choices.laps));
        }
        this.persist();
        this.onTrack(id);
      };
      trEls.push(chip);
      tracks.appendChild(chip);
    }

    // Ilmavalik
    const weathers = h("div", { class: "row menu-choice-row" });
    const wEls: HTMLElement[] = [];
    for (const w of Object.values(WEATHERS)) {
      const chip = h("div", { class: "chip" }, w.nimi);
      chip.dataset.weather = w.id;
      if (w.id === this.choices.weather) chip.classList.add("selected");
      chip.onclick = () => {
        wEls.forEach((e) => e.classList.remove("selected"));
        chip.classList.add("selected");
        this.choices.weather = w.id;
        this.persist();
        this.onWeather(w.id);
      };
      wEls.push(chip);
      weathers.appendChild(chip);
    }

    // Graafikatase
    const gfx = h("div", { class: "row menu-choice-row" });
    const gEls: HTMLElement[] = [];
    for (const level of ["ultra", "korge", "keskmine", "madal"] as GraphicsLevel[]) {
      const chip = h("div", { class: "chip" }, t(`menu.grafika.${level}` as never));
      chip.dataset.graphics = level;
      if (level === this.choices.graphics) chip.classList.add("selected");
      chip.onclick = () => {
        gEls.forEach((e) => e.classList.remove("selected"));
        chip.classList.add("selected");
        this.choices.graphics = level;
        this.persist();
        this.onGraphics(level);
      };
      gEls.push(chip);
      gfx.appendChild(chip);
    }

    const laps = h("div", { class: "row menu-choice-row" });
    for (const n of [1, 2, 3, 5]) {
      const chip = h("div", { class: "chip" }, String(n));
      chip.dataset.laps = String(n);
      if (n === this.choices.laps) chip.classList.add("selected");
      chip.onclick = () => {
        lapEls.forEach((e) => e.classList.remove("selected"));
        chip.classList.add("selected");
        this.choices.laps = n;
        this.persist();
      };
      lapEls.push(chip);
      laps.appendChild(chip);
    }

    const soloBtn = h("button", { class: "primary" }, t("menu.proovisoit")) as HTMLButtonElement;
    soloBtn.onclick = () => {
      this.readName();
      this.onSolo({ ...this.choices });
    };
    this.mpButton = h("button", {}, `${t("menu.vorgumang")} (${t("menu.tulekul")})`) as HTMLButtonElement;
    this.mpButton.disabled = true;
    this.mpButton.onclick = () => {
      this.readName();
      this.onMultiplayer({ ...this.choices });
    };
    const sprintBtn = h("button", {}, t("menu.sprint")) as HTMLButtonElement;
    sprintBtn.onclick = () => {
      this.choices.laps = 1;
      selectByData(lapEls, "laps", "1");
      this.persist();
      this.readName();
      this.onSolo({ ...this.choices });
    };
    const randomBtn = h("button", {}, t("menu.yllata")) as HTMLButtonElement;
    randomBtn.onclick = () => {
      const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
      const track = pick(TRACK_IDS);
      const weather = pick(TRACKS[track]?.allowedWeathers ?? (Object.keys(WEATHERS) as MenuChoices["weather"][]));
      this.choices.color = pick(PLAYER_COLORS);
      this.choices.vehicle = pick(VEHICLE_IDS);
      this.choices.track = track;
      this.choices.weather = weather;
      this.choices.laps = TRACKS[track]?.defaultLaps ?? DEFAULT_LAPS;
      selectByData(swatchEls, "color", String(this.choices.color));
      selectByData(cardEls, "vehicle", this.choices.vehicle);
      selectByData(trEls, "track", this.choices.track);
      selectByData(wEls, "weather", this.choices.weather);
      selectByData(lapEls, "laps", String(this.choices.laps));
      this.persist();
      this.onTrack(this.choices.track);
      this.onWeather(this.choices.weather);
    };

    // Sektsioon: eraldusjoon + sisu — hoiab seotud valikud visuaalselt koos
    const section = (...children: HTMLElement[]): HTMLElement =>
      h("div", { class: "menu-section" }, ...children);
    const pwaInstall = new PwaInstall();

    const controls = h("details", { class: "menu-controls" });
    controls.appendChild(h("summary", {}, t("menu.juhtimine")));
    controls.appendChild(h("div", { class: "menu-controls-content" }, buildLegend()));

    const playerTab = h(
      "button",
      { type: "button", class: "menu-mobile-tab", role: "tab", "aria-controls": "menu-player-panel" },
      t("menu.soiduk"),
    ) as HTMLButtonElement;
    const raceTab = h(
      "button",
      { type: "button", class: "menu-mobile-tab", role: "tab", "aria-controls": "menu-race-panel" },
      t("menu.tab.voistlus"),
    ) as HTMLButtonElement;
    const infoTab = h(
      "button",
      { type: "button", class: "menu-mobile-tab", role: "tab", "aria-controls": "menu-info-panel" },
      t("menu.tab.info"),
    ) as HTMLButtonElement;
    const mobileTabs = h("div", { class: "menu-mobile-tabs", role: "tablist" }, playerTab, raceTab, infoTab);

    this.el = h(
      "div",
      {},
      h(
        "div",
        { class: "center-wrap menu-wrap" },
        h("img", {
          class: "menu-logo",
          src: "/brand/boatrace-logo.svg",
          alt: "BOATRACE",
        }),
        h(
          "div",
          { class: "panel menu-panel" },
          h(
            "div",
            { class: "menu-accessory-row" },
            pwaInstall.el,
            mobileTabs,
            h("img", {
              class: "panel-brand",
              src: "/brand/logo-ITK-white.svg",
              alt: "ITK Inseneribüroo",
            }),
          ),
          h(
            "div",
            { class: "menu-layout" },
            h(
              "div",
              { class: "menu-column menu-player-column", id: "menu-player-panel", role: "tabpanel" },
              section(
                h(
                  "div",
                  { class: "menu-player-settings" },
                  h("div", { class: "field menu-name-field" }, h("label", {}, t("menu.nimi")), this.nameInput),
                  h("div", { class: "field" }, h("label", {}, t("menu.varv")), swatches),
                ),
              ),
              section(h("div", { class: "field" }, h("label", {}, t("menu.soiduk")), vehicles)),
              h("img", {
                class: "menu-mobile-player-logo",
                src: "/brand/boatrace-logo.svg",
                alt: "",
                "aria-hidden": "true",
              }),
            ),
            h(
              "div",
              { class: "menu-column menu-race-column", id: "menu-race-panel", role: "tabpanel" },
              section(
                h("div", { class: "field menu-track-field" }, h("label", {}, t("menu.rada")), tracks),
                h(
                  "div",
                  { class: "menu-race-settings" },
                  h("div", { class: "field menu-weather-field" }, h("label", {}, t("menu.ilm")), weathers),
                  h("div", { class: "field menu-laps-field" }, h("label", {}, t("menu.ringe")), laps),
                ),
              ),
              section(h("div", { class: "menu-actions" }, soloBtn, this.mpButton, sprintBtn, randomBtn)),
              section(
                h("div", { class: "field menu-graphics-field" }, h("label", {}, t("menu.grafika")), gfx),
                controls,
              ),
              h("img", {
                class: "menu-mobile-race-logo",
                src: "/brand/boatrace-logo.svg",
                alt: "",
                "aria-hidden": "true",
              }),
            ),
            h(
              "div",
              { class: "menu-column menu-info-column", id: "menu-info-panel", role: "tabpanel" },
              section(h("div", { class: "menu-info-content" }, buildLegend())),
            ),
          ),
        ),
      ),
    );

    const panel = this.el.querySelector<HTMLElement>(".menu-panel")!;
    const setMobileTab = (tab: "player" | "race" | "info"): void => {
      panel.dataset.mobileTab = tab;
      playerTab.classList.toggle("selected", tab === "player");
      raceTab.classList.toggle("selected", tab === "race");
      infoTab.classList.toggle("selected", tab === "info");
      playerTab.setAttribute("aria-selected", String(tab === "player"));
      raceTab.setAttribute("aria-selected", String(tab === "race"));
      infoTab.setAttribute("aria-selected", String(tab === "info"));
    };
    playerTab.onclick = () => setMobileTab("player");
    raceTab.onclick = () => setMobileTab("race");
    infoTab.onclick = () => setMobileTab("info");
    setMobileTab("race");
  }

  currentGraphics(): GraphicsLevel {
    return this.choices.graphics;
  }

  currentTrack(): TrackId {
    return this.choices.track;
  }

  currentWeather(): WeatherId {
    return this.choices.weather;
  }

  currentVehicle(): VehicleId {
    return this.choices.vehicle;
  }

  enableMultiplayer(): void {
    this.multiplayerEnabled = true;
    this.mpButton.disabled = false;
    this.mpButton.textContent = t("menu.vorgumang");
    this.mpButton.classList.add("primary");
  }

  private readName(): void {
    this.choices.name = this.nameInput.value.trim().slice(0, 20) || "Kapten";
    this.persist();
  }

  private persist(): void {
    localStorage.setItem(LS_KEY, JSON.stringify({ ...this.choices, defaultLapsVersion: 2 }));
  }
}
