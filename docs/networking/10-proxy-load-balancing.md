# 第 10 課：Proxy 與負載平衡

[目錄](README.md) ｜ 上一課：[HTTP](09-http.md) ｜ 下一課：[防火牆與 VPN](11-firewall-vpn.md)

## 學完這節你能

- 分辨 forward proxy 和 reverse proxy。
- 說明負載平衡器怎麼把流量分給多台伺服器，以及 L4 和 L7 的差別。
- 在有 proxy 的環境中找出使用者真正的 IP 位址，並避開被偽造的陷阱。
- 把 proxy 和程式的逾時、大小限制對齊，避免 502、504、413。
- 說明 CDN 和 anycast 怎麼讓使用者更快連到服務。

## 開始前

請先讀完[第 9 課](09-http.md)，本課會用到 HTTP 狀態碼、header、`Cache-Control`、TLS 終止、BGP。

## 本節新名詞

- **forward proxy（正向代理）**：站在 client 這邊，替 client 對外發出請求的代理。
- **reverse proxy（反向代理）**：站在 server 這邊，替後面的伺服器接收請求的代理。
- **環境變數（environment variable）**：作業系統提供給程式讀取的設定值，例如 `https_proxy`。
- **腳本（script）**：一段用來自動化工作的小程式。
- **Nginx、HAProxy**：常見的 reverse proxy 和負載平衡軟體。
- **負載平衡（load balancing）**：把流量分散給多台伺服器，避免某一台過載。
- **演算法（algorithm）**：解決問題的固定步驟，這裡指「下一個請求要給哪一台」的規則。
- **hash（雜湊）**：把一個值（例如 client 的 IP）算成一個固定數字的方法，同樣的輸入一定得到同樣的結果。
- **consistent hashing（一致性雜湊）**：一種雜湊分配方式，伺服器數量改變時，只有少數 client 會被分到別台。
- **health check（健康檢查）**：負載平衡器定期確認每台伺服器還能不能正常服務。
- **sticky session（黏著工作階段）**：讓同一個使用者一直被分到同一台伺服器。
- **session（工作階段）**：伺服器為一個使用者保存的狀態，例如購物車內容。
- **drain（排空）**：停機前先不再分配新請求，等進行中的請求處理完。
- **gRPC**：一種常用於服務之間呼叫的協定，建立在 HTTP/2 上。
- **CPU（中央處理器）**：電腦負責運算的核心零件，CPU 用滿時程式會變慢。
- **明文（plaintext）**：沒有加密的原始內容。
- **私鑰（private key）**：憑證對應的祕密金鑰（第 8 課）。
- **PROXY protocol**：L4 負載平衡器在連線一開始，先告訴後端「原始 client 的位址是什麼」的協定。
- **redirect 迴圈**：網站不斷把請求導向自己，瀏覽器顯示「重新導向次數過多」。
- **edge（邊緣節點）**：CDN 分布在世界各地、靠近使用者的伺服器。
- **origin（源站）**：在 CDN 的語境中，指你自己真正的伺服器。（和第 9 課 CORS 的 origin 不同。）
- **cache key（快取鍵）**：CDN 用來判斷「兩個請求是不是要同一份內容」的依據。
- **purge（清除快取）**：主動要求 CDN 刪掉某些快取。
- **origin shielding（源站防護）**：讓 CDN 各地節點先向一個中間層要資料，減少直接回到源站的次數。
- **回源（origin fetch）**：CDN 沒有快取時，回到源站拿資料。
- **hit/miss（命中/未命中）**：請求有沒有在快取中找到。
- **anycast（任播）**：多個地點同時宣告同一段 IP 位址，使用者會被帶到路由上最近的地點。

## 概念

### 兩種 proxy

proxy 是站在中間轉送請求的程式，依照它替誰服務分兩種：

- **forward proxy（替 client 做事）**：公司常用來管控員工對外連線，所有對外請求都要經過它。比喻：公司的收發室，員工的信都由收發室代寄。
- **reverse proxy（替 server 做事）**：放在網站伺服器前面，可以終止 TLS、依網址路徑把請求分給不同程式、限流、限制上傳大小。Nginx、HAProxy 是常見的軟體。比喻：餐廳的櫃檯，客人只跟櫃檯接觸，櫃檯再把單交給不同的廚房。

forward proxy 的常見問題：**瀏覽器正常，腳本卻 timeout**。原因是瀏覽器有設定 proxy，而腳本讀的是 `http_proxy`、`https_proxy` 這兩個環境變數，沒設定就直接往外連，被公司防火牆擋掉。另外，公司內部的服務要加進 `no_proxy`，讓它們不經過 proxy。

### 負載平衡：分給哪一台

負載平衡器決定每個請求要給哪一台伺服器，常見演算法：

- **round robin（輪流）**：一台一台輪流給。請求大小差不多時適用。
- **least connections（最少連線）**：給目前連線最少的那台。請求大小差很多時比較平均。
- **hashing**：依 client 的某個值算出固定的伺服器，同一個 client 傾向到同一台。用 consistent hashing 時，新增或移除伺服器只會讓少數 client 換到別台。

**health check** 要注意：它應該只檢查「這台伺服器本身能不能服務」，不要去檢查共用的資料庫。否則資料庫短暫異常時，所有伺服器的健康檢查同時失敗，全部被移除，所有使用者都拿到 503。

**sticky session** 會造成負載不平均，有些伺服器特別忙。比較好的做法是把 session 存在所有伺服器共用的儲存空間，這樣任何一台都能服務任何使用者。

**部署時先 drain 再停機**：先讓負載平衡器不再分配新請求給它，等手上的請求處理完再關掉，使用者就不會遇到中斷。

### L4 和 L7 負載平衡

第 1 課說過，L4 只看位址和 port，L7 會讀懂請求內容。

| | L4 負載平衡 | L7 負載平衡 |
| --- | --- | --- |
| 看什麼 | 位址和 port | 網址路徑、header 等請求內容 |
| 分配單位 | 每條連線 | 每個請求 |
| 能做什麼 | 處理任何 TCP/UDP 流量；TLS 可以直接穿過不解開 | 依路徑分流、失敗時重試 |
| 代價 | 長時間的連線會一直落在同一台 | 需要較多 CPU、增加延遲；握有私鑰，看得到明文 |

一個常見陷阱：gRPC 使用 HTTP/2 長連線，一條連線上跑很多請求。L4 負載平衡器以連線為單位分配，所以所有請求都落在同一台伺服器上。這種情況要用 L7 負載平衡器，或由 client 自己做負載平衡（第 14 課）。

### 經過 proxy 之後，誰是真正的 client

經過 proxy 後，伺服器看到的連線來源是 proxy 的位址，不是使用者的。真正的 client 位址會放在 `X-Forwarded-For` 或 `Forwarded` header 裡。

`X-Forwarded-For` 可能有好幾個位址，例如 `203.0.113.7, 198.51.100.2, 10.0.0.5`，每經過一層 proxy 就在後面加一個。讀法：

1. **從右往左讀**，跳過你自己的 proxy 的位址。
2. 第一個不是你自己 proxy 的位址，就是真正的 client。
3. **不要相信最左邊的值**，它可能是攻擊者在請求中自己寫進去的。
4. 確保外部只能透過你的 proxy 連到伺服器，否則攻擊者可以直接連伺服器並偽造整個 header。

L4 負載平衡器不會加 HTTP header，可以改用 PROXY protocol 傳遞原始位址。伺服器必須設定成「預期收到 PROXY protocol」，兩邊不一致就會連線失敗。

TLS 在 proxy 終止時，proxy 到程式之間是 HTTP。如果程式的規則是「收到 HTTP 就導向 HTTPS」，它會一直認為請求是 HTTP 而不斷導向，造成 redirect 迴圈。解法是讓程式信任 proxy 傳來的 `X-Forwarded-Proto` header，從中得知原始請求是 HTTPS。

### 各層限制要對齊

proxy 和程式各有自己的逾時和大小限制，不一致時會出現讓人困惑的錯誤：

| 狀況 | 結果 |
| --- | --- |
| proxy 最多等 30 秒，程式要跑 40 秒 | 504，程式其實還在跑 |
| 程式的閒置連線逾時比 proxy 短 | 偶發的 502：程式關掉連線的同時，proxy 剛好送了請求進來 |
| 上傳的 body 超過 proxy 的大小上限 | 413，程式日誌完全看不到這個請求 |

### CDN：把內容放到靠近使用者的地方

CDN 在世界各地的 edge 節點存放你網站內容的副本，使用者從最近的節點拿資料，速度快很多，也減輕源站的負擔。

快取規則由源站回應的 `Cache-Control` header 決定（第 9 課）。要小心：

- **cache key** 通常是「名稱、路徑和 query string」。個人頁面如果允許快取，第一個人的頁面可能被存起來，下一個人看到的就是別人的資料。
- `Vary` header 會讓 CDN 依某些請求 header 分開快取，處理不當時會造成快取錯亂或命中率很低。
- 更新檔案時，在**檔名加上版本號**（例如 `app.3f9a.js`），比 purge 乾淨，也能放心設定很長的快取時間。
- origin shielding 可以減少回源次數。
- 源站的防火牆應該只接受來自 CDN 的流量，否則攻擊者可以繞過 CDN 直接打源站。
- 用 `curl -I` 看回應的 `Age` header（快取存了幾秒）和各家 CDN 的 hit/miss header。

### anycast：同一個位址，多個地點

anycast 讓好幾個地點同時宣告同一段 IP 位址，BGP（第 4 課）會把每個使用者帶到路由上最近的那個地點。

- 很適合 DNS 這種「一問一答、很快結束」的交換。
- TCP 長連線在路由變動時，可能被帶到另一個地點，對方不認得這條連線，就會 reset。
- 某個地點故障時，撤回該地點的路由宣告，流量通常在一分鐘左右轉到其他地點。

## 動手做

### 實驗 1：看看有沒有設定 proxy

Linux 或 macOS：

```bash
env | grep -i proxy
```

Windows：

```powershell
Get-ChildItem Env: | Where-Object Name -match proxy
```

沒有輸出代表沒有設定 proxy 環境變數。在公司網路中，如果瀏覽器能上網但指令列工具不行，可以檢查這裡。

### 實驗 2：觀察 CDN 快取

```bash
curl -sI https://www.cloudflare.com | grep -i -E 'age|cache|cf-'
curl -sI https://www.cloudflare.com | grep -i -E 'age|cache|cf-'
```

連續執行兩次，觀察 `cf-cache-status`（HIT 或 MISS）和 `age` 的變化。不同 CDN 用的 header 名稱不同。

### 實驗 3：計算 proxy 後的 client 位址

你的伺服器前面有兩層自己的 proxy，位址是 `10.0.0.5` 和 `198.51.100.2`。收到：

```
X-Forwarded-For: 192.0.2.99, 203.0.113.7, 198.51.100.2
```

連線來源是 `10.0.0.5`。真正的 client 是誰？

<details>
<summary>答案</summary>

從右往左：`10.0.0.5`（連線來源，自己的 proxy）、`198.51.100.2`（自己的 proxy，跳過）、`203.0.113.7`，第一個不是自己的，就是 client。最左邊的 `192.0.2.99` 可能是偽造的。
</details>

## 常見誤解

- **「health check 要檢查所有依賴才完整。」** 檢查共用資料庫會讓所有伺服器同時被移除。
- **「`X-Forwarded-For` 的第一個位址就是使用者。」** 最左邊的值可以被偽造，要從右往左讀。
- **「加了負載平衡器，gRPC 流量就會平均。」** L4 以連線分配，長連線會集中在一台。
- **「CDN 只要開啟就好。」** 個人化頁面被快取會洩漏別人的資料。

## 自我檢測

<details>
<summary>1. 使用者上傳大檔案得到 413，程式日誌卻沒有任何紀錄，為什麼？</summary>

body 超過 proxy 的大小上限，proxy 直接拒絕，請求沒有到程式。調整 proxy 的上限。
</details>

<details>
<summary>2. 網站偶爾出現 502，大約每幾千個請求一次，可能原因是什麼？</summary>

程式的閒置連線逾時比 proxy 短，程式剛關閉連線時 proxy 正好送出請求。把程式的閒置逾時設得比 proxy 長。
</details>

<details>
<summary>3. 資料庫重啟 10 秒，結果整個網站全部 503，最可能的設計問題是什麼？</summary>

health check 檢查了共用資料庫，所有伺服器同時被判定不健康而移除。
</details>

<details>
<summary>4. 網站在 proxy 終止 TLS 後出現「重新導向次數過多」，怎麼修？</summary>

讓程式信任 proxy 送來的 `X-Forwarded-Proto`，得知原始請求已經是 HTTPS，就不會一直導向。
</details>

<details>
<summary>5. 更新了 CSS 檔，但使用者一直拿到舊版，比較好的長期解法是什麼？</summary>

在檔名加上版本號或內容雜湊，每次更新就是新檔名，舊快取自然不會被用到。
</details>

## 重點

- forward proxy 替 client、reverse proxy 替 server；腳本要讀 proxy 環境變數。
- health check 只檢查自己；部署前先 drain。
- L4 以連線分配、L7 以請求分配；gRPC 長連線需要 L7 或 client 端負載平衡。
- 真實 client 位址從 `X-Forwarded-For` 右往左找，最左邊可能被偽造。
- proxy 和程式的逾時、閒置時間、大小上限要對齊；CDN 要小心個人化內容被快取。
