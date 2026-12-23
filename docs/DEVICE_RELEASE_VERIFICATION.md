# Release evidence

Local database tests passed for settled loans, payment reversal and authorized release acknowledgement after voiding. Migration 01400 limits the void exception to release. DeviceSyncJobService persists the command ID before owner removal, checks owner state before ACK and clears credentials on successful acknowledgement. Offline retry, duplicate requests on hardware, emergency access, credential retirement, post-release EMI and uninstall still require a managed handset. No live release was issued.

## Void release

The former Android gate rejected any nonzero balance even after a void. A local PGlite regression confirmed the original schedule remains positive. Migration 01700 adds a read-only device RPC checking the credential, device, agreement, delivered command, pending control, void, zero net payments and absent receipt. Wrong credentials, mismatched commands and already acknowledged releases fail. Android still requires owner mode, successful OS removal and a server ACK. If the RPC is absent the sync job retries without claiming success. Deployment awaits a verified restorable backup.

Confirmed release formerly cleared the same preference file used for customer sessions. Cleanup now removes management state together, preserves encrypted customer sign-in, and cancels scheduled sync jobs for the management component including push wake jobs. Unit tests cover the retained session and the narrowly scoped release exception. Verify offline retry, OS owner removal and uninstall on a designated handset before release.
