// Japanese labels for the enum values the UI shows and submits.
import type { DisposalReason, ItemStatus, Season } from "./inventory";

export const STATUS_LABELS: Record<ItemStatus, string> = {
  active: "使用中",
  lent: "貸出中",
  lost: "紛失",
  archived: "保管（非表示）",
  disposed: "処分済み",
};

export const DISPOSAL_LABELS: Record<DisposalReason, string> = {
  discarded: "捨てた",
  given: "譲った",
  sold: "売った",
  other: "その他",
};

export const SEASON_LABELS: Record<Season, string> = {
  spring_autumn: "春秋",
  summer: "夏",
  winter: "冬",
  all: "オールシーズン",
};

export const STATUSES = Object.keys(STATUS_LABELS) as ItemStatus[];
/** What the edit form offers: lending needs a loan record, so `lent` is not a manual choice. */
export const EDITABLE_STATUSES = STATUSES.filter((status) => status !== "lent");
export const DISPOSAL_REASONS = Object.keys(DISPOSAL_LABELS) as DisposalReason[];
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

export const isDisposalReason = (value: unknown): value is DisposalReason =>
  typeof value === "string" && value in DISPOSAL_LABELS;
