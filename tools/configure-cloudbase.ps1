# 在项目外用安全方式写入 CloudBase Agent 的本地密钥配置。
# 运行（Windows PowerShell 5.1 可直接用）：powershell -NoProfile -ExecutionPolicy Bypass -File tools\configure-cloudbase.ps1
# 文件写入 %USERPROFILE%\.ai-travel\cloudbase.env，永远不会进入本仓库。
param([string]$AgentId = 'agt-travel-3gy0ujg94aa89970')
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:USERPROFILE '.ai-travel'
$file = Join-Path $dir 'cloudbase.env'
Write-Host '== 配置腾讯云开发 CloudBase Agent =='
Write-Host 'API Key 在 CloudBase 控制台 -> 设置 -> API Keys 创建（只赋所需权限）。'
Write-Host '不要把 Key 发给别人、贴进聊天、截图或 project 目录。'
$envId = (Read-Host -Prompt 'CloudBase 环境 ID').Trim()
if ([string]::IsNullOrWhiteSpace($envId)) { throw '环境 ID 不能为空' }
$agent = (Read-Host -Prompt ('Agent ID（回车用 ' + $AgentId + '）')).Trim()
if ([string]::IsNullOrWhiteSpace($agent)) { $agent = $AgentId }
$secure = Read-Host -Prompt 'CloudBase 环境 API Key（输入不显示）' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if ([string]::IsNullOrWhiteSpace($key)) { throw 'API Key 不能为空' }
if ($key -match '[\r\n]' -or $envId -match '[\r\n]' -or $agent -match '[\r\n]') { throw '配置值包含非法换行' }
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$lines = @(
  '# 仅本机使用；禁止上传到 GitHub。由 server/load-env.js 读取，位于项目外。',
  ('CLOUDBASE_API_KEY=' + $key),
  ('CLOUDBASE_ENV_ID=' + $envId),
  ('CLOUDBASE_AGENT_ID=' + $agent)
)
Set-Content -LiteralPath $file -Value $lines -Encoding UTF8
try {
  $acl = Get-Acl -LiteralPath $file
  $acl.SetAccessRuleProtection($true, $false)
  $rule = New-Object System.Security.AccessControl.FileSystemAccessRule([System.Security.Principal.WindowsIdentity]::GetCurrent().Name, 'FullControl', 'Allow')
  $acl.AddAccessRule($rule)
  Set-Acl -LiteralPath $file -AclObject $acl
} catch { Write-Host ('提示：文件已写入，但限制 ACL 失败：' + $_.Exception.Message) }
Write-Host ('已写入 ' + $file + '（位于项目外）。请重新运行 npm start。')
Write-Host '检查：浏览器打开 http://127.0.0.1:8787/api/health -> providers.cloudbase.configured 应为 true。'
