import fs from "node:fs/promises";
import postgres from "postgres";

const databaseUrl = [process.env.DATABASE_URL, process.env.NASHEED_QUIZ_DB_DATABASE_URL]
  .find((url) => /^postgres(?:ql)?:\/\//i.test(url ?? ""));
if (!databaseUrl) {
  console.error("A PostgreSQL database URL is required.");
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1 });
try {
  const schema = await fs.readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  await sql.unsafe(schema);
  console.log("Database schema is ready.");
} finally {
  await sql.end();
}
