[CmdletBinding()]
param(
    [Parameter(Mandatory)][int]$BackendPid,
    [Parameter(Mandatory)][long]$StartTimeUtcTicks,
    [Parameter(Mandatory)][string]$LogPath
)

$ErrorActionPreference = 'Stop'
$process = $null
$exitCode = 'unknown'
$exitTime = $null
try {
    $process = [Diagnostics.Process]::GetProcessById($BackendPid)
    # Keep the handle open so Windows retains the exit status after the process stops.
    $null = $process.Handle
    if ($process.StartTime.ToUniversalTime().Ticks -ne $StartTimeUtcTicks) {
        throw 'PID was reused before monitoring started'
    }
    Add-Content -LiteralPath $LogPath -Encoding UTF8 -Value "$([DateTimeOffset]::Now.ToString('o')) backend monitoring pid=$BackendPid"
    $process.WaitForExit()
    $exitCode = $process.ExitCode
    $exitTime = [DateTimeOffset]::Now
} catch {
    Add-Content -LiteralPath $LogPath -Encoding UTF8 -Value "$([DateTimeOffset]::Now.ToString('o')) backend monitor-error pid=$BackendPid $($_.Exception.Message)"
} finally {
    if ($process) { $process.Dispose() }
    if ($exitTime) {
        Add-Content -LiteralPath $LogPath -Encoding UTF8 -Value "$($exitTime.ToString('o')) backend exited pid=$BackendPid exitCode=$exitCode"
    }
}
