-- Navbat platformasi uchun to'liq Supabase migratsiyasi
-- Ushbu faylni Supabase -> SQL Editor da ishga tushiring

create extension if not exists "pgcrypto";
create extension if not exists "pg_cron" with schema extensions;

-- 1. Doktorlar jadvali
create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  specialty text not null,
  slug text not null unique,
  daily_code text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  daily_code_date date not null default (now() at time zone 'Asia/Tashkent')::date,
  queue_open boolean not null default true,
  avg_minutes integer not null default 10 check (avg_minutes between 1 and 120),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Navbat yozuvlari jadvali
create table if not exists public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  queue_date date not null default (now() at time zone 'Asia/Tashkent')::date,
  number integer not null check (number > 0),
  first_name text not null,
  last_name text not null,
  status text not null default 'waiting'
    check (status in ('waiting', 'called', 'in_progress', 'done', 'no_show', 'cancelled')),
  patient_uid uuid not null,
  created_at timestamptz not null default now(),
  called_at timestamptz,
  finished_at timestamptz,
  unique (doctor_id, queue_date, number)
);

-- Indekslar
create index if not exists idx_queue_entries_doc_date
  on public.queue_entries (doctor_id, queue_date, number);

create index if not exists idx_queue_entries_patient_active
  on public.queue_entries (doctor_id, queue_date, patient_uid)
  where status in ('waiting', 'called', 'in_progress');

-- 3. Row Level Security (RLS)
alter table public.doctors enable row level security;
alter table public.queue_entries enable row level security;

-- Doktorlar RLS qoidalari (rekursiyasiz SECURITY DEFINER yordamchilari)
create or replace function public.is_admin_user()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.doctors
    where user_id = auth.uid() and is_admin = true
  );
$$;

create or replace function public.is_doctor_owner(p_doctor_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.doctors
    where id = p_doctor_id and user_id = auth.uid()
  );
$$;

grant execute on function public.is_admin_user() to authenticated;
grant execute on function public.is_doctor_owner(uuid) to authenticated;

drop policy if exists "Doktor o'z profilini ko'radi" on public.doctors;
create policy "Doktor o'z profilini ko'radi"
  on public.doctors for select
  to authenticated
  using (
    auth.uid() = user_id
    or public.is_admin_user()
  );

drop policy if exists "Doktor o'z sozlamasini yangilaydi" on public.doctors;
create policy "Doktor o'z sozlamasini yangilaydi"
  on public.doctors for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Navbat yozuvlari RLS qoidalari
drop policy if exists "Bemor faqat o'z navbatini ko'radi" on public.queue_entries;
create policy "Bemor faqat o'z navbatini ko'radi"
  on public.queue_entries for select
  to authenticated
  using (auth.uid() = patient_uid);

drop policy if exists "Doktor o'z navbatini ko'radi" on public.queue_entries;
create policy "Doktor o'z navbatini ko'radi"
  on public.queue_entries for select
  to authenticated
  using (public.is_doctor_owner(doctor_id));

drop policy if exists "Doktor o'z navbatini yangilaydi" on public.queue_entries;
create policy "Doktor o'z navbatini yangilaydi"
  on public.queue_entries for update
  to authenticated
  using (public.is_doctor_owner(doctor_id));

-- 4. Aniq GRANT buyruqlari (Grant API access o'chiq bo'lganda majburiy)
grant usage on schema public to anon, authenticated;
grant select, update on public.doctors to authenticated;
grant select, update on public.queue_entries to authenticated;

-- 5. Realtime nashriga qo'shish
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'doctors'
  ) then
    alter publication supabase_realtime add table public.doctors;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'queue_entries'
  ) then
    alter publication supabase_realtime add table public.queue_entries;
  end if;
end $$;

-- 6. Yordamchi: Yarim tunda kunlik kodni avtomatik yangilash
create or replace function public.rotate_daily_codes()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today_uz date := (now() at time zone 'Asia/Tashkent')::date;
begin
  update public.doctors
  set daily_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
      daily_code_date = today_uz
  where daily_code_date < today_uz;
end;
$$;

-- 7. Ommaviy doktorlar ro'yxati (ismlar va xizmat holati, maxfiy kodsiz)
create or replace function public.list_public_doctors()
returns table (
  id uuid,
  full_name text,
  specialty text,
  slug text,
  queue_open boolean,
  avg_minutes integer
)
language sql
security definer
set search_path = public
as $$
  select id, full_name, specialty, slug, queue_open, avg_minutes
  from public.doctors
  order by created_at asc;
$$;

-- 8. Ommaviy navbat holatini olish (boshqa bemorlar ismi berilmaydi!)
create or replace function public.get_public_queue_status(
  p_slug text,
  p_code text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_doc public.doctors%rowtype;
  v_code_valid boolean := false;
  v_current_number integer;
  v_waiting_count integer;
  v_uid uuid := auth.uid();
  v_my public.queue_entries%rowtype;
  v_ahead integer := 0;
  v_est_wait integer := 0;
  v_my_json jsonb := null;
begin
  perform public.rotate_daily_codes();

  select * into v_doc from public.doctors where slug = p_slug limit 1;
  if not found then
    return null;
  end if;

  v_code_valid := (upper(trim(coalesce(p_code, ''))) = upper(v_doc.daily_code));

  select number into v_current_number
  from public.queue_entries
  where doctor_id = v_doc.id
    and queue_date = v_today
    and status in ('called', 'in_progress')
  order by called_at desc nulls last
  limit 1;

  select count(*)::integer into v_waiting_count
  from public.queue_entries
  where doctor_id = v_doc.id
    and queue_date = v_today
    and status = 'waiting';

  if v_uid is not null then
    select * into v_my
    from public.queue_entries
    where doctor_id = v_doc.id
      and queue_date = v_today
      and patient_uid = v_uid
      and status in ('waiting', 'called', 'in_progress')
    order by created_at desc
    limit 1;

    if found then
      if v_my.status = 'waiting' then
        select count(*)::integer into v_ahead
        from public.queue_entries
        where doctor_id = v_doc.id
          and queue_date = v_today
          and status = 'waiting'
          and number < v_my.number;

        v_est_wait := greatest(1, (v_ahead + (case when v_current_number is not null then 1 else 0 end)) * v_doc.avg_minutes);
      end if;

      v_my_json := jsonb_build_object(
        'id', v_my.id,
        'number', v_my.number,
        'first_name', v_my.first_name,
        'last_name', v_my.last_name,
        'status', v_my.status,
        'aheadCount', v_ahead,
        'estimatedWaitMinutes', v_est_wait,
        'called_at', v_my.called_at
      );
    end if;
  end if;

  return jsonb_build_object(
    'doctor', jsonb_build_object(
      'id', v_doc.id,
      'full_name', v_doc.full_name,
      'specialty', v_doc.specialty,
      'slug', v_doc.slug,
      'queue_open', v_doc.queue_open,
      'avg_minutes', v_doc.avg_minutes
    ),
    'codeValid', v_code_valid,
    'currentNumber', v_current_number,
    'waitingCount', v_waiting_count,
    'myEntry', v_my_json
  );
end;
$$;

-- 9. Atomik navbatga turish (RPC, poygasiz raqam berish)
create or replace function public.join_queue_atomic(
  p_slug text,
  p_code text,
  p_first_name text,
  p_last_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_doc public.doctors%rowtype;
  v_existing public.queue_entries%rowtype;
  v_next_number integer;
  v_created public.queue_entries%rowtype;
  v_first text := regexp_replace(trim(coalesce(p_first_name, '')), '\s+', ' ', 'g');
  v_last text := regexp_replace(trim(coalesce(p_last_name, '')), '\s+', ' ', 'g');
begin
  if v_uid is null then
    raise exception 'Anonim sessiya topilmadi. Sahifani yangilang.';
  end if;

  if char_length(v_first) < 2 or char_length(v_first) > 40 or char_length(v_last) < 2 or char_length(v_last) > 40 then
    raise exception 'Ism va familiya 2 dan 40 tagacha harf bo''lishi kerak';
  end if;

  if v_first ~ '[<>/"`;{}\[\]\\=&$#@!*+?^|~]' or v_last ~ '[<>/"`;{}\[\]\\=&$#@!*+?^|~]' then
    raise exception 'Ism-familiyada ruxsat etilmagan belgilar bor';
  end if;

  perform public.rotate_daily_codes();

  select * into v_doc from public.doctors where slug = p_slug limit 1;
  if not found then
    raise exception 'Doktor topilmadi';
  end if;

  if upper(trim(coalesce(p_code, ''))) <> upper(v_doc.daily_code) then
    raise exception 'QR kodni qabulxonada qayta skaner qiling';
  end if;

  -- Bir xil doktor va kun uchun atomik tranzaksiya qulfi
  perform pg_advisory_xact_lock(hashtext(v_doc.id::text || ':' || v_today::text));

  -- Bir qurilmadan faqat bitta faol navbat
  select * into v_existing
  from public.queue_entries
  where doctor_id = v_doc.id
    and queue_date = v_today
    and patient_uid = v_uid
    and status in ('waiting', 'called', 'in_progress')
  limit 1;

  if found then
    return jsonb_build_object(
      'id', v_existing.id,
      'number', v_existing.number,
      'status', v_existing.status
    );
  end if;

  if not v_doc.queue_open then
    raise exception 'Hozircha navbat yopiq. Iltimos, birozdan so''ng urinib ko''ring.';
  end if;

  select coalesce(max(number), 0) + 1 into v_next_number
  from public.queue_entries
  where doctor_id = v_doc.id
    and queue_date = v_today;

  insert into public.queue_entries (
    doctor_id, queue_date, number, first_name, last_name, status, patient_uid
  ) values (
    v_doc.id, v_today, v_next_number, v_first, v_last, 'waiting', v_uid
  )
  returning * into v_created;

  return jsonb_build_object(
    'id', v_created.id,
    'number', v_created.number,
    'status', v_created.status
  );
end;
$$;

-- 10. Bemor o'z navbatidan chiqishi
create or replace function public.leave_my_queue(p_slug text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_doc_id uuid;
begin
  if v_uid is null then
    return false;
  end if;

  select id into v_doc_id from public.doctors where slug = p_slug limit 1;
  if v_doc_id is null then
    return false;
  end if;

  update public.queue_entries
  set status = 'cancelled', finished_at = now()
  where doctor_id = v_doc_id
    and queue_date = v_today
    and patient_uid = v_uid
    and status in ('waiting', 'called', 'in_progress');

  return found;
end;
$$;

-- 11. Doktor navbat amallari (RPC)
create or replace function public.doctor_queue_action(
  p_action text,
  p_entry_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_doc public.doctors%rowtype;
  v_next_id uuid;
  v_max_num integer;
begin
  if v_uid is null then
    raise exception 'Tizimga kiring';
  end if;

  select * into v_doc from public.doctors where user_id = v_uid limit 1;
  if not found then
    raise exception 'Doktor profili topilmadi';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_doc.id::text || ':' || v_today::text));

  if p_action = 'call_next' then
    update public.queue_entries
    set status = 'done', finished_at = now()
    where doctor_id = v_doc.id
      and queue_date = v_today
      and status in ('called', 'in_progress');

    select id into v_next_id
    from public.queue_entries
    where doctor_id = v_doc.id
      and queue_date = v_today
      and status = 'waiting'
    order by number asc
    limit 1;

    if v_next_id is not null then
      update public.queue_entries
      set status = 'called', called_at = now()
      where id = v_next_id;
    end if;
    return;
  end if;

  if p_entry_id is null then
    raise exception 'Bemor tanlanmadi';
  end if;

  if p_action = 'call_specific' then
    update public.queue_entries
    set status = 'done', finished_at = now()
    where doctor_id = v_doc.id
      and queue_date = v_today
      and status in ('called', 'in_progress')
      and id <> p_entry_id;

    update public.queue_entries
    set status = 'called', called_at = now()
    where id = p_entry_id and doctor_id = v_doc.id;
  elsif p_action = 'start' then
    update public.queue_entries
    set status = 'in_progress'
    where id = p_entry_id and doctor_id = v_doc.id;
  elsif p_action = 'finish' then
    update public.queue_entries
    set status = 'done', finished_at = now()
    where id = p_entry_id and doctor_id = v_doc.id;
  elsif p_action = 'no_show' then
    update public.queue_entries
    set status = 'no_show', finished_at = now()
    where id = p_entry_id and doctor_id = v_doc.id;
  elsif p_action = 'skip' then
    select coalesce(max(number), 0) + 1 into v_max_num
    from public.queue_entries
    where doctor_id = v_doc.id and queue_date = v_today;

    update public.queue_entries
    set status = 'waiting', number = v_max_num, called_at = null
    where id = p_entry_id and doctor_id = v_doc.id;
  elsif p_action = 'remove' then
    update public.queue_entries
    set status = 'cancelled', finished_at = now()
    where id = p_entry_id and doctor_id = v_doc.id;
  else
    raise exception 'Noma''lum amal';
  end if;
end;
$$;

-- 12. Doktor sozlamalarini yangilash
create or replace function public.doctor_update_settings(
  p_queue_open boolean default null,
  p_regenerate_code boolean default false,
  p_avg_minutes integer default null
)
returns public.doctors
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_doc public.doctors%rowtype;
begin
  if v_uid is null then
    raise exception 'Tizimga kiring';
  end if;

  update public.doctors
  set
    queue_open = coalesce(p_queue_open, queue_open),
    daily_code = case
      when p_regenerate_code then upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
      else daily_code
    end,
    daily_code_date = case when p_regenerate_code then v_today else daily_code_date end,
    avg_minutes = case
      when p_avg_minutes between 1 and 120 then p_avg_minutes
      else avg_minutes
    end
  where user_id = v_uid
  returning * into v_doc;

  return v_doc;
end;
$$;

-- 13. Admin tomonidan yangi doktor qo'shish (RPC)
create or replace function public.admin_register_doctor(
  p_user_id uuid,
  p_full_name text,
  p_specialty text,
  p_avg_minutes integer default 10
)
returns public.doctors
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_base_slug text;
  v_slug text;
  v_counter integer := 1;
  v_doc public.doctors%rowtype;
begin
  if v_uid is null then
    raise exception 'Tizimga kiring';
  end if;

  select is_admin into v_is_admin from public.doctors where user_id = v_uid limit 1;
  if not coalesce(v_is_admin, false) then
    raise exception 'Faqat admin yangi doktor qo''sha oladi';
  end if;

  v_base_slug := lower(regexp_replace(regexp_replace(trim(p_full_name), '^dr\.?\s*', '', 'i'), '[^a-z0-9]+', '-', 'g'));
  v_base_slug := trim(both '-' from v_base_slug);
  if v_base_slug = '' then
    v_base_slug := 'doktor';
  end if;

  v_slug := v_base_slug;
  while exists (select 1 from public.doctors where slug = v_slug) loop
    v_counter := v_counter + 1;
    v_slug := v_base_slug || '-' || v_counter::text;
  end loop;

  insert into public.doctors (user_id, full_name, specialty, slug, avg_minutes, is_admin)
  values (p_user_id, trim(p_full_name), trim(p_specialty), v_slug, greatest(1, least(120, coalesce(p_avg_minutes, 10))), false)
  returning * into v_doc;

  return v_doc;
end;
$$;

-- 14. RPC funksiyalariga GRANT huquqlari
grant execute on function public.list_public_doctors() to anon, authenticated;
grant execute on function public.get_public_queue_status(text, text) to anon, authenticated;
grant execute on function public.join_queue_atomic(text, text, text, text) to authenticated;
grant execute on function public.leave_my_queue(text) to authenticated;
grant execute on function public.doctor_queue_action(text, uuid) to authenticated;
grant execute on function public.doctor_update_settings(boolean, boolean, integer) to authenticated;
grant execute on function public.admin_register_doctor(uuid, text, text, integer) to authenticated;

-- 14. Har kuni yarim tunda (00:00 Asia/Tashkent = 19:00 UTC) kunlik kodni yangilash (pg_cron)
do $outer$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('navbat-midnight-rotate')
    where exists (select 1 from cron.job where jobname = 'navbat-midnight-rotate');

    perform cron.schedule(
      'navbat-midnight-rotate',
      '0 19 * * *',
      $cmd$select public.rotate_daily_codes();$cmd$
    );
  end if;
end $outer$;
