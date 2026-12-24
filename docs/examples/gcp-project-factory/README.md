# GCP project factory 範例

這是 [GCP 安全基準](../../gcp-security-baseline.md) 第 8 節的 Terraform 範例。每開一個新專案就呼叫一次這個模組，建立時就套上安全基準，不必在 Console 手動設定。

範例只做過 `terraform fmt`、`terraform validate` 和 mock provider 的 plan，沒有對真實環境跑過 plan 或 apply。用在自己的組織前，請先在 dev 資料夾試行。

## 結構

```text
gcp-project-factory/
├── modules/project-factory/   # 可重用模組，不設定 provider 和 backend
│   ├── main.tf                # 專案、API、Essential Contacts
│   ├── org_policy.tf          # 專案層級組織政策（資料夾沒設定時才用）
│   ├── iam.tf                 # 群組授權、工作負載服務帳號、Data Access 稽核記錄
│   ├── network.tf             # 自建 VPC、預設拒絕的防火牆、Cloud NAT
│   ├── logging_budget.tf      # 記錄 sink、預算告警
│   ├── variables.tf
│   ├── outputs.tf
│   └── versions.tf
└── environments/prod/         # 一個環境一個 root，各自有 state 和 tfvars
    ├── backend.tf
    ├── versions.tf
    ├── main.tf
    ├── variables.tf
    └── terraform.tfvars
```

要加 dev 或 qa，就複製一份 `environments/prod` 成新的 root，所有值在該環境的 `terraform.tfvars` 裡明確寫出來。不要讓 dev 和 prod 共用或互相繼承設定。

## 模組會建立的資源

| 項目 | 設定 |
| --- | --- |
| 專案 | 放在指定資料夾下，不建立 `default` 網路，`deletion_policy = "PREVENT"` |
| API | 只啟用基準 API 和 `activate_apis` 列出的 API，destroy 時不停用 |
| 組織政策 | `enforce_project_org_policies = true` 時，在專案層級設定 SA 金鑰、外部 IP、OS Login、公開 bucket、Cloud SQL 公開 IP 等限制 |
| IAM | 只授權給 Google 群組；variable validation 拒絕 Owner、Editor、Viewer；用 `google_project_iam_member` 加法式授權，不接管整個 IAM policy |
| 服務帳號 | 每個工作負載一個，不建立金鑰 |
| 網路 | custom-mode VPC、Private Google Access、VPC Flow Logs；防火牆預設拒絕入站，只放行 LB 健康檢查和 IAP SSH 網段；每個區域一個 Cloud NAT |
| 稽核記錄 | 對指定服務開啟 Data Access 記錄；可選擇建立送往集中記錄 bucket 的 sink |
| 預算 | 每月預算和告警門檻 |
| 通知 | Essential Contacts 寄到團隊信箱 |

模組不處理 GKE 叢集、Cloud Armor 和 Secret Manager 內容。這些依服務需要另外寫在各自的 root 裡。

## 使用前要準備

1. **資料夾和組織政策**：建議在資料夾層級設定組織政策，讓模組的 `enforce_project_org_policies` 維持 `false`。資料夾沒辦法設定時才改成 `true`，此時執行身分需要組織層級的 `roles/orgpolicy.policyAdmin`。
2. **執行身分的權限**：資料夾上的 `roles/resourcemanager.projectCreator`、帳單帳戶上的 `roles/billing.user` 和 `roles/billing.costsManager`。CI 用 Workload Identity Federation 取得憑證，不要用服務帳號金鑰。
3. **State bucket**：放在專屬的管理專案，開啟物件版本控制，只讓 CI 和少數管理員存取。把 `backend.tf` 的 `TF_STATE_BUCKET` 換成實際的 bucket。
4. **集中記錄**：組織或資料夾已經有 aggregated sink 時，`log_sink_destination` 設成 `null`。要用這個模組建立 sink 時，輸出的 `log_sink_writer_identity` 要在記錄專案的 root 授予 `roles/logging.bucketWriter`。
5. **佔位值**：`terraform.tfvars` 裡的專案 ID、資料夾 ID、帳單帳戶、群組和信箱都是範例，要全部換掉。

## 執行

```bash
cd environments/prod
terraform init
terraform fmt -check
terraform validate
terraform plan
```

逐項檢查 plan，確認沒有非預期的 replace 或 destroy，再透過 CI pipeline 套用。

## 注意事項

- `google_project` 的 `deletion_policy = "PREVENT"` 會讓 destroy 失敗，避免誤刪專案。真的要刪除時，先改成 `DELETE` 並另外審查。
- 預算只會寄告警，不會停止花費。
- 防火牆的 `deny_all_ingress` 規則有開 log，被擋的流量多時會增加記錄費用，可以視情況關掉 `log_config`。
- VPC Flow Logs 的取樣率是 0.5，流量大的專案可以調低。
