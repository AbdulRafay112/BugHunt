param(
    [string]$ContestFile,
    [switch]$WithJudge,
    [switch]$WithLocalJudge
)

$ErrorActionPreference = 'Stop'
if ($WithJudge -and $WithLocalJudge) { throw 'Choose either the existing Judge0 or the bundled Judge0.' }

$composeFile = Join-Path $PSScriptRoot '../compose.qa.yml'
$project = 'bughunt-rehearsal-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$previousPort = $env:QA_WEB_PORT
$previousContestFile = $env:QA_CONTEST_FILE
$composeArgs = @('compose', '-p', $project, '-f', $composeFile)
if ($WithLocalJudge) { $composeArgs += @('-f', (Join-Path $PSScriptRoot '../compose.qa-judge0.yml')) }
if ($WithJudge -or $WithLocalJudge) { $composeArgs += @('--profile', 'judge') }

try {
    if ($ContestFile) {
        $fixture = Get-Item -LiteralPath $ContestFile
        if ($fixture.PSIsContainer) { throw 'Pass the path to contest.json.' }
        $env:QA_CONTEST_FILE = $fixture.FullName
    }
    $env:QA_WEB_PORT = '0'
    docker @composeArgs up --build -d --wait
    if ($LASTEXITCODE -ne 0) { throw 'Docker could not start the rehearsal.' }

    $address = docker @composeArgs port web 3000
    if ($LASTEXITCODE -ne 0 -or $address -notmatch '^127\.0\.0\.1:(\d+)$') {
        throw 'Docker did not report a local browser port.'
    }
    $url = 'http://' + $address

    'BugHunt-QA-Organizer-Only' | docker @composeArgs exec -T -e ORGANIZER_PASSWORD_FILE=/dev/stdin api node setup-organizer.js qa-organizer
    if ($LASTEXITCODE -ne 0) { throw 'The stack is up, but organizer setup failed.' }

    Write-Host "Team site: $url/"
    Write-Host "Admin: $url/admin"
    if ($WithLocalJudge) {
        $judgeAddress = docker @composeArgs port judge-server 2358
        if ($LASTEXITCODE -ne 0 -or $judgeAddress -notmatch '^127\.0\.0\.1:(\d+)$') {
            throw 'Docker did not report the host port for Judge0.'
        }
        Write-Host "Judge0 ready for Python, C++17 and Java: http://$judgeAddress"
    }
    Write-Host 'Team: QA Team 01 / BugHunt-QA-Team-01-Only'
    Write-Host 'Organizer: qa-organizer / BugHunt-QA-Organizer-Only'
} finally {
    $env:QA_WEB_PORT = $previousPort
    $command = 'docker ' + (($composeArgs | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' ')
    Write-Host "Stop this rehearsal: $command stop"
    Write-Host "View rehearsal logs: $command logs --tail 60"
}
