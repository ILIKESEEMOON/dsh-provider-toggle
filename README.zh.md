# 供应商开关（dsh-provider-toggle）

[English](README.md) · **简体中文**

在 DSH **设置 → 模型** 页的**每一个供应商行**上加一个内联开关，被隐藏的供应商会从模型选择器里消失，让列表保持精简、一眼扫完。

- **已显示** —— 该供应商行为与原来完全一致。
- **已隐藏** —— 它整组从模型选择器里消失。当前会话**正在使用**的那个模型永远不会被隐藏，所以随时都能切走。

![「设置 → 模型」页每个供应商行右侧都有内联开关：DeepSeek 账号与 WorkBuddy 打开、OpenCode Zen 关闭并变暗；右侧模型选择器里已经没有那一组](assets/screenshot-models.png)

左图：**设置 → 模型**，每个供应商行一个开关。右图：关掉 OpenCode Zen 之后的模型选择器——它整组消失了。

## 开关长什么样

每个供应商行都有一个内联开关，紧贴在那一行的 **编辑 / 删除** 按钮左侧，落在该行已有控件所在的位置上。绿色表示该供应商会出现在模型选择器里，灰色表示已隐藏；被隐藏的供应商，卡片标题同时降到 55% 不透明度，不用打开选择器也能一眼看出状态。

**DeepSeek 账号**行同样有开关。设置卡片是按供应商目录渲染的，而不是按模型目录渲染，所以隐藏它的分组不会把承载开关的那张卡片一并移除。

开关文案固定为中文（模型选择器 / 已显示 / 已隐藏）。DSH 外壳自带多套界面语言，用 `navigator.language` 探测拿到的是外壳的 locale 而不是阅读者的偏好，因此文案不跟随它变化。

开关状态按机器保存，存在渲染进程的 `localStorage` 里，键名 `dsh-provider-toggle:disabled-providers`，重启后仍然有效，也不需要宿主侧提供任何接口。它不会改动供应商的凭证或配置——隐藏只是视图层的过滤，把开关拨回来立刻恢复。

## 视觉设计

所有样式都取自页面自身的主题变量，亮色/暗色模式跟随外壳，而不是硬编码颜色：

| 部件 | 类名 | 说明 |
| --- | --- | --- |
| 锚点 | .dpt-anchor | 绝对定位的按钮，4px 内边距，悬停时显示主题色的高亮底。 |
| 轨道 | .dpt-track | 34×20 的胶囊；隐藏时是中性灰，显示时是带柔和光晕的绿。 |
| 旋钮 | .dpt-knob | 16px 白色滑块，弹簧缓动 `cubic-bezier(.34,1.3,.64,1)`。 |

两个主色从自定义属性读取，主题可以直接覆盖而无需改插件：`--dpt-on`（默认 `#30a46c`，已显示）与 `--dpt-off`（默认 `#8b8d98`，已隐藏）。关闭态刻意用中性灰而不是红色：隐藏供应商是视图偏好，不是错误。

## 定位方式

开关注册在 `settings.models.provider-card` 插槽上，而该插槽渲染在卡片的行头**下方**——也就是放着供应商名和 编辑 / 删除 按钮的那一行之后。所以开关不是参与排版，而是被**定位**上去的：`placeAnchor()` 量出卡片里的 `[class*="rowActions"]` 元素，把 `top` / `right` 写到锚点上，让它与那组按钮处于同一水平带，间隔 8px。

卡片本身则是从锚点向上找到最近的、包含行名的祖先，运行时如果发现它是 `position: static` 就补上 `position: relative`。这两步对**已登录的账号行**都要紧：那一行用的是不同的容器元素类型，而且**根本没有** 编辑 / 删除 按钮组——「已登录」标签就放在按钮本该在的位置。没有兜底分支的话，这块绝对定位的小岛会停在插槽渲染它的原始位置，正好压住供应商名字。

因此定位分两支：有按钮组时，锚点贴在它左侧 8px；没有按钮组时，锚点从卡片右边缘内缩 `ANCHOR_INSET`（14px）并垂直居中。

重新测量由卡片上的 `ResizeObserver` 加窗口 `resize` 监听驱动，两者都在 `useLayoutEffect` 里挂载、卸载时清理。如果卡片量不到尺寸（宽度为 0——比如隐藏的标签页、折叠的面板），定位直接放弃，宁可保持未定位也不写入一个假偏移。

卡片标题的变暗用一条 `:has()` 规则，作用域限定在 rowName 这个 CSS Module 类名上，用子串匹配而不是全名匹配，这样即使 DSH 版本把模块名重新哈希过也依然命中。

## 安装

从 GitHub 装进 `desktop` profile：

```powershell
dsh plugin --profile desktop add github:ILIKESEEMOON/dsh-provider-toggle
```

然后重启 DSH。只加依赖还不够——profile 里还必须把 bundle 也列上：

```jsonc
// profiles/desktop/package.json
"dependencies": {
  "dsh-provider-toggle": "github:ILIKESEEMOON/dsh-provider-toggle"
},
"dsh": { "profile": { "bundles": [
  // ...
  "dsh-provider-toggle"
] } }
```

想改插件源码？把依赖指到自己的 checkout（`"dsh-provider-toggle": "link:C:/path/to/dsh-provider-toggle"`），
执行 `dsh plugin --profile desktop install`，再重启。

没有声明 `peerDependencies`，所以启动时的兼容性闸门（`@deepseek-ai/dsh-app-boot`）永远不会跳过它。

## 卸载

执行 `dsh plugin --profile desktop remove dsh-provider-toggle`，把 profile 里那行 bundle 删掉，重启。想连状态一起清干净：

```js
localStorage.removeItem("dsh-provider-toggle:disabled-providers");
```

## 工作原理

**开关。** 模型页通过 `settings.models.provider-card` 这个带键插槽，为每个供应商行渲染一张卡片，分发时 `entryKey = settingsNs`。带键插槽按精确键解析条目，所以插件为每个设置命名空间各注册一个条目：`llm-pi-ai`（覆盖所有自定义供应商）、`llm-deepseek-account`、`llm-deepseek-api-key`，再加一个空字符串兜底，用于由已注册路由拼出来的、没有命名空间的行。这些命名空间还会在运行时从 `remote.llm.listConfigurableProviders()` 再发现一遍，这样即使某个条目 id 被改名，开关也不会悄无声息地不再渲染。

**过滤。** `ctx.modelDirectories` 提供一个共享的 `ModelCatalogDirectory`，以及每个会话一个 `ModelDirectory`。每个会话的 `ModelDirectory.syncInputs()` 是所有状态变化（选择、`load`、目录订阅、重连）都必须经过的唯一漏斗，也是唯一知道该会话 `current` 模型的地方。插件包住 `syncInputs`，在那里过滤产出的 store。

它**刻意不**过滤共享目录：目录快照不带会话上下文，过滤它只能从应用默认值去猜 `current`，那样会把会话正在使用的模型一起丢掉。目录保持原样，这也是为什么重新启用某个供应商时它那一组会立刻回来——重跑 `syncInputs` 读到的是仍然完整的目录。

过滤同样作用于 `directory.load()` 的返回值，这样即使将来某个版本把漏斗改名，直接读取返回值的调用方也依然被覆盖。

每个已安装的补丁都把调用委托给原实现，并且容忍意料之外的对象形状；包装函数认不出拿到的东西时什么都不做，而不是抛错。`apply()` 是幂等的（用 `Symbol.for(...)` 作为标记键），它的 `ctx.effect` 清理逻辑会还原原始方法。

## 文件

| 文件 | 用途 |
| --- | --- |
| `lib/index.js` | 宿主半身——空的 `apply()`，加载器要求它存在。 |
| `lib/client.js` | 浏览器半身——开关本体与模型选择器过滤。 |
| `cordis.patch.yml` | `- insert:` → `id: provider-toggle`。 |
| `icon.svg` | 插件列表与详情页展示的图标。 |
| `locale/zh.json`、`locale/en.json` | 插件页标题、简介与详情文档的语言条目。 |

## 备注

- 只有模型**选择器**被过滤。设置 → 模型 页仍然显示所有行（开关就在那里），一旦重新启用，列表立刻恢复。
- 隐藏是客户端侧的视图问题，因此这里被禁用的供应商仍然可以通过显式 API 调用访问。
- 开关使用插件自有的 `dpt-` 类名和 `data-dsh-provider-toggle` 属性，从不去匹配环境里那些会随 DSH 版本变化的 CSS Module 哈希。
