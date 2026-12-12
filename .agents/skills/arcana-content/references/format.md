# 教材格式 v1

完整可執行範例見 [math.json](math.json)。以下片段只改兩張卡名。

```json
{
  "version": 1,
  "title": "幾何探險",
  "cards": {
    "strike": {"name": "向量突擊"},
    "guard": {"name": "平面屏障"}
  }
}
```

- version 固定為 1。新教材要有 title 和 cards、questions 至少一種。title 最長 60 字。卡名須唯一，科目與卡名最長 24 字，建議中文 4–7 字。標籤避免尖括號、雙引號及 &。科目「全部」保留給圖鑑。
- cards 為卡牌 ID 對應的物件，每筆可有 name 和 topic。卡牌效果、費用、稀有度、職業和連線規則由遊戲管理。新題庫若缺少原科目，卡牌會依題庫科目順序輪流分配。需要精確配對時指定 topic，值須與題目一致。
- questions 每次提供都代表整份新題庫，最多 5000 題。id 用英數開頭，可含底線或連字號，最多 64 字。id 和題幹分別保持唯一。topic、question、hint、explanation、difficulty、kind、answer 必填。difficulty 為整數 1、2、3。選填 steps 為解題步驟字串陣列，pitfall 為易錯點，unit 為數值單位。文字使用單行純文字。
- choice 要有 3–4 個不同選項，boolean 要有 2 個。answer 為從 0 起算的整數索引。order 提供 2–8 個打散的項目，answer 是每個索引恰好出現一次的排列。numeric 的 options 留空陣列，answer 填 JSON 數字，遊戲採數值相等判定。需要取近似值時在題幹明示精度。每題都應有明確解答。
- 預設 repeat 為 false，同一趟遠征全隊共享不重複題庫。完整長局建議約 450 題，約半數配置給後期挑戰題。數量少的課程可以明示啟用 repeat，合格題用完時按出現次數優先複習，兩位玩家預留的題目仍互斥。至少要有兩題難度 3。小型循環庫建議至少 16 題難度 3，避免兩人同回合暫留多張手牌佔用全部挑戰題。玩家要求絕不重複時，保持 false 並說明題庫耗盡的限制。
- 省略 questions 即沿用目前題庫，省略 cards 即沿用卡名。--replace 以內建資料為起點。--content FILE 直接載入獨立檔，不讀取本機合併結果。站主可透過 ARCANA_CONTENT_DIR 指定持久資料夾，管理指令及伺服器需使用相同設定。只保存目前與上一版，另存原始教材供日後切換。
