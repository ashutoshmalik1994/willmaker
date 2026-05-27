/**
 * Database setup script (Part 2 requirement).
 *
 *   npm run db:setup
 *
 * Reads schema.sql then seed.sql and applies them in order.
 * Safe to re-run: schema drops tables first, seed uses ON CONFLICT.
 * Retries the initial connection so it works as a docker-compose
 * boot step even if Postgres is still warming up.
 */
import { config as loadEnv } from "dotenv";
import { Client } from "pg";
import { readFileSync } from "fs";
import { join } from "path";

// Load backend/.env so DATABASE_URL is populated when run locally.
loadEnv({ path: join(__dirname, "..", "..", ".env") });

async function connectWithRetry(url: string, attempts = 15): Promise<Client> {
  for (let i = 1; i <= attempts; i++) {
    const client = new Client({ connectionString: url });
    try {
      await client.connect();
      return client;
    } catch (err) {
      await client.end().catch(() => undefined);
      if (i === attempts) throw err;
      console.log(`  db not ready (attempt ${i}/${attempts}), retrying...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error("unreachable");
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const schema = readFileSync(join(__dirname, "schema.sql"), "utf8");
  const seed = readFileSync(join(__dirname, "seed.sql"), "utf8");

  const client = await connectWithRetry(url);
  try {
    console.log("Applying schema...");
    await client.query(schema);
    console.log("Applying sample data...");
    await client.query(seed);
    console.log("Database ready. Demo user: demo@lawyered.test / Demo1234!");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("db:setup failed:", err);
  process.exit(1);
});
