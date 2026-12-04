$ErrorActionPreference = 'Stop'
$previousKey = $env:GROQ_API_KEY
$previousPort = $env:PORT
Push-Location $PSScriptRoot
try {
    if (-not $previousKey) {
        $credential = Read-Host 'Enter your replacement Groq API key' -AsSecureString
        $env:GROQ_API_KEY = [Net.NetworkCredential]::new('', $credential).Password
        if (-not $env:GROQ_API_KEY) { throw 'A Groq API key is required.' }
    }
    if (-not $env:PORT) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
        $listener.Start()
        try { $env:PORT = [string]$listener.LocalEndpoint.Port }
        finally { $listener.Stop() }
    }
    node server.cjs
} finally {
    $env:GROQ_API_KEY = $previousKey
    $env:PORT = $previousPort
    Pop-Location
}
