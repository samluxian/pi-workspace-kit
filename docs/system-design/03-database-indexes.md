# 第 3 課：資料庫索引

[目錄](README.md) ｜ 上一課：[橫向擴充](02-scaling-out.md) ｜ 下一課：[快取](04-caching.md)

## 學完這節你能

- 說明全表掃描為什麼會讓查詢隨資料量變慢。
- 解釋索引怎麼加速查詢，以及它的代價。
- 判斷複合索引的欄位順序。
- 用 `EXPLAIN` 確認查詢有沒有用到索引。
- 找出 N+1 查詢和重複計算這兩種常見的效能問題。

## 開始前

請先讀完[第 2 課](02-scaling-out.md)。本課會用一點 SQL，看不懂語法沒關係，重點是概念。

## 本節新名詞

- **表格（table）**：資料庫裡存放同一種資料的地方，例如 `restaurants` 表存所有餐廳。
- **列（row）**：表格裡的一筆資料，例如一家餐廳。
- **欄位（column）**：每一筆資料都有的屬性，例如餐廳的城市、名稱、評分。
- **全表掃描（full table scan）**：資料庫把表格的每一列都讀一遍，找出符合條件的。
- **索引（index）**：額外建立的一份排好序的資料結構，讓資料庫能直接跳到符合條件的列。
- **B-tree**：最常見的索引結構，像一本書的分層目錄，每一層都把搜尋範圍縮小很多倍。
- **複合索引（composite index）**：同時包含多個欄位的索引，例如「城市加評分」。
- **覆蓋索引（covering index）**：索引裡已經有查詢需要的所有欄位，資料庫不用再回頭讀表格。
- **查詢計畫（query plan）**：資料庫決定「要怎麼找資料」的執行步驟。
- **EXPLAIN**：讓資料庫印出查詢計畫的 SQL 指令。
- **N+1 查詢**：先查出 N 筆資料，再為每一筆各查一次，總共 N+1 次查詢。
- **反正規化（denormalization）**：故意把可以算出來的結果另外存一份，換取讀取速度。

## 概念

### 半年後：資料庫越來越慢

加了應用程式伺服器之後，CPU 不再是問題。但監控顯示資料庫的 CPU 和磁碟讀取越來越高，「附近的餐廳」這個頁面從 50 毫秒變成 2 秒。

這頁面背後的查詢大致是：

```sql
SELECT id, name, rating
FROM restaurants
WHERE city = '新竹'
ORDER BY rating DESC
LIMIT 20;
```

上線時 `restaurants` 只有 500 家，現在有 100 萬家。程式沒有改過，為什麼變慢了？

### 全表掃描：資料越多越慢

沒有索引時，資料庫只能把 100 萬列一列一列讀過去，挑出城市是新竹的，再排序。這叫**全表掃描**。

資料量變成 2000 倍，掃描時間也大約變成 2000 倍。這種問題在開發環境看不出來，因為開發環境的資料很少；上線幾個月後才突然出現。

比喻：在一本沒有索引的電話簿裡找「新竹的餐廳」，只能從第一頁翻到最後一頁。

### 索引：預先排好序的目錄

索引就像書最後面的索引頁。對 `city` 建立索引後，資料庫另外維護一份依城市排好序的清單，每一項指向原本的那一列：

```sql
CREATE INDEX idx_restaurants_city ON restaurants (city);
```

查詢時，資料庫在索引裡直接跳到「新竹」那一段，只讀這一段。最常見的 B-tree 索引有好幾層，每一層都把範圍縮小幾百倍，所以在 100 萬列裡找資料只需要讀三、四層，而且這幾層常常已經在記憶體裡。

### 索引的代價

索引不是免費的：

- **寫入變慢**：每次新增、修改、刪除一列，所有相關的索引都要跟著更新。一張表有 10 個索引，寫一筆資料就要多寫 10 個地方。
- **佔空間**：索引本身要存在磁碟和記憶體裡。
- **不一定會被用到**：如果條件太寬（例如 `rating > 0`，幾乎每一列都符合），資料庫判斷直接掃整張表比較快，就不會用索引。

所以原則是：**為實際存在、而且常跑的慢查詢建索引**，不要每個欄位都建。

### 複合索引的欄位順序

上面的查詢同時用到 `city`（篩選）和 `rating`（排序）。建一個複合索引可以讓資料庫一次做完兩件事：

```sql
CREATE INDEX idx_restaurants_city_rating ON restaurants (city, rating);
```

這個索引先依城市排序，同一個城市內再依評分排序，就像電話簿先依姓氏、同姓再依名字排。資料庫跳到「新竹」那段後，裡面已經依評分排好了，直接拿前 20 筆即可，不用再排序。

欄位順序很重要。`(city, rating)` 的索引可以用在：

- `WHERE city = '新竹'`
- `WHERE city = '新竹' ORDER BY rating`

但**不能**有效用在只查 `WHERE rating > 4.5`，就像依姓氏排的電話簿，沒辦法直接找出「所有名字叫小明的人」。

經驗法則：**等號條件的欄位放前面，範圍條件和排序的欄位放後面。**

### 用 EXPLAIN 確認，不要用猜的

加了索引後，要確認資料庫真的用了它。每種資料庫都有 `EXPLAIN` 指令：

```sql
EXPLAIN SELECT id, name, rating FROM restaurants WHERE city = '新竹';
```

不同資料庫的輸出格式不同，但都看得出兩種情況：

| 看到 | 意思 |
| --- | --- |
| `Seq Scan`（PostgreSQL）、`SCAN restaurants`（SQLite）、`type: ALL`（MySQL） | 全表掃描 |
| `Index Scan`、`SEARCH ... USING INDEX`、`type: ref` | 有用到索引 |

PostgreSQL 的 `EXPLAIN ANALYZE` 會實際執行查詢並顯示真實耗時。資料庫依統計資料決定要不要用索引，統計資料過時可能讓它做出錯誤選擇，所以 PostgreSQL 建議定期執行 `ANALYZE` 更新統計資料。

### N+1 查詢

另一種常見的慢，不是單一查詢慢，而是查詢**次數**太多。例如顯示午餐團列表：

```python
groups = db.query("SELECT * FROM lunch_groups WHERE user_id = ?", user_id)  # 1 次
for g in groups:
    g.owner = db.query("SELECT * FROM users WHERE id = ?", g.owner_id)       # N 次
```

使用者有 50 個午餐團，就會查 51 次資料庫。每次只要 1 毫秒，加上網路來回 0.5 毫秒，總共也要 75 毫秒。改成用一次 `JOIN` 或 `WHERE id IN (...)` 一起查，只要 2 次。

ORM（把資料庫表格對應成程式物件的函式庫）很容易在不知不覺中產生 N+1 查詢。開發時打開 SQL log，看一個頁面到底送出幾個查詢。

### 重複計算

「餐廳平均評分」如果每次都用下面的查詢即時算：

```sql
SELECT AVG(score) FROM reviews WHERE restaurant_id = 42;
```

熱門餐廳有幾萬則評論，每次打開頁面都要重算。但平均評分不需要即時精確，可以：

- 在 `restaurants` 表多存一個 `avg_rating` 欄位，有新評論時更新（**反正規化**）。
- 或是把結果放進快取，幾分鐘重算一次（第 4 課）。

代價是同一份資訊存了兩個地方，要負責讓它們保持一致。

## 動手做

### 實驗 1：親眼看索引的效果（需要 Python 3）

把下面的程式存成 `index_demo.py`，執行 `python3 index_demo.py`。它會建立一個有 100 萬家餐廳的 SQLite 資料庫，比較加索引前後的查詢時間。

```python
import random
import sqlite3
import time

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE restaurants (id INTEGER PRIMARY KEY, city TEXT, name TEXT, rating REAL)")
cities = ["台北", "新竹", "台中", "台南", "高雄"] + [f"城市{i}" for i in range(495)]
db.executemany(
    "INSERT INTO restaurants (city, name, rating) VALUES (?, ?, ?)",
    ((random.choice(cities), f"餐廳{i}", random.random() * 5) for i in range(1_000_000)),
)

query = "SELECT id, name, rating FROM restaurants WHERE city = '新竹' ORDER BY rating DESC LIMIT 20"

def measure(label):
    plan = db.execute("EXPLAIN QUERY PLAN " + query).fetchall()
    start = time.perf_counter()
    db.execute(query).fetchall()
    ms = (time.perf_counter() - start) * 1000
    print(f"{label}: {ms:.2f} ms")
    for row in plan:
        print("   ", row[-1])

measure("沒有索引")
db.execute("CREATE INDEX idx_city_rating ON restaurants (city, rating)")
measure("有索引")
```

預期看到類似（數字依電腦而定）：

```
沒有索引: 45.10 ms
    SCAN restaurants
    USE TEMP B-TREE FOR ORDER BY
有索引: 0.05 ms
    SEARCH restaurants USING INDEX idx_city_rating (city=?)
```

注意兩件事：時間差了幾百倍；沒有索引時還多了一步 `USE TEMP B-TREE FOR ORDER BY`，代表資料庫要另外排序。

### 實驗 2：判斷能不能用索引

有一個索引 `(city, rating)`。下面哪些查詢能有效利用它？

1. `WHERE city = '台北'`
2. `WHERE city = '台北' AND rating > 4`
3. `WHERE rating > 4`
4. `WHERE city = '台北' ORDER BY rating DESC`

<details>
<summary>答案</summary>

1、2、4 可以。3 不行，因為索引先依城市排序，只看評分沒辦法直接跳到對的位置。如果第 3 種查詢也很常用，需要另外建 `(rating)` 的索引。
</details>

## 常見誤解

- **「查詢慢就是資料庫不夠力，換大台的。」** 先看是不是全表掃描或 N+1，加對索引常常比換機器有效幾百倍。
- **「每個欄位都加索引最保險。」** 索引會拖慢寫入、佔空間，只為常用的慢查詢建。
- **「建了索引資料庫就會用。」** 欄位順序不對、條件太寬、統計資料過時，資料庫都可能不用它。用 `EXPLAIN` 確認。
- **「開發環境很快，上線也會很快。」** 開發環境資料少，全表掃描也很快。要用接近正式環境的資料量測試。

## 自我檢測

<details>
<summary>1. 為什麼同一個查詢，上線時很快、半年後很慢？</summary>

它在做全表掃描，耗時跟資料量成正比。資料量增加，查詢就跟著變慢。
</details>

<details>
<summary>2. 索引有哪些代價？</summary>

寫入變慢（每次寫入都要更新索引）、佔用磁碟和記憶體，以及不一定會被用到。
</details>

<details>
<summary>3. 頁面要顯示 30 筆訂單和每筆訂單的使用者名稱，程式先查 30 筆訂單，再逐筆查使用者。這是什麼問題？怎麼改？</summary>

N+1 查詢，總共 31 次。改用 JOIN 或一次用 `WHERE id IN (...)` 查出所有使用者，變成 1 到 2 次。
</details>

## 重點

- 沒有索引時資料庫只能全表掃描，查詢時間跟著資料量成長。
- 索引是預先排好序的目錄，能把查詢從幾百毫秒變成不到 1 毫秒，代價是寫入變慢、多佔空間。
- 複合索引的欄位順序很重要：等號條件在前，範圍和排序在後。
- 用 `EXPLAIN` 確認查詢計畫；另外注意 N+1 查詢和重複計算。

## 參考資料

- PostgreSQL 文件：[Indexes — Introduction](https://www.postgresql.org/docs/current/indexes-intro.html)、[Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- SQLite 文件：[EXPLAIN QUERY PLAN](https://www.sqlite.org/eqp.html)
