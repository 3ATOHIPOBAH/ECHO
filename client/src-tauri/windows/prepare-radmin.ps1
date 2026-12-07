$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Net.Http

$downloadUrl = 'https://download.radmin-vpn.com/download/files/Radmin_VPN_2.1.4952.2.exe'
$serverHealth = 'http://26.171.167.251:23000/health'

function Find-RadminGui {
    $registryPaths = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    $locations = @(
        Get-ItemProperty -Path $registryPaths -ErrorAction SilentlyContinue |
            Where-Object { $_.DisplayName -like 'Radmin VPN*' -and $_.Publisher -like 'Famatech*' } |
            Select-Object -ExpandProperty InstallLocation
    )
    foreach ($programFiles in @(${env:ProgramFiles(x86)}, $env:ProgramW6432, $env:ProgramFiles)) {
        if ($programFiles) { $locations += Join-Path $programFiles 'Radmin VPN' }
    }

    foreach ($location in ($locations | Where-Object { $_ } | Select-Object -Unique)) {
        $path = Join-Path $location 'RvRvpnGui.exe'
        if ((Test-Path -LiteralPath $path -PathType Leaf) -and (Test-FamatechSignature $path)) {
            return $path
        }
    }
    return $null
}

function Test-FamatechSignature([string]$Path) {
    $signature = Get-AuthenticodeSignature -LiteralPath $Path
    return $signature.Status -eq 'Valid' -and
        $signature.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) -eq 'Famatech Corp.'
}

function Test-EchoConnection {
    $handler = New-Object System.Net.Http.HttpClientHandler
    $handler.UseProxy = $false
    $http = New-Object System.Net.Http.HttpClient($handler)
    $http.Timeout = [TimeSpan]::FromSeconds(3)
    try {
        $response = $http.GetAsync($serverHealth).GetAwaiter().GetResult()
        try {
            if (!$response.IsSuccessStatusCode) { return $false }
            $content = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
            return $content.status -eq 'healthy'
        } finally { $response.Dispose() }
    } catch { return $false }
    finally { $http.Dispose() }
}

function Install-RadminVpn {
    $tempDirectory = Join-Path ([IO.Path]::GetTempPath()) ('echo-radmin-' + [guid]::NewGuid().ToString('N'))
    $installer = Join-Path $tempDirectory 'Radmin-VPN-Setup.exe'
    New-Item -ItemType Directory -Path $tempDirectory | Out-Null
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -Uri $downloadUrl -MaximumRedirection 0 -OutFile $installer -UseBasicParsing -TimeoutSec 90
        if (!(Test-FamatechSignature $installer)) { throw 'Проверка подписи Famatech не прошла.' }
        $setup = Start-Process -FilePath $installer -Wait -PassThru
        if ($setup.ExitCode -ne 0) { throw 'Установка Radmin VPN не завершилась.' }
    } finally {
        if (Test-Path -LiteralPath $installer) { Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue }
        Remove-Item -LiteralPath $tempDirectory -ErrorAction SilentlyContinue
    }
}

try {
    if (Test-EchoConnection) { exit 0 }
    $vpn = Find-RadminGui
    if (!$vpn) {
        $consent = [Windows.Forms.MessageBox]::Show(
            "Для подключения к этому серверу ECHO нужен Radmin VPN.`n`nСкачать официальный установщик Famatech и открыть его?",
            'Подключение ECHO',
            [Windows.Forms.MessageBoxButtons]::YesNo,
            [Windows.Forms.MessageBoxIcon]::Question
        )
        if ($consent -ne [Windows.Forms.DialogResult]::Yes) { exit 0 }
        Install-RadminVpn
        if (Test-EchoConnection) { exit 0 }
        $vpn = Find-RadminGui
        if (!$vpn) { throw 'Radmin VPN ещё не готов. Если установщик попросил перезагрузку, перезагрузите компьютер.' }
    }

    Start-Process -FilePath $vpn -ArgumentList '/show' -WorkingDirectory (Split-Path -Parent $vpn)
    [Windows.Forms.MessageBox]::Show(
        "В Radmin VPN выберите «Подключиться к сети» и вкладку «Частная сеть».`n`nИмя сети: xenon89126`nПароль указан в инструкции ECHO на GitHub.`n`nПосле входа в сеть завершите установку и откройте ECHO.",
        'Первое подключение ECHO',
        [Windows.Forms.MessageBoxButtons]::OK,
        [Windows.Forms.MessageBoxIcon]::Information
    ) | Out-Null
    exit 0
} catch {
    [Windows.Forms.MessageBox]::Show(
        "$($_.Exception.Message)`n`nECHO уже установлен. Инструкция по подключению есть на GitHub.",
        'Настройка Radmin VPN',
        [Windows.Forms.MessageBoxButtons]::OK,
        [Windows.Forms.MessageBoxIcon]::Warning
    ) | Out-Null
    exit 0
}
