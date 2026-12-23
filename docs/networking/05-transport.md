# 第 5 課：傳輸層

[目錄](README.md) ｜ 上一課：[路由](04-routing.md) ｜ 下一課：[NAT](06-nat.md)

## 學完這節你能

- 解釋 port 是什麼，以及程式「聽在哪個位址」為什麼決定了誰連得到。
- 描述 TCP 怎麼建立和關閉連線，認得常見的連線狀態。
- 從 `connection refused` 和 `connection timed out` 判斷該往哪個方向查。
- 說明為什麼要重用連線，以及連線池常見的問題。
- 分辨 TCP、UDP 和 QUIC 的用途，並辨認 MTU 問題的症狀。

## 開始前

請先讀完[第 4 課](04-routing.md)，本課會用到封包、IP 位址、RTT、loopback、timeout、ICMP。

## 本節新名詞

- **port（連接埠）**：一台電腦上用來區分「要交給哪支程式」的號碼，範圍 0 到 65535。和第 2 課 switch 上的實體插孔不同，這是軟體上的編號。
- **ephemeral port（臨時連接埠）**：client 發起連線時，系統自動挑一個暫時使用的 port。
- **socket**：程式用來收發網路資料的「插座」，由位址和 port 組成。
- **SSH、MySQL、PostgreSQL、Redis**：常見的服務。SSH 用來遠端登入其他電腦；MySQL 和 PostgreSQL 是資料庫；Redis 是存在記憶體裡的高速資料庫，常拿來做快取。
- **log（日誌）**：程式執行時寫下的紀錄。
- **容器（container）**：把程式和它需要的環境打包在一起執行的技術，Docker 是最常見的工具，第 13 課會介紹。
- **segment（區段）**：TCP 傳送資料的單位，就是 TCP 版本的封包。
- **序號（sequence number）**：TCP 替每段資料編的號碼，讓接收端能排好順序、發現缺漏。
- **ACK（acknowledgment，確認）**：接收端回覆「我收到了到這裡為止的資料」。
- **byte stream（位元組串流）**：連續不斷的資料流，沒有「一則一則訊息」的分界。
- **head-of-line blocking（隊頭阻塞）**：前面的資料遺失，後面已經到的資料也必須等它。
- **三向交握（three-way handshake）**：TCP 建立連線的三個步驟。
- **SYN、ACK、FIN、RST**：TCP header 裡的標記。SYN 是「我想建立連線」，ACK 是「收到」，FIN 是「我講完了」，RST 是「立刻中斷」。
- **process（行程）**：一支正在執行中的程式。
- **連線洩漏（connection leak）**：程式開了連線卻沒有關，越積越多。
- **中間設備（middlebox）**：路徑上會處理連線的設備，例如防火牆、負載平衡器。
- **連線佇列（backlog）**：伺服器上排隊等待被程式接受的新連線。
- **flow control（流量控制）**：避免傳送端送太快，讓接收端來不及處理。
- **receive window（接收視窗）**：接收端告訴傳送端「我還能收多少」。
- **congestion control（壅塞控制）**：避免傳送端送太快，讓網路塞車。
- **slow start（慢啟動）**：新連線一開始送少量資料，再逐步加快。
- **bandwidth-delay product（頻寬延遲乘積）**：頻寬乘以 RTT，代表要填滿一條線路需要「同時在路上」的資料量。
- **連線池（connection pool）**：程式預先開好一批連線，重複使用，不用每次重建。
- **HTTP**：瀏覽器和網站之間說話的協定，第 9 課會介紹。這裡只要知道網頁就是用它傳的。
- **keep-alive 與 keepalive**：兩個名字很像的機制，本課會說明差異。
- **QUIC**：建立在 UDP 上、兼具可靠傳輸和加密的新協定，HTTP/3 用的就是它。
- **TLS**：網路加密的協定，第 8 課會介紹。
- **stream（串流）**：一條連線中的一條獨立資料流。
- **Path MTU Discovery（路徑 MTU 探索）**：找出整條路徑上能通過的最大封包大小的機制。
- **tunnel（通道）與 overlay（疊加網路）**：把封包再包一層送到另一端，VPN 和容器網路都會用到。多包的那一層會佔用空間。
- **MSS（Maximum Segment Size，最大區段大小）**：TCP 一次能裝多少資料。**MSS clamping** 是由路徑上的設備把這個值調小。

## 概念

### port：交給哪支程式

IP 位址讓封包找到正確的電腦，但一台電腦上同時跑著很多程式：瀏覽器、通訊軟體、背景更新……。port 決定封包要交給**哪支程式**。

比喻：IP 位址是大樓地址，port 是房間號碼。

服務通常使用固定的 port，讓別人知道該敲哪扇門：

| Port | 服務 |
| --- | --- |
| 22 | SSH |
| 53 | DNS |
| 80 | HTTP（不加密的網頁） |
| 443 | HTTPS（加密的網頁） |
| 3306 | MySQL |
| 5432 | PostgreSQL |
| 6379 | Redis |

client 這一端則由系統自動挑一個臨時的 ephemeral port，Linux 上大約在 32768 到 60999 之間。

一條 TCP 連線由四個值識別：**來源 IP、來源 port、目的 IP、目的 port**。這帶來兩個結果：

- server 的 443 不會被「用完」，因為每個 client 的來源位址和 port 都不同，組合出來的連線都不一樣。
- 但如果一個 client 非常頻繁地連同一個目的地，可能把自己的來源 port 用光。Linux 上會看到錯誤 `cannot assign requested address`。

另外，TCP 和 UDP 的 port 是分開的，TCP 53 和 UDP 53 是兩扇不同的門。

### 程式聽在哪個位址，決定誰連得到

程式等待連線時，要指定在哪個位址上監聽：

- **`127.0.0.1`**：只有本機自己能連。常見狀況是程式的 log 說它正常在跑，從別台電腦連卻顯示 `connection refused`。
- **`0.0.0.0` 或 `::`**：本機所有位址都接受連線，誰都能連，只能靠防火牆把關。所以資料庫通常預設只聽 localhost，比較安全。

容器裡的程式必須聽 `0.0.0.0`，否則容器外面連不進去（第 13 課會說明原因）。

### TCP：可靠的資料流

TCP 替每段資料加上序號，接收端收到後回 ACK。缺了哪段就重送，順序亂了就重排。所以程式拿到的是一條**有順序、不缺漏的 byte stream**。

代價和限制：

- **head-of-line blocking**：如果中間有一個 segment 遺失，後面已經到達的資料也必須等它補齊才能交給程式。
- **沒有訊息邊界**：TCP 傳的是連續的 byte，不是「一則一則的訊息」。你送出兩則訊息，對方可能一次收到兩則黏在一起，或一則被拆成兩半。直接使用 socket 寫程式時，要自己標記每則訊息從哪裡到哪裡。
- **ACK 只代表對方的 TCP 收到了**，不代表對方的程式已經處理完畢。

### 連線的一生

**建立：三向交握**

1. client 送 SYN：「我想建立連線。」
2. server 回 SYN-ACK：「收到，我也準備好了。」
3. client 送 ACK：「收到。」

這要花一個 RTT 才能開始傳資料。

**關閉**：雙方各自送 FIN 表示「我這邊講完了」，兩個方向分開關閉。

**常見狀態**：

- **`TIME_WAIT`**：先關閉的一方會停留在這個狀態約一分鐘，以確保延遲到的封包不會被誤認。繁忙的 server 上有很多 `TIME_WAIT` 是正常的。程式重啟時出現 `address already in use` 常和它有關。
- **`CLOSE_WAIT`**：對方已經關閉，但我方的程式還沒關。這個數量如果**持續增加**，代表程式有連線洩漏，是程式的 bug。
- **RST**：連線立刻中斷，程式會看到 `connection reset by peer`。RST 不一定是對方送的，路徑上的中間設備（例如防火牆）也可能送出。

### refused 和 timed out 指向相反的方向

這是排錯時最有用的線索之一：

| 錯誤 | 通常代表 | 先查 |
| --- | --- | --- |
| `connection refused` | 封包到了那台機器，機器也回應了，但那個 port 沒有程式在聽 | 程式有沒有在跑、port 對不對、監聽位址對不對 |
| `connection timed out` | 完全沒有回應，封包在某處被丟掉了 | 防火牆、去程和回程路由、位址對不對 |

比喻：refused 像是按了門鈴，有人出來說「這裡沒有你要找的人」；timed out 像是按了門鈴，完全沒人應門，你不知道是門鈴壞了、地址錯了，還是根本沒人住。

這是強烈線索，但不是絕對：

- 防火牆如果設定成「拒絕」而不是「丟棄」，也會回 refused。
- server 的連線佇列滿了，新連線也可能 timeout。

**一定要自己設定 timeout**。Linux 預設要等約兩分鐘才放棄建立連線，程式在這段時間內會卡住。每個網路呼叫都應該設定兩種 timeout：

- **connect timeout**：最多等多久來建立連線。
- **read timeout**：連線建立後，最多等多久來收到回應。

### 流量控制與壅塞控制

TCP 會自動調整傳送速度，有兩個機制：

- **flow control 保護接收端**：接收端用 receive window 告訴傳送端「我還能收多少」。window 變成 0，表示接收端的程式處理不過來。
- **congestion control 保護網路**：新連線一開始只送約 10 個 segment（約 14 KB），每經過一個 RTT 大約加倍，這叫 slow start。

單一連線最快的速度大約是「window 大小 ÷ RTT」。要填滿一條高速又遙遠的線路，緩衝區至少要有 bandwidth-delay product 那麼大。例如 1 Gbps、RTT 100 ms，需要約 12.5 MB。

### 重用連線與連線池

每建立一條新連線，都要付出三向交握的 RTT，加上 slow start 從慢速開始。所以重用已經建好的連線會快很多。

程式常用連線池管理資料庫等連線，常見問題：

- **出現 `timed out waiting for a connection from the pool`（等不到可用連線），但資料庫很閒**：通常是有查詢很慢佔住連線，或程式用完沒有歸還。把池子加大只是掩蓋問題。
- **池子太大**：20 台應用程式伺服器各開 20 條，就是 400 條，而 PostgreSQL 預設通常最多只允許 100 條。
- **閒置連線被中間設備切斷**：防火牆或負載平衡器會切掉閒置太久的連線。連線池的閒置上限要比路徑上最短的閒置逾時還短，或開啟「使用前先檢查」。
- **每次請求都建立新的 HTTP client 物件**：等於每次都丟掉連線池，重新建連線。

兩個名字很像但不同的東西：

- **HTTP keep-alive**：一條連線送完一個請求後不關，繼續用來送下一個。
- **TCP keepalive**：連線閒置時偶爾送個小封包，確認對方還在。Linux 預設要閒置 2 小時才送第一個，通常太久，需要自己調整。

### UDP：快，但不保證

UDP 沒有連線、不保證順序、不重送。但它保留訊息邊界，送出一則就收到一則（或遺失）。

適合「晚到就沒用」的資料，例如遊戲中的角色位置、語音通話。晚了 1 秒才補到的聲音，不如直接跳過。

UDP 很難測試，因為「沒有回應」可能是正常的，也可能是被擋了。例如 `nc -u -vz`（用 nc 測試 UDP port）一律回報成功，不能相信。要用真正的協定測試，例如用 `dig` 測 DNS。

### QUIC：建立在 UDP 上的新一代傳輸

QUIC 在 UDP 之上自己實作了可靠傳輸，並且：

- 一條連線裡有多條 stream，彼此互不阻塞，避免 TCP 的 head-of-line blocking。
- 內建 TLS 1.3 加密，一個 RTT 就能同時完成建立連線和加密協商。
- 用 connection ID 而不是四個值來識別連線，手機從 Wi-Fi 切到行動網路時，連線不會斷。

如果網路擋了 UDP 443，瀏覽器會自動退回使用 TCP。

### MTU 問題：小的正常、大的卡住

典型症狀：**小請求正常，大請求卡住，而且沒有任何錯誤訊息**。常發生在 VPN、容器網路和 overlay 環境，因為它們把封包多包一層，可用空間變小。

原因：封包太大時，路徑上的設備會回一個 ICMP `packet too big`（封包太大）訊息，讓傳送端改送小一點的封包，這叫 Path MTU Discovery。但如果防火牆把所有 ICMP 都擋掉，傳送端收不到通知，就一直送太大的封包，一直被丟掉。這叫 **MTU 黑洞**。

修法：調低 tunnel 的 MTU、在設備上做 MSS clamping，或放行 ICMP `packet too big`。

## 動手做

### 實驗 1：看哪些程式在聽

Linux：

```bash
ss -ltn       # -l 正在聽的、-t TCP、-n 顯示數字
```

macOS：

```bash
lsof -iTCP -sTCP:LISTEN -n -P
```

Windows：

```powershell
netstat -an | findstr LISTENING
```

注意看每一行的本機位址：`127.0.0.1:XXXX` 只有本機能連，`0.0.0.0:XXXX` 或 `*:XXXX` 或 `[::]:XXXX` 是所有位址都接受。

### 實驗 2：親手製造 refused

在本機連一個沒人在聽的 port：

```bash
nc -vz -w 3 127.0.0.1 9          # Linux、macOS
```

```powershell
Test-NetConnection 127.0.0.1 -Port 9     # Windows
```

預期會看到 `Connection refused` 或 `TcpTestSucceeded : False`。因為封包到了你自己的電腦，電腦回答「沒有程式在這個 port」。

### 實驗 3：測試一個正常的 port

```bash
nc -vz -w 3 example.com 443
```

預期看到 `succeeded` 或 `open`，代表三向交握成功。

### 實驗 4：測路徑 MTU（Linux）

```bash
ping -M do -s 1472 -c 3 example.com    # 1472 + 28 bytes header = 1500
```

`-M do` 表示禁止切割封包。如果失敗，逐步調小 `-s` 的數字，最大能通過的值加 28 就是這條路徑的 MTU。（28 是 IPv4 header 20 bytes 加 ICMP header 8 bytes。）

## 常見誤解

- **「程式 log 顯示正在跑，別人就連得到。」** 要看它聽在 `127.0.0.1` 還是 `0.0.0.0`。
- **「refused 和 timeout 差不多。」** refused 表示有機器回應，timeout 表示沒有任何回應，該查的方向相反。
- **「連線池不夠就加大。」** 先找出佔住連線的慢查詢或沒歸還的程式。
- **「UDP 測試工具說通了就是通了。」** UDP 測試常常無法判斷，要用真正的協定測。

## 自我檢測

<details>
<summary>1. 同事說他的服務啟動了，但從別台電腦連過去顯示 connection refused，你第一個要他檢查什麼？</summary>

用 `ss -ltn` 看程式是否在聽正確的 port，以及監聽位址是不是 `127.0.0.1`（只有本機能連）。
</details>

<details>
<summary>2. connection timed out 時應該先查哪些地方？</summary>

防火牆（封包被丟棄）、去程和回程的路由、目的位址有沒有寫錯。
</details>

<details>
<summary>3. 伺服器上 `CLOSE_WAIT` 的數量每天都在增加，代表什麼？</summary>

對方關閉了連線，但我方程式沒有關，是程式的連線洩漏。
</details>

<details>
<summary>4. 透過 VPN 時，打開小網頁正常，下載大檔案卻卡住不動，也沒有錯誤，最可能是什麼問題？</summary>

MTU 黑洞：VPN 多包一層讓可用空間變小，而 ICMP packet too big 被擋，大封包一直被丟掉。
</details>

<details>
<summary>5. 為什麼語音通話常用 UDP 而不用 TCP？</summary>

語音資料晚到就沒用了。TCP 會等遺失的資料重送，造成延遲和卡頓；UDP 直接略過遺失的部分。
</details>

## 重點

- port 決定交給哪支程式；監聽 `127.0.0.1` 只有本機能連，`0.0.0.0` 誰都能連。
- TCP 提供有序、不缺漏的資料流，建立連線要一個 RTT；`CLOSE_WAIT` 持續增加是程式 bug。
- `refused` 查程式和 port，`timed out` 查防火牆和路由。
- 每個網路呼叫都要設 connect timeout 和 read timeout；重用連線比每次新建快得多。
- 小的正常、大的卡住，懷疑 MTU。
