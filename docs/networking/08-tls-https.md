# 第 8 課：TLS 與 HTTPS

[目錄](README.md) ｜ 上一課：[DNS 與時間同步](07-dns-and-time.md) ｜ 下一課：[HTTP](09-http.md)

## 學完這節你能

- 說出 TLS 保護了什麼、沒有保護什麼。
- 用簡單的方式說明加密連線怎麼建立，以及為什麼舊的流量不會因為金鑰外洩而被解開。
- 說明瀏覽器怎麼確認網站憑證是真的。
- 看到憑證錯誤時，判斷是哪一項檢查失敗、可能原因是什麼。

## 開始前

請先讀完[第 7 課](07-dns-and-time.md)，本課會用到 DNS、RTT、TCP、時鐘同步。

## 本節新名詞

- **TLS（Transport Layer Security，傳輸層安全性協定）**：替網路連線加密並驗證對方身分的協定。前身叫 SSL，很多工具名稱還保留 SSL 字樣。
- **HTTPS**：用 TLS 加密的 HTTP，也就是網址開頭是 `https://`、網址列有鎖頭的網頁。
- **加密（encryption）**：把資料變成只有持有金鑰的人才看得懂的亂碼。
- **完整性（integrity）**：確保資料在路上沒有被修改。
- **中間人攻擊（man-in-the-middle attack）**：攻擊者躲在雙方中間，假扮成對方，偷看或竄改內容。
- **SNI（Server Name Indication）**：建立 TLS 連線時，client 先告訴 server「我要連的是哪個網站名稱」，通常沒有加密。
- **終止（termination）**：TLS 在某個設備被解密，之後的路段就不再是 TLS 加密的。
- **負載平衡器（load balancer）**：把流量分給多台伺服器的設備，第 10 課會介紹。
- **CDN（Content Delivery Network，內容傳遞網路）**：在世界各地放置副本、讓使用者就近取得內容的服務，第 10 課會介紹。
- **金鑰（key）**：加密和解密用的一段祕密數字，像鑰匙。
- **金鑰對（key pair）**：一組成對的金鑰，**公鑰**可以公開給任何人，**私鑰**只有自己保管。用私鑰簽的名，任何人都能用公鑰驗證。
- **key exchange（金鑰交換）**：雙方在公開的網路上，協商出一個只有彼此知道的共享祕密。
- **對稱金鑰（symmetric key）**：加密和解密用同一把金鑰，速度快，用來加密實際資料。
- **簽章（signature）**：用私鑰對資料做的數位簽名，證明「這是我發的、內容沒被改過」。
- **forward secrecy（前向保密）**：即使日後長期金鑰外洩，也無法解開過去錄下來的流量。
- **post-quantum（後量子）**：能抵抗未來量子電腦破解的加密方法。
- **憑證（certificate）**：網站的「身分證」，記錄網站名稱和公鑰，並由 CA 簽章擔保。
- **SAN（Subject Alternative Name）**：憑證中列出「這張憑證適用哪些名稱」的欄位。
- **common name（一般名稱）**：憑證中舊式的名稱欄位，現在已不用於比對。
- **CA（Certificate Authority，憑證機構）**：負責核發和簽署憑證的機構。
- **憑證鏈（certificate chain）**：從網站憑證，經過中繼憑證，一路連到根憑證的信任鏈。
- **中繼憑證（intermediate certificate）**：CA 用來實際簽發網站憑證的憑證，它本身由根憑證簽署。
- **根憑證（root certificate）與 trust store（信任清單）**：作業系統或瀏覽器內建一份「我信任這些 CA」的清單，裡面是根憑證。
- **萬用字元憑證（wildcard certificate）**：例如 `*.example.org`，可用於一層的所有子名稱。
- **ACME（Automatic Certificate Management Environment）**：自動申請和續期憑證的標準協定。
- **Let's Encrypt**：一個免費、自動化的 CA，使用 ACME。
- **session resumption（連線恢復）**：重新連線時沿用上次協商的結果，省去部分步驟。
- **0-RTT**：重新連線時，在交握完成前就先送出資料。
- **replay（重送攻擊）**：攻擊者把錄下的請求原封不動再送一次。
- **ECH（Encrypted Client Hello）**：把 SNI 也加密的新技術。
- **自簽憑證（self-signed certificate）**：自己簽給自己的憑證，沒有 CA 擔保。
- **私有 CA（private CA）**：公司內部自己架設的 CA，外部的電腦預設不信任。
- **CA bundle**：一個存放受信任根憑證的檔案。精簡的容器映像常常沒有它。
- **解密代理（TLS inspection proxy）**：公司用來解開員工 HTTPS 流量做檢查的設備，會改用公司自己的 CA 重新簽憑證。
- **HSTS（HTTP Strict Transport Security）**：網站告訴瀏覽器「以後只准用 HTTPS 連我」。
- **mTLS（mutual TLS，雙向 TLS）**：不只 server 出示憑證，client 也要出示憑證證明身分。

## 概念

### TLS 提供三件事

1. **加密**：路徑上的任何人（咖啡店 Wi-Fi、ISP）只看得到亂碼。
2. **完整性**：資料在路上被改了任何一個 byte，連線就會失敗。
3. **驗證**：確認你連到的真的是你要連的網站，而不是冒牌貨，防止中間人攻擊。

但有些東西仍然看得到：

- 你連到的 IP 位址。
- 流量的時間和大小。
- 通常還有網站名稱，因為 SNI 和 DNS 查詢多半沒有加密。

也要記得兩個限制：

- 有效憑證只證明「對方確實控制這個網域名稱」，**不代表這個網站是誠實的**。詐騙網站也可以有鎖頭。
- TLS 只保護到「終止點」。網站常把 TLS 終止在負載平衡器或 CDN，從那裡到真正伺服器的那一段，需要另外保護。

### 三組金鑰各司其職

建立 TLS 連線時用到三組金鑰：

1. **臨時金鑰對**：每條連線都新產生一組，雙方透過 key exchange 各自算出同一個共享祕密。這個祕密**從來不在網路上傳送**，偷聽的人拿不到。
2. **對稱金鑰**：從共享祕密導出，用來加密實際傳送的資料，速度快。
3. **憑證的長期金鑰對**：只用來簽章，證明「我就是這個網站」，不用來加密資料。

比喻：兩人在眾目睽睽之下，用一種數學技巧各自算出同一個密碼（key exchange），旁人看完全程也算不出來；之後用這個密碼鎖上箱子傳東西（對稱金鑰）。網站另外出示一張由公證人（CA）蓋章的身分證（憑證），證明自己是本人。

**forward secrecy**：TLS 1.3 用完就丟掉臨時金鑰。所以就算網站的憑證私鑰日後外洩，攻擊者也解不開過去錄下的流量，因為每條連線的密碼都是用早已銷毀的臨時金鑰算出來的。

部分瀏覽器和程式函式庫已經加入能抵抗量子電腦的 post-quantum 混合金鑰交換，只要保持軟體更新就會自動使用。最重要的原則：**不要自己實作加密**，用現成、維護中的函式庫。

### 瀏覽器怎麼驗證憑證

憑證裡記錄了：適用的名稱（看 SAN 欄位，不看 common name）、公鑰、有效期間，以及簽發者的簽章。

client 驗證時會檢查四件事：

1. **憑證鏈**：從網站憑證開始，經過中繼憑證，能不能一路連到 trust store 裡某個受信任的根憑證。就像確認「身分證是政府發的，而這個政府是我承認的」。
2. **名稱**：憑證上的名稱和你要連的網址是否相符。
3. **時間**：現在是否在有效期間內（所以第 7 課的時鐘很重要）。
4. **擁有私鑰**：server 必須用對應的私鑰做簽章，證明憑證不是偷來的。

萬用字元憑證要注意範圍：`*.example.org` 涵蓋 `www.example.org`，但**不涵蓋** `example.org` 本身，也**不涵蓋** `a.b.example.org`（兩層）。

公開憑證的有效期正在逐步縮短，手動續期已經不可行，必須用 ACME 自動化。另外要自己設定到期告警，因為 Let's Encrypt 已經不再寄到期提醒信。

### 加密連線要花多少時間

- TLS 1.3 交握只要一個 RTT。
- 一條全新的 HTTPS 連線，要先花 TCP 交握一個 RTT、TLS 交握一個 RTT，才能送出請求。
- session resumption 讓重新連線時可以省掉憑證驗證等步驟。
- 0-RTT 讓重新連線時第一個封包就帶資料，但這個資料可能被攻擊者錄下來 replay，所以不能用在付款這類「做兩次會出事」的請求。
- ECH 可以把 SNI 也加密，讓旁人看不到你連哪個網站。

### 讀懂憑證錯誤

每種錯誤都對應四項檢查中的一項：

| 錯誤 | 失敗的檢查 | 常見原因 |
| --- | --- | --- |
| `expired`、`not yet valid` | 時間 | 憑證續期失敗、這台電腦的時鐘錯了 |
| `hostname mismatch` | 名稱 | 憑證的 SAN 沒有列這個名稱、直接用 IP 位址連線 |
| `unknown issuer` | 簽發者 | 自簽憑證、私有 CA 不在 trust store 裡 |
| `unable to get local issuer certificate` | 憑證鏈 | server 沒有送出中繼憑證、容器裡沒有 CA bundle、公司的解密代理換了憑證 |

一個常見的困惑：**瀏覽器正常，程式卻失敗**。原因常是 server 漏送了中繼憑證，瀏覽器會自己想辦法補上，但程式不會。可以用 `openssl s_client -showcerts` 看 server 實際送出了哪些憑證。

絕對不要用 `curl -k` 或在程式中關閉憑證驗證來讓錯誤消失。那等於關掉了 TLS 的「驗證」功能，中間人攻擊就變得可能。

其他相關機制：

- **HSTS** 讓瀏覽器記住「這個網站只能用 HTTPS」，防止被降級成不加密的 HTTP。
- **mTLS** 讓 client 也出示憑證，通常由公司的私有 CA 簽發，用於公司內部服務之間互相驗證身分。

## 動手做

### 實驗 1：在瀏覽器看憑證

1. 打開任一個 HTTPS 網站。
2. 點網址列左邊的鎖頭（或設定圖示），找到「連線安全」→「憑證有效」之類的選項。
3. 找出：簽發者（CA 名稱）、有效期限、SAN（可能叫「主體替代名稱」）、憑證鏈有幾層。

### 實驗 2：用 curl 看 TLS 過程

```bash
curl -v -o /dev/null https://example.com      # Windows：curl.exe -v -o NUL https://example.com
```

`-v` 會顯示詳細過程，`-o /dev/null` 表示丟掉網頁內容。在輸出中找：

- `SSL connection using TLSv1.3`：使用的 TLS 版本。
- `subject:`、`issuer:`、`expire date:`：憑證的名稱、簽發者、到期日。
- `SSL certificate verify ok`：四項檢查都通過。

### 實驗 3：看 server 送出的憑證鏈（Linux、macOS）

```bash
openssl s_client -connect example.com:443 -servername example.com -showcerts </dev/null
```

找出 `Certificate chain` 底下有幾張憑證（`0 s:`、`1 s:`……），每張的 `s:` 是持有者，`i:` 是簽發者。前一張的 `i:` 應該等於後一張的 `s:`，這就是一條鏈。

### 實驗 4：看看錯誤長什麼樣子

```bash
curl https://expired.badssl.com/
curl https://wrong.host.badssl.com/
curl https://self-signed.badssl.com/
```

badssl.com 是專門提供各種錯誤憑證的測試網站。對照上面的錯誤表，判斷每個錯誤屬於哪一項檢查。

## 常見誤解

- **「有鎖頭的網站就是安全、可信的。」** 鎖頭只代表連線加密、對方控制這個名稱。
- **「HTTPS 會隱藏我連了哪個網站。」** IP 位址和通常的網站名稱仍然看得到。
- **「憑證錯誤就加 `-k` 跳過。」** 這等於關掉身分驗證。
- **「瀏覽器正常，所以憑證沒問題。」** 瀏覽器會自己補中繼憑證，程式不會。

## 自我檢測

<details>
<summary>1. 網站憑證是 `*.example.org`，使用者連 `https://example.org` 會怎樣？</summary>

出現 hostname mismatch 錯誤。萬用字元不涵蓋網域本身，憑證的 SAN 要另外加上 `example.org`。
</details>

<details>
<summary>2. 程式跑在一個精簡的容器裡，連任何 HTTPS 網站都顯示 `unable to get local issuer certificate`，最可能的原因是？</summary>

容器裡沒有 CA bundle，程式沒有信任清單可以比對。在映像中安裝 CA 憑證套件。
</details>

<details>
<summary>3. 什麼是 forward secrecy？它防的是什麼情況？</summary>

每條連線用臨時金鑰協商，用完就丟。即使日後網站的憑證私鑰外洩，也解不開過去錄下的流量。
</details>

<details>
<summary>4. 一條全新的 HTTPS 連線，在送出第一個請求前要花幾個 RTT？</summary>

兩個：TCP 交握一個、TLS 1.3 交握一個。
</details>

<details>
<summary>5. 為什麼 0-RTT 不能用在付款請求？</summary>

0-RTT 的資料可能被攻擊者錄下並重送（replay），付款就可能被執行兩次。
</details>

## 重點

- TLS 提供加密、完整性、驗證；IP 位址和網站名稱仍可能被看到，TLS 也只保護到終止點。
- 每條連線用臨時金鑰協商共享祕密，憑證金鑰只用來證明身分，因此有 forward secrecy。
- 驗證四件事：憑證鏈、名稱、時間、私鑰簽章；錯誤訊息直接對應其中一項。
- 憑證續期要用 ACME 自動化，並自己設到期告警。
- 不要用 `-k` 或關閉驗證來消除錯誤，要找出是哪一項檢查失敗。
