# MR 文案範例

以下是虛構情境，示範篇幅與格式。不要帶入實際 MR。

## 繁中：單一修正

```text
fix: 修正訂單分頁漏列同秒資料的問題
```

```markdown
- 修改分頁游標：建立時間相同時改用 `created_at` 和 `id` 一起比較
- 新增同秒多筆訂單的分頁測試
```

## English: independent changes

```text
feat: Add retry controls for webhook delivery
```

```markdown
- Add `max_retries` setting; `0` disables retries and the default remains `3`
- Change HTTP 429 handling to honor `Retry-After`
- Remove the fixed 1 s retry delay
```
