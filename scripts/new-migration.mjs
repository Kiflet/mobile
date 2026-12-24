// Writes the migration for a change to src/data/schema.ts, and puts every
// migration in src/data/migrations/index.ts, which the app imports: Metro
// can't bundle .sql files.
//
//   npm run db:migration -- <name>
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const name = process.argv[2];
if (!name) {
  console.error("Name the migration: npm run db:migration -- <name>");
  process.exit(1);
}
execFileSync("npx", ["drizzle-kit", "generate", "--name", name], { stdio: "inherit" });

const dir = "src/data/migrations";
const { entries } = JSON.parse(readFileSync(`${dir}/meta/_journal.json`, "utf8"));
const migrations = entries.map(({ tag }) =>
  readFileSync(`${dir}/${tag}.sql`, "utf8")
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim()),
);
const index = `${dir}/index.ts`;
writeFileSync(
  index,
  `// Written by scripts/new-migration.mjs from the .sql files. Don't edit.
export const migrations: readonly (readonly string[])[] = ${JSON.stringify(migrations)};
`,
);
execFileSync("npx", ["prettier", "--write", index], { stdio: "inherit" });
