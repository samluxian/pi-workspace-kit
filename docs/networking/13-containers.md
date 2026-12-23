# 第 13 課：容器網路

[目錄](README.md) ｜ 上一課：[雲端網路](12-cloud.md) ｜ 下一課：[系統設計](14-system-design.md)

## 學完這節你能

- 說明容器有自己的網路，以及容器內的 `localhost` 指的是誰。
- 安全地把容器的 port 開放到主機上。
- 說明 Kubernetes 的 pod、Service、label 怎麼一起運作。
- 依步驟排查 Kubernetes 叢集內的連線失敗。
- 說出外部流量進入叢集的幾種方式。

## 開始前

請先讀完[第 12 課](12-cloud.md)，本課會用到 loopback、監聽位址、NAT、DNS、port、防火牆、L4 負載平衡、PROXY protocol。

## 本節新名詞

- **容器（container）**：把程式和它需要的所有檔案打包在一起，在隔離的環境中執行。比虛擬機器輕巧，啟動很快。
- **Docker**：最常用的容器工具。
- **映像（image）**：容器的範本，包含程式和執行環境。
- **bridge 網路**：Docker 預設的網路模式，在主機內建立一個虛擬的 switch，把容器接在一起。
- **Docker Compose**：用一個設定檔同時啟動多個容器的工具。
- **發布 port（publish）**：把主機上的某個 port 轉給容器的某個 port，讓外部能連到容器。
- **host.docker.internal**：在容器內代表「主機」的特殊名稱。
- **叢集（cluster）**：一群一起工作的主機。
- **Kubernetes（簡稱 K8s）**：管理大量容器的平台，自動決定容器跑在哪台主機、壞了自動重啟。
- **節點（node）**：Kubernetes 叢集中的每一台主機。
- **pod**：Kubernetes 中最小的執行單位，裡面有一個或幾個容器，共用同一個 IP 位址。
- **Service**：替一組 pod 提供固定的位址和名稱，並把流量分給它們。
- **cluster IP**：Service 在叢集內部的固定虛擬位址。
- **kube-proxy**：在每個節點上執行，負責把送往 Service 的流量轉給實際 pod 的元件。
- **label（標籤）**：貼在 pod 上的「鍵=值」標記，例如 `app=web`。
- **selector（選擇器）**：Service 用來挑選 pod 的條件，例如「所有 `app=web` 的 pod」。
- **EndpointSlice**：Kubernetes 記錄「某個 Service 目前對應到哪些 pod 位址」的物件。
- **ready（就緒）**：pod 已經準備好接收流量的狀態。
- **namespace（命名空間）**：Kubernetes 中把資源分組的方式，例如依團隊或環境分開。
- **kubectl**：操作 Kubernetes 的指令工具。
- **targetPort（目標 port）**：Service 把流量轉給 pod 時使用的 port，必須等於程式實際監聽的 port。
- **NetworkPolicy（網路政策）**：Kubernetes 中的防火牆規則，限制哪些 pod 可以互相連線。
- **網路外掛（CNI plugin）**：負責實作 Kubernetes 網路的元件，NetworkPolicy 需要它支援才會生效。
- **NodePort、LoadBalancer、Ingress、Gateway API**：讓外部流量進入叢集的幾種方式，本課會比較。
- **HTTPRoute、GatewayClass**：Gateway API 中的設定物件。
- **ingress-nginx**：過去最常用的 Ingress 實作，已經退役。
- **externalTrafficPolicy: Local**：Kubernetes 的一個設定，讓流量只送到同一個節點上的 pod，以保留原始來源位址。

## 概念

### 容器有自己的網路

每個容器都有自己的網路介面、自己的 IP 位址，以及**自己的 localhost**。

比喻：容器像大樓裡的獨立套房，每間套房都有自己的門牌和自己的「家裡」。在套房裡說「我家」，指的是這間套房，不是整棟大樓。

所以：**容器內的 `localhost` 指的是容器自己，不是主機**。容器裡的程式連 `localhost:5432`，是找容器自己有沒有資料庫，而不是主機上的資料庫。

這也是第 5 課說「容器內的程式要聽 `0.0.0.0`」的原因：如果只聽 `127.0.0.1`，只有容器自己連得到，從主機或其他容器都連不進去。

### Docker 的網路

Docker 預設使用 bridge 網路：容器拿到 `172.17.x.x` 之類的私有位址，對外連線經過 NAT（第 6 課）。

在自訂的網路上（包括 Docker Compose 自動建立的網路），容器可以**用名稱互相找到**，例如 `web` 容器可以直接連 `db:5432`。這是 Docker 內建的 DNS 在 `127.0.0.11` 提供的功能。

**發布 port 要小心**：

```bash
docker run -p 8080:80 IMAGE            # 綁在主機「所有位址」，整個網路都連得到
docker run -p 127.0.0.1:8080:80 IMAGE  # 只綁在主機的 localhost，只有本機連得到
```

`-p 8080:80` 的意思是「主機的 8080 轉給容器的 80」。預設綁在主機所有位址，可能把測試用的資料庫意外開放給整個網路。而且在 Linux 上，**Docker 發布的 port 會繞過 UFW 防火牆**（第 11 課）。

其他狀況：

- **容器要連主機上的服務**：用 `host.docker.internal` 這個名稱。在 Linux 上需要啟動時加 `--add-host=host.docker.internal:host-gateway`。而且主機上的服務不能只聽 localhost，否則容器連不到。
- **位址衝突**：Docker 預設的位址範圍如果和公司或 VPN 的網段重疊，可以在 Docker 的設定中修改。

### Kubernetes 的基本概念

當容器多到幾百個、分散在很多台主機上，就需要 Kubernetes 來管理。網路相關的核心概念：

**pod** 是最小執行單位，有自己的 IP。但 pod 隨時會被替換（例如更新版本、主機故障），換了之後 IP 就變了。所以**設定檔絕對不要寫死 pod 的 IP**。

**Service** 解決這個問題：它替一組 pod 提供一個固定的 cluster IP 和名稱。不管後面的 pod 怎麼換，大家只要連 Service 就好。kube-proxy 等元件會寫好轉發規則，把流量分給當下存在的 pod。

**label 和 selector** 決定 Service 對應到哪些 pod：

```
pod A  label: app=web   ←┐
pod B  label: app=web   ←┤  Service「web」的 selector: app=web
pod C  label: app=api      （不符合，不會收到流量）
```

符合條件的 pod 位址記錄在 EndpointSlice 裡。**只有 ready 的 pod 會收到流量**。

**namespace** 把資源分組。同一個 namespace 內用名稱 `web` 就能找到；跨 namespace 要寫 `web.其他namespace`。

比喻：Service 像公司的部門代表號，打這個號碼會轉給部門裡當下有空的人（ready 的 pod）。員工可能換人，但代表號不變。label 就是「屬於哪個部門」的識別。

### 叢集內呼叫失敗時

用 `kubectl exec` 進入**出問題的那個 pod** 內，依序檢查：

1. **名稱**：能不能解析 Service 名稱？拼字和 namespace 對不對？
2. **endpoints**：Service 的 endpoints 是不是空的？空的通常是 label 打錯，selector 找不到任何 pod。pod 有列出但沒 ready，也收不到流量。
3. **port**：Service 的 targetPort 是否等於程式實際監聽的 port？程式是否聽 `0.0.0.0`？
4. **NetworkPolicy**：名稱和 endpoints 都正確，但仍然 timeout，懷疑被 NetworkPolicy 擋了。注意 NetworkPolicy 需要網路外掛支援才會生效，沒有支援時寫了也沒用。

小提醒：Service 的 cluster IP 是虛擬位址，**常常不回應 ping**。不要用 ping 測試，直接測真正的 port。

### 外部流量怎麼進來

| 方式 | 說明 |
| --- | --- |
| NodePort | 每個節點都開同一個高號碼的 port（30000 以上），外部連任一節點的這個 port 都能進來 |
| LoadBalancer | 雲端自動建立一個 L4 負載平衡器，指向這個 Service |
| Ingress | 舊的 HTTP 路由方式，已經凍結，不再增加新功能 |
| Gateway API | 目前建議的方式：Gateway 定義入口、HTTPRoute 定義路由規則、GatewayClass 指定由哪套軟體實作 |

重要提醒：**ingress-nginx 已經退役，不再有安全修補**，還在使用的話要規劃遷移。

要讓程式看到使用者的真實 IP，可以用 PROXY protocol（第 10 課），或設定 `externalTrafficPolicy: Local`。

外部流量失敗時，依序逐段檢查：DNS → 負載平衡器 → 叢集內的 proxy → pod。也要確認每一層的逾時設定一致（第 10 課）。

## 動手做

需要安裝 Docker。沒有的話可以只讀範例。

### 實驗 1：證明容器內的 localhost 是容器自己

```bash
docker run --rm busybox ip addr
```

注意看容器有自己的 `lo`（loopback）和 `eth0`，`eth0` 的位址通常是 `172.17.x.x`，和你主機的位址不同。

### 實驗 2：安全地發布 port

```bash
docker run --rm -d --name web -p 127.0.0.1:8080:80 nginx
curl -I http://127.0.0.1:8080     # 應該看到 HTTP/1.1 200 OK
docker stop web
```

這個容器只有你的電腦自己連得到。如果改成 `-p 8080:80`，同網路的其他電腦也連得到。

### 實驗 3：容器用名稱互相找到

```bash
docker network create demo
docker run --rm -d --name web --network demo nginx
docker run --rm --network demo busybox wget -qO- http://web | head -5
docker stop web
docker network rm demo
```

第三行從另一個容器用名稱 `web` 連過去，應該印出 nginx 歡迎頁面的開頭。

### 實驗 4：Kubernetes 排查（有叢集權限時）

只讀取資訊的指令：

```bash
kubectl get svc NAME -n NAMESPACE                 # 看 Service 的 port 和 targetPort
kubectl get endpointslices -n NAMESPACE -l kubernetes.io/service-name=NAME
kubectl get pods -n NAMESPACE --show-labels       # 比對 label 是否符合 selector
```

## 常見誤解

- **「容器內連 localhost 就是連主機。」** 容器內的 localhost 是容器自己。
- **「我有 UFW，Docker 開的 port 也會被保護。」** 在 Linux 上 Docker 發布的 port 會繞過 UFW。
- **「把 pod 的 IP 寫進設定就好。」** pod 會被替換，要用 Service 名稱。
- **「ping 不到 Service，所以 Service 壞了。」** cluster IP 常常不回應 ping，直接測 port。

## 自我檢測

<details>
<summary>1. 容器裡的程式設定連 `localhost:5432` 的資料庫，但資料庫跑在主機上，為什麼連不到？怎麼修？</summary>

容器內的 localhost 是容器自己。改連 `host.docker.internal`（Linux 要加 `--add-host`），並確認主機上的資料庫不是只聽 localhost。
</details>

<details>
<summary>2. 呼叫 Kubernetes Service 一直失敗，查到它的 endpoints 是空的，最可能的原因是？</summary>

Service 的 selector 和 pod 的 label 不一致（通常是打錯字），或 pod 都沒有 ready。
</details>

<details>
<summary>3. Service 的名稱解析正常、endpoints 也有 pod，但連線 refused，下一步查什麼？</summary>

查 targetPort 是否對應程式實際監聽的 port，以及程式是否聽 `0.0.0.0`。
</details>

<details>
<summary>4. 新專案要讓外部 HTTP 流量進入叢集，應該選 Ingress 還是 Gateway API？</summary>

Gateway API。Ingress 已經凍結，ingress-nginx 也已退役。
</details>

## 重點

- 容器有自己的 IP 和 localhost，容器內的程式要聽 `0.0.0.0`。
- `-p` 預設綁在主機所有位址並繞過 UFW，測試用 `-p 127.0.0.1:...`。
- pod IP 會變，用 Service；Service 靠 label 和 selector 找到 ready 的 pod。
- 叢集內失敗，從出問題的 pod 依序查：名稱、endpoints、port、NetworkPolicy。
- 外部流量新專案用 Gateway API，ingress-nginx 要規劃遷移。
