import type { SkillId } from "@shuttle/shared";
import type { CutsceneBuilder } from "./types.js";
import { dragonDescentCutscene } from "./dragonDescent.js";
import { greatWallCutscene } from "./greatWall.js";
import { timeStopCutscene } from "./timeStop.js";
import { taiChiMasterCutscene } from "./taiChiMaster.js";

export const CUTSCENE_BUILDERS: Record<SkillId, CutsceneBuilder> = {
  dragonDescent: dragonDescentCutscene,
  greatWall: greatWallCutscene,
  timeStop: timeStopCutscene,
  taiChiMaster: taiChiMasterCutscene,
};
