/* 实战处置独立模块：决策引导 + 后果动画 + 保险自费计算器。纯静态、无外部依赖。 */
(() => {
'use strict';

const DONE_KEY = 'subject2-incidents-done-v1';
let done = {};
try { done = JSON.parse(localStorage.getItem(DONE_KEY) || '{}') || {}; } catch (_) { done = {}; }
function saveDone() { try { localStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch (_) {} }

/* ---------------- 场景数据 ---------------- */
const SCENES = [
  {
    id: 'hydroplane', icon: '💧', cat: '失控处置', title: '高速弯内积水打滑',
    brief: '弯道内侧一滩积水，车速 90，前轮突然轻飘飘——方向仿佛失灵。第一脚该踩哪里？',
    anim: 'curve',
    steps: [
      { q: '车身突然变轻、方向发飘的瞬间，你的第一反应是？', opts: [
        { t: '松开油门、握稳方向，保持当前轨迹慢慢滑过去，绝不急刹和猛打方向', ok: true,
          c: '轮胎重新接触路面后抓地恢复，车基本沿原轨迹通过，没有失控。',
          e: '这叫「水滑」：轮胎与路面之间垫了一层水膜，此刻刹车和转向都没有摩擦力可用。唯一能做的是减小需求——松油门让车自然减速，等轮胎重新咬地。弯中叠加刹车或猛打方向，会让本就失去抓地的轮胎彻底失控。' },
        { t: '一脚重刹把速度压下来，同时往弯内补方向', ok: false,
          c: '车轮抱死/失去侧向力，车直直冲出弯道外侧，撞上护栏。',
          e: '水膜上刹车距离会成倍拉长，而且前轮一抱死就失去转向能力。弯内积水最怕「刹车 + 转向」同时发生，这两个动作都会向轮胎索要它给不了的抓地力。' },
        { t: '猛打方向想把车拉回弯心', ok: false,
          c: '车先向弯内急转，随后抓地突然恢复，车尾甩出，旋转失控。',
          e: '猛打方向会让轮胎侧向需求瞬间爆表。水滑结束、轮胎重新咬地的那一刻，之前的转向输入会突然生效，车就会甩尾。' }
      ]},
      { q: '安全通过后，下次看到弯内积水，应该提前怎么做？', opts: [
        { t: '进弯前就在直线上减速到可控速度，压着积水边缘或绕开，不在弯中变线', ok: true,
          c: '转弯半径与速度都留了余量，即使遇到积水也有修正空间。',
          e: '过弯所需的抓地力随速度平方增长。提前在直线上把速度降下来，是把风险消灭在进入弯道之前。' },
        { t: '保持原速，相信 ABS 和车身稳定系统能救回来', ok: false,
          c: '电子系统只能在轮胎还有抓地时帮忙；水膜上它们也无能为力。',
          e: 'ABS/ESP 不是魔法。它们的极限是轮胎物理极限，不能突破。' }
      ]}
    ],
    summary: '水滑口诀：松油、握稳、等咬地；不刹车、不打轮。减速要在进弯前完成。'
  },
  {
    id: 'fwd-slip', icon: '🌧️', cat: '失控处置', title: '雨雪天 · 前驱车打滑',
    brief: '雨雪路面上，前驱车过弯时车头「推」出去了——方向盘打了，车却直往前走。这叫转向不足。',
    anim: 'slip-fwd',
    steps: [
      { q: '前轮已经打滑、车头往外推，此时最有效的动作是？', opts: [
        { t: '缓抬油门减小驱动力，方向小幅回一点让前轮恢复转向，再平顺加油出弯', ok: true,
          c: '前轮重新获得抓地，车头回到弯内，平稳出弯。',
          e: '前驱车的前轮同时负责驱动和转向，抓地力预算是共用的。油门给得太多，前轮把预算全花在驱动上，就无力转向。松油门 + 少打方向，是把预算还给转向。' },
        { t: '继续加油，靠动力把车头「拽」进弯', ok: false,
          c: '前轮空转更严重，车继续直冲外侧，撞上路肩。',
          e: '打滑的前轮无法把动力变成牵引力，只会越转越快、越推越远。' },
        { t: '猛踩刹车让车停下来再重新起步', ok: false,
          c: '重心前移压住前轮但后轮失去抓地，车尾摆动，险些甩尾。',
          e: '低附着路面上重刹会打破平衡，而且前驱车重刹时后轮很容易先失去稳定。' }
      ]},
      { q: '起步时前轮原地空转，正确做法是？', opts: [
        { t: '用 2 挡或雪地模式起步，油门踩到刚好不空转的程度', ok: true,
          c: '车轮不空转，车平顺起步。',
          e: '降低驱动扭矩是让轮胎保持滚动摩擦的唯一办法。空转时是动摩擦，牵引力反而更小。' },
        { t: '半联动 + 大油门快速冲出去', ok: false,
          c: '轮胎烧胎般空转，车几乎不动，还把路面磨得更滑。',
          e: '大油门只会让驱动力超过附着极限，不会让车更快起步。' }
      ]}
    ],
    summary: '前驱车打滑是「推头」：松油、少打、等前轮恢复转向。起步用高挡小油门。'
  },
  {
    id: 'rwd-slip', icon: '❄️', cat: '失控处置', title: '雨雪天 · 后驱车甩尾',
    brief: '后驱车在湿滑弯中加油过猛，车尾突然向右甩出去——车头指向弯内，车却在横着走。',
    anim: 'slip-rwd',
    steps: [
      { q: '车尾向右甩出的瞬间，方向盘应该怎么打？', opts: [
        { t: '向右（甩尾方向）小幅反打，同时松油门，绝不能踩刹车', ok: true,
          c: '车尾逐渐收回，车身恢复沿弯道行驶。',
          e: '这叫转向过度（甩尾）。反打方向是让前轮指向车实际行进方向，从而抵消旋转；松油门是减少后轮驱动力，让后轮重新抓地。方向要快但幅度小，修多了会向另一边甩。' },
        { t: '向左打方向，想让车头追着弯心走', ok: false,
          c: '旋转加剧，车横在路中间，随后撞上护栏。',
          e: '向弯内打方向会进一步加大后轮侧滑，是典型的「越修越坏」。' },
        { t: '踩下刹车，先把速度降下来', ok: false,
          c: '后轮完全失去抓地，车旋转 180 度。',
          e: '甩尾时后轮已经在滑，刹车会让重心前移、后轮更轻，旋转更快。' }
      ]},
      { q: '如果车有 ESP/车身稳定系统，正确做法是？', opts: [
        { t: '保持开启，让系统自动干预；反打方向仍要配合，但不要关掉 ESP', ok: true,
          c: '系统对单个车轮制动，帮助车身快速回正。',
          e: 'ESP 的干预比人快得多，但它也需要你给出正确的方向输入。不要因为「想自己控制」而关掉它。' },
        { t: '关掉 ESP，纯靠自己技术救车', ok: false,
          c: '失去自动干预，修正窗口更短。',
          e: '关闭 ESP 只适合特定脱困场景，不是湿滑路面行驶的选择。' }
      ]}
    ],
    summary: '后驱车甩尾口诀：松油、向甩尾方向反打、不刹车。有 ESP 就让它工作。'
  },
  {
    id: 'green-light', icon: '🚦', cat: '视线与路口', title: '等红灯 · 不超齐头车',
    brief: '绿灯了，旁边那辆车却不动。你打方向想从它旁边绕过去——它车头前方正好挡住了一个行人。',
    anim: 'intersection',
    steps: [
      { q: '绿灯亮起，旁边齐头车迟迟不走，最安全的做法是？', opts: [
        { t: '先不动，观察它的车轮/车头是否有起步迹象；不抢、不绕，确认安全再走', ok: true,
          c: '几秒后行人从车头前走出，因为你没有绕行，避免了事故。',
          e: '「齐头车不走」往往有原因：前方有行人、非机动车、障碍，或司机在犹豫。旁车车身就是你的视线遮挡物。绕行等于把自己送进看不见的区域。' },
        { t: '按喇叭催一下，然后贴着它右侧绕过去', ok: false,
          c: '行人突然从车头前出现，来不及刹车。',
          e: '喇叭不能代替观察。贴着大车/静止车绕行，是路口最常见的「鬼探头」成因。' },
        { t: '绿灯就是通行权，直接加速超过去', ok: false,
          c: '与横穿的非机动车发生碰撞，且你因未礼让承担责任。',
          e: '绿灯不等于绝对安全，通行权也要以观察为前提。' }
      ]},
      { q: '如果确实需要绕过一辆停在路边的车，应该？', opts: [
        { t: '留出足够横向距离（至少一扇车门宽），减速到能随时停下', ok: true,
          c: '即使车门突然打开或有人窜出，也有反应距离。',
          e: '绕行时的安全余量来自「速度低 + 横向距离大」。' },
        { t: '紧贴着过去，减少在危险区域停留的时间', ok: false,
          c: '车门打开或行人窜出时没有避让空间。',
          e: '贴得越近，留给自己的反应距离越小。' }
      ]}
    ],
    summary: '齐头车不动，必有原因。不抢、不绕、先观察；绕行要留距离、降速度。'
  },
  {
    id: 'curb', icon: '🪨', cat: '泊车与窄路', title: '怎么上台阶马路牙子',
    brief: '车位在人行道边，需要把车开上去一点。正面直冲还是斜着上，差别很大。',
    anim: 'curb',
    steps: [
      { q: '必须上马路牙子时，正确方式是？', opts: [
        { t: '尽量找斜坡或缺口；必须上时让车轮斜向、缓慢、一次一个轮地上去', ok: true,
          c: '悬挂和轮胎受力平顺，车身没有剧烈冲击。',
          e: '斜向上让两个前轮陆续接触台阶，冲击被分散；正面直上会让整个前悬架同时受冲击，容易鼓包、跑偏、伤减震。速度要压到怠速级别。' },
        { t: '挂低挡、给油，正面快速冲上去', ok: false,
          c: '轮胎鼓包、底盘刮擦，车停上去了但维修费不小。',
          e: '冲击速度与损伤近似平方关系。快冲一次，比慢上十次伤车。' },
        { t: '先让一个轮子上去，再猛打方向把另一个轮子带上去', ok: false,
          c: '车身扭曲受力，轮胎侧壁被台阶切割。',
          e: '一个轮上、一个轮下的状态要尽量短暂，猛打方向会加剧轮胎侧壁挤压。' }
      ]},
      { q: '如果找不到坡道，台阶又明显高于轮胎半径的一半？', opts: [
        { t: '放弃这个位置，换平地车位', ok: true,
          c: '车毫发无损，只是多走几步。',
          e: '台阶高于轮胎半径一半时，无论如何上法都会伤胎和悬挂。换个车位是最便宜的选择。' },
        { t: '垫块木板硬上', ok: false,
          c: '木板打滑或断裂，车冲出台阶。',
          e: '临时垫板不可靠，且无法判断底面是否平整。' }
      ]}
    ],
    summary: '上马路牙子：找坡道 > 斜向慢上 > 干脆不上。正冲和快冲最伤车。'
  },
  {
    id: 'reverse-drive', icon: '↩️', cat: '泊车与窄路', title: '倒着开：倒车不是「反着开」',
    brief: '窄巷子里需要倒着开一段。很多人只会盯倒车影像，结果车尾蹭到墙。',
    anim: 'reverse',
    steps: [
      { q: '长距离倒车时，最可靠观察方式是？', opts: [
        { t: '除倒车影像外，回头看后窗、左右后视镜交替观察，必要时下车查看', ok: true,
          c: '提前发现墙角与低矮障碍，平稳倒过整段路。',
          e: '倒车影像有盲区和畸变，看不到车尾两侧和很低/很高的障碍。直接回头看能获得最真实的空间感，多镜交替可以覆盖两侧。' },
        { t: '全程只看倒车影像和雷达，听到报警再停', ok: false,
          c: '车尾侧面的花坛边缘没触发雷达，等发现时已经蹭上。',
          e: '雷达对细窄、低矮、斜面物体探测差；影像也看不到车角。报警响时往往已经很近。' },
        { t: '把头伸出窗外只看一侧', ok: false,
          c: '另一侧车角刮到墙。',
          e: '单侧观察会顾此失彼，倒车需要同时掌握车尾两侧与行进方向。' }
      ]},
      { q: '倒车时打方向的规律是？', opts: [
        { t: '方向盘往哪打，车尾就往哪走；但车头会反向摆出，要给车头留空间', ok: true,
          c: '车尾按预期进入目标，车头也没有扫到旁边障碍。',
          e: '倒车时前轮仍是转向轮，但运动方向相反。方向盘向左，车尾向左、车头向右摆。窄路里最容易忽略的是车头的扫掠范围。' },
        { t: '和前进完全一样，方向往哪打车头往哪走', ok: false,
          c: '车尾越修越偏，车头扫到墙。',
          e: '把前进的转向直觉套到倒车上，是窄路刮蹭的主要原因。' }
      ]}
    ],
    summary: '倒车：影像 + 回头 + 后视镜一起用；方向盘往哪打车尾往哪走，但别忘了车头会反向摆。'
  },
  {
    id: 'narrow-park', icon: '🅿️', cat: '泊车与窄路', title: '窄路倒车入库 · 非机动车道泊位',
    brief: '前后车都已停好，左边只剩下够一辆车通过的宽度，非机动车道还有自行车经过。你只能在右侧机动车间隙里倒进去。',
    anim: 'narrow',
    steps: [
      { q: '开始倒车前，第一步应该做什么？', opts: [
        { t: '先观察左后方非机动车与来车，开启转向灯/双闪，必要时下车确认车位尺寸', ok: true,
          c: '掌握自行车流和后车距离，选定切入时机，一次成功率高。',
          e: '这种泊位最大的危险不是前后车，而是左侧非机动车道的自行车/电动车——它们速度快、动静小，从后视镜里很容易被忽略。先确认周边环境，再决定动作。' },
        { t: '直接挂倒挡往里倒，边倒边看雷达', ok: false,
          c: '一辆电动车从左侧擦过，你被迫急停，后车差点追尾。',
          e: '倒入过程占用车道时间长，不先观察就把自己和别人都置于被动。' },
        { t: '从左侧借道绕一圈，正着开进去', ok: false,
          c: '左侧只够单车通行，与非机动车迎面相遇，卡在路中。',
          e: '左侧宽度不足以完成「借道正进」，强行进入会把非机动车逼到危险位置。' }
      ]},
      { q: '倒入过程中，方向怎么修最稳？', opts: [
        { t: '小角度、多把倒；每次前进/倒车都把车摆正一点，宁可多来几次', ok: true,
          c: '车身逐步摆正，前后车距离都留出来了。',
          e: '窄位倒库的空间余量很小，一次到位需要极高精度。多把调整是用时间换安全，比硬挤更稳。' },
        { t: '一把方向打死直接倒到底，快进快出', ok: false,
          c: '车尾蹭到后车保险杠，车头斜着占住机动车道。',
          e: '打死方向会让车尾扫掠半径最大，在前后车夹缝里最容易刮蹭。' }
      ]}
    ],
    summary: '窄位倒库：先看左侧非机动车与后车 → 打灯示意 → 小角度多把修，不借道、不抢时间。'
  },
  {
    id: 'front-blowout', icon: '💥', cat: '爆胎与失控', title: '高速 · 前轮爆胎',
    brief: '120 km/h，前轮突然爆了。车头猛地往一侧拽，方向盘像被抢走一样。这几秒决定一切。',
    anim: 'blowout-front',
    steps: [
      { q: '爆胎瞬间，第一反应是？', opts: [
        { t: '双手紧握方向盘保持直线，松油门，绝不急刹，待速度自然下降后轻点刹车靠边', ok: true,
          c: '车保持直行，缓慢减速到可控速度，安全驶入应急车道。',
          e: '前轮爆胎后，爆胎一侧阻力骤增，车会被猛拽向那一侧。此时急刹会让失去气压的轮胎失去全部支撑，车直接失控旋转。握稳方向 + 松油门是唯一正确的前几秒。' },
        { t: '一脚急刹把车停住', ok: false,
          c: '车瞬间跑偏旋转，横在高速上，被后车追尾。',
          e: '高速爆胎 + 急刹 = 极高概率失控。爆胎轮胎没有正常接地面积，无法承受制动产生的巨大纵向力。' },
        { t: '猛打方向往反方向修正，把车拉回路中', ok: false,
          c: '修正过度，车向另一侧甩出，撞上中央护栏。',
          e: '爆胎时方向已经不稳，猛打会造成过度修正，左右摆动放大成旋转。' }
      ]},
      { q: '车停到应急车道后，正确顺序是？', opts: [
        { t: '开双闪 → 人员从右侧下车撤到护栏外 → 车后 150 米放三角牌 → 报警叫救援', ok: true,
          c: '人员安全，后方车辆提前看到警示，救援很快到达。',
          e: '高速事故第一优先是「人离开行车道」。三角牌要放在来车方向 150 米外（夜间/雨雾更远）。不要在车道内或护栏内侧停留。' },
        { t: '先检查轮胎、换备胎，再考虑报警', ok: false,
          c: '后方车辆避让不及，发生二次事故。',
          e: '应急车道不是安全区。换胎前必须先完成人员撤离和警示。' }
      ]}
    ],
    summary: '高速前轮爆胎：握紧方向、松油、不急刹；停稳后双闪 + 人撤护栏外 + 150 米三角牌 + 报警。'
  },
  {
    id: 'rear-blowout', icon: '🛞', cat: '爆胎与失控', title: '高速 · 后轮爆胎',
    brief: '同样是 120 km/h，这次是后轮爆了。车尾开始左右摆动，但方向还能控制。救法和前轮不一样。',
    anim: 'blowout-rear',
    steps: [
      { q: '后轮爆胎时，最合适的处置是？', opts: [
        { t: '握稳方向、松油门让车自然减速，轻微修正摆动，绝不急刹，缓慢靠边', ok: true,
          c: '车尾摆动逐渐减小，车稳定减速并驶入应急车道。',
          e: '后轮爆胎的表现是「甩尾/摆动」，但方向通常还有效。关键是不要给后轮额外的纵向力——松油门让车缓慢减速，用小幅度方向修正抑制摆动。急刹会把本已不稳的车尾彻底甩出去。' },
        { t: '猛踩刹车尽快停下', ok: false,
          c: '车尾甩出，车身旋转，撞上护栏。',
          e: '后轮失去气压后抓地大幅下降，制动会让它更容易横向滑出。' },
        { t: '保持油门，先把车开到服务区再处理', ok: false,
          c: '摆动加剧，轮毂变形，最终被迫停在行车道上。',
          e: '带着爆胎继续高速行驶会摧毁轮毂和悬挂，还会让车越来越难控制。' }
      ]},
      { q: '前后轮爆胎在打方向上的核心差别是？', opts: [
        { t: '前轮爆胎是「跑偏」，重点是握死方向抗住拉力；后轮爆胎是「摆动」，重点是松油 + 小幅修正', ok: true,
          c: '理解差别后，两种情形都能正确处置。',
          e: '前轮负责转向，爆了会拽方向；后轮负责稳定，爆了会甩尾巴。所以一个要「顶住」，一个要「顺住」。共同点是：都不急刹。' },
        { t: '没差别，都是猛打方向修回来', ok: false,
          c: '两种场景都修过头。',
          e: '把前轮的处置套到后轮，或反之，都会放大失控。' }
      ]}
    ],
    summary: '后轮爆胎：松油、小幅修方向、不急刹。前轮爆胎抗跑偏，后轮爆胎抑摆动。'
  },
  {
    id: 'rear-end', icon: '🚗', cat: '事故与避险', title: '高速前方堵车 · 即将追尾',
    brief: '前车流突然减速，你发现得太晚，距离已经不够刹停。后排坐着家人。最后这几秒能做什么？',
    anim: 'rearend',
    steps: [
      { q: '发现距离不够时，第一个动作是？', opts: [
        { t: '立即松油门 + 重刹（有 ABS 就踩死），同时开双闪警示后车，握稳方向不急打', ok: true,
          c: '车以最大减速度减速，碰撞速度大幅降低，后车也被提醒。',
          e: '现代车 ABS 允许你「踩死 + 转向」，不要点刹。双闪能提醒后车，避免被二次追尾。宁可撞前车也不要急打方向撞护栏——护栏的伤害通常更大。' },
        { t: '猛打方向变道躲开', ok: false,
          c: '侧后方有车，发生侧面碰撞，车旋转。',
          e: '高速上盲目变道是追尾场景里最危险的动作。侧面碰撞缺少缓冲区域，乘员伤害远大于正面追尾。' },
        { t: '先看看后视镜再决定', ok: false,
          c: '浪费了最宝贵的半秒，碰撞速度更高。',
          e: '这种场景没有观察时间，必须同时减速和警示。' }
      ]},
      { q: '碰撞已无法避免，车内乘员怎么降低损伤？', opts: [
        { t: '乘员背部贴紧座椅、头靠头枕、双手抱头或抓牢扶手、双脚平放，不要伸腿撑仪表台', ok: true,
          c: '碰撞时身体被座椅约束，头部得到支撑，伤害显著降低。',
          e: '追尾时最危险的是「挥鞭伤」——头向后甩。头枕调到位、背贴座椅能大幅降低。伸腿撑仪表台会导致腿部粉碎性骨折，是绝对禁止的。' },
        { t: '用手撑住前排座椅，身体前倾准备迎接撞击', ok: false,
          c: '撞击瞬间手臂承受全部冲击，骨折，头部前甩。',
          e: '前倾姿势让人体脱离座椅保护，是碰撞中最脆弱的姿态。' },
        { t: '解开安全带，准备跳车', ok: false,
          c: '被甩出车外，伤害远大于留在车内。',
          e: '车内是最安全的生存空间，安全带是第一位的保护装置。' }
      ]}
    ],
    summary: '不可避免的追尾：踩死刹车 + 双闪 + 不急打方向；乘员贴背靠枕、抱头、脚平放，绝不解安全带。'
  },
  {
    id: 'rescue', icon: '📞', cat: '事故与避险', title: '高速爆胎后 · 叫救援的正确顺序',
    brief: '车停在应急车道，一家人站在车旁边争论是自己换胎还是叫救援。后方车流呼啸而过。',
    anim: 'rescue',
    steps: [
      { q: '停车后的第一个动作是？', opts: [
        { t: '开双闪，全车人立刻从右侧下车翻过护栏，到护栏外等待', ok: true,
          c: '所有人都离开了危险区域，即使后车失控也不会伤到人。',
          e: '高速事故死亡最常见原因是「二次碰撞」——停在车道内或站在车旁的人被后车撞。应急车道不是安全区，护栏外才是。' },
        { t: '先拿出手机拍照发朋友圈/保险，再决定下一步', ok: false,
          c: '拍照期间一辆车擦着车头飞过，距离不到半米。',
          e: '取证很重要，但必须在人员安全之后。顺序不能反。' },
        { t: '先在车后备箱找三角牌，找了五分钟', ok: false,
          c: '这五分钟里人一直站在车道边。',
          e: '三角牌要放，但先把人撤出去；不要为了找牌子把人留在危险区。' }
      ]},
      { q: '人员安全后，接下来正确的顺序是？', opts: [
        { t: '来车方向 150 米外放三角牌（雨雾夜间更远）→ 拨打 122/12122 报警救援 → 联系保险 → 拍照取证', ok: true,
          c: '警示到位、救援在途、保险知情，取证在安全位置完成。',
          e: '高速报警电话通常是 122 或当地高速救援 12122。救援到达前不要留在车道内；拍照要在护栏外进行，拍全景与车牌、位置标牌。' },
        { t: '自己换备胎，换完再报警', ok: false,
          c: '换胎过程中车被后车剐蹭，人险些被卷入。',
          e: '高速边换胎风险极高。除非你受过训练且环境绝对安全，否则叫救援是唯一合理选择。' }
      ]}
    ],
    summary: '高速故障顺序：双闪 → 人撤护栏外 → 150 米三角牌 → 报警救援 → 保险 → 安全位置取证。'
  },
  {
    id: 'corner-scrape', icon: '🧱', cat: '事故与避险', title: '被别在墙角 · 已经擦伤了',
    brief: '窄巷里被对面来车逼到墙角，车身侧面已经蹭出一道。对方还在按喇叭催你。',
    anim: 'corner',
    steps: [
      { q: '已经发生刮擦、但车还能动，第一件事是？', opts: [
        { t: '停车熄火，先判断周围空间与损伤位置，再决定能否小角度移出；不要带着擦伤继续磨', ok: true,
          c: '避免二次刮伤，车身停在可控位置，便于取证。',
          e: '「已经擦伤」最怕的是二次损伤——继续移动会让划痕扩大、车漆撕裂。先停下来看清周围空间和接触点，再决定怎么挪。' },
        { t: '被催得心慌，立刻打死方向往外冲', ok: false,
          c: '墙角把车门撕开更大口子，维修费翻倍。',
          e: '慌乱中的大角度转向会让车身与墙的接触从「擦」变成「刮、顶、撕」。' },
        { t: '下车和对方争吵谁的责任', ok: false,
          c: '车还卡在墙角，后方堵了一串，情绪升级。',
          e: '责任认定靠证据，不靠嗓门。先把车移到安全位置、做好取证，再谈责任。' }
      ]},
      { q: '降低损失和后续纠纷，最重要的是？', opts: [
        { t: '多角度拍照（全景、接触点、双方车牌、环境参照物），记录时间地点，必要时报警/报保险', ok: true,
          c: '证据完整，定责顺利，没有扩大损伤。',
          e: '照片要能说明「谁在哪里、怎么接触的」。全景 + 细节 + 参照物缺一不可。轻微刮擦也要先问保险公司再决定是否私了。' },
        { t: '口头说好各修各的，直接走', ok: false,
          c: '对方事后反悔，没有证据，只能自己承担全部维修费。',
          e: '私了也要有书面记录和照片，不能只靠口头。' }
      ]}
    ],
    summary: '墙角已擦伤：停、看、慢慢挪；多角度拍照取证，再谈私了或保险，别在车道里争吵。'
  }
];

const CATS = ['全部', ...new Set(SCENES.map(s => s.cat))];
let curFilter = '全部';
let curScene = null, curStep = 0;
let animTimer = null;

/* ---------------- DOM ---------------- */
const $ = id => document.getElementById(id);
const views = { list: $('view-list'), play: $('view-play'), calc: $('view-calc') };
function show(name) { Object.values(views).forEach(v => v.classList.remove('active')); views[name].classList.add('active'); window.scrollTo(0, 0); }

function renderFilters() {
  $('inc-filters').innerHTML = CATS.map(c => `<button class="inc-filter ${c === curFilter ? 'active' : ''}" data-cat="${c}" type="button">${c}</button>`).join('');
  $('inc-filters').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { curFilter = b.dataset.cat; renderFilters(); renderGrid(); }));
}
function renderGrid() {
  const list = SCENES.filter(s => curFilter === '全部' || s.cat === curFilter);
  $('inc-grid').innerHTML = list.map(s => `<button class="inc-card ${done[s.id] ? 'done' : ''}" data-id="${s.id}" type="button">
    <span class="cat">${s.cat}</span><span class="ic">${s.icon}</span><h3>${s.title}</h3><p>${s.brief}</p></button>`).join('');
  $('inc-grid').querySelectorAll('button').forEach(b => b.addEventListener('click', () => startScene(b.dataset.id)));
  $('inc-progress').textContent = `${Object.keys(done).filter(k => SCENES.some(s => s.id === k)).length} / ${SCENES.length} 已完成`;
}

/* ---------------- 场景流程 ---------------- */
function startScene(id) {
  curScene = SCENES.find(s => s.id === id); curStep = 0;
  $('play-icon').textContent = curScene.icon;
  $('play-title').textContent = curScene.title;
  show('play'); renderStep();
}
function renderStep() {
  const st = curScene.steps[curStep];
  $('play-step').textContent = `第 ${curStep + 1} / ${curScene.steps.length} 步`;
  $('play-situation').textContent = st.q;
  $('play-choices').innerHTML = st.opts.map((o, i) => `<button class="choice" data-i="${i}" type="button"><span class="key">${'ABCD'[i]}</span>${o.t}</button>`).join('');
  $('play-choices').querySelectorAll('button').forEach(b => b.addEventListener('click', () => choose(Number(b.dataset.i))));
  $('play-result').classList.add('hidden');
}
function choose(i) {
  const o = curScene.steps[curStep].opts[i];
  const v = $('result-verdict');
  v.className = 'result-verdict ' + (o.ok ? 'good' : 'bad');
  v.textContent = o.ok ? '✓ 这是正确处置' : '✕ 这样会放大风险';
  $('result-consequence').textContent = '后果：' + o.c;
  $('result-explain').textContent = o.e;
  $('play-result').classList.remove('hidden');
  $('play-result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  startAnim(curScene.anim, o.ok);
  $('result-next').textContent = curStep < curScene.steps.length - 1 ? '下一步 →' : '完成场景';
}
$('result-next').addEventListener('click', () => {
  if (curStep < curScene.steps.length - 1) { curStep++; renderStep(); return; }
  done[curScene.id] = true; saveDone();
  renderGrid(); show('list');
});
$('result-retry').addEventListener('click', () => { renderStep(); });
$('play-back').addEventListener('click', () => { stopAnim(); show('list'); });
$('calc-back').addEventListener('click', () => show('list'));
$('calc-entry').addEventListener('click', () => { calc(); show('calc'); });

/* ---------------- 后果动画 ---------------- */
const cv = $('play-canvas'), cx = cv.getContext('2d');
let animStart = 0, animOk = true, animKind = '';
function stopAnim() { if (animTimer) { cancelAnimationFrame(animTimer); animTimer = null; } }
function startAnim(kind, ok) { stopAnim(); animKind = kind; animOk = ok; animStart = performance.now(); animTimer = requestAnimationFrame(frame); }
function frame(now) {
  drawFrame(animKind, Math.min(1, (now - animStart) / 2600), animOk);
  if (now - animStart < 2600) animTimer = requestAnimationFrame(frame); else animTimer = null;
}
function rr(x, y, w, h, r, fill) { cx.beginPath(); cx.roundRect(x, y, w, h, r); cx.fillStyle = fill; cx.fill(); }
function road(y, h) { cx.fillStyle = '#1b2740'; cx.fillRect(0, y, cv.width, h); cx.setLineDash([26, 20]); cx.strokeStyle = 'rgba(255,255,255,.22)'; cx.lineWidth = 3;
  for (let x = -40; x < cv.width + 40; x += 100) { cx.beginPath(); cx.moveTo(x, y + h / 2); cx.lineTo(x + 55, y + h / 2); cx.stroke(); } cx.setLineDash([]); }
function car(x, y, ang, color, label) {
  cx.save(); cx.translate(x, y); cx.rotate(ang);
  rr(-42, -22, 84, 44, 8, color);
  cx.fillStyle = '#0a101c'; [-28, 28].forEach(dx => { cx.fillRect(dx - 6, -26, 12, 6); cx.fillRect(dx - 6, 20, 12, 6); });
  if (label) { cx.rotate(-ang); cx.fillStyle = '#e8eef7'; cx.font = '13px sans-serif'; cx.textAlign = 'center'; cx.fillText(label, 0, -34); }
  cx.restore();
}
function trail(points, color) { if (points.length < 2) return; cx.beginPath(); cx.moveTo(points[0][0], points[0][1]); points.slice(1).forEach(p => cx.lineTo(p[0], p[1])); cx.strokeStyle = color; cx.lineWidth = 4; cx.setLineDash([9, 7]); cx.stroke(); cx.setLineDash([]); }
function label(x, y, text, color) { cx.fillStyle = color || '#e8eef7'; cx.font = 'bold 18px sans-serif'; cx.fillText(text, x, y); }
function drawFrame(kind, t, ok) {
  cx.clearRect(0, 0, cv.width, cv.height);
  cx.fillStyle = '#0a101c'; cx.fillRect(0, 0, cv.width, cv.height);
  const e = t * t * (3 - 2 * t); // ease
  const good = ok ? '#38d6c6' : '#ff6b72';
  if (kind === 'curve') {
    road(120, 340); cx.fillStyle = 'rgba(80,150,220,.3)'; cx.beginPath(); cx.ellipse(600, 330, 150, 60, 0, 0, 7); cx.fill();
    label(560, 300, '积水', '#7fc3ff');
    const x = 120 + e * 620, y = 310 - Math.sin(e * Math.PI) * (ok ? 20 : 130);
    trail([[120,310],[300,310],[450,300],[x,y]], ok ? '#38d6c6' : '#ff6b72'); car(x, y, ok ? -0.05 : -0.5, '#4fd7c7');
    label(40, 60, ok ? '松油·握稳·等咬地' : '急刹/猛打 → 冲出弯道', good);
  } else if (kind === 'slip-fwd' || kind === 'slip-rwd') {
    road(180, 220);
    const x = 100 + e * 640, y = kind === 'slip-fwd' ? 290 + (ok ? 0 : e * 110) : 290 + (ok ? Math.sin(e * 6) * 12 : e * 130);
    trail([[100,290],[300,290],[500,290],[x,y]], ok ? '#38d6c6' : '#ffb454');
    car(x, y, (ok ? 0 : 0.45) + (kind === 'slip-rwd' && ok ? Math.sin(e * 6) * 0.12 : 0), '#4fd7c7');
    label(40, 80, kind === 'slip-fwd' ? (ok ? '前驱：松油 → 前轮恢复转向' : '推头 → 直冲外侧') : (ok ? '后驱：松油 + 向甩尾方向反打' : '甩尾 → 旋转失控'), good);
  } else if (kind === 'intersection') {
    road(160, 300); cx.fillStyle = '#243656'; rr(520, 160, 110, 150, 6, '#2c4468'); car(575, 260, 0, '#67809f', '齐头车');
    const px = ok ? 575 : 575 - e * 180; car(px, 205, 0, '#4fd7c7', '你');
    if (!ok) { cx.fillStyle = '#ffb454'; cx.beginPath(); cx.arc(500 - e * 150, 300, 16, 0, 7); cx.fill(); label(430 - e * 150, 330, '行人', '#ffb454'); }
    label(40, 80, ok ? '不绕行 → 行人安全通过' : '绕行 → 鬼探头碰撞', good);
  } else if (kind === 'curb') {
    road(200, 260); cx.fillStyle = '#4a5668'; cx.fillRect(0, 200, cv.width, 24);
    label(40, 170, '台阶 / 马路牙子', '#9db1ca');
    const x = 140 + e * 480, y = ok ? 300 - e * 70 : 300; car(x, y, ok ? -0.25 : 0, '#4fd7c7');
    label(40, 80, ok ? '找坡道 / 斜向慢上' : '正面快冲 → 鼓包刮底', good);
  } else if (kind === 'reverse') {
    road(150, 320); cx.fillStyle = '#3a475c'; cx.fillRect(740, 260, 16, 210); label(752, 250, '墙角', '#9db1ca');
    const y = 370 - e * (ok ? 40 : 130); car(520, y, Math.PI + (ok ? 0.05 : 0.6), '#4fd7c7', '倒车');
    trail([[520,370],[520,350],[520,y]], ok ? '#38d6c6' : '#ff6b72');
    label(40, 80, ok ? '回头看 + 多镜观察，车头留空间' : '只看影像 → 车角蹭墙', good);
  } else if (kind === 'narrow') {
    road(170, 300); cx.fillStyle = '#243656'; rr(100, 190, 150, 60, 6, '#67809f'); rr(700, 190, 150, 60, 6, '#67809f');
    cx.strokeStyle = '#38d6c6'; cx.lineWidth = 3; cx.strokeRect(370, 190, 190, 240);
    cx.fillStyle = 'rgba(255,180,84,.25)'; cx.fillRect(560, 170, 30, 280); label(566, 150, '非机动车道', '#ffb454');
    const x = ok ? 465 : 430 + e * 260, y = ok ? 310 - e * 60 : 290; car(x, y, ok ? 0.15 : 0.9, '#4fd7c7');
    label(40, 80, ok ? '先观察左侧来车 → 多把小角度倒入' : '借道/一把打死 → 卡住或刮蹭', good);
  } else if (kind === 'blowout-front' || kind === 'blowout-rear') {
    road(170, 260);
    const front = kind === 'blowout-front';
    const x = 100 + e * 500, y = front ? 300 : 300 + (ok ? Math.sin(e * 8) * 8 : e * 140);
    const ang = front ? (ok ? 0 : 0.55) : (ok ? Math.sin(e * 8) * 0.08 : e * 1.1);
    trail([[100,300],[300,300],[x,y]], ok ? '#38d6c6' : '#ff6b72'); car(x, y, ang, '#4fd7c7');
    if (!ok) { cx.fillStyle = '#ffb454'; for (let i = 0; i < 8; i++) { const a = i * 0.8; cx.beginPath(); cx.arc(x + Math.cos(a) * (30 + e * 60), y + Math.sin(a) * (20 + e * 40), 4, 0, 7); cx.fill(); } }
    label(40, 80, front ? (ok ? '前轮：握死方向 + 松油，不急刹' : '急刹 → 车头跑偏旋转') : (ok ? '后轮：松油 + 小幅修方向' : '急刹 → 甩尾旋转'), good);
  } else if (kind === 'rearend') {
    road(140, 300); rr(700 - e * 120, 180, 110, 55, 6, '#67809f'); car(520 + e * 260, 270, 0, '#4fd7c7', '你');
    if (!ok && e > 0.6) { cx.fillStyle = '#ff6b72'; cx.beginPath(); cx.arc(770, 250, (e - 0.6) * 90, 0, 7); cx.fill(); }
    label(40, 80, ok ? '踩死刹车 + 双闪 + 乘员抱头贴背' : '急打方向 → 侧面碰撞/旋转', good);
  } else if (kind === 'rescue') {
    road(140, 300); cx.fillStyle = '#26364e'; cx.fillRect(0, 380, cv.width, 60);
    car(560, 290, 0, '#4fd7c7', '故障车');
    const px = ok ? 840 : 600; cx.fillStyle = '#ffb454'; cx.beginPath(); cx.arc(px, 330, 12, 0, 7); cx.fill(); label(px - 24, 365, ok ? '人' : '', '#ffb454');
    if (ok) { cx.fillStyle = '#ff6b72'; cx.beginPath(); cx.moveTo(200, 250); cx.lineTo(200, 320); cx.lineTo(170, 300); cx.lineTo(230, 300); cx.fill(); label(150, 240, '150米', '#ff6b72'); }
    label(40, 80, ok ? '双闪 → 人撤护栏外 → 三角牌 → 报警' : '人留车道边 → 二次碰撞风险', good);
  } else if (kind === 'corner') {
    cx.fillStyle = '#3a475c'; cx.fillRect(700, 100, 40, 400); label(712, 90, '墙角', '#9db1ca');
    road(180, 280);
    const x = ok ? 560 : 560 + e * 150, y = 300; car(x, y, ok ? 0 : 0.35 + e * 0.4, '#4fd7c7');
    trail([[400,300],[500,300],[x,y]], ok ? '#38d6c6' : '#ff6b72');
    label(40, 80, ok ? '停下看清 → 小角度挪 → 多角度拍照' : '猛打方向 → 划痕扩大/撕裂', good);
  }
}

/* ---------------- 保险 / 自费计算器 ---------------- */
const C = ['repair','liability','deductible','premium','rise','years','claims','pain'];
function calc() {
  const v = {};
  C.forEach(k => { const el = $('c-' + k); v[k] = Number(el.value); $('v-' + k).textContent = el.value; el.oninput = () => { $('v-' + k).textContent = el.value; calc(); }; });
  const selfShare = v.repair * (1 - v.liability / 100);
  const outOfPocket = selfShare;
  const premiumLoss = v.premium * (v.rise / 100) * v.years * (1 + v.claims * 0.12);
  const insuredCost = Math.min(v.deductible, selfShare) + premiumLoss;
  const painCost = outOfPocket * (1 + v.pain / 100);
  const threshold = v.deductible + premiumLoss;
  const report = painCost > insuredCost;
  const css = report ? '' : 'warn';
  $('calc-output').innerHTML = `<h3>教学估算结果</h3>
    <div class="verdict ${css}">${report ? '建议报保险' : '建议自费'}</div>
    <p style="color:#9db1ca;font-size:13px;line-height:1.7">${report
      ? `自费的心理成本约 <b>${Math.round(painCost)}</b> 元，高于报保险的实际成本约 <b>${Math.round(insuredCost)}</b> 元。`
      : `本次自费约 <b>${Math.round(outOfPocket)}</b> 元，低于报保险带来的长期保费成本约 <b>${Math.round(insuredCost)}</b> 元。`}</p>
    <table class="calc-table">
      <tr><td>自身承担维修费（扣除对方责任）</td><td>${Math.round(selfShare)} 元</td></tr>
      <tr><td>不报保险：现在掏的钱</td><td>${Math.round(outOfPocket)} 元</td></tr>
      <tr><td>报保险：免赔/自付</td><td>${Math.min(v.deductible, Math.round(selfShare))} 元</td></tr>
      <tr><td>报保险：未来 ${v.years} 年多交保费（估算）</td><td>${Math.round(premiumLoss)} 元</td></tr>
      <tr><td>报保险：合计成本</td><td>${Math.round(insuredCost)} 元</td></tr>
      <tr><td>临界维修费（自费=报保险）</td><td>${Math.round(threshold)} 元</td></tr>
    </table>
    <p class="calc-note">这是教学用简化模型：假设涨幅在未来几年线性持续、忽略折扣变化与不同险种差异。真实决策请查你的保单条款、咨询保险公司，并考虑时间成本与出险记录影响。涉及人员受伤、第三方责任或酒驾等情形，不要自行私了。</p>`;
}

renderFilters(); renderGrid(); calc();
})();
