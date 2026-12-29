# The installer on a real Windows: what it looks like, a first install, an update from inside the app, an uninstall.
# Both are the same app; -next says it is version 9.9.9.
param([string]$setup, [string]$next, [string]$version)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
New-Item -ItemType Directory -Force shots, feed\latest\download, feed\download\v9.9.9 | Out-Null
$dir = "$env:ProgramFiles\ShowcaseAI"; $exe = "$dir\ShowcaseAI.exe"; $state = "$env:LOCALAPPDATA\ShowcaseAI"
$key = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ShowcaseAI_is1'
function Check($ok, $what) { if (-not $ok) { throw "Not so: $what" }; Write-Host "ok: $what" }
function Ask($path, $method = 'GET') { try { Invoke-RestMethod "http://127.0.0.1:8877$path" -Method $method -Headers @{ 'x-showcase' = 'test-token' } -ContentType 'application/json' -Body $(if ($method -eq 'POST') { '{}' }) -TimeoutSec 10 } catch { $null } }
function Until($what, $seconds, $test) { for ($i = 0; $i -lt $seconds * 2; $i++) { if (& $test) { Write-Host "ok: $what"; return }; Start-Sleep -Milliseconds 500 }; Shot 'stuck'; Get-Content "$state\app.log" -ErrorAction SilentlyContinue; Ask '/api/state' | ConvertTo-Json -Depth 3 | Write-Host; throw "Never happened: $what" }
function Shot($name) {
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $p = New-Object Drawing.Bitmap $b.Width, $b.Height
  [Drawing.Graphics]::FromImage($p).CopyFromScreen(0, 0, 0, 0, $p.Size); $p.Save("$pwd\shots\$name.png")
}
function Wizard { Get-Process | Where-Object { $_.MainWindowTitle -eq 'ShowcaseAI Setup' } | Select-Object -First 1 }
$keys = New-Object -ComObject WScript.Shell
function Press($k) { $keys.AppActivate((Wizard).Id) | Out-Null; Start-Sleep -Milliseconds 400; $keys.SendKeys($k); Start-Sleep 1 }

# As a person does it: Install, and off with "Open ShowcaseAI" at the end.
$p = Start-Process (Resolve-Path $setup) -PassThru
Until 'the installer opens' 60 { Wizard }
Start-Sleep 2; Shot 'setup-1'; Press '%i'; Start-Sleep 2; Shot 'setup-2'
Until 'the files are in Program Files' 180 { (Test-Path $key) -and (Test-Path $exe) }
Start-Sleep 5; Shot 'setup-3'; Press ' '; Press '%f'
Check $p.WaitForExit(30000) 'the installer closes'
$reg = Get-ItemProperty $key
Check ($reg.InstallLocation.TrimEnd('\') -eq $dir) 'Windows knows where it is'
Check ($reg.DisplayVersion -eq $version) "Windows lists version $version"
Check (Test-Path "$env:ProgramData\Microsoft\Windows\Start Menu\Programs\ShowcaseAI.lnk") 'it is in the Start menu'
$lnk = "$env:PUBLIC\Desktop\ShowcaseAI.lnk"
Check (Test-Path $lnk) 'it is on the desktop'
Check (-not (Get-Process ShowcaseAI -ErrorAction SilentlyContinue)) 'it did not open, as asked'

# What only the old version has must be gone after the update. What the portable versions unpacked goes too.
Set-Content "$dir\app\server\old.mjs" x; New-Item -ItemType Directory -Force "$state\app-0123" | Out-Null
Copy-Item $next feed\download\v9.9.9\ShowcaseAI-Setup.exe
@{ version = '9.9.9'; size = (Get-Item $next).Length; sha256 = (Get-FileHash $next).Hash.ToLower() } | ConvertTo-Json | Set-Content feed\latest\download\update.json -Encoding ascii
Set-Content feed.mjs "import { createServer } from 'node:http'; import { createReadStream, existsSync } from 'node:fs'; createServer((q, r) => { const f = 'feed' + q.url; if (!existsSync(f)) { r.statusCode = 404; return r.end(); } createReadStream(f).pipe(r); }).listen(8123, '127.0.0.1');"
$feed = Start-Process node feed.mjs -PassThru -WindowStyle Hidden
Until 'the pretend GitHub answers' 30 { try { (Invoke-RestMethod http://127.0.0.1:8123/latest/download/update.json).version -eq '9.9.9' } catch { $false } }
$env:SHOWCASE_UPDATE_FEED = 'http://127.0.0.1:8123'; $env:SHOWCASE_TOKEN = 'test-token'; $env:PORT = '8877'
Start-Process $exe
Until 'the installed app finds the new version by itself' 60 { (Ask '/api/state').update.latest -eq '9.9.9' }
Start-Sleep 6; Shot 'update-1'
Check (-not (Test-Path "$state\app-0123")) 'what the portable version unpacked is gone'
$first = (Get-Process ShowcaseAI).Id
Write-Host "Responding before: $((Get-Process ShowcaseAI).Responding)"
Ask '/api/update' 'POST' | Out-Null
Until 'Windows starts the installer' 60 { (Ask '/api/state').update.state -eq 'restarting' -or -not (Get-Process -Id $first -ErrorAction SilentlyContinue) }
$since = Get-Date
Until 'the app closes for the update' 30 { -not (Get-Process -Id $first -ErrorAction SilentlyContinue) }
Write-Host "It took $([int]((Get-Date) - $since).TotalSeconds) s to close"
Get-Content "$state\hung.txt" -ErrorAction SilentlyContinue
Start-Sleep 2; Shot 'update-2'
Until 'it opens again as 9.9.9' 180 { (Ask '/api/state').update.version -eq '9.9.9' }
Start-Sleep 5; Shot 'update-3'
Check (-not (Test-Path "$dir\app\server\old.mjs")) 'nothing of the old version is left'
Check (Test-Path $lnk) 'it is still on the desktop'
Check ((Get-ItemProperty $key).DisplayVersion -eq '9.9.9') 'Windows lists 9.9.9'
Check ((Ask '/api/state').update.latest -eq '') 'there is nothing more to update'
Check (Test-Path "$env:USERPROFILE\Documents\ShowcaseAI\Projects") 'projects are in Documents'
$app = Get-Process ShowcaseAI; $app.CloseMainWindow() | Out-Null
Check $app.WaitForExit(20000) 'the app closes'
Stop-Process -Id $feed.Id

Start-Process "$dir\unins000.exe" '/SILENT /SUPPRESSMSGBOXES' -Wait
Until 'the uninstaller leaves nothing in Program Files' 60 { -not (Test-Path $dir) }
Check (-not (Test-Path $key)) 'Windows forgot it'
Check (Test-Path "$env:USERPROFILE\Documents\ShowcaseAI\Projects") 'projects stay'
