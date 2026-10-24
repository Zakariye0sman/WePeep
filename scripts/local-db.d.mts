// The types of scripts/local-db.mjs.
export const LOCAL_PORT: number;
export const LOCAL_PASSWORD: string;
export const LOCAL_DATABASES: string[];
export function localAddress(database: string): string;
export function startLocal(options?: { log?: (line: string) => void }): Promise<() => Promise<unknown>>;
export function isLocalAddress(url: string): boolean;
export function ensureLocal(url: string, options?: { log?: (line: string) => void }): Promise<() => Promise<unknown>>;
