$csvPath = Join-Path $PSScriptRoot 'AccessKey.csv'
if (-not (Test-Path $csvPath)) {
  throw "AccessKey.csv not found: $csvPath"
}

$row = Import-Csv $csvPath | Select-Object -First 1
$accessKeyId = [string]$row.'AccessKey ID'
$accessKeySecret = [string]$row.'AccessKey Secret'

if (-not $accessKeyId -or -not $accessKeySecret) {
  throw "AccessKey.csv must contain AccessKey ID and AccessKey Secret"
}

$content = @"
ALIBABA_CLOUD_ACCESS_KEY_ID=$accessKeyId
ALIBABA_CLOUD_ACCESS_KEY_SECRET=$accessKeySecret
"@

Set-Clipboard -Value $content
Write-Output "Aliyun environment variables copied to clipboard. Do not paste them into source files."
