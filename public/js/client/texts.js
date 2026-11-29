/* Every visible word, per skin. Entries are [west, neon] pairs (a plain string is shared by both).
 * T(key, vars) picks the current skin's wording; M(n) formats money in the skin's currency. */
(function () {
  'use strict';

  const WEST_HELP = `<ol>
    <li><b>东家</b>：运行游戏程序（或 <code>npm start</code>），在驿站里开一张新桌。</li>
    <li><b>同一局域网的牌友</b>：用浏览器打开东家显示的地址，或在客户端输入 <code>东家IP:7777</code> 连接。</li>
    <li><b>远方的牌友</b>：把服务器架到云主机上（<code>node server/server.js</code>），或在路由器上转发 7777 端口。</li>
    <li>空位由镇上的 AI 赌徒补上；真人中途入座，会在下一手顶替 AI。</li></ol>`;
  const NEON_HELP = `<ol>
    <li><b>主机</b>：运行游戏程序（或 <code>npm start</code>），在联网大厅创建房间。</li>
    <li><b>局域网节点</b>：浏览器打开主机显示的地址，或在客户端输入 <code>主机IP:7777</code> 接入。</li>
    <li><b>外网节点</b>：将服务器部署到云主机（<code>node server/server.js</code>），或在路由器上转发 7777 端口。</li>
    <li>空位由 AI 牌手补位；真人中途接入，会在下一手替换 AI。</li></ol>`;

  const WEST_RULES = `
    <p><b>目标：</b>用自己的 2 张底牌与桌上的 5 张公共牌，凑出最好的 5 张牌；或者让其他人统统弃牌，赢下底池。</p>
    <p><b>流程：</b>庄家按钮左手边两位先下<em>小盲</em>与<em>大盲</em> → 每人发 2 张底牌 → <em>翻牌前</em>下注 → 发 3 张<em>翻牌</em> → 下注 → 第 4 张<em>转牌</em> → 下注 → 第 5 张<em>河牌</em> → 下注 → <em>摊牌</em>比大小。</p>
    <p><b>行动：</b>弃牌、过牌（无人下注时）、跟注、下注 / 加注、梭哈（全下）。最小加注额为上一次加注的增量（至少一个大盲）。不足最小加注额的梭哈，不会重新开放已行动者的加注权。</p>
    <p><b>边池：</b>有人梭哈而筹码不足时，多出来的部分另成边池，梭哈的人只能赢走自己参与的那份。平局平分，零头归按钮左手边最近的赢家。</p>
    <p><b>单挑：</b>只剩两人时，按钮位下小盲、翻牌前先行动，翻牌后后行动。</p>
    <p class="hint">酒馆里的银元都是免费领取的虚拟积分，仅供娱乐，不具有任何现实价值。</p>`;
  const NEON_RULES = `
    <p><b>OBJECTIVE //</b> 用 2 张手牌与 5 张公共牌组合出最强的 5 张牌，或迫使其他玩家全部弃牌，赢得底池。</p>
    <p><b>SEQUENCE //</b> 按钮左侧两位下<em>小盲</em>与<em>大盲</em> → 每人 2 张手牌 → <em>翻牌前</em>下注 → 3 张<em>翻牌</em> → 下注 → 第 4 张<em>转牌</em> → 下注 → 第 5 张<em>河牌</em> → 下注 → <em>摊牌</em>比对。</p>
    <p><b>ACTIONS //</b> 弃牌、过牌（无人下注时）、跟注、下注 / 加注、全下。最小加注额为上一次加注的增量（至少 1 BB）。不足最小加注额的全下不会重新开放已行动玩家的加注权。</p>
    <p><b>SIDE POTS //</b> 有人全下且筹码不足时，超出部分形成边池，全下玩家只能赢得自己参与的部分。平局平分，零头归按钮左侧最近的赢家。</p>
    <p><b>HEADS-UP //</b> 两人对局时按钮位下小盲，翻牌前先行动，翻牌后后行动。</p>
    <p class="hint">所有信用点均为免费领取的虚拟积分，仅供娱乐，不具有任何现实价值。</p>`;

  const P = {
    // ---------- meta / brand ----------
    'doc.title': ["德州酒馆 · Hold'em Saloon", "霓虹德州 · NEON HOLD'EM"],
    'brand.title': ['德州酒馆', '霓虹德州'],
    'brand.sub': ["HOLD'EM SALOON · EST. 1899", "NEON HOLD'EM // SECTOR-7"],
    'unit': ['银元', '信用点'],
    'disclaimer': ['酒馆里流通的银元，都是免费领取的虚拟积分，仅供娱乐，不可兑换，不涉及任何真实货币。',
      '所有信用点均为免费领取的虚拟积分，仅供娱乐，不可兑换，不涉及任何真实货币。'],

    // ---------- main menu ----------
    'menu.single': ['独闯牌局', '单机模拟'],
    'menu.single.sub': ['与镇上形形色色的赌徒过招', 'SOLO SIM // 对战风格各异的 AI 牌手'],
    'menu.hotseat': ['围炉夜赌', '本地分屏'],
    'menu.hotseat.sub': ['几位好友同坐一桌，轮流出手，空位 AI 补上', 'LOCAL LINK // 同屏轮流操作，AI 补位'],
    'menu.online': ['驿站集结', '联网对局'],
    'menu.online.sub': ['局域网或远方的牌友，空位由老赌棍补上', 'NETPLAY // 局域网 / 在线房间，AI 补位'],
    'menu.settings': ['行囊 · 荷官', '系统设置'],
    'menu.rules': ['赌桌规矩', '规则协议'],
    'skin.pick': ['换一身行头', '界面风格 // SKIN'],
    'skin.west': '西部荒野', 'skin.west.en': 'WILD WEST',
    'skin.neon': '赛博霓虹', 'skin.neon.en': 'NEON DISTRICT',
    'pf.head': ['悬 赏', 'ID // CITIZEN'],
    'pf.balance': ['赏金', '余额'],
    'pf.avatarTitle': ['更换画像', '更换头像'],
    'pf.nameTitle': ['点击修改名号', '点击修改代号'],
    'pf.stats': ['已赌 {hands} 手 · 赢 {wins} 手 · 最大一池 {big}', 'HANDS {hands} · WINS {wins} · MAX {big}'],
    'pf.claim': ['领取银元<small>+{amt}</small>', '领取信用点<small>+{amt}</small>'],
    'menu.dealer': ['今晚的荷官', '当值荷官 // DEALER'],
    'menu.dealer.change': ['更换', '切换'],

    // ---------- lobby ----------
    'lobby.title': ['驿站 · 联机大厅', '联网大厅 // NETPLAY'],
    'lobby.back': ['← 回酒馆', '← 主菜单'],
    'lobby.addr': ['驿站地址', '服务器地址'],
    'lobby.addrPh': '例如 192.168.1.5:7777',
    'lobby.connect': ['连接', '接入'],
    'conn.off': ['未连接', 'OFFLINE'], 'conn.ing': ['连接中…', 'CONNECTING…'], 'conn.on': ['已连接', 'ONLINE'], 'conn.re': ['重连中…', 'RELINK…'],
    'lobby.rooms': ['牌桌一览', '房间列表'],
    'lobby.refresh': '刷新',
    'lobby.create': ['＋ 开新桌', '＋ 创建房间'],
    'lobby.connecting': ['正在连接…', 'CONNECTING…'],
    'lobby.noConn': ['还没连上驿站', '未连接到服务器'],
    'lobby.empty': ['还没人开桌，你来开第一张吧！', '暂无房间 // 创建一个吧'],
    'lobby.help.title': ['如何联机', '联机说明'],
    'lobby.help': [WEST_HELP, NEON_HELP],
    'lobby.shareHttp': ['本机驿站已开张 · {hint}；或在客户端输入地址 <b>{addr}</b>', '本机服务器在线 · {hint}；或在客户端输入 <b>{addr}</b>'],
    'lobby.shareFile': ['当前为本地文件模式。联机需要先运行服务器（运行游戏程序或 <code>npm start</code>），再输入驿站地址连接。',
      '当前为本地文件模式。联机需先运行服务器（运行游戏程序或 <code>npm start</code>），再输入地址接入。'],
    'share.lan': ['同一局域网的牌友可以用浏览器打开 <b>{urls}</b> 加入', '局域网内可用浏览器打开 <b>{urls}</b> 接入'],
    'share.or': [' 或 ', ' / '],
    'room.meta': ['盲注 {sb}/{bb} · {seats} 人桌 · AI {diff}', 'BLINDS {sb}/{bb} · {seats} SEATS · AI {diff}'],
    'room.humans': ['真人 {n}/{seats}', 'HUMAN {n}/{seats}'],
    'room.playing': ['开局中 · 第 {n} 手', 'LIVE · #{n}'],
    'room.waiting': ['等人开局', 'STANDBY'],
    'room.full': '已满', 'room.join': ['入座', '加入'],

    // ---------- shared option labels ----------
    'diff.easy': ['简单', 'LV1 简单'], 'diff.normal': ['普通', 'LV2 普通'], 'diff.hard': ['困难', 'LV3 困难'],
    'spd.fast': '快', 'spd.normal': '标准', 'spd.slow': '慢',
    'n.seats': '{n}人',
    'opt.on': '开启', 'opt.off': '关闭',

    // ---------- game top bar & menu ----------
    'tb.menu': '菜单', 'tb.money': ['你的银元（离桌后结算）', '你的信用点（离桌后结算）'], 'tb.stack': '桌上',
    'tb.claim': ['免费领取银元', '免费领取信用点'], 'tb.log': ['牌局账本', '对局日志'], 'tb.sound': '音效', 'tb.music': '音乐', 'tb.full': '全屏',
    'game.blinds': ['盲注 {sb}/{bb}', 'BLINDS {sb}/{bb}'],
    'game.hand': ['第 {n} 手', 'HAND #{n}'],
    'title.single': ['红石镇酒馆', 'SIM-01 模拟牌桌'],
    'title.hotseat': ['围炉夜赌', 'LOCAL LINK 分屏桌'],
    'gm.rebuy': ['补充筹码', '充值筹码'], 'gm.sitout': ['离座 / 回座', '挂起 / 恢复'], 'gm.dealer': ['更换荷官', '切换荷官'],
    'gm.settings': ['行囊 · 设置', '系统设置'], 'gm.rules': ['赌桌规矩', '规则协议'], 'gm.leave': ['离开牌桌', '断开并离桌'],

    // ---------- table ----------
    'pot.label': ['底池', 'POT'],
    'pot.main': ['主池', 'MAIN'], 'pot.side': ['边池{k}', 'SIDE-{k}'],
    'seat.empty': ['空位', 'EMPTY'], 'seat.allin': ['梭哈', 'ALL-IN'], 'seat.sitout': ['离座', 'OFFLINE'], 'seat.away': ['托管', 'AUTO'],
    'seat.human': ['真人牌友', '真人玩家'], 'seat.ai': ['AI · {style}', 'AI // {style}'],
    'style.rock': ['老顽固（紧弱）', 'ROCK // 紧弱'], 'style.tag': ['稳健枪手（紧凶）', 'TAG // 紧凶'], 'style.lag': ['亡命徒（松凶）', 'LAG // 松凶'],
    'style.station': ['跟注老汉（跟注站）', 'STATION // 跟注站'], 'style.maniac': ['疯牛（疯子型）', 'MANIAC // 疯子型'],
    'style.novice': ['新来的（新手）', 'ROOKIE // 新手'], 'style.pro': ['职业赌徒（高手）', 'PRO // 职业高手'],
    'tag.fold': ['弃牌', 'FOLD'], 'tag.check': ['过牌', 'CHECK'], 'tag.call': ['跟注', 'CALL'], 'tag.bet': ['下注', 'BET'],
    'tag.raise': ['加注', 'RAISE'], 'tag.allin': ['梭哈', 'ALL-IN'], 'tag.sb': ['小盲', 'SB'], 'tag.bb': ['大盲', 'BB'],
    'btn.fold': ['弃牌', '弃牌<small>FOLD</small>'],
    'btn.check': ['过牌', '过牌<small>CHECK</small>'],
    'btn.call': ['跟注 {amt}', '跟注<small>CALL {amt}</small>'],
    'btn.callAllin': ['梭哈 {amt}', '全下<small>ALL-IN {amt}</small>'],
    'btn.bet': ['下注 {amt}', '下注<small>BET {amt}</small>'],
    'btn.raise': ['加注到 {amt}', '加注<small>RAISE TO {amt}</small>'],
    'btn.allin': ['梭哈 {amt}', '全下<small>ALL-IN {amt}</small>'],
    'pre.x3': ['3倍', '3X'], 'pre.third': ['⅓池', '⅓ POT'], 'pre.half': ['½池', '½ POT'], 'pre.3q': ['¾池', '¾ POT'],
    'pre.pot': ['满池', 'POT'], 'pre.allin': ['梭哈', 'MAX'],
    'pa.cf': ['自动过牌/弃牌', 'AUTO // 过牌或弃牌'], 'pa.call': ['自动跟注', 'AUTO // 跟注'],
    'chat.ph': ['写两句…（回车发送）', '> 输入消息…（回车发送）'],
    'pass.title': ['轮到 {name} 出手', '{name} // YOUR TURN'],
    'pass.sub': ['其他牌友请把脸转过去', '其他玩家请回避屏幕'],
    'pass.btn': ['我是 {name}，看牌', '身份确认：{name}'],
    'fh.title': ['{name} 的底牌', '{name} // 手牌'],
    'eq': ['胜率约 {p}%（对 {n} 人随机牌）', 'WIN ≈ {p}% // vs {n}'],
    'hl.pair': ['口袋对 {r}', '口袋对 {r}'], 'hl.suited': '同花', 'hl.off': '杂色', 'hl.top': ['起手牌前 {p}%', 'TOP {p}%'],
    'st.preflop': ['翻牌前', 'PRE-FLOP'], 'st.flop': ['翻牌', 'FLOP'], 'st.turn': ['转牌', 'TURN'], 'st.river': ['河牌', 'RIVER'],
    'ban.win': ['{name} 赢得 {amt}', '{name} +{amt}'],
    'ban.split': ['{names} 平分底池', '平分底池 // {names}'],
    'ban.fold': ['其他人都弃牌了', '对手全部弃牌 // NO CONTEST'],
    'names.sep': ['、', ' & '],
    'wait.players': ['真人牌友 {n} / {seats}，空位将由 AI 赌徒补上', '真人玩家 {n} / {seats} // 空位 AI 补位'],
    'wait.start': ['开局', '启动对局'], 'wait.host': ['等待东家开局…', '等待主机启动对局…'], 'wait.offline': '（离线）',

    // ---------- log ----------
    'log.hand': ['❦ 第 {n} 手 · 盲注 {sb}/{bb}', '> HAND #{n} // BLINDS {sb}/{bb}'],
    'log.fold': ['{name} 弃牌', '[{name}] FOLD'],
    'log.check': ['{name} 过牌', '[{name}] CHECK'],
    'log.call': ['{name} 跟注 {amt}', '[{name}] CALL {amt}'],
    'log.bet': ['{name} 下注 {amt}', '[{name}] BET {amt}'],
    'log.raise': ['{name} 加注到 {amt}', '[{name}] RAISE → {amt}'],
    'log.allin': ['{name} 梭哈 {amt}！', '[{name}] ALL-IN {amt}'],
    'log.board': ['{street}：{cards}', '> {street}: {cards}'],
    'log.show': ['{name} 亮牌 {cards} · {hand}', '[{name}] SHOW {cards} // {hand}'],
    'log.win': ['{name} 赢得{pot} {amt}{hand}', '[{name}] +{amt}{pot}{hand}'],
    'log.winPot': ['{p}', ' ({p})'],
    'log.chat': ['{from}：{text}', '<{from}> {text}'],
    'n.join': ['{who} 推门走进了酒馆', '{who} 已接入'],
    'n.joinNext': ['{who} 将在下一手入座', '{who} 排队中，下一手接入'],
    'n.leave': ['{who} 起身离开了牌桌', '{who} 已断开'],
    'n.botIn': ['{who} 拉开椅子坐了下来', 'AI 节点 {who} 已补位'],
    'n.bust': ['{who} 输光离场，{next} 接过了座位', '{who} 筹码归零下线，{next} 补位'],
    'n.rebuy': ['{who} 又掏出了 {amount}', '{who} 充值 {amount}'],
    'n.seat': ['{who} 在 {seat} 号位落座', '{who} 接入 {seat} 号位'],

    // ---------- dialogs ----------
    'felt.title': ["HOLD'EM SALOON", "NEON // HOLD'EM"],
    'emotes': ['敬你一杯|哈哈哈|好牌！|见鬼！|容我想想|发财咯|好运气|再来！', 'GG|LOL|NICE|WTF?!|...|$$$|LUCKY|REMATCH'],
    'm.close': '关闭',
    'dlg.ok': ['好', '确认'], 'dlg.cancel': ['算了', '取消'],
    'av.title': ['挑一张画像', '选择头像'], 'av.upload': '上传',
    'set.title': ['行囊 · 设置', '系统设置 // SYSTEM'],
    'set.tab.dealer': '荷官', 'set.tab.look': ['外观', '显示'], 'set.tab.sound': ['声音', '音频'], 'set.tab.help': '辅助',
    'set.upload': '上传自定义荷官', 'set.uploadHint': '推荐透明背景 PNG（半身像）',
    'set.customBio': ['你亲自请来的专属荷官。', '你上传的专属荷官。'],
    'set.customName': ['给你的荷官起个名字', '为荷官设定代号'], 'set.customDef': ['神秘荷官', 'MYSTERY'],
    'set.fourColor': '四色牌面', 'set.fourColorOn': '开启（♦蓝 ♣绿）',
    'set.fx': '动画速度', 'set.sound': '音效', 'set.music': '背景音乐', 'set.vol': '音效音量', 'set.mvol': '音乐音量',
    'set.equity': '胜率提示', 'set.equityOn': '显示（蒙特卡洛估算）',
    'set.keys': '快捷键：F 弃牌 · C/空格 过牌或跟注 · R/回车 加注 · ↑↓ 调整加注额 · 鼠标滚轮调整滑条',
    'set.skinNote': ['想换一身行头？回到主菜单右上角挑选风格。', '切换界面风格：主菜单右上角 // SKIN。'],
    'rules.title': ['赌桌规矩', '规则协议 // PROTOCOL'],
    'rules.body': [WEST_RULES, NEON_RULES],
    'rank.0': '皇家同花顺', 'rank.1': '同花顺', 'rank.2': '四条', 'rank.3': '葫芦', 'rank.4': '同花',
    'rank.5': '顺子', 'rank.6': '三条', 'rank.7': '两对', 'rank.8': '一对', 'rank.9': '高牌',
    'rank.d0': '同花色的 A K Q J 10', 'rank.d1': '同花色的五张连续牌', 'rank.d2': '四张相同点数', 'rank.d3': '三条 + 一对',
    'rank.d4': '五张同花色', 'rank.d5': '五张连续点数（A2345 最小）', 'rank.d6': '三张相同点数', 'rank.d7': '两个对子',
    'rank.d8': '一个对子', 'rank.d9': '以上都不是，比最大单张',
    'f.seats': '座位数', 'f.blinds': '盲注', 'f.buy': '买入', 'f.diff': ['AI 难度', 'AI 等级'], 'f.speed': '出牌节奏', 'f.dealer': '荷官',
    'ss.title': ['独闯牌局', '单机模拟 // SOLO SIM'],
    'ss.bb': ['（{n} 个大盲）', '（{n} BB）'], 'ss.short': ['银元不够', '余额不足'], 'ss.balance': ['当前银元：', '当前余额：'],
    'ss.go': ['拉开椅子坐下', '接入牌局'], 'ss.changeDealer': ['更换荷官', '切换荷官'],
    'ss.needClaim': ['银元不够（需要 {need}）。要免费领取 {amt} 吗？', '余额不足（需要 {need}）。是否免费领取 {amt}？'],
    'hs.title': ['围炉夜赌', '本地分屏 // LOCAL LINK'],
    'hs.hint': ['几位牌友在同一台机器上轮流出手，轮到谁时会先遮住屏幕，保护各自的底牌。空位由 AI 补上。筹码是本局免费发的，不花银元。',
      '多名玩家在同一设备上轮流操作，轮到谁时会出现遮挡页，保护各自手牌。空位由 AI 补位。筹码为本局免费筹码，不消耗信用点。'],
    'hs.humans': ['真人牌友', '真人玩家'], 'hs.seats': '总座位', 'hs.stack': ['每人起始筹码：100 个大盲', '每人初始筹码：100 BB'],
    'hs.go': ['开局', '启动'], 'hs.player': ['牌友{n}', '玩家{n}'],
    'bust.title': ['{name} 输了个精光', '{name} // 筹码归零'],
    'bust.free': ['本地对战的筹码随便补。', '本地对战筹码免费补充。'],
    'bust.paid': ['补充的筹码将从你的银元里扣（当前 <b class="pf-bankroll"></b>）。', '补充筹码将从你的信用点中扣除（当前 <b class="pf-bankroll"></b>）。'],
    'bust.amount': '补充', 'bust.claim': ['免费领取银元', '免费领取信用点'], 'bust.sitout': ['先歇会儿', '暂时挂起'], 'bust.rebuy': ['补充筹码', '充值筹码'],
    'join.title': ['入座 · {name}', '加入 // {name}'], 'join.pw': ['暗号', '房间密码'], 'join.buy': '买入',
    'join.claim': ['领取银元', '领取信用点'], 'join.go': ['入座', '接入'],
    'cr.title': ['开一张新桌', '创建房间'], 'cr.name': ['桌名', '房间名'], 'cr.defName': ['{name} 的牌桌', '{name} 的房间'],
    'cr.diff': ['AI 补位难度', 'AI 补位等级'], 'cr.speed': '节奏', 'cr.turn': '思考时间', 'cr.unlimited': '不限', 'cr.sec': ['{n}秒', '{n}s'],
    'cr.pw': ['暗号（可选）', '密码（可选）'], 'cr.pwPh': ['留空则谁都能进', '留空则公开'], 'cr.buy': '我的买入', 'cr.go': ['开桌并入座', '创建并接入'],
    'leave.confirm': ['确定要离开牌桌吗？这一手若还没打完会自动弃牌，剩下的筹码换回银元。', '确定断开并离桌吗？未完成的手牌将自动弃牌，剩余筹码返还为信用点。'],

    // ---------- toasts / errors ----------
    't.claimed': ['已领取 {amt}（虚拟积分，仅供娱乐）', '已到账 {amt}（虚拟积分，仅供娱乐）'],
    't.returned': ['上次没结算的 {amt} 已退回你的钱袋', '上次未结算的 {amt} 已返还'],
    't.rebuy': ['补充了 {amt} 筹码', '充值 {amt} 筹码'],
    't.cashout': ['离桌结算：{amt} 已换回银元', '离桌结算：{amt} 已返还'],
    't.noMoney': ['银元不够，先去领一些吧', '余额不足，请先领取'],
    't.maxBuy': ['筹码已达买入上限', '筹码已达上限'],
    't.back': ['回到座位了，下一手开始参与', '已恢复，下一手开始参与'],
    't.sitout': ['下一手开始离座歇息', '下一手开始挂起'],
    't.needConn': ['先连上驿站再说', '请先连接服务器'],
    't.disc': ['与驿站失去联络，正在重连…', '连接中断，正在重连…'],
    't.reconn': ['重新连上了', '已重新连接'],
    't.left': ['已离开牌桌', '已断开房间'],
    'err.full': ['这张桌已经坐满了', '房间已满'], 'err.password': ['暗号不对', '密码错误'], 'err.noRoom': ['这张桌已经散了', '房间不存在'],
    'err.noSeat': ['没有空位了', '没有可用座位'], 'err.timeout': '连接超时', 'err.unreachable': ['联系不上驿站', '无法连接到服务器'],
    'err.generic': ['出了点岔子', '发生错误'],
  };

  const DICT = { west: {}, neon: {} };
  for (const [k, v] of Object.entries(P)) {
    DICT.west[k] = Array.isArray(v) ? v[0] : v;
    DICT.neon[k] = Array.isArray(v) ? v[1] : v;
  }

  function T(key, vars) {
    const d = DICT[Skins.skin()] || DICT.west;
    let s = d[key];
    if (s == null) s = DICT.west[key];
    if (s == null) return key;
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  }

  /** money in the current skin's currency */
  function M(n) {
    const v = U.fmt(n);
    return Skins.skin() === 'neon' ? '◈' + v : '$' + v;
  }

  const CAT_EN = ['HIGH CARD', 'ONE PAIR', 'TWO PAIR', 'THREE OF A KIND', 'STRAIGHT', 'FLUSH', 'FULL HOUSE', 'FOUR OF A KIND', 'STRAIGHT FLUSH'];
  /** hand description from an evaluator score, worded for the skin */
  function handName(score) {
    const C = PokerCards;
    const cn = C.handName(score);
    if (Skins.skin() !== 'neon') return cn;
    const cat = C.categoryOf(score);
    const en = cat === 8 && cn === '皇家同花顺' ? 'ROYAL FLUSH' : CAT_EN[cat];
    return `${cn} · ${en}`;
  }
  const RANK_EN = ['ROYAL FLUSH', 'STRAIGHT FLUSH', 'FOUR OF A KIND', 'FULL HOUSE', 'FLUSH', 'STRAIGHT', 'THREE OF A KIND', 'TWO PAIR', 'ONE PAIR', 'HIGH CARD'];

  /** Fill [data-t] (innerHTML), [data-t-title] and [data-t-ph] attributes under root. */
  function applyTexts(root) {
    (root || document).querySelectorAll('[data-t]').forEach((e) => { e.innerHTML = T(e.dataset.t); });
    (root || document).querySelectorAll('[data-t-title]').forEach((e) => { e.title = T(e.dataset.tTitle); });
    (root || document).querySelectorAll('[data-t-ph]').forEach((e) => { e.placeholder = T(e.dataset.tPh); });
  }

  window.TX = { T, M, handName, applyTexts, RANK_EN, DICT };
  window.T = T;
})();
