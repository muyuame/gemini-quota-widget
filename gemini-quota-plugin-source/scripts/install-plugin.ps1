param([string]$TargetDir)
$ErrorActionPreference = 'Stop'
$quotaSource = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$quotaPluginSrc = Join-Path $quotaSource 'plugins\gemini-quota-widget'
$quotaWidget = Join-Path ([IO.Directory]::GetParent($quotaSource).FullName) 'gemini-quota-widget'

foreach ($quotaRequired in @('scripts\start-quota.ps1', 'desktop\main.cjs', 'desktop\ui\account-view.js', 'assets\whale-widget.js', 'assets\gemini.png', 'runtime\antigravity-quota.mjs')) {
    if (!(Test-Path -LiteralPath (Join-Path $quotaWidget $quotaRequired) -PathType Leaf)) {
        throw "缺少挂件程序文件：$quotaRequired。请确保 gemini-quota-widget 与 gemini-quota-plugin-source 两个目录相邻。"
    }
}

$quotaNode = (Get-Command node.exe -ErrorAction Stop).Source
$quotaConfigHome = if ($env:ANTIGRAVITY_CONFIG_HOME) {
    $env:ANTIGRAVITY_CONFIG_HOME
} else {
    Join-Path $env:USERPROFILE '.gemini\config'
}
$quotaInstallDir = if ($TargetDir) {
    [IO.Path]::GetFullPath($TargetDir)
} else {
    Join-Path $quotaConfigHome 'plugins\gemini-quota-widget'
}

New-Item -ItemType Directory -Path $quotaInstallDir -Force | Out-Null
foreach ($sub in @('assets', 'hooks', 'runtime', 'skills')) {
    $srcSub = Join-Path $quotaPluginSrc $sub
    $dstSub = Join-Path $quotaInstallDir $sub
    if (Test-Path -LiteralPath $dstSub) { Remove-Item -LiteralPath $dstSub -Recurse -Force }
    if (Test-Path -LiteralPath $srcSub) { Copy-Item -LiteralPath $srcSub -Destination $dstSub -Recurse -Force }
}
foreach ($file in @('plugin.json', 'hooks.json', '.mcp.example.json')) {
    $srcFile = Join-Path $quotaPluginSrc $file
    if (Test-Path -LiteralPath $srcFile -PathType Leaf) {
        Copy-Item -LiteralPath $srcFile -Destination (Join-Path $quotaInstallDir $file) -Force
    }
}

$mcpEntry = (Join-Path $quotaInstallDir 'runtime\mcp.mjs').Replace('\', '/')
$mcpConfig = @{
    mcpServers = @{
        gemini_quota_widget = @{
            command = $quotaNode
            args = @($mcpEntry)
            env = @{
                GEMINI_QUOTA_WIDGET_ROOT = $quotaWidget
            }
        }
    }
}
[IO.File]::WriteAllText((Join-Path $quotaInstallDir 'mcp_config.json'), ($mcpConfig | ConvertTo-Json -Depth 8), [Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText((Join-Path $quotaInstallDir 'runtime\widget-root.json'), (@{ widgetRoot = $quotaWidget } | ConvertTo-Json -Depth 4), [Text.UTF8Encoding]::new($false))

Write-Output ("Plugin installed to: " + $quotaInstallDir)
Write-Output 'Open a new Antigravity chat or check Customizations -> Plugins to use Gemini Quota Widget.'
