$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$docxDir = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\practice-platform\extracted_docx"
$txtDir  = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\practice-platform\extracted_clean"
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Map-Circled($digit) {
    switch ($digit) {
        "1" { return "①" }; "１" { return "①" }
        "2" { return "②" }; "２" { return "②" }
        "3" { return "③" }; "３" { return "③" }
        "4" { return "④" }; "４" { return "④" }
        "5" { return "⑤" }; "５" { return "⑤" }
        "6" { return "⑥" }; "６" { return "⑥" }
        "7" { return "⑦" }; "７" { return "⑦" }
        "8" { return "⑧" }; "８" { return "⑧" }
        "9" { return "⑨" }; "９" { return "⑨" }
        default { return "($digit)" }
    }
}

$files = Get-ChildItem -LiteralPath $docxDir -Recurse -Filter "*.docx" | Sort-Object FullName
$count = 0
foreach ($f in $files) {
    $rel = $f.Directory.Name
    $dstCat = Join-Path $txtDir $rel
    if (-not (Test-Path -LiteralPath $dstCat)) {
        New-Item -ItemType Directory -Path $dstCat -Force | Out-Null
    }
    $outTxt = Join-Path $dstCat ($f.BaseName + ".txt")

    $zip = [System.IO.Compression.ZipFile]::OpenRead($f.FullName)
    $entry = $zip.GetEntry("word/document.xml")
    $stream = $entry.Open()

    $settings = New-Object System.Xml.XmlReaderSettings
    $settings.IgnoreWhitespace = $false
    $reader = [System.Xml.XmlReader]::Create($stream, $settings)

    $sb = New-Object System.Text.StringBuilder
    $line = New-Object System.Text.StringBuilder
    $inField = $false
    $inResult = $false
    $fieldInstr = New-Object System.Text.StringBuilder
    $inRubyRt = $false

    try {
        while ($reader.Read()) {
            if ($reader.NodeType -eq [System.Xml.XmlNodeType]::Element) {
                $ln = $reader.LocalName
                if ($ln -eq "p") {
                    [void]$line.Clear()
                } elseif ($ln -eq "fldChar") {
                    $ft = $reader.GetAttribute("w:fldCharType")
                    if ($ft -eq "begin") {
                        $inField = $true; $inResult = $false; [void]$fieldInstr.Clear()
                    } elseif ($ft -eq "separate") {
                        $inResult = $true
                    } elseif ($ft -eq "end") {
                        $instr = $fieldInstr.ToString().Trim()
                        if ($instr -match 'eq\s+\\o\([^,]*,\s*([0-9０-９])\)') {
                            [void]$line.Append((Map-Circled $matches[1]))
                        } elseif ($instr -match 'eq\s+\\o\(\s*([0-9０-９])\s*,') {
                            [void]$line.Append((Map-Circled $matches[1]))
                        }
                        $inField = $false; $inResult = $false; [void]$fieldInstr.Clear()
                    }
                } elseif ($ln -eq "rt") {
                    $inRubyRt = $true
                } elseif ($ln -eq "tab") {
                    if (-not $inField -and -not $inRubyRt) { [void]$line.Append("`t") }
                } elseif ($ln -eq "br") {
                    if (-not $inField -and -not $inRubyRt) { [void]$line.Append("`n") }
                } elseif ($ln -eq "instrText") {
                    if ($inField -and -not $inResult) {
                        [void]$fieldInstr.Append($reader.ReadElementContentAsString())
                    }
                } elseif ($ln -eq "t") {
                    if (-not $inField -and -not $inRubyRt) {
                        [void]$line.Append($reader.ReadElementContentAsString())
                    }
                }
            } elseif ($reader.NodeType -eq [System.Xml.XmlNodeType]::EndElement) {
                $ln = $reader.LocalName
                if ($ln -eq "rt") {
                    $inRubyRt = $false
                } elseif ($ln -eq "p") {
                    [void]$sb.AppendLine($line.ToString())
                }
            }
        }
    } finally {
        $reader.Close()
        $stream.Close()
        $zip.Dispose()
    }

    [System.IO.File]::WriteAllText($outTxt, $sb.ToString(), $utf8)
    $count++
    Write-Output "[$count] CLEAN $rel\$($f.BaseName).txt ($($sb.Length) chars)"
}
Write-Output "DONE: Extracted $count clean TXT files."
