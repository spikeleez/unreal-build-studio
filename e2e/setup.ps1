$ErrorActionPreference = "Stop"
$PSNativeCommandUseErrorActionPreference = $true
$here = $PSScriptRoot
New-Item -ItemType Directory -Force C:\fake\uat, C:\fake\steam, C:\fake\out, C:\fake\appdata, C:\fake\sdk\tools\ContentBuilder\builder, C:\fake\sdk\tools\ContentBuilder\scripts, C:\fake\UE_5.9\Engine\Build\BatchFiles | Out-Null
rustc -O "$here\fakes\steamcmd.rs" -o C:\fake\sdk\tools\ContentBuilder\builder\steamcmd.exe
rustc -O "$here\fakes\fakeuat.rs" -o C:\fake\UE_5.9\Engine\Build\BatchFiles\fakeuat.exe
Set-Content C:\fake\UE_5.9\Engine\Build\BatchFiles\RunUAT.bat "@echo off`r`n`"%~dp0fakeuat.exe`" %*`r`nexit /b %ERRORLEVEL%"
Set-Content C:\fake\UE_5.9\Engine\Build\Build.version '{"MajorVersion":5,"MinorVersion":9,"PatchVersion":0,"Changelist":1,"BranchName":"++UE5+Release-5.9"}'
New-Item -Force "HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.9" | Out-Null
Set-ItemProperty "HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.9" InstalledDirectory "C:\fake\UE_5.9"

git config --global user.name "Dev"
git config --global user.email "dev@example.com"
git config --global core.autocrlf false
git init -q --bare -b develop C:\fake\remote.git
git clone -q C:\fake\remote.git C:\fake\EggSmash 2>$null
Set-Location C:\fake\EggSmash
git checkout -q -B develop
New-Item -ItemType Directory -Force Config, Content\Maps, Source | Out-Null
Set-Content EggSmash.uproject '{"FileVersion":3,"EngineAssociation":"5.9","Modules":[{"Name":"EggSmash","Type":"Runtime"}]}'
Set-Content Config\DefaultGame.ini "[/Script/EngineSettings.GeneralProjectSettings]`nProjectName=Egg Smash`nProjectVersion=0.1.0.0"
Set-Content Config\DefaultEngine.ini "[/Script/EngineSettings.GameMapsSettings]`nGameDefaultMap=/Game/Maps/Arena"
Set-Content Source\EggSmashGame.Target.cs "Type = TargetType.Game;"
Set-Content Source\EggSmashEditor.Target.cs "Type = TargetType.Editor;"
Set-Content Content\Maps\Arena.umap "map"
Set-Content Content\Maps\MainMenu.umap "map"
Set-Content Content\branch.txt "develop-1"
Set-Content .gitignore "Saved/`nIntermediate/`nBinaries/"
git add -A; git commit -q -m "Projeto inicial"; git push -q -u origin develop
git checkout -q -b feature/new-arena; Set-Content Content\branch.txt "feature-1"; git commit -q -am "Arena nova"; git push -q -u origin feature/new-arena
git checkout -q develop
git branch -q -D feature/new-arena
# A teammate pushes to develop, so the local copy is one commit behind.
git clone -q C:\fake\remote.git C:\fake\teammate 2>$null
Set-Location C:\fake\teammate
Set-Content Content\branch.txt "develop-2"; git commit -q -am "Ajuste do colega"; git push -q origin develop
Set-Location C:\fake\EggSmash
git fetch -q
Set-Content Content\rascunho.txt "arquivo local sem commit"
git status --short --branch

# WebView2 ignores the environment variable in some elevated processes; the policy key always applies.
foreach ($hive in 'HKLM:', 'HKCU:') {
  $key = "$hive\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"
  New-Item $key -Force | Out-Null
  Set-ItemProperty $key 'unreal-build-studio.exe' '--remote-debugging-port=9222'
}
# Google Drive on this machine, for the app and nobody else.
New-Item C:\fake\drive -ItemType Directory -Force | Out-Null
$openssl = 'C:\Program Files\Git\usr\bin\openssl.exe'
& $openssl req -x509 -newkey rsa:2048 -nodes -days 2 -keyout C:\fake\drive\key.pem -out C:\fake\drive\cert.pem -subj '/CN=www.googleapis.com' -addext 'subjectAltName=DNS:www.googleapis.com,DNS:oauth2.googleapis.com' 2>$null
Import-Certificate -FilePath C:\fake\drive\cert.pem -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
Add-Content C:\Windows\System32\drivers\etc\hosts "`n127.0.0.1 www.googleapis.com`n127.0.0.1 oauth2.googleapis.com"
exit 0
