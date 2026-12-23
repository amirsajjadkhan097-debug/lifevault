-- LifeVault schema. Run once in Supabase > SQL Editor.
create extension if not exists pgcrypto;

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, category text not null,
  brand text, model text, serial_number text, seller text, notes text,
  purchase_date date, price numeric(14,2), currency text default 'USD',
  warranty_months int check (warranty_months >= 0),
  warranty_expiry date,
  files jsonb not null default '[]',
  ocr_text text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null, category text not null, notes text,
  expiry_date date, files jsonb not null default '[]',
  ocr_text text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('car','motorcycle')),
  name text not null, registration text, model text,
  odometer numeric(10,1) default 0, notes text,
  files jsonb not null default '[]',
  created_at timestamptz default now(), updated_at timestamptz default now()
);

create table public.service_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  asset_id uuid references public.assets(id) on delete cascade,
  title text not null, service_type text,
  service_date date not null, reading numeric(10,1), cost numeric(14,2) default 0,
  next_service_date date, next_service_reading numeric(10,1),
  notes text, files jsonb not null default '[]',
  created_at timestamptz default now(), updated_at timestamptz default now(),
  check (vehicle_id is not null or asset_id is not null)
);

create table public.fuel_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  fuel_date date not null, odometer numeric(10,1) not null,
  quantity numeric(10,2) not null check (quantity > 0),
  unit text not null default 'litre' check (unit in ('litre','gallon')),
  price_per_unit numeric(10,3), total numeric(14,2), station text,
  full_tank boolean not null default true,
  files jsonb not null default '[]',
  created_at timestamptz default now(), updated_at timestamptz default now()
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  trip_date date not null, start_location text not null, destination text not null,
  start_odometer numeric(10,1) not null, end_odometer numeric(10,1) not null,
  distance numeric(10,1) generated always as (end_odometer - start_odometer) stored,
  notes text, created_at timestamptz default now(), updated_at timestamptz default now(),
  check (end_odometer >= start_odometer)
);

-- Auto warranty expiry
create or replace function public.set_warranty_expiry() returns trigger
language plpgsql as $$
begin
  if new.purchase_date is not null and new.warranty_months is not null then
    new.warranty_expiry := (new.purchase_date + make_interval(months => new.warranty_months))::date;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger assets_expiry before insert or update on public.assets
  for each row execute function public.set_warranty_expiry();

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- Row Level Security: each user sees only their own rows
do $$
declare t text;
begin
  foreach t in array array['assets','documents','vehicles','service_records','fuel_logs','trips'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create index on public.%I (user_id)', t);
    if t <> 'assets' then
      execute format('create trigger %I before update on public.%I
        for each row execute function public.touch_updated_at()', t||'_touch', t);
    end if;
  end loop;
end $$;

-- Private storage bucket: 10 MB limit, images + PDF only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vault','vault', false, 10485760,
  array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

-- Files live under <user_id>/..., users access only their own folder
create policy "vault read own" on storage.objects for select to authenticated
  using (bucket_id='vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "vault insert own" on storage.objects for insert to authenticated
  with check (bucket_id='vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "vault update own" on storage.objects for update to authenticated
  using (bucket_id='vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "vault delete own" on storage.objects for delete to authenticated
  using (bucket_id='vault' and (storage.foldername(name))[1] = auth.uid()::text);

-- Per-user settings (language, email reminders)
create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  email_reminders boolean not null default true,
  language text not null default 'en' check (language in ('en','ur')),
  updated_at timestamptz default now()
);
alter table public.user_settings enable row level security;
create policy "own settings" on public.user_settings for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
