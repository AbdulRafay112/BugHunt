$ErrorActionPreference = 'Stop'

$composeFile = Join-Path $PSScriptRoot '../compose.qa.yml'
$project = 'bughunt-rehearsal-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$previousPort = $env:QA_WEB_PORT
$composeArgs = @('compose', '-p', $project, '-f', $composeFile)

try {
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
    Write-Host 'Organizer: qa-organizer / BugHunt-QA-Organizer-Only'
} finally {
    $env:QA_WEB_PORT = $previousPort
    Write-Host ('Stop this rehearsal: docker compose -p {0} -f "{1}" stop' -f $project, $composeFile)
}
