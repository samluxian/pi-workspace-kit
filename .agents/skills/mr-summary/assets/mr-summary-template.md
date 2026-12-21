# MR 文案範例

以下是虛構情境，示範篇幅與格式。不要帶入實際 MR。

## 繁中：單一修正

```text
fix: 修正訂單分頁漏列同秒資料的問題
```

```markdown
建立時間相同時，分頁游標改用 `created_at` 和 `id` 一起比較，避免跳過同一秒內尚未回傳的訂單。
```

## English: independent changes

```text
feat: Add retry controls for webhook delivery
```

```markdown
- Set `max_retries` to `0` to disable retries. The default remains `3`.
- Honor `Retry-After` on HTTP 429 responses.
```
