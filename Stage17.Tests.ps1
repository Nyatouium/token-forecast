$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $here
$utf8 = New-Object System.Text.UTF8Encoding($false)
$log = Join-Path $here 'stage17-tests.log'
$summary = Join-Path $here 'stage17-tests-summary.txt'
[System.IO.File]::WriteAllText($log, "=== Token Forecast Stage 17 checks: $(Get-Date -Format o) ===`r`n", $utf8)
[System.IO.File]::WriteAllText($summary, "Token Forecast Stage 17 check summary`r`n", $utf8)

$nodeCandidates = @()
$command = Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1
if ($command -and $command.Source) { $nodeCandidates += $command.Source }
$nodeCandidates += (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe')
$nodeCandidates += (Join-Path $env:ProgramFiles 'DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe')
$node = $null
foreach ($candidate in $nodeCandidates) {
  if ($candidate -and (Test-Path -LiteralPath $candidate)) { $node = $candidate; break }
}
if ($null -eq $node) {
  $message = 'FAIL  Node.js runtime not found (install Node.js 20.16+ or DeepSeek Harness Desktop)'
  [System.IO.File]::AppendAllText($summary, $message + "`r`nRESULT: FAIL, exit code 9009`r`n", $utf8)
  [System.IO.File]::AppendAllText($log, $message + "`r`n", $utf8)
  Write-Output $message
  Write-Output 'RESULT: FAIL, exit code 9009'
  exit 9009
}

Write-Output "Node: $node"
[System.IO.File]::AppendAllText($log, "Node: $node`r`n", $utf8)
$versionOutput = & $node -p "process.versions.node" 2>&1 | Out-String
$versionCode = $LASTEXITCODE
[System.IO.File]::AppendAllText($log, "Node version: $($versionOutput.Trim()) (exit $versionCode)`r`n", $utf8)
if ($versionCode -ne 0) {
  $message = 'FAIL  Could not read the Node.js version'
  [System.IO.File]::AppendAllText($summary, $message + "`r`nRESULT: FAIL, exit code $versionCode`r`n", $utf8)
  Write-Output $message
  Write-Output "RESULT: FAIL, exit code $versionCode"
  exit $versionCode
}

$overall = 0
function Invoke-TfCheck {
  param([string]$Name, [string[]]$Arguments)
  Write-Output ''
  Write-Output "=== $Name ==="
  $output = & $node @Arguments 2>&1 | Out-String
  $code = $LASTEXITCODE
  [System.IO.File]::AppendAllText($log, "`r`n=== $Name ===`r`n$output`r`n[exit code: $code]`r`n", $utf8)
  Write-Output $output
  if ($code -eq 0) {
    [System.IO.File]::AppendAllText($summary, "PASS  $Name (exit 0)`r`n", $utf8)
    Write-Output "PASS  $Name"
  } else {
    [System.IO.File]::AppendAllText($summary, "FAIL  $Name (exit $code)`r`n", $utf8)
    Write-Output "FAIL  $Name (exit $code)"
    $script:overall = $code
  }
}

Invoke-TfCheck -Name 'Static validation' -Arguments @('scripts\validate-static.mjs')
Invoke-TfCheck -Name 'Unit tests' -Arguments @('--test', '--test-reporter=spec', 'test/*.test.js')

if ($overall -eq 0) {
  [System.IO.File]::AppendAllText($summary, "RESULT: PASS`r`n", $utf8)
  Write-Output ''
  Write-Output 'RESULT: PASS'
} else {
  [System.IO.File]::AppendAllText($summary, "RESULT: FAIL, exit code $overall`r`n", $utf8)
  Write-Output ''
  Write-Output "RESULT: FAIL, exit code $overall"
}
Write-Output "Full log: $log"
Write-Output "Summary: $summary"
exit $overall
