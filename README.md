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
- 環境變數：不需金鑰；PORT 由 Render 自動給

## 資料來源
證交所 TWSE OpenAPI、櫃買中心 TPEx OpenAPI、證交所 MIS 即時行情（盤中約 5 秒延遲）。
抓不到時 API 會誠實標示 `warnings`，前端顯示資料狀態，不假裝即時。
分析為公開資料整理，不是買賣建議、不保證獲利。
