/** Editor authoring metadata; it never writes to a live world or player save. */
export const RESOURCES = ["wood", "rock", "sulfur", "metal"] as const;
export const NPC_WEAPONS = ["pistol", "smg", "rifle", "sniper", "lmg"] as const;
export type WorldSetup =
  | { kind: "housing"; price: number; daily: number }
  | {
      kind: "capture";
      resource: (typeof RESOURCES)[number];
      radius: number;
      seconds: number;
      reward: number;
    }
  | {
      kind: "patrol";
      route: string;
      order: number;
      wait: number;
      loop: boolean;
    }
  | {
      kind: "npc";
      count: number;
      radius: number;
      weapon: (typeof NPC_WEAPONS)[number];
      route: string;
    }
  | {
      kind: "resource";
      resource: (typeof RESOURCES)[number];
      count: number;
      radius: number;
      amount: number;
      randomize: boolean;
    }
  | { kind: "loot"; count: number; radius: number }
  | { kind: "access"; target: string };
export function defaultSetup(behavior: string): WorldSetup | undefined {
  if (behavior === "housing-plot")
    return { kind: "housing", price: 1000, daily: 100 };
  if (behavior === "capture-zone")
    return {
      kind: "capture",
      resource: "wood",
      radius: 12,
      seconds: 30,
      reward: 100,
    };
  if (behavior === "patrol-point")
    return {
      kind: "patrol",
      route: "police-main",
      order: 0,
      wait: 0,
      loop: true,
    };
  if (behavior.startsWith("enemy-"))
    return {
      kind: "npc",
      count: 1,
      radius: 2,
      weapon: behavior === "enemy-swat" ? "rifle" : "pistol",
      route: "",
    };
  if (["tree", "rock", "sulfur", "metal"].includes(behavior))
    return {
      kind: "resource",
      resource:
        behavior === "tree"
          ? "wood"
          : (behavior as "rock" | "sulfur" | "metal"),
      count: 1,
      radius: 0,
      amount: 100,
      randomize: behavior !== "tree",
    };
  if (behavior === "loot") return { kind: "loot", count: 1, radius: 0 };
  if (["access-door", "access-stairs", "walkway"].includes(behavior))
    return { kind: "access", target: "" };
}
const number = (v: unknown, lo: number, hi: number, integer = false) =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  v >= lo &&
  v <= hi &&
  (!integer || Number.isInteger(v));
const route = (v: unknown) =>
  typeof v === "string" && /^[a-z0-9_-]{0,48}$/i.test(v);
export function validSetup(value: unknown, behavior: string) {
  if (value === undefined) return true;
  if (!value || typeof value !== "object") return false;
  const s = value as WorldSetup;
  if (s.kind !== defaultSetup(behavior)?.kind) return false;
  switch (s.kind) {
    case "housing":
      return number(s.price, 0, 1e8, true) && number(s.daily, 0, 1e7, true);
    case "capture":
      return (
        RESOURCES.includes(s.resource) &&
        number(s.radius, 1, 160) &&
        number(s.seconds, 1, 3600) &&
        number(s.reward, 1, 1e6, true)
      );
    case "patrol":
      return (
        route(s.route) &&
        !!s.route &&
        number(s.order, 0, 2000, true) &&
        number(s.wait, 0, 3600) &&
        typeof s.loop === "boolean"
      );
    case "npc":
      return (
        number(s.count, 1, 20, true) &&
        number(s.radius, 0, 80) &&
        NPC_WEAPONS.includes(s.weapon) &&
        route(s.route)
      );
    case "resource":
      return (
        RESOURCES.includes(s.resource) &&
        number(s.count, 1, 50, true) &&
        number(s.radius, 0, 160) &&
        number(s.amount, 1, 1e6, true) &&
        typeof s.randomize === "boolean"
      );
    case "loot":
      return number(s.count, 1, 50, true) && number(s.radius, 0, 160);
    case "access":
      return typeof s.target === "string" && s.target.length <= 90;
    default:
      return false;
  }
}
