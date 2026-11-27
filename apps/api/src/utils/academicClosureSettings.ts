import fs from "node:fs/promises";
import path from "node:path";

import { getBrandingSettings } from "./brandingSettings.js";

export type PromotionRules = {
  minAverage: number;
  maxFailedSubjects: number;
};

export type PromotionRulesChange = {
  id: string;
  changedAt: string;
  changedById: string;
  changedByName: string;
  restoredFromId?: string;
  previous: PromotionRules;
  next: PromotionRules;
};

export type SchoolPromotionSettings = {
  promotionRules: PromotionRules;
  promotionRulesHistory: PromotionRulesChange[];
};

const DEFAULT_RULES: PromotionRules = {
  minAverage: 60,
  maxFailedSubjects: 2,
};

const SETTINGS_DIR = path.resolve(process.cwd(), ".runtime");
const SETTINGS_FILE = path.join(SETTINGS_DIR, "academic-closure-settings.json");

async function readAll(): Promise<Record<string, SchoolPromotionSettings>> {
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, SchoolPromotionSettings>)
      : {};
  } catch {
    return {};
  }
}

async function writeAll(settings: Record<string, SchoolPromotionSettings>) {
  await fs.mkdir(SETTINGS_DIR, { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(settings, null, 2), "utf8");
}

function normalizeRules(input: unknown): PromotionRules {
  const value = (input || {}) as Partial<PromotionRules>;
  return {
    minAverage: Number(value.minAverage ?? DEFAULT_RULES.minAverage),
    maxFailedSubjects: Number(value.maxFailedSubjects ?? DEFAULT_RULES.maxFailedSubjects),
  };
}

async function defaultSettings(): Promise<SchoolPromotionSettings> {
  const branding = await getBrandingSettings().catch(() => null);
  return {
    promotionRules: normalizeRules(branding?.promotionRules),
    promotionRulesHistory: [],
  };
}

export async function getPromotionSettings(schoolId: string): Promise<SchoolPromotionSettings> {
  const all = await readAll();
  const existing = all[schoolId];
  if (!existing) return defaultSettings();
  return {
    promotionRules: normalizeRules(existing.promotionRules),
    promotionRulesHistory: Array.isArray(existing.promotionRulesHistory)
      ? existing.promotionRulesHistory
      : [],
  };
}

export async function deletePromotionSettings(schoolId: string): Promise<void> {
  const all = await readAll();
  if (!(schoolId in all)) return;
  delete all[schoolId];
  if (Object.keys(all).length > 0) {
    await writeAll(all);
  } else {
    await fs.rm(SETTINGS_FILE, { force: true });
  }
}

export async function savePromotionSettings(
  schoolId: string,
  settings: Partial<SchoolPromotionSettings>
): Promise<SchoolPromotionSettings> {
  const all = await readAll();
  const base = all[schoolId] ?? (await defaultSettings());
  const next: SchoolPromotionSettings = {
    promotionRules: normalizeRules(settings.promotionRules ?? base.promotionRules),
    promotionRulesHistory: Array.isArray(settings.promotionRulesHistory)
      ? settings.promotionRulesHistory
      : base.promotionRulesHistory,
  };
  all[schoolId] = next;
  await writeAll(all);
  return next;
}
