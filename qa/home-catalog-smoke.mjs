import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const base = "http://127.0.0.1:3000";
const root = ".impeccable/review/home-catalog";
// Isolated fixture: real components, supplied artwork, no business database writes.
const source = `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{HomeWeeklyPackages}from'./src/components/CuratedWeeklyPacks';
import HomeMenuCarousel from'./src/components/HomeMenuCarousel';
import KitchenCuration from'./src/components/KitchenCuration';
import{DISH_IMAGE_LIBRARY as images}from'./src/lib/dish-image-library';
const names=['Everyday Balance','Asian Comfort','Diverse Mix','Fresh Rotation','Home-style Mix'];
const descriptions=['Cân bằng mỗi ngày','Đậm vị Á Đông','Đổi gió đa dạng','Tươi mới xoay vòng','Chuẩn vị cơm nhà'];
const covers=['M04','M01','M28','M02','M30'];
const packs=names.map((name,i)=>({id:'qa-home-'+i,week_start:'2026-11-30',name,description:descriptions[i],images:[images.find(d=>d.code===covers[i]).image],recipes:[],entries:[],dailyPrices:[],price:0,active:true,revision:1,needsReview:false}));
const ingredient={id:'qa-food',name:'Nguyên liệu thử',unit:'g',kcal_100:100,step:1,allergens:[],constituents:[],data_status:'KNOWN',source:'Isolated QA'};
const dishes=Array.from({length:8},(_,i)=>{const day=['2026-11-30','2026-12-01','2026-12-02','2026-12-03'][Math.floor(i/2)];return{id:'qa-menu-'+i,name:images[i].name,version:1,status:'SELLING',data:{image:images[i].image,price:65000+i*1000,minutes:20,baseKcal:490,parts:[{ingredientId:'qa-food',quantity:200,min:200,max:200,prep:'Đã sơ chế'}],steps:['Sơ chế','Nấu','Hoàn thiện'],tools:['Chảo'],tags:[],description:'Dữ liệu thử riêng',openDays:[day],menuState:'OPEN',menuSlot:{day,meal:i%2?'DINNER':'LUNCH',option:1,cycleId:'qa'}}}});
for(const i of[6,7]){dishes[i].status='APPROVED';dishes[i].data.menuState='PREVIEW';}
const excluded=[{...dishes[0],id:'qa-draft',status:'DRAFT'},{...dishes[0],id:'qa-future',data:{...dishes[0].data,menuSlot:{...dishes[0].data.menuSlot,day:'2026-12-07'}}},{...dishes[0],id:'qa-past',data:{...dishes[0].data,menuSlot:{...dishes[0].data.menuSlot,day:'2026-11-29'}}}];
const library=images.map((image,i)=>({...dishes[0],id:'qa-library-'+i,name:image.name,status:'APPROVED',reviewed_by:'qa',reviewed_at:'2026-11-30',data:{...dishes[0].data,image:image.image,scheduledSlot:{dayIndex:Math.floor(i/6),meal:i%6<3?'LUNCH':'DINNER',option:i%3+1}}}));
function Fixture(){const[count,setCount]=useState(5);const[kitchen,setKitchen]=useState(false);const[week,setWeek]=useState(null);const selected=count===0?[]:count===6?[...packs,{...packs[0],id:'qa-new',name:'Gói mới do bếp thêm',description:'Mô tả mới từ bếp'}]:packs;return <><div style={{padding:12}}><button onClick={()=>setCount(6)}>Thêm gói thứ 6</button><button onClick={()=>setCount(0)}>Chưa công bố</button><button onClick={()=>setKitchen(true)}>Khu bếp thử</button></div>{kitchen?<div className='kitchen-main'><KitchenCuration data={{recipes:library,ingredients:[ingredient],kits:[],orders:[],stock:[],shifts:[],curation:{weeks:week?[week]:[],packages:[]}}} refresh={async()=>{if(window.__qaSavedWeek)setWeek(window.__qaSavedWeek)}} editRecipe={()=>{}} newRecipe={()=>{}} importRecipes={()=>{}}/></div>:<><HomeWeeklyPackages packages={selected}/><HomeMenuCarousel recipes={[...dishes,...excluded]} ingredients={[ingredient]} catalogDay='2026-12-01'/></>}</>};createRoot(document.getElementById('root')).render(<Fixture/>);`;

await mkdir(root, { recursive: true });
const bundle = await build({
  absWorkingDir: process.cwd(),
  stdin: { contents: source, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true,
  platform: "browser",
  format: "iife",
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "fixture-next",
      setup(b) {
        b.onResolve({ filter: /^next\/(link|navigation)$/ }, (args) => ({
          path: args.path,
          namespace: "fixture-next",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture-next" }, (args) => ({
          contents: args.path.endsWith("/link")
            ? "import React from'react';export default function Link({href,children,...props}){return React.createElement('a',{...props,href},children)}"
            : "export const useRouter=()=>({refresh(){}});",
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
  const actual = await page.request.get(base + "/");
  if (!actual.ok()) throw Error("Live homepage is not available");
  const css =
    (await actual.text())
      .match(/<link\b[^>]*rel="stylesheet"[^>]*>/g)
      ?.join("") ?? "";
  if (!css) throw Error("Missing live stylesheet links");
  await page.route(base + "/__qa/home-catalog", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="vi"><head>${css}</head><body><div id="root"></div><script src="/__qa/home-catalog.js"></script></body></html>`,
    }),
  );
  await page.route(base + "/__qa/home-catalog.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: bundle.outputFiles[0].text,
    }),
  );
  const writes = [];
  await page.route("**/api/kitchen/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON();
    writes.push({ path, body });
    if (path.endsWith("/curation-week"))
      await page.evaluate((body) => {
        window.__qaSavedWeek = {
          week_start: body.weekStart,
          revision: 1,
          entries: body.entries,
          needsReview: true,
        };
      }, body);
    if (path.endsWith("/curation-week-review"))
      await page.evaluate(() => {
        window.__qaSavedWeek = {
          ...window.__qaSavedWeek,
          revision: 2,
          reviewed_at: "2026-11-30",
          reviewed_by: "qa",
          needsReview: false,
        };
      });
    return route.fulfill({ json: { ok: true } });
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/__qa/home-catalog");
  await page.locator(".ap-home-pack").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  if ((await page.locator(".ap-home-pack").count()) !== 5)
    throw Error("Expected five real component cards");
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".ap-home-pack img")].every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );
  await page
    .locator(".ap-home-packs")
    .screenshot({ path: root + "/packages-1440.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page
    .locator(".ap-home-packs")
    .screenshot({ path: root + "/packages-1920.png" });
  await page.locator(".ap-home-menu").scrollIntoViewIfNeeded();
  await page
    .locator(".ap-home-menu")
    .screenshot({ path: root + "/menu-1920.png" });
  await page.setViewportSize({ width: 1440, height: 1080 });
  if ((await page.locator(".ap-home-dish").count()) !== 8)
    throw Error(
      "Current-week dishes missing, or draft / other weeks were shown",
    );
  if (
    (await page.getByText("Đã qua ngày phục vụ", { exact: true }).count()) !== 2
  )
    throw Error("Earlier days of the current week must remain viewable");
  if ((await page.getByText("Chưa mở bán", { exact: true }).count()) !== 2)
    throw Error("Preview dishes must be visible and marked not for sale");
  await page.locator(".ap-home-menu").scrollIntoViewIfNeeded();
  await page
    .getByRole("button", { name: "Xem món tiếp theo", exact: true })
    .click();
  await page.waitForFunction(
    () => document.querySelector(".ap-home-menu-track").scrollLeft > 50,
  );
  await page
    .locator(".ap-home-menu")
    .screenshot({ path: root + "/menu-1440.png" });
  await page.locator(".ap-home-dish-button").first().click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("heading", { name: "Nguyên liệu đã chia" }).waitFor();
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  await page.getByRole("button", { name: "Thêm gói thứ 6" }).click();
  if ((await page.locator(".ap-home-pack").count()) !== 6)
    throw Error("New package did not appear");
  if (
    !(await page.locator(".ap-home-packs-cta").textContent()).includes("6 GÓI")
  )
    throw Error("Package count did not update");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.locator(".ap-home-packs").scrollIntoViewIfNeeded();
  await page
    .locator(".ap-home-packs")
    .screenshot({ path: root + "/packages-390.png" });
  await page.locator(".ap-home-menu").scrollIntoViewIfNeeded();
  await page
    .locator(".ap-home-menu")
    .screenshot({ path: root + "/menu-390.png" });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Mobile overflow");
  await page.getByRole("button", { name: "Chưa công bố", exact: true }).click();
  if (await page.locator(".ap-home-pack").count())
    throw Error("Unpublished packages still visible");
  await page.locator(".ap-home-packs-empty").waitFor();
  await page.getByRole("button", { name: "Khu bếp thử" }).click();
  await page.getByLabel("Tìm món trong thư viện").fill("Cá Basa");
  await page.getByRole("button", { name: "Chọn hết kết quả tìm kiếm" }).click();
  const filteredSelected = await page
    .getByRole("button", { name: "Bỏ chọn", exact: true })
    .count();
  if (!filteredSelected || filteredSelected >= 42)
    throw Error("Search selection did not respect filter");
  await page.getByLabel("Tìm món trong thư viện").fill("");
  await page.getByRole("button", { name: "Chọn hết", exact: true }).click();
  if (
    (await page
      .getByRole("button", { name: "Bỏ chọn", exact: true })
      .count()) !== 42
  )
    throw Error("Select all did not choose 42");
  await page.getByRole("button", { name: "Lưu danh sách tuần" }).click();
  await page
    .getByRole("button", { name: "Duyệt & hiển thị thực đơn", exact: true })
    .click();
  await page.waitForFunction(() =>
    document.body.textContent.includes(
      "Đã duyệt và hiển thị thực đơn tuần cho khách.",
    ),
  );
  if (
    !writes.some(
      (write) =>
        write.path.endsWith("/curation-week-review") &&
        write.body.confirmed === true,
    )
  )
    throw Error("Weekly review was not explicitly confirmed");
  await page
    .locator(".curation-summary")
    .screenshot({ path: root + "/kitchen-review-390.png" });
  const selection = writes.find((write) =>
    write.path.endsWith("/curation-week"),
  )?.body.entries;
  if (
    selection?.length !== 42 ||
    new Set(selection.map((entry) => entry.recipeId)).size !== 42
  )
    throw Error("Invalid save payload");
  for (let d = 0; d < 7; d++)
    for (const meal of ["LUNCH", "DINNER"])
      if (
        selection.filter((entry) => entry.dayIndex === d && entry.meal === meal)
          .length !== 3
      )
        throw Error("Invalid meal capacity");
  if (errors.length) throw Error(errors.join("\n"));
  await writeFile(
    root + "/report.json",
    JSON.stringify(
      {
        fixtureOnly: true,
        databaseWrites: false,
        packages: [5, 6, 0],
        menuCards: 8,
        earlierCurrentWeekDaysVisible: true,
        detailDialog: true,
        carousel: true,
        mobileOverflow: false,
        bulkSelection: 42,
        filterSelection: filteredSelected,
        savedSlots: 14,
        explicitWeeklyReview: true,
        navigationMockedOnlyInFixture: true,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: package counts 5→6→0; live-source components, carousel, detail modal, mobile, filtered select-all and 42 unique dishes / 3 per meal. All business writes intercepted.",
  );
} finally {
  await browser.close();
}
