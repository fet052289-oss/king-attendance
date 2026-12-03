# 國王才藝｜出勤打卡＋薪資（獨立網站版）

手機瀏覽器直接開的出勤網站，可以「加入主畫面」像 App 一樣用。資料存在 Supabase（免費方案即可），每位員工用自己的 Email＋密碼登入。

- **員工**：上班／下班 GPS 打卡（共用地點或個人地址的範圍內）、其他打卡（手動填位置，管理員審核）、請假（上半日／下半日／全日＋已跟老闆報備）、看自己的紀錄與特休。
- **管理員**：今日看板、人員與個人打卡地址（未設定會醒目提醒）、共用打卡地點（每個地點範圍可自訂）、出勤紀錄（點開看座標／距離／精準度與地圖）、審核（請假與手動打卡）、補登、匯出、設定（上下班時間、國定假日、註冊邀請碼）。
- **會計（限管理員）**：員工資料、薪資單 PDF（每人一份，全部下載為 ZIP）、支付紀錄、薪資設定。

這個 repo 只有網頁程式，**不含任何員工姓名或薪資**；那些資料只存在 Supabase，並受資料庫權限保護（員工帳號讀不到別人的打卡，也讀不到任何薪資）。

## 一、建立 Supabase（約 10 分鐘，只做一次）

1. 到 https://supabase.com 註冊 → New project（Region 選 Northeast Asia (Tokyo)）。
2. 左邊 **SQL Editor** → 貼上 `supabase/schema.sql` 全部內容 → Run。
3. 同樣在 SQL Editor 貼上另外給你的 `seed_12_員工與本薪.sql` → Run（建立 12 位員工與本薪；這份不在 repo 裡）。
4. **Authentication → Sign In / Providers → Email**：建議關閉「Confirm email」（不然每個人註冊都要先收確認信）。
5. **Authentication → URL Configuration**：Site URL 填網站網址（例如 `https://你的帳號.github.io/king-attendance/`），Redirect URLs 也加入同一個網址。
6. **Project Settings → API**：複製 Project URL 和 `anon` `public` key，填進 `config.js`。

> `anon key` 本來就是公開用的，放在網頁裡沒問題；資料安全靠資料庫的 RLS 權限。**`service_role` key 絕對不要放進來。**

## 二、發布到 GitHub Pages

1. 把這個資料夾推到 GitHub repo（免費方案需為 public；裡面沒有個資）。
2. repo → Settings → Pages → Source 選 `Deploy from a branch`，Branch 選 `main`／`/ (root)` → Save。
3. 約 1 分鐘後網址就會出現：`https://你的帳號.github.io/repo名稱/`。

## 三、開始使用

1. **小公主先註冊**：打開網址 →「第一次使用（註冊）」→ 姓名填「葉品妘」→ 註冊。第一位註冊的人自動成為管理員，並連到已建立的人員資料。
2. 管理員 → 設定 → 設一組**員工註冊邀請碼**。
3. 管理員 → 共用打卡地點／人員與地址：設定打卡地點（貼上 Google 地圖的座標最快：在地圖上那個點按右鍵或長按，點第一行數字即可複製）。
4. 把網址和邀請碼傳給員工。員工註冊時**姓名要跟公司登記的一樣**，就會自動連到自己的資料。
5. 請員工打開後「加入主畫面」：
   - iPhone（Safari）：分享按鈕 → 加入主畫面
   - Android（Chrome）：右上角 ⋮ → 加到主畫面／安裝應用程式

## 定位的限制（誠實說明）

- 定位只在員工按下打卡的那一刻取一次，不追蹤、不記錄軌跡。
- 範圍判斷在手機端計算，**無法防止有人用模擬定位 App 造假**；所以每筆紀錄都存了座標、距離與精準度，管理員可以點開地圖檢查。手動打卡一律要管理員審核。
- 國定假日已內建 2026、2027 年政府辦公日曆表；之後年度需在「設定」補上或更新程式。

## 檔案

| 檔案 | 說明 |
|---|---|
| `index.html` / `style.css` / `app.js` | 網頁本體 |
| `config.js` | Supabase 網址與 anon key |
| `manifest.webmanifest` / `sw.js` / `icons/` | 加入主畫面用 |
| `supabase/schema.sql` | 資料庫結構與權限（不含個資） |
