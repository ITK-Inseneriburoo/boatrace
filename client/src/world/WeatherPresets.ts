import type { WeatherId } from "@shared/types";
import { WAVE_SETS, type WaveSet } from "@shared/waves";
import type { GradeParams } from "../fx/PostPipeline";

export interface WeatherPreset {
  id: WeatherId;
  nimi: string;
  /** Päikese kõrgus ja asimuut kraadides (Sky shaderi + valguse jaoks) */
  sunElevation: number;
  sunAzimuth: number;
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  exposure: number;
  /**
   * Valikuline HDRI-taevas (failitee ilma `_1k.hdr` sufiksita; resolutsioon
   * valitakse graafikaastme järgi). Kui puudub või ei laadu → protseduuriline
   * Sky. Udused/tormised presetid EI tohi HDRI-t kasutada: fog ei mõjuta
   * scene.background'i ja staatiline horisont läheks udumüüriga vastuollu.
   */
  hdri?: string;
  /** materjalide envMapIntensity selle ilmaga (IBL-peegelduste tugevus) */
  envMapIntensity: number;
  /** hemi valguse intensiivsus kui HDRI on laetud (IBL annab põhi-ambient'i) */
  hdriHemiIntensity?: number;
  /** Ookeani HDR specular/glitteri kordaja (madalam kui HDRI-l on päris päikeseketas) */
  sunBoost?: number;
  waves: WaveSet;
  waterDeep: number;
  waterShallow: number;
  /** Mida madalam, seda kergemini tekivad laineharjadele vahud */
  foamLevel: number;
  rainCount: number;
  lightning: boolean;
  /**
   * Lõppkihi värvigrade (fx/GradeShader). Siin, sest kõik teised välimuse
   * nupud elavad juba selles tabelis.
   */
  grade: GradeParams;
}

export const WEATHERS: Record<WeatherId, WeatherPreset> = {
  paike: {
    id: "paike",
    nimi: "Päikseline",
    // Päikese suund mõõdetud HDRI heledaimast tekslist (scripts pole vaja:
    // kloofendal "48d" = 48° elevatsioon) — vari ja glitter joonduvad taevaga
    sunElevation: 48,
    sunAzimuth: 55.7,
    hdri: "/env/kloofendal_48d_partly_cloudy_puresky",
    envMapIntensity: 1.0,
    hdriHemiIntensity: 0.15,
    sunBoost: 4,
    turbidity: 2.5,
    rayleigh: 1.1,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.8,
    // Heledam ja hõredam udu: HDRI-horisondiga lähem toon peidab
    // taeva/mere õmbluse horisondil
    fogColor: 0xccd6de,
    fogDensity: 0.0011,
    sunColor: 0xfff3e0,
    sunIntensity: 2.6,
    hemiSkyColor: 0x9ecbee,
    hemiGroundColor: 0x2a4a55,
    hemiIntensity: 0.55,
    exposure: 0.75,
    waves: WAVE_SETS.paike,
    waterDeep: 0x0e3d54,
    waterShallow: 0x35b6ac,
    foamLevel: 0.72,
    rainCount: 0,
    lightning: false,
    // Selge päev: kerge küllastus ja hoiatav vinjett, muidu neutraalne
    grade: { vignette: 0.3, saturation: 1.08, contrast: 1.04, lift: [0, 0.004, 0.012] },
  },
  torm: {
    id: "torm",
    nimi: "Torm",
    sunElevation: 22,
    sunAzimuth: 160,
    envMapIntensity: 0.3,
    sunBoost: 5,
    turbidity: 24,
    rayleigh: 4.5,
    mieCoefficient: 0.003,
    mieDirectionalG: 0.7,
    fogColor: 0x4a585e,
    fogDensity: 0.006,
    sunColor: 0xb8c4c9,
    sunIntensity: 0.9,
    hemiSkyColor: 0x5c6d75,
    hemiGroundColor: 0x1d2b30,
    hemiIntensity: 0.45,
    exposure: 0.42,
    waves: WAVE_SETS.torm,
    waterDeep: 0x14333d,
    waterShallow: 0x3d6a63,
    foamLevel: 0.42,
    rainCount: 3000,
    lightning: true,
    // Torm: külmem, madalama küllastusega ja tugevam vinjett — pilt tõmbub kokku
    grade: { vignette: 0.5, saturation: 0.9, contrast: 1.1, lift: [0, 0.008, 0.022] },
  },
  udu: {
    id: "udu",
    nimi: "Udune õhtu",
    sunElevation: 4,
    sunAzimuth: 250,
    envMapIntensity: 0.6,
    sunBoost: 7,
    turbidity: 8,
    rayleigh: 2.6,
    mieCoefficient: 0.012,
    mieDirectionalG: 0.9,
    // Hallikas-roosa hämarik beeži seina asemel — päike ise jääb soojalt
    // oranžiks, aga udu ei värvi kogu maailma kollaseks
    fogColor: 0xb3a8a4,
    fogDensity: 0.0085,
    sunColor: 0xff9d70,
    sunIntensity: 1.6,
    hemiSkyColor: 0xa9958c,
    hemiGroundColor: 0x3a3040,
    hemiIntensity: 0.45,
    exposure: 0.68,
    waves: WAVE_SETS.udu,
    waterDeep: 0x2a2f45,
    waterShallow: 0x7a6a58,
    foamLevel: 0.85,
    rainCount: 0,
    lightning: false,
    // Hämarik: soe varjutoon ja pehme kontrast
    grade: { vignette: 0.44, saturation: 1.02, contrast: 0.98, lift: [0.016, 0.006, 0.004] },
  },
};
