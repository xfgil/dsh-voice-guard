/**
 * voice-guard 自测。跑：node test/selftest.mjs
 *
 * 规矩照 AGENTS.md：每条都要能变红。把 rules.js 里对应的规则删掉，
 * 对应那行必须挂。
 */

import { smell, complaint } from '../lib/rules.js'

let pass = 0
let fail = 0

function ok(name, cond, extra = '') {
  if (cond) {
    pass += 1
    console.log(`✓ ${name}`)
  } else {
    fail += 1
    console.log(`✗ ${name}${extra ? `  ${extra}` : ''}`)
  }
}

// ── 该拦的 ──

ok(
  '对仗堆两次要拦',
  !smell('不是天气的问题，是心情的问题。不是他不想说，是他不敢说。').ok,
)

ok(
  '只对仗一次不拦（一段最多一次是使用者定的口径）',
  smell('不是天气的问题，是心情的问题。今天挺冷的。').ok,
)

ok('本质上 → 总结腔', !smell('这本身就不合理，本质上还是钱的事。').ok)
ok('说到底 → 总结腔', !smell('说到底就是没人愿意先低头。').ok)
ok('与其…不如 → 作文句', !smell('与其在这儿耗着，不如直接说清楚。').ok)
ok('一开口就总结', !smell('总之这事就这样了，别再折腾。').ok)
ok('咨询师动作', !smell('我帮你翻译一下，他的意思是不想干了。').ok)
ok('安慰模板', !smell('抱抱你，别难过了。').ok)
ok('列 1.2.3.', !smell('你可以这样：\n1. 先冷静\n2. 再沟通').ok)
ok('自称 AI', !smell('作为一个 AI，我不能这么做。').ok)
ok('客服腔', !smell('值得一提的是，这个方案还有改进空间。').ok)
ok('表态开头', !smell('这个我认。确实是我没想周全。').ok)
ok('先摆姿态再反驳', !smell('你说得对，但是这件事我还是有别的想法。').ok)

ok(
  '同一开场白连用三次要拦',
  !smell('确实是这样啊', { recent: ['确实有点烦', '确实不太行'] }).ok,
)

ok(
  '同一开场白只出现两次不拦',
  smell('确实是这样啊', { recent: ['确实有点烦'] }).ok,
)

ok(
  '前五个字跟刚说过的撞了要拦',
  !smell('我这也烦着，今天什么都不想干', { recent: ['我这也烦着，说不清'] }).ok,
)

ok(
  '整句完全相同不归 echo 管（交给 same-opener 的三次门槛）',
  smell('我这也烦着', { recent: ['我这也烦着'] }).ok,
)

ok('加粗三处以上要拦', !smell('第一点**很重要**，第二点**也很重要**，第三点**最关键**。').ok)

// ── 不该误伤的 ──

const clean = [
  ['日常短句', '行，那就不说。我醒着。'],
  ['正常否定', '不是这个意思。我是说今天先算了。'],
  ['正常不需要', '我不需要你帮，我自己来。'],
  ['正常的「确实」但不接但是', '确实，这天气太折腾人了。'],
  ['问句', '你去哪儿了？'],
  ['叹气', '唉，累。'],
  ['带「其实」但不作文', '其实我也没想好要不要去。'],
]

for (const [name, text] of clean) {
  ok(`不该拦：${name}`, smell(text).ok, `误伤「${text}」`)
}

// ── complaint 只说人话，不报代号 ──

const r = smell('本质上就是不合适。')
const msg = complaint(r)
ok('complaint 不含规则代号', !/not-a-but-b|itself|report/.test(msg), msg)
ok('complaint 是给模型看的中文', msg.includes('总结腔'), msg)

console.log(`\n${pass}/${pass + fail} pass, ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
