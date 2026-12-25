insert into corporate_private.role_permissions(role,permission) values
  ('company_owner','support.manage'), ('company_admin','support.manage'), ('it_admin','support.manage');

create table corporate_private.support_cases (
  company_id uuid not null references corporate_private.companies(company_id),
  id uuid not null default gen_random_uuid(),
  created_by uuid not null references auth.users(id),
  subject text not null check (char_length(btrim(subject)) between 5 and 140),
  state text not null default 'open' check (state in ('open','resolved')),
  updated_at timestamptz not null default now(),
  primary key(company_id,id)
);
create index corporate_support_cases_actor_idx on corporate_private.support_cases(created_by);
create index corporate_support_cases_updated_idx on corporate_private.support_cases(updated_at desc);
create table corporate_private.support_case_messages (
  company_id uuid not null,
  case_id uuid not null,
  id uuid not null default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  author_scope text not null check (author_scope in ('company','platform')),
  body text not null check (char_length(btrim(body)) between 5 and 4000),
  sent_at timestamptz not null default now(),
  primary key(company_id,case_id,id),
  foreign key(company_id,case_id) references corporate_private.support_cases(company_id,id)
);
create index corporate_support_messages_actor_idx on corporate_private.support_case_messages(actor_id);
alter table corporate_private.support_cases enable row level security;
alter table corporate_private.support_case_messages enable row level security;
revoke all on corporate_private.support_cases,corporate_private.support_case_messages from public, anon, authenticated;

create function public.corporate_open_support_case(p_company uuid,p_subject text,p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  support_case uuid;
begin
  if not corporate_private.has_company_permission(p_company,'support.manage') then
    raise exception 'Company support permission required' using errcode = '42501';
  end if;
  insert into corporate_private.support_cases(company_id,created_by,subject)
  values (p_company,auth.uid(),btrim(p_subject)) returning id into support_case;
  insert into corporate_private.support_case_messages(company_id,case_id,actor_id,author_scope,body)
  values (p_company,support_case,auth.uid(),'company',btrim(p_body));
  return support_case;
end
$$;
revoke all on function public.corporate_open_support_case(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_open_support_case(uuid,text,text) to authenticated;

create function public.corporate_support_cases(p_company uuid default null,p_platform boolean default false)
returns table(company_id uuid,id uuid,subject text,state text,updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_platform is true then
    if not corporate_private.is_platform_reviewer() then raise exception 'Platform support required' using errcode = '42501'; end if;
  elsif not corporate_private.has_company_permission(p_company,'support.manage') then
    raise exception 'Company support permission required' using errcode = '42501';
  end if;
  return query select c.company_id,c.id,c.subject,c.state,c.updated_at
  from corporate_private.support_cases c where p_platform is true or c.company_id=p_company
  order by c.updated_at desc,c.id desc limit 50;
end
$$;
revoke all on function public.corporate_support_cases(uuid,boolean) from public, anon, authenticated;
grant execute on function public.corporate_support_cases(uuid,boolean) to authenticated;

create function public.corporate_support_messages(p_company uuid,p_case uuid,p_platform boolean default false)
returns table(author_scope text,body text,sent_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_platform is true then
    if not corporate_private.is_platform_reviewer() then raise exception 'Platform support required' using errcode = '42501'; end if;
  elsif not corporate_private.has_company_permission(p_company,'support.manage') then
    raise exception 'Company support permission required' using errcode = '42501';
  end if;
  return query select m.author_scope,m.body,m.sent_at
  from corporate_private.support_case_messages m where m.company_id=p_company and m.case_id=p_case
  order by m.sent_at desc,m.id desc limit 100;
end
$$;
revoke all on function public.corporate_support_messages(uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.corporate_support_messages(uuid,uuid,boolean) to authenticated;

create function public.corporate_reply_support_case(p_company uuid,p_case uuid,p_body text,p_platform boolean default false,p_resolve boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_platform is true then
    if not corporate_private.is_platform_reviewer() then raise exception 'Platform support required' using errcode = '42501'; end if;
  elsif not corporate_private.has_company_permission(p_company,'support.manage') then
    raise exception 'Company support permission required' using errcode = '42501';
  end if;
  update corporate_private.support_cases set updated_at=now(),state=case when p_resolve then 'resolved' else 'open' end
  where company_id=p_company and id=p_case and state='open';
  if not found then raise exception 'Open support case unavailable' using errcode = '22023'; end if;
  insert into corporate_private.support_case_messages(company_id,case_id,actor_id,author_scope,body)
  values (p_company,p_case,auth.uid(),case when p_platform then 'platform' else 'company' end,btrim(p_body));
  if p_resolve then
    insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
    values(p_company,auth.uid(),p_case,'support.resolved');
  end if;
end
$$;
revoke all on function public.corporate_reply_support_case(uuid,uuid,text,boolean,boolean) from public, anon, authenticated;
grant execute on function public.corporate_reply_support_case(uuid,uuid,text,boolean,boolean) to authenticated;
