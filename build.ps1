param([string]$Sdk=$env:ANDROID_HOME)
$ErrorActionPreference='Stop'
if(!$Sdk -or !$env:JAVA_HOME){throw 'Set ANDROID_HOME and JAVA_HOME.'}
$bt=Join-Path $Sdk 'build-tools/36.0.0'
if(!(Test-Path -LiteralPath "$bt/aapt2.exe")){$bt=Join-Path $Sdk 'build/android-16'}
$android=Join-Path $Sdk 'platforms/android-36/android.jar'
if(!(Test-Path -LiteralPath $android)){$android=Join-Path $Sdk 'platform/android-36/android.jar'}
$java=Join-Path $env:JAVA_HOME 'bin/java.exe'
function Invoke-AndroidTool([string]$File,[string[]]$Options){
    & $File @Options
    if($LASTEXITCODE -ne 0){throw "$([IO.Path]::GetFileName($File)) failed ($LASTEXITCODE)"}
}
Set-Location -LiteralPath $PSScriptRoot
$dist=Join-Path $PSScriptRoot 'dist'
$build=Join-Path $PSScriptRoot ('build/'+[guid]::NewGuid().ToString('N'))
$classes=Join-Path $build 'classes'
New-Item -ItemType Directory -Path $classes -Force |Out-Null
New-Item -ItemType Directory -Path $dist -Force |Out-Null
$apk=Join-Path $dist 'Dooramp-95-Launcher.apk'
Invoke-AndroidTool "$bt/aapt2.exe" @('compile','--dir','res','-o',"$build/resources.zip")
Invoke-AndroidTool "$bt/aapt2.exe" @('link','--manifest','AndroidManifest.xml','-I',$android,'-o',"$build/package.apk","$build/resources.zip")
$source=Get-ChildItem -Path 'src/*.java' | ForEach-Object FullName
Invoke-AndroidTool "$env:JAVA_HOME/bin/javac.exe" (@('-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-bootclasspath',"$android;$bt/core-lambda-stubs.jar",'-d',$classes)+$source)
$bytecode=Get-ChildItem -Path $classes -Filter '*.class' -Recurse|ForEach-Object FullName
Invoke-AndroidTool $java (@('-cp',"$bt/lib/d8.jar",'com.android.tools.r8.D8','--release','--lib',$android,'--min-api','26','--output',$build)+$bytecode)
$package=[IO.Compression.ZipFile]::Open("$build/package.apk",[IO.Compression.ZipArchiveMode]::Update)
try{
    # Package slash-separated asset paths even when running AAPT2 on Windows.
    foreach($root in 'assets','private'){
        $parent=Join-Path $PSScriptRoot $root
        foreach($item in Get-ChildItem -LiteralPath $parent -File -Recurse){
            $rel=$item.FullName.Substring($parent.Length+1).Replace('\','/')
            $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($package,$item.FullName,('assets/'+$rel),[IO.Compression.CompressionLevel]::Optimal)
        }
    }
    $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($package,"$build/classes.dex",'classes.dex',[IO.Compression.CompressionLevel]::Optimal) }finally{$package.Dispose()}
Invoke-AndroidTool "$bt/zipalign.exe" @('-f','-p','4',"$build/package.apk","$build/aligned.apk")

# Keep the same Android certificate for future updates. Never distribute this directory.
$keyDir=Join-Path $env:LOCALAPPDATA 'Dooramp95/AndroidSigning'
New-Item -ItemType Directory -Path $keyDir -Force|Out-Null
$key=Join-Path $keyDir 'dooramp95.p12'
$secret=Join-Path $keyDir 'signing.dpapi'
if(!(Test-Path -LiteralPath $secret)){
    if(Test-Path -LiteralPath $key){throw 'Restore the matching password for the existing Android key.'}
    $raw=New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($raw)
    $pw=ConvertTo-SecureString ([Convert]::ToBase64String($raw)) -AsPlainText -Force
    [IO.File]::WriteAllText($secret,(ConvertFrom-SecureString $pw))
}
$stored=ConvertTo-SecureString ([IO.File]::ReadAllText($secret))
$env:DOORAMP_SIGN_PASSWORD=([System.Net.NetworkCredential]::new('',$stored)).Password
try{
    if(!(Test-Path -LiteralPath $key)){
        Invoke-AndroidTool "$env:JAVA_HOME/bin/keytool.exe" @('-genkeypair','-storetype','PKCS12','-keystore',$key,'-storepass:env','DOORAMP_SIGN_PASSWORD','-alias','dooramp95','-keyalg','RSA','-keysize','3072','-validity','12000','-dname','CN=Dooramp 95, O=Dooramp')
    }
    Invoke-AndroidTool $java @('-jar',"$bt/lib/apksigner.jar",'sign','--ks',$key,'--ks-key-alias','dooramp95','--ks-pass','env:DOORAMP_SIGN_PASSWORD','--out',"$build/signed.apk","$build/aligned.apk")
}finally{Remove-Item Env:DOORAMP_SIGN_PASSWORD}
Invoke-AndroidTool $java @('-jar',"$bt/lib/apksigner.jar",'verify','--verbose','--print-certs',"$build/signed.apk")
Invoke-AndroidTool "$bt/zipalign.exe" @('-c','4',"$build/signed.apk")
Copy-Item -LiteralPath "$build/signed.apk" -Destination $apk
$hash=(Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$apk.sha256",$hash+'  Dooramp-95-Launcher.apk')
"APK size $((Get-Item -LiteralPath $apk).Length) bytes"
"SHA-256 $hash"
