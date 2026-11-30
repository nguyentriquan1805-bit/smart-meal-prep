import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  DISH_IMAGE_LIBRARY,
  matchDishImage,
  recipeImageData,
  DEFAULT_RECIPE_IMAGE,
} from "../src/lib/dish-images";
import { parseRecipesImportText } from "../src/lib/recipe-import";
import type { Ingredient } from "../src/lib/types";

test("Every M01–M42 asset exists and matches exactly by code or full normalized name", () => {
  assert.equal(DISH_IMAGE_LIBRARY.length, 42);
  assert.equal(new Set(DISH_IMAGE_LIBRARY.map((i) => i.image)).size, 42);
  for (const image of DISH_IMAGE_LIBRARY) {
    assert(existsSync("public" + image.image), image.image);
    assert.equal(
      matchDishImage({ code: image.code.toLowerCase() })?.image,
      image.image,
    );
    assert.equal(
      matchDishImage({ code: String(Number(image.code.slice(1))) })?.image,
      image.image,
    );
    assert.equal(matchDishImage({ id: image.image })?.image, image.image);
    assert.equal(
      matchDishImage({
        name: image.name
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[đĐ]/g, "d")
          .toUpperCase(),
      })?.image,
      image.image,
    );
  }
});
test("Code wins; vague food names and code prefixes never guess another dish image", () => {
  assert.equal(
    matchDishImage({ code: "M01", name: DISH_IMAGE_LIBRARY[1].name })?.code,
    "M01",
  );
  assert.equal(matchDishImage({ name: "Gà" }), undefined);
  assert.equal(matchDishImage({ name: "Bò" }), undefined);
  assert.equal(matchDishImage({ id: "M01foobar" }), undefined);
  assert.equal(matchDishImage({ code: "M99" }), undefined);
  assert.equal(
    recipeImageData("Món mới chưa có ảnh").image,
    DEFAULT_RECIPE_IMAGE,
  );
});
test("Structured Ma_Mon import persists its exact asset and code, even with an edited dish title", () => {
  const ingredients: Ingredient[] = [
    {
      id: "pork",
      name: "Thịt heo",
      unit: "g",
      kcal_100: 200,
      allergens: [],
      constituents: [],
      data_status: "KNOWN",
      source: "fixture",
      step: 1,
    },
    {
      id: "rice",
      name: "Gạo",
      unit: "g",
      kcal_100: 350,
      allergens: [],
      constituents: [],
      data_status: "KNOWN",
      source: "fixture",
      step: 1,
    },
  ];
  const csv =
    'Ma_Mon,Ten_Mon,Thu,Bua_An,Lua_Chon,Nguyen_Lieu_Ty_Le,Thuc_Hien,Tong_Thoi_Gian_Phut\nM01,Món heo do bếp đặt tên,Thứ 2,Bữa Trưa,1,"Thịt heo: 100g | Gạo: 80g",Nấu món chín đều,25';
  const parsed = parseRecipesImportText(csv, ingredients);
  assert.equal(parsed.errors.length, 0, JSON.stringify(parsed.errors));
  assert.equal(parsed.recipes.length, 1);
  assert.equal(parsed.recipes[0].data.dishCode, "M01");
  assert.equal(parsed.recipes[0].data.image, DISH_IMAGE_LIBRARY[0].image);
});
