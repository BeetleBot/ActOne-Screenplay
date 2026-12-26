import { invoke } from "@tauri-apps/api/core";
import type { Marks, RevisionEdit } from "../editor/revisions/mapping";
import type { RevisionRange, ScriptRevisions } from "./bundleMetadata";
import { requireNativeFileCore } from "./fileCore";

export interface RevisionTarget {
  projectId: string;
  documentId: string;
  editVersion: number;
}
export interface RevisionGeneration {
  id: number;
  name: string;
  symbol: string;
}
interface Selection { from: number; to: number }

export type RevisionAction =
  | { type: "inspect" | "commit" }
  | { type: "select"; generation: number }
  | { type: "tracking"; enabled: boolean }
  | { type: "date"; generation: number; date: string | null }
  | { type: "mark"; selection: Selection; generation: number; removal: boolean }
  | { type: "clear"; selection: Selection }
  | { type: "convert"; generation: number; target: number; selection?: Selection }
  | { type: "generate"; generation: number; ranges: Selection[]; anchors: number[]; replaceConflicts: boolean }
  | { type: "remove"; generation: number; selection?: Selection }
  | { type: "edit"; edits: RevisionEdit[] }
  | { type: "project"; from: number; to: number; origin: number };

export interface RevisionRequest {
  target: RevisionTarget;
  text: string;
  revisions: ScriptRevisions;
  action: RevisionAction;
}

export interface RevisionPlan {
  target: RevisionTarget;
  text: string;
  revisions: ScriptRevisions;
  edits: RevisionEdit[];
  lineCounts: number[];
  navigation: RevisionRange[];
  fragments: Marks;
}

export function revisionGenerations(): Promise<RevisionGeneration[]> {
  requireNativeFileCore();
  return invoke<RevisionGeneration[]>("revision_generations");
}

function sameTarget(actual: RevisionTarget | undefined, expected: RevisionTarget) {
  return actual?.projectId === expected.projectId && actual.documentId === expected.documentId &&
    actual.editVersion === expected.editVersion;
}

/** Consult the live target after IPC, including for a closed window or changed tab. */
export async function planRevisions(request: RevisionRequest, current: () => RevisionTarget | undefined) {
  requireNativeFileCore();
  const target = { ...request.target };
  if (!sameTarget(current(), target)) return;
  let response: RevisionPlan;
  try {
    response = await invoke<RevisionPlan>("plan_revisions", { request });
  } catch (error) {
    if (!sameTarget(current(), target)) return;
    throw new Error("Could not prepare screenplay revisions. " + String(error), { cause: error });
  }
  if (sameTarget(current(), target) && sameTarget(response?.target, target)) return response;
}
export interface CompareChunk {
  kind: "equal" | "insert" | "delete";
  change?: number;
  words?: number;
  position?: number;
  originalFrom: number;
  originalTo: number;
  modifiedFrom: number;
  modifiedTo: number;
}

export async function compareScreenplays(original: string, modified: string, formatting = false): Promise<CompareChunk[]> {
  requireNativeFileCore();
  return invoke<CompareChunk[]>("compare_screenplays", { request: { original, modified, formatting } });
}
