-- FCW Client Services schema
-- All tables are prefixed fcw_ because this Supabase project is shared with other apps.

create schema if not exists fcw_private;
revoke all on schema fcw_private from public, anon;
grant usage on schema fcw_private to authenticated;

-- ---------- tables ----------
create table if not exists public.fcw_admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create table if not exists public.fcw_clients (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  site_url text,
  contact_name text,
  phone text,
  plan text default 'Care plan',
  notes text,
  status text not null default 'active' check (status in ('active','paused','archived')),
  created_at timestamptz not null default now()
);

create table if not exists public.fcw_members (
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  email text not null check (email = lower(email)),
  created_at timestamptz not null default now(),
  primary key (client_id, email)
);
create index if not exists fcw_members_email_idx on public.fcw_members(email);

create table if not exists public.fcw_pages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  title text not null,
  url text,
  image_path text,      -- object in storage bucket fcw-shots
  image_url text,       -- or an external screenshot url
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists fcw_pages_client_idx on public.fcw_pages(client_id);

create table if not exists public.fcw_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  page_id uuid references public.fcw_pages(id) on delete set null,
  x numeric, y numeric,                       -- pin position in % of the screenshot
  title text not null,
  details text,
  category text not null default 'Content',
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'draft' check (status in ('draft','submitted','in_progress','review','done','declined')),
  created_by uuid not null default auth.uid(),
  created_by_email text default lower(auth.jwt()->>'email'),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fcw_requests_client_idx on public.fcw_requests(client_id);
create index if not exists fcw_requests_page_idx on public.fcw_requests(page_id);

create table if not exists public.fcw_messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  request_id uuid references public.fcw_requests(id) on delete cascade,
  sender_id uuid not null default auth.uid(),
  sender_email text default lower(auth.jwt()->>'email'),
  from_fcw boolean not null default false,
  body text not null check (length(body) between 1 and 8000),
  created_at timestamptz not null default now()
);
create index if not exists fcw_messages_client_idx on public.fcw_messages(client_id, created_at);
create index if not exists fcw_messages_request_idx on public.fcw_messages(request_id);

create table if not exists public.fcw_tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  title text not null,
  details text,
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'todo' check (status in ('todo','doing','done')),
  created_by uuid not null default auth.uid(),
  created_by_email text default lower(auth.jwt()->>'email'),
  created_at timestamptz not null default now()
);
create index if not exists fcw_tasks_client_idx on public.fcw_tasks(client_id);

create table if not exists public.fcw_meetings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  topic text not null,
  agenda text,
  starts_at timestamptz not null,
  duration_min int not null default 30 check (duration_min between 10 and 240),
  status text not null default 'requested' check (status in ('requested','confirmed','declined','cancelled','done')),
  meeting_link text,
  created_by uuid not null default auth.uid(),
  created_by_email text default lower(auth.jwt()->>'email'),
  created_at timestamptz not null default now()
);
create index if not exists fcw_meetings_client_idx on public.fcw_meetings(client_id, starts_at);

-- ---------- helpers (private schema, not exposed over the API) ----------
create or replace function fcw_private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fcw_admins a where a.email = lower(auth.jwt()->>'email'));
$$;

create or replace function fcw_private.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fcw_members m
                 where m.client_id = cid and m.email = lower(auth.jwt()->>'email'));
$$;

create or replace function fcw_private.can_access(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select fcw_private.is_admin() or fcw_private.is_member(cid);
$$;

-- Client-safe status changes on requests: clients may only edit their own drafts or submit them.
create or replace function fcw_private.touch_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'submitted' and (old.status is distinct from 'submitted') then
    new.submitted_at := now();
  end if;
  return new;
end $$;
drop trigger if exists fcw_requests_touch on public.fcw_requests;
create trigger fcw_requests_touch before update on public.fcw_requests
for each row execute function fcw_private.touch_request();

-- Messages: from_fcw is set by the server, never trusted from the client
create or replace function fcw_private.stamp_message() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.from_fcw := fcw_private.is_admin();
  new.sender_id := auth.uid();
  new.sender_email := lower(auth.jwt()->>'email');
  return new;
end $$;
drop trigger if exists fcw_messages_stamp on public.fcw_messages;
create trigger fcw_messages_stamp before insert on public.fcw_messages
for each row execute function fcw_private.stamp_message();

revoke all on all functions in schema fcw_private from public, anon;
grant execute on all functions in schema fcw_private to authenticated;

-- ---------- RLS ----------
alter table public.fcw_admins   enable row level security;
alter table public.fcw_clients  enable row level security;
alter table public.fcw_members  enable row level security;
alter table public.fcw_pages    enable row level security;
alter table public.fcw_requests enable row level security;
alter table public.fcw_messages enable row level security;
alter table public.fcw_tasks    enable row level security;
alter table public.fcw_meetings enable row level security;

-- admins
create policy fcw_admins_read on public.fcw_admins for select to authenticated
  using ((select fcw_private.is_admin()) or email = lower(auth.jwt()->>'email'));
create policy fcw_admins_write on public.fcw_admins for all to authenticated
  using ((select fcw_private.is_admin())) with check ((select fcw_private.is_admin()));

-- clients
create policy fcw_clients_read on public.fcw_clients for select to authenticated
  using (fcw_private.can_access(id));
create policy fcw_clients_admin on public.fcw_clients for all to authenticated
  using ((select fcw_private.is_admin())) with check ((select fcw_private.is_admin()));

-- members
create policy fcw_members_read on public.fcw_members for select to authenticated
  using (fcw_private.can_access(client_id));
create policy fcw_members_admin on public.fcw_members for all to authenticated
  using ((select fcw_private.is_admin())) with check ((select fcw_private.is_admin()));

-- pages: anyone on the account can read & add; creator or admin can change/delete
create policy fcw_pages_read on public.fcw_pages for select to authenticated
  using (fcw_private.can_access(client_id));
create policy fcw_pages_insert on public.fcw_pages for insert to authenticated
  with check (fcw_private.can_access(client_id));
create policy fcw_pages_update on public.fcw_pages for update to authenticated
  using ((select fcw_private.is_admin()) or created_by = (select auth.uid()))
  with check (fcw_private.can_access(client_id));
create policy fcw_pages_delete on public.fcw_pages for delete to authenticated
  using ((select fcw_private.is_admin()) or created_by = (select auth.uid()));

-- requests
create policy fcw_requests_read on public.fcw_requests for select to authenticated
  using (fcw_private.can_access(client_id));
create policy fcw_requests_insert on public.fcw_requests for insert to authenticated
  with check (fcw_private.can_access(client_id) and created_by = (select auth.uid())
              and ((select fcw_private.is_admin()) or status in ('draft','submitted')));
create policy fcw_requests_admin_update on public.fcw_requests for update to authenticated
  using ((select fcw_private.is_admin())) with check ((select fcw_private.is_admin()));
create policy fcw_requests_client_update on public.fcw_requests for update to authenticated
  using (created_by = (select auth.uid()) and status in ('draft','submitted') and fcw_private.is_member(client_id))
  with check (created_by = (select auth.uid()) and status in ('draft','submitted') and fcw_private.is_member(client_id));
create policy fcw_requests_delete on public.fcw_requests for delete to authenticated
  using ((select fcw_private.is_admin()) or (created_by = (select auth.uid()) and status = 'draft'));

-- messages
create policy fcw_messages_read on public.fcw_messages for select to authenticated
  using (fcw_private.can_access(client_id));
create policy fcw_messages_insert on public.fcw_messages for insert to authenticated
  with check (fcw_private.can_access(client_id));
create policy fcw_messages_delete on public.fcw_messages for delete to authenticated
  using ((select fcw_private.is_admin()));

-- tasks
create policy fcw_tasks_read on public.fcw_tasks for select to authenticated
  using (fcw_private.can_access(client_id));
create policy fcw_tasks_insert on public.fcw_tasks for insert to authenticated
  with check (fcw_private.can_access(client_id) and created_by = (select auth.uid()));
create policy fcw_tasks_update on public.fcw_tasks for update to authenticated
  using ((select fcw_private.is_admin()) or (created_by = (select auth.uid()) and fcw_private.is_member(client_id)))
  with check ((select fcw_private.is_admin()) or (created_by = (select auth.uid()) and fcw_private.is_member(client_id)));
create policy fcw_tasks_delete on public.fcw_tasks for delete to authenticated
  using ((select fcw_private.is_admin()) or created_by = (select auth.uid()));

-- meetings
create policy fcw_meetings_read on public.fcw_meetings for select to authenticated
  using (fcw_private.can_access(client_id));
create policy fcw_meetings_insert on public.fcw_meetings for insert to authenticated
  with check (fcw_private.can_access(client_id) and created_by = (select auth.uid())
              and ((select fcw_private.is_admin()) or status = 'requested'));
create policy fcw_meetings_admin_update on public.fcw_meetings for update to authenticated
  using ((select fcw_private.is_admin())) with check ((select fcw_private.is_admin()));
create policy fcw_meetings_client_update on public.fcw_meetings for update to authenticated
  using (created_by = (select auth.uid()) and status = 'requested' and fcw_private.is_member(client_id))
  with check (created_by = (select auth.uid()) and status in ('requested','cancelled') and fcw_private.is_member(client_id));

grant select, insert, update, delete on
  public.fcw_admins, public.fcw_clients, public.fcw_members, public.fcw_pages,
  public.fcw_requests, public.fcw_messages, public.fcw_tasks, public.fcw_meetings
  to authenticated;
revoke all on
  public.fcw_admins, public.fcw_clients, public.fcw_members, public.fcw_pages,
  public.fcw_requests, public.fcw_messages, public.fcw_tasks, public.fcw_meetings
  from anon;

-- ---------- storage for page screenshots ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fcw-shots', 'fcw-shots', false, 15728640, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

create policy fcw_shots_read on storage.objects for select to authenticated
  using (bucket_id = 'fcw-shots' and fcw_private.can_access(((storage.foldername(name))[1])::uuid));
create policy fcw_shots_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'fcw-shots' and fcw_private.can_access(((storage.foldername(name))[1])::uuid));
create policy fcw_shots_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fcw-shots' and (fcw_private.is_admin() or owner_id = (select auth.uid())::text));

-- ---------- realtime ----------
alter publication supabase_realtime add table public.fcw_messages, public.fcw_requests, public.fcw_tasks, public.fcw_meetings;

-- ---------- first admin ----------
insert into public.fcw_admins(email) values ('isalmanwali@gmail.com') on conflict do nothing;
