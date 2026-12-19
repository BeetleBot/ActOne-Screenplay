import { invertedEffects } from "@codemirror/commands";
import { StateEffect, type ChangeSet } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { getPerScriptSettingObject, updatePerScriptSetting } from "../utils/perScriptSettings";
import type { TimelineFilter } from "../context/UIContext";

type Settings = Record<string, unknown>;
interface SettingPatch {
  key: string;
  entries: { name: string; before: unknown; after: unknown }[];
}
export interface CharacterRenameMetadata {
  fileId: string;
  scriptFileName: string;
  patches: SettingPatch[];
  timeline?: { before: TimelineFilter; after: TimelineFilter };
}

const upper = (name: string) => name.trim().replace(/\s+/g, " ").toUpperCase();
const record = (value: unknown): Settings =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Settings) : {};

function renameKeys(values: Settings, oldName: string, newName: string, merge: boolean): Settings {
  const next = { ...values };
  const source = Object.keys(values).find((key) => upper(key) === oldName);
  if (!source) return next;
  const target = Object.keys(values).find((key) => upper(key) === newName && key !== source);
  const previousTarget = target ? values[target] : undefined;
  delete next[source];
  if (target) delete next[target];
  next[newName] =
    previousTarget === undefined
      ? values[source]
      : merge
        ? { ...record(values[source]), ...record(previousTarget) }
        : previousTarget;
  if (merge && target) {
    const sourceRelationships = record(values[source]).relationships;
    const targetRelationships = record(previousTarget).relationships;
    if (Array.isArray(sourceRelationships) || Array.isArray(targetRelationships)) {
      const relationships = [
        ...(Array.isArray(sourceRelationships) ? sourceRelationships : []),
        ...(Array.isArray(targetRelationships) ? targetRelationships : []),
      ];
      next[newName] = {
        ...record(next[newName]),
        relationships: [...new Map(relationships.map((item) => [JSON.stringify(item), item])).values()],
      };
    }
  }
  return next;
}

export function createCharacterRenameMetadata(
  settings: Settings,
  fileId: string,
  scriptFileName: string,
  sourceName: string,
  destinationName: string,
  changes: ChangeSet,
  timeline: TimelineFilter,
  renameIdentity: boolean,
): CharacterRenameMetadata {
  const oldName = upper(sourceName);
  const newName = upper(destinationName);
  const patches: SettingPatch[] = [];
  const addPatch = (key: string, before: Settings, after: Settings) => {
    const entries = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((name) => before[name] !== after[name])
      .map((name) => ({ name, before: before[name], after: after[name] }));
    if (entries.length) patches.push({ key, entries });
  };
  if (renameIdentity && oldName !== newName) {
    const profiles = getPerScriptSettingObject<Settings>("characterProfiles", settings, scriptFileName, {});
    const nextProfiles = renameKeys(profiles, oldName, newName, true);
    for (const [name, value] of Object.entries(nextProfiles)) {
      const profile = record(value);
      if (!Array.isArray(profile.relationships)) continue;
      const relationships = profile.relationships.map((relationship) => {
        const entry = record(relationship);
        return typeof entry.target === "string" && upper(entry.target) === oldName
          ? { ...entry, target: newName }
          : relationship;
      });
      if (relationships.some((value, index) => value !== (profile.relationships as unknown[])[index])) {
        nextProfiles[name] = { ...profile, relationships };
      }
    }
    addPatch("characterProfiles", profiles, nextProfiles);
    const genders = getPerScriptSettingObject<Settings>("genders", settings, scriptFileName, {});
    addPatch("genders", genders, renameKeys(genders, oldName, newName, false));
  }
  const production = getPerScriptSettingObject<Settings>("productionTags", settings, scriptFileName, {});
  const nextProduction = { ...production };
  if (renameIdentity && oldName !== newName && Array.isArray(production.definitions)) {
    const definitions = production.definitions.map((definition) => {
      const entry = record(definition);
      return typeof entry.type === "string" &&
        entry.type.toLowerCase() === "cast" &&
        typeof entry.name === "string" &&
        upper(entry.name) === oldName
        ? { ...entry, name: newName }
        : definition;
    });
    if (definitions.some((value, index) => value !== (production.definitions as unknown[])[index]))
      nextProduction.definitions = definitions;
  }
  if (Array.isArray(production.tags)) {
    const tags = production.tags.map((tag) => {
      const entry = record(tag);
      if (
        !Array.isArray(entry.range) ||
        entry.range.length !== 2 ||
        !entry.range.every((pos) => Number.isInteger(pos) && pos >= 0 && pos <= changes.length)
      )
        return tag;
      const range = [changes.mapPos(entry.range[0], -1), changes.mapPos(entry.range[1], 1)];
      return range[0] === entry.range[0] && range[1] === entry.range[1] ? tag : { ...entry, range };
    });
    if (tags.some((value, index) => value !== (production.tags as unknown[])[index])) nextProduction.tags = tags;
  }
  addPatch("productionTags", production, nextProduction);
  const nextTimeline =
    renameIdentity &&
    oldName !== newName &&
    timeline.type === "character" &&
    timeline.values.some((name) => upper(name) === oldName)
      ? { ...timeline, values: [...new Set(timeline.values.map((name) => (upper(name) === oldName ? newName : name)))] }
      : undefined;
  return {
    fileId,
    scriptFileName,
    patches,
    timeline: nextTimeline ? { before: timeline, after: nextTimeline } : undefined,
  };
}

export function applyCharacterRenameMetadata(settings: Settings, metadata: CharacterRenameMetadata): Settings {
  let next = settings;
  for (const patch of metadata.patches) {
    const values = { ...getPerScriptSettingObject<Settings>(patch.key, next, metadata.scriptFileName, {}) };
    for (const entry of patch.entries) {
      if (entry.after === undefined) delete values[entry.name];
      else values[entry.name] = entry.after;
    }
    next = { ...next, ...updatePerScriptSetting(next, patch.key, metadata.scriptFileName, values) };
  }
  return next;
}

export const characterRenameMetadataEffect = StateEffect.define<CharacterRenameMetadata>();

export function characterRenameHistory(onMetadata: (metadata: CharacterRenameMetadata) => void) {
  return [
    invertedEffects.of((transaction) =>
      transaction.effects
        .filter((effect) => effect.is(characterRenameMetadataEffect))
        .map((effect) => {
          const { patches, timeline, ...target } = effect.value as CharacterRenameMetadata;
          return characterRenameMetadataEffect.of({
            ...target,
            patches: patches.map((patch) => ({
              ...patch,
              entries: patch.entries.map((entry) => ({ ...entry, before: entry.after, after: entry.before })),
            })),
            timeline: timeline ? { before: timeline.after, after: timeline.before } : undefined,
          });
        }),
    ),
    EditorView.updateListener.of((update) => {
      for (const transaction of update.transactions)
        for (const effect of transaction.effects) {
          if (effect.is(characterRenameMetadataEffect)) onMetadata(effect.value);
        }
    }),
  ];
}
