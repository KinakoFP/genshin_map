# Astrolabe : importe l'historique des voeux dans l'application ouverte.
#
#   voeux.ps1                  lit le cache du jeu (ouvre d'abord l'historique des voeux en jeu)
#   voeux.ps1 -PressePapiers   attend que tu copies le tableau de l'historique (clic, Ctrl+A, Ctrl+C)
#   voeux.ps1 -Jeu "D:\Jeux\Genshin Impact"   si le jeu n'est pas trouve tout seul
#
# Rien n'est telecharge ni envoye par ce script : il cherche le lien de
# l'historique sur ce PC et le depose a cote de lui, ou Astrolabe le prend et
# l'efface. Ce lien contient une cle temporaire : ne le partage pas.
# D'apres la methode du script de paimon.moe (MadeBaruna, licence MIT).
param([switch]$PressePapiers, [string]$Jeu)
$ErrorActionPreference = 'Stop'

function Fail($message) {
  Write-Host ''
  Write-Host $message -ForegroundColor Red
  exit 1
}

# Meme si le jeu tient le fichier ouvert.
function Read-Shared($path, $encoding) {
  $stream = New-Object IO.FileStream($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]'ReadWrite, Delete')
  try { (New-Object IO.StreamReader($stream, $encoding)).ReadToEnd() } finally { $stream.Dispose() }
}

# Les liens de l'historique dans un texte, le plus recent d'abord.
function Find-Links($text) {
  $found = @([regex]::Matches($text, 'https://[\x21\x23-\x26\x28-\x3b\x3d\x3f-\x5f\x61-\x7e]+') |
    ForEach-Object { $_.Value.Replace('&amp;', '&') } |
    Where-Object { $_ -match '[?&]authkey=' -and $_ -match 'gacha' })
  [array]::Reverse($found)
  @($found | Select-Object -Unique -First 6)
}

function Find-GameData {
  if ($Jeu) {
    foreach ($base in @($Jeu, (Join-Path $Jeu 'Genshin Impact game'))) {
      foreach ($sub in @('', 'GenshinImpact_Data', 'YuanShen_Data')) {
        $dir = if ($sub) { Join-Path $base $sub } else { $base }
        if (Test-Path -LiteralPath (Join-Path $dir 'webCaches')) { $dir }
      }
    }
    return
  }
  $china = [string][char]0x539f + [char]0x795e
  foreach ($name in @('Genshin Impact', $china)) {
    $log = Join-Path $env:USERPROFILE "AppData/LocalLow/miHoYo/$name/output_log.txt"
    if (-not (Test-Path -LiteralPath $log)) { continue }
    $m = [regex]::Match((Read-Shared $log ([Text.Encoding]::UTF8)), '[A-Za-z]:[/\\][^/\\\r\n][^\r\n]*?(GenshinImpact_Data|YuanShen_Data)')
    if ($m.Success) { $m.Value }
  }
}

function Find-CacheLinks {
  $dirs = @(Find-GameData)
  if (-not $dirs) {
    Fail "Jeu introuvable. Lance Genshin Impact, ouvre l'historique des voeux, puis relance cette commande (ou ajoute -Jeu `"dossier du jeu`")."
  }
  foreach ($dir in $dirs) {
    $caches = @(Get-ChildItem -Path (Join-Path $dir 'webCaches/*/Cache/Cache_Data/data_2'), (Join-Path $dir 'webCaches/Cache/Cache_Data/data_2') -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending)
    foreach ($cache in $caches) {
      $links = @(Find-Links (Read-Shared $cache.FullName ([Text.Encoding]::GetEncoding(28591))))
      if ($links) { return $links }
    }
  }
}

function Wait-ClipboardLinks {
  Write-Host "En jeu : ouvre l'historique des voeux, clique dans le tableau, puis Ctrl+A et Ctrl+C."
  Write-Host 'En attente de la copie... (Ctrl+C ici pour arreter)'
  Add-Type -AssemblyName System.Windows.Forms
  while ($true) {
    try {
      $html = [Windows.Forms.Clipboard]::GetText([Windows.Forms.TextDataFormat]::Html)
      $links = @(Find-Links ($html + "`n" + [Windows.Forms.Clipboard]::GetText()))
      if ($links) { return $links }
    } catch { } # Presse-papiers pris par une autre application : on reessaie.
    Start-Sleep -Milliseconds 800
  }
}

try {
  $links = @(if ($PressePapiers) { Wait-ClipboardLinks } else { Find-CacheLinks })
} catch {
  Fail "Lecture impossible : $($_.Exception.Message)"
}
if (-not $links) {
  Fail "Lien introuvable. Ouvre l'historique des voeux en jeu, attends qu'il s'affiche, puis relance cette commande."
}

# Depose en une fois : Astrolabe ne doit pas lire un fichier a moitie ecrit.
$target = Join-Path $PSScriptRoot 'voeux-lien.txt'
[IO.File]::WriteAllLines("$target.tmp", [string[]]$links)
Move-Item -LiteralPath "$target.tmp" -Destination $target -Force

for ($i = 0; $i -lt 40 -and (Test-Path -LiteralPath $target); $i++) { Start-Sleep -Milliseconds 250 }
if (Test-Path -LiteralPath $target) {
  Remove-Item -LiteralPath $target -Force
  Fail "Astrolabe n'a pas repondu : ouvre l'application, puis relance cette commande."
}
Write-Host "Lien trouve : l'import continue dans Astrolabe." -ForegroundColor Green
