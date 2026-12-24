"""Check the staging debug APK and the manifest consumed by its packager."""
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

build = Path(__file__).resolve().parents[1] / "android-app/build"
manifest, = (build / "intermediates/packaged_manifests/debug").rglob("AndroidManifest.xml")
apk, = (build / "outputs/apk/debug").glob("*.apk")
root = ElementTree.parse(manifest).getroot()
name = "{http://schemas.android.com/apk/res/android}name"
package = "in.safetyguard.companion.staging"
assert root.attrib["package"] == package
assert {x.attrib[name] for x in root.findall("uses-permission")} <= {
    "android.permission.INTERNET", package + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
}
assert [x.attrib[name] for x in root.findall("application/activity")] == ["in.emiguard.portal.GuardStageActivity"]
assert {x.attrib[name] for x in root.findall("application/receiver")} <= {"androidx.profileinstaller.ProfileInstallReceiver"}
assert not root.findall("application/service")
with ZipFile(apk) as archive:
    dex = b"".join(archive.read(x) for x in archive.namelist() if x.endswith(".dex"))
    assert b"xyynsnfibnyesekavpdt.supabase.co" in dex
    assert b"corporate_" in dex and b"device_snapshot" in dex
    for forbidden in (b"CustomerActivity;", b"EmiguardDeviceAdminReceiver;", b"DeviceRingManager;",
                      b"DeviceSyncJobService;", b"zemqoiraiiuchmfukirf", b"sb_publishable_compile_fixture"):
        assert forbidden not in dex, "Unexpected legacy or fixture configuration"
print("Staging package, launcher, permissions and DEX checks passed")

