$ErrorActionPreference = "Stop"

$root = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\practice-platform"
$qFile = Join-Path $root "data\questions.js"
$requiredFiles = @("index.html", "styles.css", "app.js", "manifest.json", "data\questions.js")

$errors = @()

Write-Output "=== OneStack QA Verification Gate ==="

# 1. Check required files exist & non-empty
foreach ($rf in $requiredFiles) {
    $p = Join-Path $root $rf
    if (-not (Test-Path -LiteralPath $p)) {
        $errors += "MISSING FILE: $rf"
    } else {
        $len = (Get-Item -LiteralPath $p).Length
        if ($len -lt 100) {
            $errors += "FILE TOO SMALL: $rf ($len bytes)"
        } else {
            Write-Output "[PASS] File exists: $rf ($len bytes)"
        }
    }
}

if ($errors.Count -gt 0) {
    $errors | ForEach-Object { Write-Output "[FAIL] $_" }
    exit 1
}

# 2. Extract JSON payload from window.QUIZ_BANK = {...};
$raw = [System.IO.File]::ReadAllText($qFile, [System.Text.Encoding]::UTF8)
$prefix = "window.QUIZ_BANK ="
$idx = $raw.IndexOf($prefix)
if ($idx -lt 0) {
    Write-Output "[FAIL] questions.js missing window.QUIZ_BANK assignment"
    exit 1
}
$jsonText = $raw.Substring($idx + $prefix.Length).Trim()
if ($jsonText.EndsWith(";")) {
    $jsonText = $jsonText.Substring(0, $jsonText.Length - 1).Trim()
}

try {
    $bank = $jsonText | ConvertFrom-Json
    Write-Output "[PASS] questions.js valid JSON payload"
} catch {
    Write-Output "[FAIL] Invalid JSON in questions.js: $($_.Exception.Message)"
    exit 1
}

$total = $bank.questions.Count
Write-Output "[INFO] Total questions: $total"
if ($total -lt 150) {
    $errors += "Question count too low: $total (expected >= 150)"
}

# 3. Validate each question
$idSet = @{}
$lessonCounts = @{}
$sourceCounts = @{}
$catCounts = @{}

$badCount = 0
foreach ($q in $bank.questions) {
    if (-not $q.id -or $idSet.ContainsKey($q.id)) {
        $badCount++
        if ($badCount -le 5) { $errors += "Duplicate or missing id: $($q.id)" }
    } else {
        $idSet[$q.id] = $true
    }
    if (-not $q.stem -or $q.stem.Trim().Length -lt 4) {
        $badCount++
        if ($badCount -le 5) { $errors += "Short/empty stem on $($q.id)" }
    }
    if ($q.stem -match "編號：|難易度：|認知向度：|出處：") {
        $badCount++
        if ($badCount -le 5) { $errors += "Leaked metadata in stem on $($q.id): $($q.stem)" }
    }
    if (-not $q.options -or $q.options.Count -lt 2) {
        $badCount++
        if ($badCount -le 5) { $errors += "Invalid options on $($q.id)" }
    }
    if ($null -eq $q.answer -or $q.answer -lt 0 -or $q.answer -ge $q.options.Count) {
        $badCount++
        if ($badCount -le 5) { $errors += "Out-of-range answer ($($q.answer)) on $($q.id)" }
    }
    foreach ($opt in $q.options) {
        if (-not $opt -or $opt.Trim().Length -eq 0) {
            $badCount++
            if ($badCount -le 5) { $errors += "Empty option text on $($q.id)" }
        }
    }

    $lid = $q.lessonId
    if (-not $lessonCounts.ContainsKey($lid)) { $lessonCounts[$lid] = 0 }
    $lessonCounts[$lid]++

    $src = $q.source
    if (-not $sourceCounts.ContainsKey($src)) { $sourceCounts[$src] = 0 }
    $sourceCounts[$src]++

    $cat = $q.category
    if (-not $catCounts.ContainsKey($cat)) { $catCounts[$cat] = 0 }
    $catCounts[$cat]++
}

if ($badCount -eq 0) {
    Write-Output "[PASS] All $total questions passed schema & answer-range validation"
}

# 4. Check lesson coverage (must include L07-L12, R3, R4, RD2)
$mustHave = @("L07", "L08", "L09", "R3", "L10", "L11", "L12", "R4", "RD2")
Write-Output ""
Write-Output "--- Lesson Coverage ---"
foreach ($m in $mustHave) {
    $c = if ($lessonCounts.ContainsKey($m)) { $lessonCounts[$m] } else { 0 }
    if ($c -eq 0) {
        $errors += "Missing questions for lesson: $m"
        Write-Output "[FAIL] $m : 0"
    } else {
        Write-Output "[PASS] $m : $c questions"
    }
}
if ($lessonCounts.ContainsKey("MIX")) {
    Write-Output "[PASS] MIX : $($lessonCounts["MIX"]) questions"
}

Write-Output ""
Write-Output "--- Source Breakdown ---"
foreach ($k in ($sourceCounts.Keys | Sort-Object)) {
    Write-Output "  $k : $($sourceCounts[$k])"
}

Write-Output ""
Write-Output "--- Category Breakdown ---"
foreach ($k in ($catCounts.Keys | Sort-Object)) {
    Write-Output "  $k : $($catCounts[$k])"
}

if ($errors.Count -gt 0) {
    Write-Output ""
    Write-Output "=== VERIFICATION FAILED ($($errors.Count) issues) ==="
    $errors | ForEach-Object { Write-Output "  - $_" }
    exit 1
}

Write-Output ""
Write-Output "=== ALL CHECKS PASSED (GREEN) ==="
exit 0
