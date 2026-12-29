declare const ActOne: {
  readonly command: (id: string, handler: () => Promise<void> | void) => void;
  readonly project: {
    readonly extractSavedBundle: () => Promise<void>;
  };
  readonly preferences: {
    readonly get: <T = unknown>(key: string) => T | null;
    readonly set: (key: string, value: unknown) => void;
    readonly delete: (key: string) => void;
  };
  readonly storage: {
    readonly get: (key: string) => string | null;
    readonly set: (key: string, value: string) => void;
    readonly remove: (key: string) => void;
    readonly clear: () => void;
  };
  readonly lines: () => readonly unknown[];
  readonly lineById: (id: string) => unknown | null;
  readonly scenes: () => readonly unknown[];
  readonly outline: () => { readonly sections: readonly unknown[]; readonly scenes: readonly unknown[] };
  readonly sections: () => readonly unknown[];
  readonly synopses: () => readonly unknown[];
  readonly characters: () => readonly unknown[];
  readonly dialogues: () => readonly unknown[];
  readonly currentLine: () => unknown | null;
  readonly currentScene: () => unknown | null;
  readonly selection: () => { readonly from: number; readonly to: number; readonly lineIds: readonly string[] };
};
