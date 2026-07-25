export interface Screen {
  /** ekraani juurelement (lisatakse #ui alla) */
  readonly el: HTMLElement;
  onShow?(): void;
  onHide?(): void;
}

/** Näitab korraga täpselt ühte ekraani; HUD on eraldi (mitte ekraan) */
/** Väljuva ekraani tuhmumise kestus — peab vastama ui.css .screen üleminekule */
const LEAVE_MS = 220;

export class ScreenManager {
  private current: Screen | null = null;
  private leaveTimers = new WeakMap<HTMLElement, number>();

  constructor(private root: HTMLElement) {}

  register(screen: Screen): void {
    screen.el.classList.add("screen");
    this.root.appendChild(screen.el);
  }

  show(screen: Screen | null): void {
    if (this.current === screen) return;
    if (this.current) {
      this.fadeOut(this.current.el);
      this.current.onHide?.();
    }
    this.current = screen;
    if (screen) {
      const el = screen.el;
      // Kui sama ekraan oli alles tuhmumas, katkesta see
      const timer = this.leaveTimers.get(el);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        this.leaveTimers.delete(el);
      }
      el.classList.remove("leaving");
      // display:none pealt ei käivitu üleminek kunagi. Tee element esmalt
      // nähtavaks läbipaistvana, sunni layout ja alles siis lisa .active —
      // muidu liidab brauser mõlemad muutused üheks kaadriks.
      el.classList.add("entering");
      void el.offsetWidth;
      el.classList.remove("entering");
      el.classList.add("active");
      screen.onShow?.();
    }
  }

  private fadeOut(el: HTMLElement): void {
    el.classList.remove("active");
    el.classList.add("leaving");
    const timer = window.setTimeout(() => {
      el.classList.remove("leaving");
      this.leaveTimers.delete(el);
    }, LEAVE_MS);
    this.leaveTimers.set(el, timer);
  }
}

/** Abifunktsioon elementide loomiseks */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (HTMLElement | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else el.setAttribute(k, v);
  }
  for (const c of children) {
    el.append(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return el;
}
