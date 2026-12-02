import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const base = "http://127.0.0.1:3000";
const out = ".impeccable/review/direct-menu-sales";
const source = `import React,{useState}from'react';import{createRoot}from'react-dom/client';
import KitchenCuration from'./src/components/KitchenCuration';
import{LiveMealCatalog,CuratedWeeklyPackDetail}from'./src/components/CuratedWeeklyPacks';
import{DISH_IMAGE_LIBRARY as photos}from'./src/lib/dish-image-library';
import{curationPackageTotals}from'./src/lib/curation-types';import{today,weekStart}from'./src/lib/domain';
const start=weekStart(today());const foods=photos.slice(0,6).map((p,i)=>({id:'r'+i,name:p.name,status:'DRAFT',version:1,data:{dishCode:p.code,image:p.image,price:59000,minutes:20,parts:[],tags:[],steps:[],tools:[]}}));
const entries=Array.from({length:14},(_,i)=>({recipeId:foods[i%6].id,dayIndex:Math.floor(i/2),meal:i%2?'DINNER':'LUNCH',version:1}));
const pack={id:'qa',name:'Gói 14 bữa',description:'Ảnh từng bữa, kể cả món lặp',week_start:start,active:true,revision:1,entries,recipes:foods,...curationPackageTotals(entries,foods),needsReview:false};
function Fixture(){const[published,setPublished]=useState(false);window.__publish=()=>setPublished(true);const offer={...foods[0],id:'offer-qa-1',status:'SELLING',data:{...foods[0].data,directSale:true,menuState:'OPEN',openDays:[start],menuSlot:{day:start,meal:'LUNCH',option:1,cycleId:'qa'}}};return <><div className='kitchen-main'><KitchenCuration data={{recipes:foods,ingredients:[],kits:[],orders:[],stock:[],shifts:[],curation:{weeks:[{week_start:start,entries:[{recipeId:'r0',dayIndex:0,meal:'LUNCH'}],revision:published?2:1,direct_sale:published,reviewed_at:'2026-12-01',needsReview:false}],packages:[]}}} refresh={async()=>{}} editRecipe={()=>{}} newRecipe={()=>{}} importRecipes={()=>{}}/></div><LiveMealCatalog recipes={published?[offer]:[]} catalogDay={today()}/><CuratedWeeklyPackDetail pack={pack}/></>};createRoot(document.getElementById('root')).render(<Fixture/>);`;
await mkdir(out, { recursive: true });
const bundle = await build({
  stdin: { contents: source, resolveDir: process.cwd(), loader: "tsx" },
  outfile: ".local/direct-sales-fixture.js",
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "next-fixture",
      setup(b) {
        b.onResolve({ filter: /^next\/(link|navigation)$/ }, (args) => ({
          path: args.path,
          namespace: "next-fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "next-fixture" }, (args) => ({
          loader: "js",
          resolveDir: process.cwd(),
          contents: args.path.endsWith("/link")
            ? "import React from'react';export default function Link({href,children,...p}){return React.createElement('a',{...p,href},children)}"
            : "const router={refresh(){}};export const useRouter=()=>router;",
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
  const html = await (await page.request.get(base)).text();
  const css = html.match(/<link\b[^>]*rel="stylesheet"[^>]*>/g)?.join("") ?? "";
  const styles =
    bundle.outputFiles.find((file) => file.path.endsWith(".css"))?.text ?? "";
  await page.route(base + "/__qa/direct-sales", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="vi"><head>${css}<style>${styles}</style></head><body><div id="root"></div><script src="/__qa/direct-sales.js"></script></body></html>`,
    }),
  );
  await page.route(base + "/__qa/direct-sales.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: bundle.outputFiles.find((file) => file.path.endsWith(".js")).text,
    }),
  );
  const requests = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const body = request.method() === "GET" ? null : request.postDataJSON();
    requests.push({ path: new URL(request.url()).pathname, body });
    if (new URL(request.url()).pathname === "/api/reviews")
      return route.fulfill({
        json: { reviews: [], count: 0, average: 0, nextCursor: null },
      });
    if (request.url().endsWith("/curation-week-review")) {
      await page.evaluate(() => window.__publish());
      return route.fulfill({ json: { ok: true, openedMeals: 1 } });
    }
    if (request.url().endsWith("/drafts/standard"))
      return route.fulfill({ json: { id: "direct-sale-fixture" } });
    throw Error("Unexpected request: " + request.url());
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/__qa/direct-sales");
  await page
    .getByRole("button", { name: "Hiển thị lên thực đơn", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Đã hiển thị & mở bán", exact: true })
    .waitFor();
  if (
    !(await page
      .getByRole("button", { name: "Đã hiển thị & mở bán", exact: true })
      .isDisabled())
  )
    throw Error("Published state not reflected");
  if ((await page.locator(".wp-package-thumbnails button").count()) !== 14)
    throw Error("All 14 meal photos must remain even with six unique dishes");
  await page.locator(".wp-package-thumbnails button").nth(13).click();
  if (
    !(await page.locator(".wp-gallery-caption").textContent()).includes(
      "Chủ nhật · Tối",
    )
  )
    throw Error("Repeated photos must be separately selectable by meal");
  if (!(await page.getByText("Đã mở bán", { exact: true }).count()))
    throw Error("Menu is still preview only");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page
      .locator(".curation-summary")
      .screenshot({ path: out + `/summary-${width}.png` });
    await page
      .locator(".wp-grid")
      .screenshot({ path: out + `/menu-${width}.png` });
    await page.locator(".wp-package-gallery").scrollIntoViewIfNeeded();
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".wp-gallery-main img")].every(
        (image) => image.complete && image.naturalWidth > 0,
      ),
    );
    await page
      .locator(".wp-package-gallery")
      .screenshot({ path: out + `/gallery-${width}.png` });
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )
    )
      throw Error("Page overflow");
  }
  await page.getByRole("button", { name: "Chọn món", exact: true }).click();
  await page.locator("output").filter({ hasText: "1 phần" }).waitFor();
  if (
    page.url() !== base + "/__qa/direct-sales" ||
    requests.some((request) => request.path.endsWith("/drafts/standard"))
  )
    throw Error("Adding a dish must remain in place");
  if (errors.length) throw Error(errors.join("\n"));
  await writeFile(
    out + "/report.json",
    JSON.stringify(
      {
        fixtureOnly: true,
        realBusinessWrites: false,
        oneClickOpen: true,
        partialWeekAllowed: true,
        photos: 14,
        uniqueRecipeImages: 6,
        repeatedPhotoSelectable: true,
        inPlaceQuantity: true,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: one click opens sales; partial week allowed; 14 photos for six dishes; choosing a meal changes quantity in place. All business writes intercepted.",
  );
} finally {
  await browser.close();
}
