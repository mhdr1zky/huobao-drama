[CmdletBinding()]
param(
    [ValidateSet('Toggle', 'Start', 'Stop', 'Restart', 'Status')]
    [string]$Action = 'Toggle',
    [switch]$Detach,
    [switch]$NoBrowser,
    [switch]$NoDialogs,
    [switch]$NoProgress,
    [ValidateRange(5, 180)][int]$TimeoutSeconds = 90
)

$ErrorActionPreference = 'Stop'
$script:AppProgress = $null

function Report-AppProgress {
    param([string]$Key, [string]$Detail, [string]$Heading,
        [ValidateSet('pending', 'working', 'done', 'error')][string]$StepStatus = 'working',
        [ValidateSet('running', 'ready', 'stopped', 'cancelled', 'error')][string]$Status = 'running')
    if (-not $script:AppProgress) { return }
    $model = $script:AppProgress.Model
    if ($Heading) { $model.Heading = $Heading }
    if ($Detail) { $model.Detail = $Detail }
    if ($Key) {
        $step = $model.Steps | Where-Object { $_.Key -eq $Key } | Select-Object -First 1
        if ($step) { $step.Status = $StepStatus; if ($Detail) { $step.Detail = $Detail } }
        if ($Key -in @('backend', 'frontend')) { $model.ErrorService = $Key }
    }
    $model.Status = $Status
    if ($Status -eq 'error') {
        foreach ($step in $model.Steps) { if ($step.Status -eq 'working') { $step.Status = 'error' } }
    }
    # UI telemetry is best effort: a file read/replace must never interrupt startup.
    try {
        $temporary = $script:AppProgress.StateFile + '.tmp'
        [IO.File]::WriteAllText($temporary, ($model | ConvertTo-Json -Depth 5))
        if (Test-Path -LiteralPath $script:AppProgress.StateFile) { [IO.File]::Replace($temporary, $script:AppProgress.StateFile, ($script:AppProgress.StateFile + '.previous')) }
        else { [IO.File]::Move($temporary, $script:AppProgress.StateFile) }
    } catch { }
}

function Initialize-AppProgress {
    param([string]$Root, [switch]$Headless)
    $directory = Join-Path $Root 'tmp\launcher'
    [void][IO.Directory]::CreateDirectory($directory)
    $script:AppProgress = [pscustomobject]@{
        StateFile = (Join-Path $directory ("progress-" + [guid]::NewGuid().ToString('N') + '.json'))
        Ui = $null
        Model = [pscustomobject]@{
            Status = 'running'; Heading = 'Menyiapkan aplikasi'; Detail = 'Memulai pemeriksaan layanan...'
            StartedAt = [DateTime]::UtcNow.ToString('o'); WorkerId = $PID; ErrorService = ''; Url = 'http://127.0.0.1:3013'
            Steps = @(
                [pscustomobject]@{ Key = 'checks'; Label = 'Pemeriksaan awal'; Status = 'pending'; Detail = 'Node.js, dependensi, dan ketersediaan port' },
                [pscustomobject]@{ Key = 'backend'; Label = 'Backend'; Status = 'pending'; Detail = 'Menunggu pemeriksaan awal' },
                [pscustomobject]@{ Key = 'frontend'; Label = 'Frontend'; Status = 'pending'; Detail = 'Menunggu backend siap' },
                [pscustomobject]@{ Key = 'connection'; Label = 'Koneksi aplikasi'; Status = 'pending'; Detail = 'Memastikan frontend dapat mengakses API' },
                [pscustomobject]@{ Key = 'finish'; Label = 'Selesai'; Status = 'pending'; Detail = 'Aplikasi siap dibuka' }
            )
        }
    }
    Report-AppProgress -Key checks -Detail 'Memeriksa lingkungan aplikasi...'
    if ($Headless) { return }
    try {
        $uiScript = Join-Path $PSScriptRoot 'launcher-progress.ps1'
        $arguments = @('-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $uiScript + '"'),
            '-StateFile', ('"' + $script:AppProgress.StateFile + '"'), '-Root', ('"' + $Root + '"'))
        $script:AppProgress.Ui = Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
            -ArgumentList $arguments -WindowStyle Hidden -RedirectStandardError ($script:AppProgress.StateFile + '.error.log') -PassThru
        $deadline = [DateTime]::UtcNow.AddSeconds(5)
        while (-not (Test-Path -LiteralPath ($script:AppProgress.StateFile + '.ui.json')) -and [DateTime]::UtcNow -lt $deadline) {
            if ($script:AppProgress.Ui.HasExited) { break }
            Start-Sleep -Milliseconds 100
        }
    } catch { $script:AppProgress.Ui = $null }
}

function Test-AppProgressWindow {
    if (-not $script:AppProgress -or -not $script:AppProgress.Ui) { return $false }
    $script:AppProgress.Ui.Refresh()
    return -not $script:AppProgress.Ui.HasExited
}

function New-AppConfiguration {
    param([string]$Root, [int]$BackendPort = 5679, [int]$FrontendPort = 3013)
    $rootPath = [IO.Path]::GetFullPath($Root).TrimEnd('\')
    $backend = Join-Path $rootPath 'backend'
    $frontend = Join-Path $rootPath 'frontend'
    $lan = [pscustomobject]@{ Name = 'lan'; Directory = $rootPath; Port = 80
        Cli = (Join-Path $rootPath 'scripts\lan-access.mjs')
        Arguments = @("$FrontendPort", '80'); HealthPath = '/api/v1/health' }
    [pscustomobject]@{
        Root = $rootPath
        Node = (Get-Command node.exe -ErrorAction Stop).Source
        Lan = $lan
        Services = @(
            [pscustomobject]@{ Name = 'backend'; Directory = $backend; Port = $BackendPort
                Cli = (Join-Path $backend 'node_modules\tsx\dist\loader.mjs')
                Entry = (Join-Path $backend 'src\index.ts'); HealthPath = '/api/v1/health' },
            [pscustomobject]@{ Name = 'frontend'; Directory = $frontend; Port = $FrontendPort
                Cli = (Join-Path $frontend 'node_modules\nuxt\bin\nuxt.mjs')
                Arguments = @('dev', '--no-fork', '--port', "$FrontendPort", '--host', '127.0.0.1'); HealthPath = '/' }
        )
    }
}

function Test-AppProcess {
    param($Process, $Service)
    if (-not $Process -or $Process.Name -ne 'node.exe' -or -not $Process.CommandLine) { return $false }
    $command = $Process.CommandLine.Replace('/', '\').ToLowerInvariant()
    $directory = $Service.Directory.Replace('/', '\').ToLowerInvariant() + '\'
    if (-not $command.Contains($directory)) { return $false }
    if ($Service.Name -eq 'lan') {
        return $command -match ([regex]::Escape($Service.Cli.ToLowerInvariant()) + '(?=["\s]|$)')
    }
    if ($Service.Name -eq 'backend') {
        return $command.Contains('\node_modules\tsx\') -and $command -match 'src\\index\.ts(?=["\s]|$)'
    }
    return $command -match '\\node_modules\\(?:nuxt|nuxi|nitropack|@nuxt)\\'
}

function Get-AppListeners {
    param($Service)
    @(Get-NetTCPConnection -State Listen -LocalPort $Service.Port -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)
}

function Test-AppHttp {
    param([string]$Url, [switch]$Backend)
    try {
        $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
        if ($response.StatusCode -ne 200) { return $false }
        if ($Backend) { return ($response.Content | ConvertFrom-Json).status -eq 'ok' }
        return $true
    } catch { return $false }
}

function Get-AppServiceState {
    param($Service)
    $listeners = @(Get-AppListeners $Service)
    $foreign = @()
    foreach ($processId in $listeners) {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
        if (-not (Test-AppProcess $process $Service)) { $foreign += $processId }
    }
    $ready = $false
    if ($listeners.Count -and -not $foreign.Count) {
        $base = "http://127.0.0.1:$($Service.Port)"
        $ready = Test-AppHttp "$base$($Service.HealthPath)" -Backend:($Service.Name -ne 'frontend')
        if ($ready -and $Service.Name -eq 'frontend') { $ready = Test-AppHttp "$base/api/v1/health" -Backend }
    }
    [pscustomobject]@{ Name = $Service.Name; Port = $Service.Port; Ready = $ready; ProcessIds = $listeners; ForeignProcessIds = $foreign }
}

function Stop-AppService {
    param($Service)
    # Match the workspace and entry point, then recheck identity before stopping a tree.
    $owned = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { Test-AppProcess $_ $Service })
    $ownedIds = @($owned | ForEach-Object { $_.ProcessId })
    $roots = @($owned | Where-Object { $_.ParentProcessId -notin $ownedIds })
    foreach ($process in $roots) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($process.ProcessId)" -ErrorAction SilentlyContinue
        if ($current -and $current.CreationDate -eq $process.CreationDate -and (Test-AppProcess $current $Service)) {
            & "$env:SystemRoot\System32\taskkill.exe" /PID $current.ProcessId /T /F | Out-Null
            if ($LASTEXITCODE -ne 0 -and (Get-Process -Id $current.ProcessId -ErrorAction SilentlyContinue)) {
                throw "Tidak dapat menghentikan $($Service.Name) (PID $($current.ProcessId))."
            }
        }
    }
}

function Assert-AppDependencies {
    param($Configuration)
    foreach ($service in $Configuration.Services) {
        if (-not (Test-Path -LiteralPath $service.Cli -PathType Leaf)) {
            throw "Dependensi $($service.Name) belum lengkap. Jalankan npm install di folder $($service.Directory)."
        }
    }
    $version = & $Configuration.Node -p 'process.versions.node'
    if ($LASTEXITCODE -ne 0 -or [int]($version.Split('.')[0]) -lt 20) { throw 'Node.js 20 atau lebih baru diperlukan.' }
}

function Start-AppService {
    param($Configuration, $Service)
    $outputLog = Join-Path $Configuration.Root "$($Service.Name).runtime.log"
    $errorLog = Join-Path $Configuration.Root "$($Service.Name).error.log"
    foreach ($log in @($outputLog, $errorLog)) {
        if (Test-Path -LiteralPath $log) { Move-Item -LiteralPath $log -Destination "$log.previous.log" -Force }
    }
    if ($Service.Name -eq 'backend') {
        $sqlite = Join-Path $Service.Directory 'node_modules\better-sqlite3'
        $previousErrorAction = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $check = & $Configuration.Node -e 'const D=require(process.argv[1]); const db=new D('':memory:''); db.close()' $sqlite 2>&1
            $checkExit = $LASTEXITCODE
        } finally { $ErrorActionPreference = $previousErrorAction }
        if ($checkExit -ne 0) {
            $check | Out-File -LiteralPath $errorLog -Encoding utf8
            throw "Modul SQLite tidak dapat dimuat. Jalankan npm rebuild better-sqlite3 di folder backend. Detail: $errorLog"
        }
    }
    $supervisor = Join-Path $PSScriptRoot 'supervise-service.mjs'
    $lifecycleLog = Join-Path $Configuration.Root "$($Service.Name).lifecycle.log"
    $serviceArguments = @(('"' + $Service.Cli + '"')) + $Service.Arguments
    if ($Service.Name -eq 'backend') {
        # Run the server directly so the supervisor owns the process listening on the port.
        $loader = [uri]::new($Service.Cli).AbsoluteUri
        $serviceArguments = @('--import', ('"' + $loader + '"'), ('"' + $Service.Entry + '"'))
    }
    $arguments = @(('"' + $supervisor + '"'), $Service.Name, ('"' + $lifecycleLog + '"')) + $serviceArguments
    $previousPort = $env:PORT
    $previousBindHost = $env:HUOBAO_BIND_HOST
    $previousRestartFile = $env:HUOBAO_RESTART_FILE
    try {
        $runtime = Join-Path $Configuration.Root 'tmp\launcher'
        [void][IO.Directory]::CreateDirectory($runtime)
        $env:HUOBAO_RESTART_FILE = Join-Path $runtime 'restart.json'
        if ($Service.Name -eq 'backend') {
            $env:PORT = [string]$Service.Port
            $env:HUOBAO_BIND_HOST = '127.0.0.1'
        }
        $process = Start-Process -FilePath $Configuration.Node -ArgumentList $arguments -WorkingDirectory $Service.Directory -WindowStyle Hidden `
            -RedirectStandardOutput $outputLog -RedirectStandardError $errorLog -PassThru
        if ($Service.Name -eq 'backend') {
            $lifecycleLog = Join-Path $Configuration.Root 'backend.lifecycle.log'
            try {
                $startedAt = $process.StartTime.ToUniversalTime().Ticks
                $watcher = Join-Path $PSScriptRoot 'watch-backend.ps1'
                $watchArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $watcher + '"'),
                    '-BackendPid', $process.Id, '-StartTimeUtcTicks', $startedAt, '-LogPath', ('"' + $lifecycleLog + '"'))
                Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
                    -ArgumentList $watchArgs -WindowStyle Hidden -ErrorAction Stop
            } catch {
                Add-Content -LiteralPath $lifecycleLog -Encoding UTF8 -Value "$([DateTimeOffset]::Now.ToString('o')) backend monitor-error pid=$($process.Id) $($_.Exception.Message)"
            }
        }
        return $process
    } finally {
        $env:PORT = $previousPort
        $env:HUOBAO_BIND_HOST = $previousBindHost
        $env:HUOBAO_RESTART_FILE = $previousRestartFile
    }
}

function Start-AppServices {
    param($Configuration, [int]$WaitSeconds = 90)
    Report-AppProgress -Key checks -Detail 'Memeriksa Node.js dan dependensi aplikasi...'
    Assert-AppDependencies $Configuration
    # Refuse a port conflict before starting or stopping any service.
    foreach ($service in $Configuration.Services) {
        Report-AppProgress -Key checks -Detail "Memeriksa port $($service.Port) untuk $($service.Name)..."
        $state = Get-AppServiceState $service
        if ($state.ForeignProcessIds.Count) { throw "Port $($service.Port) digunakan proses lain (PID $($state.ForeignProcessIds -join ', ')). Proses tersebut tidak dihentikan." }
    }
    Report-AppProgress -Key checks -StepStatus done -Detail 'Lingkungan dan port sudah siap.'
    foreach ($service in $Configuration.Services) {
        Report-AppProgress -Key $service.Name -Detail "Memeriksa status $($service.Name)..."
        if ((Get-AppServiceState $service).Ready) {
            Report-AppProgress -Key $service.Name -StepStatus done -Detail "$($service.Name) sudah berjalan dan siap."
            continue
        }
        Report-AppProgress -Key $service.Name -Detail "Menjalankan $($service.Name) pada port $($service.Port)..."
        Stop-AppService $service
        $process = Start-AppService $Configuration $service
        $deadline = [DateTime]::UtcNow.AddSeconds($WaitSeconds)
        $ready = $false
        while ([DateTime]::UtcNow -lt $deadline) {
            if ((Get-AppServiceState $service).Ready) { $ready = $true; break }
            if ($process.HasExited) { break }
            $elapsed = [Math]::Max(0, $WaitSeconds - [int]($deadline - [DateTime]::UtcNow).TotalSeconds)
            Report-AppProgress -Key $service.Name -Detail "Menunggu $($service.Name) siap... $elapsed detik (batas $WaitSeconds detik)."
            Start-Sleep -Milliseconds 400
        }
        if (-not $ready) {
            Stop-AppService $service
            Report-AppProgress -Key $service.Name -StepStatus error -Detail "$($service.Name) gagal siap. Periksa log startup." -Status error -Heading 'Startup gagal'
            throw "$($service.Name) gagal siap pada port $($service.Port). Periksa $($service.Name).error.log dan $($service.Name).runtime.log di $($Configuration.Root)."
        }
        Report-AppProgress -Key $service.Name -StepStatus done -Detail "$($service.Name) siap pada port $($service.Port)."
    }
    Report-AppProgress -Key connection -Detail 'Memeriksa halaman aplikasi dan koneksi API melalui frontend...'
    foreach ($service in $Configuration.Services) {
        if (-not (Get-AppServiceState $service).Ready) { throw "Koneksi $($service.Name) terputus sebelum startup selesai. Periksa log startup." }
    }
    Report-AppProgress -Key connection -StepStatus done -Detail 'Halaman aplikasi dan koneksi API sudah siap.'
}

function Show-AppMessage {
    param([string]$Message, [switch]$IsError, [switch]$Confirm)
    if ($NoDialogs) { Write-Host $Message; return $false }
    Add-Type -AssemblyName PresentationFramework
    if ($Confirm) { return [System.Windows.MessageBox]::Show($Message, 'Huobao Drama', 'YesNo', 'Question') -eq 'Yes' }
    $icon = if ($IsError) { 'Error' } else { 'Information' }
    [void][System.Windows.MessageBox]::Show($Message, 'Huobao Drama', 'OK', $icon)
}

function Start-AppLan {
    param($Configuration)
    $service = $Configuration.Lan
    $state = Get-AppServiceState $service
    if ($state.ForeignProcessIds.Count) {
        $service.Port = 8080
        $service.Arguments = @("$($Configuration.Services[1].Port)", '8080')
        $state = Get-AppServiceState $service
        if ($state.ForeignProcessIds.Count) { throw "Port 80 dan 8080 dipakai proses lain (PID $($state.ForeignProcessIds -join ', '))." }
    }
    if ($state.Ready) { return }
    foreach ($dependency in @('@homebridge/ciao', 'httpxy')) {
        if (-not (Test-Path -LiteralPath (Join-Path $Configuration.Root "node_modules/$dependency/package.json"))) {
            throw 'Dependensi LAN belum terpasang. Jalankan npm ci di folder utama proyek.'
        }
    }
    Stop-AppService $service
    $interfaces = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
    if (-not $interfaces.Count) {
        $interfaces = @(Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object IPv4DefaultGateway |
            Select-Object -ExpandProperty InterfaceAlias)
    }
    $previousInterfaces = $env:HUOBAO_LAN_INTERFACES
    $previousLanPort = $env:HUOBAO_LAN_PORT
    try {
        $env:HUOBAO_LAN_INTERFACES = ConvertTo-Json -InputObject $interfaces -Compress
        $env:HUOBAO_LAN_PORT = [string]$service.Port
        $process = Start-AppService $Configuration $service
    } finally {
        $env:HUOBAO_LAN_INTERFACES = $previousInterfaces
        $env:HUOBAO_LAN_PORT = $previousLanPort
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    while ([DateTime]::UtcNow -lt $deadline -and -not $process.HasExited) {
        if ((Get-AppServiceState $service).Ready) { return }
        Start-Sleep -Milliseconds 250
    }
    Stop-AppService $service
    throw 'Layanan LAN gagal siap. Periksa lan.error.log di folder utama proyek.'
}

# Dot-sourcing exposes the functions for isolated launcher tests without starting services.
if ($MyInvocation.InvocationName -eq '.') { return }

if ($Detach -and $Action -ne 'Status') {
    $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-Action', $Action, '-TimeoutSeconds', $TimeoutSeconds)
    if ($NoBrowser) { $arguments += '-NoBrowser' }
    if ($NoDialogs) { $arguments += '-NoDialogs' }
    if ($NoProgress) { $arguments += '-NoProgress' }
    Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList $arguments -WindowStyle Hidden
    exit 0
}

$lock = $null
try {
    $root = Split-Path $PSScriptRoot -Parent
    if ($Action -ne 'Status' -and -not $NoProgress -and -not $NoDialogs) { Initialize-AppProgress $root }
    $configuration = New-AppConfiguration $root
    $lanEnabled = $env:HUOBAO_LAN -ne '0'
    if ($Action -eq 'Status') {
        @(($configuration.Services + $configuration.Lan) | ForEach-Object { Get-AppServiceState $_ }) | ConvertTo-Json -Depth 4
        exit 0
    }
    $lockDirectory = Join-Path $configuration.Root 'tmp\launcher'
    [void][IO.Directory]::CreateDirectory($lockDirectory)
    try { $lock = [IO.File]::Open((Join-Path $lockDirectory 'launcher.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { throw 'Launcher lain sedang bekerja. Tunggu proses mulai/hentikan selesai.' }

    $nextAction = $Action
    if ($Action -eq 'Toggle') {
        $states = @($configuration.Services | ForEach-Object { Get-AppServiceState $_ })
        if (@($states | Where-Object { $_.Ready }).Count -eq 2 -and
            (-not $lanEnabled -or (Get-AppServiceState $configuration.Lan).Ready)) {
            Report-AppProgress -Heading 'Aplikasi sudah berjalan' -Detail 'Menunggu konfirmasi penghentian aplikasi...'
            if (-not (Show-AppMessage 'Huobao Drama sedang berjalan. Hentikan aplikasi?' -Confirm)) {
                Report-AppProgress -Status cancelled -Heading 'Aplikasi tetap berjalan' -Detail 'Penghentian dibatalkan.'
                exit 0
            }
            $nextAction = 'Stop'
        } else { $nextAction = 'Start' }
    }
    if ($nextAction -in @('Stop', 'Restart')) {
        Report-AppProgress -Key checks -StepStatus done -Heading 'Menghentikan layanan' -Detail 'Memeriksa proses dari folder proyek ini.'
        # Stop the gateway before stopping either upstream service.
        Stop-AppService $configuration.Lan
        foreach ($service in @($configuration.Services[1], $configuration.Services[0])) {
            Report-AppProgress -Key $service.Name -Detail "Menghentikan $($service.Name)..."
            Stop-AppService $service
            Report-AppProgress -Key $service.Name -StepStatus done -Detail "$($service.Name) telah dihentikan."
        }
    }
    if ($nextAction -eq 'Stop') {
        Report-AppProgress -Key connection -StepStatus done -Detail 'Penghentian layanan selesai.'
        Report-AppProgress -Key finish -StepStatus done -Status stopped -Heading 'Aplikasi dihentikan' -Detail 'Proses Huobao Drama proyek ini sudah dihentikan.'
        if (-not (Test-AppProgressWindow)) { Show-AppMessage 'Proses Huobao Drama proyek ini sudah dihentikan.' }
        exit 0
    }
    Report-AppProgress -Heading 'Menyiapkan aplikasi'
    Start-AppServices $configuration $TimeoutSeconds
    $readyDetail = 'Backend, frontend, dan koneksi API siap.'
    if ($lanEnabled) {
        Report-AppProgress -Key finish -Detail 'Menyiapkan akses jaringan lokal...'
        try {
            Start-AppLan $configuration
            $lanSuffix = if ($configuration.Lan.Port -eq 80) { '' } else { ":$($configuration.Lan.Port)" }
            $lanIp = & $configuration.Node -e "const os=require('os');for(const [k,v] of Object.entries(os.networkInterfaces())){if(/vethernet|wsl|docker|vmware|virtualbox|hyper-v|loopback/i.test(k))continue;for(const a of v||[]){if(a.family==='IPv4'&&!a.internal&&/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)){console.log(a.address);process.exit(0);}}}" 2>$null
            $ipHint = if ($lanIp) { "http://$($lanIp.Trim())$lanSuffix atau " } else { '' }
            $readyDetail = "Akses HP/LAN aktif di ${ipHint}http://aivideo.local$lanSuffix."
        } catch {
            $readyDetail = "Aplikasi siap di PC ini. Akses LAN gagal: $($_.Exception.Message)"
            Write-Warning $readyDetail
        }
    }
    if (-not $NoBrowser) { Start-Process "http://127.0.0.1:$($configuration.Services[1].Port)" }
    Report-AppProgress -Key finish -StepStatus done -Status ready -Heading 'Aplikasi siap digunakan' -Detail $readyDetail
} catch {
    Report-AppProgress -Status error -Heading 'Proses belum berhasil' -Detail $_.Exception.Message
    if (-not (Test-AppProgressWindow)) { Show-AppMessage $_.Exception.Message -IsError }
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
