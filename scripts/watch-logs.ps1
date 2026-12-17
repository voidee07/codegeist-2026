# Live-ish Forge log view: refreshes every 10 s (forge logs has no follow mode).
# Usage: .\scripts\watch-logs.ps1 [-Environment development] [-Since 15m]
param([string]$Environment = 'development', [string]$Since = '15m', [int]$Every = 10)
$env:ATL_FORGE_ATTRIBUTION_SKILL_NAME = 'forge-app-builder'
while ($true) {
  $lines = forge logs -e $Environment --since $Since -n 60 2>&1
  Clear-Host
  Write-Host "Change Ripple logs ($Environment, last $Since) - refreshed $(Get-Date -Format T). Ctrl+C to stop." -ForegroundColor Cyan
  $lines | ForEach-Object {
    $text = "$_"
    if ($text -match 'ERROR|error status') { Write-Host $text -ForegroundColor Red }
    elseif ($text -match '\[(analyze|review-analyze|badge|release-gate|revision-tasks|owner-skip|reconcile|add-equipment|load-demo-plant|panel-decision|change-edited|page-marker)\]') { Write-Host $text -ForegroundColor Green }
    else { Write-Host $text }
  }
  Start-Sleep -Seconds $Every
}
