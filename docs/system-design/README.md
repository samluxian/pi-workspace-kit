# 系統設計入門教材

這套教材用一個虛構的午餐 App「Lunch Roulette」，從第一天上線一路講到每天有上百萬人使用。每一課都從一個具體的問題開始：網站變慢了、伺服器掛了、資料庫撐不住了，再介紹用來解決這個問題的元件，以及它帶來的新問題。

讀完之後，你應該能看懂一張常見的後端架構圖，知道每個方塊為什麼在那裡，也能說出拿掉它會發生什麼事。

## 適合誰

- 讀完[網路基礎教材](../networking/README.md)，想知道「網站背後的系統」怎麼組成的人。
- 會寫一點程式，但只做過單台伺服器加一個資料庫的人。
- 準備系統設計面試，想先把各元件的用途和取捨弄清楚的人。

不需要會任何特定的程式語言或雲端平台。動手做的部分大多是紙筆計算，少數實驗用到 Python 3。

## 怎麼讀

請依照順序讀，後面的課會延續前面 Lunch Roulette 的架構。每一課的結構和網路教材相同：

| 段落 | 用途 |
| --- | --- |
| 學完這節你能 | 這一課的目標 |
| 開始前 | 需要先讀過哪幾課 |
| 本節新名詞 | 先認識名詞，每個都有白話解釋 |
| 概念 | 從 Lunch Roulette 遇到的問題出發，說明解法和代價 |
| 動手做 | 紙筆估算或在自己電腦上跑的小實驗 |
| 常見誤解 | 初學者最容易想錯的地方 |
| 自我檢測 | 先自己回答，再展開答案 |
| 重點 | 三到五句話的總結 |

幾個建議：

1. 每一課都問自己兩個問題：**這個元件解決什麼問題？它帶來什麼新問題？** 系統設計沒有免費的元件。
2. 數字只求數量級正確。系統設計時，知道「大約是 10 毫秒還是 1 秒」比知道「是 12 還是 15 毫秒」重要得多。
3. 已經在網路教材學過的內容（負載平衡、CDN、逾時、重試）這裡只會簡短複習，並附上連結。

## 開始前的準備

需要跑程式的實驗會用到 Python 3。在終端機輸入下面的指令，看到版本號碼就代表已經安裝：

```bash
python3 --version    # Windows 請輸入 python --version
```

沒有安裝也沒關係，每個實驗都附上預期的結果，可以只讀不做。

## 故事背景：Lunch Roulette

公司同事每天中午都在煩惱吃什麼。Lunch Roulette 讓一群人建立「午餐團」，App 從附近的餐廳隨機抽一家，大家可以投票、留言，吃完再上傳照片和評分。

| 階段 | 使用者 | 這時候的問題 | 對應課程 |
| --- | --- | --- | --- |
| 第一天 | 一個辦公室，50 人 | 能動就好 | 1 |
| 第一個月 | 幾千人 | 伺服器 CPU 滿了、偶爾當機 | 2 |
| 半年 | 幾萬人 | 資料庫查詢越來越慢 | 3、4、5 |
| 一年 | 幾百萬人 | 資料塞不進一台資料庫、照片太多、海外使用者嫌慢 | 6、7 |
| 之後 | 一直在長 | 寄通知拖慢請求、尖峰被打爆、不知道哪裡壞了 | 8、9、10 |

## 目錄

| 課 | 主題 | 你會學到 |
| --- | --- | --- |
| [1](01-single-server.md) | 單機架構 | 一個請求怎麼跑完一圈、怎麼用延遲和吞吐量描述「快」 |
| [2](02-scaling-out.md) | 橫向擴充 | 為什麼要加機器而不是換大機器、負載平衡、無狀態伺服器 |
| [3](03-database-indexes.md) | 資料庫索引 | 查詢為什麼慢、索引怎麼加速、代價是什麼 |
| [4](04-caching.md) | 快取 | 把常用的結果先存起來、資料過期與失效 |
| [5](05-replication.md) | 資料庫複本 | 讀寫分離、複寫延遲、讀到舊資料怎麼辦 |
| [6](06-sharding.md) | 分片 | 資料大到一台裝不下時怎麼切、一致性雜湊 |
| [7](07-object-storage-cdn.md) | 物件儲存與 CDN | 照片和大檔案放哪裡、怎麼讓遠方使用者也快 |
| [8](08-queues.md) | 訊息佇列 | 不用馬上做完的工作交給背景處理 |
| [9](09-resilience.md) | 容錯 | 冪等、限流、逾時重試、斷路器 |
| [10](10-monitoring-and-review.md) | 監控與總複習 | 怎麼知道系統健康、把整套架構串起來 |

## 整套教材的主線

**先找出瓶頸，再加元件。** 每個元件都會讓系統更複雜、多一個可能壞掉的地方。好的設計不是元件最多的設計，而是剛好解決目前問題、而且知道下一個瓶頸在哪裡的設計。

## 參考資料

教材內容整理自下列公開資料，各課末也會列出該課用到的來源：

- AWS Builders' Library：[Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- Google SRE Book：[Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)
- Azure Architecture Center：[Cache-Aside pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside)、[Sharding pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/sharding)
- PostgreSQL 文件：[Indexes](https://www.postgresql.org/docs/current/indexes-intro.html)、[Hot Standby](https://www.postgresql.org/docs/current/hot-standby.html)
- Martin Fowler：[Circuit Breaker](https://martinfowler.com/bliki/CircuitBreaker.html)
- Chris Richardson：[Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- Stripe API 文件：[Idempotent requests](https://docs.stripe.com/api/idempotent_requests)
- AWS 文件：[S3 presigned URL 上傳](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)、[SQS dead-letter queue](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html)
- DeCandia 等人，〈Dynamo: Amazon's Highly Available Key-value Store〉，SOSP 2007
