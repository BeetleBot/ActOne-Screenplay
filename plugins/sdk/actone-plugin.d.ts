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
};
