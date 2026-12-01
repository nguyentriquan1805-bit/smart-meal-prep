import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const base = "http://127.0.0.1:3000";
const out = ".impeccable/review/package-editor";
const source = `
import React,{useState}from'react';import{createRoot}from'react-dom/client';
import KitchenCuration from'./src/components/KitchenCuration';
import{CuratedWeeklyPackDetail}from'./src/components/CuratedWeeklyPacks';
import{curationPackageTotals}from'./src/lib/curation-types';
import{DISH_IMAGE_LIBRARY as photos}from'./src/lib/dish-image-library';
import{today,weekStart}from'./src/lib/domain';
const start=weekStart(today());
const recipes=photos.map((p,i)=>({id:'qa-r'+i,name:p.name,status:'APPROVED',version:1,reviewed_by:'qa',reviewed_at:start,data:{dishCode:p.code,image:p.image,price:50000+i*1000,parts:[],steps:[],tags:[]}}));
const entries=recipes.map((r,i)=>({recipeId:r.id,dayIndex:Math.floor(i/6),meal:i%6<3?'LUNCH':'DINNER'}));
window.__qaPublish=body=>{const selected=recipes.filter(r=>body.entries.some(e=>e.recipeId===r.id));const totals=curationPackageTotals(body.entries,selected);window.__qaPack={id:'qa-pack',week_start:start,name:body.name,description:body.description,active:body.active,revision:(window.__qaPack?.revision??0)+1,entries:body.entries.map(e=>({...e,version:1})),...totals,images:[...body.packageImages,...totals.images],packageImages:body.packageImages,recipes:selected,needsReview:false};};
function Fixture(){const[pack,setPack]=useState(null);const[customer,setCustomer]=useState(false);return <><div className='qa-controls'><button onClick={()=>setCustomer(true)}>Xem gói phía khách</button><button onClick={()=>setCustomer(false)}>Về bếp</button></div>{customer&&pack?<CuratedWeeklyPackDetail pack={pack}/>:<main className='kitchen-main'><KitchenCuration data={{recipes,ingredients:[],kits:[],orders:[],stock:[],shifts:[],curation:{weeks:[{week_start:start,revision:1,entries}],packages:pack?[pack]:[]}}} refresh={async()=>{if(window.__qaPack)setPack(window.__qaPack)}} editRecipe={()=>{}} newRecipe={()=>{}} importRecipes={()=>{}}/></main>}</>};createRoot(document.getElementById('root')).render(<Fixture/>);`;
await mkdir(out, { recursive: true });
const bundle = await build({
  stdin: { contents: source, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true,
  format: "iife",
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "fixture-next",
      setup(build) {
        build.onResolve({ filter: /^next\/(link|navigation)$/ }, (args) => ({
          path: args.path,
          namespace: "fixture-next",
        }));
        build.onLoad({ filter: /.*/, namespace: "fixture-next" }, (args) => ({
          contents: args.path.endsWith("/link")
            ? "import React from'react';export default function Link({href,children,...p}){return React.createElement('a',{...p,href},children)}"
            : "const router={refresh(){}};export const useRouter=()=>router;",
          loader: "js",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
});
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1080 },
  });
  const response = await page.request.get(base);
  if (!response.ok()) throw Error("Local homepage not ready");
  const css = (await response.text())
    .match(/<link\b[^>]*rel="stylesheet"[^>]*>/g)
    ?.join("");
  const jpeg = await readFile("public/images/m04_c_m_g_g_ng_c_i_th_a.jpeg");
  const imageUrls = [
    "/api/package-images/11111111-1111-4111-8111-111111111111",
    "/api/package-images/22222222-2222-4222-8222-222222222222",
  ];
  const imageUrl = imageUrls[1];
  let uploaded = 0;
  const writes = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(base + "/__qa/package-editor", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="vi"><head>${css}<style>.qa-controls{display:flex;gap:12px;padding:12px}.kitchen-main{max-width:1250px;margin:auto}</style></head><body><div id="root"></div><script src="/__qa/package-editor.js"></script></body></html>`,
    }),
  );
  await page.route(base + "/__qa/package-editor.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: bundle.outputFiles[0].text,
    }),
  );
  await page.route(base + "/api/package-images/*", (route) =>
    route.fulfill({ contentType: "image/jpeg", body: jpeg }),
  );
  await page.route("**/api/kitchen/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/package-images")) {
      if (
        !route
          .request()
          .headers()
          ["content-type"]?.includes("multipart/form-data")
      )
        throw Error("Image upload must use multipart");
      writes.push({ path, upload: true });
      return route.fulfill({
        status: 201,
        json: { url: imageUrls[uploaded++] },
      });
    }
    const body = route.request().postDataJSON();
    writes.push({ path, body });
    if (!path.endsWith("/curation-package"))
      throw Error("Unexpected business write: " + path);
    await page.evaluate((body) => window.__qaPublish(body), body);
    const revision = await page.evaluate(() => window.__qaPack.revision);
    return route.fulfill({ json: { id: "qa-pack", revision } });
  });
  await page.goto(base + "/__qa/package-editor");
  await page
    .getByRole("button", { name: "Tạo gói đồ ăn", exact: true })
    .click();
  await page.getByLabel("1. Tên gói").fill("Everyday Balance");
  await page
    .getByLabel("2. Mô tả gói")
    .fill("Cân bằng mỗi ngày, món bếp lựa chọn cho bữa trưa và tối.");
  const pickers = page.getByRole("combobox");
  await pickers.first().focus();
  if ((await page.getByRole("option").count()) !== 42)
    throw Error("Picker must offer all 42 dishes");
  await pickers.first().fill("ca");
  if (!(await page.getByRole("option").count()))
    throw Error("Unaccented name search failed");
  await pickers.first().fill("M42");
  await pickers.first().press("Enter");
  for (let index = 1; index < 14; index++) {
    if (index === 5) continue;
    await pickers.nth(index).fill("M" + String(index).padStart(2, "0"));
    await pickers.nth(index).press("Enter");
  }
  if (
    !(await page
      .getByRole("button", { name: "Duyệt & công bố gói", exact: true })
      .isDisabled())
  )
    throw Error("Incomplete package must not publish");
  if (
    !(await page.locator(".package-publish-status").textContent()).includes(
      "Thứ 4 · Tối",
    )
  )
    throw Error("Missing Wednesday dinner must be explained");
  await page.getByRole("button", { name: "Lưu gói nháp", exact: true }).click();
  await page.getByRole("heading", { name: "Chỉnh gói", exact: true }).waitFor();
  if (
    (await page.getByLabel("1. Tên gói").inputValue()) !== "Everyday Balance" ||
    !(await pickers.first().inputValue()).startsWith("M42")
  )
    throw Error("Draft save cleared the editor");
  await pickers.nth(5).fill("M05");
  await pickers.nth(5).press("Enter");
  if ((await page.locator(".package-dish-images figure").count()) !== 14)
    throw Error("All meal photos must appear automatically");
  await page.getByLabel("Tải ảnh gói lên").setInputFiles({
    name: "bad.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg></svg>"),
  });
  await page.locator(".package-image-editor [role=alert]").waitFor();
  await page.getByLabel("Tải ảnh gói lên").setInputFiles([
    { name: "Ảnh riêng của gói.jpg", mimeType: "image/jpeg", buffer: jpeg },
    { name: "Ảnh bổ sung.jpg", mimeType: "image/jpeg", buffer: jpeg },
  ]);
  await page.waitForFunction(
    () => document.querySelectorAll(".package-image-uploads img").length === 2,
  );
  await page
    .getByRole("button", { name: "Làm ảnh đại diện", exact: true })
    .click();
  if (
    (await page
      .locator(".package-image-uploads img")
      .first()
      .getAttribute("src")) !== imageUrl
  )
    throw Error("Cover reorder failed");
  await page.getByRole("button", { name: "Bỏ ảnh gói 2", exact: true }).click();
  await page
    .getByRole("button", { name: "Duyệt & công bố gói", exact: true })
    .click();
  const payload = writes.find((write) => write.body?.active)?.body;
  if (
    payload?.entries.length !== 14 ||
    payload.entries[0].recipeId !== "qa-r41" ||
    payload.packageImages[0] !== imageUrl ||
    payload.id !== "qa-pack" ||
    payload.revision !== 1
  )
    throw Error("Saved package lost cross-day choice or uploaded cover");
  await page.getByRole("button", { name: "Chỉnh gói", exact: true }).click();
  if (!(await pickers.first().inputValue()).startsWith("M42"))
    throw Error("Saved dish not restored");
  if (
    (await page.locator(".package-image-uploads img").getAttribute("src")) !==
    imageUrl
  )
    throw Error("Saved cover not restored");
  await page.evaluate(() => document.fonts.ready);
  await page
    .locator(".curation-package-editor img")
    .evaluateAll((images) =>
      images.forEach((image) => (image.loading = "eager")),
    );
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".curation-package-editor img")].every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );
  await page.screenshot({ path: out + "/editor-1440.png", fullPage: true });
  await page
    .locator(".package-image-editor")
    .screenshot({ path: out + "/images-1440.png" });
  await pickers.first().fill("M4");
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".week-recipe-results img")].every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );
  await page
    .locator(".curation-package-days")
    .screenshot({ path: out + "/picker-1440.png" });
  await pickers.first().press("Escape");
  if (!(await pickers.first().inputValue()).startsWith("M42"))
    throw Error("Canceling search must keep the selected recipe");
  await page.getByRole("button", { name: "Xem gói phía khách" }).click();
  if ((await page.locator(".wp-package-thumbnails button").count()) !== 15)
    throw Error("Gallery must include cover + all 14 meal images");
  if (
    (await page.locator(".wp-gallery-main img").getAttribute("src")) !==
    imageUrl
  )
    throw Error("Package cover must be first");
  await page.getByRole("button", { name: "Ảnh tiếp theo của gói" }).click();
  if (
    (await page.locator(".wp-gallery-main img").getAttribute("src")) ===
    imageUrl
  )
    throw Error("Gallery arrow did not switch image");
  await page.locator(".wp-package-thumbnails button").last().click();
  if (
    (await page
      .locator(".wp-package-thumbnails button[aria-pressed=true]")
      .count()) !== 1
  )
    throw Error("Thumbnail state invalid");
  await page.locator(".wp-package-thumbnails button").first().click();
  await page.screenshot({ path: out + "/customer-1440.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.screenshot({ path: out + "/customer-390.png", fullPage: true });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Customer mobile overflow");
  await page.getByRole("button", { name: "Về bếp" }).click();
  await page
    .getByRole("button", { name: "Tạo gói đồ ăn", exact: true })
    .click();
  await page.getByRole("button", { name: "Chỉnh gói", exact: true }).click();
  await page.screenshot({ path: out + "/editor-390.png", fullPage: true });
  await page.getByRole("combobox").first().fill("M4");
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".week-recipe-results img")].every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );
  await page
    .locator(".curation-package-days")
    .screenshot({ path: out + "/picker-390.png" });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Kitchen mobile overflow");
  if (errors.length) throw Error(errors.join("\n"));
  const health = await (await page.request.get(base + "/api/health")).json();
  if (!health.ready || health.migrations < 23)
    throw Error("Migration 23 not ready");
  const unauthorized = await page.request.post(
    base + "/api/kitchen/package-images",
  );
  if (unauthorized.status() !== 401)
    throw Error("Upload allowed without sign-in");
  await writeFile(
    out + "/report.json",
    JSON.stringify(
      {
        fixtureOnly: true,
        realBusinessWrites: false,
        searchAll42: true,
        unaccentedSearch: true,
        crossDayChoice: true,
        uploadPersistedInPayload: true,
        restoredCover: true,
        changeCoverAndRemovePhoto: true,
        invalidUploadRejected: true,
        missingMealExplained: "Thứ 4 · Tối",
        draftEditorRetained: true,
        sameDraftPublished: true,
        galleryImages: 15,
        mobileOverflow: false,
        errors,
        health,
        unauthorizedUpload: unauthorized.status(),
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: search all 42 by code/name; cross-day choices; upload/save/reopen; cover + 14 meal photos; arrows/thumbnails; mobile; live DB ready23 and unauthorized upload blocked. Business writes intercepted.",
  );
} finally {
  await browser.close();
}
