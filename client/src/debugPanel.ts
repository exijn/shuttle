import { ALL_SKILL_IDS, SKILL_DEFINITIONS, type PlayerSide, type SkillId } from "@shuttle/shared";

export interface DebugPanelHandlers {
  onForceSkill(side: PlayerSide, skillId: SkillId): void;
  onToggleSlowMo(enabled: boolean): void;
  onToggleHitboxes(enabled: boolean): void;
  onSetQuality(level: "low" | "medium" | "high"): void;
}

export function isDebugMode(): boolean {
  return new URLSearchParams(window.location.search).has("debug");
}

/** ?debug 쿼리로만 뜨는 패널. 스킬 즉시 발동, 슬로모션, 판정 범위 표시를 토글한다. */
export class DebugPanel {
  private root: HTMLDivElement;

  constructor(parent: HTMLElement, handlers: DebugPanelHandlers) {
    this.root = document.createElement("div");
    this.root.style.cssText =
      "position:absolute;left:8px;top:8px;background:rgba(0,0,0,0.6);padding:10px;border-radius:8px;" +
      "color:#fff;font-family:monospace;font-size:11px;z-index:40;display:flex;flex-direction:column;gap:6px;max-width:220px;";

    const title = document.createElement("div");
    title.textContent = "DEBUG";
    title.style.cssText = "font-weight:700;color:#ffe066;";
    this.root.appendChild(title);

    for (const side of ["home", "away"] as PlayerSide[]) {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;gap:4px;flex-wrap:wrap;";
      const label = document.createElement("span");
      label.textContent = side === "home" ? "나:" : "상대:";
      row.appendChild(label);
      for (const id of ALL_SKILL_IDS) {
        const btn = document.createElement("button");
        btn.textContent = SKILL_DEFINITIONS[id].nameKo;
        btn.style.cssText = "font-size:10px;padding:2px 4px;cursor:pointer;";
        btn.addEventListener("click", () => handlers.onForceSkill(side, id));
        row.appendChild(btn);
      }
      this.root.appendChild(row);
    }

    const slowMoLabel = document.createElement("label");
    slowMoLabel.style.cssText = "display:flex;align-items:center;gap:4px;";
    const slowMoBox = document.createElement("input");
    slowMoBox.type = "checkbox";
    slowMoBox.addEventListener("change", () => handlers.onToggleSlowMo(slowMoBox.checked));
    slowMoLabel.append(slowMoBox, "슬로모션");

    const hitboxLabel = document.createElement("label");
    hitboxLabel.style.cssText = "display:flex;align-items:center;gap:4px;";
    const hitboxBox = document.createElement("input");
    hitboxBox.type = "checkbox";
    hitboxBox.addEventListener("change", () => handlers.onToggleHitboxes(hitboxBox.checked));
    hitboxLabel.append(hitboxBox, "판정 범위 표시");

    const qualityRow = document.createElement("div");
    qualityRow.style.cssText = "display:flex;align-items:center;gap:4px;";
    const qualityLabelText = document.createElement("span");
    qualityLabelText.textContent = "그래픽:";
    const qualitySelect = document.createElement("select");
    qualitySelect.dataset.testid = "quality-select";
    for (const level of ["low", "medium", "high"] as const) {
      const opt = document.createElement("option");
      opt.value = level;
      opt.textContent = level;
      if (level === "high") opt.selected = true;
      qualitySelect.appendChild(opt);
    }
    qualitySelect.addEventListener("change", () => handlers.onSetQuality(qualitySelect.value as "low" | "medium" | "high"));
    qualityRow.append(qualityLabelText, qualitySelect);

    this.root.append(slowMoLabel, hitboxLabel, qualityRow);
    parent.appendChild(this.root);
  }

  remove(): void {
    this.root.remove();
  }
}
