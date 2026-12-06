import type {
  Kit,
  Recipe,
  Ingredient,
  DraftData,
  Order,
  Profile,
  CreditOverview,
  DeliveryAddress,
  AccountOverview,
  CookingGuideEntry,
  CustomerSupportTicket,
} from "./types";
import type { SlotStateView } from "./delivery-config";
import type { MenuCycle } from "./kitchen-menu";
import type { WeeklyStock } from "./weekly-menu";
import type { HelpOrder } from "./help-center";
import type { KnowledgeArticle, KnowledgeCategory, KnowledgeSummary } from "./knowledge";
export type AvailableKit = Kit & {
  availability?: {
    servings: number;
    days: { day: string; available: boolean; reason: string }[];
  }[];
};
export type Stock = {
  day: string;
  ingredient_id: string;
  name: string;
  unit: string;
  expected: string;
  actual: string | null;
  reserved: string;
};
export type ViewData = {
  plannerSlots?: string[];
  checkoutProblem?: string;
  dishRecipe?: Recipe;
  knowledge?: { articles: KnowledgeSummary[]; article?: KnowledgeArticle; category?: KnowledgeCategory; query: string };
  knowledgeAdmin?: KnowledgeSummary[];
  help?: { query?: string; topic?: string; orderId?: string; orders?: HelpOrder[] };
  accountTab?: "guides" | "support";
  catalogDay?: string;
  menuRecipes?: Recipe[];
  curation?: {
    weeks: import("./curation-types").CurationWeek[];
    packages: import("./curation-types").CuratedPackage[];
  };
  weeklyPackages?: import("./curation-types").CuratedPackage[];
  menuOffers?: Recipe[];
  kitchenKits?: import("./kitchen-kits").KitchenKit[];
  kitchenIssues?: {
    id: string;
    order_id: string;
    day?: string;
    kind: string;
    details: Record<string, unknown>;
    created_at: string;
  }[];
  planningDays?: string[];
  menuMeals?: import("./menu-meals").MenuMeal[];
  permissions?: string[];
  inventoryShortages?: {
    ingredientId: string;
    name: string;
    unit: string;
    day: string;
    physical: number;
    blocked: number;
    usable: number;
    reserved: number;
    available: number;
    shortage: number;
    orders: string[];
  }[];
  inventoryReceipts?: {
    id: string;
    day: string;
    kind: string;
    reason: string;
    actor_name: string | null;
    created_at: string;
    lines: {
      ingredient_id: string;
      name: string;
      unit: string;
      quantity: string;
      before_quantity: string;
      after_quantity: string;
    }[];
  }[];
  inventoryMovements?: {
    id: string;
    day: string;
    ingredient_id?: string;
    name: string;
    unit: string;
    kind: string;
    quantity: string;
    reason: string;
    actor_name: string;
    created_at: string;
  }[];
  inventoryClosures?: {
    day: string;
    note: string;
    created_at: string;
    summary?: {
      nextDay?: string;
      movedCount?: number;
      moved?: {
        ingredientId: string;
        name: string;
        unit: string;
        quantity: number;
      }[];
    };
  }[];
  inventoryRevision?: number;
  inventoryDays?: { day: string; confirmed_at: string }[];
  inventory?: import("./inventory").InventoryRow[];
  ingredientPrices?: import("./ingredient-prices").IngredientPriceRow[];
  inventoryAllocations?: import("./inventory").Allocation[];
  inventoryEvents?: {
    id: string;
    kind: string;
    actor_name: string;
    created_at: string;
    payload: {
      day?: string;
      rows?: { ingredientId: string; quantity: number }[];
    };
  }[];
  kits: AvailableKit[];
  recipes: Recipe[];
  ingredients: Ingredient[];
  orders: Order[];
  stock: Stock[];
  shifts: {
    day: string;
    shift: string;
    capacity: number;
    booked: number;
    capacity_servings?: number;
    booked_servings?: number;
    configuration_version?: number;
    opens_at?: string;
    cutoff_at?: string;
    prep_at?: string;
    handoff_at?: string;
    handoff_end_at?: string;
  }[];
  menus?: MenuCycle[];
  weeklyStock?: WeeklyStock[];
  imports?: {
    id: string;
    filename: string;
    created_at: string;
    count: number;
  }[];
  plan?: { id: string; data: DraftData; revision: number };
  draft?: { id: string; data: DraftData };
  checkoutPreviewAvailable?: boolean;
  addresses?: DeliveryAddress[];
  slotStates?: SlotStateView[];
  cartStockMap?: Record<
    string,
    {
      stockStatus: "IN_STOCK" | "LOW_OR_ZERO_DEMO";
      note: string;
      capacityRemaining?: number;
    }
  >;
  account?: AccountOverview;
  kitGuide?: CookingGuideEntry;
  supportTickets?: CustomerSupportTicket[];
  profile?: Profile;
  credits?: CreditOverview;
  resumePlanner?: boolean;
  aiConfigured?: boolean;
  returnTo?: string;
};
