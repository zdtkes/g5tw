# 115上 翰林國小五年級國語（第7～12課＋階梯閱讀二）iPad 自主練習平台

專為國小五年級孩子設計的段考完整複習平台，共收錄 **1,109 題**經自動驗證的選擇題（涵蓋 `第07課`～`第12課`、`統整活動3/4`、`來閱讀二：媽祖藍眼淚` 與 `段考跨課次評量`）。

## ✨ 功能特色
- **🏠 學習首頁**：每日目標進度環（20 題/日）、連續天數與星星獎勵、10 個課次單元地圖與熟練度狀態。
- **✏️ 自主練習**：支援依課次、來源（全部／試題／習作／素養題）、題數、出題策略（智慧未做優先／隨機／順序）自由組合；提供 iPad 友善大按鈕、小/中/大字體切換、即時批改與提示音效。
- **⏱️ 模擬段考**：隨機抽選 25 題、限時 30 分鐘，完賽後自動計分並整理錯題。
- **📊 進度總覽**：總題庫覆蓋率、累計正確率、已精熟課次、各課熟練度進度條、六大題型強弱分析、題本來源分布、最近 15 次練習紀錄。
- **📕 錯題本**：答錯自動收錄，可依課次篩選、一鍵「錯題特訓」，答對即自動移除。
- **💾 進度備份**：支援一鍵匯出/匯入 JSON 學習紀錄（家長/老師可跨裝置備份查看）。

## 📱 如何在 iPad 上使用？

### 方法一：最簡單免架站（推薦：Netlify Drop / GitHub Pages）
1. 將整個 `practice-platform` 資料夾拖曳上傳到 [Netlify Drop](https://app.netlify.com/drop)（或上傳至 GitHub Pages / Cloudflare Pages）。
2. 取得專屬網址後，用 **iPad Safari** 開啟。
3. 點擊 Safari 右上角「**分享**」圖示 →「**加入主畫面**」，就能像 App 一樣全螢幕自主練習，且進度會自動保存在這台 iPad 上！

### 方法二：電腦區域網路直接開啟（需電腦與 iPad 連同一個 Wi-Fi）
若電腦有安裝 Python，可在 `practice-platform` 目錄下執行：
```powershell
python -m http.server 8080
```
再用 iPad Safari 連上 `http://<電腦IP>:8080` 即可使用。

## 🗂️ 目錄結構
```text
practice-platform/
├── index.html          # 主介面（首頁 / 練習 / 進度 / 錯題本）
├── styles.css          # iPad 觸控優化暖色系樣式
├── app.js              # 練習邏輯、計時器、錯題本、localStorage 進度系統
├── manifest.json       # iPad / PWA 主畫面設定
├── data/
│   └── questions.js    # 1,109 題結構化題庫
└── scripts/
    ├── convert_to_docx.ps1   # .doc -> .docx 轉檔
    ├── extract_docx_xml.ps1  # 串流解析 XML 還原 ①②③④ 圓圈標記
    ├── build_questions.ps1   # 題庫清洗、去重與建置
    └── verify.ps1            # 自動化 QA 驗證閘門
```
