# Pi Workspace Kit

Pi Workspace Kit 讓多個 Git 專案共用一套 Pi Coding Agent 設定。你可以在同一個工作區查後端、改前端、整理 MR，各專案保留自己的分支、工具和工作紀錄。

假設訂單列表翻到第二頁時出現重複資料，你可以先請 Pi 比對兩個專案：

> 比對 orders-api 回傳的分頁游標和 storefront 送出的查詢參數。找出哪裡重複取資料，兩邊都先不要改。

如果確認是前端沿用了上一頁的游標，再指定修改範圍：

> storefront/ 修正游標更新邏輯，補上連續翻頁的回歸測試。不要改 orders-api，也先不要 commit。

[安裝](#安裝) · [指定專案](#指定專案) · [日常用法](#日常用法) · [接續工作](#接續工作) · [更新與排錯](#更新與排錯)

## 安裝

把 `pi-workspace-kit` 和要處理的專案放在同一層。Pi 從工作區根目錄啟動，`make` 指令則在 `pi-workspace-kit/` 裡執行。

```text
workspace/
├── pi-workspace-kit/
├── orders-api/
└── storefront/
```

以下以 Linux 或 WSL 為例。先備妥 Git、Bash、GNU Make、GNU `realpath` 和 `find`、Node.js 24.12+（25 系列需 25.2+）、npm，並確認終端機能啟動 `pi`。

執行 `make workspace-init` 即可完成安裝與檢查。它會連結工作規則、Skills 和 `~/.kube/kuberc`，啟用本機記憶，並連網安裝擴充套件、`pi-web-access` 和 GCP 事故工具。安裝不會登入雲端或授予叢集權限。

> 如果已有自訂擴充套件，請先備份工作區的 `.pi/extensions/`。安裝器會重建受管目錄，並替換 `.pi/extensions/` 下的 `package.json`、`package-lock.json` 和 `node_modules/`。

```bash
make workspace-init
```

安裝後執行 `make start`，先看工作摘要，再從上一層目錄啟動 Pi。若工作區不在上一層，請在兩個指令後都加上 `WORKSPACE_ROOT=/path/to/workspace`。

## 指定專案

在 Pi 輸入 **`專案名稱/ 任務`**。把範例中的 `orders-api` 換成你的 Git 專案目錄名：

> orders-api/ 訂單列表在哪裡決定排序？找出相關程式和測試，只說明，不改檔。

專案名稱太長，可以在工作區根目錄建立 `.pi-repo-aliases.json`：

```json
{
  "api": "orders-api",
  "web": "storefront"
}
```

之後輸入 `api/ 檢查分頁測試` 就能指定 `orders-api`。實際目錄名稱優先於別名。只輸入部分名稱時，Pi 不會自行挑選專案。別名檔只放在本機，不要填入機密資料。

跨專案時，請列出哪些專案能讀、哪些能改。要求審查不代表同意改檔，要求提交也不包含推送或建立 MR。[工作區規則](AGENTS.md) 約束 Agent 的行為，不提供系統層的權限隔離。請只載入可信任的設定，並使用最小必要權限。

## 日常用法

直接說明問題和驗收條件，不必指定 Skill。以下範例沿用上面的別名。

| 任務 | 在 Pi 輸入 |
| --- | --- |
| [比較設計](.agents/skills/software-architecture/SKILL.md) | `api/ 通知失敗不能影響下單。比較同步重試和事件佇列，推薦一種並說明原因。` |
| [重構](.agents/skills/refactoring/SKILL.md) | `web/ 抽出購物車金額計算，用現有測試確認四捨五入的結果不變。` |
| [審查變更](.agents/skills/code-review/SKILL.md) | `web/ 檢查這次修改會不會重複送出訂單，指出觸發條件和程式位置。` |
| [撰寫 MR](.agents/skills/mr-summary/README.md) | `web/ 跟本機 main 比較，寫英文 MR 標題和一段說明，保留游標的行為差異。` |
| [精簡文案](.agents/skills/plain-writing/SKILL.md) | `把下面這段改成台灣繁中，保留設定鍵、預設值和例外條件。` |
| [調查線上異常](.agents/skills/sre-investigation/SKILL.md) | `唯讀查詢測試環境的訂單服務，比對發布前後各 15 分鐘的 5xx 分布。` |

其他流程見 [Skills 目錄](.agents/skills/)，包括[文件整理](.agents/skills/repo-docs-refresh/README.md)、[Kubernetes](.agents/skills/kubernetes-platform-guidance/README.md)、[Helm](.agents/skills/helm-chart-best-practices/README.md) 和 [Terraform](.agents/skills/terraform-workflow-guidance/README.md)。Agent 不執行線上 Kubernetes 變更或 Terraform apply。

### 怎麼看驗證提醒

在同一輪工作裡，如果 `npm test` 失敗，改完程式後只跑了 `npm run lint`，[驗證追蹤器](extensions/proactive-agent/tracker.ts) 仍會提醒你重跑測試。

它只辨識 Pi 互動模式裡的 `edit`、`write` 和部分 `bash` 指令。複雜的 Shell 指令或其他工具做的修改可能漏掉。沒有提醒不代表測試已涵蓋這次變更。

## 接續工作

初始化後，Pi 可以按專案記錄已驗證的進度。唯讀查詢不會建立進度紀錄。這次不想保存，直接說「這次不要記錄」。

隔天輸入 `/resume-work orders-api` 查看未完成的工作。下一句輸入「繼續」，Pi 就會帶入這次選取的背景。如果改問別的事，就不會沿用這次選取。

想長期保留一個決策或驗證方法，請明確說「記住」，並指出依據。例如：

> api/ 記住分頁測試要包含建立時間相同的訂單，附上剛才重現問題的條件。

工程知識超過[複查期限](config/memory-policy.json)後不再自動引用，仍可手動查詢。記憶存在工作區的 `.pi/work/`，不要提交或同步。歷史紀錄不能取代目前的程式碼、測試結果或操作授權。

| 在 Pi 輸入 | 查看內容 |
| --- | --- |
| `/today`、`/tasks`、`/blocked` | 今日摘要、未完成工作、受阻項目 |
| `/history orders-api validation` | 訂單服務保存過的驗證方法 |
| `/catalog`、`/memory health` | 服務關聯、記憶複查狀態 |
| `/automation`、`/wrap-up` | 重複工作、收工摘要 |

要在晨報裡看 Git 統計，從 `pi-workspace-kit/` 執行以下指令。它只查看列出的本機專案，不執行 fetch。

```bash
PI_WORK_REPOS=orders-api,storefront make briefing
```

## 更新與排錯

**改了設定，Pi 還在用舊版？** `AGENTS.md` 和 Skills 使用符號連結，執行 `/reload` 即可。[Extensions](extensions/) 是複製安裝，請先重跑 `make workspace-init`，再執行 `/reload`。

**安裝中斷？** 如果同名的擴充套件目錄不在管理清單內，安裝器會停止。先確認目錄歸屬並備份，排除衝突後重跑。安裝失敗時，部分變更可能已生效。

**只想檢查安裝狀態？** 執行 `make workspace-check`。它只讀取本機設定，不驗證雲端權限、叢集連線或模型選用的 Skill。

### 維護與選用工具

執行 `make help` 查看[可用指令](Makefile)。`make extensions-update` 會先跑[完整初始化](scripts/init-workspace.sh)，再連網更新已安裝的 Pi 擴充套件。只想載入本機修改時，不需要執行它。

[Pi 設定範例](config/pi-settings-baseline.json) 不會自動套用。[Ubuntu / WSL 終端機設定](scripts/setup-ubuntu-shell.sh) 另行安裝，會修改 `~/.bashrc`；使用 `--install-tools` 還需要 sudo 和網路。先執行 `bash scripts/setup-ubuntu-shell.sh --help` 查看選項。

線上調查工具支援 GitLab 與 GitHub，分別使用既有的 `glab`、`gh` 登入；呼叫時以 `--forge gitlab` 或 `--forge github` 指定。要限制可用的 kubectl context（例如只允許 GKE Connect Gateway），設定 `PI_KUBE_CONTEXT_PREFIX=connectgateway_`。服務負責人和 runbook 提示可放在本機的 `config/alert-services.json`，此檔已列入 `.gitignore`。

工作規則預設以台灣繁中回覆，部分 Skills 附有範例版面（環境 overlay 的 GitOps 設定、Terraform root 結構），只在目標 repository 相符時套用。

初始化會設定 [kubectl 別名](config/kuberc)。若 kubectl 支援 `kuberc` v1beta1，確認目前 context 後，可自行執行 `kubectl argocd`，將 `argocd` 命名空間的 `svc/argocd-server` 從連接埠 80 轉到本機 8080。按 `Ctrl+C` 關閉。

修改設定庫後，可執行 `npm ci --ignore-scripts` 安裝開發依賴，再用 `make check` 進行型別檢查和[本機測試](tests/)。預設會驗證鎖定版本的 Pi；要測試其他版本，請將 `PI_TEST_CORE` 指向該版本 `dist/core` 的絕對路徑。

## 授權

[MIT](LICENSE)
