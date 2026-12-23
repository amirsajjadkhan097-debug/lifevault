-- LifeVault blog: tables, security rules, image storage and 3 starter articles.
-- Run this whole file once in the Supabase SQL editor (after schema.sql). It is safe to run again.
--
-- AFTER running it, make yourself the admin (run this one line once, then sign in at /admin):
--   insert into public.admins select id from auth.users where email='amir71485@gmail.com' on conflict do nothing;

create extension if not exists pgcrypto;

-- ---------- admins ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.admins enable row level security;
drop policy if exists "admins read own row" on public.admins;
create policy "admins read own row" on public.admins
  for select to authenticated using (user_id = auth.uid());
-- no insert/update/delete policies on purpose: admins are added only by SQL (see line above).

create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- posts ----------
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  excerpt text,
  content text not null,
  cover_url text,
  meta_title text,
  meta_description text,
  tags text[] default '{}',
  published boolean not null default false,
  published_at timestamptz,
  author text default 'LifeVault Team',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_published_idx on public.posts (published, published_at desc);
create index if not exists posts_tags_idx on public.posts using gin (tags);

create or replace function public.posts_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.published and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;
drop trigger if exists posts_touch on public.posts;
create trigger posts_touch before insert or update on public.posts
  for each row execute function public.posts_touch();

alter table public.posts enable row level security;
drop policy if exists "public read published posts" on public.posts;
create policy "public read published posts" on public.posts
  for select to anon, authenticated
  using (published = true and published_at <= now());
drop policy if exists "admins manage posts" on public.posts;
create policy "admins manage posts" on public.posts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.posts to anon, authenticated;
grant insert, update, delete on public.posts to authenticated;
grant select on public.admins to authenticated;

-- ---------- image storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('blog', 'blog', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "blog images public read" on storage.objects;
create policy "blog images public read" on storage.objects
  for select using (bucket_id = 'blog');
drop policy if exists "blog images admin insert" on storage.objects;
create policy "blog images admin insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'blog' and public.is_admin());
drop policy if exists "blog images admin update" on storage.objects;
create policy "blog images admin update" on storage.objects
  for update to authenticated using (bucket_id = 'blog' and public.is_admin()) with check (bucket_id = 'blog' and public.is_admin());
drop policy if exists "blog images admin delete" on storage.objects;
create policy "blog images admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'blog' and public.is_admin());

-- ---------- starter articles ----------
insert into public.posts (slug, title, excerpt, content, tags, published, published_at, meta_description)
values (
'organize-warranty-cards-and-receipts',
'How to keep your warranty cards and receipts organized (and actually find them)',
'Warranty cards fade, receipts vanish and the shop is closed when you need them. Here is a simple system for keeping every proof of purchase findable.',
$lv$Almost everyone has the same story. The refrigerator stops cooling in month ten, you know it is still under warranty, and you cannot find the card, the receipt, or even the serial number. Paper fades, shops change their names, and the one document you need is always the one you cannot find.

The good news is that a simple system fixes this, and it takes less than two minutes per purchase.

## Why receipts and warranty cards go missing

Most people keep documents "somewhere safe", which in practice means a drawer, a bag, or a photo buried in a phone gallery. Three problems follow:

- **Thermal paper fades.** Many shop receipts are printed on thermal paper, and the print can become unreadable within a year or two, especially if it sits in heat or sunlight.
- **Documents are scattered.** The invoice is in one place, the warranty card in the box, and the box was thrown away.
- **Nobody remembers the end date.** Even if you keep the paper, you rarely know when the warranty expires until it is too late.

## Step 1: Capture it the day you buy it

Do this at the shop or the same evening. Photograph the receipt flat, in good light, with all four corners visible. Then photograph the warranty card, and the label on the product that shows the model and serial number. A photo taken on purchase day takes seconds; hunting for the paper a year later can take hours.

## Step 2: Record the details that matter

For every item, write down five things:

1. What it is (brand and model)
2. Serial number or IMEI
3. Purchase date
4. Shop name and price paid
5. Warranty length and the date it ends

The end date is the most useful one. If a product has a 12 month warranty and you bought it on 15 March 2026, the warranty runs until 14 March 2027. Put that date somewhere you will see it.

## Step 3: Use one consistent place

Pick a single home for everything: one folder on your phone, one cloud folder, or an app built for the job. The exact tool matters less than the habit of always using the same one. Name files clearly, for example `2026-03-fridge-dawlance-receipt.jpg`, so that a search works.

## Step 4: Keep the original too, if the warranty needs it

Some warranties and service centers still ask to see the original card or stamped paper. Keep these in a single envelope or file, labelled by year. The digital copy is your backup and your quick reference; the paper is your proof if a service center insists on it. Always check the terms printed on your own warranty, because rules differ between brands and countries.

## Step 5: Set reminders before the warranty ends

A reminder one month before expiry gives you time to test the product properly. If something is wrong, you can claim while you are still covered. Many people find small faults, such as a weak compressor, a dead pixel or a battery that drains fast, only when they check on purpose.

## A quick monthly habit

Once a month, spend five minutes adding anything you bought and removing anything you no longer own. If you sell or give away an item, keep its record for a while in case the buyer asks about the original purchase.

## What to do when you need to make a claim

Have these ready: the receipt, the warranty card, the serial number, and a short description of the fault with a photo or video if possible. Contact the seller or the authorized service center and ask what they need. Being organized makes the conversation faster and much less stressful.

## Make it effortless

If you would rather not build this system by hand, LifeVault keeps your assets, warranties, receipts and reminders in one private place. You can start for free at [LifeVault](/login?mode=signup).$lv$,
array['warranty','receipts','organization'], true, now(),
'A simple 5-step system for keeping warranty cards, receipts and serial numbers organized so you can find them when you need to claim.'
)
on conflict (slug) do nothing;

insert into public.posts (slug, title, excerpt, content, tags, published, published_at, meta_description)
values (
'how-to-calculate-fuel-average-full-tank-method',
'How to calculate real fuel average: the full-tank method explained',
'The meter on your dashboard is an estimate. The full-tank method gives you your true fuel average in kilometers per litre, and it only needs a pen and two fill-ups.',
$lv$Every car owner has asked the same question: how many kilometers do I really get from one litre of fuel? The trip computer gives a number, the showroom promised another, and your wallet tells a third story. The most reliable way to find the truth is the full-tank method, and anyone can do it.

## Why the dashboard figure can mislead

Trip computers estimate consumption from sensors and averages. They can be off by a noticeable margin, and they reset or drift depending on the car. Showroom or brochure figures come from test conditions that rarely match your roads, traffic and driving style. Measuring it yourself removes the guesswork.

## The full-tank method, step by step

1. **Fill the tank completely.** Stop when the pump clicks off the first time. Do not squeeze in extra.
2. **Note your odometer reading.** Or reset trip meter A to zero. Write the number down.
3. **Drive normally.** Do not change your habits just to get a better number. Use the car the way you usually do.
4. **Refill completely at the next stop.** Use the same pump if possible, and stop at the first click again. Park the car on level ground both times.
5. **Record the litres added and the new odometer reading.** The litres you just added are the fuel you used since the last full tank.

## The formula

Distance travelled is the new odometer reading minus the old one. Then:

- **Kilometers per litre (km/L)** = distance in km ÷ litres of fuel added
- **Litres per 100 km (L/100km)** = litres added ÷ distance in km × 100

For example, suppose you drove 350 km and the refill took 25 litres. Your average is 350 ÷ 25 = 14 km/L. In litres per 100 km that is 25 ÷ 350 × 100, which is about 7.1 L/100km.

## Work out your cost per kilometer

Once you have km/L, cost per kilometer is simple: fuel price per litre ÷ km/L. If fuel cost Rs 300 per litre (a sample number for the example) and your car does 14 km/L, you pay about 300 ÷ 14 = Rs 21.4 per kilometer. Use today's real price when you calculate your own.

## Tips for an accurate result

- **Use the same fuel pump and the same filling style** each time. Pump cut-off behaviour varies slightly.
- **Measure over a full tank or more.** A single short trip gives a noisy number. The longer the distance, the better the accuracy.
- **Track more than once.** Average three or four fill-ups to smooth out one-off conditions such as a long traffic jam.
- **Write down the conditions.** City driving, highway driving, air conditioning on, a full load of passengers: all of these change the result.

## What affects your fuel average

Several things change how far a litre takes you: tyre pressure that is too low, a dirty air filter, heavy loads, aggressive acceleration, long idling, high speeds, and constant air conditioning. Stop-and-go city traffic usually costs more fuel than steady highway driving.

## When the number suddenly drops

If your average falls by a lot and your driving has not changed, check the basics: tyre pressure, air filter, spark plugs, and whether a service is overdue. A sudden change is often the first sign that something needs attention, which is exactly why tracking it is worth the effort.

## Keep a simple log

A notebook works, but it is easy to lose. LifeVault includes a fuel tracker that does the maths for you after every fill-up and shows your trend over time. You can try it free at [LifeVault](/login?mode=signup).$lv$,
array['fuel','vehicles','tips'], true, now(),
'Learn the full-tank method to calculate your real fuel average in km/L and L/100km, with a worked example and tips for accurate results.'
)
on conflict (slug) do nothing;

insert into public.posts (slug, title, excerpt, content, tags, published, published_at, meta_description)
values (
'vehicle-maintenance-reminders-checklist',
'A simple checklist for vehicle maintenance reminders',
'Most breakdowns are boring and avoidable. Use this practical checklist of what to check, how often, and how to remember it.',
$lv$A car or motorbike rarely fails without warning. More often, a small job was postponed until it became an expensive one. The trick is not to remember everything, but to have a short checklist and a reminder system that remembers for you.

Important: intervals below are common rules of thumb. Your owner's manual is the final authority for your vehicle, so use it to set the exact numbers.

## Every week or before long trips

- **Tyre pressure.** Check with a gauge when the tyres are cold. Correct pressure improves safety, tyre life and fuel economy.
- **Engine oil level.** Park on level ground, wait a few minutes after switching off, and read the dipstick.
- **Coolant level.** Check the reservoir only when the engine is cold.
- **Lights and indicators.** Headlights, brake lights, indicators and hazard lights should all work.
- **Windscreen washer fluid and wipers.** Replace wipers that smear or squeak.

## Every month

- **Tyre condition.** Look for cracks, bulges, nails and uneven wear. Uneven wear can point to alignment problems.
- **Battery terminals.** They should be clean and tight. White or green crust is a warning sign.
- **Brake feel.** Notice any squealing, grinding or a soft pedal, and get it inspected promptly.
- **Spare tyre and tools.** Make sure the spare is inflated and the jack and wheel spanner are in the car.

## Time or distance based services

Many manufacturers recommend an oil and oil filter change at fixed distances or time, whichever comes first. The right interval depends on your engine and the oil type, so read the manual. A typical service plan also covers:

1. **Engine oil and filter**
2. **Air filter**, which may need earlier replacement on dusty roads
3. **Brake pads and brake fluid**
4. **Coolant**
5. **Tyre rotation and wheel alignment**
6. **Spark plugs and fuel filter**, according to the manual
7. **Battery health check**, especially before summer or winter

For motorbikes, add chain cleaning and lubrication, chain tension, and checking the brake and clutch cables.

## Yearly paperwork

Maintenance is not only mechanical. Keep an eye on documents that have deadlines: registration or road tax renewal, insurance renewal, fitness or emission tests where they apply, and your driving licence expiry. Missing one of these can mean fines or an invalid insurance claim. Rules differ by country and city, so check your local requirements.

## How to make reminders actually work

1. **Set reminders by date and by distance.** Date reminders catch time-based jobs; note the odometer reading at each service so you know when the next is due.
2. **Remind yourself early.** A reminder one or two weeks ahead leaves time to book a workshop.
3. **Keep service records.** Save every invoice. A clear history helps with warranty claims and increases resale value.
4. **Write down what the mechanic said.** If a part is "getting worn", note it and re-check it next time.

## Do not ignore warning signs

A dashboard warning light, a new noise, a pull to one side when braking, or a smell of fuel or burning are all reasons to stop and get the vehicle checked. Small problems are cheaper than big ones.

## Put it on autopilot

LifeVault lets you add your vehicles, store service records and set reminders for services, insurance and renewals, so nothing slips. Create a free account at [LifeVault](/login?mode=signup).$lv$,
array['vehicles','maintenance','checklist'], true, now(),
'A practical vehicle maintenance checklist: weekly, monthly and yearly checks, service intervals and tips for setting reminders that work.'
)
on conflict (slug) do nothing;
