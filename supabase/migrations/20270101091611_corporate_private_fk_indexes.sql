-- Add the nine missing leading-column foreign-key indexes identified in the
-- corporate_private catalog. No table data, constraints, policies, grants,
-- RPCs or existing indexes are changed. Apply through normal migration review
-- and a planned lock window; CREATE INDEX takes locks and adds write overhead.
create index corporate_recovery_assignment_fk_idx
  on corporate_private.enterprise_recovery_policies (assignment_id);
create index corporate_license_actor_fk_idx
  on corporate_private.license_changes (actor_id);
create index corporate_membership_directory_branch_fk_idx
  on corporate_private.memberships (company_id, directory_branch);
create index corporate_membership_directory_department_fk_idx
  on corporate_private.memberships (company_id, directory_department);
create index corporate_registration_actor_fk_idx
  on corporate_private.registration_acceptances (actor_id);
create index corporate_seat_request_allocation_fk_idx
  on corporate_private.seat_requests (allocation_id);
create index corporate_seat_request_requested_by_fk_idx
  on corporate_private.seat_requests (requested_by);
create index corporate_seat_request_reviewed_by_fk_idx
  on corporate_private.seat_requests (reviewed_by);
create index corporate_support_diagnostic_actor_fk_idx
  on corporate_private.support_cases (diagnostic_actor);
