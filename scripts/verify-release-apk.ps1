param(
    [Parameter(Mandatory = $true)]
    [string]$ApkPath,
    [string]$ExpectedPackage = "",
    [string]$ExpectedBuildType = "release"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $ApkPath)) {
    throw "APK not found: $ApkPath"
}

$AndroidHome = $env:ANDROID_HOME
if (-not $AndroidHome) {
    throw "ANDROID_HOME is not set; cannot locate apksigner or aapt2."
}

$BuildTools = Get-ChildItem (Join-Path $AndroidHome "build-tools") -Directory |
    Sort-Object Name -Descending |
    Select-Object -First 1
if (-not $BuildTools) {
    throw "No Android build-tools installed under $AndroidHome\build-tools."
}

$ApkSigner = Join-Path $BuildTools.FullName "apksigner.bat"
$Aapt2 = Join-Path $BuildTools.FullName "aapt2.exe"
if (-not (Test-Path $ApkSigner)) { throw "apksigner not found at $ApkSigner" }

# 1. Verify signature and extract certificate SHA-256 fingerprint
$VerifyOut = & $ApkSigner verify --print-certs --verbose $ApkPath 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "apksigner verification failed for ${ApkPath}:`n$VerifyOut"
}
$CertLine = ($VerifyOut | Select-String 'Signer[^:]*:\s*certificate SHA-256 digest:\s*([0-9a-fA-F]+)|Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]+)' | Select-Object -First 1)
$CertSha256 = if ($CertLine) {
    if ($CertLine.Matches[0].Groups[1].Success) { $CertLine.Matches[0].Groups[1].Value.ToLowerInvariant() }
    else { $CertLine.Matches[0].Groups[2].Value.ToLowerInvariant() }
} else { "UNKNOWN" }

# 2. Inspect manifest badging (package, version, debuggable)
$PackageName = ""
$VersionName = ""
$VersionCode = ""
$Debuggable = $false
if (Test-Path $Aapt2) {
    $Badging = & $Aapt2 dump badging $ApkPath 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "aapt2 dump badging failed for ${ApkPath}:`n$Badging"
    }
    $PkgLine = ($Badging | Select-String "^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'" | Select-Object -First 1)
    if ($PkgLine) {
        $PackageName = $PkgLine.Matches[0].Groups[1].Value
        $VersionCode = $PkgLine.Matches[0].Groups[2].Value
        $VersionName = $PkgLine.Matches[0].Groups[3].Value
    }
    if ($Badging | Select-String "application-debuggable") {
        $Debuggable = $true
    }
}

if ($ExpectedPackage -and $PackageName -ne $ExpectedPackage) {
    throw "Package mismatch: expected '$ExpectedPackage', got '$PackageName'."
}
if ($ExpectedBuildType -eq "release" -and $Debuggable) {
    throw "Security failure: release APK has android:debuggable=true."
}

# 3. Compute APK file SHA-256 (hex + Base64URL) and metadata
$FileInfo = Get-Item $ApkPath
$Digest = [System.Security.Cryptography.SHA256]::Create()
try {
    $Bytes = $Digest.ComputeHash([IO.File]::ReadAllBytes($FileInfo.FullName))
    $Sha256Hex = ([BitConverter]::ToString($Bytes)).Replace('-', '').ToLowerInvariant()
    $Sha256B64Url = [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
} finally {
    $Digest.Dispose()
}

$GitCommit = (git rev-parse --short HEAD 2>$null)
if (-not $GitCommit) { $GitCommit = "unknown" }

[PSCustomObject]@{
    FileName       = $FileInfo.Name
    SizeBytes      = $FileInfo.Length
    PackageName    = $PackageName
    VersionName    = $VersionName
    VersionCode    = $VersionCode
    BuildType      = $ExpectedBuildType
    Debuggable     = $Debuggable
    SignatureValid = $true
    CertSha256Hex  = $CertSha256
    ApkSha256Hex   = $Sha256Hex
    ApkSha256B64   = $Sha256B64Url
    GitCommit      = $GitCommit.Trim()
} | ConvertTo-Json
