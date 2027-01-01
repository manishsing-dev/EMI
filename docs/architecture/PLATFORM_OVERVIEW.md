# Platform company overview

The existing platform overview and company-directory RPCs are treated as one
read snapshot. The screen is keyed to the current hosted client, reviewer
revision, page cursor and refresh. Previous results are hidden immediately
during a new request; aborted or obsolete reads cannot repopulate the screen.
Only the eight documented nonnegative safe-integer metrics and the bounded
50-row UUID-ordered company projection are rendered. Missing or malformed
values and denied reads are unavailable, not zero; an empty validated directory
is a separate state. Previous/first/next and explicit refresh reset the editor
context. The existing company management forms are separated into a reusable
component without adding commands, permissions or privileged endpoints.

The platform reviewer plus MFA checks remain wholly server-enforced. Local
tests use synthetic and disposable SQL fixtures; the browser deliberately
allows only the two existing read RPCs. No real organization, allocation,
device or production data is modified.
