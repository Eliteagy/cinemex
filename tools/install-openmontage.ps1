# Installs OpenMontage (OpenMontageInc/OpenMontage, AGPL-3.0) as a SEPARATE program for Cinemex's
# OpenMontage page. None of its code lives in this repo: it is cloned at a pinned, reviewed commit into
# %LOCALAPPDATA%\Cinemex\openmontage, and Cinemex only starts it and reads the files it writes.
# Safe to run again: it finishes what is missing and keeps existing projects.
param(
  [string]$Dir = (Join-Path $env:LOCALAPPDATA "Cinemex\openmontage"),
  [int]$MinFreeGB = 10
)
$ErrorActionPreference = "Stop"
$Repo = "https://github.com/OpenMontageInc/OpenMontage.git"
$Commit = "4daa0566053be270ee6109dee0b0c940bcce7301"

function Invoke-Step([string]$Name, [scriptblock]$Body) {
  Write-Output "==> $Name"
  $global:LASTEXITCODE = 0
  & $Body
  if ($LASTEXITCODE -ne 0) { throw "$Name falhou (codigo $LASTEXITCODE)" }
}

foreach ($tool in "git", "node", "npm.cmd") {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Falta o programa: $tool" }
}

$full = [IO.Path]::GetFullPath($Dir)
$drive = New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($full))
$free = [math]::Round($drive.AvailableFreeSpace / 1GB, 1)
if ($free -lt $MinFreeGB) { throw "Pouco espaco em $($drive.Name): $free GB livres, preciso de $MinFreeGB GB" }

New-Item -ItemType Directory -Force -Path $full | Out-Null
if (-not (Test-Path (Join-Path $full ".git"))) {
  Invoke-Step "Preparar pasta" { git init -q $full }
  Invoke-Step "Ligar ao OpenMontage" { git -C $full remote add origin $Repo }
}
$head = ""
if (Test-Path (Join-Path $full "AGENT_GUIDE.md")) { $head = (git -C $full rev-parse HEAD) }
if ($head -ne $Commit) {
  Invoke-Step "Descarregar OpenMontage" { git -C $full -c core.longpaths=true fetch -q --depth 1 origin $Commit }
  Invoke-Step "Abrir versao fixa" { git -C $full -c core.longpaths=true -c advice.detachedHead=false checkout -q $Commit }
}

$py = Join-Path $full ".venv\Scripts\python.exe"
if (-not (Test-Path $py)) {
  Invoke-Step "Criar ambiente Python 3.12" { py -3.12 -m venv (Join-Path $full ".venv") }
}
Invoke-Step "Instalar pacotes Python" { & $py -m pip install --disable-pip-version-check -q -r (Join-Path $full "requirements.txt") piper-tts }

# No package install scripts: Remotion's binaries come as ordinary optional packages.
Push-Location (Join-Path $full "remotion-composer")
try { Invoke-Step "Instalar Remotion" { npm.cmd ci --ignore-scripts --no-audit --no-fund --loglevel=error } }
finally { Pop-Location }

[IO.File]::WriteAllText((Join-Path $full ".cinemex-ready"), $Commit)
Write-Output "==> OpenMontage pronto em $full"
