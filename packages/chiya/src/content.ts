/**
 * Everything you can sell, buy and meet in Chiya Pasal, as plain data.
 * Prices are in play rupees (never real money).
 */

export type StageId = "thela" | "pasal" | "chiya-ghar" | "cafe";
export type ItemId =
  "dudh-chiya" | "biskut" | "kalo-chiya" | "samosa" | "sel-roti" | "masala-chiya" | "coffee";
export type CustomerType = "student" | "driver" | "office" | "trekker";
export type UpgradeId = "stove" | "kettle" | "bench" | "sign" | "radio" | "didi" | "wifi";

export interface StageInfo {
  id: StageId;
  name: string;
  nepali: string;
  blurb: string;
  /** Cost to move up to this stage from the one before. */
  cost: number;
  /** Customers per second before the signboard bonus. */
  arrivals: number;
  /** Most stoves this place can hold. */
  maxStoves: number;
  /** Waiting spots before any bench upgrade. */
  seats: number;
}

export const STAGES: StageInfo[] = [
  {
    id: "thela",
    name: "Roadside thela",
    nepali: "ठेला",
    blurb: "A wooden cart, one kettle and a stool. Everyone starts somewhere.",
    cost: 0,
    arrivals: 0.22,
    maxStoves: 1,
    seats: 3,
  },
  {
    id: "pasal",
    name: "Chiya pasal",
    nepali: "चिया पसल",
    blurb: "A real shop front with a tin roof, a bench and room for a second stove.",
    cost: 1_200,
    arrivals: 0.36,
    maxStoves: 2,
    seats: 5,
  },
  {
    id: "chiya-ghar",
    name: "Chiya ghar",
    nepali: "चिया घर",
    blurb: "A tea house with carved windows, regulars and a third stove.",
    cost: 20_000,
    arrivals: 0.55,
    maxStoves: 3,
    seats: 7,
  },
  {
    id: "cafe",
    name: "Café",
    nepali: "क्याफे",
    blurb: "A proper café. Trekkers, office folks and the smell of fresh coffee.",
    cost: 150_000,
    arrivals: 0.8,
    maxStoves: 4,
    seats: 10,
  },
];

export interface ItemInfo {
  id: ItemId;
  name: string;
  nepali: string;
  price: number;
  /** Seconds of work to make one at normal speed. */
  prep: number;
  /** Stage index where it can be added to the menu. */
  stage: number;
  /** One-time cost to add it to the menu (0 = on the menu from the start). */
  unlock: number;
}

export const ITEMS: ItemInfo[] = [
  {
    id: "dudh-chiya",
    name: "Dudh chiya",
    nepali: "दुध चिया",
    price: 20,
    prep: 2,
    stage: 0,
    unlock: 0,
  },
  { id: "biskut", name: "Biskut", nepali: "बिस्कुट", price: 10, prep: 0.8, stage: 0, unlock: 60 },
  {
    id: "kalo-chiya",
    name: "Kalo chiya",
    nepali: "कालो चिया",
    price: 15,
    prep: 1.4,
    stage: 0,
    unlock: 150,
  },
  { id: "samosa", name: "Samosa", nepali: "समोसा", price: 30, prep: 3, stage: 1, unlock: 900 },
  {
    id: "sel-roti",
    name: "Sel roti",
    nepali: "सेल रोटी",
    price: 40,
    prep: 4,
    stage: 1,
    unlock: 2_500,
  },
  {
    id: "masala-chiya",
    name: "Masala chiya",
    nepali: "मसला चिया",
    price: 45,
    prep: 3,
    stage: 2,
    unlock: 9_000,
  },
  { id: "coffee", name: "Coffee", nepali: "कफी", price: 120, prep: 4.5, stage: 3, unlock: 40_000 },
];

export interface CustomerInfo {
  type: CustomerType;
  name: string;
  /** Seconds they will wait before walking off. */
  patience: number;
  /** What they pay on top of the price (1.1 = 10% extra). */
  tip: number;
  /** How likely they are to show up, by stage index. */
  weight: [number, number, number, number];
  /** How much they like each item (missing = 1). */
  likes: Partial<Record<ItemId, number>>;
}

export const CUSTOMERS: CustomerInfo[] = [
  {
    type: "student",
    name: "Student",
    patience: 22,
    tip: 1,
    weight: [5, 4, 3, 3],
    likes: { "kalo-chiya": 3, biskut: 3, samosa: 2, coffee: 0.5 },
  },
  {
    type: "driver",
    name: "Driver",
    patience: 13,
    tip: 1.1,
    weight: [3, 4, 3, 2],
    likes: { "dudh-chiya": 3, "sel-roti": 3, samosa: 1.5, coffee: 0.3 },
  },
  {
    type: "office",
    name: "Office worker",
    patience: 18,
    tip: 1.25,
    weight: [1, 2, 4, 4],
    likes: { "masala-chiya": 3, coffee: 3, samosa: 1.5, biskut: 0.5 },
  },
  {
    type: "trekker",
    name: "Trekker",
    patience: 28,
    tip: 1.5,
    weight: [0, 0, 1, 3],
    likes: { "masala-chiya": 2, coffee: 2.5, "sel-roti": 2, "dudh-chiya": 1.5 },
  },
];

export interface UpgradeInfo {
  id: UpgradeId;
  name: string;
  /** What one more level does, in a few words. */
  effect: string;
  base: number;
  growth: number;
  maxLevel: number;
  /** Stage index where it can first be bought. */
  stage: number;
}

export const UPGRADES: UpgradeInfo[] = [
  {
    id: "stove",
    name: "Another stove",
    effect: "brews on its own, even while you're away",
    base: 120,
    growth: 4,
    maxLevel: 3,
    stage: 0,
  },
  {
    id: "kettle",
    name: "Bigger kettle",
    effect: "+25% brewing speed",
    base: 80,
    growth: 1.75,
    maxLevel: 10,
    stage: 0,
  },
  {
    id: "sign",
    name: "Painted signboard",
    effect: "+15% customers",
    base: 200,
    growth: 1.9,
    maxLevel: 6,
    stage: 0,
  },
  {
    id: "bench",
    name: "Wooden bench",
    effect: "+2 waiting spots",
    base: 300,
    growth: 2.2,
    maxLevel: 4,
    stage: 1,
  },
  {
    id: "radio",
    name: "FM radio",
    effect: "+20% patience",
    base: 600,
    growth: 2.4,
    maxLevel: 3,
    stage: 1,
  },
  {
    id: "didi",
    name: "Didi minds the shop",
    effect: "+2 hours of earnings while you're away",
    base: 1_000,
    growth: 3,
    maxLevel: 3,
    stage: 1,
  },
  {
    id: "wifi",
    name: "Wi-Fi",
    effect: "more office folks, who tip better",
    base: 6_000,
    growth: 1,
    maxLevel: 1,
    stage: 2,
  },
];

export const itemInfo = (id: ItemId) => ITEMS.find((i) => i.id === id)!;
export const customerInfo = (t: CustomerType) => CUSTOMERS.find((c) => c.type === t)!;
export const upgradeInfo = (id: UpgradeId) => UPGRADES.find((u) => u.id === id)!;
