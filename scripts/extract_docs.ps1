$ErrorActionPreference = "Stop"

$baseDir = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\01_第九冊"
$outDir = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\practice-platform\extracted"

if (-not (Test-Path -LiteralPath $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

$targets = @(
    @{ Category = "試題"; SubDir = "01_試題"; Pattern = "^(01_段考跨課次評量|1[1-9]_0[34]_)" },
    @{ Category = "習作"; SubDir = "02_習作"; Pattern = "^(0[89]_03_|1[0-4]_04_)" },
    @{ Category = "素養題"; SubDir = "03_素養題"; Pattern = "^(01_段考跨課次評量|1[0-7]_0[34]_)" }
)

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$word.ScreenUpdating = $false
$word.Options.ConfirmConversions = $false
$word.AutomationSecurity = 3 # msoAutomationSecurityForceDisable

$utf8 = New-Object System.Text.UTF8Encoding($false)

try {
    $count = 0
    foreach ($t in $targets) {
        $srcDir = Join-Path $baseDir $t.SubDir
        $destCat = Join-Path $outDir $t.SubDir
        if (-not (Test-Path -LiteralPath $destCat)) {
            New-Item -ItemType Directory -Path $destCat -Force | Out-Null
        }

        $files = Get-ChildItem -LiteralPath $srcDir -Filter "*.doc" | Where-Object { $_.BaseName -match $t.Pattern } | Sort-Object Name
        foreach ($f in $files) {
            $count++
            $outPath = Join-Path $destCat ($f.BaseName + ".txt")
            Write-Output "[$count] Reading: $($t.SubDir)\$($f.Name)"
            $doc = $null
            try {
                # Open(FileName, ConfirmConversions, ReadOnly, AddToRecentFiles, PasswordDocument, PasswordTemplate, Revert, WritePasswordDocument, WritePasswordTemplate, Format, Encoding, Visible, OpenAndRepair, DocumentDirection, NoEncodingDialog)
                $doc = $word.Documents.Open($f.FullName, $false, $true, $false, "", "", $true, "", "", 0, 0, $false, $false, 0, $true)
                $text = $doc.Content.Text
                # Normalize Word CR (\r) to CRLF (\r\n)
                $text = $text -replace "`r`n", "`n" -replace "`r", "`n" -replace "`n", "`r`n"
                [System.IO.File]::WriteAllText($outPath, $text, $utf8)
                Write-Output "    -> OK ($($text.Length) chars)"
            } catch {
                Write-Output "    -> ERR: $($_.Exception.Message)"
            } finally {
                if ($doc -ne $null) {
                    $doc.Close(0)
                    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($doc) | Out-Null
                }
            }
        }
    }
    Write-Output "DONE: Processed $count files."
} finally {
    $word.Quit(0)
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
