import { ALL_SKILL_IDS, SKILL_DEFINITIONS, type SkillId } from "@shuttle/shared";

const CATEGORY_EMOJI: Record<string, string> = { power: "🔥", ruleBreak: "📜", disrupt: "🌀", defense: "🛡" };

/** 경기 시작/세트 사이 블라인드 픽 UI. 스킬 2개를 고르면 바로 확정한다. */
export class SkillPickUi {
  private root: HTMLDivElement;
  private timerEl: HTMLDivElement;
  private buttons = new Map<SkillId, HTMLButtonElement>();
  private selected: SkillId[] = [];
  private done = false;

  constructor(
    parent: HTMLElement,
    private onConfirm: (picks: [SkillId, SkillId]) => void
  ) {
    this.root = document.createElement("div");
    this.root.dataset.testid = "skill-pick";
    this.root.style.cssText =
      "position:absolute;left:50%;bottom:90px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:10px;z-index:15;font-family:system-ui,sans-serif;";

    const title = document.createElement("div");
    title.textContent = "스킬 2개를 선택하세요";
    title.style.cssText = "color:#fff;font-size:14px;opacity:0.85;";

    this.timerEl = document.createElement("div");
    this.timerEl.style.cssText = "color:#ffe066;font-size:13px;font-weight:700;";

    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;";
    for (const id of ALL_SKILL_IDS) {
      const def = SKILL_DEFINITIONS[id];
      const btn = document.createElement("button");
      btn.textContent = `${CATEGORY_EMOJI[def.category]} ${def.nameKo}`;
      btn.style.cssText =
        "padding:10px 12px;border-radius:10px;border:2px solid transparent;background:#1d3a28;color:#fff;font-size:13px;cursor:pointer;";
      btn.addEventListener("click", () => this.toggle(id, btn));
      row.appendChild(btn);
      this.buttons.set(id, btn);
    }

    this.root.append(title, row, this.timerEl);
    parent.appendChild(this.root);
  }

  private toggle(id: SkillId, btn: HTMLButtonElement): void {
    if (this.done) return;
    const idx = this.selected.indexOf(id);
    if (idx >= 0) {
      this.selected.splice(idx, 1);
      btn.style.borderColor = "transparent";
      return;
    }
    if (this.selected.length >= 2) return;
    this.selected.push(id);
    btn.style.borderColor = "#4fd1b3";
    if (this.selected.length === 2) {
      this.done = true;
      this.onConfirm([this.selected[0]!, this.selected[1]!]);
      this.hide();
    }
  }

  update(pickTimer: number): void {
    this.timerEl.textContent = `${Math.max(0, Math.ceil(pickTimer))}초`;
  }

  hide(): void {
    this.root.style.display = "none";
  }

  show(): void {
    if (this.done) return;
    this.root.style.display = "flex";
  }

  /** 세트 사이 재픽 등, 새 픽 단계가 시작될 때 선택 상태를 초기화한다. */
  reset(): void {
    this.done = false;
    this.selected = [];
    for (const btn of this.buttons.values()) btn.style.borderColor = "transparent";
    this.show();
  }

  remove(): void {
    this.root.remove();
  }
}
