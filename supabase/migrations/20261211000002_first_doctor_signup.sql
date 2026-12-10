-- Birinchi doktor (admin) ro'yxatdan o'tishi uchun xavfsiz RPC funksiyalar
-- Ushbu faylni Supabase -> SQL Editor da ishga tushiring

-- 1. Ochiq ro'yxatdan o'tish holatini tekshirish (faqat doctors bo'sh bo'lsa true)
create or replace function public.is_registration_open()
returns boolean
language sql
security definer
set search_path = public
as $$
  select not exists (select 1 from public.doctors);
$$;

-- 2. Birinchi doktorni atomik ro'yxatdan o'tkazish (poyga holatidan himoyalangan)
create or replace function public.register_first_doctor(
  p_full_name text,
  p_specialty text
)
returns public.doctors
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_anon boolean := coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
  v_clean_name text := regexp_replace(trim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_clean_spec text := regexp_replace(trim(coalesce(p_specialty, '')), '\s+', ' ', 'g');
  v_base_slug text;
  v_slug text;
  v_counter integer := 1;
  v_doc public.doctors%rowtype;
begin
  if v_uid is null or v_is_anon then
    raise exception 'Email va parol bilan ro''yxatdan o''tish talab qilinadi';
  end if;

  if char_length(v_clean_name) < 3 or char_length(v_clean_name) > 80 then
    raise exception 'Ism va familiya to''liq kiritilishi kerak';
  end if;

  if char_length(v_clean_spec) < 2 or char_length(v_clean_spec) > 60 then
    raise exception 'Mutaxassislik to''liq kiritilishi kerak';
  end if;

  -- Bir vaqtda ikki kishi birinchi bo'lishga urinishini bloklash
  perform pg_advisory_xact_lock(hashtext('navbat:first_doctor_registration'));

  if exists (select 1 from public.doctors) then
    raise exception 'Ro''yxatdan o''tish yopiq, admin bilan bog''laning';
  end if;

  -- Lotin harflaridan unikal slug yaratish
  v_base_slug := lower(
    regexp_replace(
      regexp_replace(v_clean_name, '[''`\u2018\u2019]', '', 'g'),
      '[^a-z0-9]+',
      '-',
      'g'
    )
  );
  v_base_slug := trim(both '-' from v_base_slug);
  if v_base_slug = '' then
    v_base_slug := 'doktor';
  end if;

  v_slug := v_base_slug;
  while exists (select 1 from public.doctors where slug = v_slug) loop
    v_counter := v_counter + 1;
    v_slug := v_base_slug || '-' || v_counter::text;
  end loop;

  insert into public.doctors (
    user_id,
    full_name,
    specialty,
    slug,
    queue_open,
    is_admin
  ) values (
    v_uid,
    v_clean_name,
    v_clean_spec,
    v_slug,
    true,
    true
  )
  returning * into v_doc;

  return v_doc;
end;
$$;

-- 3. RLS cheksiz rekursiyasini tuzatish (doctors va queue_entries siyosatlari uchun)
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

drop policy if exists "Doktor o'z profilini ko'radi" on public.doctors;
create policy "Doktor o'z profilini ko'radi"
  on public.doctors for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin_user());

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

-- 4. GRANT huquqlari
grant execute on function public.is_registration_open() to anon, authenticated;
grant execute on function public.register_first_doctor(text, text) to authenticated;
grant execute on function public.is_admin_user() to authenticated;
grant execute on function public.is_doctor_owner(uuid) to authenticated;

-- 5. PostgREST schema keshini darhol yangilash
notify pgrst, 'reload schema';
