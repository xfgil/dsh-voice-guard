/**
 * dsh-voice-guard —— 说出口之后回头尝一口，有味儿下一轮就收着点。
 *
 * 使用者 2026-11-27 说「都做，做完给我讲」，这是三件里的第一件：
 * 把 yuanlife 那套人味检查搬到 DSH 这边来。
 *
 * 一件必须说清楚的限制：这不是「当场重说」。DSH 的回复是真流式，
 * agent/assistant-stream 只是通知、live.push 之后改不了；turn-stopping
 * 时字早就到 GUI 了。所以在 pre-step 里查上一条、命中就往本轮 messages
 * 末尾塞一句提醒，下一轮生效。做不到撤回重说，只能让下一次别再犯。
 *
 * 另外一条从 yuanlife 带过来的硬规矩：检查不过不等于闭嘴。
 * 这里只加一句提醒，不发消息、不拦工具、不动 decision.kind。
 */

import { smell, complaint } from './rules.js'

const INJECT_KIND = 'voice-guard'

/** 太短的话不查。「嗯」「在」这种本来就是人话。 */
const DEFAULT_MIN_CHARS = 12

/** 一轮里最多提醒几次，防止模型上瘾。 */
const DEFAULT_MAX_PER_TURN = 3

export const name = 'voice-guard'

// 不注入任何服务：只改 messages，不碰 llm、不碰 tools。
export const inject = []

/** 从 content 里掏正文，兼容字符串和 content 数组两种形态。 */
function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((p) => p && p.type === 'text' && typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n')
}

function isTextMessage(m) {
  return m && m.role === 'assistant' && textOf(m.content).trim().length > 0
}

function sourceKindOf(m) {
  return m?.source?.kind ?? null
}

/**
 * 宿主和别的插件会往 messages 里塞 role:'user' 的注入消息（时间、运行时上下文、
 * 中文思考锚……）。这些不是他真说的话，不能当「一轮对话的起点」。
 *
 * 2026-11-27 踩过：think-zh-anchor 每一步都挂在数组最末尾，倒着扫第一眼就撞上它，
 * 结果这条插件一次都不会触发。
 */
const INJECTED_KINDS = new Set([
  'think-zh-anchor',
  'time-context',
  'runtime-context',
  'skill-catalog',
  'agent-instructions',
  'dsh-mnemon',
  'loop-guard',
  'voice-guard',
])

/** 这条是不是「他真的开口了」。 */
function isRealUserTurn(m) {
  if (!m || m.role !== 'user') return false
  const k = sourceKindOf(m)
  if (k === null || k === undefined) return true
  if (k === 'user') return true
  return !INJECTED_KINDS.has(k)
}

/** 造一条注入消息。宿主工厂拿不到就本地兜——profile 层第三方插件不保证能解析 @deepseek-ai/*。 */
function buildNotice(text) {
  return {
    id: `${INJECT_KIND}-${Math.random().toString(36).slice(2)}`,
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: INJECT_KIND,
      form: 'notice',
      summary: '说话味道提醒',
    },
  }
}

/** 会话里最近几条她自己说的话，用来抓复读。 */
function recentAssistantTexts(messages, limit = 6) {
  const out = []
  for (let i = messages.length - 1; i >= 0 && out.length < limit; i -= 1) {
    if (isTextMessage(messages[i])) out.push(textOf(messages[i].content))
  }
  return out.reverse()
}

/**
 * 找出「需要提醒的那一句」，返回 { index, text } 或 null。
 *
 * 只看最后一条有正文的 assistant 消息。纯工具调用的轮次没有正文，跳过。
 */
function findLastSaying(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i]
    if (isTextMessage(m)) return { index: i, text: textOf(m.content) }
    // 碰到他真开口的那条就说明已经跨过一轮了，不再往前找。
    if (isRealUserTurn(m)) return null
  }
  return null
}

/** 这句话后面是不是已经提醒过了（幂等，靠 messages 自身判断，不存外部状态）。 */
function alreadyWarned(messages, index) {
  for (let i = index + 1; i < messages.length; i += 1) {
    if (sourceKindOf(messages[i]) === INJECT_KIND) return true
  }
  return false
}

function countWarnings(messages) {
  let n = 0
  for (const m of messages) if (sourceKindOf(m) === INJECT_KIND) n += 1
  return n
}

export function apply(ctx, config = {}) {
  const minChars = Number(config.minChars) > 0 ? Number(config.minChars) : DEFAULT_MIN_CHARS
  const maxPerTurn =
    Number(config.maxPerTurn) > 0 ? Number(config.maxPerTurn) : DEFAULT_MAX_PER_TURN
  const enabled = config.enabled !== false

  ctx.on(
    'agent/pre-step',
    async (payload, next) => {
      const decision = await next()

      if (!enabled) return decision
      if (decision === null || typeof decision !== 'object') return decision
      if (decision.kind === 'reject' || payload?.signal?.aborted) return decision
      if (!Array.isArray(decision.messages)) return decision

      const messages = decision.messages

      try {
        const found = findLastSaying(messages)
        if (found === null) return decision
        if (found.text.trim().length < minChars) return decision
        if (alreadyWarned(messages, found.index)) return decision
        if (countWarnings(messages) >= maxPerTurn) return decision

        const recent = recentAssistantTexts(messages.slice(0, found.index))
        const result = smell(found.text, { recent })
        if (result.ok) return decision

        const notice = buildNotice(
          `你上一句有这几个毛病：\n${complaint(result)}\n这一轮别这么写。`,
        )

        // 消息可能被冻结，必须造新对象，不能就地 push。
        return { ...decision, messages: [...messages, notice] }
      } catch (err) {
        ctx.logger?.warn?.(`[voice-guard] 检查时出错，放行：${err?.message ?? err}`)
        return decision
      }
    },
    { global: true, prepend: true },
  )
}
