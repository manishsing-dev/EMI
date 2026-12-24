# EMIGuard Customer App — R8 / ProGuard release rules
# Keep source line numbers for privacy-safe crash stack traces (no secrets logged).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Android framework entry points referenced from AndroidManifest.xml
-keep public class in.emiguard.portal.CustomerActivity { *; }
-keep public class in.emiguard.portal.GetProvisioningModeActivity { *; }
-keep public class in.emiguard.portal.AdminPolicyComplianceActivity { *; }
-keep public class in.emiguard.portal.EmiguardDeviceAdminReceiver { *; }
-keep public class in.emiguard.portal.StopRingReceiver { *; }
-keep public class in.emiguard.portal.SyncWakeService { *; }
-keep public class in.emiguard.portal.DeviceSyncJobService { *; }

# Keep BuildConfig and generated restriction flags readable
-keep class in.emiguard.portal.BuildConfig { *; }
-keep class in.emiguard.portal.EmiguardFeatureFlags { *; }

# Firebase Messaging & Play Services reflection
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
-keep class * extends com.google.firebase.messaging.FirebaseMessagingService { *; }

# ZXing QR encoder/decoder
-keep class com.google.zxing.** { *; }
-dontwarn com.google.zxing.**

# Remove verbose debug logs in release builds (does not affect Log.w/Log.e category tags)
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
