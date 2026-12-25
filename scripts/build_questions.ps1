$ErrorActionPreference = "Stop"

$root = "C:\hanlin\115上翰林國小5年級題庫\115上翰林國小5年級題庫\檔案資源\國小國語\題本檔案\practice-platform"
$cleanDir = Join-Path $root "extracted_clean"
$outDir = Join-Path $root "data"
if (-not (Test-Path -LiteralPath $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
$outFile = Join-Path $outDir "questions.js"

function Get-LessonInfo($subDir, $baseName) {
    if ($baseName -match "第07課") { return @{ id = "L07"; name = "第07課" } }
    if ($baseName -match "第08課") { return @{ id = "L08"; name = "第08課" } }
    if ($baseName -match "第09課") { return @{ id = "L09"; name = "第09課" } }
    if ($baseName -match "統整活動3") { return @{ id = "R3"; name = "統整活動3" } }
    if ($baseName -match "第10課") { return @{ id = "L10"; name = "第10課" } }
    if ($baseName -match "第11課") { return @{ id = "L11"; name = "第11課" } }
    if ($baseName -match "第12課") { return @{ id = "L12"; name = "第12課" } }
    if ($baseName -match "統整活動4") { return @{ id = "R4"; name = "統整活動4" } }
    if ($baseName -match "來閱讀二") { return @{ id = "RD2"; name = "來閱讀二" } }
    return @{ id = "MIX"; name = "段考跨課次" }
}

function Get-SourceName($subDir) {
    if ($subDir -eq "01_試題") { return "試題" }
    if ($subDir -eq "02_習作") { return "習作" }
    if ($subDir -eq "03_素養題") { return "素養題" }
    return "試題"
}

function Map-Category($section, $knowledge, $source) {
    $s = "$section $knowledge"
    if ($s -match "字音|字形|錯字|用字|部首|筆畫|國字|注音|多音") { return "字音字形" }
    if ($s -match "成語|詞語|語詞|字義|詞義|近義|反義|歇後|諺語|外來") { return "詞語成語" }
    if ($s -match "修辭|句型|句子|標點|關聯詞|譬喻|擬人|排比|映襯|設問|感嘆|誇飾|短語|造句") { return "修辭句型" }
    if ($s -match "閱讀測驗|課外理解|綜合閱讀|詩歌賞析") { return "閱讀測驗" }
    if ($source -eq "素養題" -and $s -match "素養|應用|寫作|表格|圖表|推理|判斷") { return "素養整合" }
    if ($s -match "課文|文意|主旨|結構|文體|摘要|大意") { return "課文理解" }
    if ($source -eq "素養題") { return "素養整合" }
    return "課文理解"
}

function Map-Difficulty($diffText) {
    if ($diffText -match "易") { return 1 }
    if ($diffText -match "難") { return 3 }
    return 2
}

function Circled-To-Index($ch) {
    switch ($ch) {
        "①" { return 0 }
        "②" { return 1 }
        "③" { return 2 }
        "④" { return 3 }
        "⑤" { return 4 }
        default { return -1 }
    }
}

function Clean-Text($s) {
    if ($null -eq $s) { return "" }
    $t = $s -replace "[\u00A0\u3000]+", " "
    $t = $t -replace "[ \t]+", " "
    $t = $t -replace "\r\n", "`n" -replace "\r", "`n"
    $lines = $t.Split("`n") | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" }
    return ($lines -join "`n").Trim()
}

function Clean-Passage($s) {
    if ($null -eq $s) { return "" }
    $t = $s -replace "\r\n", "`n" -replace "\r", "`n"
    $t = $t.Trim()
    # Keep paragraph structure readable for kids
    $t = $t -replace "[ \t]{2,}", " "
    return $t
}

function Split-Options($lineText) {
    # Expects text containing ① ... ② ... ③ ... ④ ...
    $i1 = $lineText.IndexOf("①")
    $i2 = $lineText.IndexOf("②")
    if ($i1 -lt 0 -or $i2 -le $i1) { return $null }
    $i3 = $lineText.IndexOf("③")
    $i4 = $lineText.IndexOf("④")

    $stem = $lineText.Substring(0, $i1).Trim()
    $opts = @()
    if ($i3 -gt $i2) {
        $opts += $lineText.Substring($i1 + 1, $i2 - $i1 - 1).Trim()
        if ($i4 -gt $i3) {
            $opts += $lineText.Substring($i2 + 1, $i3 - $i2 - 1).Trim()
            $opts += $lineText.Substring($i3 + 1, $i4 - $i3 - 1).Trim()
            $o4 = $lineText.Substring($i4 + 1).Trim()
            $o4 = $o4 -replace "[。\.]+$", ""
            $opts += $o4.Trim()
        } else {
            $opts += $lineText.Substring($i2 + 1, $i3 - $i2 - 1).Trim()
            $o3 = $lineText.Substring($i3 + 1).Trim()
            $o3 = $o3 -replace "[。\.]+$", ""
            $opts += $o3.Trim()
        }
    } else {
        $opts += $lineText.Substring($i1 + 1, $i2 - $i1 - 1).Trim()
        $o2 = $lineText.Substring($i2 + 1).Trim()
        $o2 = $o2 -replace "[。\.]+$", ""
        $opts += $o2.Trim()
    }

    # Trim trailing punctuation artifacts from options
    $cleanOpts = @()
    foreach ($o in $opts) {
        $co = $o.Trim() -replace "^[\s\u3000]+", "" -replace "[\s\u3000]+$", ""
        $cleanOpts += $co
    }
    return @{ stem = $stem; options = $cleanOpts }
}

$questions = New-Object System.Collections.Generic.List[object]
$seenIds = @{}
$seenStems = @{}

$txtFiles = Get-ChildItem -LiteralPath $cleanDir -Recurse -Filter "*.txt" | Sort-Object FullName

foreach ($f in $txtFiles) {
    $subDir = $f.Directory.Name
    $lessonInfo = Get-LessonInfo $subDir $f.BaseName
    $source = Get-SourceName $subDir
    $content = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
    $lines = $content -split "\r?\n"

    $section = ""
    $blockLines = New-Object System.Collections.Generic.List[string]
    $inMeta = $false
    $metaAnswer = ""
    $metaId = ""
    $metaDiff = ""
    $metaKnowledge = ""
    $metaLesson = ""

    function Flush-Block() {
        if ($script:metaAnswer -eq "") { return }
        $rawBlock = ($script:blockLines -join "`n").Trim()
        if ($rawBlock.Length -lt 4) { return }

        $cat = Map-Category $script:section $script:metaKnowledge $script:source
        $diff = Map-Difficulty $script:metaDiff
        $baseId = if ($script:metaId -ne "") { $script:metaId } else { "$($script:lessonInfo.id)_$($script:questions.Count)" }
        $ansTrim = $script:metaAnswer.Trim()

        # Case 1: Single multiple-choice question (answer is a single ①-④)
        if ($ansTrim -match "^([①②③④⑤])$") {
            $ansIdx = Circled-To-Index $matches[1]
            # Flatten stem + options if options wrapped across lines
            $flat = $rawBlock -replace "\n+", " "
            # Skip questions referencing missing images/diagrams
            if ($flat -match "如下圖|見圖|看圖|依下圖|下圖中|下表|右圖|左圖|下列圖") { return }
            $parsed = Split-Options $flat
            if ($null -eq $parsed) { return }
            if ($parsed.options.Count -lt 2) { return }
            if ($ansIdx -lt 0 -or $ansIdx -ge $parsed.options.Count) { return }
            $hasEmpty = $false
            foreach ($optCheck in $parsed.options) { if ($null -eq $optCheck -or $optCheck.Trim().Length -eq 0) { $hasEmpty = $true; break } }
            if ($hasEmpty) { return }
            $stemClean = Clean-Text $parsed.stem
            $stemClean = $stemClean -replace "^（\s*）\s*", ""
            if ($stemClean.Length -lt 4) { return }
            # Extra safety: skip any malformed stem with leaked metadata
            if ($stemClean -match "編號：|難易度：|認知向度：|出處：") { return }

            $dedupKey = "$($script:lessonInfo.id)|$stemClean"
            if ($script:seenStems.ContainsKey($dedupKey)) { return }
            $script:seenStems[$dedupKey] = $true

            $qid = "${baseId}"
            if ($script:seenIds.ContainsKey($qid)) { return }
            $script:seenIds[$qid] = $true

            $expParts = @()
            if ($script:metaKnowledge -ne "") { $expParts += "知識重點：$($script:metaKnowledge)" }
            if ($script:metaDiff -ne "") { $expParts += "難易度：$($script:metaDiff)" }
            if ($script:section -ne "") { $expParts += "題型：$($script:section)" }

            $script:questions.Add([ordered]@{
                id = $qid
                lessonId = $script:lessonInfo.id
                source = $script:source
                type = "choice"
                category = $cat
                passage = ""
                stem = $stemClean
                options = $parsed.options
                answer = $ansIdx
                explanation = ($expParts -join "｜")
                difficulty = $diff
            })
            return
        }

        # Case 2: Multi-question Reading Comprehension set: (１)①；(２)④；...
        $ansMatches = [regex]::Matches($ansTrim, "[\(（]([0-9０-９]+)[\)）]\s*([①②③④⑤])")
        if ($ansMatches.Count -ge 2) {
            # Build map from sub-question number -> answer index
            $subAns = @{}
            foreach ($m in $ansMatches) {
                $numStr = $m.Groups[1].Value -replace "１","1" -replace "２","2" -replace "３","3" -replace "４","4" -replace "５","5" -replace "６","6" -replace "７","7" -replace "８","8" -replace "９","9" -replace "０","0"
                $subAns[$numStr] = Circled-To-Index $m.Groups[2].Value
            }

            # Split lines into passage vs sub-questions
            $passLines = New-Object System.Collections.Generic.List[string]
            $subLines = New-Object System.Collections.Generic.List[string]
            $foundSub = $false
            foreach ($bl in $script:blockLines) {
                if ($bl -match "^\s*（\s*）\s*[\(（][0-9０-９]+[\)）]" -or $bl -match "^\s*[\(（][0-9０-９]+[\)）].*①.*②") {
                    $foundSub = $true
                }
                if ($foundSub) {
                    $subLines.Add($bl)
                } else {
                    $passLines.Add($bl)
                }
            }

            $passage = Clean-Passage ($passLines -join "`n")
            if ($passage -match "如下圖|見圖|看圖|右圖|左圖") { return }

            # Parse each sub-question line
            foreach ($sl in $subLines) {
                if ($sl -match "[\(（]([0-9０-９]+)[\)）]\s*(.+)$") {
                    $rawNum = $matches[1] -replace "１","1" -replace "２","2" -replace "３","3" -replace "４","4" -replace "５","5" -replace "６","6" -replace "７","7" -replace "８","8" -replace "９","9" -replace "０","0"
                    $body = $matches[2].Trim()
                    if (-not $subAns.ContainsKey($rawNum)) { continue }
                    $ansIdx = $subAns[$rawNum]
                    $parsed = Split-Options $body
                    if ($null -eq $parsed) { continue }
                    if ($parsed.options.Count -lt 2) { continue }
                    if ($ansIdx -lt 0 -or $ansIdx -ge $parsed.options.Count) { continue }
                    $hasEmpty = $false
                    foreach ($optCheck in $parsed.options) { if ($null -eq $optCheck -or $optCheck.Trim().Length -eq 0) { $hasEmpty = $true; break } }
                    if ($hasEmpty) { continue }
                    $stemClean = Clean-Text $parsed.stem
                    if ($stemClean.Length -lt 3) { continue }

                    $qid = "${baseId}_${rawNum}"
                    if ($script:seenIds.ContainsKey($qid)) { continue }
                    $script:seenIds[$qid] = $true

                    $expParts = @()
                    if ($script:metaKnowledge -ne "") { $expParts += "知識重點：$($script:metaKnowledge)" }
                    if ($script:metaDiff -ne "") { $expParts += "難易度：$($script:metaDiff)" }
                    $expParts += "閱讀理解第${rawNum}題"

                    $script:questions.Add([ordered]@{
                        id = $qid
                        lessonId = $script:lessonInfo.id
                        source = $script:source
                        type = "choice"
                        category = if ($cat -eq "字音字形") { "閱讀測驗" } else { $cat }
                        passage = $passage
                        stem = $stemClean
                        options = $parsed.options
                        answer = $ansIdx
                        explanation = ($expParts -join "｜")
                        difficulty = $diff
                    })
                }
            }
        }
    }

    for ($i = 0; $i -lt $lines.Count; $i++) {
        $ln = $lines[$i]
        $trim = $ln.Trim()

        # Skip header line (first non-empty)
        if ($i -eq 0 -and ($trim -match "單元_|段考跨課次評量")) { continue }

        if ($trim -match "^答案：(.*)$") {
            $metaAnswer = $matches[1].Trim()
            $inMeta = $true
            continue
        }

        if ($inMeta) {
            if ($trim -match "^解析：(.*)$") { continue }
            if ($trim -match "^編號：(.*)$") { $metaId = $matches[1].Trim(); continue }
            if ($trim -match "^難易度：(.*)$") { $metaDiff = $matches[1].Trim(); continue }
            if ($trim -match "^出處：(.*)$") { continue }
            if ($trim -match "^認知向度：(.*)$") { continue }
            if ($trim -match "^知識向度：(.*)$") { $metaKnowledge = $matches[1].Trim(); continue }
            if ($trim -match "^課名：(.*)$") { $metaLesson = $matches[1].Trim(); continue }
            if ($trim -eq "") { continue }

            # Metadata ended -> flush previous block and process current line
            Flush-Block
            $blockLines.Clear()
            $inMeta = $false
            $metaAnswer = ""
            $metaId = ""
            $metaDiff = ""
            $metaKnowledge = ""
            $metaLesson = ""
        }

        # Detect section headers (short standalone lines without punctuation or options)
        if ($trim -ne "" -and $trim.Length -le 22 -and $trim -notmatch "①|②|答案：|編號：|。|？|，|；|：|「|（") {
            if ($trim -match "測驗|選擇|填|造句|改錯|修辭|語詞|國字|注音|閱讀|問答|配合|重組|理解|短語|成語|標點|連連看") {
                $section = $trim
                continue
            }
        }

        if ($trim -ne "") {
            $blockLines.Add($ln)
        }
    }
    if ($inMeta) { Flush-Block }
}

$bank = [ordered]@{
    meta = [ordered]@{
        title = "115上 五年級國語 段考自主練習"
        subtitle = "第九冊・第7～12課＋統整活動3、4＋來閱讀二（媽祖藍眼淚）"
        version = "1.0.0"
        updatedAt = (Get-Date -Format "yyyy-MM-dd")
        totalQuestions = $questions.Count
    }
    lessons = @(
        [ordered]@{ id = "L07"; name = "第07課"; title = "美景閒情――詩兩首"; unit = "第三單元"; color = "#2D7A6E" },
        [ordered]@{ id = "L08"; name = "第08課"; title = "葫蘆瓜"; unit = "第三單元"; color = "#3A8F6B" },
        [ordered]@{ id = "L09"; name = "第09課"; title = "窗邊的鳴聲"; unit = "第三單元"; color = "#4D7EA8" },
        [ordered]@{ id = "R3";  name = "統整活動3"; title = "統整活動三"; unit = "第三單元"; color = "#5C6BC0" },
        [ordered]@{ id = "L10"; name = "第10課"; title = "敏銳觀察"; unit = "第四單元"; color = "#D97736" },
        [ordered]@{ id = "L11"; name = "第11課"; title = "你一定會聽見的"; unit = "第四單元"; color = "#C85A53" },
        [ordered]@{ id = "L12"; name = "第12課"; title = "藍色連身裙"; unit = "第四單元"; color = "#4E6E9E" },
        [ordered]@{ id = "R4";  name = "統整活動4"; title = "統整活動四"; unit = "第四單元"; color = "#7E57C2" },
        [ordered]@{ id = "RD2"; name = "來閱讀二"; title = "媽祖藍眼淚――夜空下的藍色精靈"; unit = "階梯閱讀二"; color = "#1D6FA5" },
        [ordered]@{ id = "MIX"; name = "段考跨課次"; title = "跨課次整合評量"; unit = "段考衝刺"; color = "#B8860B" }
    )
    questions = $questions
}

$json = $bank | ConvertTo-Json -Depth 6 -Compress
$jsContent = "/* Auto-generated from Hanlin G5S1 question bank (Lessons 7-12 + Review 3/4 + Reading 2) */`r`nwindow.QUIZ_BANK = $json;`r`n"
[System.IO.File]::WriteAllText($outFile, $jsContent, (New-Object System.Text.UTF8Encoding($false)))

Write-Output "DONE: Built questions.js with $($questions.Count) verified multiple-choice questions ($([Math]::Round((Get-Item $outFile).Length / 1024, 1)) KB)"
