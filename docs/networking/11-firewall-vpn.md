# 第 11 課：防火牆與 VPN

[目錄](README.md) ｜ 上一課：[Proxy 與負載平衡](10-proxy-load-balancing.md) ｜ 下一課：[雲端網路](12-cloud.md)

## 學完這節你能

- 讀懂一條防火牆規則，說明 drop 和 reject 對使用者的影響。
- 分辨 stateless 和 stateful 防火牆，以及它們各自的陷阱。
- 說明網路分段和 zero trust 的想法。
- 說明 VPN 怎麼運作，並依步驟排查「VPN 連上了卻不通」。

## 開始前

請先讀完[第 10 課](10-proxy-load-balancing.md)，本課會用到 port、ephemeral port、refused、timed out、TLS 終止、mTLS、MTU、DNS。

## 本節新名詞

- **防火牆（firewall）**：依照規則決定封包可以通過或被擋下的設備或軟體。
- **規則（rule）**：防火牆的每一條判斷條件，例如「允許任何人連 443」。
- **default deny（預設拒絕）**：沒有明確允許的流量，一律擋掉。
- **first match（第一條符合就生效）**：防火牆從上往下比對規則，遇到第一條符合的就照做，後面不看。
- **drop（丟棄）**：默默丟掉封包，不回任何訊息。
- **reject（拒絕）**：丟掉封包，並回應一個錯誤給寄件者。
- **host 防火牆（主機防火牆）**：裝在單一台電腦上，只保護這台電腦。
- **network 防火牆（網路防火牆）**：放在網路的出入口，保護後面整個網段。
- **UFW（Uncomplicated Firewall）**：Ubuntu Linux 上常用的簡易防火牆設定工具。
- **WAF（Web Application Firewall，網頁應用程式防火牆）**：會讀懂 HTTP 內容、擋掉攻擊請求的防火牆。
- **stateless（無狀態）**：每個封包獨立判斷，不記得之前發生過什麼。
- **stateful（有狀態）**：記得哪些連線已經建立，屬於這些連線的回應會自動放行。
- **conntrack（connection tracking，連線追蹤）**：Linux 記錄連線狀態的機制，它的紀錄表有大小上限。
- **flow log（流量紀錄）**：記錄「誰在什麼時候連了誰、被允許還是被拒絕」的日誌，不含內容。
- **網路分段（segmentation）**：把網路切成多個區域，區域之間只開放必要的路徑。
- **zone（區域）**：分段後的每一個區域。
- **DMZ（Demilitarized Zone，非軍事區）**：放置對外服務的區域，夾在網際網路和內部網路之間。
- **入侵（compromise）**：攻擊者取得某台機器的控制權。
- **zero trust（零信任）**：不因為「在公司網路裡」就信任，每個請求都要證明身分和權限。
- **identity proxy（身分代理）**：放在內部工具前面、負責檢查使用者身分的 proxy。
- **第二因素（second factor）**：密碼以外的第二種驗證，例如手機上的驗證碼。
- **受管理的裝置（managed device）**：由公司 IT 部門安裝管理軟體、確保有更新的電腦。
- **遠端桌面（remote desktop）**：從遠端操作另一台電腦畫面的服務，例如 Windows 的 RDP。
- **VPN gateway（VPN 閘道）**：VPN 通道的另一端，負責解開封包並送入內部網路。
- **remote access VPN（遠端存取 VPN）**：讓單一裝置（例如在家工作的筆電）連進公司網路。
- **site-to-site VPN（站對站 VPN）**：把兩個網路（例如台北辦公室和雲端）永久連在一起。
- **WireGuard、IPsec、OpenVPN、PPTP**：不同的 VPN 協定。前三者仍在廣泛使用，PPTP 已經不安全。
- **split tunnel（分割通道）**：只有公司相關的流量走 VPN，其他直接上網。
- **full tunnel（完整通道）**：所有流量都走 VPN。
- **DNS leak（DNS 洩漏）**：連上 VPN 後，DNS 查詢仍然送往原本的 DNS 伺服器，沒有經過 VPN。

## 概念

### 防火牆規則

一條防火牆規則通常由四個部分組成：

- **來源**：從哪裡來，例如任何位址、某個網段。
- **目的**：要去哪裡。
- **port**：要連哪個 port。
- **協定**：TCP、UDP 或 ICMP。

例如：「允許任何來源，以 TCP 連到網站伺服器的 443。」

設計原則是 **default deny**：只放行確實需要的流量，其他全部擋掉。

規則的順序：很多防火牆採用 first match，所以範圍窄、具體的規則要放上面，範圍廣的放下面。但有些雲端防火牆不看順序，而是只要有任何一條允許就放行。要先確認你用的是哪一種。

### drop 和 reject

| 動作 | client 看到 | 用在 |
| --- | --- | --- |
| drop | 等到 timeout | 面向網際網路時常用，不讓攻擊者得到任何資訊 |
| reject | 立刻收到錯誤，例如 `connection refused` | 內部網路，讓同事快速知道被擋了 |

這也解釋了第 5 課：refused 不一定代表沒有程式在聽，也可能是防火牆設定成 reject。

### 一個請求可能經過好幾道防火牆

- **host 防火牆**只保護它所在的那台電腦。
- **network 防火牆**保護後面整個網段。

一個請求常常要通過兩者，任一道擋住都會失敗。

兩個常見陷阱：

- **Docker 發布的 port 會繞過 UFW**：在 Linux 上用 Docker 開放的 port，不受 UFW 規則限制（第 13 課會再提）。
- **一般防火牆看不到 HTTPS 內容**：它只看位址和 port。要擋掉特定的攻擊請求，需要 WAF，而且 WAF 必須放在 TLS 被解開之後的位置。

### stateless 和 stateful

**stateless 防火牆沒有記憶**。client 用 ephemeral port（例如 51234）連 server 的 443，server 的回應會送往 client 的 51234。stateless 防火牆不知道這是回應，所以你必須**手動放行一大段 ephemeral port**，回應才回得來。

**stateful 防火牆會記住連線**。它看到 client 連出去了，就自動放行這條連線的回應，設定簡單很多。但要注意：

- **連線追蹤表可能被塞滿**：Linux 上會在系統紀錄中出現 `nf_conntrack: table full`，新連線開始被丟棄。
- **閒置連線的紀錄會過期**：太久沒傳資料，紀錄被刪除，之後的封包就被擋。
- **回應從另一台防火牆回來會被丟掉**：第 4 課的非對稱路由。這台防火牆沒看過去程，不認得這個回應。

**flow log** 每個方向各記一行，可以看出問題在去程還是回程。

### 網路分段

把機器分成幾個 zone，zone 之間只開放必要的路徑。典型的三層設計：

```
網際網路 ──443──▶ public zone（DMZ） ──應用程式 port──▶ app zone ──資料庫 port──▶ data zone
```

- 網際網路只能連 public zone 的 443。
- public zone 只能連 app zone 的應用程式 port。
- 只有 app zone 可以連 data zone 的資料庫 port。

這樣即使 public zone 的某台機器被入侵，攻擊者也不能直接碰到資料庫，影響範圍有限。

其他原則：

- **對外連線也要管**：資料庫通常不需要上網，擋掉它往外的連線，可以防止資料被偷偷傳出去。
- **有路徑不等於有權限**：router 決定封包「能不能到」，防火牆決定「准不准」，兩件事分開。
- **資源有限時，先保護 data zone**，因為資料最有價值。

### zero trust

傳統想法是「在公司網路裡就是自己人」。zero trust 認為**網路位置不代表可信**，每個請求都要證明身分。

例如，員工要使用內部工具時，identity proxy 會依序檢查：

1. 使用者有沒有登入，並通過第二因素驗證。
2. 使用的是不是公司管理、而且有更新的裝置。
3. 這個帳號有沒有權限使用這個工具。

並且在整個使用期間持續檢查，不是登入一次就永遠有效。

其他做法：不要把遠端桌面直接開放在網際網路上；服務之間用 mTLS 互相驗證身分（第 8 課）。

zero trust 和防火牆是**互補**的，不是用一個取代另一個。

### VPN

VPN 把整個封包加密後，再包進一個新的封包，送到 VPN gateway。gateway 拆開外層、解密，再把原本的封包送進內部網路。

比喻：把一封信放進上鎖的保險箱，再把保險箱寄到公司。郵差只看得到保險箱和公司地址，看不到裡面的信要給誰。

兩種用途：

- **remote access**：讓一台筆電連進公司網路。
- **site-to-site**：把兩個網路永久連在一起。

常見協定：

| 協定 | 特點 |
| --- | --- |
| WireGuard | 走 UDP，用公鑰設定，簡單快速 |
| IPsec | 常用於 site-to-site |
| OpenVPN | 基於 TLS |
| PPTP | 已不安全，不要用 |

**split tunnel** 只讓公司流量走 VPN，**full tunnel** 讓所有流量都走 VPN。

### VPN 連上了卻不通

依序檢查：

1. **位址範圍重疊**：家裡和公司都用 `192.168.1.0/24`，電腦不知道 `192.168.1.10` 是家裡的還是公司的，通常會送到家裡。
2. **DNS**：內部名稱的查詢沒有送到公司的 DNS 伺服器，所以查不到；或查詢繞過 VPN 送到外面，造成 DNS leak。
3. **MTU**：VPN 多包一層讓可用空間變小，小請求正常、大請求卡住（第 5 課）。

最後提醒：消費型 VPN（例如為了隱私或換地區而買的 VPN）只是把「信任誰」從 ISP 換成 VPN 業者。業者一樣看得到你的流量去向。

## 動手做

### 實驗 1：查看本機防火牆狀態

Linux（Ubuntu）：

```bash
sudo ufw status verbose
```

Windows：

```powershell
Get-NetFirewallProfile | Select-Object Name, Enabled, DefaultInboundAction
```

macOS：打開「系統設定」→「網路」→「防火牆」，查看是否開啟。

注意看預設的進入動作（inbound），是不是 deny（Block）。

### 實驗 2：設計一組分段規則

紙上練習：你有三台機器，網站伺服器 `10.0.1.10`（public）、API 伺服器 `10.0.2.10`（app，聽 8080）、資料庫 `10.0.3.10`（data，PostgreSQL 5432）。寫出最少需要的允許規則。

<details>
<summary>參考答案</summary>

1. 來源任何、目的 `10.0.1.10`、TCP 443：允許。
2. 來源 `10.0.1.10`、目的 `10.0.2.10`、TCP 8080：允許。
3. 來源 `10.0.2.10`、目的 `10.0.3.10`、TCP 5432：允許。
4. 其他全部拒絕（default deny），包括資料庫往外的連線。

如果是 stateful 防火牆，回應會自動放行；若是 stateless，還要為每條規則加上回程的 ephemeral port 規則。
</details>

### 實驗 3：VPN 時的位址衝突（如果你有用 VPN）

連上 VPN 前後各執行一次第 4 課的 `ip route`（或 `route print`），比較多出了哪些路由。看看公司的網段和你家的網段有沒有重疊。

## 常見誤解

- **「refused 代表一定沒程式在聽。」** 防火牆設成 reject 也會造成 refused。
- **「在公司網路裡就安全。」** zero trust 的前提就是網路位置不代表可信。
- **「防火牆可以擋掉針對網站程式的惡意請求。」** 一般防火牆看不到 HTTPS 內容，需要 WAF。
- **「買了 VPN 就完全匿名。」** 只是換成 VPN 業者看得到你的流量去向。

## 自我檢測

<details>
<summary>1. 對外服務的防火牆應該用 drop 還是 reject？為什麼？</summary>

通常用 drop，不給掃描者任何回應資訊。內部網路可以用 reject，讓同事快速知道被擋。
</details>

<details>
<summary>2. 子網路防火牆是 stateless，你放行了進入 443，但 client 一直 timeout，漏了什麼？</summary>

漏了回程：回應要送到 client 的 ephemeral port，stateless 防火牆需要另外放行那一段 port 的出站流量。
</details>

<details>
<summary>3. 伺服器在流量高峰時開始隨機丟棄新連線，系統紀錄出現 `nf_conntrack: table full`，代表什麼？</summary>

stateful 防火牆的連線追蹤表滿了，新連線無法被記錄而被丟掉。需要調大上限或減少不必要的連線。
</details>

<details>
<summary>4. 在家連上公司 VPN 後，公司內部網站一個都連不到，但外部網站正常。家裡和公司都使用 192.168.1.0/24，問題在哪？</summary>

位址範圍重疊，電腦把公司的位址當成家裡的區域網路直接送，沒有走 VPN。
</details>

## 重點

- 防火牆規則由來源、目的、port、協定組成，原則是 default deny；drop 造成 timeout，reject 造成立即錯誤。
- stateless 要手動放行回程 port；stateful 會自動放行，但要注意表格滿、紀錄過期、非對稱路由。
- 網路分段限制入侵的影響範圍，資料區最優先保護，對外連線也要管。
- zero trust 以身分而非位置判斷信任，和防火牆互補。
- VPN 連上卻不通：查位址重疊、DNS、MTU。
