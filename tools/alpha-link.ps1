# Resume or stop an already provisioned private alpha on this PC.
param([switch]$Stop)
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  function Invoke-AlphaCompose {
    & docker compose --env-file .env.alpha -f compose.alpha.yaml @args
    if($LASTEXITCODE -ne 0){throw 'Alpha Docker command failed'}
  }
  if($Stop){
    Invoke-AlphaCompose --profile share stop
    return
  }
  if(!(Test-Path .env.alpha-gate -PathType Leaf) -or !(Test-Path .env.invite -PathType Leaf)){throw 'Missing private gate configuration'}
  Invoke-AlphaCompose up -d --wait gate
  Invoke-AlphaCompose up -d --no-deps tunnel
  $domain=$null
  $id=Invoke-AlphaCompose ps -q tunnel
  if(!$id){throw 'Tunnel not running'}
  $since=docker inspect --format '{{.State.StartedAt}}' $id
  if(!$since){throw 'Missing tunnel start time'}
  for($i=0;$i -lt 30;$i++){
    $logs=(Invoke-AlphaCompose logs --since $since --no-color tunnel) -join "`n"
    if($logs -match 'failed to request quick Tunnel'){throw 'Cloudflare could not register a temporary link'}
    if($logs -match '\|\s+https://((?!api\.)[a-z0-9-]+\.trycloudflare\.com)/?\s+\|'){
      $domain=$Matches[1]
      break
    }
    Start-Sleep -Seconds 1
  }
  if(!$domain){throw 'Temporary address unavailable'}
  $lines=Get-Content .env.alpha | Where-Object {$_ -notmatch '^ALPHA_HOST='}
  Set-Content .env.alpha -Value (@($lines)+@("ALPHA_HOST="+$domain)) -Encoding ascii
  Invoke-AlphaCompose up -d --no-deps --wait game
  Write-Output "https://$domain"
} finally {Pop-Location}
