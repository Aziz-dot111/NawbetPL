# Navbat — Elektron shifoxona navbati

Doktor qabuliga keladigan bemorlar uchun QR kod orqali tez, sodda va real-time ishlaydigan elektron navbat platformasi. Barcha interfeys matnlari o'zbek tilida (lotin yozuvi).

## Arxitektura

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS + PWA (`manifest.json`, `sw.js`)
- **Backend va Real-time:** Supabase (PostgreSQL, Anonymous Auth, Email/Parol Auth, Realtime, `pg_cron`)
- **Xavfsizlik:** Barcha jadvallarda RLS yoqilgan, `anon` va `authenticated` rollari uchun aniq `GRANT` lar yozilgan, navbat raqami berish atomik `SECURITY DEFINER` Postgres RPC funksiyasi (`pg_advisory_xact_lock`) orqali ishlaydi.

---

## 1. Supabase ni sozlash

1. Supabase loyihangizda **Authentication -> Providers** bo'limida **Anonymous Sign-ins** yoqilganligiga ishonch hosil qiling.
2. **SQL Editor** ni oching va quyidagi migratsiya faylini to'liq nusxalab ishga tushiring:
   - `supabase/migrations/20261211000001_init_navbat.sql`
3. **Birinchi Admin doktorni yaratish:**
   - **Authentication -> Users -> Add user** orqali birinchi doktor uchun email va parol yarating (masalan, `admin@klinika.uz`).
   - Olingan `User UID` ni nusxalab, **SQL Editor** da quyidagi so'rovni bajaring:
     ```sql
     insert into public.doctors (user_id, full_name, specialty, slug, is_admin)
     values (
       'BU_YERGA_USER_UID_NI_QOYING',
       'Dr. Alisher Karimov',
       'Terapevt',
       'alisher-karimov',
       true
     );
     ```
   - Keyinchalik boshqa doktorlarni ilova ichidagi `/doctor/admin` sahifasidan qo'shish mumkin.

---

## 2. Lokal ishga tushirish

1. Paketlarni o'rnating:
   ```bash
   npm install
   ```
2. Loyiha ildizidagi `.env.local` faylini oching va Supabase loyihangizning **Project URL** hamda **anon public** kalitini kiriting (`service_role` kalitini kiriting/ishlatmang):
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://sizning-loyihangiz.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sizning-anon-kalitingiz
   ```
3. Serverni ishga tushiring:
   ```bash
   npm run dev
   ```
4. Brauzerda oching: `http://localhost:3000`
   - Doktor kirishi: `http://localhost:3000/doctor/login`
   - Qabulxona QR kodi: `http://localhost:3000/doctor/qr`

---

## 3. Vercel ga deploy qilish

1. Loyihani GitHub repository ga yuklang (`git push`).
2. [Vercel](https://vercel.com) da **Add New Project** -> repository ni tanlang.
3. **Environment Variables** bo'limiga quyidagilarni kiriting:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. **Deploy** tugmasini bosing.

---

## Keyingi bosqich (Web Push)

Birinchi versiyada sahifa ochiq turganda **Supabase Realtime** orqali jonli yangilanish, **Web Audio** tovush signali va **Vibration API** tebranishi ishlaydi. Telefon ekrani o'chiq paytda ham Push bildirishnoma yuborish (Web Push / VAPID) keyingi bosqichga qoldirilgan.
