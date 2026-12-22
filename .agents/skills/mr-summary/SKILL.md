---
name: mr-summary
description: Draft or shorten MR/PR titles, descriptions and branch notes (中英文 MR 文案). Not code review.
---

# MR 文案

**一份稿只寫一個 repo。** 每次重選目標與比較基準。只讀取範圍內的 status、檔案摘要及必要 diff；commit、ticket 僅供核對事實。分清分支差異、暫存與未提交修改。若只要求改寫貼上的文字，以原稿為限，不宣稱已查過 Git。

- 每次從空白稿開始。只採用這次目標的事實，不混入其他 repo 的背景、改動、ticket 或範例。即使同一張票也分開寫。任何 repo 的 README、MR 模板、commit 語氣、開發慣例、前文和記憶都不決定文風；只有使用者本次明示的文案要求可調整格式。
- 目標或比較範圍不明、遠端時效會影響結論時，先問一句或限定為已確認的本機差異。沒有證據的動機直接省略。唯讀，不 fetch、不改檔、不發 MR，不讀取或輸出機密。

## 交稿

預設台灣繁中，要求英文時用自然英文。只交付兩個可複製的 fenced blocks，不加前後說明。只要標題或內文時只給對應區塊。

1. `text`：`<type>: <動作與對象>`，一行。type 用 feat、fix、perf、refactor、chore 或 docs。已確認本次 ticket 才寫 `<type>: [ID] <摘要>`。
2. `markdown`：單層條列，每項一行，以「新增」「刪除」「修改」開頭（英文用 Add、Remove、Change），只寫改了什麼，不寫動機、背景或觸發條件，不重述標題。不用巢狀列點、固定章節、粗體標籤、表格、emoji、驗證狀態或結語。

保留影響行為的設定鍵、預設值、版本、單位、API、例外與相容性差異，識別字不翻譯。不逐檔列清單，同類改動合成一項。測試本身是改動時寫一項「新增／修改…測試」，不報執行結果。
最後刪掉沒提供新事實的句子。「全面優化」「不僅…更…」「seamlessly」「significantly improves」改寫成可核對的前後差異；無法核對就刪。需要範例才讀 [中英文範例](assets/mr-summary-template.md)。

交稿前用 [文風檢查器](../plain-writing/scripts/check-prose.ts) 複查已去敏的標題與內文（不含外層圍欄）。以 Node 執行，純文字走 stdin，不把文案當 shell 指令或建立暫存檔。提示只供判斷，修掉贅詞後只回傳成稿；無法安全執行時人工複查。
