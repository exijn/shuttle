import type { SkillCategory, SkillId } from "./types.js";

export interface SkillDefinition {
  id: SkillId;
  category: SkillCategory;
  nameKo: string;
  nameHanja: string;
  /** 이 스킬이 defense 계열이면, 막아내는 상대 계열. */
  counters?: SkillCategory;
}

export const SKILL_DEFINITIONS: Record<SkillId, SkillDefinition> = {
  dragonDescent: { id: "dragonDescent", category: "power", nameKo: "용신강림", nameHanja: "龍神降臨" },
  greatWall: { id: "greatWall", category: "ruleBreak", nameKo: "만리장성", nameHanja: "萬里長城" },
  timeStop: { id: "timeStop", category: "disrupt", nameKo: "시공정지", nameHanja: "時空停止" },
  taiChiMaster: { id: "taiChiMaster", category: "defense", nameKo: "태극권 고수", nameHanja: "太極", counters: "power" },
};

export const ALL_SKILL_IDS: SkillId[] = ["dragonDescent", "greatWall", "timeStop", "taiChiMaster"];

export function skillCategory(skillId: SkillId): SkillCategory {
  return SKILL_DEFINITIONS[skillId].category;
}

/** defenderSkillId가 attackerSkillId를 막아낼 수 있는 수비 스킬인지. */
export function canCounter(attackerSkillId: SkillId, defenderSkillId: SkillId): boolean {
  const def = SKILL_DEFINITIONS[defenderSkillId];
  return def.category === "defense" && def.counters === skillCategory(attackerSkillId);
}

export function isMirrorMatch(attackerSkillId: SkillId, defenderSkillId: SkillId): boolean {
  return attackerSkillId === defenderSkillId;
}
