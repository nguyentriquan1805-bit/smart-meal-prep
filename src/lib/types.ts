export type Ingredient = {
  version?: number;
  category?: string;
  weight_basis?: "RAW" | "PREPPED" | "UNCONFIRMED";
  conversions?: { unit: string; factor: number; source: string }[];
  inventory_mode?: "DAILY" | "PANTRY";
  id: string;
  name: string;
  unit: string;
  kcal_100: number;
  allergens: string[];
  constituents: string[];
  data_status: string;
  source: string;
  step: number;
  pack_size?: number;
  pack_unit?: string;
  dietary_class?:
    | "PLANT"
    | "MEAT"
    | "FISH"
    | "SEAFOOD"
    | "EGG"
    | "DAIRY"
    | "UNKNOWN";
};
export type RecipePart = {
  role?: "PROTEIN" | "STARCH" | "FIXED";
  ingredientId: string;
  quantity: number;
  min: number;
  max: number;
  prep: string;
  packet?: string;
};
export type RecipeData = {
  directSale?: boolean;
  dishCode?: string;
  menuState?: string;
  sourceRecipeId?: string;
  sourceVersion?: number;
  menuOrigin?: "CHEF" | "WEB";
  importedFromList?: boolean;
  baseKcal?: number;
  scaleMode?: "PROPORTIONAL" | "RICE_ONLY";
  chefTips?: string[];
  seasonings?: {
    name: string;
    quantity: number;
    unit: string;
    note?: string;
    ingredientId?: string;
  }[];
  scheduledSlot?: {
    dayIndex: number;
    dayLabel: string;
    meal: "LUNCH" | "DINNER";
    option: number;
    bonus?: boolean;
  };
  proteinGroup?: string;
  cookingMethod?: string;
  source?: {
    id: string;
    url: string;
    provider: string;
    fetchedAt: string;
    hash: string;
    servings: number;
    ingredients: {
      text: string;
      ingredientId: string;
      batchQuantity: number;
      unit: string;
    }[];
  };
  menuSlot?: {
    cycleId: string;
    day: string;
    meal: "LUNCH" | "DINNER";
    option: number;
  };
  retiredMenu?: boolean;
  difficulty?: "EASY" | "MEDIUM" | "ADVANCED";
  image: string;
  minutes: number;
  price: number;
  price2?: number;
  tools: string[];
  parts: RecipePart[];
  steps: string[];
  tags: string[];
  openDays: string[];
  description: string;
};
export type Recipe = {
  id: string;
  name: string;
  status: string;
  version: number;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  data: RecipeData;
};
export type KitData = {
  directSale?: boolean;
  inventoryDay?: string;
  description: string;
  image: string;
  recipes: string[];
  price1: number;
  price2: number;
  openDays: string[];
  schedule?: { dayOffset: number; meal: "LUNCH" | "DINNER" }[];
  recipeOptions?: string[][];
};
export type Kit = { id: string; name: string; active: boolean; data: KitData };
export type Part = Ingredient & {
  quantity: number;
  displayQuantity?: number;
  displayUnit?: "g" | "ml";
  prep: string;
  packet?: string;
};
export type DeliveryAddress = {
  id?: string;
  label?: string;
  name: string;
  phone: string;
  district: string;
  street?: string;
  address: string;
  apartment?: string;
  floor?: string;
  gate?: string;
  note: string;
  preferred_window?: string;
  is_default?: boolean;
  saveToBook?: boolean;
};
export type Meal = {
  appliedWeek?: string;
  portionFactor?: number;
  budgetPriceCap?: number;
  directSale?: boolean;
  menuState?: string;
  orderable?: boolean;
  availabilityReason?: string;
  menuOrigin?: "CHEF" | "WEB";
  stockWeek?: string;
  stockDay?: string;
  originKind?: "DISH" | "WEEKLY_PACK" | "STANDARD" | "PLAN";
  originLabel?: string;
  packId?: string;
  dayIndex?: number;
  deliveryId?: string;
  kitCode?: string;
  deliveryWindow?: string;
  deliveryAddress?: DeliveryAddress;
  id: string;
  recipeId: string;
  name: string;
  image: string;
  minutes: number;
  price: number;
  unitPrice?: number;
  pairPrice?: number;
  quantity?: number;
  kcal: number;
  totalWeight: number;
  servings: number;
  day: string;
  meal: "LUNCH" | "DINNER";
  deliveryDay: string;
  shift: "LUNCH" | "EVENING";
  parts: Part[];
  seasonings?: {
    name: string;
    quantity: number;
    unit: string;
    note?: string;
    allergens?: string[];
  }[];
  steps: string[];
  tools: string[];
  version: number;
  reason?: string;
};
export type WeeklyPackCartSelection = {
  id?: string;
  packId: string;
  packName?: string;
  weekStart: string;
  dayIndices: number[];
  servings: 1 | 2;
  revision: number;
};
export type DraftData = {
  checkoutPreview?: true;
  weeklyPlan?: {
    packId: string;
    packName: string;
    revision: number;
    proteinBoost: boolean;
    costed?: boolean;
    capBudget?: boolean;
  };
  cartItems?: {
    id?: string;
    recipeId: string;
    quantity: number;
    servings?: 1 | 2;
    cookDay?: string;
    cookMeal?: "LUNCH" | "DINNER";
    deliveryWindow?:
      | "10:00-11:00"
      | "11:00-12:00"
      | "16:00-17:00"
      | "17:00-18:00";
  }[];
  weeklyPackItems?: WeeklyPackCartSelection[];
  defaultAddress?: DeliveryAddress | null;
  deliverySpeed?: "PRIORITY" | "STANDARD" | "SAVER";
  deliveryNote?: string;
  paymentMethod?: {
    group: string;
    providerId?: string;
    label: string;
    detail?: string;
  };
  demoMode?: boolean;
  bundleDiscount?: number;
  bundleLabel?: string;
  promoCode?: string;
  promoDiscount?: number;
  promoLabel?: string;
  discount?: number;
  source: "STANDARD" | "PERSONALIZED";
  title: string;
  servings: number;
  meals: Meal[];
  subtotal: number;
  shipping: number;
  total: number;
  kitId?: string;
  planId?: string;
  revision?: number;
  aiStatus?: string;
  profile?: Profile;
  preferences?: PlanPreferences;
  target?: number;
  planNotes?: string[];
};
export type Profile = {
  weeklyPackId?: string;
  age: number;
  sex: "male" | "female" | "other";
  height: number;
  weight: number;
  activity: number;
  goal: "healthy" | "lose" | "gain";
  servings: 1 | 2;
  likes: string[];
  dislikes: string[];
  avoid: string[];
  minutes: number;
  budget: number;
  dailyBudget?: number;
  mealBudget?: number;
  save: boolean;
  diet?:
    | "TRADITIONAL"
    | "VEGETARIAN"
    | "VEGAN"
    | "PESCATARIAN"
    | "KETO"
    | "PALEO"
    | "MEDITERRANEAN";
  cookingSkill?: "BEGINNER" | "BASIC" | "CONFIDENT";
  workSchedule?: "DAY" | "NIGHT" | "FLEXIBLE";
  mealStyles?: ("RICE" | "NOODLES")[];
  targetWeight?: number;
  cuisines?: string[];
  dishTypes?: string[];
  survey?: {
    version: 1;
    units: "METRIC" | "IMPERIAL";
    answers: Record<string, string | number | boolean | string[]>;
    resumeStep?: string;
  };
  slots: { day: string; meal: "LUNCH" | "DINNER" }[];
};
export type Session = {
  hash: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    phone?: string | null;
    preferred_lunch_window?: string | null;
    preferred_evening_window?: string | null;
  } | null;
};
export type PlanPreferences = Pick<
  Profile,
  | "servings"
  | "likes"
  | "dislikes"
  | "avoid"
  | "minutes"
  | "budget"
  | "dailyBudget"
  | "mealBudget"
  | "diet"
  | "cookingSkill"
  | "workSchedule"
  | "mealStyles"
  | "cuisines"
  | "dishTypes"
>;
export type Wallet = {
  free_plan_used: boolean;
  plan_credits: number;
  swap_credits: number;
  unlimited?: boolean;
};
export type CreditCode = {
  id: string;
  code_value: string;
  plan_credits: number;
  swap_credits: number;
  source: "MEAL_KIT" | "CREDIT_PACK";
  source_id: string;
  redeemed_at: string | null;
  created_at: string;
};
export type CreditOverview = {
  balance: Wallet;
  products: {
    id: string;
    name: string;
    price: number;
    plan_credits: number;
    swap_credits: number;
  }[];
  codes: CreditCode[];
  history: {
    id: string;
    kind: string;
    description: string;
    plan_delta: number;
    swap_delta: number;
    created_at: string;
  }[];
  plans: { id: string; title: string; meals: number; created_at: string }[];
};
export type PersonalizationResult = {
  data?: DraftData;
  [key: string]: unknown;
};
export type Order = {
  id: string;
  user_id: string;
  source: string;
  status: string;
  payment_status: string;
  address: DeliveryAddress;
  total: number;
  shipping: number;
  snapshot: DraftData;
  created_at: string;
  deliveries: {
    id: string;
    day: string;
    shift: string;
    delivery_window?: string | null;
    address?: DeliveryAddress | null;
    address_key?: string | null;
    status: string;
    version: number;
    issued_at?: string;
    issued_by?: string;
    packed_at?: string;
    handed_at?: string;
    delivered_at?: string;
  }[];
};

export type SupportTicketCategory =
  | "MISSING_SEASONING"
  | "DAMAGED_INGREDIENT"
  | "LATE_DELIVERY"
  | "WRONG_ITEM"
  | "OTHER";

export type CustomerSupportTicket = {
  id: string;
  user_id: string;
  order_id: string | null;
  delivery_id: string | null;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  status: "OPEN" | "IN_REVIEW" | "RESOLVED";
  kitchen_note: string;
  created_at: string;
};

export type CookingGuideEntry = {
  kitId: string;
  code: string;
  orderId: string;
  deliveryId: string;
  day: string;
  shift: string;
  orderCreatedAt: string;
  meal: Meal;
  storageTips: string[];
};

export type ReorderAlternative = {
  recipeId: string;
  name: string;
  image: string;
  day: string;
  meal: "LUNCH" | "DINNER";
  kcal: number;
  price: number;
  pricesByServing: Record<1 | 2, number>;
  canOrder: boolean;
  minutes: number;
  stockNote: string;
};

export type ReorderPreviewItem = {
  originalMealId: string;
  originalRecipeId: string;
  originalName: string;
  image: string;
  mealSlot: "LUNCH" | "DINNER";
  originalDay: string;
  servings: 1 | 2;
  oldPrice: number;
  status: "AVAILABLE" | "PRICE_CHANGED" | "UNAVAILABLE";
  statusReason: string;
  stockStatus: "IN_STOCK" | "LOW_OR_ZERO_DEMO" | "OUT_OF_STOCK";
  stockNote: string;
  matchedRecipeId?: string;
  matchedName?: string;
  matchedDay?: string;
  newPrice?: number;
  matchedPricesByServing?: Record<1 | 2, number>;
  priceDelta?: number;
  alternatives: ReorderAlternative[];
};

export type ReorderPreview = {
  orderId: string;
  orderTitle: string;
  items: ReorderPreviewItem[];
  hasUnavailable: boolean;
  hasPriceChange: boolean;
  estimatedSubtotal: number;
};

export type AccountOverview = {
  user: NonNullable<Session["user"]>;
  savedProfile: Profile | null;
  addresses: DeliveryAddress[];
  orders: Order[];
  cookingGuides: CookingGuideEntry[];
  supportTickets: CustomerSupportTicket[];
  slotStates: SlotStateView[];
};

export type SlotStateView = {
  day: string;
  deliveryWindow: string;
  label: string;
  shift: "LUNCH" | "EVENING";
  startTime: string;
  endTime: string;
  cutoffAt: string;
  capacity: number;
  booked: number;
  remaining: number;
  expired: boolean;
  full: boolean;
  available: boolean;
  reason: string;
};
