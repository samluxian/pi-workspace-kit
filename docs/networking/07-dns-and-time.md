# 第 7 課：DNS 與時間同步

[目錄](README.md) ｜ 上一課：[NAT](06-nat.md) ｜ 下一課：[TLS 與 HTTPS](08-tls-https.md)

## 學完這節你能

- 說明輸入網址後，電腦怎麼查出對應的 IP 位址。
- 認得常見的 DNS 紀錄類型，以及它們的用途。
- 解釋為什麼修改 DNS 不會馬上生效，並安全地完成一次切換。
- 用 `dig` 的結果判斷問題出在哪裡。
- 說明為什麼電腦的時鐘不準會造成網路錯誤。

## 開始前

請先讀完[第 6 課](06-nat.md)，本課會用到 IP 位址、IPv6、UDP、TCP、port、快取、VPN。

## 本節新名詞

- **DNS（Domain Name System，網域名稱系統）**：把 `example.com` 這種名稱轉換成 IP 位址的系統，像網路的電話簿。
- **網域（domain）**：網站的名稱，例如 `example.com`。
- **root（根）**：DNS 階層的最上層。
- **TLD（Top-Level Domain，頂級網域）**：名稱最右邊那一段，例如 `.com`、`.tw`。
- **主機名稱（hostname）**：網域前面的部分，例如 `www.example.com` 的 `www`。
- **hosts 檔**：電腦上一個可以手動寫死「名稱 → 位址」的檔案，優先於 DNS。
- **stub resolver（存根解析器）**：作業系統內建、負責發出 DNS 查詢的小元件。
- **recursive resolver（遞迴解析器）**：替你跑完整個查詢流程的 DNS 伺服器，例如 ISP 提供的，或 Google 的 `8.8.8.8`。
- **authoritative server（權威伺服器）**：真正存放某個網域紀錄的 DNS 伺服器，它的答案是「官方」的。
- **zone transfer（區域傳送）**：DNS 伺服器之間整批複製紀錄。
- **registrar（網域註冊商）**：讓你購買網域的公司。
- **DNS 代管業者（DNS hosting provider）**：幫你存放和回應 DNS 紀錄的公司。
- **紀錄（record）**：DNS 裡的每一筆資料，有不同類型，例如 A、CNAME、MX。
- **apex（頂點）**：網域本身，例如 `example.com`，不含 `www` 這類前綴。
- **SPF（Sender Policy Framework）**：用 TXT 紀錄宣告「哪些伺服器可以用這個網域寄信」，防止冒名寄信。
- **CA（Certificate Authority，憑證機構）**：簽發網站憑證的單位，第 8 課會介紹。
- **反查（reverse lookup）**：用 IP 位址查出名稱，和一般查詢方向相反。
- **TTL（Time To Live）**：在 DNS 中指「這筆答案可以被快取多久」，單位是秒。（和第 4 課封包的 TTL 同名但意義不同。）
- **negative caching（否定快取）**：連「查不到」這個結果也會被快取。
- **SOA（Start of Authority）**：每個網域都有的一筆紀錄，記錄管理資訊，其中一個欄位決定「查不到」可以快取多久。
- **DNSSEC（DNS Security Extensions）**：替 DNS 答案加上數位簽章，防止被竄改的機制。設定錯誤時會導致查詢失敗。
- **split horizon DNS（分割視野 DNS）**：同一個名稱，在公司內部和外部查到不同的答案。
- **NTP（Network Time Protocol，網路時間協定）**：讓電腦透過網路校正時鐘的協定。
- **時鐘漂移（clock drift）**：電腦的時鐘隨時間慢慢變快或變慢。
- **JWT（JSON Web Token）**：網站常用的登入憑證格式，裡面記錄了有效期限。
- **Kerberos**：企業內部常用的登入驗證系統，例如 Windows 網域登入。
- **UTC（Coordinated Universal Time，世界協調時間）**：全世界共用的標準時間，不受時區和日光節約時間影響。
- **chrony**：Linux 上常用的 NTP 程式。
- **slew（微調）**：把時鐘慢慢調快或調慢到正確時間，而不是一次跳過去。
- **告警（alert）**：系統偵測到異常時自動通知人。

## 概念

### 名稱怎麼變成位址

封包只認得 IP 位址，所以連到 `www.example.com` 之前，必須先查出它的位址。名稱要**從右往左**讀：

```
www . example . com . (root)
主機名稱  註冊的網域   TLD    根
```

查詢流程：

1. **hosts 檔**：電腦先看 hosts 檔有沒有寫死。如果之前測試時加了一筆忘了刪，這台電腦會一直連錯地方，而且只有這一台出錯。
2. **作業系統快取**：stub resolver 查看最近有沒有查過。
3. **交給 recursive resolver**：例如 ISP 的 DNS 伺服器或 `8.8.8.8`。
4. **recursive resolver 一層一層問**：先問 root「`.com` 歸誰管？」，再問 `.com` 的 TLD 伺服器「`example.com` 歸誰管？」，最後問 `example.com` 的 authoritative server「`www.example.com` 的位址是什麼？」

比喻：你要找某間公司的分機。先問總機（root）哪個部門管這區，再問部門秘書（TLD）哪位主管負責，最後問主管本人（authoritative）。recursive resolver 就是替你跑完所有電話的助理。

其他特性：

- 一個名稱可以對應好幾個位址，多個名稱也可以共用一個位址。
- DNS 主要走 **UDP 53**，但答案太大或 zone transfer 時會改走 **TCP 53**。如果防火牆只放行 UDP 53，就會出現看似隨機的查詢失敗。

### 網域的購買和代管

網域向 registrar 購買，紀錄則放在 DNS 代管業者那裡，這兩者可以是不同的公司。registrar 上有一個設定叫 **NS**，指定「這個網域的紀錄由哪家代管業者負責」。

更換 DNS 代管業者時：

1. 先在新業者那裡建好所有紀錄，並確認它回應正確。
2. 再到 registrar 把 NS 改成新業者。
3. 用 `dig NS 網域名稱` 確認目前生效的是哪一家。

### 常見紀錄類型

| 紀錄 | 用途 |
| --- | --- |
| A、AAAA | 名稱對應到 IPv4 位址（A）或 IPv6 位址（AAAA）。伺服器不支援 IPv6 時，不要設 AAAA |
| CNAME | 別名：「這個名稱請去查另一個名稱」。CNAME 不能和其他紀錄放在同一個名稱上，所以 apex 不能用 CNAME，業者常提供非標準的 ALIAS 紀錄代替 |
| MX | 這個網域的收信伺服器，數字越小越優先 |
| TXT | 任意文字，常用於 SPF 寄件政策和證明「這個網域是我的」 |
| CAA | 限制哪些 CA 可以替這個網域簽發憑證 |
| NS | 這個網域交給哪些 DNS 伺服器管理 |
| PTR | 反查用，由 IP 位址的擁有者（通常是 ISP 或雲端業者）設定 |
| SRV、HTTPS | 提供主機加 port，或額外的連線參數 |

### DNS 變更為什麼不會馬上生效

常聽人說 DNS 要「傳播」，其實不是。實際情況是：各地的 resolver 把舊答案快取起來了，要等 TTL 到期才會重新查詢。TTL 是 3600 秒，就可能有人一小時內都拿到舊位址。

安全的遷移步驟：

1. 至少**提前一天**把 TTL 降到約 60 秒，然後等舊的 TTL 過期，確保大家都拿到新的短 TTL。
2. 修改紀錄，指向新位址。
3. 舊伺服器再保留一段時間，接住還在用舊答案的人。
4. 確認穩定後，把 TTL 調回較長的值。

其他快取陷阱：

- **查不到也會被快取**（negative caching），時間上限由 SOA 決定。所以紀錄要在任何程式查詢它**之前**建好，否則「查不到」會被記一陣子。
- 有些 resolver 不遵守 TTL；有些長時間執行的程式只在啟動時查一次 DNS，之後就不再查。
- 已經建立的連線不會因為 DNS 改變而轉移。連線池要設定「最長存活時間」，讓連線定期重建、重新查 DNS。

### 用 dig 判讀問題

`dig` 是查詢 DNS 的工具，結果裡的 `status` 欄位很重要：

| 狀態 | 意義 | 往哪查 |
| --- | --- | --- |
| `NOERROR` 而且有答案 | 正常。連續查幾次，TTL 數字遞減代表拿到的是快取 | |
| `NOERROR` 但沒有答案 | 名稱存在，但沒有你查的那種紀錄 | 例如只有 IPv4（A），你查了 IPv6（AAAA） |
| `NXDOMAIN` | 名稱不存在 | 拼字錯誤、紀錄還沒建立 |
| `SERVFAIL` | resolver 拿不到可用的答案 | authoritative server 有問題，或 DNSSEC 設定錯誤 |
| `no servers could be reached` | 沒有任何回應 | resolver 本身、網路連線、port 53 被擋 |

實用技巧：

- `dig @SERVER NAME`：指定問某台 DNS 伺服器，例如直接問 authoritative server，跳過快取。
- `dig +trace NAME`：從 root 開始，把整個查詢流程走一遍給你看。
- `dig` 會**略過 hosts 檔**。要看程式實際拿到的結果，用 `getent hosts NAME`（Linux）。
- 某個名稱只有連上公司 VPN 才查得到，通常是 split horizon DNS。
- `curl --resolve NAME:443:IP URL` 可以強迫 curl 把某個名稱當成某個位址，在正式切換 DNS 之前先測試新伺服器。

### 時鐘為什麼重要

電腦的時鐘會慢慢漂移，需要透過 NTP（UDP 123）定期和標準時間同步。時鐘不準會造成：

- **憑證錯誤**：網站憑證有有效期間，時鐘錯了，會顯示「尚未生效」（`not yet valid`）或「已過期」（`expired`），而且**只有那一台電腦**出錯。
- **登入失敗**：JWT 剛簽發就被判定過期。Kerberos 預設只容許 5 分鐘的誤差。
- **日誌順序錯亂**：把多台電腦的日誌合在一起看時，時間對不上。日誌一律使用 UTC，可以避免時區造成的混亂。

chrony 調整時間時會用 slew，慢慢加快或放慢時鐘，避免時間突然往回跳，讓程式出錯。檢查工具：Linux 用 `timedatectl`、`chronyc`，Windows 用 `w32tm`。時間同步中斷時應該要有告警。

## 動手做

### 實驗 1：查詢 DNS

Linux 或 macOS（`dig` 若沒安裝，可用 `nslookup`）：

```bash
dig example.com
dig +short example.com          # 只顯示位址
dig AAAA example.com            # 查 IPv6
dig NS example.com              # 查由誰代管
```

Windows：

```powershell
nslookup example.com
Resolve-DnsName example.com -Type AAAA
```

在 `dig` 的完整輸出中找出：

- `status:` 後面的狀態。
- `ANSWER SECTION` 底下的位址，以及位址前面的數字（就是 TTL，單位是秒）。

連續執行兩次 `dig example.com`，TTL 有沒有變小？變小代表第二次拿到的是快取。

### 實驗 2：製造 NXDOMAIN

```bash
dig this-does-not-exist-12345.example.com
```

預期看到 `status: NXDOMAIN`，代表名稱不存在。

### 實驗 3：看一趟完整的查詢

```bash
dig +trace example.com
```

你會依序看到 root 伺服器（`.`）、`.com` 伺服器，最後是 `example.com` 的 authoritative server 給出答案。

### 實驗 4：檢查時鐘同步

```bash
timedatectl                # Linux，看 System clock synchronized: yes
```

```powershell
w32tm /query /status       # Windows
```

## 常見誤解

- **「DNS 改了要等它傳播。」** 是在等各地快取的 TTL 到期，所以要提前降低 TTL。
- **「`dig` 查到正確結果，程式就會連對。」** `dig` 略過 hosts 檔，程式可能被 hosts 檔裡的舊紀錄帶走。
- **「DNS 只用 UDP。」** 大的答案會走 TCP 53。
- **「時鐘差幾分鐘沒關係。」** 憑證和登入驗證都依賴時間，幾分鐘就可能出錯。

## 自我檢測

<details>
<summary>1. 只有一台電腦一直連到舊伺服器，其他電腦都正常，第一個要查什麼？</summary>

那台電腦的 hosts 檔有沒有寫死舊位址。也可以比較 `dig` 和 `getent hosts` 的結果。
</details>

<details>
<summary>2. 明天要把網站搬到新伺服器，DNS 的 TTL 是 86400（一天），今天要先做什麼？</summary>

現在就把 TTL 降到約 60 秒，等至少一天讓舊 TTL 過期，明天再改位址。
</details>

<details>
<summary>3. `dig` 顯示 SERVFAIL，代表什麼？</summary>

resolver 無法拿到可用的答案，通常是 authoritative server 有問題或 DNSSEC 設定錯誤。可以用 `dig @authoritative伺服器` 直接問看看。
</details>

<details>
<summary>4. 某台伺服器所有 HTTPS 連線都顯示憑證「尚未生效」，其他伺服器都正常，可能是什麼原因？</summary>

這台伺服器的時鐘不準（落後了），檢查 NTP 同步狀態。
</details>

<details>
<summary>5. `example.com` 能不能設 CNAME？</summary>

一般不行。apex 一定有 NS 和 SOA 紀錄，而 CNAME 不能和其他紀錄共存。可以用業者提供的 ALIAS 類紀錄。
</details>

## 重點

- DNS 把名稱換成位址：hosts 檔 → 本機快取 → recursive resolver → root → TLD → authoritative。
- DNS 變更是等快取過期，遷移前一天先降 TTL；查不到也會被快取。
- 用 `dig` 的 status 判斷方向：NXDOMAIN 查拼字和紀錄，SERVFAIL 查 authoritative 或 DNSSEC，沒回應查網路和 port 53。
- `dig` 不看 hosts 檔，要看程式實際結果用 `getent hosts`。
- 時鐘不準會讓憑證和登入失敗，時間用 NTP 同步、日誌用 UTC。
