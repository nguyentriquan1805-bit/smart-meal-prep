import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile, readFile } from "node:fs/promises";
const base = "http://127.0.0.1:3000",
  out = ".impeccable/review/dish-cart-reviews";
await mkdir(out, { recursive: true });
const source = `import React from 'react';import{createRoot}from'react-dom/client';
import{LiveMealCatalog,CuratedWeeklyPackDetail}from'./src/components/CuratedWeeklyPacks';import DishDetail from'./src/components/DishDetail';import ShoppingCart,{CartCount}from'./src/components/ShoppingCart';
import{DISH_IMAGE_LIBRARY as photos}from'./src/lib/dish-image-library';import{today,weekStart}from'./src/lib/domain';import{curationPackageTotals}from'./src/lib/curation-types';
const start=weekStart(today()),user={id:'qa-customer',name:'Khách thử giao diện',role:'CUSTOMER',email:'fixture@example.test'};
const foods=photos.slice(0,3).map((photo,index)=>({id:'offer-'+index,name:index===1?'Cơm gà gừng cùng cải thìa và rau củ theo mùa':photo.name,version:1,status:'SELLING',data:{sourceRecipeId:'M0'+(index+1),dishCode:photo.code,directSale:true,menuState:'OPEN',image:photo.image,price:59000,price2:109000,minutes:20,baseKcal:450,scaleMode:'PROPORTIONAL',parts:[{ingredientId:'rice',quantity:150,min:150,max:150,prep:'Nấu cơm'}],seasonings:[{name:'Nước mắm',quantity:5,unit:'ml'}],description:index===1?'Món cơm với phần gà thơm gừng, thêm cải thìa và rau củ để bữa ăn thêm phong phú. Nguyên liệu được chia sẵn cho bạn tự nấu tại nhà.':'Nguyên liệu chia sẵn cho một bữa cơm nhà.',tags:[],tools:['Chảo'],steps:['Làm nóng chảo rồi cho nguyên liệu đã sơ chế vào.','Nấu chín và bày ra đĩa cùng cơm.'],openDays:[start],menuSlot:{day:start,meal:'LUNCH',option:index+1,cycleId:'qa'}}}));
const ingredients=[{id:'rice',name:'Gạo',unit:'g',kcal_100:130,step:1,allergens:[],constituents:[],source:'fixture',data_status:'KNOWN'}];
const entries=Array.from({length:14},(_,i)=>({recipeId:foods[i%3].id,dayIndex:Math.floor(i/2),meal:i%2?'DINNER':'LUNCH'}));
const pack={id:'qa-pack',name:'Everyday Balance',description:'Cân bằng mỗi ngày',week_start:start,revision:1,active:true,entries,recipes:foods,...curationPackageTotals(entries,foods)};
const path=location.pathname;const recipe=foods.find(recipe=>'/dishes/'+recipe.data.sourceRecipeId===path)??foods[0];
const route=path.startsWith('/dishes/')?<DishDetail recipe={recipe} ingredients={ingredients} user={user}/>:path==='/cart'?<ShoppingCart recipes={foods}/>:path.startsWith('/weekly-packs/')?<CuratedWeeklyPackDetail pack={pack} user={user}/>:<LiveMealCatalog recipes={foods} catalogDay={today()}/>;
createRoot(document.getElementById('root')).render(<><header className="ap-header-wrap"><div className="ap-header-pill"><a href="/meal-kits" className="ap-brand-text">À POINT</a><a href="/cart" className="ap-icon-btn" aria-label="Giỏ hàng">Giỏ<CartCount/></a></div></header><main className="ap-main">{route}</main></>);`;
const bundle = await build({
  stdin: { contents: source, resolveDir: process.cwd(), loader: "tsx" },
  outfile: ".local/dish-cart-reviews-fixture.js",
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
            ? "import React from'react';export default function Link({href,children,...props}){return React.createElement('a',{...props,href},children)}"
            : "const router={refresh(){}};export const useRouter=()=>router;",
        }));
      },
    },
  ],
});
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
  });
  const html = await (await page.request.get(base)).text();
  const css = html.match(/<link\b[^>]*rel="stylesheet"[^>]*>/g)?.join("") ?? "";
  const style =
    bundle.outputFiles.find((file) => file.path.endsWith(".css"))?.text ?? "";
  await page.route(base + "/**", async (route) => {
    const url = new URL(route.request().url());
    if (
      [
        "/meal-kits",
        "/cart",
        "/dishes/M01",
        "/dishes/M02",
        "/dishes/M03",
        "/weekly-packs/qa-pack",
      ].includes(url.pathname)
    )
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="vi"><head>${css}<style>${style}</style></head><body><div id="root"></div><script src="/__qa/dish-reviews.js"></script></body></html>`,
      });
    if (url.pathname === "/__qa/dish-reviews.js")
      return route.fulfill({
        contentType: "application/javascript",
        body: bundle.outputFiles.find((file) => file.path.endsWith(".js")).text,
      });
    return route.continue();
  });
  const reviews = new Map();
  const requests = [];
  let failNextReview = false;
  const photo = await readFile(
    "public/images/m01_th_t_heo_x_o_ti_u_en_u_que.jpeg",
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    requests.push({ path: url.pathname, method: req.method() });
    if (url.pathname === "/api/reviews") {
      if (req.method() === "GET") {
        const rows =
          reviews.get(
            url.searchParams.get("type") +
              ":" +
              url.searchParams.get("productId"),
          ) ?? [];
        return route.fulfill({
          json: {
            reviews: rows,
            count: rows.length,
            average: rows.length
              ? rows.reduce((sum, row) => sum + row.rating, 0) / rows.length
              : 0,
            nextCursor: null,
          },
        });
      }
      if (req.method() === "POST") {
        if (failNextReview) {
          failNextReview = false;
          return route.fulfill({
            status: 500,
            json: {
              error: "Chưa lưu được đánh giá. Giữ lại nội dung và thử lại.",
            },
          });
        }
        const form = await new Response(req.postDataBuffer(), {
          headers: { "Content-Type": req.headers()["content-type"] },
        }).formData();
        if (form.getAll("photos").length !== 1)
          throw Error("Photo did not reach review API");
        const type = form.get("type"),
          productId = form.get("productId");
        const id = "11111111-1111-4111-8111-111111111111";
        const row = {
          id,
          author: "Khách thử giao diện",
          rating: Number(form.get("rating")),
          comment: form.get("comment"),
          createdAt: "2026-12-01T03:00:00Z",
          images: ["/api/review-images/" + id],
          own: true,
        };
        reviews.set(type + ":" + productId, [row]);
        return route.fulfill({ status: 201, json: { id, images: row.images } });
      }
      if (req.method() === "DELETE") {
        for (const [key, rows] of reviews)
          reviews.set(
            key,
            rows.filter((row) => row.id !== url.searchParams.get("id")),
          );
        return route.fulfill({ json: { ok: true } });
      }
    }
    if (url.pathname.startsWith("/api/review-images/"))
      return route.fulfill({ contentType: "image/jpeg", body: photo });
    if (url.pathname === "/api/drafts/cart") {
      const body = req.postDataJSON();
      if (body.items.length !== 2 || body.items[0].quantity !== 2)
        throw Error("Wrong cart payload");
      return route.fulfill({ json: { id: "fixture-cart" } });
    }
    throw Error("Unexpected API request " + url.pathname);
  });
  await page.route(base + "/checkout/fixture-cart", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Thanh toán bản thử</h1>",
    }),
  );
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/meal-kits");
  await page
    .getByRole("button", { name: "Chọn món", exact: true })
    .first()
    .waitFor();
  await page
    .getByRole("button", { name: "Chọn món", exact: true })
    .first()
    .hover();
  await page.waitForTimeout(220);
  const hover = await page
    .getByRole("button", { name: "Chọn món", exact: true })
    .first()
    .evaluate((node) => ({
      background: getComputedStyle(node).backgroundColor,
      transform: getComputedStyle(node).transform,
    }));
  expect(hover.background).toBe("rgb(211, 22, 12)");
  expect(hover.transform).not.toBe("none");
  await page
    .getByRole("button", { name: "Chọn món", exact: true })
    .first()
    .click();
  expect(page.url()).toBe(base + "/meal-kits");
  await expect(page.locator("output").first()).toHaveText("1 phần");
  expect(requests.some((req) => req.path.includes("drafts"))).toBe(false);
  await page
    .getByRole("button", { name: /Tăng số lượng/ })
    .first()
    .click();
  await expect(page.locator("output").first()).toHaveText("2 phần");
  await page
    .getByRole("button", { name: "Chọn món", exact: true })
    .first()
    .click();
  await page.reload();
  await expect(page.locator("output").first()).toHaveText("2 phần");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1050 });
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".wp-grid img").last().waitFor();
    const gaps = await page.locator(".wp-card").evaluateAll((cards) =>
      cards.map((card) => {
        const action = card.querySelector("button");
        return Math.round(
          card.getBoundingClientRect().bottom -
            action.getBoundingClientRect().bottom,
        );
      }),
    );
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: out + `/catalog-${width}.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  }
  await page.locator(".wp-card h2").first().click();
  await page.waitForURL(base + "/dishes/M01");
  await expect(
    page.getByRole("heading", { name: "Trong phần ăn có gì?" }),
  ).toBeVisible();
  await page
    .getByLabel("Nhận xét của bạn")
    .fill("Món ngon, phần ăn vừa đủ và dễ nấu.");
  await page.getByLabel("Thêm ảnh bữa ăn").setInputFiles({
    name: "bua-an.jpg",
    mimeType: "image/jpeg",
    buffer: photo,
  });
  await expect(page.getByAltText("Ảnh sắp gửi 1")).toBeVisible();
  failNextReview = true;
  await page.getByRole("button", { name: "Gửi đánh giá", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa lưu được");
  await expect(page.getByLabel("Nhận xét của bạn")).toHaveValue(
    "Món ngon, phần ăn vừa đủ và dễ nấu.",
  );
  await page.getByRole("button", { name: "Gửi đánh giá", exact: true }).click();
  await expect(page.getByText("Đã gửi đánh giá của bạn.")).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Món ngon, phần ăn vừa đủ và dễ nấu.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByAltText("Ảnh bữa ăn do Khách thử giao diện chia sẻ 1"),
  ).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1050 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: out + `/dish-${width}.png`, fullPage: true });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  }
  await page.goto(base + "/weekly-packs/qa-pack");
  await expect(
    page.getByRole("heading", { name: "Đánh giá từ khách hàng" }),
  ).toBeVisible();
  await page
    .getByLabel("Nhận xét của bạn")
    .fill("Gói ăn đa dạng, tiện cho cả tuần.");
  await page.getByLabel("Thêm ảnh bữa ăn").setInputFiles({
    name: "goi-an.jpg",
    mimeType: "image/jpeg",
    buffer: photo,
  });
  await page.getByRole("button", { name: "Gửi đánh giá", exact: true }).click();
  await expect(page.getByText("Đã gửi đánh giá của bạn.")).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1050 });
    await page
      .locator("#danh-gia")
      .screenshot({ path: out + `/package-reviews-${width}.png` });
  }
  await page.goto(base + "/cart");
  await expect(
    page.getByRole("heading", { name: "Giỏ hàng của bạn" }),
  ).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1050 });
    await page.screenshot({ path: out + `/cart-${width}.png`, fullPage: true });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  }
  await page
    .getByRole("button", { name: "Tiếp tục thanh toán", exact: true })
    .click();
  await page.waitForURL(base + "/checkout/fixture-cart");
  expect(errors).toEqual([]);
  await writeFile(
    out + "/report.json",
    JSON.stringify(
      {
        fixtureOnly: true,
        realBusinessWrites: false,
        inPlaceQuantity: true,
        persistence: true,
        cardBottomAlignment: true,
        redHoverLift: hover,
        dishPage: true,
        dishAndPackagePhotoReviews: true,
        failedReviewRetainsInput: true,
        cartCheckout: true,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: in-place quantities, equal card footers, red hover/lift, dish details, photo reviews/retry/persistence for dishes and packages, explicit cart checkout. No real business writes.",
  );
} finally {
  await browser.close();
}
