// LifeVault: send-reminders (Supabase Edge Function, Deno)
// Sends ONE email per user listing warranties, documents and services that are due in
// 30 days, 7 days, today, or (once) yesterday. Meant to be called once a day by a scheduler.
// Setup: see FUNCTIONS_SETUP.md in the project root.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  classify, filterNew, groupByUser, latestServices, logKey, renderEmail, safeSiteUrl,
  targetDates, todayUTC,
} from "./logic.ts";
import type { Due, Item, ServiceRecord } from "./logic.ts";

const PAGE = 1000;          // rows per page when reading tables
const CHUNK = 100;          // ids per "in (...)" query
const USER_BATCH = 10;      // users looked up at once
const SEND_GAP_MS = 600;    // Resend allows about 2 requests per second
const TIME_BUDGET_MS = 110_000; // stop starting new emails after this (functions have a wall-clock limit)

// deno-lint-ignore no-explicit-any
type Sb = any;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

async function sha256(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}

/** Constant-time comparison: compares fixed-length SHA-256 digests without early exit. */
async function secretsMatch(given: string, expected: string): Promise<boolean> {
  const a = await sha256(given), b = await sha256(expected);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

async function loadItems(sb: Sb, today: string): Promise<Item[]> {
  const dates = targetDates(today);
  const items: Item[] = [];

  const assets = await fetchAll<{ id: string; user_id: string; name: string; warranty_expiry: string }>((f, t) =>
    sb.from("assets").select("id,user_id,name,warranty_expiry").in("warranty_expiry", dates).order("id").range(f, t));
  for (const a of assets) items.push({ userId: a.user_id, kind: "warranty", refId: a.id, name: a.name, date: a.warranty_expiry });

  const docs = await fetchAll<{ id: string; user_id: string; title: string; expiry_date: string }>((f, t) =>
    sb.from("documents").select("id,user_id,title,expiry_date").in("expiry_date", dates).order("id").range(f, t));
  for (const d of docs) items.push({ userId: d.user_id, kind: "document", refId: d.id, name: d.title, date: d.expiry_date });

  // Services: find candidates, then load ALL records of those vehicles/assets so we can tell
  // whether the candidate is really the latest one for its vehicle/asset + title.
  const cand = await fetchAll<ServiceRecord>((f, t) =>
    sb.from("service_records").select("id,user_id,vehicle_id,asset_id,title,service_date,created_at,next_service_date")
      .in("next_service_date", dates).order("id").range(f, t));
  if (cand.length) {
    const vIds = [...new Set(cand.map((r) => r.vehicle_id).filter(Boolean))] as string[];
    const aIds = [...new Set(cand.map((r) => r.asset_id).filter(Boolean))] as string[];
    const all = new Map<string, ServiceRecord>();
    for (const [col, ids] of [["vehicle_id", vIds], ["asset_id", aIds]] as [string, string[]][]) {
      for (const c of chunks(ids, CHUNK)) {
        const rows = await fetchAll<ServiceRecord>((f, t) =>
          sb.from("service_records").select("id,user_id,vehicle_id,asset_id,title,service_date,created_at,next_service_date")
            .in(col, c).order("id").range(f, t));
        for (const r of rows) all.set(r.id, r);
      }
    }
    const names = new Map<string, string>();
    for (const [table, ids] of [["vehicles", vIds], ["assets", aIds]] as [string, string[]][]) {
      for (const c of chunks(ids, CHUNK)) {
        const rows = await fetchAll<{ id: string; name: string }>((f, t) => sb.from(table).select("id,name").in("id", c).order("id").range(f, t));
        for (const r of rows) names.set(r.id, r.name);
      }
    }
    for (const r of latestServices([...all.values()])) {
      items.push({
        userId: r.user_id, kind: "service", refId: r.id, name: r.title, date: r.next_service_date as string,
        context: names.get((r.vehicle_id || r.asset_id) as string) || undefined,
      });
    }
  }
  return items;
}

async function optedOutUsers(sb: Sb, userIds: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const c of chunks(userIds, CHUNK)) {
    const rows = await fetchAll<{ user_id: string }>((f, t) =>
      sb.from("user_settings").select("user_id").in("user_id", c).eq("email_reminders", false).order("user_id").range(f, t));
    for (const r of rows) out.add(r.user_id);
  }
  return out;
}

async function sendViaResend(apiKey: string, from: string, to: string, email: { subject: string; html: string; text: string }, idempotencyKey: string): Promise<void> {
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ from, to: [to], subject: email.subject, html: email.html, text: email.text }),
    });
    if (res.ok) return;
    const body = (await res.text()).slice(0, 300);
    lastErr = `Resend HTTP ${res.status}: ${body}`;
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * attempt); continue; }
    break; // 4xx other than 429 will not get better by retrying
  }
  throw new Error(lastErr);
}

function maskEmail(e: string): string {
  const [u, d] = e.split("@");
  return `${(u || "").slice(0, 1)}***@${d || ""}`;
}

export interface Summary {
  users: number; emails_sent: number; items: number; errors: number;
  error_details: string[]; dry_run: boolean; truncated: boolean; skipped_opted_out: number;
  would_send?: unknown[];
}

export async function run(sb: Sb, opts: { today: string; dryRun: boolean; resendKey: string; from: string; siteUrl: string; now?: () => number }): Promise<Summary> {
  const now = opts.now || Date.now;
  const started = now();
  const s: Summary = { users: 0, emails_sent: 0, items: 0, errors: 0, error_details: [], dry_run: opts.dryRun, truncated: false, skipped_opted_out: 0 };
  if (opts.dryRun) s.would_send = [];
  const fail = (msg: string) => { s.errors++; if (s.error_details.length < 20) s.error_details.push(msg); console.error(msg); };

  const dues = classify(await loadItems(sb, opts.today), opts.today);
  const byUser = groupByUser(dues);
  const userIds = [...byUser.keys()];
  const optedOut = await optedOutUsers(sb, userIds);

  const active = userIds.filter((u) => !optedOut.has(u));
  s.skipped_opted_out = userIds.length - active.length;

  for (const batch of chunks(active, USER_BATCH)) {
    // look up the email addresses of this batch in parallel
    const emails = await Promise.all(batch.map(async (uid) => {
      try {
        const { data, error } = await sb.auth.admin.getUserById(uid);
        if (error) throw new Error(error.message);
        return (data?.user?.email as string | undefined) || null;
      } catch (e) { fail(`user ${uid}: could not load user: ${(e as Error).message}`); return undefined; }
    }));

    for (let i = 0; i < batch.length; i++) {
      const uid = batch[i];
      if (now() - started > TIME_BUDGET_MS) { s.truncated = true; break; }
      if (emails[i] === undefined) continue;           // lookup failed, already counted
      if (!emails[i]) continue;                        // no email on the account
      try {
        const mine = byUser.get(uid) as Due[];
        // what was already sent?
        const logged = new Set<string>();
        for (const c of chunks([...new Set(mine.map((d) => d.refId))], CHUNK)) {
          const rows = await fetchAll<{ kind: string; ref_id: string; window_days: number }>((f, t) =>
            sb.from("reminder_log").select("kind,ref_id,window_days").eq("user_id", uid).in("ref_id", c).order("id").range(f, t));
          for (const r of rows) logged.add(logKey(uid, r.kind, r.ref_id, r.window_days));
        }
        let fresh = filterNew(mine, logged);
        if (!fresh.length) continue;
        s.users++;

        if (opts.dryRun) {
          s.items += fresh.length;
          s.would_send!.push({
            user_id: uid, to: maskEmail(emails[i] as string), subject: renderEmail(fresh, opts.siteUrl).subject,
            items: fresh.map((d) => ({ kind: d.kind, name: d.name, date: d.date, window_days: d.windowDays })),
          });
          continue;
        }

        // claim the rows BEFORE sending. A conflict means another run already claimed them.
        const { data: inserted, error: insErr } = await sb.from("reminder_log")
          .upsert(fresh.map((d) => ({ user_id: uid, kind: d.kind, ref_id: d.refId, window_days: d.windowDays })),
            { onConflict: "user_id,kind,ref_id,window_days", ignoreDuplicates: true })
          .select("id,kind,ref_id,window_days");
        if (insErr) throw new Error(`reminder_log insert failed: ${insErr.message}`);
        const claimed = new Map<string, number>();
        for (const r of inserted || []) claimed.set(logKey(uid, r.kind, r.ref_id, r.window_days), r.id);
        fresh = fresh.filter((d) => claimed.has(logKey(uid, d.kind, d.refId, d.windowDays)));
        if (!fresh.length) { s.users--; continue; }

        const email = renderEmail(fresh, opts.siteUrl);
        const idem = "lv-" + [...(await sha256([...claimed.keys()].sort().join(",")))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
        try {
          await sendViaResend(opts.resendKey, opts.from, emails[i] as string, email, idem);
          s.emails_sent++; s.items += fresh.length;
        } catch (e) {
          // release the claim so the next run retries
          const ids = fresh.map((d) => claimed.get(logKey(uid, d.kind, d.refId, d.windowDays)));
          const { error: delErr } = await sb.from("reminder_log").delete().in("id", ids);
          if (delErr) fail(`user ${uid}: could not release log rows after failed send: ${delErr.message}`);
          throw e;
        }
        await sleep(SEND_GAP_MS);
      } catch (e) {
        fail(`user ${uid}: ${(e as Error).message}`);
      }
    }
    if (s.truncated) break;
  }
  return s;
}

Deno.serve(async (req: Request) => {
  const expected = Deno.env.get("CRON_SECRET");
  if (!expected) return json({ error: "CRON_SECRET is not set on the function" }, 500);
  const given = req.headers.get("x-cron-secret") || "";
  if (!(await secretsMatch(given, expected))) return json({ error: "unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const dryRun = ["1", "true"].includes(new URL(req.url).searchParams.get("dry_run") || "");
  const resendKey = Deno.env.get("RESEND_API_KEY") || "";
  const from = Deno.env.get("FROM_EMAIL") || "";
  if (!url || !key) return json({ error: "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing" }, 500);
  if (!dryRun && (!resendKey || !from)) return json({ error: "RESEND_API_KEY and FROM_EMAIL must be set (or use ?dry_run=1)" }, 500);

  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const summary = await run(sb, { today: todayUTC(), dryRun, resendKey, from, siteUrl: safeSiteUrl(Deno.env.get("SITE_URL")) });
    console.log(JSON.stringify({ ...summary, would_send: undefined }));
    return json(summary);
  } catch (e) {
    console.error("send-reminders failed:", (e as Error).message);
    return json({ error: (e as Error).message, users: 0, emails_sent: 0, items: 0, errors: 1 }, 500);
  }
});
