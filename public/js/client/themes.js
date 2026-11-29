/* The two complete skins: Wild West saloon and Neon cyberpunk casino.
 * Each skin owns its art (backgrounds, avatars, dealers, card backs, emblem) – nothing is shared between them.
 * Players and AI personas use neutral avatar slots a0..a11 that every skin draws with its own portrait. */
(function () {
  'use strict';

  const AVATAR_FILES = {
    west: ['outlaw', 'sheriff', 'gambler', 'cowgirl', 'widow', 'prospector', 'bounty', 'doc', 'baron', 'singer', 'kid', 'gunslinger'],
    neon: ['merc', 'enforcer', 'corpo', 'netrunner', 'femme', 'scavenger', 'ronin', 'ripper', 'tycoon', 'idol', 'punk', 'droid'],
  };

  const DEALERS = {
    west: [
      {
        id: 'rose', name: '罗斯 Rose', img: 'assets/dealers/rose.webp',
        bio: '边境小镇手最快的发牌人，笑容背后从不出错。',
        lines: {
          welcome: ['欢迎来到酒馆，先生们、女士们，请就座。', '今晚的牌桌，由我为各位发牌。', '把枪留在门口，把运气带上桌。'],
          newHand: ['新的一手，请下盲注。', '牌洗好了，愿好运与你同行。', '下一局开始了，诸位。'],
          flop: ['翻牌。', '来看看翻牌——'], turn: ['转牌。', '第四张，转牌。'], river: ['最后一张，河牌。'],
          allin: ['梭哈！这下有意思了。', '全部家当都推上来了！'],
          bigPot: ['这池子越来越烫手了。'],
          win: ['恭喜 {name}，赢下 {amount}。', '{name} 收下这一池，{amount}。'],
          split: ['平分底池，诸位握手言和。'],
          showdown: ['亮牌吧，先生们。'],
        },
      },
      {
        id: 'silas', name: '塞拉斯 Silas', img: 'assets/dealers/silas.webp',
        bio: '在大河赌船上发了四十年牌的老荷官，什么老千都见过。',
        lines: {
          welcome: ['老规矩，先放盲注，再谈运气。', '坐吧，年轻人，牌可不等人。'],
          newHand: ['下一手，诸位。', '盲注就位。', '洗牌完毕，开始吧。'],
          flop: ['翻牌，三张。'], turn: ['转牌。'], river: ['河牌，最后的机会。'],
          allin: ['梭哈——我见过太多人在这一刻改了命。', '有胆量。'],
          bigPot: ['这池子，够买一匹好马了。'],
          win: ['{name} 拿下了，{amount}。', '池子归 {name}，{amount}。'],
          split: ['平分，公道得很。'],
          showdown: ['把牌亮出来吧。'],
        },
      },
      {
        id: 'jackson', name: '杰克逊 Jackson', img: 'assets/dealers/jackson.webp',
        bio: '热情洋溢的年轻荷官，酒馆里人缘最好的家伙。',
        lines: {
          welcome: ['嘿！欢迎光临，今晚运气站在咱们这边！', '坐稳了伙计们，好戏开场！'],
          newHand: ['来吧，新一手！', '盲注放好，发牌咯！', '好运正在路上！'],
          flop: ['翻牌来了！'], turn: ['转牌！'], river: ['河牌！见分晓！'],
          allin: ['哇哦，梭哈！', '全部押上，够种！'],
          bigPot: ['瞧瞧这底池，我手心都冒汗了！'],
          win: ['漂亮！{name} 赢走 {amount}！', '{name} 大获全胜，{amount}！'],
          split: ['平局！见者有份！'],
          showdown: ['亮牌时间到！'],
        },
      },
    ],
    neon: [
      {
        id: 'nova', name: '诺娃 Nova', img: 'assets/dealers/nova.webp',
        bio: '顶层赌场的王牌荷官，义眼能读出你的心跳。',
        lines: {
          welcome: ['连接已建立，欢迎来到顶层牌局。', '系统就绪。祝你好运，客人。'],
          newHand: ['新一局，数据已重置。', '洗牌算法完成，请下盲注。', '开局。'],
          flop: ['翻牌，三组数据。'], turn: ['转牌。'], river: ['河牌，最终变量。'],
          allin: ['全下。你的心率上升了哦。', '全部筹码已锁定。'],
          bigPot: ['底池数值超出预期。'],
          win: ['{name} 获胜，入账 {amount}。', '转账完成：{name} +{amount}。'],
          split: ['平分底池，结果对称。'],
          showdown: ['摊牌，开始比对。'],
        },
      },
      {
        id: 'jax', name: '杰克斯 Jax', img: 'assets/dealers/jax.webp',
        bio: '退役的街头佣兵，用一条机械义肢发牌，从没失手。',
        lines: {
          welcome: ['别紧张，在我的桌上没人敢出千。', '坐下，拿好筹码，别眨眼。'],
          newHand: ['下一手。', '盲注，快。', '牌来了。'],
          flop: ['翻牌。'], turn: ['转牌。'], river: ['河牌。'],
          allin: ['全下？有种。', '玩真的了。'],
          bigPot: ['这池子够换一条新义肢了。'],
          win: ['{name} 吃下 {amount}。', '钱归 {name}，{amount}。'],
          split: ['平分，谁也别抱怨。'],
          showdown: ['亮牌。'],
        },
      },
      {
        id: 'lux', name: '璐克丝 Lux', img: 'assets/dealers/lux.webp',
        bio: '黑金贵宾厅的首席荷官，只为高额牌局服务。',
        lines: {
          welcome: ['欢迎光临黑金贵宾厅，今晚的筹码不设上限。', '请入座，香槟稍后送到。'],
          newHand: ['新一局，请下盲注。', '牌已洗匀，祝各位好运。', '下一手，开始。'],
          flop: ['翻牌，请过目。'], turn: ['转牌。'], river: ['河牌，最后一张。'],
          allin: ['全下。贵宾厅最爱这一刻。', '全部筹码，已确认。'],
          bigPot: ['底池已进入贵宾级别。'],
          win: ['恭喜 {name}，入账 {amount}。', '{name} 胜出，{amount} 已划转。'],
          split: ['平分底池，双方各取所需。'],
          showdown: ['请亮牌。'],
        },
      },
    ],
  };

  const SKINS = {
    west: {
      id: 'west', menuBg: 'assets/bg/lobby.webp', tableBg: 'assets/bg/saloon.webp',
      cardBack: 'assets/ui/card_back.webp', emblem: 'assets/ui/emblem.webp',
      defaultDealer: 'rose',
    },
    neon: {
      id: 'neon', menuBg: 'assets/bg/cyberlobby.webp', tableBg: 'assets/bg/neon.webp',
      cardBack: 'assets/ui/card_back_neon.webp', emblem: 'assets/ui/emblem_neon.webp',
      defaultDealer: 'nova',
    },
  };

  let current = 'west';
  const skin = () => current;
  function setSkin(id) { current = SKINS[id] ? id : 'west'; }

  /** 'a0'..'a11' (also accepts legacy 'av_<name>' ids) → slot index */
  function avatarIndex(id) {
    const m = /^a(\d{1,2})$/.exec(id || '');
    if (m && Number(m[1]) < 12) return Number(m[1]);
    const legacy = /^av_([a-z]+)$/.exec(id || '');
    if (legacy) {
      for (const k of Object.keys(AVATAR_FILES)) {
        const i = AVATAR_FILES[k].indexOf(legacy[1]);
        if (i >= 0) return i;
      }
    }
    return 2;
  }
  /** Normalize stored avatar ids (keeps uploaded data: URLs) */
  const normAvatar = (id) => (id && String(id).startsWith('data:') ? id : 'a' + avatarIndex(id));
  function avatarImg(id, sk) {
    if (id && String(id).startsWith('data:')) return id;
    return `assets/avatars/${AVATAR_FILES[sk || current][avatarIndex(id)]}.webp`;
  }
  const avatarIds = () => AVATAR_FILES[current].map((_, i) => 'a' + i);

  /** Display name for a seat / who-ref: AI personas are named per skin, humans keep their own name. */
  function nameOf(s) {
    if (!s) return '';
    const P = window.PokerAI && PokerAI.PERSONAS;
    if (s.persona != null && P && P[s.persona]) return P[s.persona].names[current] || s.name;
    return s.name;
  }

  function dealers() { return DEALERS[current]; }
  /** Current skin's dealer by id; 'custom' = the dealer the player uploaded for this skin. */
  function getDealer(id) {
    const list = DEALERS[current];
    if (id === 'custom') {
      const all = U.store.get('customDealers', {}) || {};
      const c = all[current];
      if (c && c.img) return Object.assign({}, list[0], { id: 'custom', name: c.name || '?', img: c.img, bio: null, custom: true });
    }
    return list.find((d) => d.id === id) || list[0];
  }

  window.Skins = { SKINS, DEALERS, AVATAR_FILES, skin, setSkin, avatarIndex, normAvatar, avatarImg, avatarIds, nameOf, dealers, getDealer };
})();
