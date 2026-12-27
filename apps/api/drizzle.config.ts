import { defineConfig } from "drizzle-kit";

// After changing src/schema.ts: npx drizzle-kit generate
export default defineConfig({ dialect: "sqlite", schema: "./src/schema.ts", out: "./drizzle" });
