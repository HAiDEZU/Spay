-- SPay Tracker database schema
-- Run this entire file in Supabase Dashboard > SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.people (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null check (char_length(trim(name)) between 1 and 120),
  share_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id),
  unique (share_token)
);

create unique index if not exists people_owner_name_unique
  on public.people (owner_id, lower(name));

create table if not exists public.source_batches (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  type text not null check (type in ('screenshot', 'workbook')),
  file_name text not null,
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  imported_at timestamptz not null default now(),
  parser text,
  item_count integer not null default 0 check (item_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);

create table if not exists public.payment_items (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  person_id text not null,
  product_name text not null check (char_length(trim(product_name)) between 1 and 500),
  amount numeric(12, 2) not null check (amount >= 0),
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0 and amount_paid <= amount),
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  installment_term text,
  due_date date,
  notes text,
  source_batch_id text,
  source_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id),
  foreign key (owner_id, person_id) references public.people(owner_id, id) on delete cascade
);

create index if not exists payment_items_owner_person_month_idx
  on public.payment_items (owner_id, person_id, month);

alter table public.people enable row level security;
alter table public.source_batches enable row level security;
alter table public.payment_items enable row level security;

revoke all on public.people from anon;
revoke all on public.source_batches from anon;
revoke all on public.payment_items from anon;
grant select, insert, update, delete on public.people to authenticated;
grant select, insert, update, delete on public.source_batches to authenticated;
grant select, insert, update, delete on public.payment_items to authenticated;

drop policy if exists "Owners manage people" on public.people;
create policy "Owners manage people"
  on public.people for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Owners manage source batches" on public.source_batches;
create policy "Owners manage source batches"
  on public.source_batches for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Owners manage payment items" on public.payment_items;
create policy "Owners manage payment items"
  on public.payment_items for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists people_set_updated_at on public.people;
create trigger people_set_updated_at before update on public.people
for each row execute function public.set_updated_at();

drop trigger if exists source_batches_set_updated_at on public.source_batches;
create trigger source_batches_set_updated_at before update on public.source_batches
for each row execute function public.set_updated_at();

drop trigger if exists payment_items_set_updated_at on public.payment_items;
create trigger payment_items_set_updated_at before update on public.payment_items
for each row execute function public.set_updated_at();

create or replace function public.sync_tracker_snapshot(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_entry jsonb;
begin
  if v_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  for v_entry in select value from jsonb_array_elements(coalesce(p_payload->'people', '[]'::jsonb))
  loop
    insert into public.people (owner_id, id, name, share_token, created_at)
    values (
      v_owner,
      v_entry->>'id',
      trim(v_entry->>'name'),
      coalesce(nullif(v_entry->>'shareToken', '')::uuid, gen_random_uuid()),
      coalesce(nullif(v_entry->>'createdAt', '')::timestamptz, now())
    )
    on conflict (owner_id, id) do update set name = excluded.name;
  end loop;

  for v_entry in select value from jsonb_array_elements(coalesce(p_payload->'batches', '[]'::jsonb))
  loop
    insert into public.source_batches (owner_id, id, type, file_name, month, imported_at, parser, item_count)
    values (
      v_owner,
      v_entry->>'id',
      v_entry->>'type',
      v_entry->>'fileName',
      v_entry->>'month',
      coalesce(nullif(v_entry->>'importedAt', '')::timestamptz, now()),
      nullif(v_entry->>'parser', ''),
      coalesce((v_entry->>'itemCount')::integer, 0)
    )
    on conflict (owner_id, id) do update set
      type = excluded.type,
      file_name = excluded.file_name,
      month = excluded.month,
      imported_at = excluded.imported_at,
      parser = excluded.parser,
      item_count = excluded.item_count;
  end loop;

  for v_entry in select value from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb))
  loop
    insert into public.payment_items (
      owner_id, id, person_id, product_name, amount, amount_paid, month,
      installment_term, due_date, notes, source_batch_id, source_label, created_at
    )
    values (
      v_owner,
      v_entry->>'id',
      v_entry->>'personId',
      trim(v_entry->>'productName'),
      round((v_entry->>'amount')::numeric, 2),
      round(coalesce((v_entry->>'amountPaid')::numeric, 0), 2),
      v_entry->>'month',
      nullif(v_entry->>'installmentTerm', ''),
      nullif(v_entry->>'dueDate', '')::date,
      nullif(v_entry->>'notes', ''),
      nullif(v_entry->>'sourceBatchId', ''),
      nullif(v_entry->>'sourceLabel', ''),
      coalesce(nullif(v_entry->>'createdAt', '')::timestamptz, now())
    )
    on conflict (owner_id, id) do update set
      person_id = excluded.person_id,
      product_name = excluded.product_name,
      amount = excluded.amount,
      amount_paid = excluded.amount_paid,
      month = excluded.month,
      installment_term = excluded.installment_term,
      due_date = excluded.due_date,
      notes = excluded.notes,
      source_batch_id = excluded.source_batch_id,
      source_label = excluded.source_label;
  end loop;

  delete from public.payment_items item
  where item.owner_id = v_owner
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb)) entry
      where entry->>'id' = item.id
    );

  delete from public.source_batches batch
  where batch.owner_id = v_owner
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_payload->'batches', '[]'::jsonb)) entry
      where entry->>'id' = batch.id
    );

  delete from public.people person
  where person.owner_id = v_owner
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_payload->'people', '[]'::jsonb)) entry
      where entry->>'id' = person.id
    );
end;
$$;

create or replace function public.get_admin_tracker()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
begin
  if v_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'version', 1,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', person.id,
        'name', person.name,
        'shareToken', person.share_token,
        'createdAt', person.created_at
      ) order by person.created_at)
      from public.people person where person.owner_id = v_owner
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', item.id,
        'personId', item.person_id,
        'productName', item.product_name,
        'amount', item.amount,
        'amountPaid', item.amount_paid,
        'month', item.month,
        'installmentTerm', item.installment_term,
        'dueDate', item.due_date,
        'notes', item.notes,
        'sourceBatchId', item.source_batch_id,
        'sourceLabel', item.source_label,
        'createdAt', item.created_at
      ) order by item.created_at)
      from public.payment_items item where item.owner_id = v_owner
    ), '[]'::jsonb),
    'batches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', batch.id,
        'type', batch.type,
        'fileName', batch.file_name,
        'month', batch.month,
        'importedAt', batch.imported_at,
        'parser', batch.parser,
        'itemCount', batch.item_count
      ) order by batch.imported_at)
      from public.source_batches batch where batch.owner_id = v_owner
    ), '[]'::jsonb),
    'settings', jsonb_build_object('currency', 'PHP', 'geminiModel', 'gemini-3.8-flash'),
    'updatedAt', now()
  );
end;
$$;

create or replace function public.get_payee_tracker(p_share_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_person public.people%rowtype;
begin
  select * into v_person from public.people where share_token = p_share_token;
  if not found then return null; end if;

  return jsonb_build_object(
    'version', 1,
    'personName', v_person.name,
    'period', 'all',
    'sharedAt', coalesce((
      select max(item.updated_at) from public.payment_items item
      where item.owner_id = v_person.owner_id and item.person_id = v_person.id
    ), v_person.updated_at),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'productName', item.product_name,
        'amount', item.amount,
        'amountPaid', item.amount_paid,
        'month', item.month,
        'installmentTerm', item.installment_term,
        'dueDate', item.due_date
      ) order by item.month desc, item.created_at)
      from public.payment_items item
      where item.owner_id = v_person.owner_id and item.person_id = v_person.id
    ), '[]'::jsonb)
  );
end;
$$;

-- Broadcast only an invalidation event. Guests then refetch the sanitized RPC;
-- the private payment row itself is never sent over the public channel.
create or replace function public.notify_payee_tracker_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := coalesce(new.owner_id, old.owner_id);
  v_person_id text := coalesce(new.person_id, old.person_id);
  v_token uuid;
begin
  select share_token into v_token
  from public.people
  where owner_id = v_owner and id = v_person_id;

  if v_token is not null then
    begin
      perform realtime.send(
        jsonb_build_object('updatedAt', now()),
        'tracker_updated',
        'payee:' || v_token::text,
        false
      );
    exception when others then
      -- Database writes must still succeed if Realtime is temporarily unavailable.
      null;
    end;
  end if;
  return null;
end;
$$;

drop trigger if exists payment_items_notify_payee on public.payment_items;
create trigger payment_items_notify_payee
after insert or update or delete on public.payment_items
for each row execute function public.notify_payee_tracker_changed();

revoke execute on function public.sync_tracker_snapshot(jsonb) from public, anon;
revoke execute on function public.get_admin_tracker() from public, anon;
revoke execute on function public.get_payee_tracker(uuid) from public;
grant execute on function public.sync_tracker_snapshot(jsonb) to authenticated;
grant execute on function public.get_admin_tracker() to authenticated;
grant execute on function public.get_payee_tracker(uuid) to anon, authenticated;
