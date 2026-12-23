@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem ---- 找一个可用的 node：PATH > 常见安装目录 > 打包运行时 ----
set "NODE_EXE="
where node >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_EXE if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"

if /i "%~1"=="--check" (
  if defined NODE_EXE (echo NODE_EXE=%NODE_EXE%) else (echo NODE_EXE=NOT_FOUND)
  exit /b 0
)

if not defined NODE_EXE (
  echo.
  echo 未检测到 Node.js，请先安装 Node 20 或更高版本：https://nodejs.org
  echo.
  pause
  exit /b 1
)

rem ---- SQLite 依赖：首次运行如缺 better-sqlite3，尝试用 npm 自动安装 ----
if not exist "node_modules\better-sqlite3\package.json" (
  echo.
  echo 首次启动：正在安装 SQLite 依赖 better-sqlite3 ...
  where npm >nul 2>nul
  if errorlevel 1 (
    echo 未检测到 npm，请先执行 npm install 后再启动。
    pause
    exit /b 1
  )
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo npm install 失败，请检查网络后重试。
    pause
    exit /b 1
  )
)

echo.
echo 正在启动 AI伴游 · 可交付演示服务 ...
echo 服务地址：http://127.0.0.1:8787   （Ctrl+C 停止）
echo 模型引擎：DeepSeek 主模型（根目录 .env 仅在服务端读取）→ 可选 GLM 备用 → 本地规则
echo 未配置 DEEPSEEK_API_KEY 时会自动使用本地规则，全部功能照常可用。
echo 密钥安全：不要把 .env 提交或发给小程序；详见 README。
echo.
start "" http://127.0.0.1:8787
"%NODE_EXE%" server/server.js
pause
