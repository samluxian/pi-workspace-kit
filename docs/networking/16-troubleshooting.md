# 第 16 課：排錯流程

[目錄](README.md) ｜ 上一課：[網路維運](15-network-operations.md)

## 學完這節你能

- 從錯誤訊息判斷請求走到了哪一步。
- 在出問題的機器上，用五個步驟由下往上找出失敗的環節。
- 用瀏覽器開發者工具和 `curl` 找出網頁慢在哪個階段。
- 知道什麼時候需要抓封包，以及怎麼讀最基本的抓包結果。
- 完整說出「在瀏覽器輸入網址後」會發生的每一步。

## 開始前

這一課把前面 15 課串起來，建議全部讀完再來。如果只想先學排錯，至少要讀完第 1 到第 9 課。

## 本節新名詞

本課只新增幾個名詞，其他都在前面的課教過，忘了可以查[名詞表](glossary.md)。

- **開發者工具（Developer Tools，DevTools）**：瀏覽器內建的檢查工具，按 `F12` 打開。
- **擴充功能（extension）**：安裝在瀏覽器上的附加程式，例如廣告封鎖器。
- **TTFB（Time To First Byte）**：從送出請求到收到第一個 byte 的時間，開發者工具中叫 Waiting。
- **抓包（packet capture）**：把經過網路介面的封包記錄下來分析。
- **pcap 檔**：抓包結果的檔案格式。
- **Wireshark**：有圖形介面的抓包分析工具，可以開啟 pcap 檔。
- **重傳（retransmission）**：TCP 沒收到 ACK 時，再次送出同一段資料。
- **個資（personal data）**：可以識別特定個人的資料，例如姓名、電話、身分證字號。

## 概念

### 第一步：逐字讀錯誤訊息

先找到**失敗那支程式**的日誌中的原始錯誤訊息，一字一字讀。不要只看「連線失敗」這種被包裝過的訊息，要找最底層的那一句。

錯誤訊息的字眼會告訴你請求走到了哪裡：

| 錯誤 | 請求走到 | 先查 | 教過的課 |
| --- | --- | --- | --- |
| `Name or service not known`、`Could not resolve host`、`UnknownHostException`、`ENOTFOUND` | 還沒送出，名稱查不到 | DNS | 7 |
| `connection refused` | 到了某台機器，但沒有程式在聽 | 程式、port、監聽位址 | 5 |
| `connection timed out` | 沒有任何回應 | 防火牆、去程和回程路由 | 4、5、11 |
| `connection reset by peer` | 連線曾經建立，後來被切斷 | 對方程式當掉、中間設備切斷閒置連線 | 5、10 |
| `read timed out` | 連線已建立，但等不到回應 | 服務本身太慢 | 5 |
| 憑證錯誤 | 到了會講 TLS 的程式 | 時間、名稱、簽發者、憑證鏈 | 8 |
| HTTP 狀態碼 | 到了會講 HTTP 的程式 | 是誰回應的？502、503、504 先看 proxy | 9、10 |

越往下，代表請求走得越遠。

### 第二步：在出問題的機器上由下往上檢查

**一定要在出問題的那台機器上**檢查，不是在你自己的筆電上。如果是容器或 Kubernetes，要進到容器或 pod 裡面執行。

**1. 機器本身**

```bash
ip addr          # 有沒有正確範圍的位址？是不是 169.254？
ip route         # 有沒有 default route？
timedatectl      # 時鐘是否同步？
```

要有正確範圍的位址和 default route。`169.254` 代表 DHCP 失敗（第 3 課）。

**2. 名稱**

```bash
dig +short NAME          # 應該回傳預期的位址
dig NAME                 # 失敗時拿掉 +short，看 status
getent hosts NAME        # 比對程式實際拿到的結果（會看 hosts 檔）
```

**3. 路徑和 port**

```bash
nc -vz -w 3 HOST PORT
```

- 結果是 refused：到對方機器上用 `ss -ltn` 看誰在聽、聽在哪個位址。
- 結果是 timeout：查防火牆和路由，再用 ping、traceroute 看封包走了多遠。
- 有 proxy 時，client 到 proxy、proxy 到後端兩段**分開測**。
- 在雲端：看路由表、安全規則和 flow log（第 12 課）。

**4. 安全連線**

```bash
curl -v https://HOST/
```

看到 `SSL certificate verify ok` 就是通過。失敗的話對照第 8 課的錯誤表。

**5. 應用程式**

讀回應的狀態列和 header，找出是**哪個程式**回應的。例如 `Server: nginx` 加上 502，代表是 Nginx 回的，不是你的程式。

### 五步都通過，卻還是隨機失敗

- **看負載**：重試是否放大了流量、連線池是否用光、是否被限流、CPU 是否滿載（第 5、14 課）。
- **看更底層**：MTU，特別是小請求正常、大請求失敗時（第 5 課）。
- **問最近改了什麼**：部署了新版本？改了防火牆規則？大部分事故都和最近的變更有關。

另外，找一台**正常的機器**做同樣的檢查，比對兩者的差異，差異往往就是答案。

### 瀏覽器的請求失敗時

按 `F12` 打開開發者工具，切到 Network（網路）分頁，重新整理後點選失敗的請求。

**看 Status（狀態）欄**：

- 是數字：HTTP 回應有回來了，對照第 9 課的狀態碼表。
- `failed`：看旁邊寫的原因。
- `blocked`：被瀏覽器或擴充功能擋了，例如廣告封鎖器。
- CORS 錯誤：請求或 preflight **已經到過伺服器**（第 9 課）。

**看 Timing（時間）分頁**，各階段的意義：

| 階段 | 意義 |
| --- | --- |
| Stalled / Queueing | 在瀏覽器內排隊，等可用的連線 |
| DNS Lookup | 查名稱 |
| Initial connection | TCP 加 TLS 交握 |
| Waiting（TTFB） | 等伺服器回第一個 byte |
| Content Download | 下載內容 |

- 只有 Waiting 很長：問題在遠端伺服器。
- 時間**剛好**是 30 秒、60 秒這種整數：通常是某處的 timeout 設定。

**用 curl 重現**：在請求上按右鍵，選 Copy → Copy as cURL，貼到終端機，加上 `-v` 執行。注意：這段指令包含你的登入資訊（cookie、token），**不要公開貼出**。

- curl 也失敗：排除了瀏覽器、擴充功能和 CORS。
- curl 正常、瀏覽器失敗：先查瀏覽器那些東西。

**用 curl 分段計時**：

```bash
curl -o /dev/null -s -w 'dns=%{time_namelookup} connect=%{time_connect} tls=%{time_appconnect} first_byte=%{time_starttransfer} total=%{time_total}\n' URL
```

範例輸出：

```
dns=0.012 connect=0.045 tls=0.110 first_byte=2.350 total=2.360
```

**每個數字都是從開始累計的時間**，要相減才是單一階段：

| 階段 | 計算 | 耗時 |
| --- | --- | --- |
| DNS | 0.012 | 12 ms |
| TCP | 0.045 − 0.012 | 33 ms |
| TLS | 0.110 − 0.045 | 65 ms |
| 等伺服器 | 2.350 − 0.110 | 2,240 ms ← 問題在這 |
| 下載 | 2.360 − 2.350 | 10 ms |

**影片中的實例**：網站回 504，來自 Nginx，應用程式日誌沒有任何錯誤。用 request ID（第 9 課）對照 proxy 和應用程式的日誌，發現 proxy 在等滿 30 秒時放棄了，而應用程式當時還在跑一個很慢的資料庫查詢。

### 什麼時候需要抓封包

只有在兩種情況才需要：**兩台機器的日誌說法互相矛盾**，或**請求卡住而且沒有任何錯誤**。在雲端，可以先看 flow log。

```bash
sudo tcpdump -n -i eth0 host 10.0.2.30 and port 5432                # 即時顯示
sudo tcpdump -n -i eth0 -w capture.pcap host 10.0.2.30              # 存成檔案給 Wireshark 開
```

`-n` 表示不要把位址轉成名稱，`-i eth0` 指定介面（你的介面名稱可能不同，用 `ip addr` 查），後面是篩選條件。

讀 TCP 標記（Flags 欄位）：

- `S` 是 SYN，`S.` 是 SYN-ACK，`.` 是 ACK（第 5 課的三向交握）。
- 送出 SYN 後立刻收到 `R`（RST）：refused。
- 連線進行中突然出現 `R`：被切斷了。來源位址可能是中間的防火牆冒充的。
- 同樣的 seq（序號）一再出現，間隔越拉越長：重傳，對方沒有回應。

**兩端同時抓包**，找出封包最後出現在哪裡：

| 觀察 | 結論 |
| --- | --- |
| client 送出了，server 沒收到 | 在中間遺失 |
| server 回了，client 沒收到 | 查回程 |
| 封包都到了 server，卻沒有回應送出 | 先查那台機器的防火牆，再查程式。注意 Linux 上 tcpdump 看到的封包**還沒經過**本機防火牆 |

NAT 和 L7 負載平衡會讓兩端看到的位址和 port 不一樣，要用時間和封包大小來對照。

**安全提醒**：抓包檔可能包含密碼、token 和個資。要先取得許可、只抓需要的範圍、用完就刪除。

### 總複習：在瀏覽器輸入網址後

把整套教材串起來，輸入 `https://www.example.com` 按 Enter 後：

1. **瀏覽器快取**：先看有沒有存過這個頁面（第 9 課）。
2. **DNS 解析**：本機快取 → resolver → root → TLD → authoritative server，拿到 IP 位址（第 7 課）。
3. **找到下一站**：比對網段，發現不在同一網段，交給 gateway；用 ARP 查出 gateway 的 MAC 位址（第 2、3 課）。
4. **出家門**：路由器做 NAT，把私有位址換成公開位址；封包依 BGP 學到的路由一站一站轉送（第 4、6 課）。
5. **建立連線**：TCP 三向交握；如果已知網站支援 HTTP/3，改用 QUIC（第 5 課）。
6. **TLS**：驗證憑證、協商金鑰（第 8 課）。
7. **送出請求**：加密的 HTTP 請求（第 9 課）。
8. **抵達網站**：經過 CDN 或負載平衡器、防火牆、雲端子網路、容器或 pod，程式再去呼叫資料庫（第 10 到 13 課）。
9. **回程**：回應經過 NAT 表找回你的筆電，重組、解密、畫出頁面，再抓取頁面裡引用的圖片、樣式等資源。

任何一步失敗，錯誤訊息通常都會告訴你是哪一步。

## 動手做

### 實驗 1：分段計時

對三個不同的網站執行上面的 `curl -w` 指令（Windows 用 `curl.exe`，並把 `/dev/null` 換成 `NUL`），相減算出各階段的耗時。哪個階段最久？離你越遠的網站，哪些階段變長了？

### 實驗 2：開發者工具

1. 打開任一網站，按 `F12`，切到 Network。
2. 重新整理。
3. 點第一個請求，切到 Timing，記下每個階段的時間。
4. 對同一個網站再重新整理一次，比較 DNS Lookup 和 Initial connection 是否變短或消失（因為快取和連線重用）。

### 實驗 3：排錯演練

對每個情境，說出請求走到哪裡、先查什麼。

1. 程式日誌：`getaddrinfo ENOTFOUND db.internal.example`
2. 程式日誌：`connect ECONNREFUSED 10.0.3.10:5432`
3. 程式日誌：`connect ETIMEDOUT 10.0.3.10:5432`
4. 瀏覽器：502 Bad Gateway，回應 header 有 `Server: nginx`，應用程式日誌沒有任何紀錄。
5. curl：`SSL certificate problem: certificate has expired`，但其他機器連同一個網站都正常。

<details>
<summary>答案</summary>

1. 還沒送出，DNS 查不到。檢查名稱拼字、DNS 紀錄、是否需要 VPN 或內部 DNS。
2. 到了資料庫主機，但 5432 沒人在聽。檢查 PostgreSQL 是否在跑、監聽位址是不是只有 localhost。
3. 沒有回應。查防火牆（安全規則、子網路規則）和雙向路由，看 flow log。
4. Nginx 連不上後端或收到無效回應。查 Nginx 的錯誤日誌、後端是否在跑、閒置逾時是否對齊。
5. 只有這台出錯，最可能是這台的時鐘不準。用 `timedatectl` 檢查。
</details>

## 常見誤解

- **「在我的筆電上測試正常，所以沒問題。」** 要在出問題的那台機器（或容器、pod）上測。
- **「看到錯誤就先重開機。」** 先逐字讀錯誤訊息，它通常已經指出是哪一步。
- **「網頁很慢，一定是網路慢。」** 用分段計時，常常是伺服器處理（Waiting）很慢。
- **「遇到問題就抓包。」** 抓包是最後手段，先讀日誌、錯誤訊息、flow log。

## 自我檢測

<details>
<summary>1. 為什麼排錯要由下往上？</summary>

上層依賴下層。下層壞了，上層一定也壞，由下往上可以停在第一個失敗的層，直接找到原因。
</details>

<details>
<summary>2. curl 分段計時顯示 connect=0.050、tls=1.550，TLS 階段花了多久？可能原因是什麼？</summary>

1.5 秒。TLS 交握通常只要一個 RTT，這麼久可能是伺服器 CPU 忙碌、憑證鏈有問題導致額外查詢，或封包遺失重傳。
</details>

<details>
<summary>3. 兩端同時抓包，server 上看到 SYN 進來，但沒有回 SYN-ACK，先查什麼？</summary>

先查那台機器的本機防火牆（tcpdump 看到的封包還沒經過防火牆），再查程式有沒有在聽那個 port。
</details>

<details>
<summary>4. 「Copy as cURL」複製出來的指令，為什麼不能貼到公開的聊天群組？</summary>

它包含 cookie 或 token 等登入資訊，別人可以用它冒充你。
</details>

## 重點

- 先逐字讀最底層的錯誤訊息，它告訴你請求走到哪裡。
- 在出問題的機器上由下往上查：機器本身、名稱、路徑和 port、TLS、應用程式。
- 五步都過卻隨機失敗：看負載、看 MTU、問最近改了什麼，並和正常機器比對。
- 瀏覽器用 Network 分頁和 Copy as cURL；`curl -w` 的時間是累計值，要相減。
- 抓包是最後手段，兩端同時抓、找出封包最後出現在哪；抓包檔要小心處理。
