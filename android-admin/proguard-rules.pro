# EMIGuard Admin App — R8 / ProGuard release rules
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

-keep public class in.emiguard.admin.MainActivity { *; }
-keep class in.emiguard.admin.BuildConfig { *; }

-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
