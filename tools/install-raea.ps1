# Installs raea (shinyobjectz/raea, FSL-1.1) for Cinemex's Motion page: the official Windows installer,
# reviewed on 01/12/2026 and kept here unchanged (tools/raea-install.ps1), run WITHOUT its agent skills
# (they go to the Gui's skills package by hand). Puts raea in ~\.raea and its bin on the user PATH.
$env:RAEA_NO_SKILLS = "1"
& (Join-Path $PSScriptRoot "raea-install.ps1")
& (Join-Path $HOME ".raea\bin\raea.exe") --version
