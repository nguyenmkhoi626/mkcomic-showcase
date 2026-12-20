-- ============================================================
-- MKComic — GÓI KHÓA CỨNG BẢO MẬT SUPABASE (0đ — CHỐNG SPAM & PHÁ HOẠI)
-- Cách dùng: Mở Supabase Dashboard -> SQL Editor -> Dán toàn bộ file này -> Bấm RUN 1 lần.
--
-- Bảo vệ những gì?
-- 1. Chống bot xả hàng nghìn bình luận rác: khóa cooldown 15 giây / tài khoản.
-- 2. Chống bom ký tự trắng / bom tên dài / chèn link avatar độc hại (`javascript:`).
-- 3. Chống phá hoại bảng lượt xem (`mk_views`): chặn ghi trực tiếp, chỉ cho tăng qua RPC
--    đã lọc chặt định dạng `manga_id` & `chap_slug` + khóa `search_path`.
-- 4. Chống nhồi rác key dài vào `mk_bookmarks` & `mk_ratings`.
--
-- BỔ SUNG TRÊN CLOUDFLARE (MIỄN PHÍ 0đ — MẤT 2 PHÚT):
-- - Security -> Bots -> Bật "Bot Fight Mode".
-- - Security -> WAF -> Custom Rules -> Rule 1 (Chặn Hotlink ảnh):
--     (http.request.uri.path starts_with "/media/") and
--     (http.referer ne "") and (not http.referer contains "ten-mien-cua-ban")
--     -> Action: Block
-- - Security -> WAF -> Rate limiting rules -> Rule 2 (Chống cào hàng loạt):
--     (http.request.uri.path starts_with "/media/") -> 100 requests / 10 seconds -> Block
-- - Authentication -> URL Configuration trên Supabase: chỉ điền ĐÚNG domain thật của MKComic!
-- ============================================================

-- 1. Siết chặt ràng buộc dữ liệu trên `mk_comments`
alter table public.mk_comments
  drop constraint if exists chk_mk_comments_nonblank;
alter table public.mk_comments
  add constraint chk_mk_comments_nonblank
  check (char_length(btrim(content)) >= 1 and char_length(content) <= 1000);

alter table public.mk_comments
  drop constraint if exists chk_mk_comments_name_len;
alter table public.mk_comments
  add constraint chk_mk_comments_name_len
  check (char_length(btrim(display_name)) >= 1 and char_length(display_name) <= 45);

alter table public.mk_comments
  drop constraint if exists chk_mk_comments_avatar_safe;
alter table public.mk_comments
  add constraint chk_mk_comments_avatar_safe
  check (avatar_url is null or avatar_url = '' or avatar_url ~* '^https://');

alter table public.mk_comments
  drop constraint if exists chk_mk_comments_slug_len;
alter table public.mk_comments
  add constraint chk_mk_comments_slug_len
  check (char_length(manga_id) <= 90 and char_length(chap_slug) <= 40);

-- 2. Trigger chống Spam Bình luận: mỗi tài khoản chỉ được đăng 1 bình luận mỗi 15 giây
create or replace function public.mk_enforce_comment_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last_ts timestamptz;
begin
  select max(created_at) into v_last_ts
  from public.mk_comments
  where user_id = new.user_id;

  if v_last_ts is not null and (now() - v_last_ts) < interval '15 seconds' then
    raise exception 'rate limit: Bạn bình luận hơi nhanh, vui lòng đợi 15 giây nhé!';
  end if;

  new.display_name := btrim(new.display_name);
  new.content := btrim(new.content);
  return new;
end;
$$;

drop trigger if exists trg_mk_comment_rate_limit on public.mk_comments;
create trigger trg_mk_comment_rate_limit
  before insert on public.mk_comments
  for each row
  execute function public.mk_enforce_comment_rate_limit();

-- 3. Khóa cứng hàm đếm lượt xem `mk_increment_view` (chống bơm slug rác / SQL path)
create or replace function public.mk_increment_view(p_manga_id text, p_chap_slug text default '')
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_manga_views bigint;
  v_mid text := lower(btrim(coalesce(p_manga_id, '')));
  v_cslug text := btrim(coalesce(p_chap_slug, ''));
begin
  if v_mid = '' or char_length(v_mid) > 85 or v_mid !~ '^[a-z0-9_-]+$' then
    raise exception 'Invalid manga_id';
  end if;
  if v_cslug <> '' and (char_length(v_cslug) > 35 or v_cslug !~ '^[A-Za-z0-9._-]+$') then
    raise exception 'Invalid chap_slug';
  end if;

  insert into public.mk_views(target_key, manga_id, chap_slug, view_count, updated_at)
  values ('manga:' || v_mid, v_mid, '', 1, now())
  on conflict (target_key) do update
    set view_count = public.mk_views.view_count + 1,
        updated_at = now()
  returning view_count into v_manga_views;

  if v_cslug <> '' then
    insert into public.mk_views(target_key, manga_id, chap_slug, view_count, updated_at)
    values ('chap:' || v_mid || ':' || v_cslug, v_mid, v_cslug, 1, now())
    on conflict (target_key) do update
      set view_count = public.mk_views.view_count + 1,
          updated_at = now();
  end if;

  return v_manga_views;
end;
$$;

-- Chặn tuyệt đối quyền ghi trực tiếp lên `mk_views` (chỉ được tăng qua RPC ở trên)
revoke insert, update, delete on public.mk_views from anon, authenticated;

-- 4. Chặn nhồi chuỗi rác vào `mk_bookmarks` & `mk_ratings`
alter table public.mk_bookmarks
  drop constraint if exists chk_mk_bookmarks_mid;
alter table public.mk_bookmarks
  add constraint chk_mk_bookmarks_mid
  check (char_length(manga_id) between 1 and 85);

alter table public.mk_ratings
  drop constraint if exists chk_mk_ratings_mid;
alter table public.mk_ratings
  add constraint chk_mk_ratings_mid
  check (char_length(manga_id) between 1 and 85);
