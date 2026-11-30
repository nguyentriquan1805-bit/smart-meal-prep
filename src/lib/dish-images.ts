import { DISH_IMAGE_LIBRARY } from "./dish-image-library";
export { DISH_IMAGE_LIBRARY };
export const DEFAULT_RECIPE_IMAGE = "/images/recipe-placeholder.svg";
export function normalizeDishCode(value?: string) {
  const match = value?.trim().match(/^(?:m[\s_-]*)?0*(\d{1,3})$/i);
  return match ? "M" + String(Number(match[1])).padStart(2, "0") : undefined;
}
function embeddedCode(value?: string) {
  const match = value?.match(
    /(?:^|[^a-z0-9])m[\s_-]*0*(\d{1,3})(?=$|[^a-z0-9])/i,
  );
  return match ? normalizeDishCode(match[1]) : undefined;
}
function nameKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\b(?:va|and)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}
export function matchDishImage(input: {
  code?: string;
  name?: string;
  id?: string;
}) {
  const code =
    normalizeDishCode(input.code) ??
    embeddedCode(input.name) ??
    embeddedCode(input.id);
  const exactCode = DISH_IMAGE_LIBRARY.find((image) => image.code === code);
  if (exactCode) return { ...exactCode, matchedBy: "CODE" as const };
  if (!input.name?.trim()) return undefined;
  const name = nameKey(input.name);
  const matches = DISH_IMAGE_LIBRARY.filter(
    (image) => nameKey(image.name) === name,
  );
  return matches.length === 1
    ? { ...matches[0], matchedBy: "NAME" as const }
    : undefined;
}
export function recipeImageData(name: string, code?: string) {
  const matched = matchDishImage({ name, code });
  const dishCode = normalizeDishCode(code) ?? matched?.code;
  return {
    image: matched?.image ?? DEFAULT_RECIPE_IMAGE,
    ...(dishCode ? { dishCode } : {}),
  };
}
