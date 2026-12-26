$ErrorActionPreference = 'Stop'
trap { Write-Host $_.Exception.Message -ForegroundColor Red; Read-Host 'Enter pour fermer'; exit 1 }
Set-Location $PSScriptRoot
$logs = Join-Path $env:TEMP 'orthoalign-workflow-sim'
New-Item -ItemType Directory -Force $logs | Out-Null
$backend = $null
$ngrokProcess = $null
try {
    $health = $null
    try { $health = Invoke-RestMethod 'http://127.0.0.1:15000/api/health' -TimeoutSec 2 } catch {}
    if ($health -and -not $health.synthetic) { throw 'Le port 15000 appartient à un autre backend.' }
    if (-not $health) {
        $backend = Start-Process wsl.exe -ArgumentList @('--cd','/home/sa3d/ORTHOALIGN-AI','bash','RUN_WORKFLOW_SIM.sh') -PassThru -RedirectStandardOutput "$logs/backend.out.log" -RedirectStandardError "$logs/backend.err.log"
        for ($i=0; $i -lt 30; $i++) {
            Start-Sleep 1
            try { $health = Invoke-RestMethod 'http://127.0.0.1:15000/api/health' -TimeoutSec 1; break } catch {}
        }
    }
    if (-not $health.synthetic) { throw "Backend simulé indisponible. Consulter $logs" }
    $ngrokCommand = Get-Command ngrok.exe -ErrorAction SilentlyContinue
    $ngrok = if ($ngrokCommand) { $ngrokCommand.Source } else {
        Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages","$env:LOCALAPPDATA\Programs","$env:USERPROFILE\.tools" -Filter ngrok.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
    }
    if (-not $ngrok) { throw 'ngrok.exe introuvable. Ajouter son dossier au PATH Windows.' }
    $tunnels = $null
    try { $tunnels = Invoke-RestMethod 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2 } catch {}
    if ($tunnels.tunnels.Count -gt 0) {
        $matching = $tunnels.tunnels | Where-Object { $_.public_url -eq 'https://ivy-jackpot-sprang.ngrok-free.dev' -and $_.config.addr -match ':18000$' }
        if (-not $matching) { throw 'Fermer le précédent lanceur ngrok, puis relancer la simulation.' }
    } else {
        $ngrokProcess = Start-Process $ngrok -ArgumentList @('http','http://127.0.0.1:18000','--url=https://ivy-jackpot-sprang.ngrok-free.dev') -PassThru -RedirectStandardOutput "$logs/ngrok.out.log" -RedirectStandardError "$logs/ngrok.err.log"
        Start-Sleep 3
        if ($ngrokProcess.HasExited) { throw "ngrok arrêté. Consulter $logs/ngrok.err.log" }
    }
    $env:VITE_P09_SERVER = 'http://127.0.0.1:15000'
    $env:VITE_GATEWAY_URL = 'http://127.0.0.1:18000'
    $env:VITE_TELEMETRY_WS = 'ws://127.0.0.1:18765/ws'
    $env:VITE_USE_ROSBRIDGE = '0'
    Write-Host 'SIMULATION · Webhooks réels activés.'
    Write-Host 'Callback https://ivy-jackpot-sprang.ngrok-free.dev/api/webhook'
    Write-Host 'Twin http://127.0.0.1:5173/'
    & npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
} finally {
    if ($ngrokProcess -and -not $ngrokProcess.HasExited) { Stop-Process -Id $ngrokProcess.Id }
    if ($backend -and -not $backend.HasExited) {
        & wsl.exe bash -c 'pkill -TERM -f "^.venv/bin/python -u -m orthoalign_live.server --synthetic --port 15000 --ws-port 18765$"'
    }
}
