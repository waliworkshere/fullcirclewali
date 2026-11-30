-- Pins dropped on the live site through the FCW marker widget
alter table public.fcw_requests
  add column if not exists page_url text,
  add column if not exists selector text,
  add column if not exists ox numeric,
  add column if not exists oy numeric,
  add column if not exists page_x numeric,
  add column if not exists page_y numeric,
  add column if not exists viewport_w int,
  add column if not exists element_text text;
create index if not exists fcw_requests_page_url_idx on public.fcw_requests(client_id, page_url);
