import { notFound, redirect } from "next/navigation";
import { session } from "@/lib/auth";
import { publicCatalog, getOwned, getOrders, kitchenData } from "@/lib/service";
import { pool } from "@/lib/db";
import { creditOverview } from "@/lib/credits";
import type { ViewData } from "@/lib/view";
import App from "@/components/App";

export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parts = (await params).slug || [];
  const path = "/" + parts.join("/");
  const query = await searchParams;
  const isKitchenIngredientDay =
    parts.length === 3 &&
    parts[0] === "kitchen" &&
    parts[1] === "ingredients" &&
    /^\d{4}-\d{2}-\d{2}$/.test(parts[2]) &&
    !Number.isNaN(Date.parse(parts[2])) &&
    new Date(parts[2] + "T12:00:00Z").toISOString().slice(0, 10) === parts[2];
  if (
    !(
      path === "/" ||
      [
        "meal-kits",
        "dishes",
        "cart",
        "weekly-packs",
        "planner",
        "plan",
        "checkout",
        "orders",
        "auth",
        "credits",
        "kitchen",
        "about",
      ].includes(parts[0])
    ) ||
    (parts.length > 2 && !isKitchenIngredientDay)
  )
    notFound();
  if (
    (["planner", "auth", "credits", "about", "cart"].includes(parts[0]) &&
      parts.length !== 1) ||
    (["plan", "checkout", "dishes"].includes(parts[0]) && parts.length !== 2)
  )
    notFound();
  const s = await session();
  const data: ViewData = {
    kits: [],
    recipes: [],
    ingredients: [],
    orders: [],
    stock: [],
    shifts: [],
    aiConfigured: !!process.env.AI_API_KEY && !!process.env.AI_MODEL,
  };
  if (parts[0] === "kitchen") {
    if (
      parts[1] &&
      !["ingredients", "recipes", "orders", "prep"].includes(parts[1])
    )
      notFound();
    if (!s?.user) redirect(`/auth?next=${encodeURIComponent(path)}`);
    if (s.user.role !== "KITCHEN") notFound();
    Object.assign(data, await kitchenData(s));
  } else if (parts[0] === "orders") {
    if (!s?.user) redirect(`/auth?next=${encodeURIComponent(path)}`);
    data.orders = await getOrders(s);
    if (parts[1] && !data.orders.some((o) => o.id === parts[1])) notFound();
  } else if (parts[0] === "credits") {
    if (!s?.user) redirect("/auth?next=%2Fcredits");
    if (s.user.role !== "CUSTOMER") notFound();
    const returnParam =
      typeof query.returnTo === "string" ? query.returnTo : undefined;
    const inputParam =
      typeof query.input === "string" ? query.input : undefined;
    const target =
      returnParam || (inputParam ? `/planner?input=${inputParam}` : undefined);
    if (target && target.startsWith("/planner")) {
      const match = target.match(/[?&]input=([a-zA-Z0-9-]+)/);
      if (match) {
        try {
          await getOwned("planner_inputs", match[1], s);
          data.returnTo = target;
        } catch {
          // draft không tồn tại, hết hạn hoặc không thuộc user này
        }
      } else {
        data.returnTo = target;
      }
    }
  } else if (parts[0] === "plan" || parts[0] === "checkout") {
    if (!s) notFound();
    try {
      const d = await getOwned(
        parts[0] === "plan" ? "plans" : "checkout_drafts",
        parts[1],
        s,
      );
      if (parts[0] === "plan")
        data.plan = { id: d.id, data: d.data, revision: d.revision };
      else data.draft = { id: d.id, data: d.data };
    } catch {
      notFound();
    }
  } else if (path !== "/auth" && path !== "/about") {
    Object.assign(data, await publicCatalog());
    if (
      parts[0] === "dishes" &&
      !(data.menuRecipes ?? data.recipes).some(
        (recipe) => (recipe.data.sourceRecipeId ?? recipe.id) === parts[1],
      )
    )
      notFound();
    if (
      parts[0] === "meal-kits" &&
      parts[1] &&
      !data.kits.some((k) => k.id === parts[1])
    )
      notFound();
    if (
      parts[0] === "weekly-packs" &&
      parts[1] &&
      !data.weeklyPackages?.some((p) => p.id === parts[1])
    )
      notFound();
    if (path === "/planner" && s?.user)
      data.profile = (
        await pool.query("SELECT data FROM saved_profiles WHERE user_id=$1", [
          s.user.id,
        ])
      ).rows[0]?.data;
    if (path === "/planner" && typeof query.input === "string" && s) {
      try {
        const input = await getOwned("planner_inputs", query.input, s);
        data.profile = input.data;
        data.resumePlanner = true;
      } catch {
        notFound();
      }
    }
  }
  if (
    s?.user?.role === "CUSTOMER" &&
    (path === "/credits" ||
      path === "/planner" ||
      parts[0] === "plan" ||
      parts[0] === "orders")
  )
    data.credits = await creditOverview(s.user.id);
  return (
    <App
      route={path}
      data={JSON.parse(JSON.stringify(data))}
      user={s?.user || null}
      next={typeof query.next === "string" ? query.next : "/orders"}
    />
  );
}
