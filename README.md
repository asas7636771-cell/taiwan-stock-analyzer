# 台股分析器（Render 版）

像 FeiPilot 一樣：部署後手機瀏覽器開公開網址就能用，不用安裝。

## 本機執行
```bash
npm start
# 開 http://localhost:3000
```

## Render 部署（之後由業主確認才做）
- New Web Service，連 GitHub repo 或上傳此資料夾
- Build Command：留空（無外部套件）
- Start Command：`npm start`
- PORT 由 Render 自動給
- `POLAR_CHECKOUT_URL`：Polar 月費 US$11 訂閱結帳連結；未設定時訂閱按鈕顯示「即將開放」，不假裝可付款。付款成功請讓 Polar 回站網址帶 `?paid=1`（例如 `https://你的網址/?paid=1`），前端會存 localStorage 解鎖。
- `UNLOCK_CODE`：已付費用戶解鎖碼（站主自訂、勿公開）；使用者在首頁輸入後由 `POST /api/unlock` 驗證。未設定時解鎖碼功能回 503。

## 付費牆
免費看每日推薦第 1 支完整分析；其餘每日 2 支、精選 12、搜尋深度分析鎖住（API 回遮罩／402）。訂閱 US$11/月解鎖全部。不是買賣建議、不保證獲利。

## 資料來源
證交所 TWSE OpenAPI、櫃買中心 TPEx OpenAPI、證交所 MIS 即時行情（盤中約 5 秒延遲）。
抓不到時 API 會誠實標示 `warnings`，前端顯示資料狀態，不假裝即時。
分析為公開資料整理，不是買賣建議、不保證獲利。

## 註冊門檻
未註冊只看介紹與註冊/登入表單；註冊後免費看每日第1支，付費 US$11/月看全部，可登出。目前為本機帳號（localStorage，密碼只存 SHA-256 雜湊、不傳送、不存明碼），換手機需重新註冊；正式會員驗證之後接後端。
