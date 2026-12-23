# Customer assistance and privacy

Support offers a local 30-second alarm and vibration using the current system volume. Playback requires app notifications and an enabled alert channel. Local starts are throttled for one minute per process. The stop action uses a private receiver. No admin can initiate this local alert through FCM.

Approximate or precise location requires the customer's permission and an explicit foreground preview. The app checks the elapsed age of the fix, discards it after 60 seconds or when the screen pauses, and never saves it. Choosing a recipient opens the Android share sheet with coordinates, time and accuracy. The external recipient can retain the message. The app cannot verify delivery. No location is uploaded to the shop. No previous shared coordinates are retained. There is no background location permission.

Network class, charging and battery appear locally. The existing enrolled heartbeat reports network type and battery percentage. The new private alert preference defaults off and stores only a digest and reminder day. Notification text omits financial details. Camera, microphone, contacts, files, and SMS are not used for assistance. Camera remains optional for QR entry.
