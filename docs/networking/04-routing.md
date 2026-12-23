# 第 4 課：路由

[目錄](README.md) ｜ 上一課：[IP 位址與子網路](03-ip-addressing.md) ｜ 下一課：[傳輸層](05-transport.md)

## 學完這節你能

- 說明 router 怎麼決定封包的下一站，以及路由表怎麼挑選路線。
- 解釋為什麼「回程」也可能出問題。
- 大致描述網際網路上不同公司的網路怎麼互相連接。
- 正確解讀 `ping` 和 `traceroute` 的結果，不被假警報誤導。

## 開始前

請先讀完[第 3 課](03-ip-addressing.md)，本課會用到 IP 位址、CIDR、gateway、ICMP。

## 本節新名詞

- **路由（routing）**：決定封包要走哪條路的過程。
- **下一跳（next hop）**：封包接下來要交給的那台設備。
- **TTL（Time To Live，存活時間）**：封包 header 裡的一個數字，每經過一台 router 就減 1，減到 0 時封包會被丟掉。
- **路由迴圈（routing loop）**：設定錯誤造成封包在幾台 router 之間繞圈圈。
- **路由表（routing table）**：router 或電腦內的一張表，記錄「要去哪個網段，該交給誰」。
- **longest prefix match（最長前綴比對）**：路由表的挑選規則，範圍越具體（前綴越長）的路線越優先。
- **metric（成本值）**：範圍一樣具體時，用來比較哪條路線比較好的數字，越小越優先。
- **VPN（Virtual Private Network，虛擬私人網路）**：在網際網路上建立加密通道連回公司網路的技術，第 11 課會介紹。
- **control plane（控制平面）**：負責「學習和計算路線」的部分。
- **data plane（資料平面）**：負責「依照路由表實際轉送封包」的部分。
- **timeout（逾時）**：等了一段時間都沒有回應，就放棄。
- **tcpdump**：可以把經過網路介面的封包記錄下來觀察的工具，第 16 課會教。
- **非對稱路由（asymmetric routing）**：去程和回程走不同的路。
- **stateful 防火牆（有狀態防火牆）**：會記住「誰和誰建立了連線」的防火牆，第 11 課會介紹。
- **reverse path filtering（反向路徑過濾）**：Linux 的一種防護，如果封包從「不該來的方向」進來，就丟掉。
- **AS（Autonomous System，自治系統）**：由一個組織管理的一整個網路，例如一家 ISP、一家大型雲端公司。
- **BGP（Border Gateway Protocol，邊界閘道協定）**：各個 AS 之間互相告知「我能送達哪些位址」的協定，是網際網路的「路線交換系統」。
- **transit（轉送服務）**：付錢請大型網路業者幫你把流量送到網際網路的其他地方。
- **peering（對等互連）**：兩個網路直接互相交換流量，通常不收費。
- **RPKI（Resource Public Key Infrastructure）**：讓大家可以驗證「這段位址真的屬於宣告它的那個 AS」的機制。
- **ICMP echo**：`ping` 送出的「你在嗎？」請求，對方回 echo reply（「我在」）。
- **作業系統（operating system）**：Windows、macOS、Linux 這類管理整台電腦的基礎軟體。
- **traceroute**：列出封包沿路經過哪些 router 的工具。
- **MTR**：結合 ping 和 traceroute，持續測試每一站的工具。

## 概念

### router 只決定下一站

router 不知道完整的路線，它只負責決定「下一個交給誰」。就像問路時，每個路口的人只告訴你「往左走到下一個路口」，一站一站接力，最後就到了。

封包經過每一台 router 時：

- 外層的 MAC 位址會換新（第 2 課），因為每一段都是新的區域網路。
- IP 位址**不變**，起點和終點始終一樣。例外是第 6 課的 NAT，它會改寫位址。
- TTL 減 1。歸零時，封包被丟掉，router 會回一個 `time exceeded`（時間超過）的訊息給寄件者。這可以防止封包因為設定錯誤而永遠繞圈。

### 路由表怎麼挑路

路由表的每一筆紀錄都像「要去 `10.0.0.0/8`，交給 `192.168.1.1`」。目的地可能同時符合好幾筆，這時採用 **longest prefix match**：前綴最長（範圍最小、最具體）的那筆勝出，跟它在表中排第幾無關。

比喻：寄信到「台北市信義區市府路 1 號」，如果有一條規則寫「台北市交給 A」，另一條寫「台北市信義區交給 B」，後者比較具體，所以交給 B。

一些補充：

- `default` 路由等於 `0.0.0.0/0`，範圍是全部，所以它是最不具體的，只有在其他路線都不符合時才會用到。就是第 3 課的 default gateway。
- 前綴長度一樣時，比較 metric，小的優先。
- VPN 軟體常會加入兩條 `/1` 的路由（`0.0.0.0/1` 和 `128.0.0.0/1`），兩條合起來涵蓋全部位址，又比 `/0` 具體，因此可以蓋過原本的 default，讓所有流量都走 VPN。

### control plane 和 data plane

router 的工作分兩部分：

- **control plane** 負責和其他 router 交換資訊、計算出路由表。像是規劃路線的導航系統。
- **data plane** 負責根據路由表，實際把每個封包轉送出去。像是照著導航開車的司機。

control plane 壞掉時，data plane 還能照舊表繼續轉送一陣子，所以問題可能不會馬上出現。

### 回程也需要路

一次網路對話是雙向的：請求要送得過去，回應也要回得來。回程是另一趟獨立的路由。

如果請求送到了，但回應回不來，client 看到的是 timeout，和被防火牆擋掉時**一模一樣**。所以遇到 timeout 時，要在 server 那端確認回應往哪裡送（詳見「動手做」）。

去程和回程走不同路，叫非對稱路由。這在網際網路上很正常，但有兩種設備會因此丟掉封包：

- stateful 防火牆：它只看到回程、沒看到去程，會認為這個封包來路不明。
- Linux 嚴格的 reverse path filtering：封包從「回程不會走的那個介面」進來，就被當成可疑而丟掉。

### 網際網路是很多 AS 用 BGP 連起來的

網際網路由許多 AS 組成，每個 AS 是一個組織管理的網路。AS 之間用 BGP 互相宣告：「這些位址交給我，我送得到。」每個 AS 根據收到的宣告決定流量要往哪裡送。

AS 之間的商業關係主要有兩種：

- **transit**：小網路付錢給大網路，請它幫忙送到整個網際網路。
- **peering**：兩個網路直接互換彼此的流量，通常不收費。

BGP 很大程度建立在互相信任上，出錯時影響很大。真實案例：2008 年，巴基斯坦一家 ISP 宣告了 YouTube 的一段 `/24` 位址。這比 YouTube 自己宣告的 `/22` 更具體，依照 longest prefix match，全世界很多網路都把 YouTube 的流量送給了那家 ISP，YouTube 因此中斷約兩小時。

RPKI 可以驗證「這段位址的宣告者是否合法」，但無法驗證整條路徑上的每一站。

### 讀懂 ping

`ping` 送出 ICMP echo，等對方回答。解讀時要小心：

- **ping 成功**只代表對方的作業系統有回應。網站程式就算當掉了，ping 照樣會通。
- **ping 失敗**也不代表主機掛了。很多雲端環境預設會擋掉 ICMP。
- 錯誤訊息的意義：
  - `destination host unreachable`：路徑或目標裝置有問題。
  - `name or service not known`：DNS 失敗，網址根本沒有換成位址，所以**一個封包都沒送出去**。

### 讀懂 traceroute

traceroute 利用 TTL 的特性：先送 TTL=1 的封包，第一台 router 把它丟掉並回報 `time exceeded`，就知道了第一站是誰；再送 TTL=2，得知第二站……依此類推，列出整條路。

解讀規則：

- **中間某站出現 `* * *`，但後面幾站有回應**：那台 router 只是不回應測試，封包其實有通過，不用擔心。
- **延遲在某一站跳升，而且之後每一站都維持高延遲**：那一段真的變慢了。
- **只有某一站延遲暴增，下一站又恢復正常**：那台 router 把回應測試放在很低的優先順序（它很忙，懶得理你），不是真的慢。
- **從某一站開始到最後全都是 `*`**：這才值得深究。可以改用 `traceroute -T -p 443`，用網站常用的 TCP 方式測試，避開擋 ICMP 或 UDP 的設備。
- traceroute 只看得到**去程**，看不到回程。

MTR 會重複執行測試，列出每一站的掉包率和延遲，解讀方式一樣：只看「從某站開始一路持續」的問題。

## 動手做

### 實驗 1：看路由表

Linux：

```bash
ip route
ip route get 1.1.1.1     # 問電腦：去 1.1.1.1 實際會走哪一條？
```

macOS：

```bash
netstat -rn
route get 1.1.1.1
```

Windows：

```powershell
route print
```

注意看 `default`（Windows 是 `0.0.0.0`）那一行指向哪個位址，那就是你的 gateway。`ip route get` 會顯示實際選中的路線和要從哪個介面送出。

### 實驗 2：追蹤路徑

```bash
traceroute example.com     # Linux、macOS（有些 Linux 需要先安裝）
tracert example.com        # Windows
```

預期會看到一行一行編號的 router，每行有三個時間（各測三次）。試著用上面的規則判斷：有沒有出現 `*`？延遲在哪裡開始跳升，之後有沒有維持？

### 實驗 3：分辨 DNS 失敗和連線失敗

```bash
ping this-name-does-not-exist.example
```

你會看到類似 `Name or service not known` 或「找不到主機」的訊息。這代表名稱查不到，封包根本沒送出去，和「送出去但沒回應」是完全不同的問題。

## 常見誤解

- **「ping 得到，所以網站沒壞。」** ping 只測作業系統有沒有回應。
- **「ping 不到，所以主機掛了。」** 可能只是 ICMP 被擋。
- **「traceroute 出現 `* * *` 就是斷線。」** 後面幾站還有回應的話，那只是某台 router 不回測試。
- **「timeout 一定是防火牆擋的。」** 回程沒有路也會造成一模一樣的 timeout。

## 自我檢測

<details>
<summary>1. 路由表有 `10.0.0.0/8 → A` 和 `10.1.0.0/16 → B`，送往 10.1.2.3 會交給誰？</summary>

B。兩條都符合，`/16` 比 `/8` 更具體，longest prefix match 選 B。
</details>

<details>
<summary>2. traceroute 第 5 站顯示 300 ms，第 6 站以後都是 20 ms，代表第 5 站很慢嗎？</summary>

不是。只有單一站暴增、後面恢復，表示那台 router 回應測試的優先順序很低，不影響實際轉送。
</details>

<details>
<summary>3. client 連 server 一直 timeout，server 上用 tcpdump 看得到請求進來。接下來要查什麼？</summary>

查回程：在 server 上用 `ip route get CLIENT_IP` 確認回應往哪送，並用 tcpdump 確認回應有沒有送出去。
</details>

<details>
<summary>4. 為什麼 2008 年巴基斯坦 ISP 的宣告能把 YouTube 的流量引走？</summary>

它宣告的 `/24` 比 YouTube 的 `/22` 更具體，各地 router 依 longest prefix match 選了它，而 BGP 預設信任各方的宣告。
</details>

## 重點

- router 只決定下一站；封包一路上 MAC 會換、IP 不變（NAT 除外）、TTL 遞減。
- 路由表選最具體的路線，`default` 是最後手段。
- 回程是獨立的一趟，回不來時和被防火牆擋一樣會 timeout。
- ping 和 traceroute 的結果要正確解讀，只有「從某站開始一路持續」的異常才算數。
- 連不到時同時問兩件事：請求有沒有到？回應回不回得來？
