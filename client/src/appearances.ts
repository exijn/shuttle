import type { AppearancePreset } from "@shuttle/shared";

export const APPEARANCES: AppearancePreset[] = [
  { id: "mint", label: "민트", skinColor: "#f2c9a0", hairColor: "#2b2b2b", outfitColor: "#4fd1b3", hatColor: "#2f9e82" },
  { id: "coral", label: "코랄", skinColor: "#e8b08a", hairColor: "#5a3825", outfitColor: "#ff7a7a", hatColor: "#d64545" },
  { id: "sky", label: "스카이", skinColor: "#f4d2ad", hairColor: "#1f1f1f", outfitColor: "#63a8ff", hatColor: "#2f6fd6" },
  { id: "sun", label: "선샤인", skinColor: "#e9b98f", hairColor: "#8a5a2b", outfitColor: "#ffd166", hatColor: "#e0a500" },
];

export function findAppearance(id: string): AppearancePreset {
  return APPEARANCES.find((a) => a.id === id) ?? APPEARANCES[0]!;
}
