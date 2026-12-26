-- Fix permission denied (42501) on SECURITY INVOKER public wrappers calling
-- emilock_private.device_report_command_state and emilock_private.device_report_location.
-- Without these grants, devices successfully poll commands (marking them DELIVERED)
-- but fail immediately when calling device_report_command_state(..., 'EXECUTING', ...),
-- aborting lock/unlock/ring/locate/wipe execution before any DPC action runs.
-- Both functions still enforce enrollment-token authentication internally via
-- emilock_private.assert_device_caller / verify_device_caller.

grant execute on function emilock_private.device_report_command_state(uuid, uuid, text, text, text)
  to anon, authenticated;

grant execute on function emilock_private.device_report_location(uuid, double precision, double precision, real, text, text)
  to anon, authenticated;
