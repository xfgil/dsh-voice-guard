# dsh-voice-guard

说话味道检查。她说完一句，回头尝一口；有味儿，就往下一轮塞一句提醒。

规则表从 yuanlife 的 `src/voice.mjs` 搬来，源头是 fishtalk 的 `lib/fishrules.js`（MIT，作者 Nozzi2455）。

## 它做什么

`agent/pre-step` 里倒着找最后一条有正文的 assistant 消息，跑一遍规则：

- 对仗堆两次（「不是 A，是 B」）
- 总结腔（「本质上」「说到底」）
- 作文句式（「与其…不如」「看似…实则」）
- 一开口就总结（「总之」「所以说」）
- 咨询师动作（「我帮你翻译一下」）
- 安慰模板（「抱抱你」）
- 列 1.2.3.
- 自称 AI
- 客服腔（「值得一提的是」）
- 表态开头（「这个我认」）
- 先摆姿态再反驳（「你说得对，但是…」）
- 同一开场白连用三次
- 前五个字跟刚说过的撞了
- 加粗三处以上

命中任意一条，就往本轮 messages 末尾追加一条提醒，内容是「你上一句有这几个毛病：… 这一轮别这么写。」

## 它做不到什么

**它不是「当场重说」。** DSH 的回复是真流式，`agent/assistant-stream` 只是通知、`live.push(chunk)` 之后改不了内容；`agent/turn-stopping` 触发时字早就到界面上了。所以在 pre-step 里查上一条、命中就往本轮塞提醒，**下一轮生效**。已经发出去的那句收不回来。

要做到真正「撤回重说」，得改宿主主循环，不是插件能碰的。

## 配置

```yaml
config:
  enabled: true        # 关掉整个插件
  minChars: 12         # 少于这么多字不查（「嗯」「在」本来就是人话）
  maxPerTurn: 3        # 一轮最多提醒几次
```

## 自测

```
node test/selftest.mjs
```

27 条，含该拦的、不该误伤的、以及「只对仗一次不拦」这种口径用例。删掉 `lib/rules.js` 里任意一条 `re` 会让对应用例变红。

## 安装

`package.json` 里 `dsh.bundle.patch` 指向 `cordis.patch.yml`，放进 profile 的 `node_modules` 即自动注册。也可以直接在 `cordis.patch.yml` 里手写：

```yaml
- id: voice-guard
  name: "@qzsecftb/dsh-voice-guard"
  config: { enabled: true }
```

## 已知取舍

- 规则是死的，上下文是活的。同一句「确实」在闲聊里正常，在汇报里就是八股。这套不区分场合，宁可漏。
- `not-a-but-b` 一段里最多一次不拦，堆两回才拦——2026-11-25 定下的口径：「堆多了显得在背稿」。
- 命中一次就多几十字上下文，不额外调模型。相比「重说」（成本翻倍），这个便宜得多，代价是慢一轮。

## 装

```bash
pnpm add git+https://github.com/xfgil/dsh-voice-guard.git
```

然后在 profile 的 `dsh.profile.bundles` 里加一条，重启生效。

## 环境要求

- DSH `>=0.2.0-rc.2`
- Node `>=22`

## 免责声明

自用工具，按「原样」提供，不附带任何担保。作者不对使用后果承担责任。

## License

MIT