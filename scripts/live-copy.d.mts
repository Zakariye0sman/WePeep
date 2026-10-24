// The types of scripts/live-copy.mjs, for the daily copy in src/lib/site/backups.ts.
export type DatabaseCopy = { made: string; tables: Record<string, Record<string, unknown>[]> };
export function waitingMigrations(url: string, folder?: string): Promise<{ version: string; name: string; file: string }[]>;
export function writeCopy(copy: DatabaseCopy, folder: string, name: string): string;
export function copyBeforeChange(options: { url: string; folder: string; migrations?: string; now?: Date }): Promise<string | null>;
