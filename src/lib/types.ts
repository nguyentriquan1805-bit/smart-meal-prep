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
  prep: string;
  packet?: string;
};
export type Meal = {
  directSale?: boolean;
  menuState?: string;
  orderable?: boolean;
  availabilityReason?: string;
  menuOrigin?: "CHEF" | "WEB";
  stockWeek?: string;
  stockDay?: string;
  id: string;
  recipeId: string;
  name: string;
  image: string;
  minutes: number;
  price: number;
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
  }[];
  steps: string[];
  tools: string[];
  version: number;
  reason?: string;
};
export type DraftData = {
  cartItems?: { recipeId: string; quantity: number }[];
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
    answers: Record<string, string | number | string[]>;
    resumeStep?: string;
  };
  slots: { day: string; meal: "LUNCH" | "DINNER" }[];
};
export type Session = {
  hash: string;
  user: { id: string; name: string; email: string; role: string } | null;
};
export type PlanPreferences = Pick<
  Profile,
  | "servings"
  | "likes"
  | "dislikes"
  | "avoid"
  | "minutes"
  | "budget"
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
  address: {
    name: string;
    phone: string;
    address: string;
    district: string;
    note: string;
  };
  total: number;
  shipping: number;
  snapshot: DraftData;
  created_at: string;
  deliveries: {
    id: string;
    day: string;
    shift: string;
    status: string;
    version: number;
    issued_at?: string;
    issued_by?: string;
    packed_at?: string;
    handed_at?: string;
  }[];
};
