# Собирает из src/ два готовых артефакта:
#   x-tweet-shot.user.js   — для Tampermonkey / Violentmonkey
#   extension\content.js   — код для MV3-расширения (html2canvas лежит рядом)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

$header = [IO.File]::ReadAllText((Join-Path $root 'src\header.user.js'))
$core   = [IO.File]::ReadAllText((Join-Path $root 'src\core.js'))

$user = Join-Path $root 'x-tweet-shot.user.js'
[IO.File]::WriteAllText($user, $header.TrimEnd() + "`r`n`r`n" + $core, $utf8)
Write-Host "[ok] $user"

$content = Join-Path $root 'extension\content.js'
[IO.File]::WriteAllText($content, $core, $utf8)
Write-Host "[ok] $content"
