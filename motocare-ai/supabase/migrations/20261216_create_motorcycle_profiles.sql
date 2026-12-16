create table if not exists public.motorcycle_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  brand text not null check (char_length(trim(brand)) > 0),
  model text not null check (char_length(trim(model)) > 0),
  year integer check (year is null or year between 1885 and 2100),
  displacement_cc integer check (displacement_cc is null or displacement_cc > 0),
  oil_viscosity text,
  oil_capacity_liters numeric(7, 2) check (oil_capacity_liters is null or oil_capacity_liters > 0),
  tire_pressure_front_psi numeric(7, 2) check (tire_pressure_front_psi is null or tire_pressure_front_psi > 0),
  tire_pressure_rear_psi numeric(7, 2) check (tire_pressure_rear_psi is null or tire_pressure_rear_psi > 0),
  current_odometer_km integer not null check (current_odometer_km >= 0),
  average_km_per_week numeric(9, 2) not null check (average_km_per_week >= 0),
  maintenance_items jsonb not null default '[]'::jsonb check (jsonb_typeof(maintenance_items) = 'array'),
  service_history jsonb not null default '[]'::jsonb check (jsonb_typeof(service_history) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.motorcycle_profiles enable row level security;

revoke all on table public.motorcycle_profiles from anon, authenticated;
grant select, insert, update, delete on table public.motorcycle_profiles to authenticated;

create policy "Users can read their own motorcycle profile"
  on public.motorcycle_profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own motorcycle profile"
  on public.motorcycle_profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own motorcycle profile"
  on public.motorcycle_profiles
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own motorcycle profile"
  on public.motorcycle_profiles
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.set_motorcycle_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_motorcycle_profiles_updated_at
  before update on public.motorcycle_profiles
  for each row
  execute function public.set_motorcycle_profile_updated_at();
