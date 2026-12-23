/** Shared mutable UI state (small, intentional global). */
import type { AnonConfig } from '../anonymize';
import { DEFAULT_ANON } from '../anonymize';
import type { ClassName, FusionRule, LlmSettings, RowResult, Thresholds } from '../types';
import type { LabelSynonyms } from '../parse';
import { DEFAULT_SYNONYMS } from '../parse';
import { DEFAULT_SETTINGS, loadSettings } from '../storage';

export interface DataRow {
  id: string;
  rawText: string;
  anonymised: string;
  label?: ClassName;
  label2?: ClassName;
}

export interface AppState {
  settings: LlmSettings;
  rememberKey: boolean;

  rows: DataRow[];
  anon: AnonConfig;
  synonyms: LabelSynonyms;
  limitN: number | null;

  thresholds: Thresholds;
  fusionRule: FusionRule;
  invertAbc: boolean;
  customSystem: string | null;     // null = use default v1 prompt
  customSystemVersion: string;     // cache-key version suffix

  results: RowResult[];
}

export const state: AppState = {
  settings: { ...DEFAULT_SETTINGS },
  rememberKey: false,
  rows: [],
  anon: { ...DEFAULT_ANON },
  synonyms: { ...DEFAULT_SYNONYMS },
  limitN: null,
  thresholds: { low: 33, high: 66 },
  fusionRule: 'digit',
  invertAbc: false,
  customSystem: null,
  customSystemVersion: 'v1',
  results: []
};

export function hydrateSettings(): void {
  state.settings = loadSettings();
  state.rememberKey = !!state.settings.apiKey && localStorage.getItem('llm_remember_key_v1') === '1';
}
