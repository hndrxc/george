[CmdletBinding(SupportsShouldProcess)]
param(
    [ValidateSet('Run', 'Install', 'Uninstall')][string]$Action = 'Run',
    [string]$ExtensionId = $env:GEORGE_EXTENSION_ID,
    [string]$OllamaPath = "$env:LOCALAPPDATA\George\ollama-0.40.26\ollama.exe",
    [string]$NodePath = 'node.exe'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($Action -ne 'Uninstall') {
    if ($ExtensionId -cnotmatch '\A[a-p]{32}\z') {
        throw 'Pass -ExtensionId with the 32-letter ID from chrome://extensions.'
    }
    $OllamaPath = (Get-Item -LiteralPath $OllamaPath).FullName
    $NodePath = (Get-Command $NodePath -CommandType Application | Select-Object -First 1).Source
    if ((Split-Path $OllamaPath -Leaf) -ne 'ollama.exe' -or (Split-Path $NodePath -Leaf) -ne 'node.exe') {
        throw 'Expected paths to ollama.exe and node.exe.'
    }
    if ([version](& $NodePath -p 'process.versions.node') -lt [version]'22.12.0') {
        throw 'George requires Node.js 22.12 or later.'
    }
}

if ($Action -ne 'Run') {
    $linkPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'George Server.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($linkPath)
    $powerShell = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    if (Test-Path -LiteralPath $linkPath) {
        if ($link.TargetPath -ne $powerShell -or -not $link.Arguments.Contains("-File `"$PSCommandPath`" ")) {
            throw "Refusing to change another startup shortcut: $linkPath"
        }
    } elseif ($Action -eq 'Uninstall') {
        return
    }
    if ($Action -eq 'Uninstall') {
        if ($PSCmdlet.ShouldProcess($linkPath, 'Remove George from startup')) {
            Remove-Item -LiteralPath $linkPath
        }
    } else {
        $link.TargetPath = $powerShell
        $link.WorkingDirectory = $PSScriptRoot
        $link.Arguments = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File `"$PSCommandPath`" -ExtensionId $ExtensionId -NodePath `"$NodePath`" -OllamaPath `"$OllamaPath`""
        $link.Description = 'Start George and local Ollama at sign-in'
        if ($PSCmdlet.ShouldProcess($linkPath, 'Start George at sign-in')) {
            $link.Save()
        }
    }
    return
}

function Get-Listener([int]$Port) {
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in '127.0.0.1', '0.0.0.0', '::' } |
        Select-Object -First 1
}

if (-not $PSCmdlet.ShouldProcess('127.0.0.1', 'Run George and local Ollama')) { return }
if (Get-Listener 4747) { throw 'George port 4747 is already in use.' }
$listener = Get-Listener 11434
if ($listener -and ($listener.LocalAddress -ne '127.0.0.1' -or (Get-Process -Id $listener.OwningProcess).Path -ne $OllamaPath)) {
    throw 'Port 11434 is in use by a different service.'
}

$started = $null
$environment = @{
    OLLAMA_HOST = '127.0.0.1:11434'
    OLLAMA_NO_CLOUD = '1'
    OLLAMA_DEBUG = 'false'
    GEORGE_EXTENSION_ID = $ExtensionId
}
$original = @{}
try {
    foreach ($key in $environment.Keys) {
        $original[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, $environment[$key])
    }
    if (-not $listener) {
        $started = Start-Process -FilePath $OllamaPath -ArgumentList 'serve' -WindowStyle Hidden -PassThru
        $deadline = [DateTime]::UtcNow.AddSeconds(15)
        do {
            if ($started.HasExited -or [DateTime]::UtcNow -gt $deadline) { throw 'Ollama failed to start.' }
            Start-Sleep -Milliseconds 150
            $listener = Get-Listener 11434
        } until ($listener)
        if ($listener.OwningProcess -ne $started.Id) { throw 'Ollama could not acquire port 11434.' }
        Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 45 -MaximumRedirection 0 | Out-Null
    }
    & $NodePath --experimental-strip-types "$PSScriptRoot\src\index.ts"
    if ($LASTEXITCODE -ne 0) { throw "George exited with code $LASTEXITCODE." }
} finally {
    if ($started -and -not $started.HasExited) { $started.Kill() }
    foreach ($key in $original.Keys) {
        [Environment]::SetEnvironmentVariable($key, $original[$key])
    }
}
