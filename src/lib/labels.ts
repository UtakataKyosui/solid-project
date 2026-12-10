// Japanese labels for the enum values the UI shows and submits.
import type { ItemStatus, Season } from "./inventory";

export const STATUS_LABELS: Record<ItemStatus, string> = {
  in_use: "使用中",
  stored: "保管中",
  lent: "貸出中",
  discarded: "処分済み",
};

export const SEASON_LABELS: Record<Season, string> = {
  spring_autumn: "春秋",
  summer: "夏",
  winter: "冬",
  all: "オールシーズン",
};

export const STATUSES = Object.keys(STATUS_LABELS) as ItemStatus[];
export const SEASONS = Object.keys(SEASON_LABELS) as Season[];

export const isStatus = (value: unknown): value is ItemStatus =>
  typeof value === "string" && value in STATUS_LABELS;
export const isSeason = (value: unknown): value is Season =>
  typeof value === "string" && value in SEASON_LABELS;

interface Node {
  id: string;
  parentId: string | null;
  name: string;
}

/** `寝室 › クローゼット`: a location's or category's name with its ancestors. */
export function pathLabel(nodes: readonly Node[], id: string | null | undefined): string {
  if (!id) return "";
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parts: string[] = [];
  const seen = new Set<string>();
  for (let node = byId.get(id); node && !seen.has(node.id); node = byId.get(node.parentId ?? "")) {
    seen.add(node.id);
    parts.unshift(node.name);
  }
  return parts.join(" › ");
}
