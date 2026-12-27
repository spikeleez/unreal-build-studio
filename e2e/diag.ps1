Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'webview|unreal-build' } | ForEach-Object { "$($_.ProcessId) $($_.Name) :: $($_.CommandLine)".Substring(0, [Math]::Min(700, "$($_.ProcessId) $($_.Name) :: $($_.CommandLine)".Length)) }
"listening: " + ((Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalPort }) -join ",")
Get-ChildItem 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients' -ErrorAction SilentlyContinue | ForEach-Object { "$($_.GetValue('name')) $($_.GetValue('pv'))" }
Get-Content C:\fake\out\app.log -Tail 20 -ErrorAction SilentlyContinue
Get-WinEvent -LogName Application -MaxEvents 5 -ErrorAction SilentlyContinue | Where-Object LevelDisplayName -eq 'Error' | ForEach-Object { $_.Message.Substring(0, [Math]::Min(500, $_.Message.Length)) }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save('C:\fake\out\desktop.jpg', [System.Drawing.Imaging.ImageFormat]::Jpeg)
