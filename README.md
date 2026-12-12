# 知識遠征 Arcana

以 Three.js 製作的雙人合作回合制學習卡牌遊戲。前端為繁體中文，採森林遺跡與奇幻學院風格；Python 伺服器提供真正的雙人房間。

## 啟動

不需要安裝套件，使用 Python 3.9 以上版本即可：

```sh
cd arcana-expedition
python3 server/server.py
```

開啟 http://localhost:4173 即可遊玩。

### 帳號與雙人遊玩

使用首頁的「註冊」建立帳號。帳號為 3–24 個英文字母、數字或底線，不分大小寫。密碼為 15–128 個字元，不需要提供電子郵件。註冊成功會自動登入。兩位玩家使用不同帳號，一人建立房間，另一人輸入六位房間碼加入。單人模式可直接遊玩。

帳號與登入工作階段預設存於 `.arcana-data/accounts.sqlite3`，可用 `--account-db` 指定其他非公開路徑。帳號使用 PBKDF2-HMAC-SHA256 和獨立 salt 儲存密碼雜湊。伺服器只保存工作階段憑證的雜湊，登入 Cookie 七天到期，登出時撤銷。房間狀態仍僅存於記憶體。保留帳號資料庫以便升級後繼續使用原帳號。

本機開發可使用 `http://localhost:4173`。跨裝置遊玩請透過 HTTPS，例如用下方的 Cloudflare Tunnel。瀏覽器會以登入 Cookie 識別帳號，如果要在同一台電腦測試兩位玩家，可以用一般視窗和無痕視窗分別登入。

### Cloudflare Tunnel 與安全設定

正式網域必須明確加入來源白名單：

```sh
python3 server/server.py --host 127.0.0.1 --port 4173 --public-origin https://game.example.com --cloudflare-proxy
```

將 `game.example.com` 改成自己的 HTTPS 網域，並將 Tunnel 的內部服務設成 `http://127.0.0.1:4173`。`--public-origin` 不加結尾斜線，可以重複指定。只在遊戲透過回環介面的 Cloudflare Tunnel 提供服務時使用 `--cloudflare-proxy`，以便依訪客連線位址限制登入嘗試。API 核對 Origin 與 Fetch Metadata，POST 只接受 JSON。房間操作須同時持有登入 Cookie 和該席位的 Bearer 憑證。

`server/security.py` 明列允許公開的 32 個遊戲檔案。GET 與 HEAD 使用同一套檢查，禁止目錄列表、符號連結、目錄穿越及未列入的檔案；即使不小心把 `.env`、備份或 `secrets.json` 放進 `dist/`，也不會因此自動公開。新增合法資產需審查後加入 `PUBLIC_FILES`，並更新測試。網站的 JavaScript、模型和離線題庫本來就會被瀏覽器下載，不能存放金鑰。

回應加入 CSP、禁止嵌入、nosniff、同來源資源限制與不傳送 Referrer 等標頭。CSP 只允許同來源腳本和固定 import map 的 SHA-256，不允許任意 inline script、eval 或向其他 HTTP 主機發送 fetch；Google Fonts 僅獲准載入字型及樣式。import map 有異動時，必須同步更新 CSP hash，`test_security.py` 會檢查一致性。這些措施不取代 OS／Python 更新或主機隔離，也不能由一次檢查推斷過去從未發生外洩。

## 用 AI 自訂題庫與卡名

在 Codex 開啟遊戲根目錄，使用專案附的 [arcana-content 技能](.agents/skills/arcana-content/SKILL.md)。例如輸入這段話。

> $arcana-content 幫我做國中英文過去式練習，出 60 題，附繁體中文詳解，題目用完可以複習。把所有卡名改成英文冒險主題。先讓我看題目和改名前後的差別。

可只換題庫、只改部分卡名，或兩者一起換。戰鬥數值不變。也可以用其他 AI 依[教材格式](.agents/skills/arcana-content/references/format.md)產生 JSON。遊戲不需要 AI 金鑰。先試玩附贈的 20 題數學教材，以下指令不更改預設設定。

```sh
PACK=.agents/skills/arcana-content/references/math.json
python3 server/content.py preview "$PACK" --replace
python3 server/server.py --port 4199 --content "$PACK"
```

開啟 http://localhost:4199/ 。結束試玩後按 Ctrl+C。要長期使用時，站主可在本機執行以下指令，將路徑換成自己的教材檔。

```sh
python3 server/content.py apply "$PACK" --replace
python3 server/content.py status
python3 server/content.py export my-course.json
```

- `--replace` 從內建內容開始。省略時合併到目前設定，提供 questions 就會換掉整份題庫。用 `python3 server/content.py cards` 查卡牌 ID。
- `python3 server/content.py restore` 切回上一版，`python3 server/content.py reset` 回到內建資工題庫。變更後重啟 Python 服務並重新整理網頁，重啟會結束雙人房間。單人存檔和學習紀錄依內容版本分開。
- 每個 Python 服務共用一套教材。啟動參數 `--content FILE` 或 `--builtin-content` 優先於本機設定。只提供靜態檔案的站台不會讀取本機設定。
- 設定預設存於 `.arcana-data/lessons.json`，可用 `ARCANA_CONTENT_DIR` 指定 dist 之外的目錄。管理指令和伺服器請使用同一目錄。教材和解答會傳給瀏覽器，只放可公開的內容。分享時只提供匯出的教材檔，勿分享帳號資料庫。

## 戰鬥與分支路線

每場戰鬥勝利後，從兩條隨機路線中選一條，接著可以向行商買牌、移除卡牌或強化同名攻防牌，最後領取或略過免費卡牌。雙人各投一票，平票時由 1P、2P 輪流決定。選擇菁英伏擊後，下一戰首名敵人生命提高 20%，勝利可取得每回合自動加盾的遺物。行商預留可能的路費，再以剩餘金幣平均分配當站每人可用額度。

雙人首回合全體敵人攻擊，後續穿插錯開的範圍攻擊。兩人同回合各答對一題時各獲得 1 點護盾，每回合一次。取消出牌後同一張手牌會保留原題至回合結束。設定中可選擇快速戰鬥和每題顯示解析。知識圖鑑會依本機帳號或訪客分開保存各科統計與錯題。

## 已實作

- 開啟頁面先選單人／雙人及角色。單人只建立一位角色；雙人各自選角、建立或加入房間，可選兩名騎士或兩名星術師。重整後仍會顯示選單，可選擇繼續單人進度或重新加入房間。
- 全視窗 3D 森林戰場、低角度人物視角、石造遺跡、可拖曳旋轉視角、粒子與光影。
- 可操作角色時，畫面下方中央會顯示固定位置的扇形卡牌；點擊後才顯示右側答題面板。介面包含敵方意圖、位於角色與敵人腳下的生命、護盾及狀態板、能量球、抽牌與棄牌堆。
- 右上角按鈕／F 可切換瀏覽器全螢幕；1–8 選牌、空白鍵結束回合。支援桌面、手機與直向視窗，無需捲動畫面。
- 九種敵人外觀：石像、樹靈、四種骸骨、狂戰士、盜賊與兜帽弩手，包含骨架揮斬、施法與受擊動畫。
- 40 張卡牌，新增力量、靈巧、毒素、壁壘、回收、每回合抽牌與隊友能量接力。手牌上限 8 張；點擊自己的 3D 角色、畫面下方的拿牌按鈕或按 E，鏡頭移到肩後並從手邊展開全部手牌，窄螢幕可橫向滑動查看。以 1–8 選牌、Esc 收牌；角色拿牌時收起武器，施放與收牌後恢復。
- 鏡頭固定仰角，只允許水平旋轉；肩後視角限制在小幅左右調整。滾輪可拉近、拉遠鏡頭，具有縮放上下限與比例顯示，肩後視角限制拉近以避開頭頂血條；重設視角會重設縮放。狀態以可聚焦圖示顯示，懸停、點擊或鍵盤聚焦可查看說明。
- 虛弱降低敵方攻擊 25%，易傷提高全隊卡牌攻擊 50%，在整個敵方階段結束後減少一輪；消耗牌於下一場戰鬥恢復，能力效果於戰鬥結束清除。
- 舊存檔保留生命、答題紀錄與目前戰鬥，原本四站對應到各層 Boss；新遠征從第一層第一戰開始。部分重複起始牌會替換成新功能牌。
- KayKit 真實 GLB 騎士與法師模型、待機與出牌動畫；模型與 Three.js 已存於專案，無需外部 CDN。
- 擊殺使用模型原生 Death 動作，倒下後化為光點消散；沒有骨架動作的石像與樹靈使用傾倒效果。毒素與連攜擊殺也會播放，完成後才進入下一段事件。
- 騎士衝刺揮劍、法師魔法彈、命中閃光與飄字；答題解析會在動作結束後顯示，可重看施放動作。
- 每場有 2–3 隻敵人，逐隻選擇攻擊目標，無外框血條浮在怪物頭上、攻擊意圖位於血條上方，以圖示與數值呈現，懸停或聚焦時才顯示動作、目標與週期說明。敵人各自依不同週期攻擊、防禦或蓄力，意圖顯示傷害、段數與攻擊對象；有單體攻擊與 Boss 全隊攻擊。護盾在整個敵方階段結束後才消退。
- 生命與護盾數字平滑變化，扣血保留延遲殘影。護盾增減、護盾消退、回合能力、狀態套用與疊加都有動畫。
- 人物與怪物都沒有外框面板，狀態圖示排在血條右側；護盾以血條左側的盾牌圖示與數字呈現，保留數值遞增、遞減與圖示提示動畫。能量顯示目前值／3，額外能量可顯示為 5／3。
- 放大卡牌名稱、效果與牌堆文字。卡牌 hover 保留上浮、微幅放大與高亮，只有內層卡面移動，外層按鈕的點擊範圍固定，避免底緣反覆進出觸發範圍；相同手牌內容不因連線輪詢重建 DOM，保留 hover 與鍵盤焦點。卡牌與結束回合按鈕由同一套操作鎖定狀態控制，戰鬥動畫與事件佇列結束後會自動恢復，避免下一回合停留在停用狀態。
- 連線透過有序的戰鬥事件同步動作；所有攻擊共用單一動畫佇列，依伺服器事件序號完整播放，再播放下一段，血條依各段快照變化。隊友攻擊不會關閉你正在作答的題目。
- 單人模式只操作開場選定的一個角色；Python 雙人連線模式可以同一隊伍回合同時選牌、答題。每人各自按下結束我的回合，兩人都完成後才進敵方階段。多個房間可同時運作。
- 戰後雙人可各自同時選獎勵，等待兩人都選好才進下一戰；單人模式只選一次獎勵，立即進下一戰。
- 兩個職業，獨立生命、護盾、能量、抽牌堆、手牌與棄牌堆。每位玩家可以自由選角，雙人可選同職業；玩家座位與職業分開保存，模型與動畫依職業判斷。
- 每張卡牌出牌前回答一道題目；支援單選、判斷、數值填答與點選排序。答對完整效果、答錯一半效果，回顧保留原題、你的答案、正確答案、解題步驟與易混淆處。
- 464 道原創練習題，四科各 116 題（各 28 基礎、28 進階、60 挑戰），包含不同參數的計算練習。216 單選、72 判斷、164 數值填答、12 排序題。使用 RAW / WAR / WAW、Pipeline、Forwarding 等常用術語。
- 同一趟遠征兩人共享已答清單，答錯亦不重出。待答題目會預先保留，避免雙人同時抽到同題。優先同科同難度，再提高難度，必要時跨科；絕不降低卡牌最低難度。所有合格未答題用盡時會清楚提示，保留卡牌與能量。新遠征重設此清單，繼續存檔則保留。
- 每名角色每場戰鬥有一次天生技：騎士「戰術判讀」排除一個單選題錯誤選項（判斷、填答與排序不適用）；星術師「星光提示」提供對應觀念與公式提示。取消題目不退還次數，下場恢復。伺服器以同一個房間鎖與 requestId 去重保護使用次數。
- 卡牌內直接顯示依力量、易傷、護盾倍率計算的傷害，增加值以綠色標示；靈巧也直接更新護盾數值。獎勵卡顯示基礎值，避免把即將消失的本場增益帶入。

- 連續答對三題，觸發六點連攜傷害；兩位玩家完成行動後敵人才會攻擊。
- 四層共 12 場戰鬥，每層兩場一般遭遇與一場 Boss。敵方生命、攻擊及關卡題目難度逐層提高。單人一般戰／Boss 戰後分別恢復 4／10 點，雙人分別恢復 8／18 點；獎勵從已解鎖卡牌中抽選，保證包含攻擊與功能牌。
- 知識圖鑑、錯題複習、牌組檢視、遊玩說明、音效與減少動畫設定。
- 單人進度儲存在瀏覽器；房間憑證儲存在瀏覽器，重新整理後可恢復同一個房間。
- 房間狀態由伺服器裁決，使用每房間 RLock 序列化共享資料的讀寫。待答題目與作答結果以玩家分開保存，題目 token、卡牌 ID、關卡與回合編號防止延遲操作套用到新題或新回合。
- 每個請求使用 requestId；同一玩家重送相同操作會回傳目前狀態而不重複執行，最近 512 個成功操作以記憶體快取。用同一 ID 改送不同內容會被拒絕。客戶端忽略較舊的 revision；GET 心跳不受動畫播放阻塞。
- 若隊友先擊倒已選目標，尚未結算的卡牌改向第一個存活敵人；若全數敵人已倒下，清除待答題目且不額外消耗能量。
- 每 500 毫秒同步房間，版本與事件序號相同時只傳送連線和握牌資訊，有變動時只附帶尚未收到的戰鬥事件。10 秒未收到心跳視為離線；隊友離線時暫停操作，自動重新連線後繼續。

## 展示版與連線版

`dist/` 可以直接靜態託管；靜態展示版提供完整單人遊戲與選角畫面。跨裝置連線需使用此專案的 Python 伺服器。Python API 與前端應由同一來源提供。

遊戲使用 HTTP JSON 輪詢同步。房間暫存於 Python 記憶體，伺服器重啟會清除，閒置超過 24 小時的房間會在建立新房間時回收。登入後，原分頁可用保存的房間憑證重新加入原房間。金幣由全隊共用。

題目是為了輕鬆複習而編寫的原創基礎練習，並非歷屆研究所試題。題庫在 `dist/data.json`，可擴充難度、科目、題目與卡牌。

## 專案結構

```text
dist/
  index.html      網頁結構
  style.css       響應式介面
  app.js          UI、房間連線、存檔
  party.js        職業、單人隊伍、牌組、難度縮放與單人卡牌說明
  game.js         瀏覽器規則（單人順序、協作規則與伺服器一致）
  event-queue.js  單一消費者動畫佇列、事件去重
  scene.js        Three.js 戰場與獨立骨架模型動畫
  combat.js       戰鬥動作、投射物、命中與敵方攻擊
  hud-layout.js   中央固定手牌、腳下血條定位與邊界限制
  vitals.js       血條數字、殘影與狀態圖示動畫
  presentation-state.js  命中前後快照與招式輪替
  rules.js        題目難度、傷害預覽、手牌分頁與縮放範圍
  data.json       題庫、卡牌、敵人
  assets/models/  騎士、法師與七種敵人 GLB、原始授權
  vendor/three/   本機 Three.js 與 MIT 授權
server/
  server.py       Python HTTP API、房間與驗證
  security.py     公開檔案白名單、Host／Origin 與安全標頭
  engine.py       伺服器端遊戲規則
tests/            規則、跨玩家 HTTP 同步、完整遠征測試
```

## 驗證

```sh
npm run check
python3 -m unittest discover -s tests -v
node tests/test_game.mjs
node tests/test_party.mjs
node tests/test_balance.mjs
node tests/test_hud_layout.mjs
node tests/test_utility_cards.mjs
node tests/test_progression.mjs
node tests/test_presentation.mjs
```

前後端規則目前各有一份實作。修改卡牌規則時，需同步更新 `game.js` 與 `engine.py` 並執行測試。

## 模型來源與授權

人物模型使用 [KayKit Adventurers 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0)，作者 Kay Lousberg，CC0，原始授權保存在 `dist/assets/models/LICENSE.txt`。來源版本固定為 `672074b73ba276876a19e8816ecdc5241817ab47`。已下載免費的 Knight、Mage、Barbarian、Rogue、Rogue_Hooded 模型，包含內嵌貼圖及動畫。

敵方骸骨模型使用 [KayKit Skeletons 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0)，作者 Kay Lousberg，CC0；原始授權保存在 `dist/assets/models/Skeletons-LICENSE.txt`，來源版本固定為 `15b62b9bad122f72926c10fb14d622c73819fa54`。石像與樹靈由程式幾何製作，並非僅替換同一模型的顏色。

[Three.js](https://threejs.org/) 版本固定為 0.180.0，MIT 授權保存在 `dist/vendor/three/LICENSE`。場景幾何與卡牌 SVG 為本專案製作。網頁字型使用 Google Fonts Noto Sans TC / Noto Serif TC，無法連線時使用系統字型。

若需要重新下載第三方資產，可執行 `python3 download_assets.py`。

## 介面參考

角色回合與選擇行動的呈現參考 [Clair Obscur: Expedition 33 官方戰鬥介紹](https://www.expedition33.com/overview) 與 [Xbox Wire 操作說明](https://news.xbox.com/en-us/2025/04/23/tips-to-get-started-clair-obscur-expedition-33/)。卡牌、能量球、敵方意圖與牌堆的視覺層級參考 [Slay the Spire 官方資料](https://www.megacrit.com/press-kits/slay-the-spire/)。功能牌的抽牌、能量、削弱與能力分類參考 [Slay the Spire 2 官方介紹](https://www.megacrit.com/press-kits/slay-the-spire-2/)，卡牌名稱、數值與學習題目為本專案設計。遊戲畫面、卡牌圖示與介面由本專案製作。

## 難度與狀態規則

題目難度取卡牌起始難度、關卡最低難度與目前攻擊傷害門檻的最大值。攻擊 16–27 點至少進階，28 點以上至少挑戰；力量、護盾衝撞及易傷加成也會影響難度。第一層最低基礎，第二與第三層最低進階，第三層 Boss 與第四層為挑戰。

毒素在各個敵人行動前結算，再減一層；若毒素擊敗該敵人，跳過它的行動，其餘敵人照常結算。壁壘在剩餘輪數內保留未用完的護盾。力量、靈巧與抽牌能力持續本場戰鬥；能量接力在隊友下次回合觸發後清除。JavaScript 與 Python 使用同一組動作快照驗證規則一致性。

新增模型 Skeleton_Minion 與 Skeleton_Rogue 同樣來自 KayKit Skeletons 的 CC0 授權來源，並使用原始骨架動畫。

新增三個模型的下載來源、CC0 授權、固定 commit、SHA256 與動畫清單見 `dist/assets/model-sources-additions.json`。各敵人使用 SkeletonUtils.clone 與自己的 AnimationMixer，避免同模型骨架動畫互相影響。

## 單人模式與平衡驗證

單人只使用一個玩家座位，按下結束回合就會進入敵方階段，攻擊不會落到不存在的第二位角色。戰後只選一次獎勵。全隊護盾、力量與治療套用至自己；能量接力改為提供自己下回合能量。騎士單人牌組加入汲取與恢復，星術師單人牌組增加攻擊並保留基本防禦。

單人每場保留兩名敵人，血量為原編隊的 68%／74%／80%／86%，基本傷害為 76%／78%／80%／82%，護盾為 75%。蓄力每次 +1。一般戰後恢復 4 點生命，Boss 戰後恢復 12 點；雙人仍為 8／18。第 5 回合起敵人攻擊每回合 +2，最高 +8，減少無限防守與治療拖延的收益。題目難度與答錯半效規則保留。設定集中在 `data.json` 的 `balance.solo`。

`node tests/test_balance.mjs --report` 使用固定種子，對兩職業、三種答對率與兩種策略各模擬 60 次，共 720 場遠征。結果保存於 `tests/solo-balance-report.json`。這些是自動策略回歸情境，不代表實際玩家勝率；用於檢查兩個職業可通關，以及答題正確率與防守選擇確實影響結果。另以 60 場完整遠征檢查騎士＋星術師、雙騎士、雙星術師的可行性。

多人 API 的健康檢查現在回傳 `features: 8`。建立與加入房間都接受 `roleId: "knight" | "mage"`。加入時在房間鎖內驗證帳號與角色，再分配玩家憑證。過往單人雙角色存檔會轉為當時操作角色的一人隊伍，保留該角色牌組與遠征進度。

題庫可用 `python3 scripts/expand_questions.py` 重建（冪等）。`node tests/test_questions.mjs` 逐題驗證 928 組正確／錯誤作答，核對 JavaScript / Python 一致性、題庫用盡、不重複、保留、天生技及動態傷害。數值題依指定單位接受十進位數字，排序題必須是完整不重複的排列；不執行使用者輸入的計算式。

## 雙人握牌動畫同步

房間提供 `POST /api/rooms/:code/view`，以玩家憑證更新 `handOpen`、`stage`、`round` 與遞增 `sequence`，回傳狀態中的 `handViews` 供另一位玩家播放握牌姿勢。此訊息不消耗卡牌或能量；房間鎖與遞增序號防止舊訊息覆蓋較新的狀態。施放操作附帶 `handViewSequence`，阻擋施放前延遲抵達的握牌訊息。握牌狀態八秒未更新、離線、結束回合或離開戰鬥後會失效。前端每 500 毫秒同步，開收牌時立即同步；鏡頭僅跟隨本機玩家，兩人的手牌模型與姿勢獨立。

更新後需重啟 Python 伺服器，再重新整理兩端頁面；舊版房間狀態保存在舊程序的記憶體中，重啟後需重新建立房間。
