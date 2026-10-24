// The types of scripts/lib/postgres.mjs, for the TypeScript that uses it (the tests' own Postgres).
import type { ClientConfig } from "pg";

export function onThisComputer(url: string): boolean;
export function clientConfig(url: string, more?: Partial<ClientConfig>): ClientConfig;
export function migrationFiles(folder?: string): { version: string; name: string; file: string }[];
export function migrate(url: string, options?: { folder?: string; log?: (line: string) => void }): Promise<string[]>;
export function tableOrder(client: import("pg").Client): Promise<{ order: string[]; later: { table: string; column: string }[] }>;
export function dumpDatabase(url: string): Promise<{ made: string; tables: Record<string, Record<string, unknown>[]> }>;
export function loadTables(url: string, tables: Record<string, Record<string, unknown>[]>): Promise<Record<string, number>>;
