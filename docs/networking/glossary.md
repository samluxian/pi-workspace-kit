# 名詞表

[目錄](README.md) ｜ [指令速查](commands.md)

依英文字母排序，沒有英文名稱的中文名詞放在最後。「課」欄是第一次詳細介紹的課，點連結可以回去複習。

## 數字與 A–C

| 名詞 | 白話解釋 | 課 |
| --- | --- | --- |
| 0-RTT | TLS 重新連線時第一個封包就帶資料，可能被 replay，不能用在付款 | [8](08-tls-https.md) |
| 802.1Q tag | 標在 frame 上、說明屬於哪個 VLAN 的標籤 | [15](15-network-operations.md) |
| A、AAAA 紀錄 | DNS 中名稱對應 IPv4、IPv6 位址的紀錄 | [7](07-dns-and-time.md) |
| access point（AP，無線基地台） | 發出 Wi-Fi 訊號的設備 | [2](02-local-network.md) |
| access port | 只屬於一個 VLAN 的 switch 插孔 | [15](15-network-operations.md) |
| ACK | TCP 的「收到了」回覆 | [5](05-transport.md) |
| ACME | 自動申請和續期憑證的標準協定 | [8](08-tls-https.md) |
| active-active / active-passive | 多區域都在服務 / 一個服務、一個待命 | [14](14-system-design.md) |
| ALPN | TLS 交握時協商 HTTP 版本的機制 | [9](09-http.md) |
| anycast（任播） | 多個地點宣告同一段位址，使用者被帶到最近的地點 | [10](10-proxy-load-balancing.md) |
| apex（頂點） | 網域本身，例如 `example.com`，不能設 CNAME | [7](07-dns-and-time.md) |
| API | 讓程式之間互相呼叫的介面 | [6](06-nat.md) |
| ARP | 用 IP 位址查出 MAC 位址的方法 | [3](03-ip-addressing.md) |
| AS（Autonomous System，自治系統） | 由一個組織管理的整個網路 | [4](04-routing.md) |
| asymmetric routing（非對稱路由） | 去程和回程走不同的路 | [4](04-routing.md) |
| authoritative server（權威伺服器） | 真正存放某個網域 DNS 紀錄的伺服器 | [7](07-dns-and-time.md) |
| backend（後端） | proxy 後面真正處理請求的伺服器 | [9](09-http.md) |
| bandwidth（頻寬） | 線路最多能傳多少資料，像水管粗細 | [1](01-basics.md) |
| bandwidth-delay product | 頻寬乘以 RTT，要填滿線路需要同時在路上的資料量 | [5](05-transport.md) |
| baseline（基準線） | 系統平常的正常數值，用來判斷異常 | [15](15-network-operations.md) |
| bastion（跳板機） | 專門用來轉登入私有主機的機器 | [12](12-cloud.md) |
| benchmark（效能測試） | 用固定方法測量速度以便比較 | [2](02-local-network.md) |
| best effort（盡力而為） | 網路盡量送，但不保證送到、準時或順序 | [1](01-basics.md) |
| BGP | AS 之間互相宣告「我能送達哪些位址」的協定 | [4](04-routing.md) |
| bit、byte | 最小資料單位是 bit（0 或 1），8 bit 是 1 byte | [1](01-basics.md) |
| body（本文） | HTTP 請求或回應中的實際內容 | [9](09-http.md) |
| bridge 網路 | Docker 預設網路，在主機內建立虛擬 switch | [13](13-containers.md) |
| broadcast（廣播） | 發給同一網路內所有裝置的訊息，router 不轉送 | [2](02-local-network.md) |
| buffer（緩衝區） | 設備內讓封包暫時排隊的空間 | [1](01-basics.md) |
| bufferbloat | 緩衝區太大，封包排隊造成延遲暴增 | [1](01-basics.md) |
| CA（Certificate Authority，憑證機構） | 簽發網站憑證的機構 | [8](08-tls-https.md) |
| CA bundle | 存放受信任根憑證的檔案 | [8](08-tls-https.md) |
| cache（快取） | 把查過或下載過的結果暫存起來重複使用 | [3](03-ip-addressing.md) |
| cache key（快取鍵） | CDN 判斷兩個請求是否要同一份內容的依據 | [10](10-proxy-load-balancing.md) |
| CAA 紀錄 | 限制哪些 CA 可以替網域簽憑證的 DNS 紀錄 | [7](07-dns-and-time.md) |
| CDN | 在各地存放副本、讓使用者就近取得內容的服務 | [10](10-proxy-load-balancing.md) |
| certificate（憑證） | 網站的身分證，記錄名稱和公鑰並由 CA 簽章 | [8](08-tls-https.md) |
| certificate chain（憑證鏈） | 網站憑證 → 中繼憑證 → 根憑證的信任鏈 | [8](08-tls-https.md) |
| CGNAT（電信等級 NAT） | ISP 讓很多用戶共用一個公開位址 | [3](03-ip-addressing.md) |
| chrony | Linux 上常用的時間同步程式 | [7](07-dns-and-time.md) |
| CIDR | `位址/數字` 的網段寫法，數字是網路部分的位元數 | [3](03-ip-addressing.md) |
| circuit breaker（斷路器） | 連續失敗後暫停呼叫，過一陣子再試探 | [14](14-system-design.md) |
| client（用戶端） | 主動提出要求的一方 | [1](01-basics.md) |
| CLOSE_WAIT | 對方已關閉、我方程式還沒關的連線狀態，持續增加是程式 bug | [5](05-transport.md) |
| cluster（叢集） | 一群一起工作的主機 | [13](13-containers.md) |
| cluster IP | Kubernetes Service 的固定虛擬位址 | [13](13-containers.md) |
| CNAME | DNS 的別名紀錄 | [7](07-dns-and-time.md) |
| congestion control（壅塞控制） | TCP 避免把網路塞爆的機制 | [5](05-transport.md) |
| connect timeout / read timeout | 建立連線最多等多久 / 連線後等回應最多等多久 | [5](05-transport.md) |
| connection pool（連線池） | 預先開好一批連線重複使用 | [5](05-transport.md) |
| conntrack | Linux 的連線追蹤機制，表格有上限 | [11](11-firewall-vpn.md) |
| consistent hashing（一致性雜湊） | 伺服器數量改變時只搬動少數 client 的分配方式 | [10](10-proxy-load-balancing.md) |
| container（容器） | 把程式和環境打包、隔離執行的技術 | [5](05-transport.md) |
| control plane / data plane | 負責學習路線的部分 / 負責實際轉送封包的部分 | [4](04-routing.md) |
| cookie | 網站存在瀏覽器、每次請求自動帶上的小資料 | [9](09-http.md) |
| CORS | 瀏覽器決定網頁能否讀取其他來源回應的規則 | [9](09-http.md) |
| CPU（中央處理器） | 電腦負責運算的核心零件 | [10](10-proxy-load-balancing.md) |

## D–H

| 名詞 | 白話解釋 | 課 |
| --- | --- | --- |
| DDoS | 用大量來源同時攻擊，讓服務癱瘓 | [14](14-system-design.md) |
| deadline（截止時間） | 整個請求最晚完成的時間，往下游傳遞 | [14](14-system-design.md) |
| default deny（預設拒絕） | 沒有明確允許的流量一律擋掉 | [11](11-firewall-vpn.md) |
| default gateway（預設閘道） | 送往其他網段時交給的 router | [3](03-ip-addressing.md) |
| default route | `0.0.0.0/0`，其他路線都不符合時使用 | [4](04-routing.md) |
| device token | 推播服務發給每支手機的識別碼 | [9](09-http.md) |
| DHCP | 自動發放位址、mask、gateway、DNS 的服務 | [3](03-ip-addressing.md) |
| DHCP relay | 把 DHCP 請求轉送到其他網段的機制 | [3](03-ip-addressing.md) |
| DMZ | 放置對外服務的區域 | [11](11-firewall-vpn.md) |
| DNS | 把名稱轉換成 IP 位址的系統 | [7](07-dns-and-time.md) |
| DNS leak | 連上 VPN 後 DNS 查詢沒有經過 VPN | [11](11-firewall-vpn.md) |
| DNSSEC | 替 DNS 答案加上簽章防竄改，設錯會造成 SERVFAIL | [7](07-dns-and-time.md) |
| Docker、Docker Compose | 最常用的容器工具 / 一次啟動多個容器的工具 | [13](13-containers.md) |
| domain（網域） | 網站名稱，例如 `example.com` | [7](07-dns-and-time.md) |
| drain（排空） | 停機前不再分新請求，等進行中的處理完 | [10](10-proxy-load-balancing.md) |
| drop / reject | 防火牆默默丟棄（造成 timeout）/ 丟棄並回錯誤 | [11](11-firewall-vpn.md) |
| dual stack（雙協定堆疊） | 同時使用 IPv4 和 IPv6 | [3](03-ip-addressing.md) |
| ECH | 把 TLS 的 SNI 也加密的技術 | [8](08-tls-https.md) |
| ECMP | 把流量分散到多條等價路徑，同一連線固定一條 | [15](15-network-operations.md) |
| edge（邊緣節點） | CDN 靠近使用者的伺服器 | [10](10-proxy-load-balancing.md) |
| egress（出站流量） | 從服務送出去的資料量，雲端常依此收費 | [14](14-system-design.md) |
| encapsulation（封裝） | 每往下一層就多包一層 header | [1](01-basics.md) |
| EndpointSlice | 記錄 Service 目前對應哪些 pod 的物件 | [13](13-containers.md) |
| ephemeral port（臨時連接埠） | client 連線時系統自動挑的臨時 port | [5](05-transport.md) |
| ETag | 伺服器替某版本內容貼的標籤，用來判斷是否變更 | [9](09-http.md) |
| Ethernet | 有線網路的標準 | [1](01-basics.md) |
| event loop（事件迴圈） | 用少量執行緒輪流處理大量連線的方式 | [14](14-system-design.md) |
| exponential backoff（指數退避） | 每次重試前的等待時間加倍 | [14](14-system-design.md) |
| failover（故障轉移） | 一個地點故障時把流量切到另一個 | [14](14-system-design.md) |
| fan-out（扇出） | 一個請求同時呼叫很多後端 | [14](14-system-design.md) |
| file descriptor | 作業系統替每個開啟的檔案或連線分配的編號，有上限 | [14](14-system-design.md) |
| FIN | TCP 的「我講完了」標記 | [5](05-transport.md) |
| firewall（防火牆） | 依規則決定封包能否通過 | [11](11-firewall-vpn.md) |
| first match | 防火牆從上往下比對，第一條符合就生效 | [11](11-firewall-vpn.md) |
| flood（氾濫轉送） | switch 不知道目的地時送往所有插孔 | [2](02-local-network.md) |
| flow control（流量控制） | TCP 避免接收端來不及處理的機制 | [5](05-transport.md) |
| flow log（流量紀錄） | 記錄誰連了誰、被允許或拒絕，不含內容 | [11](11-firewall-vpn.md) |
| forward proxy / reverse proxy | 替 client 對外 / 替 server 接收請求的代理 | [10](10-proxy-load-balancing.md) |
| forward secrecy（前向保密） | 長期金鑰日後外洩也解不開過去流量 | [8](08-tls-https.md) |
| frame（訊框） | 區域網路內傳送時加上 MAC 位址的那一層包裝 | [2](02-local-network.md) |
| Gateway API | Kubernetes 建議的外部流量入口設定方式 | [13](13-containers.md) |
| gRPC | 建立在 HTTP/2 上、服務間常用的呼叫協定 | [10](10-proxy-load-balancing.md) |
| hash（雜湊） | 把一個值算成固定數字的方法 | [10](10-proxy-load-balancing.md) |
| head-of-line blocking（隊頭阻塞） | 前面的資料遺失，後面的都要等 | [5](05-transport.md) |
| header（標頭） | 封包或 HTTP 訊息前段記錄來源、目的等資訊的欄位 | [1](01-basics.md) |
| health check（健康檢查） | 負載平衡器確認伺服器能否服務 | [10](10-proxy-load-balancing.md) |
| heartbeat（心跳） | 定期送出的小訊息，確認連線還活著 | [9](09-http.md) |
| hole punching（打洞） | 雙方同時送封包，讓兩邊 NAT 都建立紀錄 | [6](06-nat.md) |
| hop（跳） | 從一台設備傳到下一台 | [2](02-local-network.md) |
| hosts 檔 | 手動寫死名稱對應位址的檔案，優先於 DNS | [7](07-dns-and-time.md) |
| HSTS | 要求瀏覽器只用 HTTPS 連線 | [8](08-tls-https.md) |
| HTML、CSS、JavaScript | 網頁的內容結構、外觀樣式、互動程式 | [9](09-http.md) |
| HTTP / HTTPS | 瀏覽器和網站交換資料的協定 / 用 TLS 加密的 HTTP | [9](09-http.md) |
| HTTP/1.1、HTTP/2、HTTP/3 | HTTP 的三個版本，HTTP/3 走 QUIC | [9](09-http.md) |

## I–N

| 名詞 | 白話解釋 | 課 |
| --- | --- | --- |
| ICE | 收集所有可能連線方式並挑出最佳組合的程序 | [6](06-nat.md) |
| ICMP / ICMPv6 | 網路設備回報錯誤和狀態的協定，`ping` 使用它 | [3](03-ip-addressing.md) |
| idempotent（冪等） | 送一次和送多次結果相同 | [9](09-http.md) |
| idempotency key（冪等鍵） | 每個操作的唯一編號，重送時帶同一個 | [14](14-system-design.md) |
| identity proxy（身分代理） | 放在內部工具前、檢查使用者身分的 proxy | [11](11-firewall-vpn.md) |
| image（映像） | 建立主機或容器用的範本 | [12](12-cloud.md) |
| Ingress | Kubernetes 舊的外部 HTTP 入口方式，已凍結 | [13](13-containers.md) |
| intermediate certificate（中繼憑證） | CA 實際用來簽網站憑證的憑證 | [8](08-tls-https.md) |
| internet gateway | 讓 VPC 和網際網路互通的雲端元件 | [12](12-cloud.md) |
| IP 位址 | 裝置在網路上的地址，代表位置而非身分 | [3](03-ip-addressing.md) |
| IPv4 / IPv6 | 32 bit 的舊版 / 128 bit 的新版 IP | [3](03-ip-addressing.md) |
| ISP | 提供上網服務的公司 | [2](02-local-network.md) |
| jitter | 延遲的變化幅度；在重試中指加入隨機等待時間 | [1](01-basics.md) |
| JSON | 程式之間交換資料最常用的文字格式 | [9](09-http.md) |
| JWT | 常見的登入憑證格式，含有效期限 | [7](07-dns-and-time.md) |
| KB、MB、GB、TB | 資料量單位，每級約前一級的一千倍 | [1](01-basics.md) |
| keep-alive（HTTP） / keepalive（TCP） | 重用連線 / 閒置時探測對方是否還在 | [5](05-transport.md) |
| Kerberos | 企業常用的登入驗證系統 | [7](07-dns-and-time.md) |
| key / key pair（金鑰 / 金鑰對） | 加解密用的祕密數字 / 成對的公鑰和私鑰 | [8](08-tls-https.md) |
| key exchange（金鑰交換） | 在公開網路上協商出只有雙方知道的祕密 | [8](08-tls-https.md) |
| kube-proxy | 把 Service 流量轉給 pod 的 Kubernetes 元件 | [13](13-containers.md) |
| kubectl | 操作 Kubernetes 的指令工具 | [13](13-containers.md) |
| Kubernetes | 管理大量容器的平台 | [13](13-containers.md) |
| L2、L3、L4、L7 | 本地網路、IP 與路由、TCP/UDP 與 port、應用程式內容 | [1](01-basics.md) |
| label / selector | 貼在 pod 上的標記 / Service 挑選 pod 的條件 | [13](13-containers.md) |
| LAN / WAN | 區域網路 / 廣域網路 | [1](01-basics.md) |
| latency（延遲） | 資料從一端到另一端的時間 | [1](01-basics.md) |
| leaf-spine | 每個機櫃的 leaf 都連到所有 spine 的資料中心架構 | [15](15-network-operations.md) |
| lease（租期） | DHCP 發出位址的使用期限 | [3](03-ip-addressing.md) |
| link-local | 只在本地網路有效的位址，`169.254` 通常代表 DHCP 失敗 | [3](03-ip-addressing.md) |
| listen（監聽） | 程式在某個位址和 port 上等待連線 | [3](03-ip-addressing.md) |
| load balancer（負載平衡器） | 把流量分給多台伺服器的設備 | [10](10-proxy-load-balancing.md) |
| log（日誌） | 程式執行時寫下的紀錄 | [5](05-transport.md) |
| long polling / polling | 等到有新資料才回 / 定期詢問 | [9](09-http.md) |
| longest prefix match | 路由表選前綴最長、最具體的路線 | [4](04-routing.md) |
| loopback | 指向自己的位址，`127.0.0.1`、`::1`、`localhost` | [3](03-ip-addressing.md) |
| MAC 位址 | 網路介面的硬體編號，只在本地一跳內有效 | [2](02-local-network.md) |
| managed access | 雲端提供、不必開 port 的私有主機登入方式 | [12](12-cloud.md) |
| metadata 服務 | 雲端主機查詢自身資訊與暫時憑證的內部服務 | [3](03-ip-addressing.md) |
| method（方法） | HTTP 請求的動作，例如 GET、POST | [9](09-http.md) |
| metric | 前綴長度相同時比較路線優劣的數字 | [4](04-routing.md) |
| modem / ONT | 把 ISP 線路訊號轉成網路訊號的設備 | [2](02-local-network.md) |
| MSS / MSS clamping | TCP 一次能裝的資料量 / 由路徑設備調小它 | [5](05-transport.md) |
| MTR | 持續測試每一站掉包和延遲的工具 | [4](04-routing.md) |
| mTLS | client 也出示憑證的雙向 TLS | [8](08-tls-https.md) |
| MTU | 一個封包最大能多大，通常 1500 bytes | [1](01-basics.md) |
| MTU 黑洞 | ICMP 被擋導致大封包一直被丟、沒有錯誤 | [5](05-transport.md) |
| multicast（群播） | 只發給訂閱某群組的裝置 | [2](02-local-network.md) |
| multiplexing（多工） | 一條連線同時處理多個請求 | [9](09-http.md) |
| MX 紀錄 | 網域的收信伺服器 | [7](07-dns-and-time.md) |
| namespace | Kubernetes 中把資源分組的方式 | [13](13-containers.md) |
| NAT / NAPT | 改寫封包位址 / 同時改寫位址和 port 讓多台共用 | [6](06-nat.md) |
| NAT gateway | 雲端提供的 NAT，讓私有主機往外連 | [6](06-nat.md) |
| negative caching（否定快取） | 「查不到」的結果也被快取 | [7](07-dns-and-time.md) |
| neighbor discovery | IPv6 取代 ARP 的機制 | [3](03-ip-addressing.md) |
| network ACL | 常見的雲端子網路層防火牆，常為 stateless | [12](12-cloud.md) |
| network interface（網路介面） | 裝置上負責連網的硬體 | [2](02-local-network.md) |
| NetworkPolicy | Kubernetes 中限制 pod 互連的規則 | [13](13-containers.md) |
| node（節點） | Kubernetes 叢集中的每台主機 | [13](13-containers.md) |
| NodePort、LoadBalancer | Kubernetes 讓外部流量進入的兩種 Service 類型 | [13](13-containers.md) |
| NS 紀錄 | 指定網域交給哪些 DNS 伺服器管理 | [7](07-dns-and-time.md) |
| NTP | 透過網路校正時鐘的協定 | [7](07-dns-and-time.md) |
| NXDOMAIN、SERVFAIL、NOERROR | `dig` 的狀態：名稱不存在、拿不到答案、正常 | [7](07-dns-and-time.md) |

## O–S

| 名詞 | 白話解釋 | 課 |
| --- | --- | --- |
| origin（CORS） | scheme、主機名稱、port 的組合 | [9](09-http.md) |
| origin（CDN 源站） | 你自己真正的伺服器 | [10](10-proxy-load-balancing.md) |
| origin shielding | 讓 CDN 節點先向中間層拿資料，減少回源 | [10](10-proxy-load-balancing.md) |
| OSI 模型 | 把網路分成七層的模型，L2、L3 等名稱的來源 | [1](01-basics.md) |
| OSPF | 企業內部常用的路由協定，以 area 劃分 | [15](15-network-operations.md) |
| overlay / underlay | 建立在實體網路上的虛擬網路 / 底下的實體網路 | [15](15-network-operations.md) |
| oversubscription（超額配置） | 下方總頻寬大於上行頻寬 | [15](15-network-operations.md) |
| P99 | 最慢的 1% 請求的耗時 | [14](14-system-design.md) |
| packet（封包） | 網路傳送資料的基本單位 | [1](01-basics.md) |
| packet capture（抓包） | 記錄經過網路介面的封包 | [16](16-troubleshooting.md) |
| packet loss（掉包） | 封包在路上遺失，TCP 上通常表現為變慢 | [1](01-basics.md) |
| payload（酬載） | 封包裡真正要送的內容 | [1](01-basics.md) |
| peering | 兩個網路直接互換流量；雲端中指兩個 VPC 直接相連 | [4](04-routing.md) |
| pod | Kubernetes 最小執行單位，有自己的 IP | [13](13-containers.md) |
| port（連接埠） | 區分交給哪支程式的號碼 0–65535；第 2 課指 switch 實體插孔 | [5](05-transport.md) |
| port forwarding | 路由器把外部某 port 轉給內部裝置 | [6](06-nat.md) |
| port mirroring（SPAN） | 把某插孔流量複製給抓包機器 | [15](15-network-operations.md) |
| preflight（預檢請求） | 瀏覽器先用 OPTIONS 詢問是否允許 | [9](09-http.md) |
| prefix length（前綴長度） | CIDR 斜線後的數字 | [3](03-ip-addressing.md) |
| private / public address | 私有位址 / 公開位址 | [3](03-ip-addressing.md) |
| private / public subnet | 透過 NAT 往外 / 有通往 internet gateway 的路由 | [12](12-cloud.md) |
| private CA | 公司內部自己的 CA | [8](08-tls-https.md) |
| private DNS | 讓雲端服務名稱在 VPC 內解析成私有端點的設定 | [12](12-cloud.md) |
| private endpoint | 子網路內直通雲端服務的私有位址 | [12](12-cloud.md) |
| process（行程） | 正在執行中的程式 | [5](05-transport.md) |
| protocol（協定） | 大家約定好的溝通規則 | [1](01-basics.md) |
| proxy（代理） | 替別人轉送請求的中間程式 | [10](10-proxy-load-balancing.md) |
| PROXY protocol | L4 負載平衡器告訴後端原始 client 位址的協定 | [10](10-proxy-load-balancing.md) |
| PTR 紀錄 | 用 IP 位址反查名稱 | [7](07-dns-and-time.md) |
| public key / private key（公鑰 / 私鑰） | 可公開的金鑰 / 只有自己保管的金鑰 | [8](08-tls-https.md) |
| query string | 網址中 `?` 後面的部分，會被寫進日誌 | [9](09-http.md) |
| QUIC | 建立在 UDP 上、可靠且加密的傳輸協定 | [5](05-transport.md) |
| rate limiting（限流） | 限制一段時間內的請求數 | [6](06-nat.md) |
| receive window（接收視窗） | 接收端告訴傳送端還能收多少 | [5](05-transport.md) |
| reconnect storm（重連風暴） | 大量 client 同時重連壓垮伺服器 | [14](14-system-design.md) |
| recursive resolver | 替你跑完整個 DNS 查詢的伺服器 | [7](07-dns-and-time.md) |
| region / zone | 地理區域 / 區域內有獨立電力的資料中心 | [12](12-cloud.md) |
| registrar（網域註冊商） | 讓你購買網域的公司 | [7](07-dns-and-time.md) |
| replay（重送攻擊） | 把錄下的請求原封不動再送一次 | [8](08-tls-https.md) |
| replication（複寫） | 把資料保存在多個地方，分同步和非同步 | [14](14-system-design.md) |
| request / response | 請求 / 回應 | [1](01-basics.md) |
| request ID | 每個請求的唯一編號，跨系統追蹤用 | [9](09-http.md) |
| retry budget（重試預算） | 重試總量的上限 | [14](14-system-design.md) |
| reverse path filtering | Linux 丟掉從不該來的方向進來的封包 | [4](04-routing.md) |
| RFC | 網際網路的技術標準文件 | [3](03-ip-addressing.md) |
| root / TLD | DNS 最上層 / 最右邊那一段，例如 `.com` | [7](07-dns-and-time.md) |
| root certificate / trust store | 根憑證 / 系統信任的根憑證清單 | [8](08-tls-https.md) |
| round robin、least connections | 輪流分配 / 給連線最少的那台 | [10](10-proxy-load-balancing.md) |
| router（路由器） | 連接不同網路、決定下一站的設備 | [2](02-local-network.md) |
| routing table（路由表） | 記錄要去哪個網段該交給誰的表 | [4](04-routing.md) |
| RPKI | 驗證位址宣告者是否合法的機制 | [4](04-routing.md) |
| RST | TCP 的「立刻中斷」標記，`connection reset by peer` | [5](05-transport.md) |
| RTT | 送出訊息到收到回覆的往返時間 | [1](01-basics.md) |
| safe（安全方法） | 不要求伺服器改變資料的 HTTP 請求 | [9](09-http.md) |
| SAN | 憑證中列出適用名稱的欄位 | [8](08-tls-https.md) |
| scrubbing（流量清洗） | 過濾攻擊流量，只轉送正常流量 | [14](14-system-design.md) |
| security group | 常見的雲端機器層防火牆，stateful | [12](12-cloud.md) |
| segment（區段） | TCP 傳送資料的單位 | [5](05-transport.md) |
| segmentation（網路分段） | 把網路切成區域，只開放必要路徑 | [11](11-firewall-vpn.md) |
| sequence number（序號） | TCP 替每段資料編的號碼 | [5](05-transport.md) |
| server（伺服器） | 接收請求並回應的一方 | [1](01-basics.md) |
| Service（Kubernetes） | 替一組 pod 提供固定位址和名稱 | [13](13-containers.md) |
| service discovery（服務發現） | 找出服務目前在哪些位址的方法 | [14](14-system-design.md) |
| service mesh / sidecar | 在每個服務旁加代理統一處理通訊 / 跑在主程式旁的輔助程式 | [14](14-system-design.md) |
| session | 伺服器為一個使用者保存的狀態 | [10](10-proxy-load-balancing.md) |
| session resumption | 重新連線時沿用上次的 TLS 協商結果 | [8](08-tls-https.md) |
| SLAAC | IPv6 裝置自己組出位址的方法 | [3](03-ip-addressing.md) |
| slew | 慢慢調整時鐘而不是一次跳過去 | [7](07-dns-and-time.md) |
| slow start（慢啟動） | 新 TCP 連線從少量資料開始逐步加快 | [5](05-transport.md) |
| SNAT | 改寫來源位址讓內部主機往外連 | [6](06-nat.md) |
| SNI | TLS 連線時告知要連的網站名稱，通常未加密 | [8](08-tls-https.md) |
| SNMP、trap | 監控系統輪詢設備的協定 / 設備主動告警 | [15](15-network-operations.md) |
| SOA 紀錄 | 網域的管理資訊，決定否定快取時間 | [7](07-dns-and-time.md) |
| socket | 程式收發網路資料的插座，由位址和 port 組成 | [5](05-transport.md) |
| spanning tree | switch 自動停用多餘線路避免迴圈 | [2](02-local-network.md) |
| split horizon DNS | 內外部查同一名稱得到不同答案 | [7](07-dns-and-time.md) |
| split tunnel / full tunnel | 只有公司流量走 VPN / 全部走 VPN | [11](11-firewall-vpn.md) |
| spoof（偽造） | 假冒別人的身分或位址 | [3](03-ip-addressing.md) |
| SSE | 伺服器透過開著的連線持續推資料給瀏覽器 | [9](09-http.md) |
| SSH | 遠端登入其他電腦的服務，port 22 | [5](05-transport.md) |
| SSRF | 誘騙伺服器替攻擊者連某個網址的攻擊 | [3](03-ip-addressing.md) |
| stateful / stateless | 會記住連線狀態 / 每個封包獨立判斷 | [11](11-firewall-vpn.md) |
| status code（狀態碼） | HTTP 回應開頭的三位數字 | [9](09-http.md) |
| sticky session | 同一使用者固定分到同一台伺服器 | [10](10-proxy-load-balancing.md) |
| stream（串流） | 一條連線中的一條獨立資料流 | [5](05-transport.md) |
| streaming telemetry | 設備每幾秒主動推送狀態 | [15](15-network-operations.md) |
| STUN | 告訴你從外面看自己公開位址和 port 的伺服器 | [6](06-nat.md) |
| subnet（子網路） | 一段連續位址範圍，內部可直接互送 | [3](03-ip-addressing.md) |
| subnet mask（子網路遮罩） | 網段大小的另一種寫法，`255.255.255.0` 等於 `/24` | [3](03-ip-addressing.md) |
| switch（交換器） | 連接同一區域網路裝置、依 MAC 轉送的設備 | [2](02-local-network.md) |
| symmetric NAT | 每個目的地換一個外部 port，會讓打洞失敗 | [6](06-nat.md) |
| SYN、SYN-ACK | TCP 建立連線的前兩步 | [5](05-transport.md) |
| SYN cookies | 交握完成前不必保存狀態的防禦技巧 | [14](14-system-design.md) |
| syslog | 系統日誌的格式和傳送協定 | [15](15-network-operations.md) |

## T–Z

| 名詞 | 白話解釋 | 課 |
| --- | --- | --- |
| targetPort | Service 轉給 pod 時使用的 port，要等於程式監聽的 port | [13](13-containers.md) |
| TCP | 提供有序、不缺漏資料流的傳輸協定 | [5](05-transport.md) |
| TCP/IP 模型 | Link、Internet、Transport、Application 四層模型 | [1](01-basics.md) |
| tcpdump | 記錄並顯示封包的指令工具 | [4](04-routing.md) |
| three-way handshake（三向交握） | SYN、SYN-ACK、ACK 建立 TCP 連線 | [5](05-transport.md) |
| throughput（實際傳輸量） | 每秒實際傳過去的資料量 | [1](01-basics.md) |
| TIME_WAIT | 先關閉的一方停留約一分鐘的狀態，大量出現通常正常 | [5](05-transport.md) |
| timeout（逾時） | 等太久沒回應就放棄，不代表對方沒處理 | [4](04-routing.md) |
| TLS | 替連線加密並驗證身分的協定 | [8](08-tls-https.md) |
| TLS termination（TLS 終止） | TLS 在某個設備解密，之後不再加密 | [8](08-tls-https.md) |
| token（權杖） | 代表身分或權限的字串 | [9](09-http.md) |
| traceroute | 列出封包沿路經過哪些 router 的工具 | [4](04-routing.md) |
| transit / transit gateway | 付費轉送服務 / 雲端中連接多個 VPC 的中心點 | [4](04-routing.md) |
| trunk | switch 之間承載多個 VLAN 的連線 | [15](15-network-operations.md) |
| TTFB | 送出請求到收到第一個 byte 的時間 | [16](16-troubleshooting.md) |
| TTL（封包） | 每過一台 router 減 1，歸零就丟棄 | [4](04-routing.md) |
| TTL（DNS） | 答案可以被快取幾秒 | [7](07-dns-and-time.md) |
| tunnel（通道） | 把封包再包一層送到另一端 | [5](05-transport.md) |
| TURN | 打洞失敗時替雙方轉送資料的中繼伺服器 | [6](06-nat.md) |
| TXT 紀錄 | 任意文字，常用於 SPF 和網域驗證 | [7](07-dns-and-time.md) |
| UDP | 不保證送達和順序、但保留訊息邊界的傳輸協定 | [5](05-transport.md) |
| UFW | Ubuntu 的簡易防火牆工具，Docker 發布的 port 會繞過它 | [11](11-firewall-vpn.md) |
| UPnP | 讓裝置自動要求路由器開 port forwarding | [6](06-nat.md) |
| UTC | 全世界共用的標準時間 | [7](07-dns-and-time.md) |
| VLAN | 用設定把一台 switch 切成多個網路 | [15](15-network-operations.md) |
| VM（虛擬機器） | 用軟體模擬出的電腦 | [2](02-local-network.md) |
| VPC | 在雲端用軟體建出的私有網路 | [12](12-cloud.md) |
| VPN | 透過加密通道連回私有網路的技術 | [11](11-firewall-vpn.md) |
| VXLAN | 把 Ethernet frame 包進 UDP 4789 的 overlay 技術 | [15](15-network-operations.md) |
| WAF | 讀懂 HTTP 內容、擋攻擊請求的防火牆 | [11](11-firewall-vpn.md) |
| WebRTC | 瀏覽器內建的即時影音通訊技術 | [6](06-nat.md) |
| WebSocket | 一條雙向即時通訊的連線 | [9](09-http.md) |
| wildcard certificate（萬用字元憑證） | `*.example.org`，只涵蓋一層子名稱 | [8](08-tls-https.md) |
| WireGuard、IPsec、OpenVPN | 常見的 VPN 協定 | [11](11-firewall-vpn.md) |
| X-Forwarded-For | proxy 記錄原始 client 位址的 header，從右往左讀 | [10](10-proxy-load-balancing.md) |
| X-Forwarded-Proto | proxy 告知原始請求是 HTTP 還是 HTTPS 的 header | [10](10-proxy-load-balancing.md) |
| zero trust（零信任） | 網路位置不代表可信，每個請求都要證明身分 | [11](11-firewall-vpn.md) |
| zone（安全分區） | 網路分段後的每一個區域 | [11](11-firewall-vpn.md) |

## 中文名詞

| 名詞 | 白話解釋 | 課 |
| --- | --- | --- |
| 二進位 | 只用 0 和 1 寫數字的方式 | [3](03-ip-addressing.md) |
| 十六進位 | 用 0–9 和 a–f 共 16 個符號寫數字的方式 | [2](02-local-network.md) |
| 下一跳 | 封包接下來要交給的設備 | [4](04-routing.md) |
| 回程 | 回應從 server 回到 client 的那一趟路由 | [4](04-routing.md) |
| 批次送出 | 累積一些資料再一起送，減少 header 開銷 | [1](01-basics.md) |
| 終端機 | 輸入文字指令的視窗 | [README](README.md) |
| 環境變數 | 作業系統提供給程式讀取的設定值 | [10](10-proxy-load-balancing.md) |
| 降級 | 過載時暫停次要功能、保住核心 | [14](14-system-design.md) |
