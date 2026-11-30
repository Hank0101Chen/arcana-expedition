"""Idempotent, original question bank expansion. Correct choices are seeded/shuffled.

Each record states its assumptions, reasoning and the distractor's misconception.
Reference concepts: OSTEP (https://pages.cs.wisc.edu/~remzi/OSTEP/),
UMD pipelining lecture (https://www.cs.umd.edu/~meesh/411/Pipelining_Lecture.pdf).
No exam or textbook questions are copied.
"""
import json
import random
from collections import Counter
from pathlib import Path

path=Path(__file__).parents[1]/'dist/data.json'
data=json.loads(path.read_text())
data['questions']=[q for q in data['questions'] if not q['id'].startswith('ex-')]
new=[]
topics=['資料結構','演算法','作業系統','計算機組織']

def add(topic,level,kind,prompt,answer,options,reason,pitfall,unit='',hint=''):
    ident=f'ex-{topics.index(topic)}-{level}-{sum(q["topic"]==topic and q["difficulty"]==level for q in new)+1}'
    steps=reason.split('；')
    assert len(steps)==2,(prompt,reason)
    if kind in ['choice','boolean']:
        options=list(options)
        if kind=='choice':random.Random(ident).shuffle(options)
        answer=options.index(answer)
    if kind=='order':
        correct=list(options);options=list(options);random.Random(ident).shuffle(options)
        answer=[options.index(s) for s in correct]
        if answer==list(range(len(options))):options=options[1:]+options[:1];answer=[options.index(s) for s in correct]
    new.append(dict(id=ident,topic=topic,difficulty=level,kind=kind,question=prompt,options=options,answer=answer,explanation='。'.join(steps)+'。',steps=steps,pitfall=pitfall,unit=unit,hint=hint or {'資料結構':'先畫出資料的連結或內容，逐步模擬操作；不要把介面規則和底層實作混為一談。','演算法':'先確認輸入條件與問題要求，再考慮每一步能排除多少工作；注意平均與最壞情況。','作業系統':'先辨認哪些資源或狀態是共享的，再依事件順序追蹤；鎖、排程與記憶體管理解決的是不同問題。','計算機組織':'先寫下單位與已知條件；遇到 Pipeline 時，分開考慮第一條指令的延遲與後續完成的間隔。'}[topic]))

def choices(topic,level,records):
    for prompt,right,wrong,reason,trap in records:
        add(topic,level,'choice',prompt,right,[right,*wrong],reason,trap)

def bools(topic,level,records):
    for prompt,truth,reason,trap in records:
        add(topic,level,'boolean',prompt+'（判斷對錯）','正確' if truth else '錯誤',['正確','錯誤'],reason,trap)

def numbers(topic,level,records):
    for prompt,answer,unit,reason,trap in records:add(topic,level,'numeric',prompt,answer,[],reason,trap,unit)

def order(topic,level,prompt,steps,reason,trap):add(topic,level,'order',prompt,None,steps,reason,trap)

T='資料結構'
choices(T,1,[
('Stack 先 push(A)、push(B)、pop()、push(C)，接著 pop() 會得到誰？','C',['A','B','空堆疊'],'第一次 pop 移除 B，留下 A；再放入 C 後頂端為 C，下一次會取出 C','操作中間已經移除的 B 不會自動回來。'),
('Queue 先 enqueue(A)、enqueue(B)、dequeue()、enqueue(C)，下一次 dequeue() 得到誰？','B',['A','C','空佇列'],'第一次 dequeue 移除最早加入的 A；剩下 B、C，因此下一個取出 B','最後加入的 C 要等 B 先離開。'),
('Singly linked list 已知節點 p，要在 p 後面插入新節點 x，最直接需要修改什麼？','x.next 與 p.next',['整串節點的位址','所有節點的值','串列長度個指標'],'先讓 x.next 指向 p 原本的後繼；再讓 p.next 指向 x，保留其餘連結','若先覆蓋 p.next 而沒有保存後繼，可能失去後半段串列。'),
('Min-heap 只保證下列哪一件事？','父節點不大於其子節點',['左子樹的值都小於右子樹','走訪陣列會得到完整排序','每一層都由小到大'],'Min-heap 的限制只比較每組父子；兄弟節點與左右子樹不要求彼此排序','Heap 不是 Binary search tree。'),
('無向圖中，一條連接不同頂點的邊，對所有頂點 degree 總和貢獻多少？','2',['0','1','視走訪順序而定'],'這條邊連到兩個端點；兩個端點的 degree 都各增加 1','不要只算其中一個端點。'),
('Hash collision 指的是哪種情況？','不同 key 得到同一個 hash bucket',['同一 key 被查詢兩次','資料依 key 排好序','所有 key 一定相同'],'Hash function 把較大的 key 空間映射到有限 bucket；不同 key 因此可能落在同一個 bucket','Collision 不代表原本的 key 相等。')])
choices(T,2,[
('Dynamic array 容量滿時擴成 2 倍並複製元素。連續 n 次 append 的 amortized 成本為？','每次 O(1)',['每次必定 O(1)','每次 O(n²)','每次 O(log n)'],'擴容的複製次數形成 1+2+4+… 的等比級數；n 次操作總成本 O(n)，故攤銷每次 O(1)','Amortized 不等於每一次操作都不會變慢。'),
('BST 不含重複 key，某節點有左右兩個子節點。刪除時可用誰的 key 替代？','右子樹最小 key',['右子樹任意 key','整棵樹最小 key','左子樹最小 key'],'右子樹最小 key 是 inorder successor；它大於左側所有 key，又不大於右子樹其餘 key','任取右側節點不一定能維持搜尋順序。'),
('Hash table 使用 linear probing，刪除某 key 後直接把格子改為「從未使用」，可能造成什麼？','後續碰撞 key 被誤判不存在',['所有查詢更快且仍正確','bucket 自動重新雜湊','load factor 必定增加'],'查詢常在第一個從未使用的格子停止；原本被碰撞推到後面的 key 因而可能找不到','通常用 tombstone，或依規則重新整理 cluster。'),
('AVL tree 依序插入 30、20、10，第一個不平衡點 30 要如何修復？','對 30 做一次右旋',['對 30 做一次左旋','先左旋 30 再右旋 10','不需要旋轉'],'新節點落在 30 左子節點的左側，屬 LL case；對 30 右旋後，20 成為該子樹根','LL 描述插入路徑，不是說要向左旋。'),
('圖的 adjacency list 已存好，掃描某頂點全部鄰居，成本主要取決於什麼？','該頂點的 degree',['必定是 V²','必定是圖中所有邊數 E','頂點編號大小'],'該頂點的 list 每項對應一個鄰接關係；掃描時間與該 list 的長度成正比','這是單一頂點的掃描，不是整張圖的完整走訪。'),
('Union-Find 要回答的核心問題是？','兩元素是否屬於同一集合',['兩頂點最短路徑長度','資料的完整排序','任意元素的第 k 小值'],'Find 取得集合代表，Union 合併集合；比較代表即可判定兩元素是否連通','它不會直接保存完整路徑或邊的距離。')])
choices(T,3,[
('一棵 BST 依序插入 1、2、3、4、5，且不做平衡，查找 5 最壞需比較幾個節點？','5',['1','2','3'],'每次新 key 都大於現有 key，形成向右的鏈；從根 1 走到 5，依序比較 5 個節點','BST 的 O(log n) 查找需要高度受控制。'),
('Min-heap 陣列為 [2,5,4,9,7,6]。刪除最小值並完成 sift-down 後，根節點為？','4',['2','5','6'],'移除 2 後先將最後的 6 放到根；與子節點 5、4 中較小的 4 交換，根變成 4','根的新值是剩餘元素的最小值，不一定是原本左子節點。'),
('n 個不同 key 建成 BST，若 inorder traversal 由小到大，是否能由此斷定樹平衡？','不能，退化成鏈仍符合',['能，因為輸出已排序','只有根最大時能','只要 n 是奇數就能'],'Inorder 排序反映的是 BST 的 key 順序條件；鏈狀 BST 同樣會輸出排序序列，卻不平衡','排序性質與樹高是兩回事。'),
('Linear probing 表長 7，h(k)=k mod 7，依序插入 10、17、24，沒有刪除。查詢 24 需探查幾格？','3',['1','2','7'],'三個 key 都映射到格 3，依序放在 3、4、5；查詢 24 從格 3 起依次探查，第三格才找到','取餘數得到的是起始 bucket，不是最終所在位置。'),
('完整二元樹以 0-based array 儲存，節點索引 6 的父節點索引是？','2',['3','5','12'],'非根節點 i 的父節點為 floor((i−1)/2)；代入 i=6 得 floor(5/2)=2','0-based 與 1-based 的父子公式不同。'),
('Union by rank 與 path compression 一起使用時，對長序列操作的攤銷成本最常記為？','O(α(n))',['O(n) 每次','O(n log n) 每次','精確等於 1 次記憶體存取'],'兩項技巧一起限制集合樹的高度並壓縮路徑；標準攤銷上界用反 Ackermann 函數 α(n) 表示','接近常數不代表每次呼叫的實際步數完全相同。')])
bools(T,1,[
('Stack 的 pop 與 Queue 的 dequeue 都一定取出最後加入的元素',False,'Stack 是 LIFO，取出最後加入者；Queue 是 FIFO，取出最早加入者','兩者都是移除操作，但規則不同。'),
('固定長度 array 可用索引直接定位元素，不必依序走過前面元素',True,'相同大小元素的位址可由起點加上偏移量計算；因此存取合法索引通常是 O(1)','這不表示插入中間元素也是 O(1)。'),
('Singly linked list 的每個節點都必須有 prev 指標',False,'Singly linked list 只需要指向下一節點的連結；prev 是 doubly linked list 的特徵','不要把單向與雙向串列混在一起。'),
('二元樹每個節點最多有兩個子節點',True,'二元樹限制的是每個節點的子節點數；它可以只有一個子節點，也可以沒有','最多兩個不等於恰好兩個。'),
('Max-heap 的根節點必定保存最大值之一',True,'每個父節點都不小於子節點；沿任一路徑向下，值不會超過根','最大值可能重複，不保證只出現一次。'),
('圖中的 vertex 數量等於 edge 數量，這是所有圖都具備的性質',False,'頂點與邊是不同的計數；例如三個互不連接的頂點有 3 個 vertex、0 條 edge','某些特例相等，不代表一般性質。')])
bools(T,2,[
('BST 的每一個左子節點都小於父節點，就足以保證整棵樹符合 BST 規則',False,'BST 要求整個左子樹的 key 都小於根；只檢查直接父子可能漏掉跨祖先的違規值','局部比較不一定能驗證全域範圍。'),
('用 linked list 實作 Stack，若 head 為頂端，push 與 pop 可皆為 O(1)',True,'兩個操作只修改 head 附近的連結；不需要走訪整條串列','若把頂端放在單向串列尾端，pop 可能需要找前驅。'),
('Hash table 的 load factor 越高，collision 就一定完全消失',False,'Load factor 是元素數與 bucket 數的比例；負載變高通常會增加衝突處理的負擔','更多元素擠進相同空間不會消除碰撞。'),
('Adjacency matrix 查詢是否有邊 (u,v)，可直接讀取一個儲存格',True,'矩陣的 row 與 column 分別對應兩個頂點；合法索引下可 O(1) 查詢該邊','直接查邊很快，不代表列舉稀疏圖全部鄰居也省空間。'),
('Min-heap 的 inorder traversal 保證得到遞增序列',False,'Heap 只保證父子大小關係；Inorder 產生排序序列是 BST 的性質','不要因為兩者都用樹形就互換規則。'),
('Circular queue 的 head 與 tail 若只用同一對索引，可能需要額外規則區分空與滿',True,'索引繞回後可能出現相同 head、tail 配置；可用 size、旗標或保留一格區分','兩索引相等的意義取決於設計。')])
bools(T,3,[
('一棵 n 個節點的樹有 n−1 條邊，因此任意有 n−1 條邊的無向圖都必定是樹',False,'樹還必須連通且無環；四個頂點可由三角形加一個孤立點組成，也有 3 條邊','邊數是必要條件，但單獨使用不充分。'),
('使用 tombstone 的 linear probing，查詢遇到 tombstone 應繼續向後探查',True,'Tombstone 表示曾經占用而非從未使用；碰撞後的 key 可能仍在後面','遇到從未使用格才可依規則提早判定不存在。'),
('對 n 個元素逐一 heap insertion，與 bottom-up build-heap 的最壞總時間必定相同階',False,'逐一插入的最壞總成本是 O(n log n)；Bottom-up build-heap 可達 O(n)','不要把單次 sift-down 的上界直接乘 n 當作緊上界。'),
('BST 的 inorder successor 若存在，必定是 key 比它大的節點中最小者',True,'Inorder 按 key 遞增排列；下一個節點就是嚴格較大 key 中最小者','Successor 不一定是右子節點本身。'),
('單向串列只拿到尾節點本身，沒有 head 或前驅，就能一般性地以 O(1) 刪除該尾節點',False,'刪除尾節點需要更新前驅的 next；只有尾節點無法沿單向連結回到前驅','複製後繼值的技巧不適用於沒有後繼的尾節點。'),
('相同一組 key，可以因插入順序不同而形成高度不同的未平衡 BST',True,'每個 key 的插入位置取決於當時的比較路徑；排序插入容易形成鏈，適當中位數順序則較矮','BST 的形狀不只由 key 集合決定。')])
numbers(T,1,[
('空 Stack 依序 push(2)、push(7)、pop()、push(4)。目前頂端的值是多少？',4,'','Pop 移除最近放入的 7，剩下 2；之後 push 4，頂端就是 4','不要把已移除的 7 算回來。'),
('一棵有 9 個節點的樹，總共有幾條邊？',8,'條','樹為連通且無環的圖，n 個節點有 n−1 條邊；9−1=8','這個公式有「樹」的前提。'),
('無向簡單圖共有 6 條邊，所有頂點的 degree 總和是多少？',12,'','每條邊對兩個端點各貢獻 1；總和為 2×6=12','不是把邊數直接當成 degree 總和。')])
numbers(T,2,[
('0-based 完整二元樹陣列中，索引 4 的左子節點索引是多少？',9,'','0-based 左子節點公式為 2i+1；2×4+1=9','1-based 公式是 2i，不能混用。'),
('Hash table 有 20 個 bucket、存了 15 個 key。Load factor 是多少？以小數填答。',0.75,'','Load factor 定義為 key 數除以 bucket 數；15÷20=0.75','題目要小數，不是百分比 75。'),
('Circular queue 的陣列索引為 0 到 6，索引 6 再前進一格會到哪個索引？',0,'','長度為 7，下一格為 (i+1) mod 7；(6+1) mod 7=0','索引 7 已超出此陣列範圍。')])
numbers(T,3,[
('根的深度為 0，一棵高度恰為 3 的 perfect binary tree 共有幾個節點？',15,'個','Perfect binary tree 的第 d 層有 2^d 個節點；1+2+4+8=15','高度 3 代表深度 0、1、2、3 共四層。'),
('BST 依序插入 8、3、10、1、6、4、7。查找 7 共比較幾個節點？',4,'個','搜尋路徑為 8→3→6→7；每個經過的節點比較一次，共 4 次','不要把經過的邊數 3 當成節點數。'),
('Hash table 長 8，以 linear probing 插入 6、14、22，h(k)=k mod 8。最後 22 位於哪個 0-based 索引？',0,'','三者都從 bucket 6 開始，6、14 分別占用 6、7；22 繞回後進入 bucket 0','碰撞會依序探查，而且會繞回表頭。')])
order(T,1,'空 Stack 依序 push(A)、push(B)、push(C)。請依三次 pop() 的取出順序排列。',['C','B','A'],'Stack 採 LIFO，最後加入的 C 最先出來；接著是 B，最後才是最早放入的 A','這不是 Queue 的 FIFO 順序。')
order(T,2,'BST 的根為 8，左子樹根為 3（其左右子節點為 1、6），右子節點為 10。請排出 inorder traversal。',['1','3','6','8','10'],'Inorder 依左子樹、根、右子樹遞迴走訪；左子樹為 1、3、6，接著 8、10','不是先拜訪根的 preorder。')
order(T,3,'初始空 Min-heap 依序插入 9、2、7、1，接著連續四次 delete-min。請排出回傳順序。',['1','2','7','9'],'每次 delete-min 都回傳目前最小元素並修復 heap；因此連續移除會依序得到 1、2、7、9','內部 array 不一定已排序，但逐次移除最小值會排序。')

T='演算法'
choices(T,1,[
('對未排序陣列進行 linear search，查無目標的最壞情況要做什麼？','檢查全部元素',['只檢查第一個','只檢查中間元素','不必比較'],'未排序時無法由一個元素排除另一區間；要確定不存在，必須確認全部元素','Binary search 的排除方式需要排序條件。'),
('Binary search 的輸入最重要的前提是？','資料依搜尋規則排序',['元素個數必須為偶數','不得有重複值','必須使用 linked list'],'每次比較後要能判定目標只可能在某一側；有序資料提供這個可排除半邊的依據','重複值與奇數長度都不會使基本搜尋失效。'),
('BFS 在無權圖中用來找最短路徑，這裡的「最短」是指什麼？','經過的邊數最少',['頂點編號最小','字典序必定最小','CPU 執行時間最短'],'BFS 依離起點的層數擴展；每一層多一條邊，所以首次抵達給出最少邊數','帶權重時，最少邊數不等於最低總權重。'),
('Stable sort 保證什麼？','相同 key 的元素保留原相對順序',['排序後元素全部不同','所有排序只需 O(n)','資料不會占記憶體'],'相同 key 的資料不會被交換原先先後次序；這對保留先前次要排序結果很有用','Stable 不是指程式永遠不出錯。'),
('Recursive function 除了遞迴呼叫，還需要什麼才能正常停止？','可到達的 base case',['一定要用全域變數','每次輸入都變大','必須有兩個遞迴分支'],'Base case 直接回傳，不再呼叫自己；每次遞迴必須朝能到達該條件的方向前進','寫出 base case 還不夠，遞迴路徑也必須能到達。'),
('O(1) 的時間複雜度代表什麼？','成長上界不隨輸入規模 n 增加',['永遠只執行一條機器指令','一定比所有 O(log n) 程式快','不會存取記憶體'],'漸近記號描述成本隨 n 增大的趨勢；常數成本可包含多條指令與固定的額外工作','忽略常數後的複雜度不直接等於實測時間。')])
choices(T,2,[
('Dijkstra 的標準版本為何要求非負邊權？','已確定的最短距離不會再被負邊降低',['Heap 不能保存負數','負權圖一定沒有路徑','頂點不能重複走訪'],'貪婪地固定最小暫定距離，需要後續延伸不使成本下降；負邊會破壞這個論證','問題不是資料型別無法表示負數。'),
('下列哪個問題適合 topological sort？','安排 DAG 中有先修關係的工作',['對任意有向環輸出合法先修序','找無向圖最大度數','比較兩個整數'],'Topological order 要每條 u→v 都讓 u 在 v 前；DAG 可滿足此順序，而有向環無法全部滿足','不能因為 DFS 能走訪有環圖，就認為必定有拓撲序。'),
('每次遞迴分成兩個 n/2 子問題，合併花 O(n)，T(n) 的緊上界為？','Θ(n log n)',['Θ(log n)','Θ(n²)','Θ(2^n)'],'每層所有子問題合計做 Θ(n) 工作；遞迴深度 Θ(log n)，相乘得 Θ(n log n)','分成兩份不代表指數成長，子問題規模同時縮小。'),
('要從 n 個數中找最大值，不需排序。比較模型下，至少需要幾次比較？','n−1',['log₂ n 向上取整','n log₂ n','n²'],'除最大者外，每個元素至少要輸掉一次比較；一次比較最多淘汰一個候選，因此至少 n−1 次','排序能做到，但做了超過此任務所需的工作。'),
('Greedy algorithm 每步選當下最好的選項。要聲稱一定最優，還需要什麼？','對該問題的正確性證明',['只試一個例子','變數全部為正','把迴圈改成遞迴'],'局部最優未必能組成全域最優；必須證明貪婪選擇能保留最優解，例如交換論證','「看起來合理」與「所有輸入都正確」不同。'),
('已知動態規劃狀態會反覆求解相同子問題，memoization 主要節省什麼？','相同狀態的重複計算',['所有狀態的儲存空間','輸入資料本身','每個狀態必需的結果'],'把已算過狀態的結果保存；再次遇到相同狀態即可直接查表','Memoization 常以額外空間換取時間。')])
choices(T,3,[
('Quick sort 每次都選到最小元素當 pivot，且其餘元素都進同一側，總時間為？','Θ(n²)',['Θ(n log n)','Θ(log n)','Θ(n)'],'子問題規模依序為 n−1、n−2 等；分割工作加總為 n+(n−1)+…+1，得到 Θ(n²)','Average O(n log n) 不是對每個 pivot 序列的保證。'),
('0/1 knapsack 用一維 dp，逐件處理物品時容量應如何遍歷，避免同一件被重複拿？','由大到小',['由小到大','只看容量 0','任意順序都保證相同'],'更新 dp[w] 要讀取尚未包含當件物品的 dp[w−weight]；容量倒序可避免讀到本輪剛更新的狀態','正序常會變成可重複使用物品的 unbounded knapsack。'),
('DAG 有兩個目前 indegree 都為 0 的頂點，topological order 一定唯一嗎？','不一定，可先取任一個',['一定唯一','一定有 cycle','一定不連通'],'兩者此時都沒有未完成的前置依賴；交換選取先後可能得到不同合法拓撲序','合法序不必唯一，也不必按頂點編號。'),
('以比較為基礎，對任意 n 個不同 key 排序，最壞情況的下界是？','Ω(n log n)',['Ω(1)','Ω(log n)','Ω(n²)'],'排序要區分 n! 種可能排列；二元比較決策樹高度至少 log₂(n!)，為 Ω(n log n)','這個下界不直接約束使用 key 結構的 counting sort。'),
('圖含負權邊但沒有從起點可達的負環，要找單一起點最短路徑，哪個標準方法適用？','Bellman–Ford',['標準 Dijkstra 無條件適用','只做 BFS 忽略權重','Kruskal'],'Bellman–Ford 反覆放鬆邊，允許負權；沒有可達負環時，最短距離可被正確定義並求得','MST 與單源最短路徑的目標不同。'),
('雙層迴圈：i 從 1 到 n；內層 j 從 1 到 i。總執行次數的緊上界是？','Θ(n²)',['Θ(n)','Θ(log n)','Θ(n log n)'],'執行次數為 1+2+…+n=n(n+1)/2；二次項主導，得到 Θ(n²)','內層長度變動不表示總和只剩線性。')])
bools(T,1,[
('Binary search 可以在完全未排序的 array 上，直接依中間值排除半邊',False,'未排序時，小於中間值的元素仍可能出現在右半；排除半邊會遺漏正確答案','先確認輸入前提。'),
('BFS 常用 Queue 保存待處理的頂點',True,'Queue 讓較早發現的頂點先展開；因此可以維持由近到遠的層序','若直接換成 Stack，遍歷性質就不同。'),
('DFS 找到的第一條路徑必定是無權圖的最短路徑',False,'DFS 可沿一條長路徑深入後才發現目標；另一條較短路徑可能尚未探索','最短邊數路徑是 BFS 的典型保證。'),
('程式只有一層迴圈，時間就必定為 O(n)',False,'迴圈的次數與每次工作量都要計算；例如每次把索引乘 2 的迴圈通常只有 O(log n) 次','語法的層數不能代替成本分析。'),
('線性搜尋在第一個元素命中時，其最佳情況可為 O(1)',True,'找到目標後可立即停止；只需一次檢查，與 n 無關','最佳情況和最壞情況可以不同。'),
('遞迴函式的 base case 若永遠到不了，仍保證會正常結束',False,'停止條件必須能由遞迴進展到達；否則可能無限遞迴或耗盡呼叫堆疊','寫在程式中的條件不等於實際能觸發。')])
bools(T,2,[
('Merge sort 的 merge 步驟能在 O(n) 時間合併兩個已排序子陣列',True,'每一步把目前較小的首元素放入輸出；每個元素至多被依序處理常數次','合併的兩段必須已排序。'),
('在所有邊權都相同且為正的圖中，BFS 可求最小總權重路徑',True,'相同正權重讓總權重與邊數成正比；BFS 求出的最少邊數路徑也使總權重最小','邊權不相同就不能直接套用。'),
('使用更多記憶體一定會讓演算法的漸近時間變小',False,'額外記憶體只有被有效用於減少工作時才有幫助；無用途地配置陣列不會改變演算法步數','Space-time tradeoff 是設計選擇，並非自然保證。'),
('存在多種合法 topological order 的 DAG，表示 topological sort 演算法錯誤',False,'偏序只限制依賴邊兩端的先後；沒有依賴關係的頂點可能交換而仍合法','非唯一解不等於錯誤。'),
('Counting sort 的 O(n+k) 中，k 通常代表 key 範圍大小',True,'計數陣列要涵蓋 key 範圍並掃描；因此成本同時取決於資料個數 n 與範圍 k','若 key 範圍極大，不能只看 n。'),
('只有 optimal substructure，便足以證明任何 greedy 選擇都正確',False,'許多 DP 問題也有 optimal substructure；還需要證明該局部選擇可安全納入某個最優解','DP 可分解最優解，不代表隨意貪婪就對。')])
bools(T,3,[
('對每條邊權重都加 1，最短路徑一定不變',False,'不同路徑可能經過不同邊數；每邊加 1 會對較多邊的路徑加上更多成本','把所有邊乘相同正數和每邊加常數不同。'),
('比較排序的 Ω(n log n) 下界，也表示 counting sort 不可能是 O(n+k)',False,'比較排序的下界建立於只靠比較區分排列；Counting sort 使用 key 範圍與計數，超出該模型','下界必須連同計算模型一起理解。'),
('Dijkstra 用 priority queue 就能自動解決負權邊造成的正確性問題',False,'Priority queue 只加速選取目前最小暫定距離；它不會恢復被負權破壞的貪婪正確性','更快的資料結構無法修補錯誤前提。'),
('對連通無向加權圖，若所有邊權皆不同，MST 唯一',True,'每個 cut 的最輕邊不會出現同權並列；交換論證可排除兩棵不同的最小生成樹','反過來說，有同權邊不表示 MST 必定不唯一。'),
('若 T(n)=T(n/2)+1 且 T(1)=1，對 n=2 的冪，T(n)=Θ(log n)',True,'每次規模減半，到 1 需要 log₂ n 層；每層常數工作，總共 Θ(log n)','這裡只有一個子問題，不能當成兩個。'),
('0/1 knapsack 一維 dp 若容量正序更新，可能重複使用同一件物品',True,'較大的容量會讀到本輪較小容量剛更新的結果；這可能把同一件物品的價值累加多次','0/1 與 unbounded 的更新方向要分清楚。')])
numbers(T,1,[
('未排序 array 有 11 個元素。Linear search 查無目標，最壞要檢查幾個元素？',11,'個','沒有排序資訊就不能直接排除未檢查的元素；確認不存在需檢查全部 11 個','查無目標不能在第一次不同就停止。'),
('無權圖中，BFS 得到路徑 A→B→C→D。這條路徑經過幾條邊？',3,'條','每一對相鄰頂點形成一條邊；四個頂點沿此路徑連接，共 3 條邊','頂點數與邊數相差一。'),
('迴圈 i 取 0、1、2、3、4，每次執行 cost++ 一次。cost 從 0 開始，最後是多少？',5,'','索引從 0 開始不會少執行一次；0 到 4 共 5 個值，所以增加 5 次','最大索引不是迭代次數。')])
numbers(T,2,[
('T(n)=T(n/2)+1，T(1)=1。當 n=16 時，T(16) 是多少？',5,'','依序展開 16→8→4→2→1；四次加 1 再加 T(1)=1，總和為 5','不要漏掉 base case 的成本。'),
('從 9 個互異數字中找最大值，最少需要幾次兩數比較？',8,'次','每次比較最多排除一個不是最大值的候選；要排除其餘 8 個，至少比較 8 次','這個任務不需要把全部元素排序。'),
('雙層迴圈 i 從 1 到 5，j 從 1 到 i。內層本體總共執行幾次？',15,'次','各輪內層次數為 1、2、3、4、5；加總 1+2+3+4+5=15','不是固定每輪都執行 5 次。')])
numbers(T,3,[
('用 coins={1,3,4} 無限供應，湊出 6，最少需要幾枚？',2,'枚','可用 3+3 湊出 6，只需兩枚；一枚無法直接得到 6，所以兩枚最少','貪婪先選 4 會得到 4+1+1，共三枚，並非最優。'),
('無向圖邊為 AB=1、BC=2、AC=5。最小生成樹總權重是多少？',3,'','選 AB 與 BC 可連通全部三個頂點且無環；總權重 1+2=3，其他兩邊組合更重','生成樹只需要 V−1 條邊。'),
('0/1 knapsack 容量 5，物品為 (重量2,價值3)、(重量3,價值4)、(重量4,價值5)，每件最多一個。最大價值是多少？',7,'','前兩件重量 2+3=5，可得價值 3+4=7；第三件只能單獨選，價值 5，故最大為 7','不能把同一件物品重複放入。')])
order(T,1,'BFS 從 A 開始，鄰居按字母順序加入 Queue。邊為 A→B、A→C、B→D，請排出首次拜訪順序。',['A','B','C','D'],'A 先將 B、C 加入 Queue；處理 B 時才把 D 排到 C 後面','DFS 常會先沿 B 走到 D，但 BFS 保留層序。')
order(T,2,'對 [7,2,5] 做 insertion sort 的第二輪：已排序前綴是 [2,7]，要插入 5。請排列下列操作。',['保存 key=5','比較 7 與 key','把 7 向右移','把 5 放入索引 1'],'先保存待插入的 key 才能移動較大元素；7 移右後，空出的索引 1 放入 5','移動前不保存 key 可能覆蓋待插入的值。')
order(T,3,'DAG 的依賴是 A→B、A→C、B→D、C→D。每次有多個可選點時選字母較小者，排出 Kahn topological order。',['A','B','C','D'],'一開始只有 A 的 indegree 為 0；移除 A 後依規則選 B、C，最後 D 才能進入','D 必須等 B、C 都完成，不能只等其中一個。')

T='作業系統'
choices(T,1,[
('兩個 thread 屬於同一 process，通常會共享哪項資源？','同一個 virtual address space',['各自的 program counter','各自的 register 值','各自的 call stack'],'同一 process 的 thread 共用程式碼與位址空間；每個 thread 仍需要自己的執行位置、暫存器與 stack','共享 process 不等於共享每一項執行狀態。'),
('Process 在等待磁碟 I/O 完成時，最典型的狀態是？','Blocked / Waiting',['必定 Running','已完成 Terminated','必定持有 CPU 忙等'],'等待 I/O 時通常無法繼續執行；OS 會讓出 CPU，待事件完成後才轉為 Ready','Ready 是可以執行但尚未取得 CPU。'),
('Context switch 最主要是在切換什麼？','目前 CPU 執行的 context',['每次一定重開整台機器','每次一定清空磁碟','使用者帳號密碼'],'OS 保存目前執行狀態，載入另一個 context；讓另一個 thread 或 process 接續執行','切換不同 context 不需要重新啟動電腦。'),
('Critical section 是指哪段程式？','存取需要同步的共享狀態的區段',['所有函式的第一行','執行時間最長的程式','只能放在 kernel 的程式'],'共享狀態在並行操作時可能產生 race；需要以互斥或其他同步規則保護相應區段','是否重要或耗時不是 critical section 的定義。'),
('Virtual memory 最直接提供哪種抽象？','每個 process 看到自己的位址空間',['讓磁碟速度變成 CPU 速度','所有 process 共用相同 pointer 意義','RAM 永遠不會滿'],'OS 與硬體把虛擬位址轉為實體位址；不同 process 因而能以獨立位址空間執行','虛擬位址相同不保證映射到相同實體位置。'),
('System call 通常用來做什麼？','向 OS 請求受控的核心服務',['直接取消所有權限檢查','只進行純數學運算','必定建立新 process'],'應用程式藉由定義好的介面要求 kernel 服務；例如檔案存取或建立 process','呼叫一般函式不一定會進入 kernel。')])
choices(T,2,[
('兩個 thread 都做 counter++，為何結果可能少於預期？','讀取、加一、寫回可能交錯',['整數加法永遠有誤差','每個 thread 必定不共享 counter','CPU 只能做減法'],'Counter++ 通常不是單一步驟；兩者可能讀到同一舊值，最後寫回同一結果而遺失一次更新','一行程式碼不保證是一個 atomic operation。'),
('Condition variable 的 wait 應放在 while 檢查條件中，最主要原因是？','醒來後條件可能仍不成立',['While 會自動取得所有鎖','Signal 會永久保存條件為真','If 語法不能放函式呼叫'],'喚醒不表示條件此刻一定成立，還可能有其他競爭者；持鎖重新檢查 predicate 才能安全繼續','Signal 是通知，不是資源預約。'),
('TLB miss 但 page table 顯示 page 已在 RAM，接下來通常是？','查 page table 並補入 TLB',['必定從磁碟載入 page','必定終止 process','直接當作 page fault'],'TLB 只是位址轉譯的快取；Miss 時仍可能在 page table 找到有效映射，無須讀磁碟','TLB miss 不等於 page fault。'),
('Round Robin 的 time quantum 過小，通常會增加什麼成本？','Context switch 的比例',['每個 process 的實際工作量','磁碟容量','頁面大小'],'Quantum 越小越常發生搶占；切換所需的固定時間會占用更高比例的 CPU 時間','反應較快與切換成本更高可能同時發生。'),
('哪個方法主要防止兩個 thread 同時進入同一 critical section？','Mutex',['Virtual address translation','只提高 CPU 頻率','把變數名稱改長'],'Mutex 提供取得鎖後才能進入的互斥規則；其他 thread 必須等待持鎖者釋放','速度變快不會讓多步驟更新自動成為 atomic。'),
('Deadlock 與 starvation 的差別，哪個敘述最準確？','Starvation 可在其他工作持續前進時發生',['兩者都要求所有 thread 完全停止','Starvation 只會由磁碟造成','Deadlock 不涉及等待'],'Starvation 是某個工作長期得不到資源；系統其他部分可能仍正常進行，而 deadlock 涉及彼此無法前進的等待','系統仍有進展不表示每個工作都公平。')])
choices(T,3,[
('P1 持有 A 等 B，P2 持有 B 等 A，且資源不可搶占。最符合哪個情況？','Deadlock',['單純 TLB miss','正常 FIFO 完成','只有 cache hit'],'兩個工作各自等待另一方持有的資源；在無外力釋放的條件下形成循環等待而無法前進','只看 CPU 是否仍跑其他程式，不能排除此兩者的 deadlock。'),
('採 LRU，有 3 個 frame，已依序存取 A、B、C，再存取 A。接著 D 缺頁時淘汰誰？','B',['A','C','D'],'存取 A 後最近使用順序變為 A、C、B；B 最久沒有被使用，因此被 LRU 淘汰','FIFO 仍會看最早載入的 A，與 LRU 不同。'),
('Banker’s algorithm 的 safe state 表示什麼？','存在至少一個可讓所有工作完成的安全順序',['目前沒人持有資源','所有請求都能立刻核准','未來必定不會有人再請求'],'Safe state 允許依某種順序分配並回收資源；只要有這種完成順序，就能避免進入不安全配置','Unsafe 不代表現在已經 deadlock，但不具完成保證。'),
('Counting semaphore 初值為 1，兩個 thread 要保護共享區段，正確基本安排是？','進入前 wait，離開後 post',['進入前 post，離開後 wait','只在離開後 wait','只讀 semaphore 值不用修改'],'Wait 會原子取得一個許可，無許可者等待；離開時 post 歸還，讓下一個 thread 可以進入','讀到值為 1 再另外減一不是安全的原子取得。'),
('Page fault handler 從磁碟載入頁面期間，原 thread 的 CPU 使用情形通常是？','Blocked，讓其他 ready 工作使用 CPU',['持續執行原本尚未完成的 load','整台機器所有 CPU 必定停止','自動略過造成 fault 的指令'],'故障指令必須等頁面備妥才能安全繼續；OS 通常阻塞該 thread 並安排其他工作','Page fault 不是把需要的資料直接當成 0。'),
('持鎖 thread 在執行途中被 scheduler 搶占，是否表示 mutex 已自動釋放？','沒有，鎖通常仍由它持有',['有，所有鎖都隨搶占釋放','有，而且共享更新必定完整','只有單核心時會自動釋放'],'CPU 排程與鎖的擁有權是不同機制；一般 mutex 由程式明確解鎖，搶占不會自動完成解鎖','因此 critical section 太長也可能影響其他等待者。')])
bools(T,1,[
('Ready 狀態表示 process 已具備執行條件，只是在等待 CPU',True,'Ready queue 保存可以執行的工作；與等待外部事件的 Blocked 不同','Ready 不等於此刻正在 Running。'),
('同一 process 的兩個 thread 通常各自有獨立 stack',True,'每個 thread 有自己的函式呼叫與區域執行狀態；因此需要分開的 stack','Stack 內容仍位於同一 process 的位址空間內。'),
('Program 檔案與正在執行的 process 是完全相同的概念',False,'Program 是靜態指令與資料；Process 還包含位址空間、開啟資源與目前執行狀態','同一程式可以同時有多個 process。'),
('單核心系統完全不會出現 race condition',False,'Scheduler 仍可在多步操作中間切換 thread；交錯執行同樣可能造成遺失更新','Concurrency 不要求實體上同一瞬間跑兩個指令。'),
('Kernel mode 通常比 user mode 具有更多硬體操作權限',True,'特權指令與受保護資源由核心控制；應用程式透過受控介面請求服務','這是保護邊界，不是程式語言的差別。'),
('當 process 等待 I/O，CPU 一定只能空轉到它完成',False,'若有其他 Ready 工作，OS 可以切換過去執行；這是多工提高利用率的方式之一','單一工作的等待不必等於整個 CPU 閒置。')])
bools(T,2,[
('Mutex 能讓多行共享資料更新成為受保護區段，但所有存取者都必須遵守相同鎖定規則',True,'鎖無法阻止不取得它的程式直接存取資料；互斥協定必須由相關執行路徑共同遵守','只鎖 writer 而任由其他 writer 無鎖寫入仍會出事。'),
('TLB miss 必定代表所需頁面不在 RAM',False,'TLB 只存部分轉譯項目；Page table 仍可能記錄 page 已在 RAM','Translation cache miss 與 page absence 是不同事件。'),
('Paging 使用固定大小的 page 與 frame',True,'Virtual memory 以 page 切分，實體記憶體以同尺寸 frame 承接；映射不要求所有 page 在實體上連續','這與 variable-sized segmentation 不同。'),
('把 time quantum 無限縮小，Round Robin 的有效 CPU 利用率一定變好',False,'每次切換都有成本；Quantum 太小會讓切換成本占比增高，壓縮實際運算時間','回應時間與吞吐量可能有取捨。'),
('Condition variable 的 signal 通常不代表等待者可以略過共享條件檢查',True,'等待者重新取得鎖時，共享狀態可能已被其他 thread 修改；因此必須重新檢查條件','喚醒與條件成立不是同一件事。'),
('Virtual address 相同的兩個 process，必定存取同一個 physical frame',False,'每個 process 可有不同 page table；相同 virtual page number 因而可對應不同 frame','只有明確共享的映射才可能指向同一實體區域。')])
bools(T,3,[
('LRU 與 FIFO 在所有 page reference sequence 上，選出的 victim 都相同',False,'FIFO 看載入先後，LRU 看最近一次使用時間；重新存取舊頁面可能改變 LRU 次序但不改 FIFO 次序','兩者在部分序列相同，仍不是同一演算法。'),
('只要破壞 deadlock 四個必要條件中的任一個，就可阻止該類資源 deadlock',True,'Mutual exclusion、hold and wait、no preemption、circular wait 必須同時存在；讓其中一項無法成立即可排除 deadlock','不是說保有四條件就一定已經 deadlock。'),
('Semaphore 的 wait 檢查許可與消耗許可，必須具有原子性',True,'若檢查與減值可交錯，兩個 thread 可能同時拿到最後一個許可；原子操作才能維持計數限制','只是把整數設成 shared variable 不足以同步。'),
('Unsafe state 與已發生 deadlock 是同義詞',False,'Unsafe 表示無法保證存在安全完成序；工作仍可能因實際請求較少而繼續完成','Banker 的保守判定不是目前等待圖的直接描述。'),
('在所有 thread 一致按照 A 再 B 的全域順序取得這兩把鎖，可避免這兩把鎖形成循環等待',True,'所有等待只能朝同一鎖順序前進；不會同時出現持 B 等 A 的反向路徑','前提是所有相關取得路徑都遵守順序。'),
('Page fault 處理完畢後，一般要讓造成 fault 的指令重新執行',True,'原本的記憶體存取尚未成功完成；映射與資料備妥後重新執行，才能維持程式語意','不能直接跳過有資料相依的 load 或 store。')])
numbers(T,1,[
('三個 process 都只需 4 ms CPU，依序執行，忽略所有切換成本。總 CPU 工作量是多少 ms？',12,'ms','每個工作各使用 4 ms CPU；三個工作加總為 3×4=12 ms','沒有加入題目明確忽略的切換時間。'),
('Page size 為 1024 bytes，virtual address 為 2500。Page offset 是多少 bytes？',452,'bytes','Offset 是位址除以 page size 的餘數；2500=2×1024+452，因此 offset=452','商 2 是 virtual page number，不是 offset。'),
('Counting semaphore 初值 3，連續三次成功 wait，尚無 post，目前值是多少？',0,'','每次成功 wait 取得一個許可；3−3=0，沒有剩餘許可','下一次 wait 通常要等待，不是直接成功拿到第四個。')])
numbers(T,2,[
('FCFS：P1、P2、P3 都在 t=0 到達，CPU burst 分別 5、2、3 ms，按 P1→P2→P3 執行。P3 的 waiting time 是多少？',7,'ms','P3 要等待前面的 P1 與 P2；5+2=7 ms，尚未包含 P3 自己的執行時間','Completion time 與 waiting time 不同。'),
('Page size 為 4 KiB，page offset 需要幾個 bit？',12,'bits','4 KiB=4096 bytes=2^12 bytes；byte-addressable 系統的 offset 需 12 bits','KiB 是 1024 bytes，不是 1000。'),
('共發出 20 次記憶體位址轉譯，TLB hit 15 次。Hit rate 為多少？用 0 到 1 的小數填答。',0.75,'','Hit rate=命中次數÷總次數；15÷20=0.75','不要填成 miss rate 0.25 或百分數 75。')])
numbers(T,3,[
('Demand paging 有 2 個初始空 frame，採 FIFO，reference string 為 A、B、A、C、B。共幾次 page fault？',3,'次','A、B 首次出現各 fault，接著 A 命中；C 淘汰最早載入的 A，最後 B 仍在，所以共 3 次','FIFO 不因第二次使用 A 而更新載入順序。'),
('RR quantum=2 ms，P1 burst=3、P2 burst=2 ms，皆在 t=0 到達，先跑 P1，忽略切換成本。P2 完成時間是 t=幾 ms？',4,'ms','P1 先跑 t=0 到 2，剩 1 ms；P2 接著跑 t=2 到 4 並完成','P1 未用完 burst 不會一直占到 t=3。'),
('一個系統有 8 個同型資源，P1 已持有 2、P2 已持有 3，沒有其他占用。目前 Available 為多少？',3,'個','已配置總數為 2+3=5；Available=8−5=3','可用量要扣已配置，不是扣未來最大需求。')])
order(T,1,'Process 原本正在 Running，接著提出阻塞式 I/O；I/O 完成後等待排程，再次獲得 CPU。請排列這段狀態變化。',['Running（提出 I/O 前）','Blocked（等待 I/O）','Ready（I/O 已完成）','Running（再次取得 CPU）'],'阻塞 I/O 先讓工作進入等待狀態；完成後變 Ready，再由 scheduler 選上才能 Running','I/O 完成不保證立刻搶到 CPU。')
order(T,2,'以 mutex 保護 counter++，請排出單一 thread 的基本操作順序。',['lock(mutex)','讀取 counter','把值加 1 並寫回','unlock(mutex)'],'取得互斥鎖後才能讀改寫共享 counter；更新完成後釋放，讓下一個遵守協定的 thread 進入','不能把讀取放在鎖外，否則可能使用舊值覆蓋別人更新。')
order(T,3,'Demand paging 發現合法頁面不在 RAM，假設已有可用 frame。請排列典型處理流程。',['觸發 page fault 進入 kernel','從 backing store 載入頁面','更新 page table 與必要的轉譯狀態','重新執行造成 fault 的指令'],'Fault handler 先把缺少的資料載入 frame；映射更新後才可重試原存取','題目已提供空 frame，因此不需額外安排 victim 淘汰。')

T='計算機組織'
choices(T,1,[
('後面的指令 B 需要讀取指令 A 尚未寫回的結果，這是哪一種 data hazard？','RAW (Read After Write)',['WAR (Write After Read)','WAW (Write After Write)','Control hazard'],'B 的 read 依賴先前 A 的 write；資料還未就緒時提早讀取，會拿到舊值，屬 RAW','RAW 的名稱描述程式應有的先寫後讀依賴，不是錯誤發生時的順序。'),
('同一個 cycle，instruction fetch 與 data load 爭用單埠記憶體，屬於哪一種 Pipeline hazard？','Structural hazard',['RAW data hazard','Control hazard','Integer overflow'],'兩個操作同時需要同一硬體資源；資源無法同時服務兩者，屬 Structural hazard','不是因為讀到了尚未產生的暫存器資料。'),
('Branch 的下一個取指位址尚未確定，最直接涉及哪種 Pipeline hazard？','Control hazard',['WAW hazard','Structural hazard 必定發生','Cache capacity miss'],'Branch 會影響控制流與下一個 PC；在結果確定前無法保證已取指令屬正確路徑','Branch 是否同時造成其他停頓，還要看具體硬體。'),
('Forwarding / Bypassing 的主要用途是？','把已產生的結果直接送到後續需要它的階段',['在資料尚未產生前就提前送出 load 的正確值','消除所有指令之間真正的 read/write 相依','把兩條相依指令自動合併成同一條指令'],'部分結果在寫回 register 前已可使用；Forwarding 提供旁路，減少某些 RAW 相依造成的等待','不是所有 data hazard 都能完全零停頓解決。'),
('8-bit unsigned integer 能表示的最大值是多少？','255',['127','256','128'],'8 bits 有 2^8 種組合；Unsigned 從 0 開始，因此最大值為 2^8−1=255','256 是可表示的數量，不是最大值。'),
('Cache hit 代表什麼？','所需資料可由目前查詢的 cache 提供',['資料必定已寫入磁碟','所有 cache 層都 miss','CPU 完全不需要時間'],'Cache controller 查到有效且符合所需區塊的項目；可由這層 cache 回應該次存取','Hit 仍有存取延遲，不代表耗時為零。')])
choices(T,2,[
('較晚指令先寫入 register，覆蓋較早指令尚未讀取的舊值，這是哪種 hazard？','WAR (Write After Read)',['RAW (Read After Write)','WAW (Write After Write)','Control hazard'],'較早 read 應在較晚 write 前完成；若後者提早覆蓋，會破壞原本的反相依，稱 WAR','基本 in-order 五階段 Pipeline 通常不會產生這種次序顛倒。'),
('兩條指令寫同一個 destination，卻以錯誤順序完成寫入，屬於哪種 hazard？','WAW (Write After Write)',['WAR (Write After Read)','RAW (Read After Write)','Structural hazard 必然發生'],'兩次 write 應依程式順序保留最後一次的結果；寫回次序顛倒會留下錯誤值，屬 WAW','只是 destination 相同不表示一定出錯，關鍵是寫入順序。'),
('理想 5-stage Pipeline，每階段 1 cycle、單發射、沒有 stall，從空管線開始執行 8 條指令，共需幾 cycles？','12',['8','13','40'],'第一條指令需要 5 cycles 通過全部階段；後面 7 條每 cycle 完成一條，共 5+7=12','公式是 k+n−1，不是 n，也不是 k×n。'),
('經典 IF/ID/EX/MEM/WB Pipeline，即使有常見 Forwarding，緊接 load 的相依 ALU 指令仍可能需要 stall，原因是？','Load 資料到 MEM 後才產生，趕不上下一條的 EX',['所有 Forwarding 都必須等到 WB 後才能使用結果','只要 data cache hit，任何 load 後面都必須 stall','Load 與下一條 ALU 的 destination 必定相同，屬 WAW'],'緊接的指令在下一個 cycle 進 EX 時，需要 load 的結果；該結果要等前條 MEM 結束才可取得，形成 load-use hazard','Forwarding 能減少等待，但不能把尚未產生的資料提前送到。'),
('Register renaming 最直接消除哪些 false dependencies？','WAR 與 WAW',['所有 RAW','所有 Control hazard','Cache miss'],'不同邏輯寫入可映射到不同 physical register；因此可去掉由名稱重用造成的 WAR、WAW','真正消費前一結果的 RAW 依賴仍然存在。'),
('AMAT=hit time+miss rate×miss penalty，miss penalty 以額外延遲計。Miss rate 減半但其他不變，AMAT 如何變？','只有 miss 額外成本那一項減半',['整個 AMAT 必定減半','Hit time 自動變兩倍','必定不變'],'Hit time 仍是每次存取的固定基礎成本；減半的只有 miss rate×miss penalty 這一項','不能忽略未改變的 hit time。')])
choices(T,3,[
('基本 in-order IF/ID/EX/MEM/WB Pipeline，所有 register read 在 ID、write 在 WB 且保持順序。通常真正需要處理的是哪種 register data hazard？','RAW',['WAR 必定發生','WAW 必定發生','三者必定都同時發生'],'固定階段且依序進行，較早 read 與 write 不會被較晚者以相反順序超越；但較晚 read 仍可能等不到前條結果，因此需處理 RAW','WAR、WAW 常在更複雜的不同延遲或 out-of-order 設計中出現。'),
('程式有 40% 執行時間可加速至 2 倍，其餘不變。依 Amdahl’s law，總 speedup 最接近？','1.25',['2.00','1.40','0.80'],'新時間比例為 0.6+0.4/2=0.8；Speedup=1/0.8=1.25','可加速部分的 2 倍不能直接當成整體 speedup。'),
('Direct-mapped cache 有 4 個 set、block size 16 bytes。Byte address 80 對應哪個 set？','1',['0','2','3'],'Block number=floor(80/16)=5；Set index=5 mod 4=1','先除 block size，再取 set 數的餘數。'),
('32-bit byte address，cache 有 64 個 set、block size 16 bytes。Tag 需要幾 bits？','22',['26','16','10'],'Block offset 需要 4 bits，set index 需要 6 bits；Tag=32−4−6=22 bits','Associativity 影響每組 way 數，不直接加到 address index bits。'),
('兩個 8-bit two’s-complement 數 01111111 與 00000001 相加得到 10000000。Signed overflow 是否發生？','有，兩個正數得到負號結果',['沒有，因為 unsigned 可表示 128','沒有，只要還是 8 bits 就合法','只有 carry-out=1 才是 signed overflow'],'兩個輸入分別為 127、1，正確和 128 超出 signed 8-bit 上限 127；截成 8 bits 後變成 −128，表示 signed overflow','Carry-out 與 signed overflow 是不同判準。'),
('相同程式在 CPU X、Y 的 execution time 為 6 s、4 s。Y 相對 X 的 speedup 是？','1.5',['0.667','2','10'],'Speedup 用舊時間除以新時間；6/4=1.5，表示 Y 完成相同工作快 1.5 倍','時間與效能成反比，不能把分子分母顛倒。')])
bools(T,1,[
('Pipeline 的 throughput 提高，並不保證單條指令的 latency 同比例降低',True,'Pipeline 讓不同指令的階段重疊；單條指令仍需通過所有階段，另可能有暫存器成本','每 cycle 完成一條不等於一條只花一個 cycle。'),
('RAW 是 Read After Write，表示較晚讀取依賴較早的寫入結果',True,'後續指令需要先前指令產生的值；若使用時結果未就緒，就需等待或 forwarding','RAW 與反相依 WAR 不同。'),
('Branch prediction 正確就表示所有 data hazard 也被消除',False,'Branch prediction 處理控制流預測；Register 資料相依仍可能需要 forwarding 或 stall','不同類型的 hazard 需要各自處理。'),
('一個 byte 通常由 8 個 bit 組成',True,'常見 byte-addressable 架構以 8-bit byte 為基本位址單位；本題採這個常用定義','資料傳輸速率的 bit 與儲存容量的 byte 要分清。'),
('同樣指令數與 CPI 下，提高 clock frequency 會降低 CPU execution time',True,'時間等於 instruction count×CPI÷clock frequency；其餘固定時，分母變大使時間降低','實際程式還可能受其他因素限制，但本題固定它們。'),
('Cache hit 表示資料一定同時也存在 CPU register 中',False,'Cache 與 register 是不同層次的儲存；命中只表示該層 cache 能提供需要的資料','不要把兩層儲存體視為同一個。')])
bools(T,2,[
('理想單發射 Pipeline 填滿後，每個 cycle 最多完成一條指令，不表示從第一個 cycle 就會完成一條',True,'空 Pipeline 需要先經過填入階段；首條完成後，理想狀態才可每 cycle 再完成一條','有限指令數要計入填入與排空的效果。'),
('Forwarding 能解決所有 load-use hazard，因此任何 Pipeline 都不需要 stall',False,'資料必須先實際產生才能旁路；典型五階段 load 的結果常趕不上緊接指令的 EX','硬體時序與資料可用時間不能忽略。'),
('WAR 與 WAW 可由 register renaming 消除，但 RAW 的真正資料依賴仍在',True,'Renaming 分開重用的 register 名稱，移除 false dependency；使用前條產生值的需求並未消失','不能靠改名字提前算出尚未產生的結果。'),
('Little-endian 會把一個 byte 內的 bit 順序也全部反轉',False,'Endianness 討論多 byte 數值在記憶體的 byte 排列；不是把單一 byte 內每個 bit 翻轉','0x12 的 byte 不會因小端序自動變成 0x48。'),
('Direct-mapped cache 中，每個 memory block 只能映射到一個特定 set',True,'Block number 經 index 計算後決定唯一 cache 位置；該位置一次只有一個 way','不同 block 仍可能映射到同一 set 而互相衝突。'),
('比較兩個 CPU 時，只知道 clock frequency 就足以判定同一程式誰先完成',False,'Execution time 還取決於 instruction count 與 CPI；較高頻率可能伴隨較多 cycles 或指令','效能比較應對應相同工作量與完整時間公式。')])
bools(T,3,[
('理想 k-stage、單發射、每階段 1 cycle 的 Pipeline，自空管線執行 n 條指令需 k+n−1 cycles',True,'第一條完成需要 k cycles；其餘 n−1 條理想上每 cycle 完成一條','假設無 stall、flush 與多發射，才能直接使用此式。'),
('在基本 in-order 五階段 Pipeline 中，兩條指令寫相同 register 就必定發生 WAW hazard',False,'固定 WB 順序維持程式先後，最終留下正確的較晚結果；相同 destination 本身不是次序違反','區分資料名稱相依與實際危險的時序。'),
('固定總資料容量與 block size，增加 associativity 通常會減少 set 的數量',True,'容量=set 數×ways×block size；其餘固定時，ways 增加必須由 set 數下降平衡','Ways 與 set 數不是可在容量固定時都任意增加。'),
('Signed overflow 與 unsigned carry-out 在所有加法中都相同',False,'Signed overflow 比較有號範圍，carry-out 則反映超出無號位元寬度；127+1 的 8-bit 有號加法就是兩者不同的例子','不要只看最高位 carry 就判定有號溢位。'),
('Amdahl’s law 中，只有一半原執行時間可加速，即使那部分瞬間完成，總 speedup 也不超過 2',True,'未加速的一半仍占原時間 0.5；新時間下限為 0.5，所以最大 speedup 為 1/0.5=2','忽略不可加速部分會高估整體改善。'),
('Cache miss rate 降低，AMAT 一定減半，與 hit time 無關',False,'AMAT 保留 hit time 基礎項；只有 miss 成本會隨 miss rate 改變，比例取決於各項大小','題目若沒有給出具體數值，不能聲稱固定減半。')])
numbers(T,1,[
('8 bits 的 unsigned integer 可表示幾種不同數值？',256,'種','每個 bit 有 2 種可能，8 個 bit 組合為 2^8；因此有 256 種，範圍為 0 到 255','數量 256 與最大值 255 不同。'),
('Binary 10110₂ 的 unsigned 十進位值是多少？',22,'','各位權重為 16、8、4、2、1；取值為 16+4+2=22','不能把二進位字串當作十進位 10110。'),
('一個 32-bit 數值，在每 byte=8 bits 的系統中占幾 bytes？',4,'bytes','Byte 數=bit 數÷8；32÷8=4 bytes','bit 與 byte 不是相同單位。')])
numbers(T,2,[
('理想 5-stage Pipeline，每階段 1 cycle、單發射、無 stall，從空管線執行 10 條指令需幾 cycles？',14,'cycles','首條指令需要 5 cycles；剩下 9 條每 cycle 完成一條，5+9=14','不要把 5×10 當成有重疊的 Pipeline 總時間。'),
('CPU 執行 100 條指令，平均 CPI=2，總共用了幾個 clock cycles？',200,'cycles','CPI 是每條指令平均所需 cycles；100×2=200 cycles','本題沒有問秒數，不需要除 clock frequency。'),
('Cache hit time=2 ns，miss rate=0.1，miss penalty 為額外 30 ns。AMAT 是多少 ns？',5,'ns','AMAT=hit time+miss rate×額外 miss penalty；2+0.1×30=5 ns','Penalty 已定義為額外時間，不要再重複加 hit time。')])
numbers(T,3,[
('理想 5-stage、單發射 Pipeline 自空管線執行 8 條指令；另有 2 個 stall cycles，沒有 flush。總共幾 cycles？',14,'cycles','沒有 stall 時為 5+8−1=12 cycles；再加額外 2 個 stall，共 14 cycles','Stall 是額外週期，不是額外指令。'),
('32-bit byte address、16 個 set、每 block 32 bytes，cache tag 有幾 bits？',23,'bits','Offset=log₂32=5 bits，index=log₂16=4 bits；tag=32−5−4=23 bits','分解的是位址，不是 cache 資料容量的 bit 數。'),
('原程式一半執行時間可加速 3 倍，其餘不變。總 speedup 是多少？',1.5,'','新時間比例=0.5+0.5/3=2/3；Speedup=1÷(2/3)=1.5','不能把一半加速直接與另一半取速度平均。')])
order(T,1,'請依經典五階段 RISC Pipeline 的指令通過順序排列。',['IF — Instruction Fetch','ID — Decode / Register Read','EX — Execute','MEM — Memory Access','WB — Write Back'],'指令先取入與解碼讀取來源，再執行運算；之後依需要存取記憶體，最後寫回結果','多條指令可重疊，但單條指令的邏輯階段仍依此順序。')
order(T,2,'理想 5-stage、單發射 Pipeline，無 stall，自空管線依序送入 I1、I2、I3、I4。請按完成時間由早到晚排列。',['I1 — cycle 5 完成','I2 — cycle 6 完成','I3 — cycle 7 完成','I4 — cycle 8 完成'],'首條指令在 cycle 5 完成；之後每 cycle 完成下一條，因此依序為 5、6、7、8','不能把每條指令的 5-cycle latency 接成完全不重疊的執行。')
order(T,3,'Cache byte address 的三段欄位，請依高位到低位排列。',['Tag','Set index','Block offset'],'低位 offset 選 block 內的 byte，中間 index 選 set；剩餘高位 tag 用來辨識該 set 中保存哪個 memory block','這是位址欄位排列，不是 CPU 查找各欄位的時間順序。')

# Additional numeric challenges cover different quantities and boundary conditions.
# Four fixed cases per method give long cooperative runs an adequate challenge reserve.
for case in range(4):
    h=case+3;n=2**(case+3);i=case*4+8;size=case+7;key=size*3+size-2
    numbers('資料結構',3,[
      (f'根深度為 0，perfect binary tree 高度為 {h}。葉節點共有幾個？',2**h,'個',f'深度 d 的節點數為 2^d，葉都在深度 {h}；因此葉節點為 2^{h}={2**h}','本題問葉數，並非全部節點數。'),
      (f'0-based 完整二元樹，索引 {i} 的右子節點索引是多少？',2*i+2,'',f'右子節點公式為 2i+2；代入 {i} 得 {2*i+2}','右子節點比左子節點索引多 1。'),
      (f'空 hash table 長 {size}，h(k)=k mod {size}，以 linear probing 依序插入 {key}、{key+size}、{key+size*2}。第三個 key 最終位於哪個 0-based 索引？',0,'',f'三個 key 起始 bucket 都是 {size-2}，先占用 {size-2} 與 {size-1}；第三個繞回後占用索引 0','注意表尾的 wrap-around。'),
      (f'Dynamic array 初始容量 1、目前空，每次滿了便擴成 2 倍並複製現有元素。連續 append {n} 次，僅計擴容的元素複製，總共幾次？',n-1,'次',f'需複製的數量為 1、2、4，一直到 {n//2}；等比和為 {n}−1={n-1}','不計每次 append 寫入新元素的成本，也不在最後一次後再無故擴容。'),
      (f'無向圖有 {case+5} 個頂點，使用完整 adjacency matrix 儲存，每格 1 byte，不壓縮對稱位置。需幾 bytes？',(case+5)**2,'bytes',f'完整矩陣有 {case+5} 列與 {case+5} 欄；空間為 {case+5}×{case+5}={(case+5)**2} bytes','無向圖雖對稱，本題明確說不壓縮，因此不能除以 2。'),
      (f'Full binary tree 的每個內部節點恰有兩個子節點，共有 {case+6} 個葉節點。整棵樹有幾個節點？',2*(case+6)-1,'個',f'每個內部節點兩個子節點時，內部節點數等於葉數減 1；總數為 {case+6}+{case+5}={2*(case+6)-1}','Full 不要求每層填滿，但每個非葉節點必須恰有兩個子節點。'),
      (f'Circular queue 陣列長 12，head 指向第一個元素，tail 指向下一個可加入位置，另存 size 區分滿空。head={case+7}、size=7，tail 是哪個索引？',(case+14)%12,'',f'Tail 為 (head+size) mod capacity；({case+7}+7) mod 12={(case+14)%12}','Tail 指的是下一個可加入位置，不是最後一個現有元素。'),
      (f'未平衡 BST 依序插入 1 到 {case+8}，再查找不存在的 key {case+9}。在發現 null 前共比較幾個節點？',case+8,'個',f'遞增插入形成只有右子節點的鏈；搜尋更大的 key 會比較全部 {case+8} 個節點後才遇到 null','Null 不算一個有 key 的節點。')])
    n=2**(case+3);a=case+4;k=case+3
    numbers('演算法',3,[
      (f'i 從 1 到 {case+7}，內層 j 從 1 到 i−1。內層本體總共執行幾次？',(case+7)*(case+6)//2,'次',f'各輪次數為 0、1，一直到 {case+6}；總和為 {case+7}×{case+6}/2={(case+7)*(case+6)//2}','上界是 i−1，不是 i。'),
      (f'T(n)=2T(n/2)+n，T(1)=1。n={n} 時，T(n) 精確值是多少？',n*(case+4),'',f'共有 log₂{n}={case+3} 層非葉層，每層總工作 {n}；再加 {n} 個成本為 1 的葉，總共 {n}×{case+4}={n*(case+4)}','問的是精確值，不只是 Θ(n log n)，也不能漏掉葉成本。'),
      (f'已排序 array 有 {n-1} 個不同 key，採標準每次比較中間元素的 binary search。最壞成功搜尋需比較幾個中間元素？',case+3,'個',f'{n-1}=2^{case+3}−1，可形成 {case+3} 層搜尋決策；最深的 key 需比較 {case+3} 個中間元素','這裡計算中間元素比較次數，非每行條件判斷。'),
      (f'硬幣面額為 {{1,{a},{a+1}}}，每種無限供應。湊出 {2*a} 最少需要幾枚？',2,'枚',f'使用 {a}+{a} 可兩枚完成；沒有面額 {2*a}，因此不可能只用一枚','先拿最大面額可能產生比兩枚更多的結果。'),
      (f'Counting sort 的 key 全在整數區間 −{k} 到 {k+2}，包含兩端。若每個不同 key 配一個 counter，需要幾格？',2*k+3,'格',f'包含兩端的整數個數為上界減下界再加 1；({k+2})−(−{k})+1={2*k+3}','負數可用 offset 轉成非負索引，不代表不能用計數法。'),
      (f'Bubble sort 固定做完整掃描，依序比較相鄰元素：首輪 {case+5} 次，之後每輪少一次直到 1 次，不提早退出。總共比較幾次？',(case+5)*(case+6)//2,'次',f'次數為 {case+5}+{case+4}+…+1；等差和為 {case+5}×{case+6}/2={(case+5)*(case+6)//2}','題目明確說沒有提早退出，不能套用最佳情況。'),
      (f'連通圖本身就是一條路徑，有 {case+5} 條邊，權重依序為 1 到 {case+5}。MST 的總權重是多少？',(case+5)*(case+6)//2,'',f'路徑沒有可替代的連通邊，MST 必須保留全部邊；權重總和 1+…+{case+5}={(case+5)*(case+6)//2}','原圖已是一棵樹，刪除任何一條邊都會失去連通。'),
      (f'0/1 knapsack 容量 5，三件物品 (weight,value) 為 (2,{case+4})、(3,{case+6})、(4,{case+8})，每件最多一個。最大價值是多少？',2*case+10,'',f'前兩件可同時放入，重量 5，價值 {case+4}+{case+6}={2*case+10}；第三件只能單獨放，價值 {case+8}，因此前兩件較佳','不能只因第三件單件價值最高，就直接認定它是最優組合。')])
    b1=3*(case+2);b2=3*(case+1);ms=case+3;page=2**(case+8);off=case+17;frame=case+5
    numbers('作業系統',3,[
      (f'FCFS 中三個工作皆 t=0 到達，順序 P1→P2→P3，CPU burst 分別為 {b1}、{b2}、1 ms，無切換成本。平均 waiting time 是多少 ms？',(2*b1+b2)/3,'ms',f'三者等待時間為 0、{b1}、{b1+b2} ms；平均為 (0+{b1}+{b1+b2})/3={(2*b1+b2)/3} ms','Waiting time 不包含自己的 CPU burst。'),
      (f'Round Robin quantum=2 ms，P1、P2 同時到達，先跑 P1。P1 burst=3 ms，P2 burst={case+3} ms，忽略切換成本。P1 在 t=幾 ms 完成？',5,'ms','P1 先跑 2 ms，P2 接著跑 2 ms；P1 再跑剩餘 1 ms，於 t=5 完成','P2 的 burst 雖不同，但第一次都會用完 2 ms quantum。'),
      (f'Page size={page} bytes，virtual page 2 映射到 physical frame {frame}。Virtual address={2*page+off}，對應的 physical byte address 是多少？',frame*page+off,'',f'Virtual offset=({2*page+off}) mod {page}={off}；Physical address=frame×page size+offset={frame}×{page}+{off}={frame*page+off}','位址轉譯保留 offset，改變的是 page number 對應的 frame。'),
      (f'LRU 有 2 個初始空 frame，reference string 為 {ms}、{ms+1}、{ms}、{ms+2}、{ms+1}。Page fault 共幾次？',4,'次',f'前兩次各 fault，第三次命中 {ms}；第四次淘汰 {ms+1}，第五次再載入 {ms+1}，因此共 4 次','第三次命中會更新 LRU 次序，不能繼續按 FIFO 淘汰。'),
      (f'FIFO 有 3 個初始空 frame，reference string 為 {ms}、{ms+1}、{ms+2}、{ms}、{ms+3}、{ms}。Page fault 共幾次？',5,'次',f'前三次載入，第四次命中但不更改 FIFO 順序；第五次淘汰 {ms}，第六次 {ms} 再 fault，共 5 次','FIFO 的命中不會刷新載入先後。'),
      (f'Byte-addressable virtual address 為 {case+16} bits，page size={2**(case+8)} bytes，使用 single-level page table 且每個 virtual page 一個 entry。共有幾個 entry？',256,'個',f'Page offset 需 {case+8} bits，因此 virtual page number 有 {case+16}−{case+8}=8 bits；Page table 共有 2^8=256 個 entry','表格涵蓋整個 virtual page 空間，與目前實際載入幾頁不同。'),
      (f'TLB lookup={case+1} ns，memory access=100 ns，TLB hit rate=0.8。查表不與記憶體存取重疊，miss 只需另一次 memory page-table lookup，無 page fault。平均存取時間幾 ns？',case+121,'ns',f'Hit 成本為 {case+1}+100，miss 成本為 {case+1}+200；平均 0.8×{case+101}+0.2×{case+201}={case+121} ns','Miss 多一次查 page table，不是代表需要讀磁碟。'),
      (f'Counting semaphore 初值 {case+5}，先成功 wait 3 次，再 post 2 次，沒有其他操作或等待者。目前可用許可數是多少？',case+4,'個',f'每次 wait 減 1，每次 post 加 1；{case+5}−3+2={case+4}','這裡計算可用許可，不是曾經呼叫 wait 的總次數。')])
    sets=2**(case+3);block=2**(case+4);ways=2;bits=32
    proportion,factor,speedup,new_time=[(0.4,2,1.25,0.8),(0.5,3,1.5,2/3),(0.75,3,2,0.5),(0.8,4,2.5,0.4)][case]
    numbers('計算機組織',3,[
      (f'32-bit byte address，cache 有 {sets} 個 set、block size={block} bytes。Tag 需要幾 bits？',32-(case+3)-(case+4),'bits',f'Index 需 {case+3} bits，offset 需 {case+4} bits；Tag=32−{case+3}−{case+4}={32-(case+3)-(case+4)} bits','先取 set 與 block size 的 log₂，不直接減它們的數量。'),
      (f'Cache 資料容量 {sets*block*ways} bytes、{ways}-way、block size {block} bytes，不含 tag 與控制資訊。共有幾個 set？',sets,'個',f'容量=set 數×ways×block size；Set 數={sets*block*ways}÷({ways}×{block})={sets}','Ways 是每個 set 可存的 block 數。'),
      (f'Cache hit time={case+1} ns，miss rate=0.25，額外 miss penalty=16 ns。AMAT 為幾 ns？',case+5,'ns',f'AMAT=hit time+miss rate×額外 penalty；{case+1}+0.25×16={case+5} ns','題目中的 penalty 已是 hit time 之外的額外延遲。'),
      (f'原執行時間有 {proportion*100:g}% 可加速 {factor} 倍，其餘不變。總 speedup 是多少？',speedup,'',f'把原時間設為 1，新時間為 {1-proportion:g}+{proportion:g}/{factor}；原時間除以新時間，可得 speedup={speedup:g}','整體 speedup 不能直接使用可加速部分的倍數。'),
      (f'單發射 {case+4}-stage Pipeline，每 stage 1 cycle，自空管線執行 {case+9} 條指令，總共插入 {case+1} 個 stall cycles，無 flush。需幾 cycles？',3*case+13,'cycles',f'理想總時間=k+n−1={case+4}+{case+9}−1={2*case+12}；再加 {case+1} 個 stall，得到 {3*case+13} cycles','Stall 另加一次，並不每條指令都再加。'),
      (f'CPU 執行 {1000*(case+2)} 條指令，平均 CPI=2，clock frequency=2 MHz。CPU execution time 是多少 ms？',case+2,'ms',f'總 cycles={1000*(case+2)}×2={2000*(case+2)}；2 MHz 每 ms 有 2000 cycles，所以時間為 {case+2} ms','MHz 是每秒一百萬次，不是每 ms 一百萬次。'),
      (f'8-bit two’s-complement bit pattern {format(256-(case+3),"08b")} 表示的十進位有號值是多少？',-(case+3),'',f'最高位為 1，先讀作 unsigned 值 {256-(case+3)}；再減 2^8=256，得 {-(case+3)}','不是只把最高位拿掉後加負號，two’s complement 有自己的權重規則。'),
      (f'Little-endian 中，32-bit 值 0x123456{format(case+10,"02X")} 的最低位址 byte，以十進位表示是多少？',case+10,'',f'Little-endian 把最低有效 byte 放在最低位址，該 byte 為 0x{format(case+10,"02X")}；轉成十進位為 {case+10}','先選 byte，再做十六進位轉十進位，不反轉 byte 內的 bit。')])

# Prefer standard terms, keeping Chinese glosses only where helpful.
replacements=[('管線冒險','Pipeline hazard'),('資料冒險','Data hazard'),('控制冒險','Control hazard'),('結構冒險','Structural hazard'),('理想 5 階段管線，每階段 1 週期，沒有停頓，執行 8 條指令共需幾週期？','理想 5-stage Pipeline，每階段 1 cycle、單發射、沒有 stall。從空管線開始執行 8 條指令，共需幾 cycles？'),('管線','Pipeline'),('小端序','Little-endian（小端序）')]
def polish(value):
    if isinstance(value,str):
        for a,b in replacements:
            if a=='小端序' and 'Little-endian' in value:continue
            value=value.replace(a,b)
        return value
    if isinstance(value,list):return [polish(x) for x in value]
    return value
for q in data['questions']:
    for key in ['question','options','explanation','steps','pitfall']:q[key]=polish(q[key])
    q.setdefault('kind','choice')
    q.setdefault('hint',{'資料結構':'先按資料結構的規則逐步模擬，分清索引、元素值，以及父子或前後連結。','演算法':'留意輸入是否有序、邊權是否符合條件，以及題目問最佳、平均還是最壞情況。','作業系統':'先區分排程、同步與記憶體管理；以事件的發生順序追蹤狀態。','計算機組織':'先確認位元寬度、有號或無號解讀，以及題目使用的單位，再套用對應定義或公式。'}[q['topic']])
data['questions'].extend(new)
by_id={q['id']:q for q in data['questions']}
by_id['co-l2-10'].update(question='Pipelining 主要提升哪一項能力？',explanation='Pipelining 讓多條指令的不同階段重疊執行，主要提升單位時間完成的指令數（throughput）。',steps=['不同指令可以同時位於 IF、ID、EX 等不同階段。','穩定狀態下能更頻繁地完成指令，但單條指令仍需通過全部階段。'])
by_id['co-l3-7'].update(question='理想 5-stage Pipeline，每階段 1 cycle、單發射、沒有 stall。從空管線開始執行 8 條指令，共需幾 cycles？',explanation='首條指令需要 5 cycles，剩下 7 條每 cycle 完成一條，因此共需 12 cycles。',steps=['先計入首條指令通過五個階段的 5 cycles。','再加上剩餘 8−1=7 條的完成間隔：5+7=12 cycles。'],pitfall='k+n−1 才包含初始填入時間。8 是忽略填入時間，40 則是假設完全不重疊。')
by_id['co-l3-8'].update(question='I1: ADD R1,R2,R3；I2: SUB R4,R1,R5。I2 使用 I1 尚未提供的 R1 新值，屬於哪種 data hazard？',options=['Control hazard','WAW (Write After Write)','RAW (Read After Write)','WAR (Write After Read)'],answer=2,explanation='I1 寫入 R1，I2 讀取這個新值。這是真正的先寫後讀相依，稱為 RAW (Read After Write)。',steps=['先標出 I1 的 destination 是 R1，而 I2 的 source 包含 R1。','I2 必須等 I1 的新值可用，或透過 Forwarding 取得，因此這是 RAW。'],pitfall='WAR 關心較晚寫入覆蓋較早尚未讀取的舊值。WAW 則關心兩次寫入的完成順序。')
by_id['co-l3-12'].update(question='Branch prediction 錯誤，必須 flush 已取入的錯誤路徑指令。這主要是哪種 Pipeline hazard？',options=['Structural hazard','RAW data hazard','Control hazard','WAW data hazard'],answer=2,explanation='Branch 決定下一個 PC。預測錯誤使已取入指令來自錯誤路徑，因此屬於 Control hazard。',steps=['先問衝突來自硬體資源、register 資料，還是下一步執行位置。','本題需修正 branch 的控制流與取指路徑，因此是 Control hazard。'],pitfall='Structural hazard 是硬體資源爭用，RAW/WAW 是 register 讀寫相依，並非錯誤路徑的主要原因。')
by_id['co-l2-11']['question']='Little-endian（小端序）會把多 byte 整數的哪個 byte 放在最低位址？'
# A targeted hint gives a method, rather than printing a selected option or final number.
hint_rules=[
 ('二補數|two’s-complement|two.s.complement','n-bit two’s complement 的範圍為 −2^(n−1) 到 2^(n−1)−1。若最高位為 1，亦可把 unsigned 值減 2^n 轉成有號值。'),
 ('無號|unsigned|不同組合|不同數值|幾種','n bits 有 2^n 種組合。Unsigned 從 0 開始，所以最大值比組合數少 1。'),
 ('二進位|Binary|十六進位','先標出每一位的 positional weight，再把有值的位權相加；不要把數值和表示它的字串混為一談。'),
 ('FCFS|waiting time|等待時間','先畫時間軸。Waiting time 是等待 CPU 的時間，不含自己的 burst；平均值要加總各工作等待時間後除以工作數。'),
 ('Round Robin|RR quantum|時間片','畫出每次 quantum 的執行區間，記錄剩餘 burst；尚未完成者回到 Queue 尾端。完成時間與等待時間不同。'),
 ('Semaphore|semaphore|號誌','先記錄目前可用許可。成功 wait 取得一個許可，post 歸還一個；檢查與更新必須是 atomic。'),
 ('Stable|穩定排序|穩定 sort','找出相同 key 的元素，只比較它們排序前後的相對先後，不是要求所有 key 都不同。'),
 ('Min-heap|Max-heap','父子關係限制哪些值能到根，但沒有規定兄弟間的排序；刪除根後還要修復 heap。'),
 
 ('endian|Endian|端序','先把整數拆成各個 byte，再區分「最低有效 byte」與「最低記憶體位址」。Endianness 決定的是 byte 順序，不是 bit 順序。'),
 ('RAW|WAR|WAW|data hazard|Data hazard','把兩條指令各自的 source 與 destination 列出，依程式順序標記 read / write；再看哪一次存取必須等待。'),
 ('Forwarding|Bypassing|load-use','畫出 producer 何時產生結果、consumer 在哪個階段需要結果。旁路只能傳送已就緒的值，無法提早產生資料。'),
 ('Branch|branch prediction|分支','先判斷問題來自資料值尚未就緒，還是下一個 PC 未確定。錯誤路徑的指令需要被丟棄。'),
 ('Structural|單埠記憶體','想一想這些同時進行的操作，是否在爭用同一個無法同時服務兩者的硬體資源。'),
 ('Pipeline|Pipelining','先區分 latency 與 throughput。若從空的 k-stage、單發射管線開始，首條花 k cycles，之後每 cycle 最多完成一條，另外加上 stall。'),
 ('AMAT','先寫出 AMAT = hit time + miss rate × 額外 miss penalty；留意比例要用 0 到 1 的小數。'),
 ('CPI|clock|時脈|CPU.*時間','先寫出 CPU time = instruction count × CPI ÷ clock frequency，再確認題目固定了哪些量。'),
 ('Tag|tag|cache.*set|Cache.*address','Byte address 由高到低可拆成 tag、set index、block offset。各欄位 bits 由容量的 log₂ 推得。'),
 ('Amdahl|speedup|加速','先把原時間設成 1，只縮短可加速部分的時間；speedup 是原時間除以新時間。'),
 ('TLB','分開追蹤 TLB 是否命中與 page 是否在 RAM。轉譯快取沒有資料，不一定要讀磁碟。'),
 ('Page offset|page offset|Page size|頁面大小','Page number 是位址除以 page size 的商，offset 是餘數；先確認 bytes 與 KiB 的換算。'),
 ('LRU|FIFO.*frame|FIFO.*page','畫出每次 reference 後 frame 內容。FIFO 看載入時間，LRU 看最近使用時間，兩種規則不要混用。'),
 ('mutex|Mutex|counter|Critical section','把更新拆成 read、modify、write，再檢查鎖是否涵蓋整段操作；一行程式碼不代表 atomic。'),
 ('Condition variable','喚醒只是一個通知。想一想等待者重新取得鎖時，共享條件是否仍保證成立。'),
 ('Deadlock|deadlock|Banker|Unsafe|safe state','畫出誰持有什麼、又在等待什麼。區分「現在無法前進」與「無法保證未來安全完成」。'),
 ('Min-heap|Max-heap|heap|Heap','Heap 只限制父子大小關係，不保證左右子樹排序；模擬時每次都比較當前仍存在的元素。'),
 ('BST|inorder|AVL','先畫出樹並保留每個祖先施加的 key 範圍。Inorder 是左子樹、根、右子樹；排序性不等於平衡。'),
 ('Stack|堆疊','逐步記錄目前頂端，pop 會移除資料。Stack 是 LIFO，中間已移除的元素不會再參與。'),
 ('Queue|queue|佇列','逐步記錄隊首與隊尾。一般 Queue 採 FIFO；circular queue 還要考慮索引繞回。'),
 ('Hash|hash|Linear probing|linear probing','先算起始 bucket，遇到碰撞再依策略探查。Tombstone 與從未使用的格子代表不同狀態。'),
 ('Dijkstra|負權|Bellman','先看邊權限制。問自己：一個目前最小的暫定距離，是否可能被後面的負權路徑再降低。'),
 ('knapsack|coins|湊出','分清每件可用一次還是可重複使用；先列出可行組合，別直接假定局部最大選擇會最優。'),
 ('Binary search|binary search|二分','先確認資料有序，再記錄候選區間。每次排除的範圍必須不可能包含答案。'),
 ('topological|Topological|DAG','每次只能取未完成前驅數為 0 的頂點。有多個可選者時，要依題目的 tie-break 規則。'),
 ('BFS|DFS','先確認使用 Queue 還是 Stack，以及鄰居處理順序。無權圖最少邊數對應的是逐層展開。'),
 ('T\\(n\\)|迴圈|複雜度','別只看迴圈層數；列出每層或每輪的實際工作量，再把它們加總。'),
]
import re
for q in data['questions']:
    if q['hint']=='先寫下位元寬度與時間單位；Pipeline 題先考慮第一條指令，再計算後續完成間隔。':q['hint']='先確認位元寬度、有號或無號解讀，以及題目使用的單位，再套用對應定義或公式。'
    for pattern,hint in hint_rules:
        if re.search(pattern,q['question']):q['hint']=hint;break

data['roles']['knight']['talent']=dict(name='戰術判讀',description='每場戰鬥一次：在單選題排除一個錯誤選項。判斷、填答與排序題不適用。',icon='target')
data['roles']['mage']['talent']=dict(name='星光提示',description='每場戰鬥一次：取得目前題目的解題方向，所有題型皆可使用。',icon='spark')
assert len(new)==320,len(new)
assert len(data['questions'])==464
assert len({q['id'] for q in data['questions']})==464
assert all(n>=28 for n in Counter((q['topic'],q['difficulty']) for q in data['questions']).values())
path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
print(len(data['questions']),Counter(q['kind'] for q in data['questions']))
