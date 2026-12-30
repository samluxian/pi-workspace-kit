# 第 6 課：分片

[目錄](README.md) ｜ 上一課：[資料庫複本](05-replication.md) ｜ 下一課：[物件儲存與 CDN](07-object-storage-cdn.md)

## 學完這節你能

- 判斷什麼時候真的需要分片，以及分片前還能做什麼。
- 比較依範圍、依雜湊、依目錄三種分片方式。
- 說明好的 shard key 要符合哪些條件，以及選錯會發生什麼事。
- 解釋一致性雜湊怎麼減少增加伺服器時要搬動的資料。
- 說明分片之後跨 shard 查詢和交易的困難。

## 開始前

請先讀完[第 5 課](05-replication.md)。

## 本節新名詞

- **分片（sharding，也叫水平分割 horizontal partitioning）**：把一張表的資料依某個規則分散到多台資料庫，每台只存一部分。
- **shard（分片）**：其中一台存放部分資料的資料庫。
- **shard key（分片鍵）**：決定一筆資料要放到哪個 shard 的欄位，例如使用者 ID。
- **垂直分割（vertical partitioning）**：把不同的表格放到不同的資料庫，例如使用者資料一台、評論資料一台。
- **雜湊（hash）**：把任意資料轉成一個看起來隨機、但固定的數字。同樣的輸入一定得到同樣的數字。
- **取餘數（modulo）**：除法的餘數，例如 17 除以 4 餘 1，寫成 `17 % 4 = 1`。
- **一致性雜湊（consistent hashing）**：一種分配資料的方法，增加或減少伺服器時，只需要搬動一小部分資料。
- **虛擬節點（virtual node）**：一台實體伺服器在雜湊環上佔好幾個位置，讓資料分得更平均。
- **熱點（hotspot）**：某個 shard 的負載遠高於其他 shard。
- **重新分片（resharding / rebalancing）**：改變資料的分配方式，把資料在 shard 之間搬動。
- **scatter-gather（分散收集）**：查詢送到所有 shard，再把結果合併。
- **基數（cardinality）**：一個欄位有多少種不同的值。使用者 ID 的基數很高，「是否為會員」只有兩種值，基數很低。

## 概念

### 一年後：一台資料庫裝不下了

Lunch Roulette 有幾百萬使用者，每天上傳大量評論和抽籤紀錄。主資料庫遇到兩個複本解決不了的問題：

- **寫入太多**：每秒幾萬筆寫入，所有寫入都集中在主資料庫。
- **資料太大**：幾 TB 的資料，索引已經放不進記憶體，查詢開始頻繁讀磁碟。

複本只能分擔讀取，每台複本還是存一份完整資料。要同時分散寫入和資料量，只能把資料**切開**，放到不同的資料庫。這就是分片。

### 分片前先問：真的需要嗎？

分片會讓系統複雜很多，而且幾乎無法回頭。在那之前，先試過這些：

1. **加索引、修慢查詢**（第 3 課）。
2. **加快取**（第 4 課）和**讀取複本**（第 5 課）。
3. **垂直擴充**：資料庫換大一點的機器。目前雲端上的單台資料庫可以有數百 GB 記憶體。
4. **垂直分割**：不同功能的資料放不同資料庫，例如評論、照片中繼資料、使用者帳號各自一台。
5. **清理或封存舊資料**：三年前的抽籤紀錄搬到便宜的儲存。

都做了還不夠，才考慮分片。

### 三種分片方式

假設依使用者 ID 把資料分到 4 個 shard：

| 方式 | 規則 | 優點 | 缺點 |
| --- | --- | --- | --- |
| 依範圍 | ID 1–250 萬放 shard 1，250–500 萬放 shard 2… | 範圍查詢方便；容易理解 | 新使用者全擠在最後一個 shard，形成熱點 |
| 依雜湊 | `hash(user_id) % 4` 決定放哪一個 | 資料分布平均 | 範圍查詢要查所有 shard；增加 shard 要搬大量資料 |
| 依目錄 | 另外一張對照表記錄每個使用者在哪個 shard | 最有彈性，可以個別搬動 | 對照表本身變成必經之路和單點故障 |

### 選對 shard key 是最重要的決定

shard key 一旦決定，之後要改就要搬動所有資料，風險和成本都很高。好的 shard key 要：

- **基數高**：有很多種不同的值，資料才分得開。
- **分布平均**：資料和流量不會集中在少數值。
- **不會改變**：值改了，那筆資料就要搬到另一個 shard。
- **符合主要的查詢**：大部分查詢只需要找一個 shard 就能回答。

常見的錯誤選擇：

- **自動遞增的 ID 或時間戳記，用範圍分片**：所有新資料都寫進最後一個 shard。
- **基數低的欄位**，例如國家：台灣的使用者全部擠在一個 shard。
- **會變的欄位**，例如使用者所在城市。

Lunch Roulette 選擇 `group_id`（午餐團 ID）當 shard key，用雜湊分片。理由是最常見的操作是「看某個午餐團的投票、留言、抽籤紀錄」，同一團的資料都在同一個 shard，一次查詢就能拿到。

### 跨 shard 的問題

分片之後，原本很簡單的事情變難了：

- **跨 shard 查詢**：「列出我參加的所有午餐團」，使用者參加的團分散在各個 shard，要查詢所有 shard 再合併（scatter-gather）。shard 越多，越可能被最慢的那一個拖累（網路教材第 14 課的扇出問題）。常見解法是另外維護一份以使用者為主的索引表。
- **跨 shard 的 JOIN**：資料庫沒辦法幫你 JOIN 不同機器上的表，要在應用程式裡自己組合。
- **跨 shard 的交易**：一個操作要同時改兩個 shard 時，資料庫的交易無法保證兩邊一起成功或一起失敗。要嘛重新設計讓操作只碰一個 shard，要嘛用比較複雜的模式處理（例如第 8 課提到的 outbox）。
- **全域唯一的 ID**：每個 shard 自己的自動遞增 ID 會重複。改用 UUID，或由專門的服務產生 ID。

### 增加 shard 時：取餘數的問題

用 `hash(key) % 4` 分配資料，從 4 個 shard 增加到 5 個時，公式變成 `hash(key) % 5`。大部分 key 的餘數都會改變，也就是**大部分資料都要搬家**。

本課的實驗會實際算出來：從 4 台變 5 台，大約 80% 的資料要搬動。搬資料期間 shard 的負載很高，而且要處理「搬到一半時讀寫要去哪裡」的問題。

### 一致性雜湊：只搬必要的資料

一致性雜湊把可能的雜湊值想像成一個圓環：

1. 每台伺服器依它名稱的雜湊值，放在環上的某個位置。
2. 每筆資料也依它 key 的雜湊值，落在環上的某個位置。
3. 從資料的位置**順時針**走，遇到的第一台伺服器就負責這筆資料。

```
        db1
     ╱      ╲
  db4   環    db2
     ╲      ╱
        db3
```

新增 db5 時，它落在環上某個位置，只會接走從前一台伺服器到它之間那一段的資料。其他資料的歸屬完全不變。4 台變 5 台，理想上只要搬 1/5 的資料。

只放一個位置的話，各伺服器分到的區段長短可能差很多。所以實務上每台伺服器會在環上放幾十到幾百個**虛擬節點**，讓資料分得更平均；容量大的機器也可以多放一些虛擬節點，多分一點資料。

一致性雜湊最早在 1997 年由 Karger 等人提出，用來分配網頁快取；後來 Amazon 的 Dynamo 等分散式資料庫和許多快取系統都採用這個方法。

### 熱點：分得平均也可能不平均

就算資料分得很平均，**流量**也可能集中。例如一個上萬人的公司大型午餐團，它的所有讀寫都落在同一個 shard。

處理方式：

- 對這個熱點加強快取（第 4 課）。
- 把特別大的 key 再拆開，例如把留言依日期分散到不同的 key。
- 用目錄式分片，把熱點搬到專屬的 shard。

### 不一定要自己做

自己在應用程式裡實作分片很複雜。很多資料庫或中介軟體已經內建分片，例如 Vitess（MySQL）、Citus（PostgreSQL），以及一開始就為分散而設計的資料庫，例如 Cassandra、DynamoDB、Spanner、CockroachDB。選擇這些工具時，shard key 的設計原則一樣適用。

## 動手做

### 實驗 1：取餘數和一致性雜湊要搬多少資料（需要 Python 3）

把下面的程式存成 `hashing_demo.py`，執行 `python3 hashing_demo.py`：

```python
import bisect
import hashlib

def h(s):
    return int(hashlib.md5(s.encode()).hexdigest(), 16)

keys = [f"user-{i}" for i in range(100_000)]

# 方法一：hash 除以伺服器數量取餘數
before = [h(k) % 4 for k in keys]
after = [h(k) % 5 for k in keys]
moved = sum(b != a for b, a in zip(before, after))
print(f"取餘數：4 台變 5 台，搬動 {moved / len(keys):.0%} 的資料")

# 方法二：一致性雜湊，每台伺服器在環上放 100 個虛擬節點
def build_ring(servers, vnodes=100):
    points = sorted((h(f"{s}#{v}"), s) for s in servers for v in range(vnodes))
    return [p for p, _ in points], [s for _, s in points]

def owner(key, ring):
    hashes, servers = ring
    i = bisect.bisect(hashes, h(key)) % len(hashes)
    return servers[i]

ring4 = build_ring(["db1", "db2", "db3", "db4"])
ring5 = build_ring(["db1", "db2", "db3", "db4", "db5"])
moved = sum(owner(k, ring4) != owner(k, ring5) for k in keys)
print(f"一致性雜湊：4 台變 5 台，搬動 {moved / len(keys):.0%} 的資料")
```

預期看到：

```
取餘數：4 台變 5 台，搬動 80% 的資料
一致性雜湊：4 台變 5 台，搬動 20% 的資料
```

試著把虛擬節點改成 1，再算一次各台伺服器分到多少資料，看看分布變得多不平均。

### 實驗 2：選 shard key

Lunch Roulette 的「評論」表有這些欄位：`review_id`（自動遞增）、`restaurant_id`、`user_id`、`created_at`、`city`。最常見的查詢是「顯示某家餐廳的評論」。下面哪個最適合當 shard key？

1. `review_id`，依範圍分片
2. `created_at`，依範圍分片
3. `city`
4. `restaurant_id`，依雜湊分片

<details>
<summary>答案</summary>

4。同一家餐廳的評論都在同一個 shard，最常見的查詢只要查一個 shard；雜湊讓資料分布平均。1 和 2 會讓新資料全部寫到最後一個 shard；3 基數太低，台北的 shard 會遠大於其他。

代價是「顯示某個使用者寫過的所有評論」要查所有 shard，如果這也很常用，可以另外維護一份依 `user_id` 分片的索引表。
</details>

## 常見誤解

- **「資料庫變慢就要分片。」** 分片是最後手段，先試索引、快取、複本、垂直擴充和垂直分割。
- **「shard key 以後可以再改。」** 改 shard key 等於搬動所有資料，代價極高，一開始就要想清楚。
- **「資料分得平均，負載就平均。」** 熱門的 key 仍會讓單一 shard 過載。
- **「分片後一切照舊。」** 跨 shard 的查詢、JOIN、交易和唯一 ID 都變難了。

## 自我檢測

<details>
<summary>1. 複本和分片各自解決什麼問題？</summary>

複本分擔讀取並提供備援，每台都有完整資料。分片把資料切開，同時分散寫入和資料量。
</details>

<details>
<summary>2. 為什麼用 `hash(key) % N` 分配資料，增加一台伺服器時要搬大量資料？</summary>

N 改變後，大部分 key 的餘數都會改變，所以大部分資料的歸屬都變了。從 4 台變 5 台約 80%。
</details>

<details>
<summary>3. 一致性雜湊裡的虛擬節點解決什麼問題？</summary>

只放一個位置時，各伺服器在環上分到的區段長短不一，資料分布不平均。每台放很多個虛擬節點，區段變多變小，平均下來就比較均勻。
</details>

<details>
<summary>4. 為什麼用自動遞增 ID 做範圍分片會有熱點？</summary>

新資料的 ID 都是最大的，全部落在最後一個 shard，所有寫入都集中在那一台。
</details>

## 重點

- 分片把資料切開放到多台資料庫，能同時分散寫入和資料量，但會大幅增加複雜度，是最後手段。
- shard key 是最重要且最難改的決定：基數高、分布平均、不會變、符合主要查詢。
- 分片後跨 shard 的查詢、JOIN、交易和唯一 ID 都要另外設計。
- 取餘數分配在增加伺服器時要搬大部分資料；一致性雜湊加上虛擬節點只需要搬一小部分。

## 參考資料

- Azure Architecture Center：[Sharding pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/sharding)
- Karger 等人，〈Consistent Hashing and Random Trees〉，STOC 1997
- DeCandia 等人，〈Dynamo: Amazon's Highly Available Key-value Store〉，SOSP 2007
