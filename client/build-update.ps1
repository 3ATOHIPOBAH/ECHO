# Run locally as the Windows user who owns the ECHO release key.
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $version = (Get-Content -Raw package.json | ConvertFrom-Json).version
    $setup = "src-tauri/target/release/bundle/nsis/ECHO_${version}_x64-setup.exe"
    if ((Get-Item $setup).VersionInfo.ProductVersion -ne $version) { throw 'Incorrect setup version' }
    $key = Join-Path $env:LOCALAPPDATA 'ECHO-release-signing/updater.key'
    $config = Get-Content -Raw src-tauri/tauri.conf.json | ConvertFrom-Json
    if ((Get-Content -Raw "$key.pub").Trim() -cne $config.plugins.updater.pubkey) { throw 'Wrong updater key' }
    $signingKey = ConvertTo-SecureString (Get-Content -Raw "$key.dpapi")
    $out = "src-tauri/target/release/bundle/updates/$version"
    New-Item -ItemType Directory -Force -Path $out | Out-Null
    $installer = "$out/ECHO-x64-setup.exe"
    Copy-Item -LiteralPath $setup -Destination $installer
    try {
        $env:TAURI_SIGNING_PRIVATE_KEY = [Net.NetworkCredential]::new('', $signingKey).Password
        node node_modules/@tauri-apps/cli/tauri.js signer sign --app-version $version $installer | Out-Null
        if ($LASTEXITCODE) { throw 'Update signing failed' }
    } finally { Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY -ErrorAction SilentlyContinue }
    $manifest = @{
        version = $version
        pub_date = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
        platforms = @{ 'windows-x86_64' = @{
            signature = (Get-Content -Raw "$installer.sig").Trim()
            url = "https://github.com/3ATOHIPOBAH/ECHO/releases/download/v$version/ECHO-x64-setup.exe"
        }}
    }
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $out).Path 'latest.json'), ($manifest | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))
    node ./verify-update.cjs
    if ($LASTEXITCODE) { throw 'Signature verification failed' }
    Get-ChildItem $out | Select-Object Name,Length
} finally { Pop-Location }
