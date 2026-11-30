[CmdletBinding()]
param(
  [string]$SourcePath,
  [string]$StagingDirectory,
  [string]$ReleaseTag = '2026.11.2'
)

$ErrorActionPreference = 'Stop'

$expectedReleaseTag = '2026.11.2'
$assetName = 'cloudflared-windows-amd64.exe'
$expectedSha256 = '555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113'
$releaseUrl = "https://github.com/cloudflare/cloudflared/releases/download/$expectedReleaseTag/$assetName"

function Write-StageLog {
  param([string]$Code, [string]$Detail)
  Write-Output ("{0} {1}" -f $Code, $Detail)
}

function Remove-IfPresent {
  param([string]$Path)
  if (Test-Path -LiteralPath $Path) {
    Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  }
}

function Stop-Stage {
  param([string]$Code, [int]$ExitCode, [string]$Detail, [string]$TargetPath, [string]$TempPath)
  Remove-IfPresent -Path $TempPath
  Remove-IfPresent -Path $TargetPath
  Write-StageLog -Code $Code -Detail $Detail
  exit $ExitCode
}

if ([string]::IsNullOrWhiteSpace($StagingDirectory)) {
  $repositoryRoot = Split-Path -Parent $PSScriptRoot
  $StagingDirectory = Join-Path $repositoryRoot 'work/teacher-host-build/resources'
}

$stagingRoot = [System.IO.Path]::GetFullPath($StagingDirectory)
$targetPath = Join-Path $stagingRoot $assetName
$tempPath = Join-Path $stagingRoot ('.' + $assetName + '.' + [guid]::NewGuid().ToString('N') + '.tmp')

try {
  New-Item -ItemType Directory -Path $stagingRoot -Force -ErrorAction Stop | Out-Null
}
catch {
  Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 2 -Detail ('stage=directory reason={0}' -f $_.Exception.Message) -TargetPath $targetPath -TempPath $tempPath
}

if ($ReleaseTag -ne $expectedReleaseTag) {
  Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 2 -Detail ("stage=release expected={0} actual={1}" -f $expectedReleaseTag, $ReleaseTag) -TargetPath $targetPath -TempPath $tempPath
}

try {
  if ([string]::IsNullOrWhiteSpace($SourcePath)) {
    Write-StageLog -Code 'STAGE_CLOUDFLARED_SOURCE' -Detail ("release={0} asset={1}" -f $expectedReleaseTag, $assetName)
    Invoke-WebRequest -Uri $releaseUrl -OutFile $tempPath -UseBasicParsing -TimeoutSec 300 -ErrorAction Stop
  }
  else {
    $sourceFullPath = [System.IO.Path]::GetFullPath($SourcePath)
    if (-not (Test-Path -LiteralPath $sourceFullPath -PathType Leaf)) {
      Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 2 -Detail 'stage=source reason=missing-file' -TargetPath $targetPath -TempPath $tempPath
    }
    Copy-Item -LiteralPath $sourceFullPath -Destination $tempPath -Force -ErrorAction Stop
  }
}
catch {
  Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 4 -Detail ('stage=acquire reason={0}' -f $_.Exception.Message) -TargetPath $targetPath -TempPath $tempPath
}

try {
  $actualSha256 = (Get-FileHash -LiteralPath $tempPath -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant()
}
catch {
  Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 5 -Detail ('stage=hash reason={0}' -f $_.Exception.Message) -TargetPath $targetPath -TempPath $tempPath
}

if ($actualSha256 -ne $expectedSha256) {
  Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 3 -Detail ("stage=hash release={0} expected={1} actual={2}" -f $expectedReleaseTag, $expectedSha256, $actualSha256) -TargetPath $targetPath -TempPath $tempPath
}

try {
  Remove-IfPresent -Path $targetPath
  Move-Item -LiteralPath $tempPath -Destination $targetPath -Force -ErrorAction Stop
  $stagedSha256 = (Get-FileHash -LiteralPath $targetPath -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant()
  if ($stagedSha256 -ne $expectedSha256) {
    Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 5 -Detail ("stage=readback expected={0} actual={1}" -f $expectedSha256, $stagedSha256) -TargetPath $targetPath -TempPath $tempPath
  }
  $stagedBytes = (Get-Item -LiteralPath $targetPath -ErrorAction Stop).Length
}
catch {
  Stop-Stage -Code 'INSTALL_ASSET_VERIFY_FAILED' -ExitCode 5 -Detail ('stage=publish reason={0}' -f $_.Exception.Message) -TargetPath $targetPath -TempPath $tempPath
}

Write-StageLog -Code 'STAGE_CLOUDFLARED_OK' -Detail ("release={0} asset={1} sha256={2} bytes={3} path={4}" -f $expectedReleaseTag, $assetName, $stagedSha256, $stagedBytes, $targetPath)
exit 0
