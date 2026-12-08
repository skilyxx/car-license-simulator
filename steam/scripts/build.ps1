# 科目二物理实验室 Steam 版构建脚本（Windows PowerShell）
# 用法：$env:STEAM_APPID = "480"; .\scripts\build.ps1
$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SteamRoot = Split-Path -Parent $ScriptDir
$WebRoot   = Split-Path -Parent $SteamRoot
$AppId = if ($env:STEAM_APPID) { $env:STEAM_APPID } else { '480' }
# 当前环境可能把 Electron 变成纯 Node（ELECTRON_RUN_AS_NODE=1），必须清掉
$env:ELECTRON_RUN_AS_NODE = $null
# 本机直连 GitHub 不通，默认走 npmmirror；如需覆盖可自行设置环境变量
if (-not $env:ELECTRON_MIRROR) { $env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/' }
if (-not $env:ELECTRON_BUILDER_BINARIES_MIRROR) { $env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/' }

function Fail([string]$msg) { throw "构建失败：$msg" }

Write-Host "[1/9] 预检工具链"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail '未找到 node' }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail '未找到 npm' }
if ($AppId -notmatch '^\d+$') { Fail "STEAM_APPID 必须是数字，当前为：$AppId" }
foreach ($f in @('index.html','styles.css','game.js','render3d.js','physics-wasm.js','incidents.html','incidents.css','incidents.js')) {
  if (-not (Test-Path (Join-Path $WebRoot $f))) { Fail "网页源文件缺失：$WebRoot\$f" }
}

Write-Host "[2/9] 同步网页源码到 Steam 工程"
$webOut = Join-Path $SteamRoot 'web'
New-Item -ItemType Directory -Force -Path $webOut | Out-Null
foreach ($f in @('index.html','styles.css','game.js','render3d.js','physics-wasm.js','incidents.html','incidents.css','incidents.js')) {
  Copy-Item -Path (Join-Path $WebRoot $f) -Destination $webOut -Force
}

Write-Host "[3/9] 写入 AppID（测试默认 480）"
Set-Content -Path (Join-Path $SteamRoot 'steam_appid.txt') -Value $AppId -Encoding ascii

Write-Host "[4/9] 离线化检查：禁止外部 URL / CDN"
$hits = Get-ChildItem -Path $webOut -Recurse -Include *.html,*.js,*.css |
        Select-String -Pattern 'https?://|cdn\.'
if ($hits) {
  $hits | ForEach-Object { Write-Error $_.Line }
  Fail '发现外部依赖，Steam 要求全部资源本地且可离线运行'
}

Write-Host "[5/9] 安装依赖"
Push-Location $SteamRoot
try {
  & npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Fail 'npm install 失败' }

  Write-Host "[6/9] 生成图标与商店素材"
  & npx electron scripts/capture-assets.js
  if ($LASTEXITCODE -ne 0) { Fail '素材生成失败，无法继续打包' }

  Write-Host "[7/9] 打包 Windows x64"
  & npm run build:win
  if ($LASTEXITCODE -ne 0) { Fail 'Windows 包构建失败' }

  Write-Host "[8/9] 打包 Linux x64 解包目录并组装 deb"
  & npm run build:linux
  if ($LASTEXITCODE -ne 0) { Fail 'Linux 解包目录构建失败' }
  & python (Join-Path $WebRoot 'scripts\build-deb-local.py')
  if ($LASTEXITCODE -ne 0) { Fail 'deb 组装失败' }
} finally { Pop-Location }

Write-Host "[9/9] 校验产物"
$unpacked = Join-Path $SteamRoot 'dist\win-unpacked'
$exe = Get-ChildItem -Path $unpacked -Filter *.exe -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) { Fail '未找到生成的可执行文件' }
$appIdFile = Join-Path $exe.DirectoryName 'steam_appid.txt'
if (-not (Test-Path $appIdFile)) { Fail 'steam_appid.txt 未复制到 exe 同目录' }
if ((Get-Content $appIdFile -Raw).Trim() -ne $AppId) { Fail 'exe 旁 AppID 与构建参数不一致' }
# 不用 node require 拼路径：Windows 路径中的反斜杠在 JS 字符串里会被当转义符
$version = (Get-Content (Join-Path $SteamRoot 'package.json') -Raw | ConvertFrom-Json).version
if (-not $version) { Fail '无法读取 package.json 版本号' }
$zip = Get-Item -Path (Join-Path $SteamRoot "dist/Subject2Lab-$version-x64.zip") -ErrorAction SilentlyContinue
if (-not $zip -or $zip.Length -eq 0) { Fail "未找到本次构建版本的 zip 产物：$version" }

Write-Host "完成"
$deb = Get-Item -Path (Join-Path $SteamRoot "dist/Subject2Lab-$version-linux-amd64.deb") -ErrorAction SilentlyContinue
if (-not $deb -or $deb.Length -eq 0) { Fail "未找到本次构建版本的 deb 产物：$version" }
Write-Host "  EXE: $($exe.FullName)"
Write-Host "  ZIP: $($zip.FullName)"
Write-Host "  DEB: $($deb.FullName)"
Write-Host "  AppID: $AppId"
Write-Host "下一步：产物通过 scripts\publish-release.py 上传到 GitHub Releases，不放进仓库。"
