-- Private objects use shop UUID/customer UUID/generated file UUID.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('kyc-private','kyc-private',false,5242880,array['application/pdf','image/jpeg','image/png']);

create function public.can_access_kyc(object_name text) returns boolean
language sql stable security invoker set search_path='' as $$
 select object_name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](pdf|jpg|png)$'
 and exists (
   select 1 from public.customers c join public.members m on m.shop=c.shop
   where m.role='owner' and m.actor=(select auth.uid())
   and c.shop::text=split_part(object_name,'/',1)
   and c.id::text=split_part(object_name,'/',2)
 )
$$;
revoke execute on function public.can_access_kyc(text) from public,anon;
grant execute on function public.can_access_kyc(text) to authenticated;
create policy kyc_read on storage.objects for select to authenticated
using(bucket_id='kyc-private' and public.can_access_kyc(name));
create policy kyc_insert on storage.objects for insert to authenticated
with check(bucket_id='kyc-private' and public.can_access_kyc(name));

create table public.financial_documents(
 id uuid primary key default gen_random_uuid(),
 shop uuid not null references public.shops(id),
 kind text not null check(kind in ('agreement','receipt','reversal')),
 source_id uuid not null,
 payload jsonb not null,
 issued_at timestamptz not null default now(),
 unique(shop,kind,source_id)
);
alter table public.financial_documents enable row level security;
revoke all on public.financial_documents from public,anon,authenticated;
grant select on public.financial_documents to authenticated;
create policy read_documents on public.financial_documents for select to authenticated
using(shop in(select shop from public.members where role in ('owner','cashier')));

create function emilock_private.issue_document() returns trigger
language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; document_kind text;
begin
 if tg_table_name='agreements' then
   document_kind:='agreement';
   select jsonb_build_object('agreement',to_jsonb(new),'shop_name',s.name,'device',d.model,
     'terms_version','EMI-v1','allocation','Oldest unpaid installment first','late_fees','None',
     'schedule',(select jsonb_agg(jsonb_build_object('date',i.due,'paise',i.amount) order by i.seq)
       from public.installments i where i.loan=new.id))
   into snapshot from public.shops s join public.devices d on d.id=new.device where s.id=new.shop;
 else
   document_kind:=case when new.undo is null then 'receipt' else 'reversal' end;
   select jsonb_build_object('entry',to_jsonb(new),'shop_name',s.name,'customer',a.signer)
   into snapshot from public.shops s join public.agreements a on a.id=new.loan where s.id=new.shop;
 end if;
 insert into public.financial_documents(shop,kind,source_id,payload)
 values(new.shop,document_kind,new.id,snapshot);
 return null;
end $$;
revoke execute on function emilock_private.issue_document() from public,anon,authenticated;
-- PostgreSQL executes same-event triggers by name. This follows activate.
create trigger zz_issue_agreement after insert on public.agreements
for each row execute function emilock_private.issue_document();
create trigger zz_issue_receipt after insert on public.entries
for each row execute function emilock_private.issue_document();
