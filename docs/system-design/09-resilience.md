# 第 9 課：容錯

[目錄](README.md) ｜ 上一課：[訊息佇列](08-queues.md) ｜ 下一課：[監控與總複習](10-monitoring-and-review.md)

## 學完這節你能

- 用 idempotency key 讓建立訂單、付款這類操作可以安全重試。
- 說明 token bucket 限流的原理，以及限流該依什麼為單位。
- 替一個下游呼叫設定合理的逾時與重試。
- 說明斷路器的三種狀態，以及它和重試的關係。
- 說明降級和負載卸除怎麼在過載時保住核心功能。

## 開始前

請先讀完[第 8 課](08-queues.md)。網路教材[第 14 課](../networking/14-system-design.md)已經介紹過 timeout、重試放大、backoff、jitter 和斷路器，本課把它們放進 Lunch Roulette 的情境，並補充冪等和限流的實作方式。

## 本節新名詞

- **容錯（fault tolerance）**：部分元件出問題時，系統整體仍能繼續運作。
- **冪等（idempotent）**：同一個操作做一次和做很多次，結果一樣。
- **idempotency key（冪等鍵）**：client 替每個操作產生的唯一編號，重試時帶同一個，伺服器據此辨認重複請求。
- **限流（rate limiting）**：限制某個使用者或來源在一段時間內能送出的請求數。
- **token bucket（令牌桶）**：一種限流演算法。桶子以固定速度補充令牌，每個請求要拿走一個，桶子空了就拒絕。
- **429 Too Many Requests**：HTTP 狀態碼，代表「你送太多了」。
- **Retry-After**：HTTP header，告訴 client 多久之後再試。
- **逾時（timeout）**：等待回應的最長時間。
- **指數退避（exponential backoff）**：每次重試前的等待時間逐次加倍。
- **jitter（隨機抖動）**：在等待時間上加隨機值，避免大家同時重試。
- **斷路器（circuit breaker）**：連續失敗後暫時停止呼叫下游，直接回傳失敗，過一陣子再試探。
- **降級（graceful degradation）**：部分功能故障或過載時，用較簡單的方式提供服務，而不是整個失敗。
- **負載卸除（load shedding）**：過載時主動拒絕一部分請求，保護系統不全部倒下。
- **連鎖故障（cascading failure）**：一個元件故障，造成依賴它的元件也跟著故障，一路擴散。
- **隔艙（bulkhead）**：把資源分隔開，讓一個下游的問題不會用光所有資源。名稱來自船艙的防水隔間。

## 概念

### 故障是常態

到這一課，Lunch Roulette 已經有負載平衡器、多台應用程式伺服器、資料庫主從、快取、物件儲存、CDN、佇列，還要呼叫外部的地圖 API 和推播服務。元件越多，**任何時刻總有某個東西出問題**的機率就越高。

設計目標不是「永遠不壞」，而是：

- 一個元件出問題，不要拖垮其他元件。
- 暫時性的錯誤自動恢復，不需要使用者重做。
- 重做的時候不會做兩次。

### 冪等：讓重試變安全

Lunch Roulette 加入了「午餐團預付訂位金」功能。小明按下付款，請求送出後網路斷了，App 沒收到回應。

這時 App 不知道付款到底成功了沒有（網路教材第 14 課：timeout 只代表你不等了）。如果重送，可能扣兩次款；如果不重送，可能根本沒付到。

解法是讓付款 API **冪等**：

1. App 在按下付款時產生一個隨機的 idempotency key，例如 UUID。
2. 每次送出（包括重試）都在 header 帶著同一個 key：`Idempotency-Key: 7c9e6679-...`。
3. 伺服器收到請求，先查這個 key 有沒有處理過：
   - 沒有：執行付款，**把 key 和回應結果一起存起來**。
   - 有：直接回傳上次存起來的結果，不再扣款。

實作時要注意：

- 「查 key」和「執行付款」之間，另一個帶著同樣 key 的重試可能同時到達。要用資料庫的唯一約束（unique constraint）或鎖，確保只有一個能執行。
- 同一個 key 帶了**不同的參數**（例如金額不一樣），應該回傳錯誤，因為這代表 client 有 bug。Stripe 的 API 就是這樣設計的。
- key 要保存多久：至少涵蓋 client 可能重試的期間。Stripe 會保存至少 24 小時。
- key 由 client 產生，不要放個人資料（例如 Email）進去。

哪些操作天生就是冪等的：

| 操作 | 冪等嗎 |
| --- | --- |
| `GET /restaurants/7` | 是，讀取不改變狀態 |
| `PUT /users/123/nickname`，內容是「小明」 | 是，設定成某個值，做幾次都一樣 |
| `DELETE /groups/42` | 是，刪除後再刪仍是刪除狀態（但第二次可能回 404） |
| `POST /payments` | 否，每次都建立一筆新付款，需要 idempotency key |
| 「抽中次數加 1」 | 否 |

### 限流：保護自己不被打爆

某個使用者寫了腳本，每秒呼叫「抽一家」1,000 次。或是 App 某版有 bug，在背景無限迴圈地重新整理。不管有沒有惡意，系統都要能保護自己。

**token bucket** 是最常用的限流演算法：

- 每個使用者有一個桶子，容量 20 個令牌，每秒補 5 個。
- 每個請求拿走一個令牌。
- 桶子空了，回傳 `429 Too Many Requests`。

這個設計允許**短暫的爆發**（桶子滿時可以一次送 20 個），但**長期平均**被限制在每秒 5 個。這符合真實使用者的行為：偶爾連續操作，但不會一直高速送請求。

限流的設計要點：

- **依什麼為單位**：依帳號或 API key，比依 IP 準確。NAT 讓很多使用者共用一個 IP（網路教材第 6 課），而攻擊者可以用很多 IP。
- **回應要清楚**：回傳 429，並用 `Retry-After` header 告訴 client 多久後再試。
- **不同操作不同上限**：讀取餐廳資料可以寬鬆，寄送簡訊驗證碼要很嚴格（每一則都要花錢，也可能被濫用）。
- **多台伺服器怎麼共用計數**：每台各自計算比較簡單但不精確；放在共用的 Redis 裡比較精確，但每個請求多一次查詢。

AWS 也用 token bucket 限制 client **自己的重試量**：令牌夠時允許重試，用完了就不再重試。這和網路教材提到的 retry budget 是同樣的概念。

### 逾時：每個遠端呼叫都要設

Lunch Roulette 呼叫外部地圖 API 查附近餐廳。某天地圖 API 變得很慢，每個請求要 30 秒。

沒有設逾時的話：每個「附近餐廳」請求都卡 30 秒。依照第 1 課的 Little's Law，同時卡住的請求暴增，所有 worker 被佔滿，連**不需要地圖的功能**（例如看留言）也沒有 worker 可以處理。一個外部 API 變慢，整個服務掛掉，這就是**連鎖故障**。

逾時怎麼設：

- **每個遠端呼叫都要設**，包括資料庫、快取、內部服務、外部 API。很多函式庫的預設值是無限等待或非常長。
- **依下游的實際延遲設定**：AWS 的做法是先決定能接受多少比例的誤判逾時（例如 0.1%），再用下游延遲的對應百分位數（例如 P99.9）當逾時值。
- **呼叫鏈越下層，逾時越短**：使用者願意等 3 秒，API 層總共 3 秒，它呼叫的每個下游就要短於 3 秒，否則下游還在處理時上游早就放棄了，做白工。

### 重試：只在對的地方、用對的方式

複習網路教材第 14 課的規則：

- **只重試暫時性的錯誤**：逾時、503、連線被重設。400、401、404 這類錯誤重試也一樣。
- **只重試冪等的操作**，或帶有 idempotency key 的操作。
- **最多 2 到 3 次**，用指數退避加 jitter。
- **只在一層重試**。AWS 舉的例子：五層呼叫、每層重試 3 次，資料庫的負載會放大 3⁵ = 243 倍。

### 斷路器：讓下游有機會恢復

地圖 API 已經連續失敗了 100 次，第 101 次大概也會失敗。繼續呼叫只是浪費時間，還增加它的負擔。**斷路器**在呼叫者這一端記錄失敗情況，有三種狀態：

| 狀態 | 行為 | 什麼時候切換 |
| --- | --- | --- |
| 關閉（closed） | 正常呼叫，記錄失敗次數 | 失敗率超過門檻 → 打開 |
| 打開（open） | 不呼叫，直接回傳失敗 | 經過一段冷卻時間 → 半開 |
| 半開（half-open） | 放少量請求過去試探 | 成功 → 關閉；失敗 → 再打開 |

名稱來自家裡的電源斷路器：電流異常時跳開，保護電線不燒起來。

斷路器打開時，呼叫者不是只能回錯誤，而是可以搭配**降級**：例如地圖 API 不能用時，改顯示「你的午餐團最近去過的餐廳」。

AWS 的文章也提醒，斷路器會讓系統出現平常很少發生的模式（打開、半開），比較難測試，也可能延長恢復時間。它不是必備元件，用之前要確認團隊能測試和觀察它的狀態。

### 隔艙：不讓一個下游用光所有資源

即使有逾時，如果地圖 API 慢到剛好不超時，還是會佔用大量 worker。**隔艙**的做法是限制每個下游能使用的資源，例如：

- 地圖 API 最多只能同時有 20 個進行中的呼叫，超過就直接失敗或降級。
- 這樣不管地圖 API 多慢，其他功能至少還有剩下的 worker 可用。

### 降級與負載卸除

過載時，與其讓所有請求都變慢、最後全部逾時，不如**主動放棄一部分**，保住最重要的功能：

- **降級**：關閉次要功能。例如尖峰時暫停「推薦你可能喜歡的餐廳」，或回傳快取裡稍舊的資料。
- **負載卸除**：伺服器發現自己的排隊數或延遲超過門檻，直接對新請求回 503，而不是收下來再慢慢處理到逾時。快速拒絕一個請求的成本，遠低於處理到一半才逾時。

事先決定好**功能的優先順序**：Lunch Roulette 的核心是「抽一家」和「投票」，照片和推薦可以先犧牲。

## 動手做

### 實驗 1：token bucket 模擬（需要 Python 3）

把下面的程式存成 `token_bucket.py` 並執行：

```python
class TokenBucket:
    def __init__(self, capacity, refill_per_second):
        self.capacity = capacity
        self.tokens = capacity
        self.refill = refill_per_second
        self.last = 0.0

    def allow(self, now):
        self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.refill)
        self.last = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False

bucket = TokenBucket(capacity=10, refill_per_second=2)

# 第 0 秒一口氣送 15 個請求
burst = [bucket.allow(0.0) for _ in range(15)]
print("第 0 秒爆發 15 個：通過", sum(burst), "個")

# 接著每 0.1 秒送 1 個，持續 5 秒
steady = [bucket.allow(0.1 * i) for i in range(1, 51)]
print("之後 5 秒送 50 個：通過", sum(steady), "個")
```

預期看到：

```
第 0 秒爆發 15 個：通過 10 個
之後 5 秒送 50 個：通過 10 個
```

爆發時桶子裡的 10 個令牌全部用掉；之後每秒只補 2 個，5 秒補 10 個，所以長期速度被限制在每秒 2 個。試著改 `capacity` 和 `refill_per_second`，觀察結果的變化。

### 實驗 2：設計一個呼叫

Lunch Roulette 的「附近餐廳」API 要呼叫外部地圖服務。已知：

- 使用者願意等 2 秒。
- 地圖服務的 P50 是 80 毫秒，P99.9 是 600 毫秒。
- 偶爾會回 503。

替這個呼叫決定：逾時值、要不要重試、重試幾次、地圖服務完全不能用時顯示什麼。

<details>
<summary>參考答案</summary>

- 逾時約 600 到 700 毫秒，接受約 0.1% 的誤判。
- 查詢是冪等的，遇到逾時或 503 可以重試 1 次，等待 100 到 200 毫秒加 jitter。最壞情況約 700 + 200 + 700 = 1.6 秒，仍在 2 秒內。
- 呼叫外部服務的地方加斷路器，連續失敗時直接降級。
- 降級時顯示這個午餐團最近去過的餐廳，或快取裡上次的查詢結果，並標示「地圖服務暫時無法使用」。

只在這一層重試，App 端不再自動重試。
</details>

## 常見誤解

- **「逾時就重送，反正伺服器沒收到。」** 伺服器可能已經處理了。不冪等的操作要帶 idempotency key 才能重送。
- **「依 IP 限流就夠了。」** NAT 讓多個使用者共用 IP，攻擊者可以用很多 IP，依帳號或 API key 更準確。
- **「逾時設長一點比較保險。」** 逾時太長會讓慢下游佔滿資源，引發連鎖故障。
- **「過載時應該盡量處理所有請求。」** 收下處理不完的請求，最後全部逾時。主動拒絕一部分才能保住其他請求。

## 自我檢測

<details>
<summary>1. 伺服器收到一個帶著已處理過的 idempotency key、但金額不同的請求，應該怎麼做？</summary>

回傳錯誤。同一個 key 應該代表同一個操作，參數不同表示 client 有 bug，不能當成重試處理，也不能當成新請求執行。
</details>

<details>
<summary>2. token bucket 容量 20、每秒補 5 個。一個使用者閒置很久後，連續送出 30 個請求，會有幾個通過？</summary>

約 20 個，桶子已經補滿，可以一次用完；剩下的要等令牌補充。
</details>

<details>
<summary>3. 斷路器處於「半開」狀態時做什麼？</summary>

放少量請求過去試探。成功就恢復成關閉（正常呼叫），失敗就再打開。
</details>

<details>
<summary>4. 外部 API 變慢，為什麼會讓完全不相關的功能也掛掉？怎麼防止？</summary>

慢呼叫佔用 worker，依 Little's Law 並行數暴增，worker 被用光，其他功能也沒有 worker 可用。用逾時、隔艙（限制這個下游能用的並行數）和斷路器防止。
</details>

## 重點

- 不冪等的操作用 idempotency key 讓重試變安全，伺服器存下 key 和結果，重複時回傳舊結果。
- 用 token bucket 依帳號或 API key 限流，允許短暫爆發、限制長期速度，回 429 並附 `Retry-After`。
- 每個遠端呼叫都設逾時；重試只針對暫時性錯誤和冪等操作，只在一層、加退避和 jitter。
- 用斷路器、隔艙、降級和負載卸除防止連鎖故障，事先決定好哪些功能可以先犧牲。

## 參考資料

- AWS Builders' Library：[Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- Stripe API 文件：[Idempotent requests](https://docs.stripe.com/api/idempotent_requests)
- Martin Fowler：[Circuit Breaker](https://martinfowler.com/bliki/CircuitBreaker.html)
- RFC 6585：[Additional HTTP Status Codes](https://www.rfc-editor.org/rfc/rfc6585.html)（定義 429）
- Google SRE Book：[Handling Overload](https://sre.google/sre-book/handling-overload/)、[Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
