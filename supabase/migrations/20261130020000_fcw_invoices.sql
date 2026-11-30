-- Invoices, payments and balances
create table if not exists public.fcw_invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  number text not null,
  title text not null,
  items jsonb not null default '[]'::jsonb,
  amount numeric(14,3) not null check (amount >= 0),
  currency text not null default 'OMR' check (currency in ('OMR','USD','GBP','EUR','AED','SAR')),
  issue_date date not null default current_date,
  due_date date,
  status text not null default 'sent' check (status in ('draft','sent','void')),
  pay_url text check (pay_url is null or pay_url ~* '^https://'),
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists fcw_invoices_client_idx on public.fcw_invoices(client_id, issue_date desc);

create table if not exists public.fcw_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.fcw_invoices(id) on delete cascade,
  client_id uuid not null references public.fcw_clients(id) on delete cascade,
  amount numeric(14,3) not null check (amount > 0),
  paid_on date not null default current_date,
  method text not null default 'PayPal',
  reference text,
  created_at timestamptz not null default now()
);
create index if not exists fcw_payments_invoice_idx on public.fcw_payments(invoice_id);
create index if not exists fcw_payments_client_idx on public.fcw_payments(client_id);

create or replace function fcw_private.payment_client() returns trigger
language plpgsql set search_path = '' as $$
begin
  select i.client_id into new.client_id from public.fcw_invoices i where i.id = new.invoice_id;
  return new;
end $$;
drop trigger if exists fcw_payments_client on public.fcw_payments;
create trigger fcw_payments_client before insert or update on public.fcw_payments
for each row execute function fcw_private.payment_client();
revoke all on function fcw_private.payment_client() from public, anon;

alter table public.fcw_invoices enable row level security;
alter table public.fcw_payments enable row level security;

create policy fcw_invoices_read on public.fcw_invoices for select to authenticated
  using ((select fcw_private.is_admin()) or (status <> 'draft' and fcw_private.is_member(client_id)));
create policy fcw_invoices_admin on public.fcw_invoices for all to authenticated
  using ((select fcw_private.is_admin())) with check ((select fcw_private.is_admin()));
create policy fcw_payments_read on public.fcw_payments for select to authenticated
  using (fcw_private.can_access(client_id));
create policy fcw_payments_admin on public.fcw_payments for all to authenticated
  using ((select fcw_private.is_admin())) with check ((select fcw_private.is_admin()));

grant select, insert, update, delete on public.fcw_invoices, public.fcw_payments to authenticated;
revoke all on public.fcw_invoices, public.fcw_payments from anon;
alter publication supabase_realtime add table public.fcw_invoices, public.fcw_payments;
