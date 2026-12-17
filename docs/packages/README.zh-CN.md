# Tidelight 官方软件包

English version: [README.md](README.md)

`TidelightOrg/tidelight` 是规范的源代码仓库。npm 和 PyPI 当前提供的版本是 `0.1.3`。`@tidelight/sdk` 于 2026-10-18 创建（同日发布 `0.1.0`）；`0.1.2` 于 2026-10-22 发布。PyPI 上的 `tidelight` `0.1.2` 于 2026-10-22 上传。开发者中心从 npm 和 PyPI 读取当前版本，并链接到各注册表中的软件包。

## 已发布的软件包

| 软件包 | 源码 | 当前版本 | 安装 | 注册表 |
| --- | --- | ---: | --- | --- |
| TypeScript SDK | `sdk/typescript` | 0.1.3 | `npm install @tidelight/sdk` | [npm](https://www.npmjs.com/package/@tidelight/sdk) |
| MCP bridge | `public/components/mcp/server` | 0.1.3 | `npm install @tidelight/mcp` | [npm](https://www.npmjs.com/package/@tidelight/mcp) |
| Python SDK | `sdk/python` | 0.1.3 | `python -m pip install tidelight` | [PyPI](https://pypi.org/project/tidelight/) |
| React | `packages/react` | 0.1.3 | `npm install @tidelight/react` | [npm](https://www.npmjs.com/package/@tidelight/react) |
| CLI | `packages/cli` | 0.1.3 | `npm install @tidelight/cli` | [npm](https://www.npmjs.com/package/@tidelight/cli) |

为确保可复现安装，请在应用清单和锁文件中固定 `0.1.3`。不要在浏览器代码、公开仓库、客户端日志或共享 MCP 配置中暴露 Tidelight API 密钥；请使用可信服务器或受保护的进程环境。React 软件包使用服务器提供的客户端接口，不接受特权凭据。

## AgentKey 发布版本兼容性

`0.1.3` 版本的 [TypeScript SDK](../../sdk/typescript/README.zh-CN.md)、[Python SDK](../../sdk/python/README.zh-CN.md) 和 [CLI](../../packages/cli/README.zh-CN.md) 均支持 AgentKey 研究。调用[托管 AgentKey REST 端点](https://dev.tidelight.app/#agentkey)或使用客户端时，请使用具有 `research:run` 权限的项目密钥。MCP stdio 代理会在运行时从托管服务器发现工具。

## 无需密钥，体验多交易场所查询

在[主仓库](https://github.com/TidelightOrg/tidelight)根目录中使用 Node 22.18 或更高版本：

```sh
npm ci --ignore-scripts
node scripts/demo-instrument-mcp.mjs
```

[示例](../../scripts/demo-instrument-mcp.mjs)在内存中连接 MCP 客户端和服务端，安装依赖后可离线运行。它使用 **0.1.4 源码**中的[工具索引](../../sdk/typescript/README.zh-CN.md)，不依赖注册表中的 0.1.3 版本。示例工具仅用于本地模拟，并非托管 MCP 功能。

三个模拟产品的原生代码都是 `XYZ/USD`。精确查询会返回 North 的现货产品、来源和观察时间；提供方时间仍为 `null`。只有两种现货产品明确映射到 `example:issuer-42`，South 的 SWAP 产品不在其中。查询 North 不存在的 SWAP 产品时会返回 `null`，不会拿 South 的产品替代。示例不包含报价、资格判断或订单。

使用同一组模拟数据检查已安装的 **0.1.4 源码构建**：

```sh
npm run test:package-consumers
python scripts/check-python-package.py sdk/python
```

检查不需要 Tidelight 密钥，也不会调用实际 API。它核验场所和产品的精确标识，并区分两种来源时间：`observedAt` 表示采集时间；来源未提供时间时，`providerTimestamp` 保留为 null。REST 列表的 `generated_at` 是数据汇总时间，并非交易所报价时间。权限受限不等于空列表：SDK 保留 `provider_terms_unconfirmed` 且不重试，内存中的 MCP 客户端收到同一错误码。[行情示例数据](../../tests/fixtures/tic-market-consumer.json)为模拟数据，不是市场报价。

## MCP 容器

可部署的 stdio MCP bridge 也以多架构 OCI 镜像发布在 GHCR。该镜像与 npm 软件包使用相同的规范 MCP 源码，并以非特权 `node` 用户运行。构建包含来源证明和 SBOM；API 密钥在容器运行时提供。

```sh
docker pull ghcr.io/tidelightorg/tidelight-mcp:0.1.3
export TIDELIGHT_API_KEY='YOUR_TIDELIGHT_PROJECT_KEY'
docker run --rm -i -e TIDELIGHT_API_KEY ghcr.io/tidelightorg/tidelight-mcp:0.1.3
```

镜像支持 `linux/amd64` 和 `linux/arm64`。为确保部署可复现，请固定版本标签；`latest` 跟踪主分支构建。查看 [GHCR 软件包](https://github.com/orgs/TidelightOrg/packages/container/package/tidelight-mcp) 和 [MCP 软件包说明](https://tidelight.app/developers/packages/mcp)。

## 软件包职责与安全

- SDK 负责类型化 HTTP 传输、分页、有界重试与超时、研究任务轮询以及受支持的 webhook 操作。
- MCP bridge 将托管且按权限范围筛选的服务接入 stdio 客户端。托管服务仍是授权和研究行为的权威来源。
- Python 软件包映射受支持的 REST 接口。React 仅包含适用于浏览器的 hooks 和 UI。CLI 使用 SDK，并在可用时使用受保护的操作系统凭据存储。
- API 合约记录在 `docs/tic-openapi.yaml`；目前未单独发布 API 合约软件包。
- 结果会保留来源背景，不会暴露私有模型推理内容。软件包示例仅供说明；实际市场覆盖和数据访问仍受账户权限范围及服务商条款限制。

## 发布与验证

受保护的手动 npm/PyPI 发布工作流位于 `.github/workflows/publish-packages.yml`。它会验证目标版本、构建并测试源码软件包、检查归档完整性和校验和，并仅在满足所需环境保护条件后发布。首个发布流程中，npm 使用已配置的 `NPM_TOKEN` 密钥，PyPI 使用 Trusted Publisher。发布产物和注册表哈希会与经过测试的工作流候选版本核对。

MCP 容器工作流会测试软件包和 Docker 入口。对应的 npm 版本公开后，工作流会发布版本、提交 SHA 和 `latest` 标签。单独的任务会匿名拉取镜像并检查未提供密钥时的启动结果。

由注册表数据驱动的开发者中心接口每五分钟刷新 npm 和 PyPI 元数据。如果注册表查询失败，软件包页面会继续显示上次已知的发布版本，并明确标注不可用状态，不会虚构新版本。

## 后续维护

- 为后续发布配置 npm Trusted Publishing；只有在环境无法使用 npm OIDC 时，才保留令牌路径作为授权的备用方案。
- 定期检查软件包所有权、组织或团队访问权限、来源证明、依赖策略和注册表账户恢复流程。
- 根据已测试的发布版本维护 Node.js、Python、React、MCP 协议和 API 兼容性矩阵。
- 发布注明日期的破坏性变更迁移指南，并以规范仓库作为 npm、PyPI 和 GHCR 产物的唯一事实来源。
