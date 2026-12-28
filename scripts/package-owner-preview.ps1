# JR Roofing Intelligence — Windows owner-preview packaging
# Creates a tracked-source ZIP for local use. Review tracked content before distributing.
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot ".."))
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw "Git is required to create a clean preview ZIP." }
$branch = (& git branch --show-current).Trim()
if ($branch -ne "main") { throw "Preview releases must be packaged from verified main, not $branch" }
$changes = & git status --porcelain
if ($LASTEXITCODE -ne 0) { throw "Could not verify a clean preview checkout. Packaging cancelled." }
if ($changes.Length -gt 0) { throw "Uncommitted changes detected. Packaging cancelled." }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js 24+ is required for archive preflight." }
$commit = & git rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0 -or $commit -notmatch "^(?:[0-9a-f]{40}|[0-9a-f]{64})$") { throw "Could not resolve the preview commit." }
& node scripts/preview-archive-policy.ts $commit
if ($LASTEXITCODE -ne 0) { throw "Preview archive path/type preflight failed." }
$sha = (& git rev-parse --short $commit).Trim()
$target = Join-Path (Get-Location) "JR-Roofing-Owner-Preview-$sha.zip"
if (Test-Path $target) { throw "Archive already exists: $target" }
& git archive --format=zip "--output=$target" $commit
if ($LASTEXITCODE -ne 0) { throw "Git archive failed." }
Write-Host "Created $target"
Write-Host "This archive contains source and a Windows launcher. Node.js 24+ is required."
Write-Host "Path/type checks passed. Review tracked content for private records and secrets before sharing."
