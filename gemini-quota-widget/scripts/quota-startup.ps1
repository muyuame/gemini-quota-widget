param([switch]$Disable)
$ErrorActionPreference = 'Stop'
$quotaRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$quotaData = Join-Path $quotaRoot 'data'
$quotaTaskName = 'Antigravity Gemini Quota Widget'
if ($Disable) {
    & (Join-Path $PSScriptRoot 'uninstall-follow.ps1') -DataDir $quotaData
    Write-Output 'Automatic startup disabled. The widget can still be started manually.'
    exit 0
}
function Write-QuotaJson($file, $value) {
    [IO.File]::WriteAllText($file, ($value | ConvertTo-Json -Depth 6), [Text.UTF8Encoding]::new($false))
}
$quotaElectron = Join-Path $quotaData 'desktop-runtime\node_modules\electron\dist\electron.exe'
if (!(Test-Path -LiteralPath $quotaElectron)) {
    $quotaNode = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (!$quotaNode) { throw 'Node.js 24+ is required. Please install Node.js and try again.' }
    $env:GEMINI_WIDGET_HOME = $quotaData
    $env:WHALE_HOME = $quotaData
    & $quotaNode (Join-Path $PSScriptRoot 'install-desktop.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'Electron install failed. Check your network and try again.' }
}
if (!(Test-Path -LiteralPath $quotaData)) { New-Item -ItemType Directory -Path $quotaData | Out-Null }
if (!(Test-Path -LiteralPath (Join-Path $quotaData 'display-mode.json'))) {
    Write-QuotaJson (Join-Path $quotaData 'display-mode.json') @{version=1;mode='subscription'}
}
if (!(Test-Path -LiteralPath (Join-Path $quotaData 'ui-state.json'))) {
    Write-QuotaJson (Join-Path $quotaData 'ui-state.json') @{'dshw-account-view'='subscription'}
}
if (!(Test-Path -LiteralPath (Join-Path $quotaData '.dshw-size.json'))) {
    Write-QuotaJson (Join-Path $quotaData '.dshw-size.json') @{scale=1.2;sound=$true;vol=0.35;bubbleOn=$true;claudeBubbleOn=$true;turnCostOn=$true}
}
$quotaPause = Join-Path $quotaData 'pause-until-host-exit.json'
if (Test-Path -LiteralPath $quotaPause) { Remove-Item -LiteralPath $quotaPause -ErrorAction SilentlyContinue }
& (Join-Path $PSScriptRoot 'install-follow.ps1') -DataDir $quotaData
Write-Output 'Automatic follow startup enabled for the current Windows user.'
