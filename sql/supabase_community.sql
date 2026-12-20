-- ============================================================
-- MKComic — Supabase Community Schema (0đ, 0 thẻ ngân hàng)
-- Hỗ trợ: Đăng ký/Đăng nhập (Supabase Auth), Lưu truyện (Bookmarks),
-- Đánh giá 1-5 sao (Ratings), Bình luận (Comments), Đếm lượt xem (Views).
--
-- HƯỚNG DẪN:
-- 1. Tạo project miễn phí tại https://supabase.com (dùng nguyenmkhoi626@gmail.com)
-- 2. Vào SQL Editor -> Dán toàn bộ file này -> Bấm RUN 1 lần duy nhất.
-- 3. Vào Authentication -> Providers -> Email -> Tắt "Confirm email" nếu muốn
--    người dùng đăng ký xong vào đọc & bình luận được ngay lập tức.
-- 4. Vào Project Settings -> API -> Copy Project URL & anon public key
--    dán vào configs/web_config.json (supabase_url, supabase_anon_key).
-- ============================================================

-- 1. Bảng thống kê lượt xem theo từng truyện & từng chương
create table if not exists public.mk_views (
  target_key text primary key, -- 'manga:<manga_id>' hoặc 'chap:<manga_id>:<chap_slug>'
  manga_id text not null,
  chap_slug text default '',
  view_count bigint not null default 0,
  updated_at timestamptz default now()
);

create index if not exists idx_mk_views_manga on public.mk_views(manga_id);

-- Hàm RPC tăng view an toàn (không cần đăng nhập vẫn cộng view được)
create or replace function public.mk_increment_view(p_manga_id text, p_chap_slug text default '')
returns bigint
language plpgsql
security definer
as $$
declare
  v_manga_views bigint;
begin
  insert into public.mk_views(target_key, manga_id, chap_slug, view_count, updated_at)
  values ('manga:' || p_manga_id, p_manga_id, '', 1, now())
  on conflict (target_key) do update
    set view_count = public.mk_views.view_count + 1,
        updated_at = now()
  returning view_count into v_manga_views;

  if p_chap_slug is not null and p_chap_slug <> '' then
    insert into public.mk_views(target_key, manga_id, chap_slug, view_count, updated_at)
    values ('chap:' || p_manga_id || ':' || p_chap_slug, p_manga_id, p_chap_slug, 1, now())
    on conflict (target_key) do update
      set view_count = public.mk_views.view_count + 1,
          updated_at = now();
  end if;

  return v_manga_views;
end;
$$;

-- 2. Bảng Tủ truyện Theo dõi của người dùng
create table if not exists public.mk_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  manga_id text not null,
  created_at timestamptz default now(),
  primary key (user_id, manga_id)
);

-- 3. Bảng Đánh giá 1-5 sao (mỗi tài khoản 1 đánh giá / bộ truyện, có thể đổi lại)
create table if not exists public.mk_ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  manga_id text not null,
  stars smallint not null check (stars >= 1 and stars <= 5),
  updated_at timestamptz default now(),
  primary key (user_id, manga_id)
);

create index if not exists idx_mk_ratings_manga on public.mk_ratings(manga_id);

-- 4. Bảng Bình luận (theo bộ truyện hoặc theo từng chương)
create table if not exists public.mk_comments (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  manga_id text not null,
  chap_slug text not null default '',
  content text not null check (char_length(content) >= 1 and char_length(content) <= 1000),
  created_at timestamptz default now()
);

create index if not exists idx_mk_comments_target on public.mk_comments(manga_id, chap_slug, created_at desc);

-- ============================================================
-- ROW LEVEL SECURITY (BẢO MẬT CHUẨN)
-- ============================================================
alter table public.mk_views enable row level security;
alter table public.mk_bookmarks enable row level security;
alter table public.mk_ratings enable row level security;
alter table public.mk_comments enable row level security;

-- Views: ai cũng đọc được
drop policy if exists "Anyone read views" on public.mk_views;
create policy "Anyone read views" on public.mk_views for select using (true);

-- Bookmarks: chỉ chủ tài khoản đọc/thêm/xóa của mình
drop policy if exists "Users manage own bookmarks" on public.mk_bookmarks;
create policy "Users manage own bookmarks" on public.mk_bookmarks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Ratings: ai cũng đọc điểm trung bình, chỉ người đã đăng nhập mới tự chấm/sửa điểm của mình
drop policy if exists "Anyone read ratings" on public.mk_ratings;
create policy "Anyone read ratings" on public.mk_ratings for select using (true);

drop policy if exists "Users insert own rating" on public.mk_ratings;
create policy "Users insert own rating" on public.mk_ratings
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own rating" on public.mk_ratings;
create policy "Users update own rating" on public.mk_ratings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Comments: ai cũng đọc được, chỉ người đăng nhập mới đăng & tự xóa bình luận của mình
drop policy if exists "Anyone read comments" on public.mk_comments;
create policy "Anyone read comments" on public.mk_comments for select using (true);

drop policy if exists "Users insert own comments" on public.mk_comments;
create policy "Users insert own comments" on public.mk_comments
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users delete own comments" on public.mk_comments;
create policy "Users delete own comments" on public.mk_comments
  for delete using (auth.uid() = user_id);

-- Cấp quyền truy cập bảng & hàm đếm view cho khách (anon) và người đã đăng nhập (authenticated)
grant usage on schema public to anon, authenticated;
grant select on public.mk_views, public.mk_ratings, public.mk_comments to anon, authenticated;
grant insert, update, delete on public.mk_bookmarks, public.mk_ratings, public.mk_comments to authenticated;
grant select on public.mk_bookmarks to authenticated;
grant usage, select on sequence public.mk_comments_id_seq to authenticated;
grant execute on function public.mk_increment_view(text, text) to anon, authenticated;
