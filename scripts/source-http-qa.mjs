// QA launcher only: explicitly import with node --import. Application source
// never imports this file. Synthetic HTTP responses carry visible QA titles.
import { Pool } from "pg";
const db = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep",
  max: 1,
});
const rows = (
  await db.query(
    "SELECT id,name,unit FROM ingredients WHERE id=ANY($1::text[])",
    [["rice", "beef", "chicken", "fish", "carrot", "broccoli"]],
  )
).rows;
await db.end();
const names = new Map(rows.map((i) => [i.id, i.name]));
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (url.origin === "https://monngonmoingay.com") {
    if (url.pathname === "/" || url.pathname === "/tim-kiem-mon-ngon/") {
      return new Response(
        Array.from(
          { length: 9 },
          (_, i) =>
            `<article class="flex-recipe"><a href="/qa-live-source-${i}/">QA fixture ${i}</a></article>`,
        ).join(""),
        { headers: { "content-type": "text/html" } },
      );
    }
    if(url.pathname==='/qa-source-large/')return new Response(`<script type="application/ld+json">${JSON.stringify({'@type':'Recipe',name:'Lẩu Gà · fixture QA',recipeYield:'4 người',totalTime:'PT25M',recipeIngredient:Array.from({length:18},(_,i)=>`Nguyên liệu kiểm thử ${i+1} 100g`),recipeInstructions:[{text:'Sơ chế đủ các thành phần kiểm thử.'},{text:'Nấu chín toàn bộ nguyên liệu kiểm thử.'},{text:'Chia phần và kiểm tra thành phẩm.'}]})}</script>`,{headers:{'content-type':'text/html'}});
    const match = url.pathname.match(/^\/qa-live-source-(\d)\/$/);
    if (match) {
      const index = Number(match[1]),
        protein = ["beef", "chicken", "fish"][index % 3],
        veg = index % 2 ? "carrot" : "broccoli";
      const recipe = {
        "@type": "Recipe",
        name: `QA giả lập ${index} — ${names.get(protein)} ${index % 2 ? "hấp" : "xào"}`,
        recipeYield: "1 người",
        totalTime: "PT25M",
        recipeIngredient: [
          `${names.get("rice")} 75g`,
          `${names.get(protein)} 150g`,
          `${names.get(veg)} 80g`,
        ],
        recipeInstructions: [
          { text: "Bước sơ chế nguyên liệu trong fixture kiểm thử." },
          { text: "Bước nấu chín trong fixture kiểm thử." },
          { text: "Bước chia phần trong fixture kiểm thử." },
        ],
      };
      return new Response(
        `<script type="application/ld+json">${JSON.stringify(recipe)}</script>`,
        { headers: { "content-type": "text/html" } },
      );
    }
    return new Response("Nguồn QA không có fixture cho URL này",{status:503});
  }
  if(!["localhost","127.0.0.1"].includes(url.hostname))throw new Error("QA blocked unexpected external request: "+url.hostname);
  return originalFetch(input, options);
};
