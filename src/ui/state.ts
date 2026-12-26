/** Shared mutable UI state (small, intentional global). */
import type { AnonConfig } from '../anonymize';
import { DEFAULT_ANON } from '../anonymize';
import type { ClassName, FusionRule, RowResult, Thresholds } from '../types';
import type { LabelSynonyms } from '../parse';
import { DEFAULT_SYNONYMS } from '../parse';
import { defaultConnection, loadConnections, type LlmConnection } from '../storage';

export interface DataRow {
  id: string;
  rawText: string;
  anonymised: string;
  label?: ClassName;
  label2?: ClassName;
}

export interface AppState {
  connection: LlmConnection;

  rows: DataRow[];
  anon: AnonConfig;
  synonyms: LabelSynonyms;
  limitN: number | null;

  N: number;
  thresholds: Thresholds;
  fusionRule: FusionRule;
  invertAbc: boolean;
  customSystem: string | null;     // null = use default v1 prompt
  customSystemVersion: string;     // cache-key version suffix

  results: RowResult[];
}

export const state: AppState = {
  connection: defaultConnection(),
  rows: [],
  anon: { ...DEFAULT_ANON },
  synonyms: { ...DEFAULT_SYNONYMS },
  limitN: null,
  N: 0,
  thresholds: { low: 33, high: 66 },
  fusionRule: 'digit',
  invertAbc: false,
  customSystem: null,
  customSystemVersion: 'v1',
  results: []
};

export function hydrateSettings(): void {
  state.connection = loadConnections()[0] ?? defaultConnection();
}
