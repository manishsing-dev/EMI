-- Add covering indexes for Family Guard foreign keys without changing RLS.
create index if not exists fg_device_tokens_family_device_idx
  on fg_private.fg_device_tokens (family_id, device_id);
create index if not exists fg_invitations_family_member_idx
  on fg_private.fg_invitations (family_id, member_id);
create index if not exists fg_policies_family_device_idx
  on public.fg_policies (family_id, device_id);
create index if not exists fg_safe_zones_family_idx
  on public.fg_safe_zones (family_id);
create index if not exists fg_schedule_profiles_family_idx
  on public.fg_schedule_profiles (family_id);
create index if not exists fg_sos_events_family_member_idx
  on public.fg_sos_events (family_id, member_id);
create index if not exists fg_time_requests_family_device_idx
  on public.fg_time_requests (family_id, device_id);
create index if not exists fg_time_requests_family_member_idx
  on public.fg_time_requests (family_id, member_id);
create index if not exists fg_trusted_contacts_family_idx
  on public.fg_trusted_contacts (family_id);
create index if not exists fg_web_safety_rules_family_idx
  on public.fg_web_safety_rules (family_id);
