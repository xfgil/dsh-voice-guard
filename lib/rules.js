/**
 * 八股腔规则表 —— 从 yuanlife 的 src/voice.mjs 搬过来的，只搬规则不搬依赖。
 *
 * 起因是使用者说的那句「其实没安慰我才更符合我印象中的人味……男生的朋友间
 * 不会没事去安慰人，只会转移注意力」。拿 fishtalk check 跑两段真实会话，
 * 42 条回复全军覆没，于是有了这张表。
 *
 * 规则本身抄自 fishtalk 的 lib/fishrules.js（MIT，作者 Nozzi2455），
 * 删掉了只对评论区有意义的「本鱼」「收到主人」「已阅」那几条。
 *
 * 设计上有一条硬规矩：这张表只负责挑毛病，不负责改稿。改稿交给模型自己。
 */

const RULES = [
  {
    code: 'not-a-but-b',
    re: /不(是|缺|需要)[^。！？\n]{0,20}(而是|，?是|，?只是)/,
    why: '「不是 A，是 B」这种对仗太工整，像在写文案',
  },
  {
    code: 'itself',
    re: /这本身|本质上|归根结底|说到底/,
    why: '「本质上」「说到底」是总结腔，人聊天不这么上价值',
  },
  {
    code: 'contrast',
    re: /与其.{0,20}不如|看似.{0,20}实则|不仅.{0,20}而且|表面.{0,10}其实/,
    why: '「与其…不如」「看似…实则」是作文里的句式',
  },
  {
    code: 'summary',
    re: /^(总之|所以说|由此可见|总的来说|总结一下)/,
    why: '一开口就总结，像在汇报',
  },
  {
    code: 'translate',
    re: /我(帮你|给你)?(翻译|解读|拆解)(一下|解一下)/,
    why: '把他的话翻译成名词，是咨询师的动作，不是朋友',
  },
  {
    code: 'comfort',
    re: /^(抱抱|抱一下|摸摸头|拍拍你)/,
    why: '「抱抱你」是网上的安慰模板，真朋友发不出来这句',
  },
  {
    code: 'advice-list',
    re: /(^|\n)\s*(1[.、]|[①])/,
    why: '列 1.2.3. 是给方案，不是聊天',
  },
  {
    code: 'as-ai',
    // 2026-11-27 修：「作为一个 AI」中间常有空格，原来紧挨着写会漏。
    re: /作为一(个|名)\s*(ai|人工智能|助手)|我是(一个)?\s*(ai|人工智能)/i,
    why: '不能自称 AI',
  },
  {
    code: 'report',
    re: /值得一提的是|希望对你有帮助|让我们一起|如果你需要的话/,
    why: '客服腔',
  },
  {
    code: 'verdict-opener',
    re: /(^|\n)\s*[>*-]{0,2}\s*(这个|这条|这点|这话|这说法)我?\s*(认|不认|接受|不接受)/,
    why: '「这个我认／我不认」这种表态开头太机械，像在交作业',
  },
  {
    code: 'but-pivot',
    re: /(^|\n)\s*[>*-]{0,2}\s*(你说得?(对|没错)|有道理|确实|没错|同意)[，,。！!]\s*(但是|但|不过|可是|然而)/,
    why: '「你说得对，但是…」是先摆姿态再反驳，直接说事实就够',
  },
  {
    code: 'same-opener',
    re: null, // 单次不拦，连用三次才拦，在 smell() 里单独统计
    why: '同一个开场白连着用三次，就成新模板了',
  },
  {
    code: 'echo',
    re: null, // 同上，按前五个字比对
    why: '这句话跟你刚说过的另一句开头一样，别把上半句当模板',
  },
]

/** 加粗是排版，不单独判死刑；三处以上才当「排小标题」算一条味。 */
const BOLD = /\*\*[^*]{2,}\*\*/g

/** 去掉标点后的前两个字，管的是口气。短于四个字就不算有开场白。 */
function opener(text) {
  const t = String(text ?? '')
    .replace(/[\s，。？！、,.?!「」"'（）()]/g, '')
  return t.length >= 4 ? t.slice(0, 2) : ''
}

/** 去掉标点后的前五个字，管的是内容。 */
function lead(text) {
  const t = String(text ?? '')
    .replace(/[\s，。？！、,.?!「」"'（）()\-—]/g, '')
  return t.length >= 4 ? t.slice(0, 5) : ''
}

/**
 * 闻一闻这句话有没有味。
 *
 * @param {string} text 要检查的话
 * @param {{ recent?: string[] }} [opts] recent 是最近说过的话，用来抓复读
 * @returns {{ ok: boolean, hits: {code: string, why: string}[], bold: number }}
 */
export function smell(text, { recent = [] } = {}) {
  const t = String(text ?? '')
  const hits = []

  for (const r of RULES) {
    if (r.code === 'same-opener') {
      const head = opener(t)
      if (!head) continue
      const same = recent.filter((x) => opener(x) === head).length
      if (same >= 2) hits.push({ code: r.code, why: r.why })
      continue
    }
    if (r.code === 'echo') {
      const self = t.replace(/\s+/g, '')
      const head = lead(t)
      if (!head) continue
      const echoed = recent.some(
        (x) => lead(x) === head && String(x).replace(/\s+/g, '') !== self,
      )
      if (echoed) hits.push({ code: r.code, why: r.why })
      continue
    }
    if (!r.re) continue

    if (r.code === 'not-a-but-b') {
      // 一段里最多一次。堆两回才是在背稿，见 2026-11-25 使用者定的口径。
      const n = (t.match(new RegExp(r.re.source, 'g')) || []).length
      if (n >= 2) hits.push({ code: r.code, why: r.why })
      continue
    }

    if (r.re.test(t)) hits.push({ code: r.code, why: r.why })
  }

  const bold = (t.match(BOLD) || []).length
  return { ok: hits.length === 0 && bold < 3, hits, bold }
}

/** 把 smell() 的结果拼成一句人能听懂的话，不报规则代号。 */
export function complaint(result) {
  const lines = result.hits.map((h) => `- ${h.why}`)
  if (result.bold >= 3) lines.push('- 加粗太多了，像发公众号，不像发消息')
  return lines.join('\n')
}

export { RULES, BOLD, opener, lead }
