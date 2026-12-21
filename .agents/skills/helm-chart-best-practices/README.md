# Helm Chart Best Practices

這個 skill 提供一般 Helm chart 與 chart consumer 的 values、schema、templates、
dependencies、render、相容性和 release 流程；詳細規則見 [`SKILL.md`](SKILL.md)。
不預設 chart 必須共用，也不預設會渲染 Deployment、KEDA 或特定 GitOps 資源。

## 流程

1. 確認 chart／consumer owner、repository、branch、版本及目標環境；讀 Chart.yaml、
   dependencies、values、schema（若有）、templates、tests 與 consumers。
2. 追查 effective values 到 rendered manifests，辨識 default、wrapper、service 與
   GitOps 注入值；釐清 public API、相容性與 migration。
3. 對已授權檔案做最小修改；用目標 repository 支援的 lint、schema、helm template、
   正／負向案例與適用的 consumer profiles 驗證實際 changed behavior。
4. Release note 依 exact source/tag diff 與驗證證據撰寫；render 不代表 live readiness。

## 使用方法與官方建議

- [`references/helm-chart-best-practice-baseline.md`](references/helm-chart-best-practice-baseline.md)：
  researcher 查核的 Helm 官方建議，涵蓋 chart／app version、values/schema、helpers、
  dependency lock、globals、穩定 selectors、RBAC、CRD 與 hook lifecycle；附官方來源。
- [`references/helm-usage-and-validation.md`](references/helm-usage-and-validation.md)：
  lint／template 能證明什麼、dependency build／update 的副作用、版本與 capabilities
  假設，以及 defaults、profiles、consumer、正／負向 render 的驗證方式。
- 官方 best practice 不等於所有 chart 的強制規則；沿用 target 支援的 Helm 版本與
  repository contract，不順便改 chart format、values API 或 release 流程。
- `helm test` 會執行叢集測試資源；install／upgrade dry-run 不是預設本機驗證。
  本機 render 不證明 API admission、CRD/hook 執行或 live readiness，輸出也可能含秘密。

## 特定情境參考

- [`references/configuration-layering.md`](references/configuration-layering.md)：共用 defaults、
  環境差異、subchart scope、Argo CD 覆寫順序，以及直接讀 YAML 的 CI consumers。
  設定整理需逐環境比對有效值與 render；涵蓋 list replacement、null、false／zero 與 anchors，
  不把一般 YAML merge 當成 Helm render，也不因文字重複就合併不同生命週期的設定。
  採用 environment-overlay GitOps 範例版面時，跨環境共用的部署預設放在所屬 `values.yaml`，環境檔只留差異；
  應用 config 集中在 `app-config/`，不與部署設定混放。保留 discovery marker，
  依實際宣告驗證所有環境，不限 dev／qa／prod；既有 legacy config 不代表可新增混放檔。

- [`references/api-and-values-contract.md`](references/api-and-values-contract.md)、
  [`references/compatibility-and-review.md`](references/compatibility-and-review.md)：有相同 application-chart contract 時使用。
- [`references/keda-autoscaling-contract.md`](references/keda-autoscaling-contract.md)：適用的 KEDA 功能。
- [`references/release-notes.md`](references/release-notes.md)：共用 chart release。
- [`scripts/render_compare.ts`](scripts/render_compare.ts)：比對 base ref 與工作區在多個 target／環境的
  render 差異，排除 chart 版本 label 與 checksum、遮蔽 Secret 值，並可從 chart source ref 打包私有
  dependency，不需要 registry 登入。`--allow` 列出預期差異，其餘標成 unexpected。
- [`references/validation.md`](references/validation.md) 與
  [`scripts/render_summary.ts`](scripts/render_summary.ts)：application-chart 專用 render matrix／摘要工具；
  其他 chart 依自身資源種類與約定驗證，不套用固定環境或 helper。

不執行 mutating Helm／kubectl／Argo CD 操作，不讀 secrets；只修改核准且 owned 的 repository files。
