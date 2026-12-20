-- =====================================================================
-- MKCOMIC — BẢNG TRẠNG THÁI BẢO TRÌ TỨC THÌ (0 ĐỒNG, BẬT/TẮT TRONG 1 GIÂY)
-- Dán đoạn SQL này vào Supabase -> SQL Editor -> bấm Run (chạy 1 lần duy nhất)
-- =====================================================================

create table if not exists public.mk_site_status (
  id int primary key default 1 check (id = 1),
  maintenance_mode boolean not null default false,
  title text not null default 'MKComic đang nâng cấp hệ thống',
  message text not null default 'Chúng tôi đang cập nhật chap mới và tối ưu tốc độ tải trang. Mong bạn quay lại sau ít phút!',
  eta text not null default 'Dự kiến mở lại sớm',
  updated_at timestamptz not null default now()
);

insert into public.mk_site_status (id, maintenance_mode)
values (1, false)
on conflict (id) do nothing;

alter table public.mk_site_status enable row level security;

-- Khách chỉ được ĐỌC trạng thái bảo trì (tuyệt đối KHÔNG cho sửa/xóa từ trình duyệt!)
drop policy if exists "Public can read site status" on public.mk_site_status;
create policy "Public can read site status"
  on public.mk_site_status for select
  using (true);

revoke insert, update, delete on public.mk_site_status from anon, authenticated;

-- HƯỚNG DẪN BẬT / TẮT BẢO TRÌ NGAY LẬP TỨC (không cần deploy lại Cloudflare):
-- 1) Vào Supabase -> Table Editor -> mk_site_status -> đổi maintenance_mode = true (bật) / false (tắt)
-- 2) Hoặc bấm thẳng nút "Bảo trì Web" trên trang Admin (nếu đã điền SUPABASE_SERVICE_KEY trong .env)!
