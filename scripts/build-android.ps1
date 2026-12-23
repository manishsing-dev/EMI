param(
    [ValidateSet("debug", "release")]
    [string]$Mode = "debug"
)

$ErrorActionPreference = "Stop"

# Reproducible EMIGuard Android Build Script (Windows PowerShell)
# Signing credentials MUST be provided via environment variables for release builds.

$RootDir = Split-Path -Parent $PSScriptRoot
$AppDir = Join-Path $RootDir "android-app"
$OutDir = Join-Path $RootDir "dist-android"

if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
    throw "JDK 17+ is required but 'java' was not found in PATH."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Push-Location $AppDir
try {
    if ($Mode -eq "debug") {
        if (-not $env:EMIGUARD_ENABLE_REAL_RESTRICTIONS) {
            $env:EMIGUARD_ENABLE_REAL_RESTRICTIONS = "false"
        }
        .\gradlew.bat --no-daemon testDebugUnitTest assembleDebug lintDebug --stacktrace
        if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE. No APK was exported." }
        $Apk = Get-ChildItem "build\outputs\apk\debug\*.apk" | Select-Object -First 1
        $Dest = Join-Path $OutDir "EMIGuard-debug.apk"
        Copy-Item $Apk.FullName $Dest -Force
        (Get-FileHash $Dest -Algorithm SHA256).Hash | Out-File "$Dest.sha256" -Encoding ascii
        Write-Host "Built: $Dest"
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
        .\gradlew.bat --no-daemon testReleaseUnitTest assembleRelease bundleRelease lintRelease --stacktrace
        if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE. No APK was exported." }
        $Apk = Get-ChildItem "build\outputs\apk\release\*.apk" | Select-Object -First 1
        $Aab = Get-ChildItem "build\outputs\bundle\release\*.aab" | Select-Object -First 1
        $DestApk = Join-Path $OutDir "EMIGuard-release.apk"
        $DestAab = Join-Path $OutDir "EMIGuard-release.aab"
        Copy-Item $Apk.FullName $DestApk -Force
        Copy-Item $Aab.FullName $DestAab -Force
        (Get-FileHash $DestApk -Algorithm SHA256).Hash | Out-File "$DestApk.sha256" -Encoding ascii
        (Get-FileHash $DestAab -Algorithm SHA256).Hash | Out-File "$DestAab.sha256" -Encoding ascii
        Write-Host "Built: $DestApk and $DestAab"
    }
}
finally {
    Pop-Location
}
