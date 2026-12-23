# 給開發者的網路基礎筆記

這份筆記整理自 Cloud X Berry 的影片〈[Give Me 6 Hours, You Will Learn Everything About Networking](https://www.youtube.com/watch?v=vYOEGnJ-3zk)〉，適合寫應用程式、做 DevOps 或維運雲端環境的工程師。內容依影片的 16 個模組排列，每節最後附上排錯時要記住的重點。

整份筆記圍繞一個問題：網路呼叫失敗時，請求停在哪裡？請求會經過好幾個獨立的環節，失敗時通常只壞在其中一個，錯誤訊息往往會指出是哪一個。

- [1. 網路基礎](#1-網路基礎)
- [2. 區域網路](#2-區域網路)
- [3. IP 位址與子網路](#3-ip-位址與子網路)
- [4. 路由](#4-路由)
- [5. 傳輸層](#5-傳輸層)
- [6. NAT](#6-nat)
- [7. DNS 與時間同步](#7-dns-與時間同步)
- [8. TLS 與 HTTPS](#8-tls-與-https)
- [9. HTTP](#9-http)
- [10. Proxy 與負載平衡](#10-proxy-與負載平衡)
- [11. 防火牆與 VPN](#11-防火牆與-vpn)
- [12. 雲端網路](#12-雲端網路)
- [13. 容器網路](#13-容器網路)
- [14. 系統設計](#14-系統設計)
- [15. 網路維運](#15-網路維運)
- [16. 排錯流程](#16-排錯流程)
- [附錄 指令速查](#附錄-指令速查)

文中的位址都是文件用範例，例如 `203.0.113.0/24`、`198.51.100.0/24`。

## 1. 網路基礎

網路由三樣東西組成：裝置、連接裝置的鏈路，以及大家共同遵守的規則（協定）。LAN 涵蓋一個地點，WAN 跨城市或國家。網際網路是數千個各自營運的網路互相連接，沒有人擁有全部。網站打不開時，比起問「網路是不是掛了」，更該問「是哪一個網路出了問題」。

client 和 server 是角色，和機器大小無關。同一支 web app 收到瀏覽器請求時是 server，去查資料庫時就成了 client。所以有人說「server timed out」時，要先問是哪一段對話。

資料會切成封包傳送。每個封包有 header（來源、目的地）和 payload。大多數網路的 MTU 約 1500 bytes。網際網路只做 best effort，封包可能亂序、延遲或遺失，由兩端的 TCP 或 QUIC 負責補救。

TCP/IP 模型有四層，每層回答一個問題：

| 層 | 問題 | 例子 |
| --- | --- | --- |
| Link | 怎麼到達本地網路的下一台裝置 | Ethernet、Wi-Fi |
| Internet | 跨網路要往哪個方向走 | IP |
| Transport | 交給哪支程式，資料是否保證送達 | TCP、UDP |
| Application | 兩支程式在說什麼 | HTTP、DNS |

工作上說的 L2、L3、L4、L7 來自 OSI 七層模型：L2 是本地網路，L3 是 IP 與路由，L4 是 TCP、UDP 和 port，L7 是應用程式訊息。L4 設備只看位址和 port，L7 設備會讀請求內容。

每往下一層就多包一層 header，這叫封裝。10 bytes 的資料加上 TCP（20）、IPv4（20）、Ethernet（14 加 4 bytes 檢查碼）後變成 68 bytes。大量小訊息的 header 成本很高，常見解法是批次送出，代價是較早的資料要等。

效能用幾個指標描述：

- 網路速度用 bit 計算，檔案大小用 byte 計算。100 Mbps 約等於 12 MB/s。
- bandwidth 是鏈路容量，throughput 是實際傳過去的量。整條路徑由最慢的一段決定。
- latency 有物理下限：光在光纖中每毫秒約走 200 km，紐約到倫敦的 RTT 不會低於約 55 ms。
- 一個頁面依序呼叫遠端 30 次、每次 80 ms，就要等 2.4 秒，頻寬再大也一樣。解法是減少 round trip：並行、合併請求，或把 server 移近使用者。
- jitter 是延遲的變動，對語音通話影響大。packet loss 在 TCP 上通常表現為變慢，而不是報錯。
- 鏈路滿載時封包會排隊。buffer 太大時延遲可能飆到數百毫秒，這叫 bufferbloat。

重點：排錯要由下往上檢查，停在第一個失敗的層。收到 `500` 代表下面每一層都通了。

## 2. 區域網路

家用路由器其實是幾台設備裝在一個盒子裡：access point、switch、router、modem 或光纖 ONT，另外還跑 DHCP、NAT 和防火牆。印表機能印、網站打不開，就表示 access point 和 switch 沒問題，該往 router、modem 或 ISP 查。

MAC 位址是 48 bit 的硬體位址，屬於網路介面，只在本地網段的一跳內有效。封包每經過一個 router，frame 和 MAC 都會換新，遠端網站看不到你的 MAC。VM 複製後沿用同一個 MAC 會造成隨機斷線。手機常用隨機 MAC，管理員也能隨意改，所以 MAC 不適合拿來當身分。

switch 靠讀 frame 學習 MAC 表：

1. 記下來源 MAC 在哪個 port。
2. 查不到目的地就 flood 到其他所有 port。
3. 查得到就只往那個 port 送。

表項閒置約 5 分鐘後過期。flood 是 switch 自己的選擇；broadcast 是寄件者主動發給全網段，router 不會轉送。IPv6 沒有 broadcast，改用 multicast。switch 接成迴圈時 broadcast 會無限循環，managed switch 用 spanning tree 擋掉多餘的鏈路。

Wi-Fi 是共享無線頻道、大致輪流發話，會自動重送損壞的 frame，結果是延遲忽高忽低。2.4 GHz 傳得遠但擁擠，5 GHz 和 6 GHz 容量大、範圍小。包裝上標的速度是理論最大值。

重點：要做 benchmark 就用有線網路，否則量到的是空氣而不是程式。

## 3. IP 位址與子網路

IP 位址表示裝置目前在哪裡，不代表是誰。筆電換到咖啡店就會換位址，一整間辦公室也可能共用同一個公開位址。日誌裡的 IP 只是線索，不是證據。

IPv4 共 32 bit，寫成四個 0 到 255 的數字。公開 IPv4 位址已經分配完，所以有 NAT 和 IPv6。

私有位址範圍（RFC 1918）：

- `10.0.0.0/8`
- `172.16.0.0/12`，即 `172.16` 到 `172.31`，`172.32` 已經是公開位址
- `192.168.0.0/16`

私有位址只代表網際網路無法直接路由過來，不代表安全，內網的人和 VPN 使用者仍然連得到。webhook 不能填私有位址。

要認得的特殊位址：

| 位址 | 意義 |
| --- | --- |
| `127.0.0.1`、`::1` | loopback。`localhost` 可能解析到 `::1`，server 只聽 IPv4 時會被拒絕 |
| `169.254.x.x` | link-local，通常表示 DHCP 失敗 |
| `169.254.169.254` | 雲端 metadata 服務，可能發出暫時憑證，要防 SSRF |
| `100.64.0.0/10` | ISP 的 carrier-grade NAT |
| `0.0.0.0` | 程式監聽時代表本機所有 IPv4 位址 |

CIDR 斜線後的數字是網路位元數。區塊大小等於 2 的（32 減斜線數）次方，斜線數加一，區塊就減半：

| 前綴 | 位址數 |
| --- | --- |
| `/32` | 1 |
| `/28` | 16 |
| `/27` | 32 |
| `/24` | 256 |
| `/16` | 65,536 |
| `/8` | 約 1,677 萬 |

找網段不必換成二進位。`192.168.7.100/27` 的區塊大小是 32，從 0、32、64、96、128 往上數，100 落在 `96` 到 `127`。subnet mask `255.255.255.0` 等於 `/24`。每個子網路的第一個位址是網路位址，最後一個是 broadcast 位址，雲端還會多保留幾個。

主機用遮罩比對自己和目的地的網路部分：相同就直接送，不同就交給 default gateway。兩個看起來很像的位址可能不在同一網段，要依斜線數算。

- mask 設太大：部分內網位址連不到，外部網站卻正常。
- gateway 設錯：本地正常，對外全部失敗。

切子網路的規則：

1. 每個子網路先扣掉保留位址（網路位址、broadcast，以及自己決定保留給 router 的位址）。
2. 從最大的群組開始放，因為區塊必須從自己大小的倍數開始。
3. 範圍不可重疊。
4. 多留空間，之後重新編號很痛苦。

ARP 用 broadcast 詢問某個 IP 的 MAC，答案會快取起來，可用 `ip neigh` 查看。ARP 不跨 router，要連遠端主機時查的是 gateway 的 MAC。本地主機關機時，curl 會顯示 `no route to host`，ping 顯示 `destination host unreachable`。ARP 不驗證回應，所以可能被 spoof。

DHCP 用四個訊息（discover、offer、request、acknowledge）發放位址、mask、gateway 和 DNS，位址有租期。DHCP 失敗時依序檢查：

1. 有沒有拿到位址，或拿到的是 `169.254`。
2. 線路或 Wi-Fi 是否正常。
3. 位址池是否用完。
4. 新子網路的 DHCP relay 是否設定好。
5. 是否有別台 DHCP server 在亂發位址，例如有人接上家用路由器。

IPv6 是 128 bit、十六進位表示。開頭的 0 可省略，連續的全零群組可以用 `::` 縮寫一次。一般子網路是 `/64`。`fe80::` 開頭是 link-local。裝置透過 router advertisement（SLAAC）自己組出位址，用 neighbor discovery 取代 ARP，相關訊息走 ICMPv6，被防火牆擋掉時會找不到 router。

dual stack 的常見 bug：

- 服務只聽 IPv4，但 DNS 有 AAAA 紀錄。
- 防火牆規則只管 IPv4，IPv6 位址可公開路由，而且通常沒有 NAT。
- 程式假設位址含有點號、用冒號切 port，或資料庫欄位太短。

可以用 `curl -4` 和 `curl -6` 分別測試。

重點：先看本機四項設定。

- 位址：是否在正確範圍、是不是 `169.254`。
- mask：是否和網段實際大小相符。
- gateway：是否在本網段內。
- DNS：沒有 DNS 時用名稱失敗、用位址正常。

## 4. 路由

router 只決定下一跳。每一跳 MAC 都會換，IP 不變（NAT 例外）。TTL 每經過一跳減一，歸零時封包被丟棄，router 回報 `time exceeded`，這可以防止路由迴圈。

路由表採 longest prefix match，前綴最長、最具體的路由勝出，和在表中的位置無關。`default` 等於 `0.0.0.0/0`。前綴長度相同時由 metric 決定。用 `ip route get ADDRESS` 可以看機器實際選中哪一條。VPN 常加入兩條 `/1` 路由來蓋過 default。

control plane 負責學習路由，data plane 負責轉發封包。control plane 壞掉時，data plane 還能用舊表撐一陣子。

回程封包也需要路由。請求到得了、回應回不來時，client 看到的是 timeout，和防火牆擋掉一模一樣。在 server 上用 `ip route get CLIENT_IP` 和 `tcpdump` 確認回應往哪裡送。來回路徑不同叫非對稱路由，在網際網路上很正常，但 stateful 防火牆和嚴格的 Linux reverse path filtering 會丟掉這類封包。

網際網路由許多 autonomous system 組成，彼此用 BGP 宣告自己能送達哪些位址。商業關係有 transit（付費轉送）和 peering（直接互換）。BGP 建立在信任上：2008 年巴基斯坦一家 ISP 宣告了 YouTube 的 `/24`，比 YouTube 自己的 `/22` 更具體，全球流量因此被導走約 2 小時。RPKI 可以驗證路由的起點，但不能驗證整條路徑。

ping 用 ICMP echo：

- 成功只代表作業系統有回應，web server 掛了仍然會通。
- 失敗也不代表主機掛了，雲端常預設擋 ICMP。
- `destination host unreachable` 指向路徑或裝置；`name or service not known` 表示 DNS 失敗，根本沒送出封包。

traceroute 利用 TTL 逐跳探測：

- 中間出現 `* * *`，但後面各跳有回應，代表那台 router 只是不回應測試。
- 延遲在某一跳跳升且一路持續，才是真的變慢；只在某一跳暴增、下一跳又恢復，是 router 回應測試的優先順序低。
- 從某一跳到最後都是 `*`，才值得深究。可以改用 `traceroute -T -p 443` 以 TCP 測試。
- traceroute 只看得到去程。

MTR 會重複測試，顯示每一跳的掉包率和延遲，判讀方式相同。

重點：到不了時要同時問兩件事，請求有沒有到，回應回不回得來。

## 5. 傳輸層

port 決定封包交給機器上哪支程式，範圍是 0 到 65535。常見 port：

| Port | 服務 |
| --- | --- |
| 22 | SSH |
| 53 | DNS |
| 80 | HTTP |
| 443 | HTTPS |
| 3306 | MySQL |
| 5432 | PostgreSQL |
| 6379 | Redis |

client 使用臨時的 ephemeral port（Linux 約 32768 到 60999）。TCP 連線由四個值識別：來源 IP、來源 port、目的 IP、目的 port。所以 server 的 443 不會被用完，但頻繁連同一個目的地的 client 可能耗盡來源 port，Linux 上會出現 `cannot assign requested address`。TCP 和 UDP 的 port 互相獨立。

監聽位址決定誰連得到：

- `127.0.0.1`：只有本機能連，log 顯示程式在跑，外部卻 `connection refused`。
- `0.0.0.0` 或 `::`：本機所有位址都能連，要靠防火牆把關，資料庫因此常預設只聽 localhost。

容器裡的程式要聽 `0.0.0.0`。用 `ss -ltn` 檢查。

TCP 用序號和 ACK 提供有序、不缺漏的 byte stream。遺失一個 segment，後面的資料都要等，這叫 head-of-line blocking。TCP 傳的是 byte 而不是訊息，直接操作 socket 的程式要自己標記訊息邊界。ACK 只代表對方的 TCP 收到了，不代表程式已經處理。

連線生命週期：

- 三向交握：SYN、SYN-ACK、ACK，花一個 RTT。
- 關閉時兩個方向各自送 FIN。
- `TIME_WAIT`：先關閉的一方會停留約一分鐘，繁忙 server 上很多是正常的。重啟時遇到 `address already in use` 與此有關。
- `CLOSE_WAIT`：對方已關閉、我方程式還沒關。數量持續增加代表程式有連線洩漏。
- RST：連線立即中斷，顯示為 `connection reset by peer`。中間設備也可能送出 RST。

refused 和 timed out 指向相反的方向：

| 錯誤 | 通常代表 | 先查 |
| --- | --- | --- |
| `connection refused` | 機器回應了，但該 port 沒程式在聽 | 程式是否在跑、port 和監聽位址 |
| `connection timed out` | 沒有任何回應，封包被丟棄 | 防火牆、雙向路由、位址 |

這只是強烈線索：防火牆設成 reject 時也會得到 refused，server 的連線佇列滿了也可能 timeout。Linux 預設約兩分鐘才放棄連線，每個網路呼叫都要自己設定：

- connect timeout：限制建立連線的等待時間。
- read timeout：限制連線建立後等待回應的時間。

flow control 保護接收端，receive window 為零代表接收端處理不過來。congestion control 保護網路：新連線從約 10 個 segment（約 14 KB）開始，每個 RTT 大約翻倍（slow start）。單一連線的速度上限約是 window 除以 RTT，要填滿鏈路，buffer 至少要達到 bandwidth-delay product（頻寬乘以 RTT）。

重用連線可以省下交握和 slow start。連線池常見問題：

- `timed out waiting for a connection from the pool`，但資料庫很閒：通常是慢查詢或連線沒歸還，加大 pool 只是掩蓋問題。
- pool 太大：20 台 app server 各開 20 條就是 400 條，PostgreSQL 預設上限通常是 100。
- 閒置連線被中途設備切斷：pool 的閒置上限要小於路徑上最短的閒置逾時，或啟用使用前檢查。
- 每次請求都建新的 HTTP client，等於丟掉 pool。

HTTP keep-alive 是重用連線，TCP keepalive 是閒置探測，Linux 預設 2 小時才送第一個探測。

UDP 沒有連線、順序或重送，保留訊息邊界。適合遲到就沒用的資料，例如遊戲位置和語音。UDP 很難測試，因為沒回應可能是正常也可能被擋。`nc -u -vz` 一律回報成功，不可信，要用真正的協定測，例如 `dig` 測 DNS。

QUIC 跑在 UDP 上，提供多條互不阻塞的 stream，內建 TLS 1.3，可以一個 RTT 完成連線加加密，並用 connection ID 讓手機切換網路後連線不斷。UDP 443 被擋時瀏覽器會退回 TCP。

MTU 問題的典型症狀是小請求正常、大請求卡住且沒有錯誤，常見於 VPN、容器網路和 overlay。原因是防火牆擋掉 ICMP `packet too big`，Path MTU Discovery 失效，形成 MTU 黑洞。測試方式：

```bash
ping -M do -s 1472 HOST   # IPv4：1472 + 28 = 1500
```

逐步調小 `-s`，最大可通過的值加 28 就是路徑 MTU。修法是調低 tunnel MTU、對 TCP 做 MSS clamping，或放行 ICMP packet too big。

## 6. NAT

家用路由器把內部的私有位址和 port 改寫成公開位址和另一個 port，並記在 NAT 表裡，回應依表查回原本的裝置。這是 NAPT，也叫 PAT 或 masquerading。

共享位址有兩個副作用：

- 一個 IP 可能是整間辦公室，用 IP 限流可能擋掉所有人。
- 閒置的表項會被清除，UDP 常在一分鐘內。之後的請求會卡到 timeout，雙方都不會收到通知。長連線要定期送 keepalive。

外部主動發起的連線進不來，因為 NAT 表裡沒有對應項目，通常直接丟棄，所以對方看到 timeout。讓外部連入的方式：

- port forwarding：對全網際網路開放，測完要刪除。
- 在 carrier-grade NAT 後面無法自己設 port forwarding。比對路由器的 WAN 位址和網站看到的位址，不同就表示上面還有一層 NAT。
- 往外連的 tunnel，例如 ngrok、Cloudflare Tunnel。拿到連結的人都能連，記得設密碼、用完關掉。

先確認程式不是只聽 localhost、本機防火牆有放行，再懷疑 NAT。

NAT 不是防火牆。它擋掉外部連線只是附帶效果，UPnP、port forwarding、往外連的惡意程式、同網段流量都不受影響。IPv6 通常沒有 NAT，完全靠防火牆。雲端的 NAT gateway 讓私有子網路的機器往外連（SNAT），外部無法透過它主動連入。要注意：

- 多台機器共用公開 IP，外部 API 可能把它們算成同一個 client。
- 大量連線到同一個目的地會耗盡 port，增加公開 IP 可以多一些 port。
- 通常依流量計費。

P2P 連線（WebRTC）的流程：

1. 雙方向 STUN server 查詢自己的公開位址和 port。
2. 透過 signaling server 交換資訊。
3. 同時向對方送 UDP，在兩邊 NAT 打洞（hole punching）。
4. symmetric NAT 或擋 UDP 的網路打不通時，改用 TURN relay 轉送，TURN 也可以走 TCP 或 TLS。

ICE 收集所有候選位址並挑選可用的最佳組合。上線時沒有設定 TURN，部分使用者就會通話失敗。

## 7. DNS 與時間同步

封包只認 IP，名稱要先透過 DNS 轉成位址。名稱由右往左讀：root、TLD（`.com`）、註冊的網域、主機名稱。

查詢流程：

1. 先查 hosts 檔。忘記刪的測試紀錄會讓單一機器連錯地方。
2. 作業系統的 stub resolver 查自己的快取。
3. 交給 recursive resolver（ISP 或 `8.8.8.8`）。
4. resolver 從 root 開始，經 TLD server，問到 authoritative server。

一個名稱可以對應多個位址，多個名稱也可以共用一個位址。DNS 主要走 UDP 53，大回應和 zone transfer 走 TCP 53，只放行 UDP 53 會造成看似隨機的查詢失敗。

網域向 registrar 購買，紀錄放在 DNS 代管業者，兩者可以是不同公司。換代管業者時，要先確認新業者回應正確，再到 registrar 改 NS，用 `dig NS DOMAIN` 確認目前生效的 name server。

| 紀錄 | 用途 |
| --- | --- |
| A、AAAA | 名稱對應 IPv4、IPv6。server 沒有提供 IPv6 時不要發布 AAAA |
| CNAME | 別名。不能和其他紀錄共存，所以不能放在 apex，業者常提供非標準的 ALIAS |
| MX | 收信伺服器，數字小的優先 |
| TXT | SPF 寄件政策、網域驗證 |
| CAA | 限制哪些 CA 可以簽發憑證 |
| NS | 委派網域給哪些 server |
| PTR | 反查，由位址擁有者設定 |
| SRV、HTTPS | 主機加 port、連線參數 |

DNS 變更不是「傳播」，而是各地快取要等 TTL 到期。遷移步驟：

1. 至少提前一天把 TTL 降到約 60 秒，並等舊 TTL 過期。
2. 修改紀錄。
3. 舊 server 再保留一段時間。
4. 調回較長的 TTL。

其他快取陷阱：

- 查不到的結果也會被快取（negative caching），上限由 SOA 決定。紀錄要在任何程式查詢前建立。
- 有些 resolver 不遵守 TTL，有些長時間執行的程式只在啟動時解析一次。
- 已經開著的連線不會因 DNS 改變而移動，連線池需要最大存活時間。

用 `dig` 判讀：

| 狀態 | 意義 | 方向 |
| --- | --- | --- |
| `NOERROR` 有答案 | 正常，TTL 若遞減代表是快取 | |
| `NOERROR` 無答案 | 名稱存在但沒有該類型紀錄 | 例如只有 IPv4 |
| `NXDOMAIN` | 名稱不存在 | 拼字、缺紀錄 |
| `SERVFAIL` | resolver 拿不到可用答案 | authoritative server 或 DNSSEC |
| `no servers could be reached` | 沒有回應 | resolver 或網路、port 53 |

`dig @SERVER NAME` 可以指定查詢的 server，`dig +trace` 從 root 走一遍。`dig` 會略過 hosts 檔，要看程式實際拿到的結果請用 `getent hosts NAME`。只在 VPN 上才查得到的名稱，通常是 split horizon DNS。`curl --resolve NAME:443:IP` 可以在 DNS 切換前測試新 server。

時鐘會漂移，靠 NTP（UDP 123）同步。時鐘不準的後果：

- 憑證顯示 `not yet valid` 或 `expired`，而且只有那一台機器出錯。
- JWT 剛簽發就被判定過期。Kerberos 預設容許 5 分鐘誤差。
- 合併日誌順序錯亂。日誌時間請用 UTC。

chrony 會用 slew 慢慢調整時間，避免時間跳動。用 `timedatectl`、`chronyc` 或 `w32tm` 檢查同步狀態，並對同步中斷設定告警。

## 8. TLS 與 HTTPS

TLS 提供三件事：

- 加密：路徑上的人只看到亂碼。
- 完整性：資料被改一個 byte，連線就會失敗。
- 驗證：確認對方就是你要連的網站，防止中間人攻擊。

仍然看得到的有 IP、流量時序與大小，通常還有網站名稱（SNI 或 DNS 查詢）。有效憑證只證明對方控制這個名稱，不代表網站誠實。TLS 只保護到終止點，通常是負載平衡器或 CDN，後段需要另外保護。

TLS 用到三組金鑰：

1. 每條連線臨時產生的 key exchange 金鑰對，用來協商出共享秘密，秘密本身不會在網路上傳送。
2. 由共享秘密導出的對稱金鑰，加密實際資料。
3. 憑證的長期金鑰對，只用來簽章、證明身分。

TLS 1.3 用完就丟棄臨時金鑰，日後憑證私鑰外洩也解不開過去錄下的流量，這叫 forward secrecy。部分瀏覽器和函式庫已加入 post-quantum 混合金鑰交換，保持函式庫更新即可取得。不要自己實作加密。

憑證內容包括名稱（看 SAN，不看 common name）、公鑰、有效期和簽發者簽章。驗證時 client 會：

1. 把憑證鏈（server 憑證、中繼憑證）串到 trust store 裡的 root。
2. 確認名稱相符。
3. 確認目前時間在有效期內。
4. 驗證 server 用私鑰做的簽章。

萬用字元 `*.example.org` 不涵蓋 `example.org`，也不涵蓋 `a.b.example.org`。公開憑證的效期正在逐步縮短，續期必須用 ACME 自動化，並自己設定到期告警，因為 Let's Encrypt 已不再寄提醒信。

TLS 1.3 交握只要一個 RTT。新的 HTTPS 連線要先花 TCP 和 TLS 各一個 RTT 才能送出請求。session resumption 可以省下憑證驗證，0-RTT 資料可能被 replay，不能用在付款這類請求。ECH 可以加密 SNI。

| 錯誤 | 失敗的檢查 | 常見原因 |
| --- | --- | --- |
| expired、not yet valid | 日期 | 續期失敗、機器時鐘錯 |
| hostname mismatch | 名稱 | SAN 沒列該名稱、用 IP 連線 |
| unknown issuer | 簽發者 | 自簽、私有 CA 不在 trust store |
| `unable to get local issuer certificate` | 憑證鏈 | server 沒送中繼憑證、容器沒有 CA bundle、公司解密代理 |

瀏覽器可能自己補上中繼憑證，所以瀏覽器正常、腳本失敗。可用 `openssl s_client -showcerts` 檢查 server 送出的憑證鏈。不要用 `curl -k` 或關閉驗證來讓錯誤消失。HSTS 強制瀏覽器只用 HTTPS。mTLS 讓 client 也出示憑證，通常由私有 CA 簽發，用於服務之間。

## 9. HTTP

請求由方法、路徑、版本、header、空行和 body 組成，回應由版本、狀態碼、header 和 body 組成。query string 會被寫進日誌和瀏覽紀錄，不要放密碼。

- safe：不要求伺服器改變狀態，例如 GET。
- idempotent：重送和送一次效果相同，例如 GET、PUT、DELETE。POST 不是，PATCH 不保證。

連線中斷時無法知道請求是否已執行，只有冪等請求可以直接重試。HTTP 本身無狀態，登入狀態靠 cookie 或 token。`curl -v` 中 `>` 是送出、`<` 是收到、`*` 是 curl 的註記。

只要有狀態碼，就代表名稱解析、連線和 TLS 都至少通到回應者。

| 狀態碼 | 意義 |
| --- | --- |
| 301、302 | 永久、暫時重新導向 |
| 304 | 快取仍有效 |
| 400、404 | 請求格式錯、找不到 |
| 401 | 缺少或無效的登入資訊，重新登入可能解決 |
| 403 | 拒絕，需要改權限 |
| 429 | 被限流，請放慢 |
| 500 | 通常是自己的程式，看應用程式日誌 |
| 502 | proxy 收到無效回應或連不上後端 |
| 503 | 沒有可用的後端或服務過載 |
| 504 | proxy 等後端逾時 |

502、503、504 通常是 proxy 產生的，應用程式日誌可能乾乾淨淨，這本身就是線索。不要用 `200` 包裝失敗。

header 依用途分組：

- 描述訊息：`Host`（HTTP/2、3 用 `:authority`）、`Content-Type`、`User-Agent`（可偽造）。
- 身分：cookie 要設 `Secure`、`HttpOnly`、`SameSite`。API 常用 `Authorization`。
- 快取：`Cache-Control: max-age=...` 配合 `ETag` 和 `304`。個人資料用 `private` 或 `no-store`。`no-cache` 是每次使用前要重新驗證，不是不快取。
- 時機：`Retry-After`。
- 追蹤：第一層產生 `X-Request-ID`，每個服務都往下傳並寫進日誌。

header 過大（常見是 cookie 累積）會得到 400 或 431，請求根本到不了程式。

CORS 由瀏覽器執行，curl 不受影響。origin 由 scheme、host、port 組成。server 用 `Access-Control-Allow-Origin` 授權特定 origin 讀取回應。要注意：

- 送 JSON、帶 `Authorization` 或用 PUT 時，瀏覽器會先送 `OPTIONS` preflight。preflight 不帶憑證，登入檢查不可擋它。
- 不需要 preflight 的請求，server 可能已經執行，只是瀏覽器不讓頁面讀回應。
- 要帶 cookie 時，server 必須指名具體 origin，不能用 `*`，並回 `Access-Control-Allow-Credentials: true`。
- 沒帶 CORS header 的 500 看起來會像 CORS 錯誤。
- 修正在 server 或 proxy，`no-cors` 沒用。CORS 也不能取代 API 的權限檢查。

HTTP 版本差異：

| 版本 | 傳輸 | 特點 |
| --- | --- | --- |
| HTTP/1.1 | TCP | 一條連線一次一個請求，瀏覽器每個網站開約 6 條 |
| HTTP/2 | TCP | 單一連線多工、header 壓縮，但 TCP 掉包仍會卡住所有 stream |
| HTTP/3 | QUIC | stream 互不阻塞，UDP 被擋時退回 TCP |

版本透過 ALPN、`Alt-Svc` 或 DNS HTTPS 紀錄協商，而且只代表單一跳。server 日誌裡的版本只是最後一跳。

伺服器主動推送資料的選項，從最簡單開始選：

| 方式 | 適用 |
| --- | --- |
| polling | 資料變動慢 |
| long polling | 需要即時但量不大 |
| SSE | 只有 server 往瀏覽器送，注意 proxy buffering |
| WebSocket | 雙向，proxy 要支援 upgrade，重連要自己寫 |

長連線都需要 heartbeat。手機推播（APNs、FCM）的做法是由手機主動連出並保持一條共用連線，app server 透過 device token 請推播服務轉送。推播不保證送達，要當成「有東西變了」的提示，真正的資料放在 server。

## 10. Proxy 與負載平衡

forward proxy 替 client 做事，用於企業出口管控。瀏覽器正常、腳本 timeout，常見原因是腳本讀的是 `http_proxy`、`https_proxy` 環境變數而沒設定；內部服務還要加進 `no_proxy`。reverse proxy 替 server 做事，可以終止 TLS、依路徑分流、限流和限制大小，例如 Nginx、HAProxy。

負載平衡演算法：

- round robin：請求大小相近時適用。
- least connections：請求大小不一時較平均。
- hashing：同一個 client 傾向到同一台。新增或移除 server 時，consistent hashing 只會搬動少數 client。

health check 只檢查這台 server 本身，不要依賴共用的資料庫，否則資料庫短暫異常會讓所有 server 同時被移除，全部回 503。sticky session 會造成負載不均，把 session 放共享儲存較好。部署時先 drain 再停機。

L4 負載平衡只看位址和 port，以連線為單位分配，可以處理非 HTTP 流量並保持 TLS 不中斷。gRPC 這類 HTTP/2 長連線會全部落在同一台。L7 負載平衡讀請求內容，可依路徑分流和重試，代價是 CPU、延遲，以及它握有私鑰並看得到明文。

proxy 之後，server 看到的來源位址是 proxy。真實 client 位址放在 `X-Forwarded-For` 或 `Forwarded`：

- 由右往左讀，跳過自己的 proxy，第一個不是自己的位址就是 client。
- 最左邊的值可能是攻擊者偽造的。
- 確保外部只能經由 proxy 連到 server。

L4 可以改用 PROXY protocol，server 必須預期它。TLS 在 proxy 終止時要信任 `X-Forwarded-Proto`，否則 HTTP 轉 HTTPS 的 redirect 會變成迴圈。各層限制要對齊：

- proxy 等 30 秒、程式要跑 40 秒：504。
- 程式的閒置逾時比 proxy 短：偶發 502。
- body 超過 proxy 上限：413，程式日誌看不到請求。

CDN 在 edge 保存副本，回應的快取規則由 `Cache-Control` 決定。cache key 通常是名稱、路徑和 query string；個人頁面若允許快取，下一個人會看到別人的資料。也要注意 `Vary` 的處理。更新檔案時在檔名加版本號，比 purge 乾淨，也能設很長的快取時間。origin shielding 可以減少回源。origin 防火牆應只接受 CDN 的流量。用 `curl -I` 看 `Age` 和 hit/miss header。

anycast 是多個地點宣告同一段位址，由 BGP 把使用者帶到路由上最近的地點。適合 DNS 這類短交換。TCP 連線在路由變動時可能被 reset。地點故障時撤回路由，流量通常在一分鐘左右轉移。

## 11. 防火牆與 VPN

防火牆規則由來源、目的、port 和協定組成。原則是 default deny，只放行需要的流量。很多防火牆是 first match，窄的規則放上面；有些雲端防火牆不看順序。

- drop：client 等到 timeout，面向網際網路時常用。
- reject：client 立即收到錯誤，例如 refused。

host 防火牆只保護本機，network 防火牆保護後面整個網段，一個請求可能要通過兩者。Docker 發布的 port 會繞過 UFW。一般防火牆看不到 HTTPS 內容，WAF 要放在 TLS 終止之後。

stateless 防火牆沒有記憶，回應封包會送到 client 的 ephemeral port，必須手動放行一大段 port。stateful 防火牆記得連線，回應自動放行，但要注意：

- conntrack 表可能被塞滿，Linux 會記錄 `nf_conntrack` table full。
- 閒置連線的表項會過期。
- 回應從另一台防火牆回來時會被丟掉。

flow log 每個方向各一行，可以看出是去程還是回程出問題。

網路分段把機器分成 zone，例如 public（DMZ）、app、data，只允許必要的路徑：

- 網際網路到 public zone 的 443。
- public zone 到 app zone 的應用程式 port。
- 只有 app zone 可以連 data zone 的資料庫 port。

這樣一台被入侵，影響範圍有限。對外連線也要管，資料庫通常不需要上網。有路徑不等於有權限：router 決定封包能去哪裡，防火牆決定准不准。資源有限時先保護 data zone。

zero trust 的原則是網路位置不代表可信，每個請求都要證明身分。例如 identity proxy 依序檢查登入加第二因素、裝置是否受管理且已更新、帳號是否有權使用該工具，並在 session 期間持續檢查。不要把遠端桌面直接開在網際網路上。服務之間用 mTLS 驗證呼叫方。zero trust 和防火牆是互補，不是取代。

VPN 把整個封包加密後包進新封包，送到 VPN gateway 再解開。remote access 連單一裝置，site-to-site 連兩個網路。常見協定有 WireGuard（UDP、公鑰設定）、IPsec（常見於 site-to-site）、OpenVPN（TLS），PPTP 已不安全。split tunnel 只讓公司流量走 VPN，full tunnel 全部走。VPN 連上卻不通，依序檢查：

1. 位址範圍重疊，例如家裡和公司都用 `192.168.1.0/24`。
2. 內部 DNS 查詢沒送到公司的 DNS server，或發生 DNS leak。
3. MTU：小請求正常、大請求卡住。

消費型 VPN 只是把信任從 ISP 轉移到 VPN 業者。

## 12. 雲端網路

雲端的 VPC 是軟體建出來的私有網路。region 是一個地理區域，zone 是其中有獨立電力的資料中心，subnet 要分散到多個 zone。很多雲端網路不支援 broadcast。

在每個子網路各有路由表的常見設計裡，public subnet 的定義是路由表有一條 default route 指向 internet gateway。機器還需要公開位址和防火牆規則才能被連到。private subnet 透過 NAT gateway 往外連。資料庫子網路可以完全沒有 default route，要更新套件就用內部映像或雲端的 managed update，不要臨時加 default route。登入私有機器優先用雲端的 managed access，其次才是 bastion。各家雲端的模型不同，要先確認自己用的是哪一種。

位址規劃要在一開始做，重疊的網路無法直接 peering，事後只能重建：

1. 列出所有可能互連的網路：各 region 的 VPC、辦公室、VPN 使用者、容器網段。
2. 避開熱門範圍：`192.168`（家用）、`172.17`（Docker）、`10.0` 和 `10.1`（設定表單預設值）。
3. 為 Kubernetes pod 預留大量位址。在 pod 直接使用 subnet IP 的雲端上，50 台各 30 個 pod 就要 1,500 個位址。
4. 留空區塊給未來的 zone 和服務。

影片中的範例：region 用 `10.40.0.0/16`，app 子網路每個 zone 一個 `/20`，data 和 public 子網路各用 `/24`，下一個 region 用 `10.41`。

雲端防火牆常見兩種，名稱和行為依雲端而異：

| 類型 | 掛在 | 狀態 | 常見名稱 |
| --- | --- | --- | --- |
| 機器層 | 網路介面 | stateful | security group |
| 子網路層 | 子網路 | 常為 stateless，依序比對 | network ACL |

規則的來源盡量指定 group 而不是 IP，新機器加入 group 就自動適用。常見錯誤是測試時把資料庫或 SSH 開給 `0.0.0.0/0` 後忘記關，或子網路規則沒放行回程的 ephemeral port。

flow log 要自己開啟，記錄通常延遲數分鐘，不含封包內容。判讀方式：

- 沒有紀錄：封包可能根本沒到，查路由和位址。
- REJECT：被規則擋。
- 雙向 ACCEPT：網路沒問題，查程式。
- 請求 ACCEPT、回應 REJECT：懷疑 stateless 子網路規則。

網路互連：

- peering：範圍不可重疊，兩邊都要有路由和放行規則。很多雲端的 peering 沒有遞移性，網路多了就改用 transit gateway 這類 hub。
- private endpoint：在子網路內放一個私有位址直通雲端服務，省下 NAT 費用。必須開啟 private DNS，否則名稱仍解析到公開位址，流量照樣走 NAT，而且不會有任何錯誤。從網路內 `dig` 服務名稱確認拿到的是私有位址。
- 辦公室：site-to-site VPN 或專線。

跨 zone、跨 region 的流量、NAT gateway 和公開 IPv4 都可能收費。

## 13. 容器網路

容器有自己的網路介面、位址和 localhost。容器內的 `localhost` 指容器自己，不是主機。

Docker 預設用 bridge 網路，容器拿到 `172.17` 之類的私有位址，對外走 NAT。在自訂網路（包括 Docker Compose 建立的網路）上，容器可以用名稱互相找到，內建 DNS 在 `127.0.0.11`。

```bash
docker run -p 127.0.0.1:8080:80 IMAGE   # 只開在本機
docker exec -it CONTAINER sh            # 進容器測試
```

`-p 8080:80` 預設綁在主機所有位址上，可能把測試資料庫開給整個網路，而且在 Linux 上會繞過 UFW。容器要連主機上的服務時用 `host.docker.internal`，Linux 上要加 `--add-host`，主機服務也不能只聽 localhost。Docker 的位址範圍若和辦公室或 VPN 重疊，可以在設定中修改。

Kubernetes 的基本概念：

- pod：最小執行單位，有自己的 IP。pod 會被替換，IP 跟著改變，設定檔不要寫 pod IP。
- Service：替一組 pod 提供穩定的 cluster IP 和名稱，由 kube-proxy 等元件寫轉發規則。
- label 和 selector：Service 用 label 選出 pod，結果記在 EndpointSlice。只有 ready 的 pod 會收到流量。
- namespace：跨 namespace 要用 `NAME.NAMESPACE`。

叢集內呼叫失敗，用 `kubectl exec` 從出問題的 pod 內依序檢查：

1. 名稱：能否解析，拼字和 namespace 是否正確。
2. endpoints：是否為空，通常是 label 打錯；pod 有列出但沒 ready 也收不到流量。
3. port：Service 的 targetPort 是否對應程式實際監聽的 port，程式是否聽 `0.0.0.0`。
4. NetworkPolicy：名稱和 endpoints 都對但仍 timeout，懷疑 policy。policy 需要網路外掛支援才會生效。

Service 的 cluster IP 常常不回應 ping，請直接測真正的 port。

外部流量進入叢集的方式：

| 方式 | 說明 |
| --- | --- |
| NodePort | 每個節點開同一個高位 port |
| LoadBalancer | 雲端建立 L4 負載平衡器 |
| Ingress | 舊方式，已凍結不再增加功能 |
| Gateway API | 建議方式：Gateway 定義入口，HTTPRoute 定義路由，GatewayClass 指定實作 |

ingress-nginx 已經退役，不再有安全修補，還在用的話要規劃遷移。要保留真實來源 IP，可用 PROXY protocol 或 `externalTrafficPolicy: Local`。外部流量失敗時，依 DNS、負載平衡器、叢集內 proxy、pod 的順序逐跳檢查，也要確認各層逾時一致。

## 14. 系統設計

timeout 只代表你不等了，對方可能還沒收到、已經完成，或仍在處理。重試因此可能做兩次。可靠的呼叫要有：

- connect timeout 和 read timeout。
- deadline：整個請求剩下的總時間，往下游傳遞。剩餘時間不夠就不要發起呼叫。
- idempotency key：同一操作的每次嘗試帶同一個 ID，server 先記錄 ID 再執行，重複的請求直接回傳先前的結果。

重試的限制：

- 最多 2 到 3 次，用 exponential backoff 加 jitter，避免所有 client 同時重試。
- retry budget：例如重試量最多是正常流量的 10%，用完就直接失敗。
- 只讓一層重試。瀏覽器、proxy、app 各重試 3 次，一次失敗就變成 27 次呼叫。
- 不重試必然再失敗的錯誤，例如 400。
- circuit breaker：連續失敗後暫時直接失敗，再放少量測試請求。

多區域部署用 DNS（地理位置、延遲、權重）或 anycast 導流。DNS failover 受 TTL、健康檢查偵測時間和不遵守 TTL 的 client 影響，不會即時生效。比較難的是資料：

- 同步複寫：安全，但每次寫入多一個跨洲 RTT。
- 非同步複寫：快，但故障時可能遺失最後幾筆。

這是商業決策。active-passive 較好推理，但備用區域可能在需要時才發現壞掉；active-active 兩邊都在用，資料要能處理雙寫。兩個區域時，每個區域的負載要低於 50%，否則一邊故障另一邊會超載。平常就要演練切換。

service discovery 可以用 DNS（簡單，但有快取問題）、registry，或 Kubernetes Service。負載平衡可以在 server 端（多一跳，程式簡單）或 client 端（少一跳，每種語言都需要函式庫）。gRPC 長連線需要 client 端負載平衡或 L7 負載平衡器。service mesh 用 sidecar 統一提供 mTLS、重試和量測，每次呼叫多兩跳，服務很多時才划算。

大量長連線的瓶頸通常依序是：

1. 記憶體：每條連線約 40 KB，一百萬條約 40 GB，要分散到多台。
2. file descriptor：預設上限常只有約 1,000，超過會出現 `too many open files`。
3. port：只有 proxy 這類固定連同一個後端的 caller 會碰到，Linux 預設約 28,000 個來源 port，計算單位通常是每個目的位址加 port。

這類 server 用 event loop 處理大量連線。負載平衡只在建立連線時決定去向，新加入的 server 只會分到新連線。重啟時要分批並暫停，client 重連要加隨機延遲，避免 reconnect storm。應用層 heartbeat 的間隔要短於路徑上最短的閒置逾時。

DDoS 依耗盡的資源分三類：

| 類型 | 耗盡 | 防禦 |
| --- | --- | --- |
| 流量型 | 頻寬 | 上游的防護服務或 CDN，常搭配 anycast 和 scrubbing |
| 協定型 | 連線狀態表 | SYN cookies |
| 應用層 | CPU 或資料庫 | 快取、限流（429，盡量依帳號或 API key） |

origin 只接受防護服務的流量，真實位址外洩時要更換。真實熱門流量和攻擊可能難以分辨，同一套防禦（快取、限制昂貴操作、過載時降級）兩種情況都有用。

估算範例：

- 每天 5,000 萬請求，平均約 580 rps，尖峰抓 3 倍約 1,740 rps。
- 每個回應 100 KB，尖峰約 174 MB/s，約 1.4 Gbps，超過 1 Gbps 鏈路。
- 平均每天約 5 TB，每月約 150 TB 出站流量。
- 美國 server 到澳洲使用者 RTT 200 ms。新 HTTPS 連線要 TCP、TLS、請求共 3 個 RTT，600 ms 已超過 300 ms 的預算。只能靠縮短距離（CDN）和重用連線解決。

延遲要看 P99 而不是平均。單次呼叫有 1% 慢的話，扇出到 10 台時約 10% 的頁面會慢，100 台時約 63%（Dean 與 Barroso〈The Tail at Scale〉）。

## 15. 網路維運

VLAN 把一台實體 switch 分成多個網路：

- access port：一個 VLAN 接一台裝置。
- trunk：switch 之間承載多個 VLAN，用 802.1Q tag 標記，最多約 4,000 個 VLAN。兩端的 native VLAN 必須一致。

VLAN 之間要經過 router 或 L3 switch，規則就放在那裡。企業內部常用 OSPF，以 area 劃分，area 0 是骨幹。組織之間用 BGP，大型資料中心內部也常用 BGP。

新機器燈亮卻連不到任何東西，位址不對或是 `169.254`，可能是 switch port 設在錯誤的 VLAN。給網路團隊的 ticket 要寫：

- 機器名稱和 switch port（若知道）。
- 拿到的位址和預期的位址。
- 跨網路問題：來源位址、目的位址和 port。

資料中心常用 leaf-spine 架構：每個 rack 的 leaf switch 連到所有 spine，任兩個 rack 的路徑長度相同。ECMP 依 flow hash 把每條連線固定在一條路徑上，所以單一大傳輸無法用滿整體容量。同一個呼叫很慢、重試卻很快，可能是某一條鏈路壞了，因為新連線換了來源 port、hash 到另一條路徑，這要寫進 ticket。oversubscription 例如 1,200 Gbps 的伺服器流量對 400 Gbps 上行，比例 3:1。

雲端用 overlay 讓不同客戶共用實體網路且可以使用相同的私有位址。VXLAN 把 Ethernet frame 包進 UDP 4789，24 bit ID 約可支援 1,600 萬個網路。overlay 在 IPv4 上多約 50 bytes，內層 MTU 要降到約 1450，或把 underlay MTU 調大到約 9000。看到 MTU 小於 1500，多半是有 overlay 或 tunnel。

監控資料來源：

| 來源 | 內容 |
| --- | --- |
| 介面計數器 | bytes、packets、errors（多半是線材或 port）、drops（多半是佇列滿）。是累計值，要間隔讀兩次取差值，`ip -s link` |
| SNMP | 監控系統定期輪詢（UDP 161），trap 為主動告警（UDP 162） |
| streaming telemetry | 設備每幾秒主動推送，抓得到短暫尖峰 |
| syslog | 事件日誌（UDP 514，TLS 用 6514），要送離設備並同步時鐘 |
| flow 紀錄 | NetFlow、IPFIX、sFlow，記錄誰跟誰通訊、流量多少，不含內容 |
| port mirroring | 把某個 port 的流量複製給抓包機器（Cisco 稱 SPAN） |

告警要以 baseline 為基準。凌晨兩點備份時 70% 是正常的，下午兩點的 70% 才不正常。

## 16. 排錯流程

先找出失敗那支程式日誌中的原始錯誤訊息，逐字讀。錯誤字眼代表請求走到哪裡：

| 錯誤 | 請求走到 | 先查 |
| --- | --- | --- |
| `Name or service not known`、`Could not resolve host`、`UnknownHostException`、`ENOTFOUND` | 還沒送出 | DNS |
| `connection refused` | 某台機器 | 程式、port、監聽位址 |
| `connection timed out` | 沒有回應 | 防火牆、雙向路由 |
| `connection reset by peer` | 連線曾建立 | 對方當掉、中間設備切斷閒置連線 |
| `read timed out` | 連線已建立 | 服務本身 |
| 憑證錯誤 | 會講 TLS 的程式 | 日期、名稱、簽發者、憑證鏈 |
| HTTP 狀態碼 | 會講 HTTP 的程式 | 誰回應的，502、503、504 先看 proxy |

在出問題的機器上，由下往上依序檢查：

1. 機器本身：`ip addr`、`ip route`。要有正確範圍的位址和 default route，`169.254` 代表 DHCP 失敗。用 `timedatectl` 確認時鐘。
2. 名稱：`dig +short NAME` 應回傳預期位址。失敗時拿掉 `+short` 讀狀態，再用 `getent hosts NAME` 比對。
3. 路徑與 port：`nc -vz -w 3 HOST PORT`。refused 就到對方機器用 `ss -ltn` 看誰在聽；timeout 就查防火牆和路由，再用 ping、traceroute 看封包走多遠。有 proxy 時兩段分開測。雲端要看路由表、安全規則和 flow log。
4. 安全連線：`curl -v` 或 `openssl s_client`，看到 `SSL certificate verify ok` 就通過。
5. 應用程式：讀狀態列和 header，找出是哪個程式回應的。

容器和 Kubernetes 要在容器或 pod 內跑這些檢查。五步都通過卻隨機失敗時：

- 看負載：重試、連線池、限流、CPU。
- 看更底層：MTU。
- 問最近改了什麼，例如部署或規則變更。

另外找一台正常的機器比對，差異往往就是線索。

瀏覽器請求失敗時，開開發者工具的 Network 分頁：

- Status 是數字：HTTP 回應有回來。`failed` 要看旁邊的原因。`blocked` 是瀏覽器或擴充功能擋的。CORS 錯誤則是請求或 preflight 已經到過 server。
- Timing 分頁：Stalled（等瀏覽器的連線）、DNS Lookup、Initial connection（TCP 加 TLS）、Waiting（等第一個 byte）、Content Download。
- 只有 Waiting 很長代表問題在遠端。剛好 30 秒這種整數通常是某處的逾時設定。

右鍵選 Copy as cURL，在終端機加 `-v` 重現。這段指令含有登入資訊，不要公開貼出。curl 也失敗，就排除了瀏覽器、擴充功能和 CORS；curl 正常而瀏覽器失敗，就先查那些。用 `curl -w` 分段計時：

```bash
curl -o /dev/null -s -w 'dns=%{time_namelookup} connect=%{time_connect} tls=%{time_appconnect} first_byte=%{time_starttransfer} total=%{time_total}\n' URL
```

每個值都是從開始累計的時間，相減才是單一階段的耗時。影片中的例子：504 來自 Nginx，app 日誌沒有錯誤，用 request ID 對照 proxy 和 app 的日誌，發現 proxy 在 30 秒放棄時 app 還在跑慢查詢。

兩台機器的日誌說法不一致，或請求卡住且沒有任何錯誤時，才需要看封包。雲端可以先看 flow log。

```bash
sudo tcpdump -n -i eth0 host 10.0.2.30 and port 5432
sudo tcpdump -n -i eth0 -w capture.pcap host 10.0.2.30   # 存檔給 Wireshark 開
```

- `S` 是 SYN、`S.` 是 SYN-ACK、`.` 是 ACK。
- SYN 立刻收到 `R` 代表 refused。連線中途的 `R` 代表被切斷，來源位址可能是中間防火牆偽造的。
- 相同 seq 一再出現、間隔越拉越長，是重傳，對方沒有回應。

兩端同時抓包，找出封包最後出現在哪裡：

- client 送出、server 沒收到：遺失在中間。
- server 回了、client 沒收到：查回程。
- 封包都到了卻沒有回應送出：先查那台機器的防火牆，再查程式。Linux 上 tcpdump 看到的封包還沒經過防火牆。

NAT 和 L7 負載平衡會讓兩端看到的位址和 port 不同，要靠時間和大小對照。抓包檔可能含有密碼、token 和個資，要先取得許可、抓小範圍、用完刪除。

最後，在瀏覽器輸入網址後會依序發生：

1. 檢查瀏覽器快取。
2. DNS 解析：本機快取、resolver、root、TLD、authoritative server。
3. 比對網段，交給 gateway，ARP 取得 gateway 的 MAC。
4. 路由器做 NAT，封包經由 BGP 學到的路由逐跳轉送。
5. TCP 三向交握，或已知支援 HTTP/3 時改用 QUIC。
6. TLS 驗證憑證、協商金鑰。
7. 送出加密的 HTTP 請求。
8. 經過 CDN 或負載平衡器、防火牆、雲端子網路、容器或 pod，程式再呼叫資料庫。
9. 回應經 NAT 表找回筆電，重組、解密、繪製頁面，再抓取頁面引用的資源。

任何一步失敗，錯誤訊息通常會指出是哪一步。

## 附錄 指令速查

| 目的 | Linux | macOS | Windows |
| --- | --- | --- | --- |
| 位址與介面 | `ip addr` | `ifconfig` | `ipconfig /all` |
| 路由表 | `ip route`、`ip route get ADDR` | `netstat -rn` | `route print` |
| DNS 設定 | `resolvectl dns` | `scutil --dns` | `ipconfig /all` |
| ARP、鄰居 | `ip neigh` | `arp -a` | `arp -a` |
| 名稱解析 | `dig`、`getent hosts` | `dig` | `nslookup` |
| 監聽中的 port | `ss -ltn` | `lsof` | `netstat` |
| 測試 TCP port | `nc -vz -w 3 HOST PORT` | `nc -vz -w 3 HOST PORT` | `Test-NetConnection HOST -Port PORT` |
| 路徑 | `traceroute`、`traceroute -T`、`mtr` | `traceroute` | `tracert` |
| 路徑 MTU | `ping -M do -s 1472 HOST` | 使用對應旗標 | 使用對應旗標 |
| 時鐘 | `timedatectl`、`chronyc` | | `w32tm` |
| 防火牆 | `sudo ufw status`、`nft list ruleset`、`iptables -L -n` | | `Get-NetFirewallRule` |
| 介面計數器 | `ip -s link` | | |
| 抓包 | `tcpdump` | `tcpdump` | Wireshark |

跨平台：

- `curl -v`、`-I`、`-4`、`-6`、`-w`、`--resolve`：HTTP 和 TLS 檢查。
- `openssl s_client -connect HOST:443 -servername HOST -showcerts`：看 server 送出的憑證鏈。
- `docker exec -it CONTAINER sh`、`kubectl exec`：在容器或 pod 內測試。
