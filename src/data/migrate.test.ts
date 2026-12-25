import { readFileSync } from "node:fs";
import { join } from "node:path";

import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";

import { rowOf, type Db } from "./db";
import { migrate } from "./migrate";
import { migrations } from "./migrations";
import * as schema from "./schema";

const open = (): Db => drizzle(new Database(":memory:"));
const version = (db: Db) =>
  rowOf<{ user_version: number }>(db, sql`PRAGMA user_version`).user_version;
const tables = (db: Db) =>
  db.all(sql`SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name`);

const dir = join(__dirname, "migrations");
const read = (file: string) => readFileSync(join(dir, file), "utf8");
const journal = JSON.parse(read("meta/_journal.json")) as { entries: { tag: string }[] };

const latest = open();
migrate(latest);

test.each(migrations.map((_, done) => done))(
  "a database with %i migrations done comes to today's schema",
  (done) => {
    const db = open();
    migrate(db, migrations.slice(0, done));
    migrate(db);
    expect(tables(db)).toEqual(tables(latest));
    expect(version(db)).toBe(migrations.length);
  },
);

test("a database from a newer version is left as it is", () => {
  const db = open();
  migrate(db, [...migrations, ["CREATE TABLE later (id text)"]]);
  const newer = tables(db);
  migrate(db);
  expect(tables(db)).toEqual(newer);
  expect(version(db)).toBe(migrations.length + 1);
});

test("a migration that fails leaves nothing behind", () => {
  const db = open();
  expect(() => migrate(db, [["CREATE TABLE a (id text)", "CREATE TABL b"]])).toThrow();
  expect(tables(db)).toEqual([]);
  expect(version(db)).toBe(0);
});

// An older version must still be able to read and write the database. So a
// unique index comes only with its table: on an older one it could refuse what
// that version writes.
test("migrations only add tables, indexes and nullable columns", () => {
  for (const statements of migrations) {
    const created = statements.flatMap((s) => /^CREATE TABLE `(\w+)`/.exec(s)?.[1] ?? []);
    for (const statement of statements) {
      if (/^CREATE (TABLE|INDEX) /.test(statement)) continue;
      const unique = /^CREATE UNIQUE INDEX `\w+` ON `(\w+)`/.exec(statement);
      if (unique) expect(created).toContain(unique[1]);
      else expect(statement).toMatch(/^ALTER TABLE `\w+` ADD `\w+` (?!.*NOT NULL)/);
    }
  }
});

const run = "run: npm run db:migration -- <name>";

test(`the schema has no change without a migration (${run})`, async () => {
  const last = String(journal.entries.length - 1).padStart(4, "0");
  const migrated = JSON.parse(read(`meta/${last}_snapshot.json`));
  const now = await generateSQLiteDrizzleJson(schema, migrated.id);
  expect(await generateSQLiteMigration(migrated, now)).toEqual([]);
});

test(`the app has every migration, as written (${run})`, () => {
  const written = journal.entries.map(({ tag }) =>
    read(`${tag}.sql`)
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim()),
  );
  expect(migrations).toEqual(written);
});
