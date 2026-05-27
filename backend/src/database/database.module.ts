import { config as loadEnv } from "dotenv";
import { join } from "path";
import { Global, Module } from "@nestjs/common";
import { Pool } from "pg";
loadEnv({ path: join(__dirname, "..", "..", ".env") });

/**
 * A thin DB layer: a single shared pg Pool, exposed app-wide.
 *
 * Deliberately NOT an ORM. The will model has a few hand-written
 * joins (asset -> shares -> beneficiary) that are clearer as SQL,
 * and a Tech-Lead reviewer can see exactly what hits the database.
 */
export const PG_POOL = "PG_POOL";

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useFactory: () => {
        const pool = new Pool({ connectionString: process.env.DATABASE_URL });
        pool.on("error", (err) => console.error("pg pool error:", err));
        return pool;
      },
    },
  ],
  exports: [PG_POOL],
})
export class DatabaseModule {}
