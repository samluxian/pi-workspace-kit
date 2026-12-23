# 第 15 課：網路維運

[目錄](README.md) ｜ 上一課：[系統設計](14-system-design.md) ｜ 下一課：[排錯流程](16-troubleshooting.md)

## 學完這節你能

- 說明 VLAN 怎麼把一台 switch 分成多個網路，以及設錯時的症狀。
- 寫出一張網路團隊能直接處理的問題回報。
- 描述資料中心常見的 leaf-spine 架構，以及「同一個呼叫很慢、重試卻很快」的原因。
- 說明雲端 overlay 為什麼讓 MTU 變小。
- 列出網路監控的資料來源，並用 baseline 設定告警。

## 開始前

請先讀完[第 14 課](14-system-design.md)，本課會用到 switch、broadcast、router、BGP、`169.254` 位址、port、MTU、UDP、flow log、時鐘同步。

## 本節新名詞

- **VLAN（Virtual LAN，虛擬區域網路）**：用設定把一台實體 switch 切成好幾個互相隔離的網路。
- **access port（存取埠）**：只屬於一個 VLAN、接一般裝置的 switch 插孔。
- **trunk（主幹）**：switch 之間同時承載多個 VLAN 流量的連線。
- **802.1Q tag**：在 frame 上加一個小標籤，寫明它屬於哪個 VLAN。802.1Q 是這個標準的編號。
- **native VLAN（原生 VLAN）**：trunk 上不加標籤的那個 VLAN。
- **L3 switch（三層交換器）**：同時具備 router 功能的 switch，可以在 VLAN 之間轉送。
- **OSPF（Open Shortest Path First）**：企業內部常用的路由協定，router 之間自動交換路線並算出最短路徑。
- **area（區域）**：OSPF 把網路分成的區塊，area 0 是骨幹，其他 area 都要接到它。
- **ticket（工單）**：向其他團隊提出問題或需求的紀錄。
- **rack（機櫃）**：資料中心裡放伺服器的鐵架，一個機櫃放好幾十台。
- **leaf switch（葉交換器）**：每個機櫃頂端的 switch，連接該機櫃內的伺服器。
- **spine switch（脊交換器）**：連接所有 leaf 的核心 switch。
- **ECMP（Equal-Cost Multi-Path，等價多路徑）**：有好幾條一樣好的路線時，把流量分散到這些路線上。
- **flow（流）**：同一條連線的所有封包。
- **flow hash**：用連線的位址和 port 算出一個數字，決定這條連線走哪一條路。
- **oversubscription（超額配置）**：下方伺服器的總頻寬大於往上的頻寬，賭大家不會同時全速傳輸。
- **overlay（疊加網路）**：在實體網路之上，用封裝建立的虛擬網路。
- **underlay（底層網路）**：overlay 底下真正的實體網路。
- **VXLAN（Virtual Extensible LAN）**：一種 overlay 技術，把整個 Ethernet frame 包進 UDP 封包。
- **介面計數器（interface counter）**：網路介面累計收發了多少資料、多少錯誤的數字。
- **SNMP（Simple Network Management Protocol）**：監控系統定期向網路設備查詢狀態的協定。
- **trap**：設備主動發出的 SNMP 告警。
- **streaming telemetry（串流遙測）**：設備每隔幾秒主動推送狀態數據。
- **syslog**：網路設備和 Linux 常用的系統日誌格式和傳送協定。
- **NetFlow、IPFIX、sFlow**：記錄「誰和誰通訊、傳了多少」的流量紀錄格式。
- **port mirroring（連接埠鏡像）**：讓 switch 把某個插孔的流量複製一份給另一個插孔，供抓包分析。Cisco 稱為 SPAN。
- **baseline（基準線）**：系統平常的正常數值，用來判斷現在是否異常。

## 概念

### VLAN：一台 switch 切成多個網路

公司可能想讓財務部、訪客、印表機各自在不同的網路，但不想買好幾台 switch。VLAN 用設定就能把一台 switch 切成好幾個互相隔離的網路。

- **access port**：一個插孔屬於一個 VLAN，接一台一般裝置。裝置本身不知道自己在哪個 VLAN。
- **trunk**：switch 之間的連線同時承載多個 VLAN。每個 frame 用 802.1Q tag 標明屬於哪個 VLAN，最多可以有約 4,000 個 VLAN。trunk 兩端設定的 native VLAN 必須一致，否則流量會跑錯網路。

比喻：一棟大樓的同一層，用隔板分成好幾家公司。走廊（trunk）共用，但每個人身上掛著識別證（tag），只能進自己公司的門。

VLAN 之間是不同的網路，要互通必須經過 router 或 L3 switch，所以 VLAN 之間的存取規則就設在那裡。

### 路由協定

- **企業內部**常用 OSPF，以 area 劃分，area 0 是骨幹。
- **組織之間**用 BGP（第 4 課），大型資料中心內部也常用 BGP。

### 寫一張好的網路問題回報

典型症狀：新機器的網路燈有亮，卻連不到任何東西，拿到的位址不對或是 `169.254`。很可能是 switch 插孔被設在錯誤的 VLAN，所以 DHCP 請求送到了別的網路。

給網路團隊的 ticket 要寫：

- 機器名稱，以及接在哪個 switch 插孔（如果知道）。
- 拿到的位址和預期的位址。
- 如果是跨網路的問題：來源位址、目的位址和 port。

有這些資訊，網路團隊不用再來回問你，可以直接查。

### 資料中心的 leaf-spine 架構

大型資料中心常用 leaf-spine：

```
   spine1     spine2     spine3
   /  |  \    /  |  \    /  |  \
leaf1  leaf2  leaf3  ...（每個 leaf 都連到每個 spine）
  |      |      |
機櫃1   機櫃2   機櫃3
```

每個 leaf 都連到所有 spine，所以任兩個機櫃之間的路徑長度都相同（leaf → spine → leaf），效能可以預測。

**ECMP** 把流量分散到多條路徑，但它依 flow hash 決定，**同一條連線的所有封包永遠走同一條路**（避免順序亂掉）。這帶來兩個結果：

- 單一個大傳輸只能用到一條路徑，無法用滿整體容量。
- **同一個呼叫很慢，重試卻很快**：可能是其中某一條鏈路有問題。重試時建立了新連線，換了一個來源 port，hash 出來的結果不同，剛好走到另一條正常的路徑。這個現象要寫進 ticket，對網路團隊是很重要的線索。

**oversubscription**：例如一個 leaf 下面的伺服器總共有 1,200 Gbps，但往 spine 的上行只有 400 Gbps，比例是 3:1。平常大家不會同時滿載，所以沒問題；但若真的同時大量傳輸，就會塞車。

### overlay 與 MTU

雲端業者讓很多客戶共用同一套實體網路，而且每個客戶都可以使用相同的私有位址（例如大家都用 `10.0.0.0/16`）。做法是 overlay：在實體網路上建立虛擬網路。

**VXLAN** 是常見的 overlay 技術：把整個 Ethernet frame 包進一個 UDP 封包（port 4789），外層用實體網路的位址傳送。它用 24 bit 的 ID 區分不同的虛擬網路，約可支援 1,600 萬個。

封裝的代價是多出約 50 bytes 的 header（在 IPv4 上）。所以：

- 內層的 MTU 要降到約 1450，或者
- 把底層（underlay）的 MTU 調大到約 9000（稱為 jumbo frame）。

**看到 MTU 小於 1500，多半表示有 overlay 或 tunnel 存在**。這也是第 5 課「MTU 黑洞」常發生在容器和雲端環境的原因。

### 監控的資料來源

| 來源 | 內容 |
| --- | --- |
| 介面計數器 | 收發的 bytes 和封包數、errors（錯誤，多半是線材或插孔有問題）、drops（丟棄，多半是佇列滿了）。這些是**累計值**，要間隔一段時間讀兩次，相減才知道這段時間發生多少 |
| SNMP | 監控系統定期輪詢設備（UDP 161）；設備也可以主動發 trap 告警（UDP 162） |
| streaming telemetry | 設備每幾秒主動推送數據，能抓到 SNMP 輪詢間隔中錯過的短暫尖峰 |
| syslog | 設備的事件日誌（UDP 514，加密版用 TLS 6514）。要送到設備以外的地方保存，並且同步時鐘（第 7 課） |
| flow 紀錄 | NetFlow、IPFIX、sFlow，記錄誰和誰通訊、流量多少，不含內容 |
| port mirroring | 把某個插孔的流量複製給抓包機器分析 |

### 告警要以 baseline 為基準

同樣是 70% 的頻寬使用率：

- 凌晨兩點備份時是 70%：正常。
- 下午兩點平常只有 20%，突然 70%：不正常。

固定門檻（例如「超過 70% 就告警」）會在備份時誤報，又可能漏掉白天的異常。告警應該比較「現在」和「平常這個時段」的差異。

## 動手做

### 實驗 1：讀介面計數器（Linux）

```bash
ip -s link
```

找到你的主要網路介面，看 `RX`（收）和 `TX`（送）底下的 `bytes`、`packets`、`errors`、`dropped`。

等 10 秒再執行一次，把 bytes 相減再除以 10，就是這段時間每秒的平均流量。errors 和 dropped 如果在增加，就值得注意。

macOS 和 Windows：

```bash
netstat -ib                  # macOS
```

```powershell
Get-NetAdapterStatistics     # Windows
```

### 實驗 2：看自己介面的 MTU

```bash
ip link | grep mtu           # Linux
ifconfig | grep mtu          # macOS
```

```powershell
netsh interface ipv4 show subinterfaces     # Windows
```

一般網路介面應該是 1500。如果你有開 VPN 或 Docker，可能會看到比較小的值，那就是 tunnel 或 overlay 的介面。

### 實驗 3：練習寫 ticket

情境：你的新伺服器 `app-07` 接在機櫃 B3 的 switch 第 12 孔，拿到 `169.254.10.5`，預期應該在 `10.20.30.0/24` 網段。寫一張給網路團隊的 ticket。

<details>
<summary>參考寫法</summary>

> 主機 `app-07`（機櫃 B3，switch port 12）開機後只拿到 `169.254.10.5`，預期應在 `10.20.30.0/24`（VLAN 名稱或編號若知道請填）。連結燈正常亮。懷疑 port 12 的 VLAN 設定錯誤，請協助確認。
</details>

## 常見誤解

- **「燈亮了，網路設定就沒問題。」** 燈亮只代表實體連線正常，VLAN 設錯時一樣拿不到正確位址。
- **「資料中心有好幾條路，我的大檔案傳輸會用滿全部。」** ECMP 讓單一連線固定在一條路徑。
- **「重試成功了，問題就解決了。」** 可能是某條鏈路壞了，重試只是剛好避開。
- **「介面計數器的數字就是現在的流量。」** 那是累計值，要相減。

## 自我檢測

<details>
<summary>1. 兩個不同 VLAN 的電腦要互通，需要經過什麼設備？</summary>

router 或 L3 switch。VLAN 之間的存取規則也設在那裡。
</details>

<details>
<summary>2. 某個服務呼叫偶爾很慢，但每次重試都馬上成功，在 leaf-spine 架構中可能的原因是？</summary>

ECMP 下的某一條鏈路有問題。重試換了來源 port，hash 到另一條正常路徑。要在 ticket 中寫明這個現象。
</details>

<details>
<summary>3. 為什麼雲端主機的網路介面 MTU 常常是 1460 或更小？</summary>

雲端用 overlay 封裝，外層 header 佔用了空間，內層可用的 MTU 就變小。
</details>

<details>
<summary>4. 為什麼 SNMP 輪詢可能漏掉流量尖峰，而 streaming telemetry 比較不會？</summary>

SNMP 輪詢間隔較長，短暫尖峰會被平均掉；streaming telemetry 每幾秒推送一次，解析度高。
</details>

## 重點

- VLAN 把一台 switch 切成多個網路，跨 VLAN 要經過 router；新機器拿到錯誤位址常是 VLAN 設錯。
- ticket 要寫機器、插孔、實際和預期位址、來源目的和 port。
- leaf-spine 的 ECMP 讓單一連線固定一條路徑；「慢但重試就好」可能是某條鏈路壞了。
- overlay 讓 MTU 變小，看到小於 1500 的 MTU 就表示有封裝。
- 監控計數器要取差值，告警以 baseline 為準。
