import type { MarkdownDocument } from '../types/document';

const utf8ByteLength = (text: string): number => new TextEncoder().encode(text).length;

const RELEASE_PLAN_MD = `# Q4 Platform Release Specification

> **IMPLEMENTATION ADVISORY** — 強制啟用嚴格 TLS 1.3 將棄用舊版交握重協商權杖。使用自訂序列化器的服務端點，請務必於所有入口通道加上 \`X-Protocol-Fallback: disabled\` 標頭，以避免觸發 426 Upgrade Required 錯誤。

本季度平台核心更新涵蓋邊緣入口（Edge Ingress）與分散式一致性層的架構重構。舊版 TLS 1.1 交握將於全數可用區正式停用，所有外部流量將全面切換至零配置（Zero-Allocation）代理叢集。

## Service Compatibility Matrix

以下表格列出本次版本各核心模組的協定支援、延遲預算（右對齊等寬數值）與簽核狀態。點擊任一欄位標題即可排序，或使用右上角工具列一鍵複製 CSV 與切換自動換行。

| Module | Version | Protocol | Latency Budget | Status | Owner |
| :--- | :--- | :--- | ---: | :---: | :--- |
| \`edge-gateway-router\` | \`v2.14.0\` | HTTP/3 QUIC | 4.8 ms | Stable | Edge Gateway |
| \`identity-authenticator\` | \`v4.1.2\` | gRPC mTLS | 12.4 ms | Stable | Identity & Access |
| \`state-sync-consensus\` | \`v1.9.0-rc2\` | Raft / TCP | 18.0 ms | Review | Core Runtime |
| \`telemetry-aggregator\` | \`v3.0.0-beta\` | OTLP Stream | 2.1 ms | Draft | Telemetry Pipeline |
| \`tiered-storage-engine\` | \`v5.3.1\` | NVMe-oF | 35.6 ms | Stable | Storage Engine |

## Migration Schedule

部署作業將分為三個獨立的金絲雀（Canary）階段。Zone Alpha 將於 04:00 UTC 在人工監控下啟動，初期流量上限設定為 5%。待 45 分鐘觀察期內的遙測斷言全數通過後，再依序推進至 Zone Beta 與 Zone Gamma。

| Phase | Target Region | Traffic Share | Rollback Window | Gate Status |
| :--- | :--- | ---: | ---: | :---: |
| Phase 1 — Canary | Zone Alpha (ap-east) | 5% | 15 min | Active |
| Phase 2 — Progressive | Zone Beta (us-west) | 35% | 30 min | Pending |
| Phase 3 — Global Cutover | Zone Gamma (eu-central) | 100% | 60 min | Draft |

## Configuration Reference

以下為邊緣入口節點於 staging 與 production 環境共用的核心設定檔：

\`\`\`yaml
# Edge Ingress Runtime Specification
version: "3.2"
routing:
  protocol: "quic_v1"
  listen_port: 8443
  strict_tls: true
  backpressure:
    max_concurrent_streams: 16384
    flow_control_window_kb: 65536

security:
  enforce_cipher_suite:
    - "TLS_AES_256_GCM_SHA384"
    - "TLS_CHACHA20_POLY1305_SHA256"
  key_exchange: "x25519"
  session_tickets: false
\`\`\`

## Verification Checklist

- [x] 完成邊緣節點金鑰輪替驗證（Signed by ops-sec）
- [x] 驗證副本叢集的資料庫 Schema 遷移腳本（Dry-run 無鎖定）
- [ ] 執行每秒 45,000 次請求的壓力基準測試
- [ ] 取得資訊安全合規稽核矩陣最終簽核
`;

const API_ENDPOINTS_MD = `# API Endpoints & Rate Limits

本文件整理對外開放 API v3 的端點規格、驗證機制與速率限制策略，供前後端工程師串接參考。

## Core Endpoints

| Method | Endpoint | Auth | Rate Limit | P95 Target | Status |
| :---: | :--- | :--- | ---: | ---: | :---: |
| \`GET\` | \`/v3/documents\` | Bearer JWT | 120 req/min | 45 ms | Stable |
| \`POST\` | \`/v3/documents/parse\` | Bearer JWT | 60 req/min | 110 ms | Stable |
| \`PUT\` | \`/v3/workspaces/{id}/settings\` | Scope: Admin | 30 req/min | 85 ms | Review |
| \`DELETE\` | \`/v3/documents/{id}\` | Scope: Write | 20 req/min | 60 ms | Stable |
| \`POST\` | \`/v3/tables/export-csv\` | Bearer JWT | 40 req/min | 95 ms | Draft |

## Error Codes

| HTTP Code | Internal Code | Description | Retryable |
| ---: | :--- | :--- | :---: |
| 400 | \`ERR_INVALID_MARKDOWN\` | 輸入內容包含無法解析的無效編碼 | No |
| 401 | \`ERR_TOKEN_EXPIRED\` | 存取權杖已過期，請重新簽發 | Yes |
| 429 | \`ERR_RATE_EXCEEDED\` | 超出單一金鑰速率上限，請參考 \`Retry-After\` | Yes |
| 503 | \`ERR_UPSTREAM_BUSY\` | 後端解析工作節點暫時滿載 | Yes |

## Example Request

\`\`\`typescript
interface ParseResponse {
  documentId: string;
  tableCount: number;
  headings: Array<{ id: string; level: number; text: string }>;
}

export async function parseMarkdown(source: string): Promise<ParseResponse> {
  const res = await fetch('/v3/documents/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: source, gfm: true }),
  });
  return res.json();
}
\`\`\`
`;

const QUARTERLY_BUDGET_MD = `# Q4 Infrastructure Cost Breakdown

本表彙整本季度雲端運算、物件儲存與跨區流量之預算配置與實際支出對照。切換上方 **Wide Table** 模式可展開更寬的檢視空間。

## Monthly Allocation Summary

| Cost Center | Oct Actual (USD) | Nov Actual (USD) | Dec Forecast (USD) | Q4 Total (USD) | Variance | Status |
| :--- | ---: | ---: | ---: | ---: | ---: | :---: |
| Compute Clusters (K8s) | 14,200 | 14,850 | 15,100 | 44,150 | +2.1% | Stable |
| Managed PostgreSQL | 6,400 | 6,400 | 6,800 | 19,600 | +0.8% | Stable |
| Edge CDN & Egress | 3,120 | 3,890 | 4,200 | 11,210 | +11.4% | Review |
| Observability & Logs | 2,450 | 2,310 | 2,400 | 7,160 | -3.2% | Stable |
| Object Storage (S3) | 1,180 | 1,240 | 1,300 | 3,720 | +1.5% | Stable |

## Cost Optimization Actions

> **FINOPS NOTE** — 透過將冷資料壓縮為 Parquet 並啟用生命週期歸檔，預估下季度可減少約 18% 的儲存與查詢成本。

- [x] 針對閒置測試環境啟用夜間自動休眠排程
- [x] 調整 CDN 快取 TTL 規則以降低回源頻寬
- [ ] 評估預留執行個體（Reserved Instances）一年期方案
`;

const TABLE_SHOWCASE_MD = `# Markdown 表格樣式展示 (Table Showcase)

這份範例文件展示 **Vela** 對 GitHub-Flavored Markdown (GFM) 表格的完整支援能力：包含欄位對齊（靠左、置中、靠右）、行內程式碼、粗體強調、狀態膠囊、點擊表頭排序、自動換行切換與一鍵匯出 CSV。

## 欄位對齊與資料類型測試

| 項目編號 | 元件名稱 | 置中標籤 | 數量 | 單價 (NTD) | 狀態 |
| :--- | :--- | :---: | ---: | ---: | :---: |
| \`MD-001\` | **GFM 表格引擎** | Core | 12 | 0 | Stable |
| \`MD-002\` | 欄位排序控制器 | Interactive | 4 | 0 | Stable |
| \`MD-003\` | CSV 剪貼簿匯出 | Utility | 1 | 0 | Stable |
| \`MD-004\` | 寬表格水平捲動容器 | Layout | 8 | 0 | Review |
| \`MD-005\` | 即時分欄編輯同步 | Editor | 3 | 0 | Active |

## 多欄位寬表格捲動測試

當表格欄位較多時，容器會自動保持清晰的邊框與水平捲動體驗，您也可以點擊上方工具列的 **Wide Table** 擴展閱讀區寬度。

| Service | Region | Runtime | CPU Limit | Memory | Replicas | Latency P50 | Latency P99 | Owner |
| :--- | :---: | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| \`doc-parser\` | ap-east-1 | Node 22 | 2.0 vCPU | 4 GiB | 6 | 3.2 ms | 14.5 ms | Platform |
| \`table-indexer\` | us-west-2 | Rust 1.82 | 4.0 vCPU | 8 GiB | 4 | 1.1 ms | 5.8 ms | Search |
| \`asset-proxy\` | eu-west-1 | Go 1.23 | 1.0 vCPU | 2 GiB | 8 | 2.4 ms | 9.2 ms | Edge |
| \`export-worker\` | ap-east-1 | Python 3.12 | 2.0 vCPU | 6 GiB | 3 | 18.6 ms | 64.0 ms | Data |
`;

export const INITIAL_DOCUMENTS: readonly MarkdownDocument[] = [
  {
    id: 'release-plan',
    name: 'release-plan.md',
    folder: 'docs',
    content: RELEASE_PLAN_MD,
    sizeBytes: utf8ByteLength(RELEASE_PLAN_MD),
    lastModified: '2026-12-01 14:32',
    isSample: true,
  },
  {
    id: 'table-showcase',
    name: 'table-showcase.md',
    folder: 'docs',
    content: TABLE_SHOWCASE_MD,
    sizeBytes: utf8ByteLength(TABLE_SHOWCASE_MD),
    lastModified: '2026-12-01 15:10',
    isSample: true,
  },
  {
    id: 'api-endpoints',
    name: 'api-endpoints.md',
    folder: 'docs',
    content: API_ENDPOINTS_MD,
    sizeBytes: utf8ByteLength(API_ENDPOINTS_MD),
    lastModified: '2026-11-28 09:45',
    isSample: true,
  },
  {
    id: 'quarterly-budget',
    name: 'quarterly-budget.md',
    folder: 'finance',
    content: QUARTERLY_BUDGET_MD,
    sizeBytes: utf8ByteLength(QUARTERLY_BUDGET_MD),
    lastModified: '2026-11-25 18:20',
    isSample: true,
  },
];

export const APP_META = {
  brandName: 'Vela',
  brandBadge: 'Galaxy',
  version: 'v1.0.0',
  storageLabel: 'Local Workspace',
} as const;
