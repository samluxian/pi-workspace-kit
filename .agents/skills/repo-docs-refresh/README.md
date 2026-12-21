# Repo Docs Refresh

這個 skill 以單一 repository 為範圍，依原始碼盤點、規劃並更新文件：README、運作邏輯、
repo 結構、新人導覽、操作手冊、CI 與驗證文件，並清除過時或懸空的文件。Agent 執行規則以
[`SKILL.md`](SKILL.md) 為準。

## 何時使用

- 文件過時、散落或只剩導向頁，想重新整理整套文件。
- 新人難以上手，需要導覽路線與 repo 結構說明。
- 程式改完後，想同步更新受影響的文件段落（`incremental`）。
- 只想先知道文件現況與整理計畫（`audit`，不改檔）。

## 不適用

- MR 文案（用 `mr-summary`）。
- 程式碼審查、功能實作、部署或叢集操作。
- 跨多個 repository 的一次性整理。

## 怎麼運作

1. 確認目標 repository、模式（`audit`／`update`）與範圍（`full`／`incremental`）。
2. 盤點既有文件與連結，分類為現行、過時、重複、導向頁或歷史紀錄。
3. 從原始碼收集事實；文件與原始碼不一致時以原始碼為準並記錄。
4. 產出文件計畫；刪除、搬移或修改 agent 指引前先確認。
5. 依標準文件組合與 repo 類型撰寫。
6. 檢查連結、錨點與已刪除路徑的殘留引用，並核對每個說法。
7. 回報變更、修正過的說法，以及觀察到但未修的程式問題。

## 內容

| 路徑 | 用途 |
| --- | --- |
| `references/doc-set.md` | 標準文件組合與每份文件的必要內容 |
| `references/repo-types.md` | 依 GitOps、應用服務、Terraform、chart 等類型調整 |
| `references/evidence-rules.md` | 說法如何對到原始碼、不一致時怎麼處理、禁止寫入的內容 |
| `references/style.md` | 語言、結構與指令範例的寫法 |
| `assets/` | README 與新人導覽的起始範本 |
| `scripts/check-doc-links.ts` | 檢查相對連結、錨點與已刪除路徑的殘留引用（唯讀） |

```bash
.agents/skills/repo-docs-refresh/scripts/check-doc-links.ts --removed knowledge/ <repo-root>
```

## 邊界

- 只修改文件與 agent 指引；觀察到的程式問題只回報，不修。
- 不寫入 secret、執行期狀態或驗證結果。
- 不 stage、commit 或 push，除非使用者要求。
