# Physical verification

ADB listed only emulator-5554. No physical tests passed or failed. Two designated customers and handsets are still needed for camera redemption, cross-account isolation, offline recovery, restart, check-in, push, consent, restoration and permanent release. Do not use customer production devices.

The API 37 emulator installed both updated APKs and opened sign-in. PortalSmokeRunner passed with a fake HTTP transport, an in-memory session store and real Android JSON parsing. It exercised invalid UUID rejection, invitation redemption, statement lookup, EMI calculation, session restoration and sign-out. Denied location returned no fix and unavailable notifications prevented local alarm start. It did not log into production, scan through a camera, reboot a device or test GPS, audio playback or real push.
