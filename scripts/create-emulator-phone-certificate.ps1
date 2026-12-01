param(
  [Parameter(Mandatory = $true)]
  [string]$IpAddress
)

$ErrorActionPreference = 'Stop'
$parsedIp = [System.Net.IPAddress]::Parse($IpAddress)
if ($parsedIp.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) {
  throw 'Informe um endereço IPv4 privado da rede local.'
}

$octets = $IpAddress.Split('.') | ForEach-Object { [int]$_ }
$isPrivateIpv4 = $octets.Count -eq 4 -and (
  $octets[0] -eq 10 `
  -or ($octets[0] -eq 172 -and $octets[1] -ge 16 -and $octets[1] -le 31) `
  -or ($octets[0] -eq 192 -and $octets[1] -eq 168)
)
if (-not $isPrivateIpv4) {
  throw 'O certificado só pode ser criado para um IPv4 privado (10/8, 172.16/12 ou 192.168/16).'
}

$outputDirectory = Join-Path (Split-Path -Parent $PSScriptRoot) '.local\phone-test'
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
$currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$icacls = Join-Path $env:SystemRoot 'System32\icacls.exe'
$rootCertificate = $null
$serverCertificate = $null

& $icacls $outputDirectory /inheritance:r /grant:r "${currentUser}:(OI)(CI)F" /C | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw 'Não foi possível restringir o diretório do certificado ao usuário atual.'
}

$rootPath = Join-Path $outputDirectory 'phone-test-root.cer'
$serverPath = Join-Path $outputDirectory 'phone-test-server.pfx'
$passwordPath = Join-Path $outputDirectory 'phone-test-server-password.txt'
$pemPath = Join-Path $outputDirectory 'phone-test-root.pem'
$storePath = 'Cert:\CurrentUser\My'

foreach ($file in Get-ChildItem -LiteralPath $outputDirectory -File) {
  & $icacls $file.FullName /inheritance:r /grant:r "${currentUser}:F" /C | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "Não foi possível restringir $($file.Name) ao usuário atual."
  }
}

try {
  $rootCertificate = New-SelfSignedCertificate `
    -Type Custom `
    -Subject 'CN=Eclochick Emulator Phone Test CA' `
    -KeyAlgorithm RSA `
    -KeyLength 3072 `
    -KeyExportPolicy Exportable `
    -KeyUsage CertSign, CRLSign `
    -KeyUsageProperty Sign `
    -HashAlgorithm SHA256 `
    -NotAfter (Get-Date).AddMonths(3) `
    -TextExtension @('2.5.29.19={critical}{text}ca=1&pathlength=0') `
    -CertStoreLocation $storePath

  $serverCertificate = New-SelfSignedCertificate `
    -Type Custom `
    -Subject "CN=$IpAddress" `
    -Signer $rootCertificate `
    -KeyAlgorithm RSA `
    -KeyLength 2048 `
    -KeyExportPolicy Exportable `
    -KeyUsage DigitalSignature, KeyEncipherment `
    -KeyUsageProperty Sign `
    -HashAlgorithm SHA256 `
    -NotAfter (Get-Date).AddDays(30) `
    -TextExtension @(
      "2.5.29.17={text}IPAddress=$IpAddress&DNS=localhost"
      '2.5.29.19={critical}{text}ca=0'
      '2.5.29.37={text}1.3.6.1.5.5.7.3.1'
    ) `
    -CertStoreLocation $storePath

  $randomBytes = [byte[]]::new(32)
  $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $random.GetBytes($randomBytes)
  $password = [Convert]::ToBase64String($randomBytes)
  $random.Dispose()
  $securePassword = ConvertTo-SecureString $password -AsPlainText -Force

  Export-PfxCertificate `
    -Cert $serverCertificate `
    -FilePath $serverPath `
    -Password $securePassword `
    -ChainOption EndEntityCertOnly `
    -Force | Out-Null
  Set-Content -Path $passwordPath -Value $password -Encoding ASCII -NoNewline
  $rootCertificate | Export-Certificate -FilePath $rootPath -Type CERT -Force | Out-Null
  $rootCertificate | Format-List Subject, Thumbprint, NotAfter
  $pem = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($rootPath), [Base64FormattingOptions]::InsertLineBreaks)
  @(
    '-----BEGIN CERTIFICATE-----'
    $pem
    '-----END CERTIFICATE-----'
  ) | Set-Content -Path $pemPath -Encoding ASCII

  & $icacls $outputDirectory /inheritance:r /grant:r "${currentUser}:(OI)(CI)F" /C | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw 'Não foi possível restringir os arquivos do certificado ao usuário atual.'
  }
  foreach ($file in Get-ChildItem -LiteralPath $outputDirectory -File) {
    & $icacls $file.FullName /inheritance:r /grant:r "${currentUser}:F" /C | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "Não foi possível restringir $($file.Name) ao usuário atual."
    }
  }

  Write-Output "Certificado HTTPS local criado para $IpAddress."
  Write-Output "Certificado público para instalar no celular: $rootPath"
  Write-Output 'A chave privada e a senha ficam apenas em .local/phone-test/.'
} finally {
  if ($serverCertificate) {
    Remove-Item -LiteralPath (Join-Path $storePath $serverCertificate.Thumbprint) -ErrorAction SilentlyContinue
  }
  if ($rootCertificate) {
    Remove-Item -LiteralPath (Join-Path $storePath $rootCertificate.Thumbprint) -ErrorAction SilentlyContinue
  }
}
