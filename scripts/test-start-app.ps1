$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'start-app.ps1')

function Assert-Launcher {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw "FAILED: $Message" }
    Write-Host "PASS: $Message"
}
function Get-FreeTestPort {
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
    try { $listener.Start(); return $listener.LocalEndpoint.Port }
    finally { $listener.Stop() }
}

$repository = Split-Path $PSScriptRoot -Parent
$testParent = [IO.Path]::GetFullPath((Join-Path $repository 'tmp'))
$testRoot = Join-Path $testParent ("launcher qa ' " + [guid]::NewGuid().ToString('N'))
$configuration = New-AppConfiguration $testRoot (Get-FreeTestPort) (Get-FreeTestPort)
$foreignProcess = $null
$previousTestPort = $env:HUOBAO_TEST_BACKEND_PORT
$previousFailure = $env:HUOBAO_TEST_START_FAILURE
$previousPort = $env:PORT
$fixture = @'
import http from 'node:http';
if(process.env.HUOBAO_TEST_START_FAILURE==='1'){console.error('simulated startup failure');process.exit(1);}
const backend=process.argv.some(arg=>arg.replaceAll('\\','/').endsWith('/src/index.ts')||arg==='src/index.ts');
const port=backend?Number(process.env.PORT):Number(process.argv[process.argv.indexOf('--port')+1]);
http.createServer(async(req,res)=>{
 if(!backend&&req.url.startsWith('/api/')){
  try{const r=await fetch('http://127.0.0.1:'+process.env.HUOBAO_TEST_BACKEND_PORT+req.url);res.writeHead(r.status,{'Content-Type':'application/json'});res.end(await r.text());}
  catch{res.writeHead(503);res.end('backend unavailable');}
  return;
 }
 res.writeHead(200,{'Content-Type':backend?'application/json':'text/html'});
 res.end(backend?'{"status":"ok"}':'<html>Launcher fixture</html>');
}).listen(port,'127.0.0.1');
'@
try {
    foreach ($service in $configuration.Services) {
        [void][IO.Directory]::CreateDirectory((Split-Path $service.Cli -Parent))
        if ($service.Name -eq 'backend') {
            $loader = [uri]::new((Join-Path $repository 'backend\node_modules\tsx\dist\loader.mjs')).AbsoluteUri
            [IO.File]::WriteAllText($service.Cli, "import `"$loader`";")
            [void][IO.Directory]::CreateDirectory((Split-Path $service.Entry -Parent))
            [IO.File]::WriteAllText((Join-Path $service.Directory 'package.json'), '{"type":"module"}')
            [IO.File]::WriteAllText($service.Entry, $fixture)
        } else {
            [IO.File]::WriteAllText($service.Cli, $fixture)
        }
    }
    $sqliteDirectory = Join-Path $testRoot 'backend\node_modules\better-sqlite3'
    [void][IO.Directory]::CreateDirectory($sqliteDirectory)
    [IO.File]::WriteAllText((Join-Path $sqliteDirectory 'index.js'), 'module.exports=class{close(){}}')
    $env:HUOBAO_TEST_BACKEND_PORT = [string]$configuration.Services[0].Port
    $env:HUOBAO_TEST_START_FAILURE = '0'

    Initialize-AppProgress $testRoot -Headless
    Report-AppProgress -Key checks -StepStatus done -Detail 'Pemeriksaan selesai.'
    $progressFile = $script:AppProgress.StateFile
    $snapshot = Get-Content -LiteralPath $progressFile -Raw | ConvertFrom-Json
    Assert-Launcher (($snapshot.Steps | Where-Object { $_.Key -eq 'checks' }).Status -eq 'done') 'progress snapshots are updated after initialization'

    Start-AppServices $configuration 10
    $snapshot = Get-Content -LiteralPath $progressFile -Raw | ConvertFrom-Json
    Assert-Launcher (@($snapshot.Steps | Where-Object { $_.Status -eq 'done' }).Count -eq 4) 'progress reflects verified backend, frontend and API readiness'
    $before = @($configuration.Services | ForEach-Object { Get-AppServiceState $_ })
    Assert-Launcher (@($before | Where-Object { $_.Ready }).Count -eq 2) 'both services and frontend proxy are ready in a path with spaces and an apostrophe'
    $backendListener = Get-CimInstance Win32_Process -Filter "ProcessId=$($before[0].ProcessIds[0])"
    $backendParent = Get-CimInstance Win32_Process -Filter "ProcessId=$($backendListener.ParentProcessId)"
    Assert-Launcher ($backendParent.CommandLine -match 'supervise-service\.mjs" backend ') 'backend listener is a direct child of its supervisor'
    Start-AppServices $configuration 10
    $after = @($configuration.Services | ForEach-Object { Get-AppServiceState $_ })
    Assert-Launcher (($before[0].ProcessIds -join ',') -eq ($after[0].ProcessIds -join ',') -and ($before[1].ProcessIds -join ',') -eq ($after[1].ProcessIds -join ',')) 'starting twice does not create duplicate processes'

    Stop-AppService $configuration.Services[0]
    Assert-Launcher (-not (Get-AppServiceState $configuration.Services[1]).Ready) 'frontend is not ready when its backend proxy fails'
    Start-AppServices $configuration 10
    $repaired = Get-AppServiceState $configuration.Services[1]
    Assert-Launcher ($repaired.Ready -and ($repaired.ProcessIds -join ',') -eq ($before[1].ProcessIds -join ',')) 'repairs only the failed backend and preserves the healthy frontend process'

    $frontend = $configuration.Services[1]
    Stop-Process -Id $repaired.ProcessIds[0] -Force
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    do {
        Start-Sleep -Milliseconds 250
        $restarted = Get-AppServiceState $frontend
    } until ($restarted.Ready -or [DateTime]::UtcNow -ge $deadline)
    Assert-Launcher ($restarted.Ready -and $restarted.ProcessIds[0] -ne $repaired.ProcessIds[0]) 'frontend recovers automatically after its process exits'

    foreach ($service in $configuration.Services) { Stop-AppService $service }
    $foreignFile = Join-Path $testRoot 'foreign.mjs'
    [IO.File]::WriteAllText($foreignFile, "import http from 'node:http';http.createServer((q,s)=>s.end('foreign')).listen($($configuration.Services[0].Port),'127.0.0.1')")
    $foreignProcess = Start-Process -FilePath $configuration.Node -ArgumentList @(('"' + $foreignFile + '"')) -WindowStyle Hidden -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    while (-not @(Get-AppListeners $configuration.Services[0]).Count -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 100 }
    $rejected = $false
    try { Start-AppServices $configuration 5 } catch { $rejected = $_.Exception.Message -like '*digunakan proses lain*' }
    Stop-AppService $configuration.Services[0]
    Assert-Launcher ($rejected -and -not $foreignProcess.HasExited) 'foreign port owner is rejected and never terminated'
    Stop-Process -Id $foreignProcess.Id
    $foreignProcess = $null

    $env:HUOBAO_TEST_START_FAILURE = '1'
    $rejected = $false
    try { Start-AppServices $configuration 5 } catch { $rejected = $_.Exception.Message -like '*gagal siap*' }
    $errorLog = Join-Path $testRoot 'backend.error.log'
    Assert-Launcher ($rejected -and (Get-Content -LiteralPath $errorLog -Raw).Contains('simulated startup failure')) 'startup failure is detected and saved in the error log'
    Assert-Launcher (-not @(Get-AppListeners $configuration.Services[1]).Count) 'frontend is not launched after backend startup fails'

    $env:HUOBAO_TEST_START_FAILURE = '0'
    [IO.File]::WriteAllText((Join-Path $sqliteDirectory 'index.js'), "throw new Error('simulated native binding missing')")
    $rejected = $false
    try { Start-AppServices $configuration 5 } catch { $rejected = $_.Exception.Message -like '*npm rebuild better-sqlite3*' }
    Assert-Launcher ($rejected -and (Get-Content -LiteralPath $errorLog -Raw).Contains('simulated native binding missing')) 'native SQLite failure is logged with a specific repair instruction'
} catch {
    Get-ChildItem -LiteralPath $testRoot -Filter '*.log' -ErrorAction SilentlyContinue | ForEach-Object {
        Write-Host $_.Name
        Get-Content -LiteralPath $_.FullName -Tail 12
    }
    throw
} finally {
    foreach ($service in $configuration.Services) { Stop-AppService $service }
    if ($foreignProcess -and -not $foreignProcess.HasExited) { Stop-Process -Id $foreignProcess.Id }
    $env:HUOBAO_TEST_BACKEND_PORT = $previousTestPort
    $env:HUOBAO_TEST_START_FAILURE = $previousFailure
    $env:PORT = $previousPort
    $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
    if (-not $resolvedTestRoot.StartsWith($testParent + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe test cleanup path.' }
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
}
