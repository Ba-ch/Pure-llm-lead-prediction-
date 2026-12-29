/** Shared mutable UI state (small, intentional global). */
import type { AnonConfig } from '../anonymize';
import { DEFAULT_ANON } from '../anonymize';
import type { ClassName, RowResult } from '../types';
import type { LabelSynonyms } from '../parse';
import { DEFAULT_SYNONYMS } from '../parse';
import type { PredictionFile } from '../predictions';
import { defaultConnection, loadConnections, type LlmConnection } from '../storage';

export interface DataRow {
  id: string;
  rawText: string;
  inputError?: string;
  anonymised: string;
  label?: ClassName;
  label2?: ClassName;
}

export interface AppState {
  dataset?: string;
  resultSets: RowResult[][];
  connection: LlmConnection;

  rows: DataRow[];
  anon: AnonConfig;
  synonyms: LabelSynonyms;
  limitN: number | null;

  N: number;
  invertAbc: boolean;
  customSystem: string | null;
  customAbc: string | null;

  results: RowResult[];
  predictions?: PredictionFile;
}

export const state: AppState = {
  connection: defaultConnection(),
  rows: [],
  anon: { ...DEFAULT_ANON },
  synonyms: { ...DEFAULT_SYNONYMS },
  limitN: null,
  N: 0,
  invertAbc: false,
  customSystem: null,
  customAbc: null,
  resultSets: [],
  results: []
};

export function hydrateSettings(): void {
  state.connection = loadConnections()[0] ?? defaultConnection();
}

/** Session history keeps independent runs available when a new file is loaded or scored. */
export function rememberResults(rows: RowResult[]) {
  state.predictions = undefined;
  state.results = rows;
  if (rows.length) state.resultSets = [...state.resultSets, rows];
}

/** Keep imported classes out of both the scoring queue and the two-method run history. */
export function rememberPredictions(file: PredictionFile) {
  state.rows = [];
  state.results = [];
  state.predictions = file;
}
