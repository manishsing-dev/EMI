# Customer permission audit

The source manifest declares internet, network state, boot completion, notifications, camera, vibration and foreground coarse/fine location. Camera hardware is optional. Scanner denial has a manual invitation fallback. Notification delivery requires OS permission where applicable. Boot reception does not prove successful check-in. Admin and job binding permissions protect Android components. Device admin XML declares force-lock but no wipe policy. Runtime denial, permanent denial and settings recovery need handset verification.

Location requires an explicit preview in Support. Denied permission leaves EMI features accessible. No background location is declared. See [privacy report](DEVICE_PRIVACY_REPORT.md).
