// LifeVault: delete-account (Supabase Edge Function, Deno)
// Deletes the CALLING user: their files in the private 'vault' bucket, then their auth user
// (all their rows disappear through ON DELETE CASCADE). Setup: see FUNCTIONS_SETUP.md.
import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "vault";
const LIST_PAGE = 100;
const REMOVE_BATCH = 100;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });
}

// deno-lint-ignore no-explicit-any
type Sb = any;

/** Collect every object path under `prefix` (folders are walked recursively). */
async function listAll(sb: Sb, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 10) throw new Error("storage folders nested too deeply");
  const paths: string[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await sb.storage.from(BUCKET).list(prefix, { limit: LIST_PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`storage list failed: ${error.message}`);
    for (const entry of data || []) {
      // folders come back with no id / metadata
      if (entry.id === null || entry.id === undefined) paths.push(...await listAll(sb, `${prefix}/${entry.name}`, depth + 1));
      else paths.push(`${prefix}/${entry.name}`);
    }
    if (!data || data.length < LIST_PAGE) break;
  }
  return paths;
}

export async function removeUserFiles(sb: Sb, userId: string): Promise<number> {
  let removed = 0;
  // list again after each pass in case a pass could not see everything (listing and deleting while paging can skip entries)
  for (let pass = 0; pass < 5; pass++) {
    const paths = await listAll(sb, userId);
    if (!paths.length) return removed;
    for (let i = 0; i < paths.length; i += REMOVE_BATCH) {
      const { error } = await sb.storage.from(BUCKET).remove(paths.slice(i, i + REMOVE_BATCH));
      if (error) throw new Error(`storage remove failed: ${error.message}`);
    }
    removed += paths.length;
  }
  throw new Error("could not empty the storage folder");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const auth = req.headers.get("authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (!m) return json({ error: "Missing Authorization: Bearer token" }, 401);
  const jwt = m[1].trim();

  let body: { confirm?: unknown } = {};
  try { body = await req.json(); } catch { /* handled below */ }
  if (!body || body.confirm !== "DELETE") return json({ error: 'Send JSON {"confirm":"DELETE"} to confirm' }, 400);

  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ error: "Function is missing Supabase environment variables" }, 500);

  // 1. Who is calling? Verified by Supabase Auth, never taken from the request body.
  const anonClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: who, error: whoErr } = await anonClient.auth.getUser(jwt);
  if (whoErr || !who?.user?.id) return json({ error: "Invalid or expired session. Please log in again." }, 401);
  const userId = who.user.id;

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    // 2. files first (so a failure leaves the account intact and the user can retry)
    const removed = await removeUserFiles(admin, userId);
    // 3. the account; rows cascade through foreign keys
    const { error: delErr } = await admin.auth.admin.deleteUser(userId);
    if (delErr) throw new Error(`deleteUser failed: ${delErr.message}`);
    console.log(`delete-account: removed user ${userId} and ${removed} files`);
    return json({ ok: true });
  } catch (e) {
    console.error(`delete-account failed for ${userId}:`, (e as Error).message);
    return json({ error: "Could not finish deleting the account. Please try again; if it keeps failing, contact support." }, 500);
  }
});
