-- Case-level read-only diagnostics. No membership changes or access to personal records.
alter table corporate_private.support_cases
  add column diagnostic_actor uuid references auth.users(id),
  add column diagnostic_approved boolean not null default false, add column diagnostic_until timestamptz;

create function public.corporate_case_diagnostics(p_company uuid,p_case uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ticket corporate_private.support_cases%rowtype;
  note text;
  scope text;
  result jsonb := '{}'::jsonb;
  deadline timestamptz;
begin
  if p_action in ('grant','revoke') and corporate_private.has_company_permission(p_company,'support.manage') then
    scope := 'company';
  elsif p_action in ('request','read') and corporate_private.is_platform_reviewer() then
    scope := 'platform';
  else
    raise exception 'Support action denied' using errcode='42501';
  end if;
  select * into ticket from corporate_private.support_cases
    where company_id=p_company and id=p_case and state='open' for update;
  if not found or not exists(select from corporate_private.companies where company_id=p_company and state='active')
    then raise exception 'Open support case required' using errcode='42501'; end if;
  if p_action='request' then
    if ticket.diagnostic_actor is not null and ticket.diagnostic_until>clock_timestamp() then
      raise exception 'Diagnostics already requested' using errcode='42501';
    end if;
    update corporate_private.support_cases set diagnostic_actor=auth.uid(),diagnostic_approved=false,diagnostic_until=clock_timestamp()+interval '1 hour'
      where company_id=p_company and id=p_case;
    note := 'Requested 15 minutes of access to aggregate fleet counts. Request valid for one hour.';

  elsif p_action='grant' then
    if ticket.diagnostic_actor is null or ticket.diagnostic_actor=auth.uid() or ticket.diagnostic_approved
      or ticket.diagnostic_until is null or ticket.diagnostic_until<=clock_timestamp() then
      raise exception 'Pending support request required' using errcode='42501';
    end if;
    deadline := clock_timestamp()+interval '15 minutes';
    update corporate_private.support_cases set diagnostic_approved=true,diagnostic_until=deadline
      where company_id=p_company and id=p_case;
    note := 'Approved aggregate diagnostics until ' || deadline::text;
  elsif p_action='revoke' then
    update corporate_private.support_cases set diagnostic_actor=null,diagnostic_approved=false,diagnostic_until=null
      where company_id=p_company and id=p_case;
    note := 'Closed diagnostic access.';
  else
    if ticket.diagnostic_actor is distinct from auth.uid() or not ticket.diagnostic_approved
      or ticket.diagnostic_until is null or ticket.diagnostic_until<=clock_timestamp() then
      raise exception 'Current diagnostic approval required' using errcode='42501';
    end if;
    result := jsonb_build_object(
      'assets',(select count(*) from public.corporate_assets where company_id=p_company),
      'assigned',(select count(*) from public.corporate_asset_assignments where company_id=p_company and returned_at is null),
      'expired',(select count(*) from corporate_private.device_identities where company_id=p_company and revoked_at is null and expires_at<=now()),
      'until',ticket.diagnostic_until);
    note := 'Viewed aggregate fleet diagnostics.';
  end if;
  update corporate_private.support_cases set updated_at=clock_timestamp() where company_id=p_company and id=p_case;
  insert into corporate_private.support_case_messages(company_id,case_id,actor_id,author_scope,body,sent_at)
    values(p_company,p_case,auth.uid(),scope,note,clock_timestamp());
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
    values(p_company,auth.uid(),p_case,'support.diagnostics.' || p_action);
  return result;
end $$;
revoke all on function public.corporate_case_diagnostics(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.corporate_case_diagnostics(uuid,uuid,text) to authenticated;

