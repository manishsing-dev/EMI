param(
    [ValidateSet("debug", "release")]
    [string]$Mode = "debug"
)

$ErrorActionPreference = "Stop"

# Reproducible EMIGuard Android Customer Build Script (Windows PowerShell)
# Signing credentials MUST be provided via environment variables for release builds.

$RootDir = Split-Path -Parent $PSScriptRoot
$AppDir = Join-Path $RootDir "android-app"
$OutDir = Join-Path $RootDir "dist-android"

function Write-ProvisioningChecksum([string]$FilePath) {
    $Digest = [System.Security.Cryptography.SHA256]::Create()
    try {
        $Bytes = $Digest.ComputeHash([IO.File]::ReadAllBytes($FilePath))
        $Value = [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
        [IO.File]::WriteAllText("$FilePath.sha256-base64url", $Value, [Text.Encoding]::ASCII)
    } finally { $Digest.Dispose() }
}

if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
    throw "JDK 17+ is required but 'java' was not found in PATH."
}

# Lightweight secret-pattern guard before packaging
$ScanTargets = @("admin-web", "customer-web", "android-app\src", "android-admin\src", "scripts", "supabase\migrations")
foreach ($Rel in $ScanTargets) {
    $Target = Join-Path $RootDir $Rel
    if (Test-Path $Target) {
        $Hits = Get-ChildItem -Path $Target -Recurse -File |
            Where-Object { $_.Extension -match '\.(ts|tsx|js|mjs|kt|java|xml|sql|json|gradle|ps1|sh)$' -and $_.Name -notin @('build-android.ps1', 'build-android.sh', 'check-secrets.mjs', 'lint.mjs') } |
            Select-String -Pattern 'sb_secret_|service_role.*eyJ|[0-9]{8,12}:AA[A-Za-z0-9_-]{30,}'
        if ($Hits) {
            throw "Potential privileged secret pattern detected in $Rel. Aborting build."
        }
    }
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Push-Location $AppDir
try {
    if ($Mode -eq "debug") {
        if (-not $env:EMIGUARD_PROFILE) {
            $env:EMIGUARD_PROFILE = "production"
        }
        $ApkOutDir = "build\outputs\apk\debug"
        if (Test-Path $ApkOutDir) { Remove-Item "$ApkOutDir\*.apk" -Force -ErrorAction SilentlyContinue }
        .\gradlew.bat --no-daemon testDebugUnitTest assembleDebug lintDebug --stacktrace
        if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE. No APK was exported." }
        $Meta = Get-Content "$ApkOutDir\output-metadata.json" -Raw | ConvertFrom-Json
        if ($Meta.elements.Count -ne 1 -or $Meta.variantName -ne "debug") {
            throw "Unexpected APK output metadata for debug variant."
        }
        $ApkPath = Join-Path $ApkOutDir $Meta.elements[0].outputFile
        $Dest = Join-Path $OutDir "EMIGuard-debug.apk"
        Copy-Item $ApkPath $Dest -Force
        Write-ProvisioningChecksum $Dest
        $Hash = (Get-FileHash $Dest -Algorithm SHA256).Hash.ToLowerInvariant()
        "$Hash  EMIGuard-debug.apk" | Out-File "$Dest.sha256" -Encoding ascii -NoNewline
        Write-Host "Built: $Dest ($($Meta.applicationId) v$($Meta.elements[0].versionName) code $($Meta.elements[0].versionCode))"
        Write-Host "SHA-256: $Hash"
    }
    else {
        $Required = @(
            "EMIGUARD_KEYSTORE",
            "EMIGUARD_STORE_PASSWORD",
            "EMIGUARD_KEY_ALIAS",
            "EMIGUARD_KEY_PASSWORD",
            "EMIGUARD_BACKEND_URL",
            "EMIGUARD_PRODUCTION_ORIGIN",
            "EMIGUARD_PUBLISHABLE_KEY"
        )
        foreach ($Var in $Required) {
            if (-not [Environment]::GetEnvironmentVariable($Var)) {
                throw "Required release environment variable '$Var' is not set."
            }
        }
        $ApkOutDir = "build\outputs\apk\release"
        $BundleOutDir = "build\outputs\bundle\release"
        if (Test-Path $ApkOutDir) { Remove-Item "$ApkOutDir\*.apk" -Force -ErrorAction SilentlyContinue }
        if (Test-Path $BundleOutDir) { Remove-Item "$BundleOutDir\*.aab" -Force -ErrorAction SilentlyContinue }
        .\gradlew.bat --no-daemon testReleaseUnitTest assembleRelease bundleRelease lintRelease --stacktrace
        if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE. No release artifact was exported." }
        $Meta = Get-Content "$ApkOutDir\output-metadata.json" -Raw | ConvertFrom-Json
        if ($Meta.elements.Count -ne 1 -or $Meta.variantName -ne "release") {
            throw "Unexpected APK output metadata for release variant."
        }
        $ApkPath = Join-Path $ApkOutDir $Meta.elements[0].outputFile
        $Aab = Get-ChildItem "$BundleOutDir\*.aab" | Select-Object -First 1
        if (-not $Aab) { throw "Release AAB was not generated." }
        $DestApk = Join-Path $OutDir "EMIGuard-Customer-release.apk"
        $DestAab = Join-Path $OutDir "EMIGuard-Customer-release.aab"
        Copy-Item $ApkPath $DestApk -Force
        Write-ProvisioningChecksum $DestApk
        Copy-Item $Aab.FullName $DestAab -Force
        $ApkHash = (Get-FileHash $DestApk -Algorithm SHA256).Hash.ToLowerInvariant()
        $AabHash = (Get-FileHash $DestAab -Algorithm SHA256).Hash.ToLowerInvariant()
        "$ApkHash  EMIGuard-Customer-release.apk" | Out-File "$DestApk.sha256" -Encoding ascii -NoNewline
        "$AabHash  EMIGuard-Customer-release.aab" | Out-File "$DestAab.sha256" -Encoding ascii -NoNewline
        $VerifyScript = Join-Path $RootDir "scripts\verify-release-apk.ps1"
        if (Test-Path $VerifyScript) {
            & $VerifyScript -ApkPath $DestApk -ExpectedPackage "in.emiguard.portal" -ExpectedBuildType "release" |
                Out-File (Join-Path $OutDir "EMIGuard-Customer-release-verify.json") -Encoding utf8
        }
        Write-Host "Built and verified: $DestApk and $DestAab"
    }
}
finally {
    Pop-Location
}
