/**
 * Lõppkihi värvigrade + vinjett. Üks täisekraani lugemine, jookseb OutputPass'i
 * järel (LDR sRGB pildil), seega on kõik väärtused juba tone-mappitud.
 *
 * Parameetrid tulevad WeatherPresets'ist — seal elavad kõik teised välimuse
 * nupud juba. `uPunch` on lühiajaline löögiefekt: ChaseCamera trauma tõmbab
 * vinjeti kokku ja lisab kerge kromaatilise aberratsiooni.
 */
export const GradeShader = {
  name: "GradeShader",
  uniforms: {
    tDiffuse: { value: null as unknown },
    /** Vinjeti tugevus 0..1 */
    uVignette: { value: 0.35 },
    /** Küllastus: 1 = muutmata */
    uSaturation: { value: 1.06 },
    /** Kontrasti pöördepunkt 0.5 ümber */
    uContrast: { value: 1.04 },
    /** Varjude toonimine (lift) — lisatakse tumedatele */
    uLift: { value: [0.0, 0.006, 0.014] },
    /** Löögimüks 0..1 (trauma) */
    uPunch: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    uniform vec3 uLift;
    uniform float uPunch;
    varying vec2 vUv;

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;

      // Kromaatiline aberratsioon ainult löögi ajal ja ainult servades —
      // keskel jääb pilt teravaks.
      vec3 col;
      if (uPunch > 0.001) {
        float amount = uPunch * 0.004 * dot(c, c) * 4.0;
        col.r = texture2D(tDiffuse, uv + c * amount).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - c * amount).b;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }

      // Küllastus luminantsi ümber (Rec. 709)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Kontrast 0.5 ümber + varjude toonimine
      col = (col - 0.5) * uContrast + 0.5;
      col += uLift * (1.0 - luma);

      // Vinjett: löögil tõmbub kokku
      float v = 1.0 - (uVignette + uPunch * 0.35) * smoothstep(0.25, 0.78, length(c));
      col *= v;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};
