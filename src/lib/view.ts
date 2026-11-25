import type {
  Kit,
  Recipe,
  Ingredient,
  DraftData,
  Order,
  Profile,
  CreditOverview,
} from "./types";
import type { MenuCycle } from "./kitchen-menu";
import type { WeeklyStock } from "./weekly-menu";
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
  inventoryRevision?: number;
  inventoryDays?: { day: string; confirmed_at: string }[];
  inventory?: import("./inventory").InventoryRow[];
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
  shifts: { day: string; shift: string; capacity: number; booked: number }[];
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
  profile?: Profile;
  credits?: CreditOverview;
  resumePlanner?: boolean;
  aiConfigured?: boolean;
  returnTo?: string;
};
