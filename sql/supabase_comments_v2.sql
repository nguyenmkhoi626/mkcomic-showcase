-- ============================================================
-- MKComic — SQL Nâng cấp Cộng đồng v2 (Chạy 1 lần trong Supabase SQL Editor)
-- Bổ sung: Sửa bình luận (updated_at), Trả lời bình luận (parent_id),
-- Ảnh đại diện Google (avatar_url), và Thích bình luận (mk_comment_likes).
-- ============================================================

alter table public.mk_comments add column if not exists parent_id bigint references public.mk_comments(id) on delete cascade;
alter table public.mk_comments add column if not exists avatar_url text default '';
alter table public.mk_comments add column if not exists updated_at timestamptz;

create index if not exists idx_mk_comments_parent on public.mk_comments(parent_id);

-- Cho phép chủ tài khoản tự SỬA bình luận của chính mình
drop policy if exists "Users update own comments" on public.mk_comments;
create policy "Users update own comments" on public.mk_comments
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Bảng Thích bình luận (mỗi người 1 like / bình luận, bấm lại để bỏ thích)
create table if not exists public.mk_comment_likes (
  comment_id bigint not null references public.mk_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (comment_id, user_id)
);

create index if not exists idx_mk_comment_likes_cid on public.mk_comment_likes(comment_id);

alter table public.mk_comment_likes enable row level security;

drop policy if exists "Anyone read comment likes" on public.mk_comment_likes;
create policy "Anyone read comment likes" on public.mk_comment_likes for select using (true);

drop policy if exists "Users manage own comment likes" on public.mk_comment_likes;
create policy "Users manage own comment likes" on public.mk_comment_likes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select on public.mk_comment_likes to anon, authenticated;
grant insert, delete on public.mk_comment_likes to authenticated;
grant update on public.mk_comments to authenticated;
