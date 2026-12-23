# Run from the repository root after Supabase CLI login. No secrets in arguments or output.
[CmdletBinding()]
param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$remote='--remote=zemqoiraiiuchmfukirf'
$cli=(Resolve-Path 'node_modules/.bin/supabase.cmd').Path
function Invoke-EmiStagingCli {
    param([string[]]$Arguments)
    $ErrorActionPreference = 'Continue'; $output = & $cli @Arguments 2>&1
    if ($LASTEXITCODE -ne 0) { throw "Supabase CLI failed for $($Arguments[0]) $($Arguments[1]). Check CLI login and project permissions." }
    return ($output -join [Environment]::NewLine)
}
$cfg=Get-Content 'android-app/google-services.json' -Raw | ConvertFrom-Json
if($cfg.project_info.project_id -ne 'emiguard-staging' -or $cfg.client.client_info.android_client_info.package_name -notcontains 'in.emiguard.portal'){throw 'Wrong Android configuration'}
$check=Invoke-EmiStagingCli @('db','query',$remote,'--read-only',"select to_regclass('emilock_private.push_jobs')::text as jobs")
if($check -notmatch 'push_jobs'){throw 'Missing push migration'}
if(!$env:GOOGLE_APPLICATION_CREDENTIALS){throw 'Set GOOGLE_APPLICATION_CREDENTIALS to the local staging sender JSON path'}
$account=Get-Content -LiteralPath $env:GOOGLE_APPLICATION_CREDENTIALS -Raw | ConvertFrom-Json
if($account.project_id -ne 'emiguard-staging' -or $account.client_email -ne 'emiguard-push@emiguard-staging.iam.gserviceaccount.com' -or $account.private_key -notmatch '^-----BEGIN PRIVATE KEY-----'){throw 'Expected the dedicated staging push sender credential'}
if(!$Apply){Write-Output 'Staging identity and database checks passed. No changes made.';return}
$output=Invoke-EmiStagingCli @('db','query',$remote,'--yes','--file','supabase/prepare-staging-push.sql')
if($output -notmatch 'emi_digest_([0-9a-f]{64})'){throw 'Could not verify Vault setup'}
$digest=$Matches[1]
$sender=@{client_email=$account.client_email;project_id=$account.project_id;private_key=$account.private_key} | ConvertTo-Json -Compress
$file=[System.IO.Path]::GetTempFileName()
try {
    $body="PUSH_DISPATCH_SHA256=$digest" + [Environment]::NewLine + "FIREBASE_SERVICE_ACCOUNT='$sender'"
    [System.IO.File]::WriteAllText($file,$body,[System.Text.UTF8Encoding]::new($false))
    $null=Invoke-EmiStagingCli @('secrets','set',$remote,'--env-file',$file)
}finally{
    Remove-Item -LiteralPath $file -Force
}
$null=Invoke-EmiStagingCli @('functions','deploy','push-dispatch',$remote,'--use-api','--no-verify-jwt')
$null=Invoke-EmiStagingCli @('functions','deploy','integration-health',$remote,'--use-api')
$null=Invoke-EmiStagingCli @('db','query',$remote,'--yes','--file','supabase/install-push-worker.sql')
$jobs=Invoke-EmiStagingCli @('db','query',$remote,'--read-only',"select jobname from cron.job where active and jobname='emiguard-push-drain'")
if($jobs -notmatch 'emiguard-push-drain'){throw 'Push schedule not active'}
Write-Output 'Worker installed. Check delivery and acknowledgement from an enrolled test phone.'
