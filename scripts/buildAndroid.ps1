param([string]$OnlineServerUrl=$env:CSA_ONLINE_SERVER_URL)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk=$env:ANDROID_SDK_ROOT }
if (!$sdk) { $sdk=Join-Path $env:USERPROFILE 'AppData\Local\Android\Sdk' }
if (!(Test-Path -LiteralPath (Join-Path $sdk 'platforms\android-36\android.jar'))) { throw 'Instale Android SDK Platform 36.' }
$java = $env:JAVA_HOME
if (!$java -or !(Test-Path -LiteralPath (Join-Path $java 'bin\javac.exe'))) {
    $local=Join-Path $env:USERPROFILE 'tools\jdk-21-csa'
    $java=Get-ChildItem -LiteralPath $local -Directory -ErrorAction SilentlyContinue | Where-Object {Test-Path (Join-Path $_.FullName 'bin\javac.exe')} | Select-Object -First 1 -ExpandProperty FullName
}
if (!$java) { throw 'Defina JAVA_HOME para um JDK 21 ou superior.' }
$ver=(& (Join-Path $java 'bin\javac.exe') -version 2>&1 | Out-String)
if ($ver -notmatch 'javac (2[1-9]|[3-9][0-9])(?:\.|\s)') { throw "JDK 21 ou superior necessário: $ver" }
$env:JAVA_HOME=$java; $env:ANDROID_HOME=$sdk; $env:ANDROID_SDK_ROOT=$sdk
$env:CSA_CLIENT_OUTPUT='android-client'
$env:CSA_ONLINE_SERVER_URL=$OnlineServerUrl
$domain=''
if($OnlineServerUrl){
    $uri=[Uri]$OnlineServerUrl
    if(!$uri.IsAbsoluteUri -or $uri.Scheme -notin @('https','http') -or $uri.AbsolutePath -ne '/' -or $uri.Query -or $uri.Fragment -or $uri.UserInfo){throw 'Use apenas a origem HTTP(S) do servidor.'}
    if($uri.Scheme -eq 'http'){
        if($uri.Host -notmatch '^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$'){throw 'HTTP sem TLS só é permitido em IP privado de LAN.'}
        $domain=$uri.Host
    }
}
$xmlDir=Join-Path $root 'android\app\src\debug\res\xml'
New-Item -ItemType Directory -Force -Path $xmlDir | Out-Null
$extra=if($domain){'<domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">'+$domain+'</domain></domain-config>'}else{''}
$xml='<?xml version="1.0" encoding="utf-8"?><network-security-config><base-config cleartextTrafficPermitted="false"/>'+$extra+'</network-security-config>'
[IO.File]::WriteAllText((Join-Path $xmlDir 'network_security_config.xml'),$xml,[Text.UTF8Encoding]::new($false))
npm run build:client
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
npx cap sync android
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
if(!$env:CSA_ANDROID_BUILD_ROOT){
    $env:CSA_ANDROID_BUILD_ROOT=Join-Path $env:USERPROFILE 'AppData\Local\ArcanexoAndroidBuild'
}
$cache=Join-Path $env:CSA_ANDROID_BUILD_ROOT 'gradle-cache'
Push-Location android
try { & .\gradlew.bat --no-daemon --project-cache-dir $cache assembleDebug; if($LASTEXITCODE -ne 0){exit $LASTEXITCODE} }
finally { Pop-Location }
# Validate and publish the signed native APK and an atomic update manifest.
node scripts/publishAndroidApk.js
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
