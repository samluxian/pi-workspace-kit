# Kubernetes Platform Guidance

這個 skill 提供 Kubernetes 資源設定、workload、Helm／GitOps 關聯、平台交付與故障排查的
證據優先流程；詳細規則見 [`SKILL.md`](SKILL.md)。不限 platform 元件，service-owned
manifest／values 只在使用者指明其 owning repository 與修改範圍時處理。

## 流程

1. 區分解釋、診斷或 repository 修改；確認 context、namespace、環境、資源與 desired-state owner。
2. 依需要追查 manifest、chart、GitOps、CI、render、Argo CD、live object 與 runtime，
   不把 source／render 當成部署事實。
3. 服務／API 故障使用統一排查流程：症狀 → source 呼叫鏈 → desired state → live 配置 →
   runtime 身分／依賴拒絕。只做有範圍的唯讀查詢，列出證據、假設與缺口；有安全且能區分
   原因的檢查就繼續，不把第一個假設當成結論。
4. 已授權的修改只動 owned repository files；驗證 syntax、適用的 render／discovery、
   repository tests 與最終 diff。不能執行叢集或遠端 mutation。

## 使用方法與官方建議

- [`references/kubernetes-best-practice-baseline.md`](references/kubernetes-best-practice-baseline.md)：
  researcher 查核的 Kubernetes 官方基準，涵蓋 requests/limits、probes、selectors、
  rollout/PDB、topology、autoscaling、Pod security、RBAC 與 NetworkPolicy；附官方來源。
- [`references/kubernetes-usage-and-validation.md`](references/kubernetes-usage-and-validation.md)：
  context/version 查核、症狀對應的唯讀證據、bounded logs／metrics，以及
  schema、render、admission、controller、runtime 各層驗證的限制。
- [`references/service-diagnosis.md`](references/service-diagnosis.md)：服務問題的單一流程與
  工具選擇；涵蓋 INFO-level 業務錯誤、multipart／GraphQL log schema、配置身分與實際身分、
  Secret 引用邊界、TLS 與後端錯誤分流，以及 live 配置／rollout／功能三階段驗收。
  環境證據由主 agent 直接用有範圍、欄位化的唯讀 CLI 查詢。
  不新增廣泛掃描或讀取秘密的一鍵工具，也不保存私人 incident 證據。
- [`scripts/workload_usage_report.ts`](scripts/workload_usage_report.ts)：從 Cloud Monitoring 讀取歷史
  CPU／memory 用量，輸出 per-pod 與 HPA 平均視角的百分位、啟動用量與模擬門檻超標時間，供
  request／HPA 調整使用。一律以 `--context` 指定 context；若設定 `PI_KUBE_CONTEXT_PREFIX`（例如只允許 GKE Connect Gateway 的 `connectgateway_`），依該限制。
- [`references/gke-platform-guidance.md`](references/gke-platform-guidance.md)：選讀的 Google Cloud
  官方建議，區分 Standard／Autopilot、admitted resources、Workload Identity Federation、
  dataplane 與 upgrade 行為；不把 GKE 慣例套到其他叢集。
- PDB 不保證所有中斷或 rollout 的可用性；NetworkPolicy 有宣告不代表已生效。
  `kubectl diff`／server dry-run 需要 write-equivalent 授權，不當成純唯讀驗證；
  不執行 exec/debug、建立測試 Pod、讀 Secret 或輸出 raw kubeconfig。

## 特定情境參考

- [`references/gitops-configuration-and-lifecycle.md`](references/gitops-configuration-and-lifecycle.md)：
  Terraform／Helm／Argo CD ownership、App of Apps 與 ApplicationSet 的取捨、parent prune、
  child autosync、finalizer 及資源保留的差異。設定整理需檢視每個環境的 Application
  新增／移除與身分；root 刪除、Namespace／PVC 生命週期需獨立審查，不默認全部自動化。
  採用 environment-overlay GitOps 範例版面時，共用部署設定放在所屬 `values.yaml`，環境檔只留差異，應用 config 放在
  `app-config/`，與部署設定分開。搬移設定前確認載入順序與 discovery marker，
  驗證所有實際環境，避免刪除空環境檔造成 Application 被移除。

[`references/keda-implementation.md`](references/keda-implementation.md) 只適用於對應
KEDA platform installation／prerequisite，其他 chart 行為交由
[`helm-chart-best-practices`](../helm-chart-best-practices/SKILL.md) 判斷。使用目標 repository
自有的 preflight 與 render 工具（若有）。報告需分開已驗證與尚未驗證的 runtime 狀態。
