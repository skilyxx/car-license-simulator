# 上传 Steam 构建（Windows PowerShell）
# 必需环境变量：
#   $env:STEAM_APPID      真实 AppID
#   $env:STEAM_DEPOT_ID   Steamworks 中配置的 Depot ID
#   $env:STEAM_USER       Steamworks 账号（密码由 steamcmd 交互输入）
#   $env:STEAMCMD         steamcmd.exe 路径（可选，默认 steamcmd）
$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SteamRoot = Split-Path -Parent $ScriptDir
$AppId = $env:STEAM_APPID
$Depot = $env:STEAM_DEPOT_ID
$User  = $env:STEAM_USER
$SteamCmd = if ($env:STEAMCMD) { $env:STEAMCMD } else { 'steamcmd' }

function Fail([string]$msg) { throw "上传失败：$msg" }

Write-Host "[1/5] 预检参数"
if ($AppId -notmatch '^\d+$') { Fail '请设置 $env:STEAM_APPID' }
if ($Depot -notmatch '^\d+$') { Fail '请设置 $env:STEAM_DEPOT_ID' }
if (-not $User) { Fail '请设置 $env:STEAM_USER' }
if (-not (Get-Command $SteamCmd -ErrorAction SilentlyContinue)) { Fail "未找到 steamcmd：$SteamCmd" }

Write-Host "[2/5] 检查构建产物"
$Unpacked = Join-Path $SteamRoot 'dist\win-unpacked'
if (-not (Test-Path $Unpacked)) { Fail '找不到 dist\win-unpacked，请先执行 build.ps1' }
$exe = Get-ChildItem -Path $Unpacked -Filter *.exe -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) { Fail 'win-unpacked 中没有 exe' }
$appFile = Join-Path $Unpacked 'steam_appid.txt'
if (-not (Test-Path $appFile)) { Fail 'exe 旁缺少 steam_appid.txt' }
if ((Get-Content $appFile -Raw).Trim() -ne $AppId) { Fail 'exe 旁 AppID 与 STEAM_APPID 不一致，请重新构建' }

Write-Host "[3/5] 生成上传暂存目录（移除开发用 steam_appid.txt）"
$staging = Join-Path $SteamRoot 'dist\upload-staging'
if (Test-Path $staging) { Remove-Item -Path $staging -Recurse -Force }
New-Item -ItemType Directory -Force -Path $staging | Out-Null
Copy-Item -Path (Join-Path $Unpacked '*') -Destination $staging -Recurse -Force
$devAppId = Join-Path $staging 'steam_appid.txt'
if (Test-Path $devAppId) { Remove-Item -Path $devAppId -Force }

$outDir = Join-Path $SteamRoot 'dist\buildoutput'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$contentRoot = ($staging -replace '\\','/')
$output = ($outDir -replace '\\','/')
$vdfPath = Join-Path $SteamRoot "dist\app_build_$AppId.vdf"
$template = Get-Content (Join-Path $ScriptDir 'app_build.vdf.template') -Raw
$vdf = $template.Replace('__APPID__',$AppId).
                 Replace('__DEPOTID__',$Depot).
                 Replace('__CONTENTROOT__',$contentRoot).
                 Replace('__OUTPUT__',$output).
                 Replace('__DESC__','Subject2 Physics Lab v2.0.0')
Set-Content -Path $vdfPath -Value $vdf -Encoding ascii
Write-Host "  VDF: $vdfPath"

Write-Host "[4/5] 二次确认"
Write-Host "  将把 $contentRoot 上传到 AppID $AppId / Depot $Depot"
$confirm = Read-Host '确认无误请输入 YES'
if ($confirm -ne 'YES') { Fail '已取消' }

Write-Host "[5/5] 上传（密码 / Steam Guard 由 steamcmd 交互输入）"
& $SteamCmd +login $User +run_app_build $vdfPath +quit
if ($LASTEXITCODE -ne 0) { Fail 'steamcmd 返回非零退出码' }

Write-Host "上传结束。请到 Steamworks > SteamPipe > 生成版本，把 default 分支设为该构建。"
