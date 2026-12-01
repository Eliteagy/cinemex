# raea's installer for Windows, in PowerShell: irm https://raea.io/install.ps1 | iex
#
# Puts the raea engine (the `raea` CLI that renders, plays and checks compositions written in React and
# TypeScript) under ~\.raea, adds its bin folder to your PATH, and adds raea's agent skills to ~\.claude\skills so a
# coding agent (Claude Code, or anything that reads that folder) knows how to write and render with it. Run it again
# to update. Windows 10 or 11 on x86_64, or on ARM64 (a Snapdragon PC: raea's ARM64 build where the release has one,
# else its x86_64 build, which Windows on ARM runs emulated). Since 0.1.8 raea's bin carries what it needs from outside
# it (Microsoft's Visual C++ runtime, FFmpeg, uv); an older raea needs the Visual C++ Redistributable (x64), and this script says so
# when it's missing.
#
# $env:RAEA_VERSION = "0.1.0-canary.2" picks a release (by default the newest with a Windows build);
# RAEA_PREFIX moves ~\.raea; RAEA_NO_SKILLS=1 leaves the skills out; RAEA_DOWNLOAD serves the releases from
# somewhere else (a mirror, or a local folder to test).
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
function Say($m) { Write-Host "raea: $m" }
# throw, not exit: under `irm | iex` an exit would close the terminal it runs in
function Fail($m) { throw "raea: $m" }
# a URL, or a local folder (RAEA_DOWNLOAD pointed at one, to test a zip before it is published)
function Fetch($from, $to) { if ($from -match "^https?:") { Invoke-WebRequest $from -OutFile $to -UseBasicParsing } else { Copy-Item $from $to } }

$repo = "shinyobjectz/raea"
$prefix = if ($env:RAEA_PREFIX) { $env:RAEA_PREFIX } else { Join-Path $HOME ".raea" }
$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($arch -ne "AMD64" -and $arch -ne "ARM64") {
  Fail "raea runs on x86_64 or ARM64 Windows (this is $arch)."
}
# the builds to try, best first: on ARM64 its own (#82), then the x86_64 one, which Windows 11 on ARM runs emulated
$platforms = if ($arch -eq "ARM64") { @("windows-arm64", "windows-x86_64") } else { @("windows-x86_64") }

if ($env:RAEA_VERSION) {
  $tag = "v$($env:RAEA_VERSION)"
} else {
  # the newest release with a Windows build (a web-SHA pre-release has none, and a build can follow its release)
  $rel = Invoke-RestMethod "https://api.github.com/repos/$repo/releases?per_page=30" |
    ForEach-Object { $_ } | Where-Object { $_.tag_name -like "v*" -and ($_.assets.name -like "*-windows-x86_64.zip") } | Select-Object -First 1
  $tag = $rel.tag_name
  if (-not $tag) { Fail "couldn't find a release of $repo." }
}
$version = $tag.TrimStart("v")
$base = if ($env:RAEA_DOWNLOAD) { $env:RAEA_DOWNLOAD } else { "https://github.com/$repo/releases/download" }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("raea-" + [Guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  Say "downloading raea $version"
  $asset = $null
  foreach ($p in $platforms) {
    $try = "raea-$version-$p.zip"
    try { Fetch "$base/$tag/$try" (Join-Path $tmp $try); $asset = $try; break } catch { }
  }
  if (-not $asset) { Fail "couldn't download raea-$version-$($platforms[0]).zip from $base/$tag (has $tag a Windows build?)" }
  if ($arch -eq "ARM64" -and $asset -like "*-x86_64.zip") { Say "$tag has no ARM64 build, so this is the x86_64 one (Windows runs it emulated)" }
  $url = "$base/$tag/$asset"
  try { Fetch "$url.sha256" (Join-Path $tmp "$asset.sha256") } catch { Fail "couldn't download the checksum" }
  $want = ((Get-Content (Join-Path $tmp "$asset.sha256") -Raw).Trim() -split '\s+')[0].ToLower()
  $got = (Get-FileHash (Join-Path $tmp $asset) -Algorithm SHA256).Hash.ToLower()
  if ($want -ne $got) { Fail "the download's checksum doesn't match." }
  Expand-Archive (Join-Path $tmp $asset) -DestinationPath $tmp -Force

  # replace the old install whole (a release's files go together)
  New-Item -ItemType Directory -Force -Path $prefix | Out-Null
  foreach ($d in "bin", "share") { $p = Join-Path $prefix $d; if (Test-Path $p) { Remove-Item $p -Recurse -Force } }
  Move-Item (Join-Path $tmp "raea\bin") $prefix
  Move-Item (Join-Path $tmp "raea\share") $prefix
  Copy-Item (Join-Path $tmp "raea\README.txt") $prefix -Force
} finally {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
$bin = Join-Path $prefix "bin"
$user = [Environment]::GetEnvironmentVariable("Path", "User")
if (-not (($user -split ";") -contains $bin)) {
  [Environment]::SetEnvironmentVariable("Path", (@($bin) + ($user -split ";" | Where-Object { $_ })) -join ";", "User")
  $added = $true
}
$env:Path = "$bin;$env:Path"
Say "installed raea $version in $prefix"

# the C runtime's DLLs: in raea's bin since 0.1.8 (Microsoft's app-local deployment), else from the VC++
# redistributable in System32
$sys = Join-Path $env:SystemRoot "System32"
$crt = "vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll" | Where-Object { -not (Test-Path (Join-Path $bin $_)) -and -not (Test-Path (Join-Path $sys $_)) }
if ($crt) {
  Say "raea needs the Microsoft Visual C++ Redistributable (x64), which isn't installed ($($crt -join ', ') missing). Get it from"
  Say "  https://aka.ms/vs/17/release/vc_redist.x64.exe   (or: winget install Microsoft.VCRedist.2015+.x64)"
}

if (-not $env:RAEA_NO_SKILLS) {
  $skills = Join-Path $HOME ".claude\skills"
  New-Item -ItemType Directory -Force -Path $skills | Out-Null
  foreach ($s in Get-ChildItem (Join-Path $prefix "share\raea\skills") -Directory) {
    $to = Join-Path $skills $s.Name
    if (Test-Path $to) { Remove-Item $to -Recurse -Force }
    Copy-Item $s.FullName $to -Recurse
  }
  # an older raea's raea-bevy (stamped `version:`): it's the raea skill's 3D guide now, 3d.md. Found first: Select-String
  # on a missing file is an error -ErrorAction doesn't quiet, and under "Stop" it ended a fresh install here, in red
  $old = Join-Path $skills "raea-bevy"
  $md = Join-Path $old "SKILL.md"
  if ((Test-Path $md) -and (Select-String -Quiet -Pattern "^version: " -Path $md)) { Remove-Item $old -Recurse -Force }
  Say "added the raea skill to $skills"
}
if ($added) { Say "added $bin to your PATH: open a new terminal to pick it up" }
Say "try it:  raea render your-composition.tsx -o out.mp4"
Say "agents: ask your coding agent to make something with raea; the skill tells it how."
