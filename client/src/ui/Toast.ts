import { h } from "./ScreenManager";

/**
 * Lühiajalised teated. Varem elasid vead ekraanipõhistes `showNotice` paneelides,
 * mida ei puhastatud kunagi ("Tuba on täis" jäi sessiooni lõpuni), ja väljaspool
 * lobi/tuba läksid nad HUD-i, mis on menüüs peidetud — seega nähtamatuks.
 *
 * Toast elab ekraanidest väljaspool ja on nähtav igas olekus.
 */
export class Toast {
  readonly el = h("div", { class: "toast-host", "aria-live": "polite" });

  show(text: string, kind: "info" | "error" = "info", seconds = 4): void {
    const item = h("div", { class: `toast toast-${kind}` }, text);
    this.el.appendChild(item);
    // Sisenemisanimatsioon vajab, et element oleks juba paigutatud
    requestAnimationFrame(() => item.classList.add("shown"));

    const remove = (): void => {
      item.classList.remove("shown");
      window.setTimeout(() => item.remove(), 250);
    };
    window.setTimeout(remove, seconds * 1000);
    item.onclick = remove;
  }
}
