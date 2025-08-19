# Habitica MCP Server

*English version available at **[README.md](README.md)**.*

這是一個 Model Context Protocol (MCP) 伺服器，讓 AI 助手能夠與 Habitica API 無縫互動，協助您管理任務、追蹤習慣、養成寵物，享受遊戲化的生產力提升。

## ✨ 功能特色

### 🎮 核心遊戲化功能
- 📋 **智慧任務管理**: 建立、檢視、更新和刪除各類任務
- ✅ **清單管理**: 在任務中新增、更新、刪除和完成清單項目
- 🎯 **習慣追蹤**: 記錄習慣完成情況，培養良好生活方式
- 🐾 **寵物養成**: 孵化、餵養寵物，享受成長樂趣
- 🏇 **坐騎收集**: 管理和裝備各種坐騎
- 🛍️ **商店購買**: 瀏覽和購買遊戲內物品
- ⚡ **技能系統**: 施放角色技能，增強遊戲體驗

### 📊 資料管理功能
- 👤 **使用者檔案**: 取得詳細的使用者資訊和統計資料
- 🏷️ **標籤管理**: 建立和管理任務標籤，更好地組織任務
- 📬 **通知中心**: 檢視和管理系統通知
- 📦 **物品清單**: 檢視擁有的所有物品和裝備

### 🤖 AI 整合特色
- 🧠 **智慧對話**: 透過自然語言與 AI 助手互動
- 📝 **任務建議**: AI 可以根據您的需求智慧建立任務
- 📈 **進度追蹤**: 自動追蹤和報告您的進展情況
- 🎨 **個人化體驗**: 根據您的習慣提供客製化建議

## 🚀 快速開始

### 前置需求
- Node.js 18+ 
- npm 或 yarn
- 有效的 Habitica 帳戶

### 安裝步驟

1. **複製專案**
```bash
git clone https://github.com/ibreaker/habitica-mcp-server.git
cd habitica-mcp-server
```

2. **安裝相依套件**
```bash
npm install
```

3. **設定 API 憑證** (見下方設定章節)

4. **啟動伺服器**
```bash
npm start
```

## ⚙️ 設定

### 取得 Habitica API 憑證

1. 登入 [Habitica](https://habitica.com)
2. 點選右上角頭像 → **Settings**
3. 選擇 **API** 分頁
4. 複製 **User ID** 和 **API Token**

### 設定環境變數

**方法一：使用環境變數**
```bash
export HABITICA_USER_ID="your-user-id-here"
export HABITICA_API_TOKEN="your-api-token-here"
```

**方法二：建立 .env 檔案**
```bash
# 在專案根目錄建立 .env 檔案
HABITICA_USER_ID=your-user-id-here
HABITICA_API_TOKEN=your-api-token-here
```


> ⚠️ **安全提醒**: 請勿將 API 憑證提交到版本控制系統中

## 🎯 使用方法

### 啟動伺服器
```bash
# 正式環境
npm start

# 開發環境 (支援熱重載)
npm run dev
```

### 與 MCP 客戶端整合

這個伺服器遵循 Model Context Protocol (MCP) 標準，可以與各種支援 MCP 的 AI 客戶端整合使用。

```json
{
  "mcpServers": {
    "habitica-mcp-server": {
      "command": "npx",
      "args": ["-y", "habitica-mcp-server"],
      "env": {
        "HABITICA_USER_ID": "your-id",
        "HABITICA_API_TOKEN": "your-token",
        "MCP_LANG": "zh-TW"  // or en, zh-CN
      }
    }
  }
}
```


### 範例對話
```
使用者: "幫我建立一個學習 Python 的習慣"
AI: "好的，我來為您建立一個學習 Python 的習慣任務..."

使用者: "檢視我今天的任務"
AI: "讓我為您檢視今天的任務清單..."

使用者: "給我的專案任務新增一個清單項目：'審核程式碼'"
AI: "已為您的專案任務新增清單項目'審核程式碼'！"

使用者: "我完成了運動，幫我記錄一下"
AI: "恭喜！我來為您記錄運動完成情況..."
```

## 可用工具

### 使用者相關
- `get_user_profile`: 取得使用者檔案資訊
- `get_stats`: 取得使用者統計資訊
- `get_inventory`: 取得物品清單

### 任務管理
- `get_tasks`: 取得任務清單（可指定類型：habits, dailys, todos, rewards）
- `create_task`: 建立新任務
- `update_task`: 更新任務
- `delete_task`: 刪除任務
- `score_task`: 完成任務或記錄習慣

### 清單管理
- `get_task_checklist`: 取得任務的清單項目
- `add_checklist_item`: 向任務新增清單項目
- `update_checklist_item`: 更新清單項目
- `delete_checklist_item`: 刪除清單項目
- `score_checklist_item`: 為清單項目評分（標記完成/未完成）

### 標籤管理
- `get_tags`: 取得標籤清單
- `create_tag`: 建立新標籤

### 寵物和坐騎
- `get_pets`: 取得寵物清單
- `feed_pet`: 餵養寵物
- `hatch_pet`: 孵化寵物
- `get_mounts`: 取得坐騎清單
- `equip_item`: 裝備寵物、坐騎或裝備

### 商店和購買
- `get_shop`: 取得商店物品清單
- `buy_item`: 購買商店物品
- `buy_reward`: 購買獎勵

### 通知管理
- `get_notifications`: 取得通知清單
- `read_notification`: 標記通知為已讀

### 技能系統
- `cast_spell`: 施放技能

## 📖 API 使用範例

### 建立任務
```json
{
  "type": "todo",
  "text": "完成專案文件",
  "notes": "包括API文件和使用者指南",
  "difficulty": 1.5,
  "priority": 2,
  "checklist": [
    {"text": "撰寫API文件", "completed": false},
    {"text": "建立使用者指南", "completed": false},
    {"text": "審核和校對", "completed": false}
  ]
}
```

### 完成任務
```json
{
  "taskId": "task-id-here",
  "direction": "up"
}
```

### 取得特定類型的任務
```json
{
  "type": "todos"
}
```

### 寵物管理
```json
{
  "pet": "Wolf-Base",
  "food": "Meat"
}
```

### 購買物品
```json
{
  "itemKey": "armor_warrior_1",
  "quantity": 1
}
```

### 清單管理
```json
// 新增清單項目
{
  "taskId": "任務ID",
  "text": "研究需求"
}

// 更新清單項目
{
  "taskId": "任務ID",
  "itemId": "清單項目ID",
  "text": "更新的項目文字",
  "completed": true
}

// 為清單項目評分（切換完成狀態）
{
  "taskId": "任務ID",
  "itemId": "清單項目ID"
}
```

## 任務類型

- `habit`: 習慣（可以正向或負向記錄）
- `daily`: 日常任務（每天重設）
- `todo`: 待辦事項（一次性任務）
- `reward`: 獎勵（可以用金幣購買）

## 難度等級

- `0.1`: 簡單
- `1`: 中等
- `1.5`: 困難
- `2`: 極難

## 優先級

- `0.1`: 低
- `1`: 中
- `1.5`: 高
- `2`: 極高

## 🔧 故障排除

### 常見問題

**問題**: 伺服器啟動失敗
```
解決方案: 
1. 檢查 Node.js 版本是否為 18+
2. 確認已正確設定環境變數
3. 驗證 API 憑證是否有效
```

**問題**: API 呼叫失敗
```
解決方案:
1. 檢查網路連線
2. 驗證 Habitica API 憑證
3. 確認 API 限制是否達到上限
```

**問題**: 找不到任務或寵物
```
解決方案:
1. 確認任務 ID 正確
2. 檢查任務是否存在於 Habitica 中
3. 驗證使用者權限
```

### 除錯模式
```bash
# 啟用詳細日誌
DEBUG=* npm start
```

### 取得協助
- 📚 檢視 [Habitica API 文件](https://habitica.com/apidoc/)
- 🐛 提交 [Issues](https://github.com/ibreaker/habitica-mcp-server/issues)

## 🤝 貢獻指南

我們歡迎各種形式的貢獻！

### 如何貢獻
1. Fork 本專案
2. 建立特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交變更 (`git commit -m 'Add some AmazingFeature'`)
4. 推送至分支 (`git push origin feature/AmazingFeature`)
5. 建立 Pull Request

### 開發指南
- 遵循現有程式碼風格
- 新增適當的測試
- 更新相關文件
- 確保所有測試通過

## 📄 授權條款

本專案基於 MIT 授權條款開源 - 檢視 [LICENSE](LICENSE) 檔案了解詳情。

## 🌟 致謝

- 感謝 [Habitica](https://habitica.com) 提供優秀的 API
- 感謝 [Anthropic](https://anthropic.com) 的 MCP 通訊協定
- 感謝所有貢獻者和使用者的支援

---

<div align="center">
  <b>讓 AI 成為您的 Habitica 任務管理助手！</b>
</div>