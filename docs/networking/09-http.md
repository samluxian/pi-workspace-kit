# 第 9 課：HTTP

[目錄](README.md) ｜ 上一課：[TLS 與 HTTPS](08-tls-https.md) ｜ 下一課：[Proxy 與負載平衡](10-proxy-load-balancing.md)

## 學完這節你能

- 讀懂一個 HTTP 請求和回應的組成。
- 判斷哪些請求可以安全地重送。
- 從狀態碼判斷問題可能出在哪裡，特別是 502、503、504。
- 說明常見 header 的用途，以及快取怎麼運作。
- 解釋 CORS 錯誤是怎麼回事，以及該在哪裡修。
- 比較 HTTP 各版本，以及伺服器主動推送資料的幾種方式。

## 開始前

請先讀完[第 8 課](08-tls-https.md)，本課會用到 TCP、TLS、port、連線、head-of-line blocking、QUIC。

## 本節新名詞

- **HTTP（HyperText Transfer Protocol，超文字傳輸協定）**：瀏覽器和網站之間交換資料的協定。
- **方法（method）**：請求要做的動作類型，例如 GET（取得）、POST（送出新資料）、PUT（整筆取代）、PATCH（部分修改）、DELETE（刪除）。
- **路徑（path）**：網址中網域後面的部分，例如 `/products/42`。
- **body（本文）**：請求或回應中真正的內容，例如表單資料、網頁內容。
- **HTML、CSS、JavaScript**：組成網頁的三種檔案。HTML 是網頁的內容和結構，CSS 是外觀樣式，JavaScript 是在瀏覽器裡執行、讓網頁能互動的程式。
- **JSON**：程式之間交換資料最常用的文字格式，例如 `{"id":42,"name":"Coffee"}`。
- **query string（查詢字串）**：網址中 `?` 後面的部分，例如 `?page=2&sort=price`。
- **狀態碼（status code）**：回應開頭的三位數字，告訴你結果如何，例如 200 成功、404 找不到。
- **safe（安全方法）**：不要求伺服器改變任何資料的請求。
- **idempotent（冪等）**：送一次和送很多次，最後結果都一樣。
- **無狀態（stateless）**：伺服器不會自動記得你上一個請求。
- **cookie**：網站存在瀏覽器裡的小資料，每次請求時瀏覽器會自動帶上，常用來保持登入。
- **token（權杖）**：代表身分或權限的一段字串，請求時帶上就能證明「我已登入」。
- **proxy（代理）**：替別人轉送請求的中間程式，第 10 課會詳細介紹。
- **後端（backend）**：proxy 或負載平衡器後面，真正處理請求的伺服器。
- **header（標頭）**：HTTP 請求和回應中的附加資訊欄位，格式是「名稱: 值」。（概念和第 1 課封包的 header 相同，但這裡是 HTTP 層的。）
- **User-Agent**：說明「我是什麼瀏覽器或程式」的 header，可以隨意偽造。
- **快取（cache）**：在本課指把網頁或檔案存起來，下次直接使用，不必重新下載。
- **ETag**：伺服器替某個版本內容貼的標籤，用來判斷內容有沒有變。
- **request ID（請求編號）**：替每個請求產生的唯一編號，用來在多個系統的日誌中追蹤同一個請求。
- **CORS（Cross-Origin Resource Sharing，跨來源資源共用）**：瀏覽器的安全規則，決定一個網頁能不能讀取另一個來源的回應。
- **origin（來源）**：由 scheme（`https`）、主機名稱、port 三者組成，例如 `https://app.example.com:443`。
- **preflight（預檢請求）**：瀏覽器在送出某些請求前，先用 `OPTIONS` 方法問伺服器「我可以送嗎？」
- **multiplexing（多工）**：在一條連線上同時傳送多個請求和回應。
- **ALPN（Application-Layer Protocol Negotiation）**：TLS 交握時順便協商要用哪個 HTTP 版本。
- **polling（輪詢）**：client 每隔一段時間問一次「有新資料嗎？」
- **long polling（長輪詢）**：client 問了之後，伺服器等到有新資料才回答。
- **SSE（Server-Sent Events）**：伺服器透過一條保持開著的連線，持續把資料推給瀏覽器。
- **WebSocket**：在一條連線上讓瀏覽器和伺服器雙向即時傳訊息的協定。
- **upgrade（升級）**：HTTP 連線切換成另一種協定（例如 WebSocket）的機制。
- **heartbeat（心跳）**：定期送出的小訊息，確認連線還活著。
- **APNs、FCM**：Apple 和 Google 的手機推播服務。
- **device token（裝置權杖）**：推播服務發給每支手機的識別碼，用來指定推播給誰。

## 概念

### 請求與回應長什麼樣子

HTTP 是純文字的對話。一個請求：

```
GET /products/42 HTTP/1.1          ← 方法、路徑、版本
Host: shop.example.com             ← header
Accept: application/json           ← header
                                   ← 空行，代表 header 結束
（body，GET 通常沒有）
```

一個回應：

```
HTTP/1.1 200 OK                    ← 版本、狀態碼
Content-Type: application/json     ← header
Content-Length: 27

{"id":42,"name":"Coffee"}          ← body
```

**query string 會被寫進日誌和瀏覽紀錄**，所以不要把密碼或敏感資料放在網址裡。

### 哪些請求可以重送

- **safe**：不改變伺服器資料，例如 GET（讀取）。
- **idempotent**：送一次和送很多次效果相同。GET、PUT（整筆取代成某個值）、DELETE（刪除某筆）都是。POST（新增）不是，送兩次可能建立兩筆訂單；PATCH 不保證。

為什麼重要？連線中途斷掉時，你**無法知道**伺服器到底有沒有執行請求。只有冪等的請求可以放心直接重試。

HTTP 本身是無狀態的，伺服器不會記得你是誰。登入狀態靠每次請求都帶上 cookie 或 token 來維持。

### 只要看到狀態碼

**只要拿到 HTTP 狀態碼，就代表 DNS、連線、TLS 都已經通了**，至少通到「某個會講 HTTP 的程式」。問題在於那個程式說了什麼。

| 狀態碼 | 意義 |
| --- | --- |
| 200 | 成功 |
| 301、302 | 重新導向到另一個網址，301 是永久、302 是暫時 |
| 304 | 你的快取還是最新的，不用重新下載 |
| 400 | 請求格式錯誤 |
| 401 | 沒有登入或登入資訊無效，重新登入可能就好 |
| 403 | 知道你是誰，但你沒有權限，要請人改權限 |
| 404 | 找不到 |
| 429 | 請求太多被限流了，請放慢 |
| 500 | 伺服器程式內部出錯，通常要看應用程式自己的日誌 |
| 502 | proxy 連不上後端，或收到無效的回應 |
| 503 | 沒有可用的後端，或服務過載 |
| 504 | proxy 等後端回應等到逾時 |

**502、503、504 通常是 proxy 產生的**，不是你的程式。所以應用程式的日誌可能完全乾淨，這本身就是一條線索：問題在 proxy 和程式之間。

另外，不要把失敗包裝成 `200` 回傳（例如回 200 但 body 寫「錯誤」），這會讓監控和重試機制都誤判。

### 常見的 header

依用途分組：

- **描述訊息**：`Host` 指定要連哪個網站（HTTP/2、3 中叫 `:authority`）；`Content-Type` 說明 body 的格式；`User-Agent` 說明是什麼程式，可以偽造，不要相信。
- **身分**：cookie 要設三個屬性：`Secure`（只在 HTTPS 傳送）、`HttpOnly`（網頁的 JavaScript 讀不到，防止被偷）、`SameSite`（限制別的網站能不能帶上它）。API 常用 `Authorization` header 帶 token。
- **快取**：`Cache-Control: max-age=3600` 表示可以快取 3600 秒。到期後，瀏覽器帶著 `ETag` 問伺服器「內容變了嗎？」，沒變就回 `304`，不用重新下載。個人資料要用 `private`（只能存在使用者自己的瀏覽器）或 `no-store`（完全不存）。注意 `no-cache` 的意思是「每次使用前都要先問過伺服器」，**不是**不快取。
- **時機**：`Retry-After` 告訴 client 多久後再試，常搭配 429 或 503。
- **追蹤**：在最前面一層產生 `X-Request-ID`，每個服務都往下傳，也寫進自己的日誌。出問題時用這個編號，就能在所有系統中找到同一個請求。

header 太大（最常見是 cookie 越積越多）會得到 400 或 431，請求根本到不了你的程式。

### CORS：瀏覽器的規則

假設你在 `https://app.example.com` 的網頁裡，用 JavaScript 呼叫 `https://api.example.com`。這兩個 origin 不同（主機名稱不同），瀏覽器預設**不讓**網頁讀取回應，除非 API 伺服器明確同意。這個機制叫 CORS。

伺服器用 `Access-Control-Allow-Origin: https://app.example.com` 這個 header 表示同意。

關鍵觀念：**CORS 由瀏覽器執行**。curl 和伺服器之間的呼叫都不受 CORS 影響。

要注意的細節：

- 當請求送 JSON、帶 `Authorization` header，或用 PUT 等方法時，瀏覽器會先送一個 `OPTIONS` preflight 問伺服器。preflight **不會帶登入資訊**，所以伺服器的登入檢查不能擋掉它。
- 不需要 preflight 的簡單請求，伺服器可能**已經執行了**，只是瀏覽器不讓網頁讀到回應。
- 要帶 cookie 時，伺服器必須寫出具體的 origin，不能用 `*`，並且回 `Access-Control-Allow-Credentials: true`。
- 伺服器出錯回 500 時，如果錯誤回應沒有帶 CORS header，瀏覽器會顯示成 CORS 錯誤，讓人誤以為是 CORS 設定問題。
- CORS 要在伺服器或 proxy 修正。前端設 `no-cors` 沒有用，只會讓你完全讀不到回應。
- CORS 不是 API 的權限控管，API 仍然要自己檢查權限。

### HTTP 的版本

| 版本 | 傳輸 | 特點 |
| --- | --- | --- |
| HTTP/1.1 | TCP | 一條連線一次只處理一個請求，所以瀏覽器對每個網站開約 6 條連線 |
| HTTP/2 | TCP | 一條連線同時處理多個請求（multiplexing），header 也會壓縮。但底層 TCP 掉一個封包，所有請求都要等 |
| HTTP/3 | QUIC | 每個請求是獨立的 stream，互不阻塞；UDP 被擋時退回 TCP |

版本是在連線時協商的（透過 ALPN、`Alt-Svc` header 或 DNS 的 HTTPS 紀錄），而且**只代表單一段**。例如瀏覽器到 CDN 用 HTTP/3，CDN 到你的伺服器可能用 HTTP/1.1，所以伺服器日誌裡的版本只是最後一段。

### 伺服器怎麼主動推送資料

HTTP 原本是「client 問、server 答」。需要伺服器主動通知時，從最簡單的開始選：

| 方式 | 做法 | 適用 |
| --- | --- | --- |
| polling | client 每隔幾秒問一次 | 資料變動慢 |
| long polling | client 問了，server 等到有新資料才回 | 需要即時，但量不大 |
| SSE | 一條連線一直開著，server 持續往瀏覽器送 | 只有 server 往瀏覽器送；要注意 proxy 會不會把資料緩存起來不送 |
| WebSocket | 一條雙向連線，兩邊都能隨時送 | 雙向即時；proxy 要支援 upgrade，斷線重連要自己寫 |

長時間開著的連線都需要 heartbeat，避免被中間設備當成閒置而切斷。

**手機推播**（APNs、FCM）的做法不同：手機自己主動連出去，和推播服務保持一條所有 app 共用的連線。你的伺服器用 device token 請推播服務幫忙轉送。推播**不保證送達**，所以要把它當成「有東西變了，請來看」的提示，真正的資料仍然放在伺服器上，讓 app 收到通知後自己來拿。

## 動手做

### 實驗 1：看一次完整的 HTTP 對話

```bash
curl -v https://example.com -o /dev/null    # Windows：curl.exe -v https://example.com -o NUL
```

輸出的每一行開頭符號：

- `>`：curl 送出的內容（請求）。
- `<`：收到的內容（回應）。
- `*`：curl 自己的說明，例如連線和 TLS 過程。

找出：請求的方法和路徑、`Host` header、回應的狀態碼、`Content-Type`。

### 實驗 2：只看回應的 header

```bash
curl -I https://example.com
```

找找看有沒有 `Cache-Control`、`ETag`、`Age` 這些和快取有關的 header。

### 實驗 3：看重新導向

```bash
curl -I http://example.com      # 注意是 http，不是 https
curl -IL http://github.com      # -L 會跟著重新導向走
```

觀察狀態碼是不是 301 或 302，以及 `Location` header 指向哪裡。

### 實驗 4：在瀏覽器看 header

1. 在瀏覽器按 `F12` 打開開發者工具，切到 Network（網路）分頁。
2. 重新整理頁面。
3. 點第一個請求，看 Headers 區塊裡的請求 header 和回應 header。

## 常見誤解

- **「看到 502，就是我的程式壞了。」** 502、503、504 通常是 proxy 產生的，看 proxy 和後端之間。
- **「`no-cache` 就是不快取。」** 是每次使用前要重新驗證，不快取要用 `no-store`。
- **「CORS 錯誤，所以請求沒送到伺服器。」** 請求或 preflight 已經到了伺服器。
- **「用 curl 測試正常，CORS 一定沒問題。」** curl 不執行 CORS，只有瀏覽器會。
- **「POST 失敗就自動重試。」** POST 不是冪等的，重試可能重複下單。

## 自我檢測

<details>
<summary>1. 使用者回報網頁顯示 504，你的應用程式日誌沒有任何錯誤，問題可能在哪裡？</summary>

proxy 等後端等到逾時。可能是程式處理太久，超過 proxy 的逾時設定，或 proxy 連不到程式。去看 proxy 的日誌，用 request ID 對照。
</details>

<details>
<summary>2. 401 和 403 差在哪？</summary>

401 是沒登入或登入資訊無效，重新登入可能就好；403 是身分已知但沒有權限，要改權限。
</details>

<details>
<summary>3. 付款 API 呼叫時連線斷了，能不能直接重送？</summary>

不能直接重送，因為無法知道上一次是否已經扣款。需要冪等設計，例如 idempotency key（第 14 課）。
</details>

<details>
<summary>4. 前端呼叫 API 出現 CORS 錯誤，但用 curl 呼叫正常，該在哪裡修？</summary>

在 API 伺服器或它前面的 proxy 加上正確的 `Access-Control-Allow-Origin` 等 header。也要確認不是 500 錯誤沒帶 CORS header 造成的假象。
</details>

<details>
<summary>5. 個人帳戶頁面應該用什麼 Cache-Control？</summary>

`private` 或 `no-store`，避免被共用的快取（例如 CDN）存起來給別人看到。
</details>

## 重點

- 請求由方法、路徑、header、body 組成；不要把祕密放在 query string。
- 只有冪等請求能直接重試。
- 拿到狀態碼就代表網路和 TLS 都通了；502、503、504 先查 proxy。
- `no-cache` 是要重新驗證，不是不快取；個人資料用 `private` 或 `no-store`。
- CORS 由瀏覽器執行，要在伺服器修，也不能取代權限檢查。
