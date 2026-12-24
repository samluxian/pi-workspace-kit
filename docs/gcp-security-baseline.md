# 從零建立安全的 GCP 環境

這份文件照建立順序，說明新的 Google Cloud 組織、專案和 GKE 叢集要先做哪些安全設定。適合負責開專案、寫 Terraform 或維運叢集的工程師。已經在跑的環境可以拿第 9 節的清單逐項比對。

只是要開一個新專案的話，從第 8 節的 project factory 開始。它把第 1 到 4 節和第 7 節中專案層級的設定寫成 Terraform 模組，範例在 [`examples/gcp-project-factory`](examples/gcp-project-factory/)。

第 5 節列出 GKE 哪些設定最好在建立時決定。這類設定事後要改，得重建叢集、重建節點集區，或滾動替換所有節點，成本遠高於一開始就設好。

- [1. 組織與資源階層](#1-組織與資源階層)
- [2. 組織政策](#2-組織政策)
- [3. 身分與 IAM](#3-身分與-iam)
- [4. 網路](#4-網路)
- [5. GKE 叢集](#5-gke-叢集)
- [6. 資料與機密](#6-資料與機密)
- [7. 記錄與偵測](#7-記錄與偵測)
- [8. 用 Terraform 管理](#8-用-terraform-管理)
- [9. 定期檢查](#9-定期檢查)

文中的 `ORGANIZATION_ID`、`PROJECT_ID`、`CLUSTER`、`REGION` 等都是佔位符，請換成自己的值。

## 1. 組織與資源階層

先用 Cloud Identity 或 Google Workspace 建立組織節點。沒有組織節點的專案無法套用組織政策，也無法集中管理 IAM 和記錄。

1. 依環境建立資料夾，例如 `dev`、`qa`、`prod`，再加一個放共用資源的 `shared`。組織政策和 IAM 都可以綁在資料夾上，讓 prod 套用比 dev 嚴格的設定。
2. 每個環境、每個系統各開一個專案。專案是 IAM、配額和帳單的邊界，dev 的權限設錯不會波及 prod。
3. 另開一個專案集中存放記錄和 Terraform state，只讓少數人和 CI 身分存取。
4. 超級管理員帳號只用來管理組織，日常工作用一般帳號。所有管理員帳號都要啟用兩步驟驗證，最好用實體安全金鑰。

## 2. 組織政策

組織政策在資源建立前就擋下不安全的設定，比事後掃描有效。2024 年 5 月 3 日以後建立的組織，Google 會自動強制執行一組基準政策。較早建立的組織要自己設定。先確認目前生效的政策：

```bash
gcloud org-policies list --organization=ORGANIZATION_ID
```

下表前半是 Google 的安全基準，後半是建議另外加上的政策。

| 限制條件 | 作用 | 來源 |
| --- | --- | --- |
| `iam.managed.disableServiceAccountKeyCreation` | 禁止建立服務帳號金鑰 | 安全基準 |
| `iam.disableServiceAccountKeyUpload` | 禁止上傳外部公鑰到服務帳號 | 安全基準 |
| `iam.automaticIamGrantsForDefaultServiceAccounts` | 預設服務帳號建立時不自動拿到 Editor | 安全基準 |
| `iam.allowedPolicyMemberDomains` | IAM 只能授權給自家網域或組織的身分 | 安全基準 |
| `essentialcontacts.managed.allowedContactDomains` | 平台通知只能寄到自家網域 | 安全基準 |
| `compute.managed.restrictProtocolForwardingCreationForTypes` | protocol forwarding 只能用內部 IP | 安全基準 |
| `storage.uniformBucketLevelAccess` | bucket 只用 IAM 控管，不用物件 ACL | 安全基準 |
| `storage.publicAccessPrevention` | 禁止 bucket 和物件公開 | 建議 |
| `compute.skipDefaultNetworkCreation` | 新專案不建立 `default` 網路 | 建議 |
| `compute.vmExternalIpAccess` | 限制哪些 VM 可以有外部 IP | 建議 |
| `compute.requireOsLogin` | SSH 改用 IAM 控管的 OS Login | 建議 |
| `sql.restrictPublicIp` | Cloud SQL 不能設定公開 IP | 建議 |
| `gcp.resourceLocations` | 資源只能建在指定區域，例如 `in:asia-east1-locations` | 建議 |
| `container.managed.disallowDefaultComputeServiceAccount` | GKE 節點不能使用 Compute Engine 預設服務帳號 | 建議 |
| `container.managed.enableShieldedNodes` | GKE 必須啟用 Shielded Nodes | 建議 |
| `container.managed.disableInsecureKubeletReadOnlyPort` | 關閉 kubelet 未驗證的唯讀連接埠 10255 | 建議 |
| `container.managed.enableNetworkPolicy` | GKE 必須啟用 NetworkPolicy | 建議 |

先在 dev 資料夾試行。確實需要例外的專案，在該專案層級覆寫並寫下原因，不要在組織層級整條關掉。

## 3. 身分與 IAM

### 人員權限

1. 用 Google 群組授權，不要直接綁個人帳號。人員異動時只改群組成員，不必逐一清理 IAM。
2. 避免授予 `roles/owner` 和 `roles/editor`。這兩個基本角色幾乎涵蓋所有服務，改用各服務的預定義角色。Owner 只留給少數緊急帳號。
3. 需要高權限時，用服務帳號模擬（impersonation）或 Privileged Access Manager（PAM）臨時取得，不要長期掛在個人帳號上。

### 服務帳號

1. 每個工作負載各用一個服務帳號，只給它需要的角色。不要讓多個服務共用同一個帳號。
2. 不建立服務帳號金鑰。GKE 工作負載用 Workload Identity Federation for GKE；GitHub Actions、GitLab CI 等外部 CI 用 Workload Identity Federation。
3. `roles/iam.serviceAccountTokenCreator`、`roles/iam.serviceAccountUser` 和 `roles/iam.workloadIdentityUser` 只綁在特定服務帳號上，不要綁在專案層級。專案層級的授權等於可以冒用專案裡所有服務帳號。

服務帳號之間的授權會串成提權路徑。例如 A 在專案層級有 Token Creator，B 有 `roles/resourcemanager.projectIamAdmin`，那麼能使用 A 的人就能改整個專案的 IAM。檢查時要沿著「誰能冒用誰」一路追，不能只看單一帳號的角色。

啟用 Firebase 等產品時，Google 可能自動建立服務帳號並授予角色。啟用後要重新檢查專案 IAM，看是否多了專案層級的授權。

### 停用不用的身分

服務帳號不再使用時，先停用，觀察一段時間確認沒有服務受影響，再移除角色或刪除。停用可以還原，刪除後就算重建同名帳號，也不會恢復原本的授權。

```bash
gcloud iam service-accounts disable SA_EMAIL --project=PROJECT_ID
```

如果服務帳號由 Terraform 管理，要在程式碼裡設定 `disabled = true`。只用 gcloud 手動停用的話，下次 apply 會把它改回啟用。

## 4. 網路

1. 自建 VPC 和子網路，不要用 `default` 網路。`default` 網路預設的防火牆規則允許從任何來源連 SSH 和 RDP。
2. VM 和 GKE 節點不配外部 IP，對外連線走 Cloud NAT。子網路開啟 Private Google Access，讓沒有外部 IP 的資源也能呼叫 Google API。
3. 防火牆預設拒絕所有入站連線，只開必要的連接埠和來源。來源設成 `0.0.0.0/0` 的規則，要限定 target tag，並寫下開放原因。
4. SSH 改用 IAP TCP forwarding，不要對網際網路開放 22 埠。
5. 對外服務放在 Load Balancer 後面，掛上 Cloud Armor 的安全政策。做法見下一段。
6. Cloud SQL、Memorystore 等受管服務用 Private Service Access 或 Private Service Connect 接進 VPC，不設公開 IP。
7. 只啟用需要的 API。每多啟用一個 API，就多一類可能被誤設定的資源。

### VPC 防火牆和 Cloud Armor 的分工

| | VPC 防火牆 | Cloud Armor |
| --- | --- | --- |
| 作用位置 | VPC 內 VM 的網卡，GKE 節點也算 | Google 邊緣節點，流量還沒進 VPC |
| 層級 | L3/L4 | 主要是 L7 |
| 能比對的條件 | 來源和目的 IP、protocol、port、network tag、服務帳號 | 來源 IP、ASN、國家、header、path、method、query、OWASP 簽章、rate limit |
| 保護對象 | 所有進出 VM 的流量 | 只有 external Application Load Balancer 等 proxy 型 LB 後面的 backend |

external Application Load Balancer 是 proxy。連到 GKE 節點的是 Google Front End，來源 IP 是 `130.211.0.0/22` 和 `35.191.0.0/16`，不是使用者的 IP。所以 VPC 防火牆擋不了個別使用者，要依來源、ASN 或請求內容過濾時只能用 Cloud Armor。

GKE `type: LoadBalancer` 建出來的 L4 passthrough LB 不經過 Cloud Armor 的後端安全政策。它保留使用者的來源 IP，所以改用 VPC 防火牆或 Service 的 `loadBalancerSourceRanges` 限制來源。

### 依流量類型決定預設拒絕或預設放行

最小信任原則適用於來源固定的流量：

- **VPC 防火牆**：只放行 LB 健康檢查、IAP（`35.235.240.0/20`）和內部需要的連接埠，其他全部拒絕。
- **管理端 API 和後台**：只放行公司出口 IP，或改走 IAP、SSO。
- **B2B 串接 API 和第三方回呼**：只放行對方提供的固定出口 IP。
- **`/actuator/*` 等維運端點**：不對外開放。

一般使用者用的 App 和網站 API 無法列白名單，只能預設放行，再擋掉已知的壞來源，例如雲端主機商、VPN 主機商的 ASN，加上 WAF 簽章和 rate limit。服務只做單一市場時，可以考慮只放行該國的 `origin.region_code`，但出國使用者和國外 eSIM 會被擋，要先和業務確認。

### Cloud Armor 規則的寫法

規則依 priority 由小到大比對，第一條符合的規則就決定結果，後面的規則不再比對。建議保留以下區段：

```text
100        deny    手動封鎖的 IP
200–499    allow / deny  路徑層級的白名單，例如 /admin、/api/tenant
500–999    allow   已知廠商和串接對象的固定 IP
1000–      deny    雲端主機商和 VPN 主機商的 ASN
之後       throttle / OWASP 預先設定的 WAF 規則
2147483647 allow   預設規則
```

寫規則時要注意：

1. **先用 preview 模式建立**。preview 規則不擋任何請求，用戶端照常拿到後端的回應，只在 LB 記錄的 `jsonPayload.previewSecurityPolicy` 記下「如果生效會擋」。觀察幾天，確認沒有誤擋正常串接，再用 `--no-preview` 正式啟用。啟用後被擋的請求會收到 403，記錄改寫在 `jsonPayload.enforcedSecurityPolicy`。
2. **allow 規則會跳過後面所有規則**，包括之後才加的 WAF 和 rate limit。只放行確定的固定 IP，不要放行整個雲端網段。priority 比 allow 小的 deny 規則仍然會先生效。
3. **一條進階規則最多 5 個子運算式**。`origin.asn == X` 每個算一個，所以一條規則最多放 5 個 ASN。基本規則（`--src-ip-ranges`）最多 10 個網段。建議每個廠商各開一條 allow 規則，description 寫清楚對象。
4. **啟用前先查實際流量**。從 LB 記錄找出打到服務的來源 ASN 和路徑，確認要擋的 ASN 裡沒有正常客戶的伺服器或第三方回呼。
5. **Standard 方案只能自己列 ASN**。Cloud Armor Enterprise 有 Google 維護的 `evaluateThreatIntelligence` 清單，例如 `iplist-public-clouds`、`iplist-vpn-providers`、`iplist-tor-exit-nodes`。官方說明 VPN 清單只涵蓋「low-reputation VPN providers」，不保證所有商用 VPN 都在內。
6. **ASN 封鎖擋不住住宅代理**。持有合法 token 的攻擊者換 IP 就能再進來，要配合應用層的帳號和 token 管理。
7. Cloud Armor 政策如果由 Terraform 管理，規則要改在 Terraform 裡，用 gcloud 手動加的規則會在下次 apply 時被移除。

## 5. GKE 叢集

Autopilot 預設就啟用 Workload Identity Federation、Shielded Nodes 和 Secure Boot 等多數設定，而且無法關閉。沒有特殊需求時選 Autopilot。以下主要針對 Standard 叢集。

### 建立時就要決定的設定

| 設定 | 建議 | 事後修改的代價 |
| --- | --- | --- |
| Dataplane V2 | 啟用，NetworkPolicy 才會生效 | 只能在建立叢集時啟用，要改得重建叢集 |
| 節點服務帳號 | 自建帳號，至少授予 `roles/container.defaultNodeServiceAccount` | 要建立新節點集區並遷移工作負載 |
| Secure Boot | 每個節點集區都啟用 | 要建立新節點集區並遷移工作負載 |
| 私有節點 | 啟用 | 可用 `gcloud container node-pools update --enable-private-nodes` 修改，節點會被替換 |
| 節點映像檔 | Container-Optimized OS（containerd） | 可用 `gcloud container clusters upgrade --image-type` 修改，節點會被替換 |

建立 Standard 叢集的參考指令：

```bash
gcloud container clusters create CLUSTER \
  --project=PROJECT_ID \
  --region=REGION \
  --release-channel=regular \
  --enable-dataplane-v2 \
  --enable-private-nodes \
  --enable-private-endpoint \
  --enable-master-authorized-networks \
  --enable-fleet \
  --workload-pool=PROJECT_ID.svc.id.goog \
  --workload-metadata=GKE_METADATA \
  --service-account=NODE_SA_EMAIL \
  --shielded-secure-boot \
  --shielded-integrity-monitoring \
  --anonymous-authentication-config=LIMITED \
  --no-enable-insecure-binding-system-authenticated \
  --no-enable-insecure-binding-system-unauthenticated \
  --no-enable-insecure-kubelet-readonly-port
```

這組參數關閉控制平面的外部 IP 端點，authorized networks 不放任何外部網段，並把叢集註冊到同專案的 fleet。人員和 CI 都透過 Connect Gateway 連線，做法見下一段。

### 用 Connect Gateway 連線

建議所有人員和 CI 都透過 Connect Gateway 存取叢集，不直接連控制平面的 IP。Connect Gateway 用 Google 身分驗證，請求經 Google 的服務轉到叢集，所以：

- 控制平面可以只留私有端點，不必對網際網路開放，也不必維護公司出口 IP 的 authorized networks。
- 不需要 VPN、bastion 或 jump server 才能執行 `kubectl`。
- 能不能連線由 IAM 決定，人員離職時移出群組就失去存取權。

設定步驟：

1. 啟用 API。

   ```bash
   gcloud services enable --project=PROJECT_ID \
     connectgateway.googleapis.com gkeconnect.googleapis.com \
     gkehub.googleapis.com cloudresourcemanager.googleapis.com
   ```

2. 把叢集註冊到 fleet。新叢集在建立時加 `--enable-fleet`；用 Terraform 的話，在 `google_container_cluster` 加上 `fleet { project = PROJECT_ID }`。
3. 授予 IAM 角色給群組或 CI 的服務帳號。`roles/gkehub.viewer` 用來取得 kubeconfig，再依需要選一個 gateway 角色：

   | 角色 | 用途 |
   | --- | --- |
   | `roles/gkehub.gatewayReader` | 唯讀 |
   | `roles/gkehub.gatewayEditor` | 讀寫 |
   | `roles/gkehub.gatewayAdmin` | 讀寫，外加 `kubectl exec`、`attach`、`cp` |

   Gateway 角色只決定能不能經 gateway 連到叢集。進入叢集後能做什麼，仍由 GKE 的 IAM 角色和 Kubernetes RBAC 決定。

4. 取得 kubeconfig。context 名稱會是 `connectgateway_PROJECT_ID_REGION_MEMBERSHIP`。

   ```bash
   gcloud container fleet memberships get-credentials MEMBERSHIP --project=PROJECT_ID
   ```

每個 `kubectl` 請求會多一段經過 gateway 的延遲。官方數字是 p95 低於 500 ms、p99 低於 1 秒，日常操作感受不大，大量連續呼叫的自動化腳本會慢一些。

在 Pi 設定 `PI_KUBE_CONTEXT_PREFIX=connectgateway_`，Agent 的線上調查工具就只會使用 Connect Gateway 的 context。

### 控制平面存取

1. 不採用 Connect Gateway 時，Google 建議只用 DNS 端點存取控制平面（`--enable-dns-access --no-enable-ip-access`）。必須保留 IP 端點時，用 authorized networks 限定來源網段。
2. 匿名存取設為 `LIMITED`，只開放 `/healthz`、`/livez` 和 `/readyz` 三個健康檢查端點。這個設定需要 GKE 1.32.2-gke.1234000 以上；1.35.0-gke.1171000 以後新建的叢集預設就是 `LIMITED`，較早建立的叢集要自己改。
3. 關閉 insecure RBAC binding，禁止新增綁定到 `system:authenticated`、`system:unauthenticated` 和 `system:anonymous` 的 RoleBinding。`system:authenticated` 包含任何登入 Google 帳號的人，不限你的組織。這個設定不會刪除已經存在的非預設綁定，要另外找出來移除。
4. 停用 client certificate、basic auth 和 legacy ABAC。人員用 gcloud 取得的 token 驗證，用 RBAC 授權。

### 工作負載身分

啟用 Workload Identity Federation for GKE，每個節點集區設定 `GKE_METADATA`。Pod 改由 GKE metadata server 取得自己 Kubernetes ServiceAccount 對應的身分，拿不到節點服務帳號的權限。

使用 `hostNetwork: true` 的 Pod 不經過 GKE metadata server，會直接拿到節點服務帳號的權限。WebRTC 媒體伺服器等需要 host network 的服務會遇到這個情況。所以節點服務帳號只給記錄、監控和拉映像檔需要的角色，不要為了方便替它加權限。

### 網路隔離

NetworkPolicy 需要 Dataplane V2 或 Calico 才會生效。叢集沒有啟用這兩者時，NetworkPolicy 物件建得起來，但不會擋任何流量，要用 `gcloud container clusters describe` 確認 `networkConfig.datapathProvider` 或 `networkPolicy.enabled`。

在每個 namespace 先放一條預設拒絕入站的政策，再依服務需要逐條放行。

### Pod Security Admission

GKE 1.25 起內建 `PodSecurity` admission controller，但它只檢查有加 `pod-security.kubernetes.io/*` label 的 namespace。沒有 label 的 namespace 不受任何限制。

1. 應用的 namespace 先加 `warn` 和 `audit`，這兩種模式只產生警告和 audit 紀錄，不會擋部署。
2. 修正違規的工作負載後，再加 `enforce=baseline` 或 `enforce=restricted`。`enforce` 會直接拒絕不符合的 Pod。
3. GKE 會忽略 `kube-system` 上的 PSA label，系統元件不受影響。需要 host network 或 privileged 的 namespace 維持 `privileged`，並寫下原因。

```bash
kubectl label namespace APP_NAMESPACE \
  pod-security.kubernetes.io/warn=restricted \
  pod-security.kubernetes.io/audit=restricted
```

如果 namespace 由 Argo CD 或 Helm 建立，label 要寫進 GitOps 設定。手動加的 label 會被下次同步覆蓋。

### 版本與弱點

1. 加入 release channel，讓 GKE 自動升級控制平面和節點。維護時段排在有人能處理問題的時間。
2. GKE 內建的工作負載弱點掃描已經停止服務。容器映像檔弱點改用 Artifact Analysis 掃描 Artifact Registry，或用 Security Command Center 的弱點評估。兩者都另外計費。
3. 要限制只能部署經過驗證的映像檔，可以使用 Binary Authorization。

## 6. 資料與機密

1. Cloud Storage 開啟 uniform bucket-level access 和 public access prevention。需要讓外部下載檔案時，用 signed URL，不要把 bucket 設成公開。
2. Cloud SQL 只用私有 IP，連線透過 Cloud SQL Auth Proxy 或語言連接器，並啟用 IAM 資料庫驗證。
3. 機密放在 Secret Manager。GKE 工作負載透過 Workload Identity 讀取，或用 Secret Manager add-on 掛成檔案。只有應用程式無法修改時，才同步成 Kubernetes Secret，例如用 External Secrets Operator。
4. Google 預設會加密所有靜態資料。法規要求自管金鑰時，再用 Cloud KMS 設定 CMEK 或 GKE 的應用層 Secret 加密。金鑰被停用或刪除時，依賴它的資源會無法讀取，金鑰的 IAM 要比資料本身更嚴。

## 7. 記錄與偵測

1. Admin Activity 和 System Event 稽核記錄一定會寫入，無法關閉。Data Access 稽核記錄除了 BigQuery 以外預設關閉，要針對存放敏感資料的服務手動開啟。開啟後記錄量會增加，費用也會跟著增加。
2. 在組織或資料夾層級建立 aggregated sink，把稽核記錄集中送到記錄專案，設定保存期限。需要防竄改時，對記錄 bucket 加上保留鎖。
3. 啟用 Security Command Center，把 finding 接到通知管道。
4. 設定 Essential Contacts，讓安全性通知寄到團隊信箱，不要只寄給個人。
5. 對 IAM 政策變更、服務帳號金鑰建立、防火牆規則變更、授予 Owner 角色等事件建立記錄型告警。
6. 每個專案都設定帳單預算和告警。帳號被盜後常被拿來挖礦，費用暴增往往是最早出現的徵兆。預算只寄告警，不會停止花費。

## 8. 用 Terraform 管理

1. Terraform state 放在專屬專案的 Cloud Storage bucket，開啟版本控制，只讓 CI 身分和少數管理員存取。state 可能含有機密，權限要等同 prod 管理權。
2. CI 用 Workload Identity Federation 取得短期憑證，不要存放服務帳號金鑰。
3. Terraform 執行身分的權限依 root 拆開。一個能改所有專案 IAM 的 runner，被攻破時等於整個環境被接管。
4. 只透過 pipeline 套用變更。手動用 gcloud 改過的設定，下次 apply 可能被改回去，也可能讓 plan 出現 drift。緊急手動修改後，要把同樣的設定補回程式碼。
5. apply 前逐一檢查每個環境的 plan，確認沒有非預期的 replace 或 destroy。節點集區的部分欄位一改就會重建整個集區。

### Project factory

不要每開一個專案就手動做一次第 1 到 4 節和第 7 節。把專案層級的基準寫成一個 Terraform 模組，每開一個新專案就呼叫一次。範例在 [`examples/gcp-project-factory`](examples/gcp-project-factory/)，包含：

- 專案建在指定資料夾下，不建立 `default` 網路，開啟刪除保護。
- 只啟用需要的 API。
- 資料夾無法設定組織政策時，可選擇在專案層級設定。
- 只授權給 Google 群組，拒絕基本角色；每個工作負載一個服務帳號，不建立金鑰。
- 自建 VPC、Private Google Access、預設拒絕入站的防火牆、Cloud NAT。
- Data Access 稽核記錄、集中記錄 sink、帳單預算和 Essential Contacts。

組織政策盡量設在資料夾層級，讓所有新專案自動繼承。模組裡的專案層級政策只是資料夾無法設定時的備案。

要更完整的實作，可以參考 Google 的 [Cloud Foundation Fabric](https://github.com/GoogleCloudPlatform/cloud-foundation-fabric) 和 [terraform-google-project-factory](https://github.com/terraform-google-modules/terraform-google-project-factory)。

## 9. 定期檢查

下表的指令都是唯讀的，可以排進每季的檢查清單。

| 檢查項目 | 指令 |
| --- | --- |
| 生效的組織政策 | `gcloud org-policies list --organization=ORGANIZATION_ID` |
| 專案層級的 IAM 綁定 | `gcloud projects get-iam-policy PROJECT_ID` |
| 使用者管理的服務帳號金鑰 | `gcloud iam service-accounts keys list --iam-account=SA_EMAIL --managed-by=user` |
| 來源為任何位址的防火牆規則 | `gcloud compute firewall-rules list --project=PROJECT_ID --format="table(name,sourceRanges.list(),allowed[].map().firewall_rule().list(),targetTags.list())"` |
| 專案啟用的 API | `gcloud services list --enabled --project=PROJECT_ID` |
| 帳單預算 | `gcloud billing budgets list --billing-account=BILLING_ACCOUNT` |
| Cloud Armor 規則和 preview 狀態 | `gcloud compute security-policies describe POLICY --project=PROJECT_ID --format="table(rules.priority,rules.action,rules.preview,rules.description)"` |
| 未掛 Cloud Armor 的 backend | `gcloud compute backend-services list --project=PROJECT_ID --format="table(name,loadBalancingScheme,securityPolicy.basename())"` |
| 叢集安全設定 | `gcloud container clusters describe CLUSTER --region=REGION --project=PROJECT_ID --format="yaml(privateClusterConfig,controlPlaneEndpointsConfig,anonymousAuthenticationConfig,rbacBindingConfig,workloadIdentityConfig,networkConfig.datapathProvider,networkPolicy,shieldedNodes)"` |
| 已註冊到 fleet 的叢集 | `gcloud container fleet memberships list --project=PROJECT_ID` |
| 節點集區的身分與 Secure Boot | `gcloud container node-pools list --cluster=CLUSTER --region=REGION --project=PROJECT_ID --format="table(name,config.serviceAccount,config.workloadMetadataConfig.mode,config.shieldedInstanceConfig.enableSecureBoot)"` |
| namespace 的 PSA label | `kubectl get namespaces --show-labels` |
| 綁定到廣泛群組的 RBAC | `kubectl get clusterrolebindings,rolebindings -A -o wide` 後篩選 `system:authenticated`、`system:unauthenticated` |

在 Pi 裡可以直接要求審查，例如：

> 唯讀檢查 PROJECT_ID 的 GCP 安全設定，包含 GKE 叢集，依影響排序列出風險。

Agent 會使用 [`gcp-project-security-review`](../.agents/skills/gcp-project-security-review/SKILL.md)。這個 Skill 的部分資料來源需要專案已啟用 Cloud Asset API 和 Security Command Center，沒啟用時會在報告裡列為缺口。沒有回報風險不代表環境安全，只代表檢查範圍內沒有發現。

## 參考資料

- [Google Cloud security baseline organization policies](https://docs.cloud.google.com/resource-manager/docs/secure-by-default-organizations)
- [Harden your cluster's security](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/hardening-your-cluster)
- [Best practices for GKE RBAC](https://docs.cloud.google.com/kubernetes-engine/docs/best-practices/rbac)
- [About Workload Identity Federation for GKE](https://docs.cloud.google.com/kubernetes-engine/docs/concepts/workload-identity)
- [Connect gateway overview](https://docs.cloud.google.com/kubernetes-engine/enterprise/multicluster-management/gateway)
- [Set up the Connect gateway](https://docs.cloud.google.com/kubernetes-engine/enterprise/multicluster-management/gateway/setup)
- [Apply Pod Security Standards using PodSecurity](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/podsecurityadmission)
- [Vulnerability scanning removal from GKE](https://docs.cloud.google.com/kubernetes-engine/docs/deprecations/vulnerability-scanning-gkee)
- [Cloud Audit Logs overview](https://docs.cloud.google.com/logging/docs/audit)
- [Cloud Armor custom rules language reference](https://docs.cloud.google.com/armor/docs/rules-language-reference)
- [Cloud Armor Threat Intelligence](https://docs.cloud.google.com/armor/docs/threat-intelligence)
- [Terraform best practices on Google Cloud](https://cloud.google.com/docs/terraform/best-practices/general-style-structure)
