$ErrorActionPreference = 'Stop'
trap { Write-Host ("ERROR: " + $_.Exception.Message) -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
$JetsonUser = 'mays'
$JetsonIp = Read-Host 'Jetson IP address (example 192.168.1.42)'
if ([string]::IsNullOrWhiteSpace($JetsonIp)) { throw 'Jetson IP is required.' }
$SshTarget = "$JetsonUser@$JetsonIp"
$NgrokDomain = 'ivy-jackpot-sprang.ngrok-free.dev'
$TwinDir = $PSScriptRoot
$LogDir = Join-Path $env:TEMP 'orthoalign-run-dtwin'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Ngrok = (Get-Command ngrok.exe -ErrorAction SilentlyContinue).Source
if (-not $Ngrok) {
    $Ngrok = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Ngrok.Ngrok_*\ngrok.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $Ngrok) { throw 'ngrok.exe introuvable sur Windows.' }
$Npm = Get-Command npm -ErrorAction Stop
$Ssh = Get-Command ssh -ErrorAction Stop
Write-Host "Windows Node: $(node --version)"
if ([int](node -p "process.versions.node.split('.')[0]") -lt 20) { throw 'Node.js 20+ required.' }
$TunnelOut = Join-Path $LogDir 'ssh-out.log'
$TunnelErr = Join-Path $LogDir 'ssh-err.log'
try {
$Tunnel = Start-Process -FilePath $Ssh.Source -ArgumentList @('-N','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=15','-L','127.0.0.1:5000:127.0.0.1:5000','-L','127.0.0.1:8765:127.0.0.1:8765','-L','127.0.0.1:9090:127.0.0.1:9090','-L','127.0.0.1:8000:127.0.0.1:8000',$SshTarget) -PassThru -RedirectStandardOutput $TunnelOut -RedirectStandardError $TunnelErr
Start-Sleep -Seconds 2
if ($Tunnel.HasExited) { Get-Content $TunnelErr,$TunnelOut -ErrorAction SilentlyContinue; throw 'SSH tunnel failed. Check Jetson IP and SSH access.' }
$NgrokOut = Join-Path $LogDir 'ngrok-out.log'
$NgrokErr = Join-Path $LogDir 'ngrok-err.log'
$NgrokProcess = Start-Process -FilePath $Ngrok -ArgumentList @('http','http://127.0.0.1:8000',"--url=https://$NgrokDomain") -PassThru -RedirectStandardOutput $NgrokOut -RedirectStandardError $NgrokErr
$ready = $false
for ($i=0; $i -lt 20; $i++) { Start-Sleep 1; if ($NgrokProcess.HasExited) { break }; try { $null=Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:4040/api/tunnels'; $ready=$true; break } catch {} }
if (-not $ready) { Get-Content $NgrokErr,$NgrokOut -ErrorAction SilentlyContinue; throw 'ngrok did not start.' }
$env:VITE_P09_SERVER = 'http://127.0.0.1:5000'
$env:VITE_TELEMETRY_WS = 'ws://127.0.0.1:8765/ws'
$env:VITE_ROSBRIDGE_URL = 'ws://127.0.0.1:9090'
$env:VITE_USE_ROSBRIDGE = '1'
Set-Location $TwinDir
if (-not (Test-Path 'node_modules\vite\bin\vite.js')) { npm install }
Write-Host 'Twin on Windows: http://127.0.0.1:5173/'
Write-Host 'ngrok dashboard: http://127.0.0.1:4040'
Write-Host "Webhook: https://$NgrokDomain/api/webhook"
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
}
finally { foreach ($proc in @($NgrokProcess,$Tunnel)) { if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -ErrorAction SilentlyContinue } }; Read-Host 'Press Enter to close' }
