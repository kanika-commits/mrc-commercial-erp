import "client-only";
// Use the package's explicit ESM entry so Next/Turbopack never evaluates the
// CommonJS build (`require`) while rendering client components on the server.
import { createClient } from "@supabase/supabase-js/dist/index.mjs";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing Supabase environment variables");
}

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey
);
