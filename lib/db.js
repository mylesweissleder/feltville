// Neon Postgres access for real resident claims.
//
// The Vercel project carries POSTGRES_URL and DATABASE_URL (the pooled
// Neon connection string). Locally and in any environment without
// those variables, dbConfigured is false and every caller degrades
// gracefully: the site keeps working with the seeded founding cast
// only, and claims fall back to preview behaviour.
//
// This module is server only. The claims API route is the only
// importer; nothing here reaches the client bundle.

import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

export const dbConfigured = Boolean(connectionString);

let sqlClient = null;
export function getSql() {
  if (!connectionString) return null;
  if (!sqlClient) sqlClient = neon(connectionString);
  return sqlClient;
}

// Schema is created lazily and the promise is cached, so it runs once
// per cold start. A failure clears the cache so the next request can
// retry instead of being stuck with a rejected promise.
let schemaPromise = null;
export function ensureSchema() {
  const sql = getSql();
  if (!sql) return Promise.resolve(false);
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS claims (
          id serial PRIMARY KEY,
          plot_id text UNIQUE NOT NULL,
          email text NOT NULL,
          resident_name text,
          hometown text,
          country text,
          message text,
          tier_price int,
          puppet jsonb,
          links jsonb NOT NULL DEFAULT '[]'::jsonb,
          embed_url text,
          status text NOT NULL DEFAULT 'claimed',
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      // For databases created before the links and embed columns existed.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS embed_url text`;
      return true;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}
