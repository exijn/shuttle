import type { MatchState } from "@shuttle/shared";

/** 임시 UI. 점수판과 서브/골든포인트 안내만 표시한다. */
export class Hud {
  private root: HTMLDivElement;
  private scoreEl: HTMLDivElement;
  private bannerEl: HTMLDivElement;
  private bannerTimer = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.style.cssText =
      "position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px;font-family:system-ui,sans-serif;color:#fff;z-index:5;pointer-events:none;";

    this.scoreEl = document.createElement("div");
    this.scoreEl.dataset.testid = "score-display";
    this.scoreEl.style.cssText = "font-size:28px;font-weight:700;text-shadow:0 2px 6px rgba(0,0,0,0.6);";
    this.root.appendChild(this.scoreEl);

    this.bannerEl = document.createElement("div");
    this.bannerEl.style.cssText =
      "font-size:20px;font-weight:700;color:#ffd700;text-shadow:0 2px 6px rgba(0,0,0,0.7);opacity:0;transition:opacity .2s;";
    this.root.appendChild(this.bannerEl);

    parent.appendChild(this.root);
  }

  showBanner(text: string, seconds: number): void {
    this.bannerEl.textContent = text;
    this.bannerEl.style.opacity = "1";
    this.bannerTimer = seconds;
  }

  update(state: MatchState, dt: number, homeLabel: string, awayLabel: string): void {
    const setsHome = state.scoring.sets.filter((s) => s.home > s.away).length;
    const setsAway = state.scoring.sets.length - setsHome;
    const serveMark = state.scoring.server === "home" ? "🏸" : "";
    const serveMarkAway = state.scoring.server === "away" ? "🏸" : "";
    this.scoreEl.textContent = `${homeLabel} ${serveMark}${state.scoring.current.home} : ${state.scoring.current.away}${serveMarkAway} ${awayLabel}  (${setsHome}-${setsAway})`;

    if (state.goldenPoint && this.bannerTimer <= 0) {
      this.showBanner("골든 포인트!", 2);
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.style.opacity = "0";
    }
  }
}
