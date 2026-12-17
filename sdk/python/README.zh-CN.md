<div align="center">
  <img src="https://tidelight.app/tidelight-mark.svg" alt="Tidelight" width="56" height="56" />
  <h1>Tidelight Python SDK</h1>
  <p><strong>以类型安全的方式访问 Tidelight Intelligence Cloud API v1。</strong></p>
  <p><a href="https://tidelight.app">产品</a> · <a href="https://dev.tidelight.app/api">API 指南</a> · <a href="https://github.com/TidelightOrg/tidelight">主仓库</a></p>
</div>

---

官方 Python 客户端支持代币化股票行情列表、异步公司研究任务、同步 AgentKey 研究、研究 Webhook 和只读公开决策胶囊验证。客户端保留数据提供方来源、稳定错误代码和请求 ID，并使用有界超时与重试。

## 安装

```sh
python -m pip install tidelight==0.1.3
```

请将项目 API 密钥保存在可信的服务器端代码中。行情请求需要 `market:read` 权限；研究请求需要 `research:run`；Webhook 请求需要 `alerts:manage`。

## 快速开始

```python
import os
from tidelight import Client

client = Client(os.environ["TIDELIGHT_API_KEY"])
page = client.list_tokenized_equities(limit=20, underlying_ticker="AAPL")

for instrument in page.data:
    print(instrument.symbol, instrument.underlying_ticker)
```

## 支持的工作流

| 工作流 | 所需权限范围 | 客户端方法 |
| --- | --- | --- |
| 代币化股票现货列表与分页 | `market:read` | `list_tokenized_equities`、`tokenized_equities` |
| 公司研究快照 | `research:run` | `start_company_research`、`get_research_job`、`cancel_research_job`、`wait_for_research_job` |
| 使用已发现的只读工具进行 AgentKey 研究 | `research:run` | `research_with_agentkey` |
| 研究 Webhook 与投递记录 | `alerts:manage` | `create_webhook`、`update_webhook`、`list_webhooks`、`list_webhook_deliveries` |
| 公开决策胶囊副本 | 公开持有者链接 | `get_public_decision_capsule`、`verify_public_decision_capsule` |

代币化股票现货交易工具并非直接持有的股票，也不是股票永续合约。当数据提供方条款阻止行情响应时，SDK 会返回 `provider_terms_unconfirmed`，不会自动改用其他数据源。

AgentKey 研究同步执行，因上游工具可能消耗积分而不会自动重试。服务端会发现并描述最多两个相关只读工具，并返回费用和来源信息。请将 AgentKey 数据视为不可信的外部信息并核实重要说法。Tidelight 项目密钥需要 `research:run` 权限；AgentKey 主密钥保留在服务端。

## 可靠性与安全

默认请求超时时间为 10 秒。网络错误、`429` 和暂时性 `5xx` 响应最多进行两次有界重试。由于 API 不支持 Webhook 幂等键，Webhook 变更操作不会自动重试。默认传输层会拒绝重定向，并将承载令牌的请求限制到 `api.tidelight.app`。

创建 Webhook 或轮换密钥时会返回一次性签名密钥。**请立即将其保存到获批的密钥管理器中。** 不要打印该密钥；之后无法通过列出端点找回。

公开胶囊链接从 `tidelight.app` 获取，不发送 API 密钥；客户端会在本地根据已公开快照的 SHA-256 摘要进行验证。摘要验证只能检测相对于给定摘要的字节变化，不能证明作者身份、来源真实性或研究质量。

## 从源代码构建与测试

```sh
python -m pip install -e ./sdk/python
PYTHONPATH=sdk/python/src python -m unittest discover -s sdk/python/tests -v
```

规范实现位于主仓库的 [`sdk/python`](https://github.com/TidelightOrg/tidelight/tree/main/sdk/python)。独立的 [Python 仓库](https://github.com/TidelightOrg/tidelight-python)是同步的源代码镜像。请在主仓库中修改源代码。

## 延伸阅读

- [API 参考](https://dev.tidelight.app/api)
- [OpenAPI 契约](https://github.com/TidelightOrg/tidelight/blob/main/docs/tic-openapi.yaml)
- [更新日志](./CHANGELOG.md)
- [安全策略](https://github.com/TidelightOrg/tidelight/security/policy)

## 离线跨场所查询（0.1.4 源码，0.1.3 不含此功能）

不同交易场所可用相同符号表示不同工具。在 Python SDK 源码目录运行以下示例即可查看两条模拟记录，无需 API 密钥或网络连接：

```sh
PYTHONPATH=src python - <<'PY'
import json
from pathlib import Path
from tidelight.instruments import MarketInstrumentIdentity, MarketInstrumentIndex

fixture = json.loads(Path("tests/instrument-cases.json").read_text(encoding="utf-8"))
rows = [{**fixture["common"], **item} for item in fixture["identities"][:2]]
catalog = MarketInstrumentIndex(rows)
for item in catalog.for_underlying("example:issuer-42"):
    print(item.id, item.evidence[0].provider_timestamp)

north = catalog.get(MarketInstrumentIdentity("example", "north", "SPOT", "XYZ/USD"))
assert north is not None and north.id == "example:north:SPOT:XYZ%2FUSD"
PY
```

输出包含两个独立 ID，分别属于 `north` 和 `south`。两条记录的提供方时间戳均为 `None`：观测时间不能替代缺失的来源时间。

请仅使用已核对且获准处理的 `tidelight.market-instrument/v1` 描述记录。索引拒绝重复 ID。精确查询保留产品标识的大小写及原生 ID 的每个字符，未匹配时返回 `None`。分组使用带命名空间的资产 ID 而非股票代码，并跳过缺失或明确标记为未核实的映射。同组不代表等价或具备交易资格。此工具不获取报价，也不改变 `list_tokenized_equities()` 的行为。
