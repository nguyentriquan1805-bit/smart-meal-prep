import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { session } from "@/lib/auth";
import { canPreviewLocalCheckout } from "@/lib/checkout-preview";
import {
  publicCatalog,
  getCartAvailability,
  getOwned,
  getOrders,
  kitchenData,
  refreshQuote,
  availability,
} from "@/lib/service";
import { isWindowExpired, resolveWindow } from "@/lib/delivery-config";
import { weekStart } from "@/lib/domain";
import { orderingWeeks } from "@/lib/ordering-week";
import { getDeliverySlotStates, listCustomerAddresses } from "@/lib/delivery-service";
import { getAccountOverview, getKitGuideByCode } from "@/lib/account-service";
import { pool } from "@/lib/db";
import { creditOverview } from "@/lib/credits";
import type { DraftData } from "@/lib/types";
import type { ViewData } from "@/lib/view";
import { HELP_REQUEST, helpArticles } from "@/lib/help-center";
import { knowledgeCategory, knowledgeCode } from "@/lib/knowledge";
import { findKnowledge, listKnowledge } from "@/lib/knowledge-service";
import { kitchenPermissions } from "@/lib/kitchen-permissions";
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
        "account",
        "kit",
        "auth",
        "credits",
        "kitchen",
        "about",
        "help-center",
        "knowledge",
      ].includes(parts[0])
    ) ||
    (parts.length > 2 && !isKitchenIngredientDay)
  )
    notFound();
  if (
    (["planner", "auth", "credits", "about", "cart", "account"].includes(parts[0]) &&
      parts.length !== 1) ||
    (["plan", "checkout", "dishes", "kit"].includes(parts[0]) && parts.length !== 2)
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
      !["ingredients", "recipes", "orders", "prep", "knowledge"].includes(parts[1])
    )
      notFound();
    if (!s?.user) redirect(`/auth?next=${encodeURIComponent(path)}`);
    if (s.user.role !== "KITCHEN") notFound();
    if (parts[1] === "knowledge") {
      const permissions = await kitchenPermissions(pool, s);
      if (!permissions.includes("MENU") && !permissions.includes("MANAGE")) notFound();
      data.permissions = permissions;
      data.knowledgeAdmin = await listKnowledge(pool, true);
    } else Object.assign(data, await kitchenData(s));
  } else if (parts[0] === "knowledge") {
    const code = knowledgeCode.safeParse(parts[1]);
    if (parts[1] && !code.success) notFound();
    const [articles, article] = await Promise.all([
      listKnowledge(),
      code.success ? findKnowledge(code.data) : undefined,
    ]);
    if (parts[1] && !article) notFound();
    const category = knowledgeCategory.safeParse(query.category);
    data.knowledge = {
      articles,
      article,
      category: category.success ? category.data : undefined,
      query: typeof query.q === "string" ? query.q.trim().slice(0, 160) : "",
    };
  } else if (parts[0] === "help-center") {
    const segment = parts[1];
    if (
      segment &&
      segment !== "search" &&
      segment !== "request" &&
      !helpArticles.some((article) => article.id === segment)
    )
      notFound();
    data.help = {
      query:
        typeof query.q === "string" ? query.q.trim().slice(0, 160) : undefined,
      topic: typeof query.topic === "string" ? query.topic : undefined,
    };
    if (segment === "request") {
      const orderId = typeof query.order === "string" ? query.order : undefined;
      const next = orderId
        ? `${HELP_REQUEST}?order=${encodeURIComponent(orderId)}`
        : HELP_REQUEST;
      if (!s?.user) redirect(`/auth?next=${encodeURIComponent(next)}`);
      const orders = await getOrders(s);
      if (orderId && !orders.some((order) => order.id === orderId)) notFound();
      data.help.orderId = orderId;
      data.help.orders = orders.map(({ id, deliveries, snapshot }) => ({
        id,
        deliveries: deliveries.map(({ id, day, shift, delivery_window }) => ({
          id, day, shift, delivery_window,
        })),
        meals: snapshot.meals.map(({ id, name, deliveryId, deliveryDay, shift }) => ({
          id, name, deliveryId, deliveryDay, shift,
        })),
      }));
    }
  } else if (parts[0] === "account") {
    const tab =
      query.tab === "guides" || query.tab === "support" ? query.tab : undefined;
    if (!s?.user) {
      const next = tab ? `/account?tab=${tab}` : "/account";
      redirect(`/auth?next=${encodeURIComponent(next)}`);
    }
    data.accountTab = tab;
    data.account = await getAccountOverview(s);
  } else if (parts[0] === "kit") {
    const guide = await getKitGuideByCode(parts[1], s?.user?.id);
    if (!guide) notFound();
    data.kitGuide = guide;
  } else if (parts[0] === "orders") {
    if (!s?.user) redirect(`/auth?next=${encodeURIComponent(path)}`);
    data.orders = await getOrders(s);
    if (parts[1] && !data.orders.some((o) => o.id === parts[1])) notFound();
    const orderIds = data.orders.map((o) => o.id);
    const orderDays = data.orders.flatMap((o) =>
      o.deliveries.map((d) => d.day),
    );
    const [addresses, slotStates, kitsRes, ticketsRes] = await Promise.all([
      listCustomerAddresses(pool, s.user.id),
      getDeliverySlotStates(pool, orderDays),
      orderIds.length
        ? pool.query(
            "SELECT code, order_id, delivery_id, meal_id FROM kitchen_kits WHERE order_id=ANY($1::text[])",
            [orderIds],
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      pool.query(
        "SELECT * FROM customer_support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30",
        [s.user.id],
      ),
    ]);
    for (const order of data.orders) {
      for (const meal of order.snapshot.meals) {
        const kit = kitsRes.rows.find(
          (k) =>
            k.order_id === order.id &&
            k.meal_id === meal.id &&
            (!meal.deliveryId || k.delivery_id === meal.deliveryId),
        );
        if (kit?.code) meal.kitCode = String(kit.code);
      }
    }
    data.addresses = addresses;
    data.slotStates = slotStates;
    data.supportTickets = ticketsRes.rows.map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      order_id: r.order_id ? String(r.order_id) : null,
      delivery_id: r.delivery_id ? String(r.delivery_id) : null,
      category: r.category,
      subject: String(r.subject),
      description: String(r.description),
      status: r.status,
      kitchen_note: String(r.kitchen_note ?? ""),
      created_at: new Date(r.created_at).toISOString(),
    }));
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
      else {
        let draftData = d.data as DraftData;
        if (draftData.checkoutPreview && !canPreviewLocalCheckout((await headers()).get("host")))
          notFound();
        const hasExpiredSlot = draftData.meals.some((m) => {
          const day = m.deliveryDay || m.day;
          const win = resolveWindow(m.deliveryWindow, m.shift).id;
          return isWindowExpired(day, win);
        });
        if (hasExpiredSlot && !draftData.checkoutPreview) {
          try {
            draftData = await refreshQuote(draftData);
            await pool.query("UPDATE checkout_drafts SET data=$1 WHERE id=$2", [
              draftData,
              d.id,
            ]);
          } catch {
            // Giữ nguyên dữ liệu hiện có nếu không thể làm mới báo giá
          }
        }
        const days = draftData.meals.map((m) => m.deliveryDay || m.day);
        const [slotStates, addresses] = await Promise.all([
          getDeliverySlotStates(pool, days),
          s.user ? listCustomerAddresses(pool, s.user.id) : Promise.resolve([]),
        ]);
        if (!draftData.defaultAddress && addresses.length) {
          draftData.defaultAddress =
            addresses.find((a) => a.is_default) ?? addresses[0];
        }
        if (!draftData.checkoutPreview) {
          const failures = await availability(pool, draftData.meals, false, draftData.weeklyPlan);
          data.checkoutProblem = [...new Set(failures)].join(" ") || undefined;
        }
        data.draft = { id: d.id, data: draftData };
        data.slotStates = slotStates;
        data.addresses = addresses;
      }
    } catch {
      notFound();
    }
  } else if (path !== "/auth" && path !== "/about") {
    const catalog = await publicCatalog();
    Object.assign(data, catalog);
    if (path === "/cart") {
      Object.assign(data, await getCartAvailability(catalog));
      data.checkoutPreviewAvailable = canPreviewLocalCheckout((await headers()).get("host"));
    }
    if (parts[0] === "dishes") {
      const matches = (data.menuRecipes ?? data.recipes).filter(
        (recipe) => (recipe.data.sourceRecipeId ?? recipe.id) === parts[1],
      );
      const targetWeek = typeof query.week === "string" ? query.week : orderingWeeks().defaultWeek;
      data.dishRecipe = matches.find((recipe) =>
        recipe.data.menuSlot && weekStart(recipe.data.menuSlot.day) === targetWeek);
      if (typeof query.week !== "string") data.dishRecipe ??= matches[0];
      if (!data.dishRecipe) notFound();
    }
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
