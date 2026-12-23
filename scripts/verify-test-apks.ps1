# Run only after successful customer and admin builds. Refuse stale exports.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $env:LOCALAPPDATA 'Android/Sdk/build-tools/36.0.0'
$report = @('# Android debug APK verification', '', 'These debug packages use the website backend. Supabase identifies it as production. Neither package is production signed.', '')
foreach ($spec in @(
    @{module='android-app'; id='in.emiguard.portal'; path='dist-android/EMIGuard-debug.apk'},
    @{module='android-admin'; id='in.emiguard.admin.dev'; path='dist-android/admin/debug/EMIGuard-Admin-debug.apk'}
)) {
    $module = Join-Path $root $spec.module
    $out = Join-Path $module 'build/outputs/apk/debug'
    $meta = Get-Content (Join-Path $out 'output-metadata.json') -Raw | ConvertFrom-Json
    if ($meta.variantName -ne 'debug' -or $meta.elements.Count -ne 1 -or $meta.applicationId -ne $spec.id) { throw 'Unexpected APK metadata' }
    $file = Get-Item -LiteralPath (Join-Path $root $spec.path)
    $apk = $file.FullName
    $binary = Get-Item -LiteralPath (Join-Path $out $meta.elements[0].outputFile)
    $inputs = @(Get-Item (Join-Path $module 'build.gradle')) + @(Get-ChildItem (Join-Path $module 'src/main') -Recurse -File)
    if ($inputs | Where-Object { $_.LastWriteTimeUtc -gt $binary.LastWriteTimeUtc }) { throw "Sources are newer than $apk" }
    $hash = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash
    if ((Get-FileHash -LiteralPath $binary.FullName -Algorithm SHA256).Hash -ne $hash) { throw 'Stale APK export' }
    $info = & (Join-Path $tools 'aapt.exe') dump badging $apk
    $version = $meta.elements[0].versionName
    $code = $meta.elements[0].versionCode
    if ($LASTEXITCODE -ne 0 -or !$info[0].StartsWith("package: name='$($spec.id)' versionCode='$code' versionName='$version'")) { throw 'Unexpected APK identity' }
    if ($info -match 'ACCESS_BACKGROUND_LOCATION') { throw 'Unexpected background location permission' }
    $signature = & (Join-Path $tools 'apksigner.bat') verify --verbose --print-certs $apk
    if ($LASTEXITCODE -ne 0 -or !($signature -match 'Verified using v2 scheme.*true')) { throw 'Signature verification failed' }
    $hex = $hash.ToLowerInvariant()
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $bytes = $sha.ComputeHash([IO.File]::ReadAllBytes($apk)) } finally { $sha.Dispose() }
    $url = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
    if ($url.Length -ne 43) { throw 'Invalid checksum' }
    [IO.File]::WriteAllText("$apk.sha256-base64url", $url)
    [IO.File]::WriteAllText("$apk.sha256", "$hex  $($file.Name)")
    $report += @("## $($file.Name)", '', "- $($spec.id) v$version ($code)", "- APK timestamp UTC $($binary.LastWriteTimeUtc.ToString('s'))", "- SHA-256 $hex", "- Base64URL $url")
    $report += $signature | Where-Object { $_ -match 'Verified using v2 scheme|certificate SHA-256 digest' } | ForEach-Object { "- $_" }
    $report += ''
}
[IO.File]::WriteAllLines((Join-Path $root 'docs/ANDROID_BUILD_REPORT.md'), [string[]]$report[0..($report.Count-2)])
$report
