$ErrorActionPreference = "Stop"

$baseDir = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\01_第九冊"
$docxDir = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\practice-platform\extracted_docx"

$targets = @(
    @{ SubDir = "01_試題"; Pattern = "^(01_段考跨課次評量|1[1-9]_0[34]_)" },
    @{ SubDir = "02_習作"; Pattern = "^(0[89]_03_|10_03_|1[1-4]_04_)" },
    @{ SubDir = "03_素養題"; Pattern = "^(01_段考跨課次評量|1[0-7]_0[34]_)" }
)

Get-Process WINWORD -ErrorAction SilentlyContinue | Stop-Process -Force

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0

$count = 0
try {
    foreach ($t in $targets) {
        $srcDir = Join-Path $baseDir $t.SubDir
        $dstDir = Join-Path $docxDir $t.SubDir
        if (-not (Test-Path -LiteralPath $dstDir)) {
            New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
        }
        $files = Get-ChildItem -LiteralPath $srcDir -Filter "*.doc" | Where-Object { $_.BaseName -match $t.Pattern } | Sort-Object Name
        foreach ($f in $files) {
            $dstPath = Join-Path $dstDir ($f.BaseName + ".docx")
            $count++
            $doc = $null
            try {
                $doc = $word.Documents.Open($f.FullName, $false, $true, $false)
                $doc.SaveAs2($dstPath, 16)
                Write-Host "[$count] OK $($t.SubDir)\$($f.BaseName).docx"
            } catch {
                Write-Host "[$count] ERR $($t.SubDir)\$($f.Name): $($_.Exception.Message)"
            } finally {
                if ($doc -ne $null) {
                    $doc.Close(0)
                    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($doc) | Out-Null
                }
            }
        }
    }
    Write-Host "DONE: $count files"
} finally {
    $word.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
