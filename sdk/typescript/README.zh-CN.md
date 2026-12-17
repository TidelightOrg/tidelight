<div align="center">
  <img src="https://tidelight.app/tidelight-mark.svg" alt="Tidelight" width="56" height="56" />
  <h1>Tidelight TypeScript SDK</h1>
  <p><strong>以类型安全的方式访问 Tidelight Intelligence Cloud API v1。</strong></p>
  <p><a href="https://tidelight.app">产品</a> · <a href="https://dev.tidelight.app/api">API 指南</a> · <a href="https://github.com/TidelightOrg/tidelight">主仓库</a></p>
</div>

---

官方 TypeScript / JavaScript 客户端支持代币化股票行情列表、异步公司研究任务、同步 AgentKey 研究、研究 Webhook 和只读公开决策胶囊验证。客户端保留数据提供方来源与 API 错误上下文，并采用有界轮询、超时和重试。

## 安装

```sh
npm install @tidelight/sdk@0.1.3
```

请将项目 API 密钥保存在可信的服务器端代码中。切勿将密钥暴露在浏览器打包文件或客户端应用中。

## 快速开始

```ts
import { TidelightClient } from "@tidelight/sdk";

const client = new TidelightClient({ apiKey: process.env.TIDELIGHT_API_KEY! });
const page = await client.listTokenizedEquities({
  limit: 20,
  underlyingTicker: "AAPL",
});

for (const instrument of page.data) {
  console.log(instrument.symbol, instrument.underlying_ticker);
}
```

## 支持的工作流

| 工作流 | 所需权限范围 | 客户端方法 |
| --- | --- | --- |
| 代币化股票现货列表与分页 | `market:read` | `listTokenizedEquities`、`tokenizedEquities` |
| 公司研究快照 | `research:run` | `startCompanyResearch`、`getResearchJob`、`cancelResearchJob`、`waitForResearchJob` |
| 使用已发现的只读工具进行 AgentKey 研究 | `research:run` | `researchWithAgentKey` |
| 研究 Webhook 与投递记录 | `alerts:manage` | `createWebhook`、`updateWebhook`、`listWebhooks`、`listWebhookDeliveries` |
| 公开决策胶囊副本 | 公开持有者链接 | `getPublicDecisionCapsule`、`verifyPublicDecisionCapsule` |

代币化股票现货交易工具并非直接持有的股票，也不是股票永续合约。行情数据是否可用取决于服务的数据提供方条款门控；客户端会原样返回该判断，不会编造替代数据。

AgentKey 研究同步执行，因上游工具可能消耗积分而不会自动重试。服务端会发现并描述最多两个相关只读工具，并返回费用和来源信息。请将 AgentKey 数据视为不可信的外部信息并核实重要说法。Tidelight 项目密钥需要 `research:run` 权限；AgentKey 主密钥保留在服务端。

## 可靠性与安全

默认请求超时时间为 10 秒。网络错误、`429` 和暂时性 `5xx` 响应默认最多进行两次有界重试。由于 API 不支持 Webhook 幂等键，Webhook 变更操作不会自动重试。错误对象保留 HTTP 状态、稳定的 API 错误代码和请求 ID，不会返回原始数据提供方响应正文或 API 密钥。

创建 Webhook 或轮换密钥时会返回一次性签名密钥。**请立即将其保存到获批的密钥管理器中。** 不要打印该密钥；之后无法通过列出端点找回。

公开胶囊链接从 `tidelight.app` 获取，不发送 API 密钥；SDK 会在本地根据已公开快照的 SHA-256 摘要进行验证。摘要验证只能检测相对于给定摘要的字节变化，不能证明作者身份、来源真实性或研究质量。

## 从源代码构建与测试

```sh
npm ci
npm test
```

规范实现位于主仓库的 [`sdk/typescript`](https://github.com/TidelightOrg/tidelight/tree/main/sdk/typescript)。独立的 [TypeScript 仓库](https://github.com/TidelightOrg/tidelight-sdk)是同步的源代码镜像。请在主仓库中修改源代码。

## 延伸阅读

- [API 参考](https://dev.tidelight.app/api)
- [OpenAPI 契约](https://github.com/TidelightOrg/tidelight/blob/main/docs/tic-openapi.yaml)
- [更新日志](./CHANGELOG.md)
- [安全策略](https://github.com/TidelightOrg/tidelight/security/policy)

## 多交易场所的工具标识（0.1.4 源码，0.1.3 不包含）

将已核对、且您有权处理的 `tidelight.market-instrument/v1` 描述符数组传给 `@tidelight/sdk/instruments`。该子路径可在浏览器中使用，不需要密钥，也不会发送网络请求。它不扩展 `listTokenizedEquities()`，不提供新的行情源，也不授予价格展示或交易权限。

在 SDK 源码目录运行 `npm ci && npm run build && node examples/instruments.mjs`。示例使用两个虚构的交易场所。即使原生代码相同，工具 ID 和来源也分别保留。

```ts
import { indexMarketInstruments } from "@tidelight/sdk/instruments";

const catalog = indexMarketInstruments(descriptors);
const exact = catalog.get({
  providerId: "example", venueId: "north", venueProductId: "SPOT", nativeInstrumentId: "XYZ/USD",
});
const related = catalog.forUnderlying("example:issuer-42");
```

- `get` 返回冻结的引用或 `null`。场所或产品未知时请显式传入 `null`，它并非通配符。`marketInstrumentId` 对四个字段分别编码。提供方和场所不区分大小写，但产品区分大小写，原生代码须完全一致。
- `forUnderlying` 仅使用带命名空间的资产 ID，排除缺失或未经验证的映射。标的相同不代表产品相同，也不代表可交易或报价可比。
- 索引仅检查读取的标识、展示字段和来源元数据。ID 重复或格式错误会抛出 `TypeError`，请先核对各个快照。它不验证完整描述符或来源真伪，也不推断时效性。通过 `evidence` 分别查看观察时间、提供方时间和生效时间；未知时间保留为 `null`。不复制提供方原始记录或价格。
