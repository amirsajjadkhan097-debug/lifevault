// Pure logic for the send-reminders function. No Deno or network APIs in this file,
// so it can be unit tested with plain Node (see tests_tools/).

export type Kind = "warranty" | "document" | "service";

export interface Item {
  userId: string;
  kind: Kind;
  refId: string;   // uuid of the asset / document / service record
  name: string;    // what the user sees
  date: string;    // YYYY-MM-DD the item is due / expires
  context?: string; // e.g. the vehicle name for a service
}

export interface Due extends Item {
  windowDays: number; // 30, 7, 0 or -1
  daysLeft: number;
}

export interface ServiceRecord {
  id: string;
  user_id: string;
  vehicle_id: string | null;
  asset_id: string | null;
  title: string;
  service_date: string;
  created_at?: string | null;
  next_service_date: string | null;
}

/** Days before the date when we email. 0 = on the day. */
export const WINDOWS: number[] = [30, 7, 0];
/** One catch-up notice, one day after the date, only if the "on the day" email was never sent. */
export const OVERDUE_WINDOW = -1;
export const ALL_WINDOWS: number[] = [...WINDOWS, OVERDUE_WINDOW];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Today as YYYY-MM-DD in UTC. */
export function todayUTC(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function dayNum(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return NaN;
  return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Positive = `to` is in the future. */
export function daysBetween(from: string, to: string): number {
  return dayNum(to) - dayNum(from);
}

/** YYYY-MM-DD shifted by n days (UTC, month boundaries handled by Date). */
export function addDays(iso: string, n: number): string {
  return new Date((dayNum(iso) + n) * 86400000).toISOString().slice(0, 10);
}

/** The exact dates we need to look at for a given "today". */
export function targetDates(today: string): string[] {
  return ALL_WINDOWS.map((w) => addDays(today, w));
}

export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`;
}

/** Keep only items whose date is exactly 30, 7, 0 days away or 1 day overdue. */
export function classify(items: Item[], today: string): Due[] {
  const out: Due[] = [];
  for (const it of items) {
    if (!it || !it.date) continue;
    const daysLeft = daysBetween(today, it.date);
    if (Number.isNaN(daysLeft)) continue;
    if (ALL_WINDOWS.includes(daysLeft)) out.push({ ...it, windowDays: daysLeft, daysLeft });
  }
  return out;
}

/**
 * From all service records pick the latest one per (vehicle or asset, title), and return it
 * only if it has a next_service_date. A newer record without a next date means the user has
 * done the service and nothing is scheduled, so older due dates are ignored.
 */
export function latestServices(records: ServiceRecord[]): ServiceRecord[] {
  const best = new Map<string, ServiceRecord>();
  for (const r of records) {
    const key = [r.user_id, r.vehicle_id || "", r.asset_id || "", (r.title || "").trim().toLowerCase()].join("|");
    const cur = best.get(key);
    if (!cur || isNewer(r, cur)) best.set(key, r);
  }
  return [...best.values()].filter((r) => !!r.next_service_date);
}

function isNewer(a: ServiceRecord, b: ServiceRecord): boolean {
  if (a.service_date !== b.service_date) return a.service_date > b.service_date;
  const ca = a.created_at || "", cb = b.created_at || "";
  if (ca !== cb) return ca > cb;
  return a.id > b.id;
}

export function groupByUser<T extends { userId: string }>(items: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const list = m.get(it.userId);
    if (list) list.push(it); else m.set(it.userId, [it]);
  }
  return m;
}

export function logKey(userId: string, kind: string, refId: string, windowDays: number): string {
  return `${userId}|${kind}|${refId}|${windowDays}`;
}

/**
 * Drop reminders already recorded in reminder_log. `logged` holds logKey() strings.
 * The 1-day-overdue notice is also dropped if the "on the day" email was already sent.
 */
export function filterNew(dues: Due[], logged: Set<string>): Due[] {
  return dues.filter((d) => {
    if (logged.has(logKey(d.userId, d.kind, d.refId, d.windowDays))) return false;
    if (d.windowDays === OVERDUE_WINDOW && logged.has(logKey(d.userId, d.kind, d.refId, 0))) return false;
    return true;
  });
}

// ---------- email rendering ----------

export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[c]);
}

/** Plain-text safe: collapse control characters and line breaks so a hostile name cannot forge lines. */
export function oneLine(s: unknown): string {
  // deno-lint-ignore no-control-regex
  return String(s ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
}

export function safeSiteUrl(url: string | undefined | null, fallback = "https://www.lifevault.digital"): string {
  const u = String(url || "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : fallback;
}

export function subjectFor(count: number): string {
  return count === 1 ? "LifeVault: 1 thing needs your attention" : `LifeVault: ${count} things need your attention`;
}

function whenText(d: Due): string {
  const verbExpire = d.kind === "service" ? "is due" : "expires";
  const verbPast = d.kind === "service" ? "was due" : "expired";
  if (d.daysLeft === 0) return `${verbExpire} today (${formatDate(d.date)})`;
  if (d.daysLeft < 0) return `${verbPast} yesterday (${formatDate(d.date)})`;
  if (d.daysLeft === 1) return `${verbExpire} tomorrow (${formatDate(d.date)})`;
  return `${verbExpire} in ${d.daysLeft} days (${formatDate(d.date)})`;
}

function itemLabel(d: Due): string {
  return d.context ? `${d.name} (${d.context})` : d.name;
}

const SECTIONS: { kind: Kind; title: string }[] = [
  { kind: "warranty", title: "Warranties" },
  { kind: "document", title: "Documents" },
  { kind: "service", title: "Services" },
];

function sortDues(list: Due[]): Due[] {
  return [...list].sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

export interface Email { subject: string; html: string; text: string; }

export function renderEmail(dues: Due[], siteUrl?: string): Email {
  const site = safeSiteUrl(siteUrl);
  const appUrl = `${site}/app`;
  const subject = subjectFor(dues.length);
  const htmlSections: string[] = [];
  const textSections: string[] = [];
  for (const s of SECTIONS) {
    const list = sortDues(dues.filter((d) => d.kind === s.kind));
    if (!list.length) continue;
    htmlSections.push(
      `<h2 style="font-size:16px;margin:22px 0 8px;color:#10254b">${esc(s.title)}</h2><ul style="padding-left:20px;margin:0">` +
      list.map((d) => `<li style="margin:6px 0"><strong>${esc(itemLabel(d))}</strong> ${esc(whenText(d))}</li>`).join("") + "</ul>");
    textSections.push(`${s.title}\n` + list.map((d) => `- ${oneLine(itemLabel(d))} ${whenText(d)}`).join("\n"));
  }
  const html =
    `<!DOCTYPE html><html><body style="margin:0;background:#f4f7fd;font-family:Arial,Helvetica,sans-serif;color:#26385c">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px"><div style="background:#fff;border-radius:14px;padding:26px;border:1px solid #dbe4f5">` +
    `<h1 style="font-size:20px;margin:0 0 6px;color:#10254b">${esc(subjectFor(dues.length).replace("LifeVault: ", ""))}</h1>` +
    `<p style="margin:0;color:#52658a">Here is what is coming up in your LifeVault.</p>` +
    htmlSections.join("") +
    `<p style="margin:26px 0 0"><a href="${esc(appUrl)}" style="display:inline-block;background:#2b6df0;color:#fff;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:bold">Open LifeVault</a></p></div>` +
    `<p style="font-size:12px;color:#7487ab;margin:16px 6px 0">You receive these emails because email reminders are on for your LifeVault account. ` +
    `To turn them off, open LifeVault, go to Settings and switch off email reminders. Reminders are a convenience and may be late, so always check important dates yourself.</p>` +
    `</div></body></html>`;
  const text =
    `${subject.replace("LifeVault: ", "")}\n\nHere is what is coming up in your LifeVault.\n\n` +
    textSections.join("\n\n") +
    `\n\nOpen LifeVault: ${appUrl}\n\n--\nYou receive these emails because email reminders are on for your LifeVault account.\n` +
    `To turn them off, open LifeVault, go to Settings and switch off email reminders.\n`;
  return { subject, html, text };
}
