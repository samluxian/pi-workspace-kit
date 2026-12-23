# 第 12 課：雲端網路

[目錄](README.md) ｜ 上一課：[防火牆與 VPN](11-firewall-vpn.md) ｜ 下一課：[容器網路](13-containers.md)

## 學完這節你能

- 說明雲端私有網路的基本組成：region、zone、subnet。
- 分辨 public subnet 和 private subnet，以及主機怎麼連到外部。
- 在一開始就規劃好不會衝突的位址範圍。
- 分辨雲端兩種常見防火牆，並用 flow log 判斷問題在哪裡。
- 說明雲端網路之間的幾種互連方式，以及常見的隱藏費用。

## 開始前

請先讀完[第 11 課](11-firewall-vpn.md)，本課會用到 CIDR、私有位址、default route、NAT gateway、stateless、stateful、flow log、DNS。

## 本節新名詞

- **雲端（cloud）**：向業者租用的運算資源，例如 AWS、Google Cloud、Azure。
- **VPC（Virtual Private Cloud，虛擬私有雲）**：在雲端用軟體建出來的私有網路。不同雲端名稱略有差異。
- **region（區域）**：雲端業者在某個地理區域的資料中心群，例如「東京」。
- **zone（可用區）**：region 內一個有獨立電力和網路的資料中心。一個 zone 故障時，其他 zone 不受影響。（和第 11 課安全分區的 zone 不同。）
- **subnet（子網路）**：VPC 內切出來的一段位址範圍，在雲端通常屬於某個 zone。
- **internet gateway（網際網路閘道）**：讓 VPC 能和網際網路互通的雲端元件。
- **public subnet（公開子網路）**：路由表裡有一條通往 internet gateway 的 default route 的子網路。
- **private subnet（私有子網路）**：沒有直接通往網際網路的路由，只能透過 NAT gateway 往外連。
- **映像（image）**：預先準備好的作業系統和軟體副本，用來建立主機或容器。
- **managed access（託管存取）**：雲端業者提供的登入私有主機方式，不需要對外開 port。
- **bastion（跳板機）**：放在公開網段、專門用來轉登入私有主機的機器。
- **peering（對等連線）**：把兩個 VPC 直接連起來，讓它們互相用私有位址溝通。
- **Kubernetes**：管理大量容器的平台，第 13 課會介紹。
- **pod**：Kubernetes 執行容器的最小單位，每個 pod 有自己的 IP 位址。
- **security group（安全群組）**：常見的機器層防火牆名稱，掛在主機的網路介面上。
- **network ACL（Access Control List，存取控制清單）**：常見的子網路層防火牆名稱。
- **遞移性（transitivity）**：A 連 B、B 連 C，A 能不能經過 B 連到 C。
- **transit gateway（中轉閘道）**：讓很多 VPC 都連到一個中心點，彼此透過它互通的元件。
- **hub（中樞）**：上述的中心點。
- **private endpoint（私有端點）**：在你的子網路內建立一個私有位址，直接通往雲端的某個服務（例如物件儲存），不經過網際網路。
- **private DNS（私有 DNS）**：讓雲端服務的名稱在 VPC 內解析成私有端點位址的設定。
- **專線（dedicated connection）**：從辦公室或機房拉一條實體線路直接接到雲端。

## 概念

### 雲端網路的基本結構

在雲端，你不必自己接線，而是用軟體建立網路：

- **VPC** 是你在雲端的私有網路。
- **region** 是一個地理區域，**zone** 是其中有獨立電力的資料中心。
- **subnet** 是 VPC 內的一段位址，通常屬於某個 zone。重要服務的 subnet 要**分散到多個 zone**，一個 zone 故障時服務還能繼續。

很多雲端網路不支援 broadcast（第 2 課），有些依賴 broadcast 的傳統軟體在雲端無法運作。

### public subnet 和 private subnet

不同雲端業者的模型不太一樣，以下以「每個子網路有自己的路由表」這種常見設計為例：

| 類型 | 定義 | 能做什麼 |
| --- | --- | --- |
| public subnet | 路由表有 default route 指向 internet gateway | 主機另外有公開位址、且防火牆放行時，外部才連得到 |
| private subnet | 沒有指向 internet gateway 的路由 | 透過 NAT gateway 往外連（第 6 課），外部連不進來 |
| 資料庫 subnet | 可以完全沒有 default route | 只能和內部溝通 |

注意：public subnet 只是「有路」，主機還需要公開位址和防火牆規則才能被連到。

資料庫需要更新軟體時，使用內部的映像或雲端提供的託管更新服務，**不要臨時加一條 default route**，因為很容易忘記移除。

要登入私有主機時，優先用雲端的 managed access，其次才是 bastion。

使用任何雲端前，先確認它的網路模型是哪一種。

### 位址規劃：一開始就要做

兩個位址範圍重疊的網路**無法直接 peering**，事後要修只能重建，非常痛苦。所以一開始就要規劃：

1. **列出所有可能互相連線的網路**：每個 region 的 VPC、辦公室、VPN 使用者、容器網段。
2. **避開熱門範圍**：`192.168`（家用路由器常用，VPN 使用者在家會衝突）、`172.17`（Docker 預設使用）、`10.0` 和 `10.1`（各種設定畫面的預設值，大家都愛用）。
3. **替 Kubernetes pod 預留大量位址**：在 pod 直接使用 subnet IP 的雲端上，50 台主機各跑 30 個 pod，就要 1,500 個位址。
4. **留下空的區塊**，給未來新增的 zone 和服務。

影片中的範例規劃：

```
region A：10.40.0.0/16
  app 子網路：每個 zone 一個 /20（4,096 個位址）
  data 子網路：/24（256 個）
  public 子網路：/24
region B：10.41.0.0/16（同樣的切法）
```

### 雲端的兩種防火牆

名稱和行為依雲端而異，但概念上常見兩種：

| 類型 | 掛在 | 狀態 | 規則順序 | 常見名稱 |
| --- | --- | --- | --- | --- |
| 機器層 | 主機的網路介面 | stateful | 通常不看順序 | security group |
| 子網路層 | 整個子網路 | 常為 stateless | 依序比對 | network ACL |

好習慣：規則的來源盡量指定「另一個 group」，而不是寫死 IP 位址。例如「允許 app group 連資料庫」，新的 app 主機加入 group 就自動適用。

常見錯誤：

- 測試時把資料庫或 SSH 開放給 `0.0.0.0/0`（全世界），然後忘了關。
- 子網路層規則是 stateless，卻忘了放行回程的 ephemeral port（第 11 課）。

### 用 flow log 判斷問題

雲端的 flow log 通常要**自己開啟**，紀錄會延遲幾分鐘才出現，而且不包含封包內容。判讀方式：

| 看到 | 代表 | 往哪查 |
| --- | --- | --- |
| 完全沒有紀錄 | 封包可能根本沒到這裡 | 路由、位址 |
| REJECT | 被某條規則擋掉 | 防火牆規則 |
| 去程和回程都是 ACCEPT | 網路沒有問題 | 程式本身 |
| 請求 ACCEPT、回應 REJECT | 回程被擋 | stateless 的子網路層規則 |

### 網路之間怎麼互連

- **peering**：兩個 VPC 直接相連。位址範圍不能重疊，兩邊都要加路由和放行規則。很多雲端的 peering **沒有遞移性**：A 連 B、B 連 C，A 仍然不能經過 B 到 C。網路一多，改用 transit gateway 這類 hub 架構。
- **private endpoint**：在子網路內放一個私有位址，直接通往雲端服務，不經過 NAT，可以省下 NAT 費用。**必須開啟 private DNS**，否則服務名稱仍然解析成公開位址，流量照樣走 NAT，而且**完全沒有錯誤訊息**，只是帳單變高。開好後，在 VPC 內用 `dig` 查服務名稱，確認拿到的是私有位址。
- **辦公室連到雲端**：site-to-site VPN（第 11 課）或專線。

### 注意費用

下列流量和資源在雲端都可能收費：

- 跨 zone、跨 region 的流量。
- NAT gateway 的處理量。
- 公開 IPv4 位址。

設計時就要考慮流量走的路線，避免意外的帳單。

## 動手做

雲端實驗需要帳號，以下是不需要帳號的練習。

### 實驗 1：位址規劃練習

你的公司有：台北辦公室 `192.168.0.0/16`、VPN 使用者 `10.8.0.0/16`。現在要在雲端開兩個 region，每個 region 需要三個 zone 的 app 子網路（每個至少 2,000 個位址）和一個 data 子網路（100 個位址）。請規劃位址。

<details>
<summary>參考答案</summary>

避開 `192.168`、`10.8`、`10.0`、`10.1`、`172.17`。

- region A：`10.40.0.0/16`
  - app zone a：`10.40.0.0/20`、zone b：`10.40.16.0/20`、zone c：`10.40.32.0/20`（每個 4,096 個）
  - data：`10.40.100.0/24`
- region B：`10.41.0.0/16`，切法相同。
- `10.42` 以後保留給未來。
</details>

### 實驗 2：判讀 flow log

一筆查詢資料庫的請求，flow log 顯示：

```
10.40.0.15:51234 → 10.40.100.5:5432  ACCEPT
10.40.100.5:5432 → 10.40.0.15:51234  REJECT
```

問題在哪裡？

<details>
<summary>答案</summary>

請求被允許，回應被擋。通常是 stateless 的子網路層規則沒有放行回程到 ephemeral port（51234 所在範圍）的流量。
</details>

## 常見誤解

- **「放在 public subnet 就能被外部連到。」** 還需要公開位址和防火牆放行。
- **「位址之後再改就好。」** 重疊的網路無法 peering，事後只能重建。
- **「開了 private endpoint，流量就不走 NAT 了。」** 沒開 private DNS 時，名稱仍解析成公開位址。
- **「A peering B、B peering C，A 就能到 C。」** 很多雲端的 peering 沒有遞移性。

## 自我檢測

<details>
<summary>1. 新的雲端環境要選 VPC 範圍，為什麼不要選 `10.0.0.0/16`？</summary>

它是很多設定畫面的預設值，將來和其他網路（合作夥伴、其他團隊、併購的公司）互連時很容易重疊。
</details>

<details>
<summary>2. 私有子網路的主機要下載套件更新，該怎麼讓它連到外部？</summary>

透過 NAT gateway 往外連。資料庫這類不該上網的主機，改用內部映像或託管更新服務。
</details>

<details>
<summary>3. flow log 完全沒有某次連線的紀錄，代表什麼？</summary>

封包可能根本沒到這個網段，先查路由和位址有沒有寫錯，也要確認 flow log 有開啟、等待延遲。
</details>

<details>
<summary>4. 開了物件儲存的 private endpoint，但 NAT 費用沒有下降，第一個檢查什麼？</summary>

在 VPC 內用 `dig` 查服務名稱，確認是否解析成私有位址；不是的話，開啟 private DNS。
</details>

## 重點

- VPC 由 region、zone、subnet 組成，subnet 要分散到多個 zone。
- public subnet 有通往 internet gateway 的路由，private subnet 透過 NAT 往外；資料庫不要臨時加 default route。
- 位址一開始就規劃，避開熱門範圍，替 pod 預留大量位址。
- 機器層防火牆常為 stateful，子網路層常為 stateless；規則來源盡量用 group。
- private endpoint 要搭配 private DNS；跨 zone、NAT、公開 IPv4 都可能收費。
