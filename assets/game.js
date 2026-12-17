
window.jdStart = function (soundBank) {
  'use strict';
  /* 井底牌局 · 纸牌、木头和金属。只消费演出事件，不碰牌局随机数。 */
  var sound = (function () {
    var ctx, master, noise, voices = new Set(), last = Object.create(null);
    // 背景音乐用独立音量总线。只解码正在播放的片段，切回时从上次位置续播。
    var musicLevel = 34, musicBus, theme, tracks = {};
    function musicVolume() { return muted ? 0 : Math.pow(musicLevel / 100, 1.4); }
    function silent() { return !volume() && !musicVolume(); }
    // 本地文件通过 MediaElementSource 播放会被浏览器静音，改用媒体元素自身的音量。
    function fadeMusic(track, target, tau) {
      if (track.gain) {
        track.gain.gain.setTargetAtTime(target,ctx.currentTime,tau);
        return;
      }
      cancelAnimationFrame(track.frame);
      var t0 = performance.now(), start = track.level;
      function tick() {
        var dt = (performance.now()-t0)/1000;
        track.level = dt > 6*tau ? target : target+(start-target)*Math.exp(-dt/tau);
        track.audio.volume = musicVolume()*track.level;
        if (track.level !== target) track.frame = requestAnimationFrame(tick);
      }
      tick();
    }
    function pauseMusic() {
      Object.keys(tracks).forEach(function (key) {
        var track = tracks[key];
        clearTimeout(track.timer);
        track.audio.pause();
        if (!track.gain) {
          cancelAnimationFrame(track.frame);
          track.level = track.audio.volume = 0;
          return;
        }
        track.gain.gain.cancelScheduledValues(ctx.currentTime);
        track.gain.gain.value = 0;
      });
    }
    function updateMusic() {
      if (!ctx || !theme || !musicVolume() || document.hidden) return pauseMusic();
      if (!tracks[theme]) {
        var audio = document.getElementById('music-' + theme);
        if (!audio) return;
        if (!audio.hasAttribute('src')) audio.src = audio.dataset.src;
        var gain = null;
        if (location.protocol !== 'file:' && ctx.createMediaElementSource) {
          try {
            gain = ctx.createGain();
            gain.gain.value = 0;
            ctx.createMediaElementSource(audio).connect(gain);
            gain.connect(musicBus);
          } catch (_) { gain = null; }
        }
        if (!gain) audio.volume = 0;
        // 原曲最后几秒只剩底噪，提前接回开头。原生 loop 同时作为兜底。
        audio.addEventListener('timeupdate',function () {
          if (!audio.paused && audio.currentTime >= +audio.dataset.loopEnd) audio.currentTime = 0;
        });
        tracks[theme] = {audio:audio, gain:gain, level:0};
      }
      Object.keys(tracks).forEach(function (key) {
        var track = tracks[key], el = track.audio;
        clearTimeout(track.timer);
        if (key === theme) {
          fadeMusic(track,1,theme==='battle' ? .235 : .34);
          if (el.paused) el.play().catch(function () {}); // 自动播放受限时等下一次手势
        } else if (!el.paused) {
          fadeMusic(track,0,.11);
          track.timer = setTimeout(function () { el.pause(); }, 670);
        }
      });
    }
    // 翻页时先让原曲退到纸声后，合页重拍处再由 setScreen 接入下一首。
    function turn(fight, reduced) {
      if (ctx && tracks[theme]) {
        fadeMusic(tracks[theme],0,reduced ? .04 : .098);
      }
      stop('turn');
      play(fight ? 'turnFight' : 'turnPrep',{group:'turn',fast:reduced});
    }
    function setScreen(screen) {
      var next = screen === 'battle' ? 'battle' : 'prep';
      if (next === theme) return;
      theme = next;
      updateMusic();
    }


    var level = 65, muted = false, storeKey = 'rogue.sound.v1';
    try {
      var pref = JSON.parse(localStorage.getItem(storeKey));
      if (pref && typeof pref.level === 'number') {
        level = Math.min(100, Math.max(0, pref.level));
        if (typeof pref.music === 'number') musicLevel = Math.min(100,Math.max(0,pref.music));
        muted = pref.muted === true;
      }
    } catch (_) {}
    function volume() { return muted ? 0 : Math.pow(level / 100, 1.4); }
    function unlock() {
      if (silent()) return;
      try {
        if (!ctx) {
          var Engine = window.AudioContext || window.webkitAudioContext;
          if (!Engine) return;
          var ac = new Engine({ latencyHint: 'interactive' });
          master = ac.createGain();
          master.gain.value = volume();
          var limiter = ac.createDynamicsCompressor();
          limiter.threshold.value = -12; limiter.knee.value = 9;
          limiter.ratio.value = 6; limiter.attack.value = .002; limiter.release.value = .11;
          master.connect(limiter); limiter.connect(ac.destination);
          musicBus = ac.createGain();
          musicBus.gain.value = musicVolume();
          musicBus.connect(limiter);
          noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
          var x = noise.getChannelData(0), seed = 921;
          for (var i = 0; i < x.length; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            x[i] = seed / 2147483648 - 1;
          }
          ctx = ac;
        }
        if (ctx.state !== 'running') ctx.resume().catch(function () {});
        if (theme && musicVolume() && (!tracks[theme] || tracks[theme].audio.paused)) updateMusic();
      } catch (_) {}   /* 设备不支持时继续无声游戏 */
    }
    function stop(group) {
      if (!ctx) return;
      var t = ctx.currentTime;
      voices.forEach(function (v) {
        if (group && v.group !== group) return;
        var gain = v.env.gain;
        if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(t);
        else gain.cancelScheduledValues(t);
        gain.setTargetAtTime(0, t, .003);
        try { v.src.stop(t + .015); } catch (_) {}
        voices.delete(v);
      });
    }
    /* 音效样本由 Kenney 提供，CC0 1.0。24 kHz 单声道有符号 16 位 PCM。
       https://kenney.nl/assets/casino-audio
       https://kenney.nl/assets/impact-sounds
       https://kenney.nl/assets/rpg-audio
       https://kenney.nl/assets/interface-sounds
       https://kenney.nl/assets/digital-audio
       https://creativecommons.org/publicdomain/zero/1.0/ */
    var buffers = Object.create(null), variants = Object.create(null);
    function clip(key) {
      if (buffers[key]) return buffers[key];
      var range = soundBank.ranges[key], start = range[0], count = range[1];
      var buf = ctx.createBuffer(1,count,24000);
      buf.getChannelData(0).set(soundBank.pcm.subarray(start,start+count));
      buffers[key] = buf;
      return buf;
    }
    // 只在首次使用时分配每段音效的缓冲区。
    function choose(keys) {
      var idx = variants[keys[0]] || 0;
      variants[keys[0]] = (idx + 1) % keys.length;
      return keys[idx];
    }

    var serial = 0;
    function play(name, opt) {
      if (!ctx || !volume() || document.hidden || ctx.state === 'closed') return;
      try { compose(name, opt || {}); } catch (_) {}
    }
    function compose(name, o) {
      var now = ctx.currentTime, group = o.group || 'ui';
      var gap = name === 'hover' ? .115 : name === 'deny' ? .22 : .035;
      if (now - last[name] < gap) return;
      last[name] = now;
      var detune = 1 + .026 * Math.sin(++serial * 2.4);
      // 共用包络。噪声通过扫频滤波器模拟纸张、气流和冲击。
      function voice(type, f, end, len, amp, at, rise, q) {
        if (voices.size >= 42 || (name === 'hover' && voices.size > 8)) return;
        var t = now + (at || 0), env = ctx.createGain(), src, pitch;
        if (type === 'noise') {
          src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
          var filter = ctx.createBiquadFilter(); filter.type = 'bandpass';
          filter.Q.value = q || .85; pitch = filter.frequency;
          src.connect(filter); filter.connect(env);
        } else {
          src = ctx.createOscillator(); src.type = type; pitch = src.frequency; src.connect(env);
        }
        pitch.setValueAtTime(f, t);
        pitch.exponentialRampToValueAtTime(end, t + len * (type === 'noise' ? .86 : .56));
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(amp, t + (rise || .003));
        env.gain.exponentialRampToValueAtTime(.0001, t + len);
        env.connect(master);
        var v = { src:src, env:env, group:group };
        voices.add(v);
        src.onended = function () { voices.delete(v); src.disconnect(); env.disconnect(); };
        if (type === 'noise') src.start(t, (serial * .113 + amp) % 1);
        else src.start(t);
        src.stop(t + len + .005);
      }
      function tone(f, end, len, amp, delay, attack) {
        voice('sine', f, end, len, amp, delay, attack);
      }
      function air(f, end, len, amp, delay, attack, q) {
        voice('noise', f * detune, end, len, amp, delay, attack, q);
      }
      function bell(f, at, a, len) {
        tone(f, f * .999, len, a, at, .005);
        tone(f * 2.013, f * 2, len * .52, a * .28, at);
        tone(f * 3.91, f * 3.9, len * .20, a * .09, at);
      }
      function notes(list, delay, gap, a, len) {
        list.forEach(function (f,i) { bell(f, delay + i * gap, a, len); });
      }
      function sample(key, gain, offset, speed) {
        if (!soundBank) return;
        if (voices.size >= 42 || (name === 'hover' && voices.size > 5)) return;
        var src = ctx.createBufferSource(), env = ctx.createGain();
        src.buffer = clip(Array.isArray(key) ? choose(key) : key);
        src.playbackRate.value = name==='scene' ? 1 : (speed || 1) * detune;
        env.gain.value = gain;
        src.connect(env); env.connect(master);
        var v = {src:src, env:env, group:group};
        voices.add(v);
        src.onended = function () { voices.delete(v); src.disconnect(); env.disconnect(); };
        src.start(now + (offset || 0),name==='scene'?(o.seek||0):0);
      }
      var slide = ['card-slide-1','card-slide-2','card-slide-6','card-slide-4'];
      var lay = ['card-place-1','card-place-3','card-place-2','card-place-4'];
      var body = ['impactPunch_medium_000','impactPunch_medium_002','impactPunch_medium_001'];
      var slam = ['impactPunch_heavy_001','impactPunch_heavy_000','impactPunch_heavy_002'];
      var glass = ['impactGlass_light_002','impactGlass_light_004'];
      switch (name) {
        case 'scene': sample('scene-'+(o.clip==='coin'?'plain':o.clip),.95); break;
        case 'coinStrike':
          sample('handleCoins2',.83,0,1.09);sample('handleCoins',.51,.064,1.35);
          bell(1318,0,.093,.21);bell(1976,.058,.072,.25);break;
        case 'coinCollect':
          sample('glass_001',.15,0,1.32+.064*o.index);
          bell([988,1175,1318,1568,1976][o.index%5],0,.081,.19);break;
        case 'stageTier': notes([659,880,1109].slice(0,o.tier),.254,.083,.065,.47); break;
        case 'hover': sample(slide,.092,0,1.38); break;
        case 'tap': sample('click_001',.39); sample('impactWood_light_001',.13,0,1.32); break;
        case 'deny': sample('error_001',.31,0,.86); break;
        case 'pick': sample(slide,.54,0,.96); break;
        case 'back': sample('card-shove-2',.40); sample('card-slide-1',.25,.055,.94); break;
        case 'swap': sample(slide,.42); sample(lay,.54,.078,1.12); break;
        case 'place': sample(lay,.67); sample('impactWood_medium_001',.21,.036,.86); break;
        case 'deal': sample('cards-pack-take-out-1',.48,0,1.14);
          for(var j=0;j<3;j++) sample(lay,.43,.15+j*.09,1+j*.06);
          break;
        case 'shop': sample('bookFlip3',.41); sample('card-fan-1',.39,.03,1.18);
          sample('chips-stack-3',.43,.39); break;
        case 'refresh': sample('card-shuffle',.50,0,1.34);
          sample('card-fan-1',.38,.18,1.39); sample(lay,.33,.51); break;
        case 'buy': sample('handleCoins2',.69,0,1.06); sample('chips-handle-4',.41,.032);
          sample(slide,.48,.179,.87);
          if (o.gold) { sample('impactBell_heavy_000',.32,.22,1.16); notes([659,880,1109,1319],.23,.075,.074,.64); }
          break;
        case 'sell': sample('chip-lay-3',.53); sample('handleCoins',.72,.007,1.19);
          sample('chips-stack-1',.49,.177,1.18); sample('glass_001',.19,.239,.83); break;
        case 'merge':
          sample(slide,.49); sample(lay,.50,.054); sample('impactGlass_heavy_001',.32,.146);
          sample('impactBell_heavy_003',.39,.16,1.354); sample(glass,.22,.36,1.18);
          notes([440,554,659,880],.151,.078,.085,.70); break;
        case 'turnFight':
          sample('bookFlip3',.54,0,1.14);
          air(440,2800,o.fast ? .16 : .33,.076,0,.12,1.1);
          sample('card-fan-1',.36,o.fast ? .04 : .13,1.24);
          var beat = o.fast ? .15 : .37;
          sample('bookClose',.51,beat,1.07);
          sample('impactBell_heavy_000',.35,beat+.018,1.06);
          tone(140,55,.34,.155,beat);
          sample('cloth3',.32,o.fast ? .29 : .74,1.21); break;
        case 'turnPrep':
          sample('card-shove-2',.47,0,.98); sample('bookFlip3',.35,.06,.93);
          sample('card-fan-1',.47,o.fast ? .12 : .31,.96);
          notes([659,988,1318],o.fast ? .15 : .4,o.fast ? .046 : .082,.051,.38);
          sample('card-slide-2',.29,o.fast ? .28 : .80,1.08); break;
        case 'start':
          sample('bookClose',.57); sample('cloth3',.42,.066,.88);
          sample('impactBell_heavy_000',.48,.13,.87); tone(146,62,.51,.153,.013); break;
        case 'morph': sample('card-fan-1',.52,0,.89); sample('glass_001',.32,.28,.76);
          notes([554,830,1109],.32,.09,.075,.56); break;
        case 'buff': sample('pluck_002',.31,0,o.load ? 0.59 :.87); sample('cloth3',.29,0,1.3);
          sample(glass,.23,.117,o.load ? 0.64 :1.08); notes(o.load?[220,330,440]:[494,659,988],.03,.08,.067,.45); break;
        case 'wind':
          var h = o.ms/1000, sweep = o.act === 'atk2';
          if (o.fin) {
            sample('metalLatch',.35,.032,.71);
            sample('cloth3',.44,.086,.68);
            tone(78,145,h*.81,.087,0,h*.58);
          }
          sample(sweep?'knifeSlice2':'knifeSlice',.59,Math.max(0,h-(sweep ? 0.295 :.201)),1.05);
          air(490,2490,.258,.147,Math.max(0,h-.216),.158,.65); break;
        case 'guard':
          sample('impactMetal_heavy_001',.78); sample('impactBell_heavy_000',.52,.004,1.78);
          sample('impactMining_002',.26,.024,1.25); break;
        case 'impact':
          var heavy=!!o.fin, crack=o.fin==='atk4';
          sample(heavy?slam:body,heavy ? 0.85 :.73,0,heavy ? 0.91 :1.04);
          sample('chop',heavy ? 0.47 :.38,0,heavy ? 0.89 :1.09);
          if (heavy) {
            sample('impactSoft_heavy_000',.44,.021,.76);
            tone(105,46,.46,.145,.026);
            if (crack) {
              sample('impactMining_000',.49,.01,.87); sample('impactWood_heavy_000',.41,.057,.91);
              sample('impactGlass_heavy_003',.30,.091,.79); sample(glass,.22,.169,.87);
            } else {
              sample('impactMetal_medium_002',.42,.002,1.21); sample('knifeSlice2',.37,.019,1.34);
            }
          }
          switch(o.style) {
            case '火球': sample('cloth3',.58,.003,.61); sample('impactSoft_heavy_000',.32,.035,.86);
              air(1380,219,.58,.21,.043,.028); air(4800,1700,.29,.079,.081); break;
            case '飞弹': sample('laser8',.27,.013,1.48); break;
            case '糖果': sample(glass,.49,.012,1.35); sample('glass_001',.22,.094,1.09); break;
            case '基米': sample('knifeSlice',.47,.019,1.64); sample('knifeSlice2',.38,.056,1.95); break;
            case '猛击': sample('impactWood_heavy_000',.38,.016,.72);
              sample('impactMining_002',.41,.06,.76); break;
            default: sample('impactMetal_medium_002',.24,.01,.94);
          }
          var count=Math.min(o.hits || 1,HIT_FLOAT), accents=Math.min(6,count-1);
          var spacing=Math.min(Math.round(ANIM*.55/count),200)/1000;
          for(var n=1;n<=accents;n++){
            var when=Math.round(n*(count-1)/accents)*spacing;
            sample(body,.39,when,1.04+.094*n);
            sample(o.style==='糖果'?glass:'impactWood_light_001',.22,when,1+.104*n);
          }
          if(o.tier) notes([659,880,1109].slice(0,o.tier),.254,.083,.065,.47);
          break;
        case 'result':
          sample('bookClose',.36,0,1.12);
          if(o.tier && !o.lastRound) sample('handleCoins2',.46,.113,1.17);
          notes([[330,294],[330,494],[330,494,659],[330,494,659,880]][o.tier || 0],.044,.092,.085,.59); break;
        case 'final': sample('impactBell_heavy_003',.45,0,1.015); sample('card-fan-1',.38,.126);
          notes([220,330,440,554,659,880,1109,1319],0,.104,.094,.95);
          sample('impactBell_heavy_000',.43,.73,1.16); break;
      }
    }

    function battle(name, opts) {
      var o = opts || {}; o.group = 'battle'; play(name,o);
    }
    function mount() {
      if (!document.body || !document.querySelectorAll) return;
      var buttons = document.querySelectorAll('.sound-key'), panel = document.getElementById('sound-box');
      if (!panel) return;
      var slider = panel.querySelector('#sound-level'), musicSlider = panel.querySelector('#music-level'), toggle = panel.querySelector('#sound-toggle');
      var owner = null;
      function sync() {
        var off = silent();
        buttons.forEach(function (b) {
          b.classList.toggle('quiet',off);
          b.setAttribute('aria-label','声音设置，' + (off ? '已静音' : '音效 ' + level + '%，音乐 ' + musicLevel + '%'));
          b.setAttribute('aria-expanded',String(owner === b));
        });
        slider.value = level;
        musicSlider.value = musicLevel;
        panel.querySelector('output[for="sound-level"]').textContent = level + '%';
        panel.querySelector('output[for="music-level"]').textContent = musicLevel + '%';
        toggle.textContent = off ? '开启声音' : '静音';
        panel.querySelectorAll('[data-listen]').forEach(function (b) { b.disabled = !volume(); });
        toggle.setAttribute('aria-pressed',String(off));
      }
      function save() {
        try { localStorage.setItem(storeKey,JSON.stringify({level:level,music:musicLevel,muted:muted})); } catch (_) {}
        if (!volume()) stop();
        unlock();
        if (ctx) {
          master.gain.setTargetAtTime(volume(),ctx.currentTime,.009);
          musicBus.gain.setTargetAtTime(musicVolume(),ctx.currentTime,.015);
          if (!musicVolume()) pauseMusic();
          else Object.values(tracks).forEach(function(track) {
            if (!track.gain) track.audio.volume = musicVolume()*track.level;
          });
        }
        sync();
      }
      function close() { stop('sample'); panel.hidden = true; owner = null; sync(); }
      function flip() {
        muted = !silent();
        if (!level && !musicLevel) { level = 65; musicLevel = 34; }
        save(); play('tap');
      }
      buttons.forEach(function (b) {
        b.addEventListener('click',function () {
          if (owner === b) { close(); return; }
          owner = b;
          b.closest('.ptop').appendChild(panel);
          panel.hidden = false; sync(); play('tap');
        });
      });
      toggle.addEventListener('click',flip);
      musicSlider.addEventListener('input',function () { musicLevel = +musicSlider.value; muted = false; save(); });
      slider.addEventListener('input',function () { level = +slider.value; muted = false; save(); });
      slider.addEventListener('change',function () { play('place'); });
      panel.addEventListener('click',function (e) {
        var b = e.target.closest('[data-listen]');
        if (!b) return;
        if (!volume()) { toggle.focus(); return; }
        stop('sample');
        var cue = b.dataset.listen;
        if (cue === 'combo') play('impact',{group:'sample',hits:8,style:'飞弹'});
        else play(cue,{group:'sample',fin:'atk4',hits:1,style:'猛击'});
      });
      document.addEventListener('pointerdown',function(e) {
        unlock();
        if (owner && !panel.contains(e.target) && !owner.contains(e.target)) close();
        if (e.target.closest('button:disabled,.slot.lock')) play('deny');
      },true);
      document.addEventListener('keydown',function(e) {
        if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || (e.target.matches && e.target.matches('textarea,input:not([type=range]),[contenteditable]'))) return;
        unlock();
        if (e.key === 'Escape' && owner) { var old = owner; close(); old.focus(); e.stopImmediatePropagation(); }
        if ((e.key === 'm' || e.key === 'M') && !e.repeat) flip();
      },true);
      document.addEventListener('click',function(e) {
        unlock();
        var b = e.target.closest('button');
        if (b && !b.matches('.sound-key,#sound-box *,[data-ev],.buy,#btn-shop,#btn-prep,#btn-fight,#btn-skip,#sh-btn-reroll,#btn-next')) play('tap');
      },true);
      document.addEventListener('pointerover',function(e) {
        if (e.pointerType !== 'mouse' || e.buttons) return;
        var c = e.target.closest('#hand .cf,#slots .cf,#shelf .cf');
        if (c && !c.contains(e.relatedTarget)) play('hover');
      });
      function suspendSound() { stop(); pauseMusic(); }
      document.addEventListener('visibilitychange',function(){ if (document.hidden) suspendSound(); else if (ctx) unlock(); });
      window.addEventListener('pagehide',suspendSound);
      window.addEventListener('pageshow',function(){ if (ctx) unlock(); });
      sync();
    }
    return { play:play, battle:battle, stop:stop, mount:mount, setScreen:setScreen, turn:turn };
  })();


  /* ============================================================
     一、常量：卡牌 / 回合 / 规则
     ============================================================ */

  var MAX_SLOT = 6;          /* 卡槽上限 */
  var TOTAL_ROUNDS = 9;      /* 总回合数 */
  /* ⚠️ 废弃：商店以前按这个日程表开放，现在由**回合事件**决定（见 EVENTS / ROUND_EVENTS）。
     常量只为 `__cards.isShopRound` 这个旧钩子留着，别再用它判断能不能进商店。 */
  var SHOP_ROUNDS = [2, 4, 6, 8];
  /* 卡槽粒子与过场用旧时间单位。角色动作和音轨使用各自的真实时长。 */
  var SPEED = 3.0;
  var ANIM = Math.round(420 * SPEED);
  var LEAD = 650;    /* 切到出战屏后，先让玩家看一眼靶场再开打 */
  var MORPH = Math.round(560 * SPEED);   /* 幻化类开场变身：亮一下再变成目标卡 */
  var TAIL = Math.round(320 * SPEED);    /* "本回合结束"到结果面板之间的停顿 */
  var FLY  = Math.round(900 * SPEED);    /* 槽位上飘字的存活时间 */
  var HIT_FLOAT = typeof window !== 'undefined' && window.innerWidth < 620 ? 120 : 240;
  var MAX_LV = 4;            /* **全局**上限；单卡能不能到 4 星看它自己的 maxLv（maxLvOf） */
  /* 辅助卡粒子的颜色：按**施法那张卡自己的品质**取（不是目标的），
     这样玩家一眼能看出"这串光是哪张牌放出来的"。 */
  var QBUF = { gray: '#9C9482', blue: '#5C8FC4', purple: '#8A6BC0', gold: '#C9922B' };
  /* 蓄能层数上限（2026-10-26 用户先定 999，当天又提到 9999）。
     ⚠️ 所有"加蓄能"的地方都必须走 addCharge()，**别直接写 `S.charge += n`** ——
        入口现在有两个（卖积蓄卡、实验室面板），以后只会更多，漏一个就能越界。
        层数本身不封顶体现在别处：`chargeBonus()` = floor(charge/10)，9999 层 = +999 连击。
     改这个数字只影响三处显示（增益提示、出售区报价、实验室「拉满」），
     它们全都引用 MAX_CHARGE，**别在别处硬写 999 / 9999**。 */
  var MAX_CHARGE = 9999;
  /* 「力量」上限（用户 2026-10-28）：和蓄能同一个数量级。
     封的是 **总力量**（永久 + 本回合），不是两个桶各 9999。
     ⚠️ 只封在三处：`gainPower()`（结算内）、`applyResult()`（回写）、实验室那个 +N 按钮；
        卡面 / 演出层都不许再封一次（封两次就会出现"卡面写一个数、打出去另一个数"）。 */
  var MAX_POWER = 9999;
  /* 「蓄力」层数上限（猛击流派，v0.8.64）。和力量/蓄能同一量级；
     它只在战斗内存在（攻击后清空一次、回合结束归零），不进 S。 */
  var MAX_LOAD = 9999;

  /* 「每击伤害 / 连击数」的封顶**已删除**（v0.8.65，用户 2026-10-29：
     「把所有卡牌的伤害封顶和连击数封顶机制删除，buff 的封顶保留」）。
     现在 per / times 不设上限，只有上面三个 **buff 层数** 还有上限（蓄能 / 力量 / 蓄力 = 9999）。
     ⚠️ 别再加回来：数字长了靠 `fmtDmg` 按字符数缩字号（f1/f2/f3），别用封顶去回避排版问题。
     ⚠️ 跳字仍然有上限（`HIT_FLOAT`，见 hitNumbers）—— 那是**演出**保险丝，不影响数值。 */

  /* ============================================================
     增益（层数类资源）
     —— ⚠️ 全局规则：**卡牌效果默认过回合清空，只有 buff 能留下**。
        所以"过回合不清空"这件事只允许在 BUFFS 里出现，
        普通卡牌效果（燎原的火种计数、各种临时加成）一律每回合归零。
     —— 每 10 层「蓄能」给全体攻击牌 +1 连击数。
     —— 新增加益类型只要动三处：
        ① 这里加一行；② S 里加字段（记得 newGame 初始化）；
        ③ buffList() 里把它读出来。
        `keep: true` = 过回合不清空 → **才会显示在备战页左上角**。
        以后有"本回合限定的增益"就别给 keep，它只在出战页显示。
     ============================================================ */
  var BUFFS = {
    charge: {
      name: '蓄能', keep: true, every: 10,
      tip: '每 10 层给全体攻击卡牌 +1 连击数，永久存在（上限 ' + MAX_CHARGE + ' 层）'
    },
    /* 力量（基米流派）：**每层让所有攻击牌每一击 +1 伤害**。
       keep: false —— 它默认过回合清空；只有【基米巨人】给的那份是永久的，
       所以它进不了 keepOnly 那批，但 buffList 里会单独显示（见下面）。 */
    power: {
      name: '力量', keep: false,
      tip: '所有攻击卡牌每一击 +1 伤害（每层，上限 ' + MAX_POWER + ' 层）。回合结束时清空 —— 只有【基米巨人】给的那份永久保留'
    },
    /* 蓄力（猛击流派）：和力量相反 —— 它**不加每击固定值**，而是把下一张攻击牌的
       **总伤害**按层数乘上去（每层 +10%，【力量增幅】能把它抬到 12/14/18%）。
       攻击牌打完后消耗掉（【动能回收】例外，打完原样还回来），回合结束清零。 */
    load: {
      name: '蓄力', keep: false,
      tip: '每层让下一张攻击卡牌的总伤害 +10%（上限 ' + MAX_LOAD + ' 层）。攻击后全部消耗，回合结束清空 —— 【动能回收】会把消耗掉的还回来'
    }
  };

  /* 刷新货架的价格：**固定 1 币**，同一间店刷多少次都是 1 币（v0.6.4）。
     ⚠️ 别再写回"每刷一次 +1" —— 那是旧方案，现在由设计定死。 */
  var REROLL_COST = 1;

  /* 🧪 调试开关：true = 不管事件、每回合都能进商店。
     **正式玩法必须是 false** —— 商店开不开现在由回合事件决定（见「事件」一节）。
     ⚠️ 别改回按回合号写死的日程表（`SHOP_ROUNDS` / `isShopRound` 已废弃，只留导出给老脚本）。 */
  var SHOP_ALWAYS = false;

  /* 槽位解锁：第 1 回合 2 个，之后每打完一场 +1，封顶 6。
     ⚠️ 这是**派生值**，不接受外部改写 —— 用函数算，不要塞进 S 里自增，
        否则读档 / 重置时很容易和回合数对不上。 */
  function slotCountFor(round) {
    return Math.min(MAX_SLOT, round + 1);
  }

  /* ============================================================
     卡牌表 —— 与 _codex.html / 卡牌库.txt 同一份
     ------------------------------------------------------------
     name  卡名            cls   atk / buff / sp（文字与标签的配色）
     q     品质 gray/blue/purple/gold（卡面底色，也决定商店价格）
     major 大类（攻击/辅助/变化）      minor 小类（通用…）
     dmg   三级伤害，没有伤害写 null   hits  连击数（**1 也照写 ×1**，见 fmtDmg）
     noLv  true = 无法升级（不画星）   desc  描述，随等级变的数字写 {1/2/3}
     art   图形 SVG（viewBox 0 0 40 44）

     ⚠️ 效果字段（战斗里真正生效的）：
       open      这张牌在队列**最左侧**时，伤害额外 +N（开幕）
       coin      出手时先获得 N 枚金币（按等级取，数组）
       starCoin  这张牌被升星时获得 N 枚金币（数组按**第几次升星**排：
                 n[0] = 1→2 星，n[1] = 2→3 星；取数一律走 starIdx(lv)，别手写 lv-1）
       upgrade   备战阶段可用于升级卡组里的卡，值 = 允许升的**目标**最高等级
       copy      出战时会变成**上一张牌**的同等级版本（无伤害，靠复制）
                  copy:'last' = 变成**队尾**那张卡的本卡等级星版本（幻化之火）
       atkAdd    【追击指令】给**它之后**每张攻击牌的**每一击** +N 伤害
       openMinorAdd { minor, add[] }【熔合】开幕时给**所有**该分类攻击牌每击 +add[等级]
       nextHitAdd   { minor, add[] }【焕生火苗】只给**下一张牌**（跳过空槽）的同分类攻击牌 +N 连击
       chargeAdd { above, add[] }【伤能转换】蓄能 > above 时，本卡每击伤害 +add[等级]
       chargePer 【无尽火力】每满 10 层蓄能，每击伤害 +N（分段线性）
       closeAdd  { dmg[], hit }【灼热】谢幕时按等级加伤，并额外 +hit 连击
       sellCharge      【动能积蓄】卖掉时不给币，换成 N 层蓄能
       sellChargePct   【精准积蓄】卖掉时不给币，换成"当前蓄能的 N%"
       sellGain        【蓄势技巧】卖掉时不给币，随机给 N 张 pool 里的卡（星级按等级）
       starGain        【火焰瓶】升星时给 N 张卡（mergeCards 里结算，不是战斗里）；
                       { id, n[], lv }，n 的下标同 starCoin（走 starIdx）
       starTo          【小火苗/新生之焰】升星时**变成另一张卡**的 1 星版本（进化链）
       flameGrow  {pct[]}【燎原之火】**本回合**每打出过 1 张燎原之火，伤害 +pct[等级]%
       flameMul   {x[]}【狂暴火焰】**本回合**每打出过 1 张燎原之火，伤害**×x[等级]**（累乘）

     ⚠️ v0.8.26 新增（糖果批，全部遵守"加法先堆、百分比最后乘、过回合清零"）：
       minorAdd { minor, add[] }    【糖果派对】**所有**该分类攻击牌每击 +N —— 和「熔合」只差
                                    一条：不要求站最左（熔合是 openMinorAdd）
       minorPct { minor, pct[], openPct[] }【糖果盛宴】所有该分类攻击牌 ×(1+p%)；
                                    站最左时用 openPct **替代** pct（不是叠加），多张**累乘**
       nextDmgAdd { minor, add[] }  【宝石糖弹】只给**下一张牌**（跳过空槽）该分类攻击牌每击 +N
       nextPct { minor, add[] }     【过载糖弹】只给**下一张牌**（跳过空槽）该分类攻击牌 ×(1+p%)
       selfPct [pct]                【惊叫糖弹】本卡自身 ×(1+p%)
       minorCountPct { minor, pct[] }【糖果连弹】本回合**此前**每打出 1 张该分类卡，本卡 +p%
       passDmg true                 【蓄能糖弹】把本卡**最终每击伤害**传给下一张攻击牌
                                    （不传连击、自己伤害不减；自己被加到的增伤一起传过去）
       descOpen  只在某个位置才生效的**那半句**描述，卡面单独包一层 .dneed（见 cardEl /
                 paintPrep：不站最左就单独变暗，前半句照常显示）
     ============================================================ */
  /* v0.9.2 纸绘漫画卡面，插画统一引用 jd- + 卡牌 ID。 */
  var CARDS = {
    hit: {
      name: '强力打击', cls: 'atk', q: 'gray', major: '攻击', minor: '通用',
      dmg: [27, 54, 108], hits: 2, maxLv: 4,
      desc: '连击数较高的基础攻击卡牌',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-hit"/></svg>'
    },
    first: {
      name: '抢占先机', cls: 'atk', q: 'gray', major: '攻击', minor: '通用',
      dmg: [30, 60, 120], hits: 1, open: 120, maxLv: 4,
      desc: '“开幕”：攻击前，本卡牌伤害+120',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-first"/></svg>'
    },
    coin: {
      name: '金币打击', cls: 'atk', q: 'blue', major: '攻击', minor: '通用',
      dmg: [58, 115, 230], hits: 1, coin: [1, 2, 5], maxLv: 4,
      desc: '攻击前，获得{1/2/5}枚金币',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-coin"/></svg>'
    },
    rise: {
      name: '升值打击', cls: 'atk', q: 'blue', major: '攻击', minor: '通用',
      dmg: [100, 200, 400], hits: 1, starCoin: [1, 2, 4], maxLv: 4,
      /* 四星（v0.8.35）：**不是**再释放一次 —— 升到 4★ 的那一刻领掉 3★ 的升星奖励
         （starCoin[2] = 4 枚金币），之后这张牌就没有任何效果了。
         four:'special' 让 resolve 只跑一遍、卡面也不画「额外释放一次！」那行。 */
      four: 'special', desc4: '无效果',
      fourTip: '四星：升星奖励已领完（3★ 那次给了 4 枚金币），之后没有额外效果',
      desc: '升星后，获得{1/2/4}枚金币',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-rise"/></svg>'
    },
    promo: {
      name: '晋升激励', cls: 'buff', q: 'gold', major: '辅助', minor: '通用',
      dmg: null, hits: 1, noLv: true, upgrade: 2,
      desc: '可用于升级任意1张2星及以下的卡牌',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-promo"/></svg>'
    },
    patch: {
      name: '升级补丁', cls: 'buff', q: 'purple', major: '辅助', minor: '通用',
      dmg: null, hits: 1, noLv: true, upgrade: 1,
      desc: '可用于升级任意一张1星的卡牌',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-patch"/></svg>'
    },
    mirror: {
      name: '幻化复刻', cls: 'sp', q: 'purple', major: '变化', minor: '通用',
      dmg: null, hits: 1, copy: true, maxLv: 4,
      /* 四星（v0.8.35）：变成上一张卡片的**4 星版本**；上一张没有四星就按它能到的最高星。
         同样 four:'special'：四星换的是“变成几星”，不是再变身一次。 */
      four: 'special', desc4: '战斗开始时，变成上一张卡片的4星版本',
      fourTip: '四星：变成上一张卡片的 4 星版本（它没有四星就变成它能到的最高星）',
      desc: '战斗开始时，变成上一张卡片的{1/2/3}星版本',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mirror"/></svg>'
    },

    /* ---------- 飞弹（第二批） ---------- */

    /* 三连飞弹：单发很低，靠连击数堆量。连击数受「蓄能」影响最明显。 */
    dart: {
      name: '飞弹连射', cls: 'atk', q: 'gray', major: '攻击', minor: '飞弹',
      dmg: [12, 23, 46], hits: 3, maxLv: 4,
      desc: '连击数较高的基础攻击卡牌',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-dart"/></svg>'
    },

    /* 电能储蓄罐：战斗里空过，唯一的用法是卖掉换「蓄能」。
       卖掉不给币 —— 这是它和所有别的卡最不一样的地方（见 sellValue）。 */
    energy: {
      name: '动能积蓄', cls: 'buff', q: 'gray', major: '辅助', minor: '飞弹',
      dmg: null, hits: 1, sellCharge: [3, 6, 12, 24], maxLv: 4,
      /* 四星（v0.8.56）：**不是**再放一次，而是数值翻倍 —— 卖出去给 24 层蓄能。
         `four: 'special'` 让 resolve 只跑一遍、卡面也不画「额外释放一次！」那行；
         数值走 `lvIdx()`（数组写 4 档就取第 4 档），描述占位也写 4 档。 */
      four: 'special',
      fourTip: '四星：出售时给 24 层「蓄能」（三星是 12 层）',
      desc: '出售本卡牌时不获得金币，改为“蓄能”+{3/6/12/24}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-energy"/></svg>'
    },

    /* 开幕：白送一张动能积蓄（1 级那次只有 50%）。
       ⚠️ 得到的卡在**结算后**才进手牌，当回合不参与结算 —— 见 applyResult 的 gain。 */
    signal: {
      name: '汇能指令', cls: 'atk', q: 'gray', major: '攻击', minor: '飞弹',
      dmg: [38, 75, 150], hits: 1, maxLv: 4,
      openGain: [
        { id: 'energy', lv: 1, chance: 0.5 },
        { id: 'energy', lv: 1 },
        { id: 'energy', lv: 2 }
      ],
      desc: '“开幕”：{50% 获得一张【动能积蓄】的 1 星版本/获得一张【动能积蓄】的 1 星版本/' +
        '获得一张【动能积蓄】的 2 星版本}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-signal"/></svg>'
    },

    /* 谢幕：最后一张才给货。连击数**按等级不同**（3 级才变 3 连） */
    harvest: {
      name: '额外收获', cls: 'atk', q: 'blue', major: '攻击', minor: '飞弹',
      dmg: [38, 75, 150], hits: [2, 2, 3], maxLv: 4,
      closeGain: [
        { id: 'energy', lv: 1 },
        { id: 'energy', lv: 2 },
        { id: 'energy', lv: 3 }
      ],
      desc: '“谢幕”：获得一张【动能积蓄】的{1/2/3}星版本',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-harvest"/></svg>'
    },

    /* 追击指令：**不产生伤害**，但给"它后面的每一张攻击牌"的**每一击**加 N 点。
       ⚠️ 加成只往**后面**生效（先手放才值钱）—— 放在队尾等于空过，卡面会变暗。
       实现见 resolve() 里的 atkAdd 累加器。 */
    chase: {
      name: '追击指令', cls: 'buff', q: 'blue', major: '辅助', minor: '飞弹',
      dmg: null, hits: 1, atkAdd: [33, 66, 132], maxLv: 4,
      desc: '使所有攻击卡牌伤害+{33/66/132}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-chase"/></svg>'
    },

    /* 伤能转换：条件增伤 —— 蓄能**严格大于 10 层**才生效，效果是每击伤害再叠一份。
       不满足条件 → dead（卡面描述变暗），和"开幕没站最左"同一套提示。 */
    swap: {
      name: '伤能转换', cls: 'atk', q: 'blue', major: '攻击', minor: '飞弹',
      dmg: [26, 53, 105], hits: 2, chargeAdd: { above: 10, add: [26, 53, 105] }, maxLv: 4,
      desc: '攻击前，若“蓄能”大于10，本卡牌伤害+{26/53/105}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-swap"/></svg>'
    },

    /* 精准积蓄：同样是"卖卡换蓄能"，但换成**当前蓄能的百分比**。
       ⚠️ 和动能积蓄的区别只在 sellChargePct / sellCharge 两个字段，
          出售结算统一走 sellValue()，别在别处再分一次支。 */
    aim: {
      name: '精准积蓄', cls: 'buff', q: 'purple', major: '辅助', minor: '飞弹',
      dmg: null, hits: 1, sellChargePct: [16, 35, 81, 228], maxLv: 4,
      /* 四星（v0.8.56）：和动能积蓄同一套 —— 不是再放一次，是把百分比提到 228%。 */
      four: 'special',
      fourTip: '四星：出售时给当前「蓄能」的 228%（三星是 81%）',
      desc: '出售本卡牌时不获得金币，改为“蓄能”+{16/35/81/228}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-aim"/></svg>'
    },

    /* 无尽火力：蓄能越厚它越猛 —— **每 10 层**叠一份 add。
       和伤能转换同为"看蓄能"的牌，但这是分段线性，不是二元开关。 */
    endless: {
      name: '无尽火力', cls: 'atk', q: 'purple', major: '攻击', minor: '飞弹',
      dmg: [16, 32, 64], hits: 2, chargePer: [4, 8, 16], maxLv: 4,
      desc: '攻击前，每有10点“蓄能”，本卡牌伤害+{4/8/16}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-endless"/></svg>'
    },

    /* 蓄势技巧：卖卡换**卡**（不是换蓄能）—— 随机给 3 张「积蓄」，
       每一张自己还得再卖一次才变成蓄能。所以它是"二段式"，别写成直接加蓄能。 */
    hoard: {
      name: '蓄势技巧', cls: 'buff', q: 'gold', major: '辅助', minor: '飞弹',
      dmg: null, hits: 1,
      sellGain: { pool: ['energy', 'aim'], n: 3, lv: [1, 2, 3, 4] }, maxLv: 4,
      /* 四星（v0.8.57）：给的还是 3 张，但**星级从 3 星提到 4 星**（不是再放一次）。
         两张积蓄卡在 v0.8.56 都有了四星，所以 4★ 的蓄势技巧给的是实打实的 4★ 积蓄。 */
      four: 'special',
      fourTip: '四星：出售时给的 3 张“积蓄”是 4 星版本（三星是 3 星版本）',
      desc: '出售本卡牌时不获得金币，随机获得3张“积蓄”卡牌的{1/2/3/4}星版本',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-hoard"/></svg>'
    },

    /* 火球（新小类）第一张：18/36/73 —— 3 级的 73 是用户原样给的，不是笔误。
       「谢幕」既是加伤（按等级）又是 +1 连击，所以两个都放进 closeAdd。 */
    scorch: {
      name: '灼热', cls: 'atk', q: 'gray', major: '攻击', minor: '火球',
      dmg: [18, 36, 73], hits: 1, closeAdd: { dmg: [10, 20, 40], hit: 1 }, maxLv: 4,
      desc: '“谢幕”：攻击前，本卡牌伤害+{10/20/40}，连击数+1',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-scorch"/></svg>'
    },

    /* 火焰瓶：**升星**时给卡（不是战斗里给）。见 mergeCards 的 starGain。 */
    flask: {
      name: '火焰瓶', cls: 'atk', q: 'gray', major: '攻击', minor: '火球',
      dmg: [33, 66, 132], hits: 1, maxLv: 4,
      /* 四星（v0.8.36）：**不是**再释放一次 —— 升到 4★ 的那一刻触发 3★ 的升星奖励
         （starGain[2] = 4 张【小火苗】1 星），之后这张牌就没有任何效果了。 */
      four: 'special', desc4: '无效果',
      fourTip: '四星：升星奖励已领完（3★ 那次给了 4 张小火苗），之后没有额外效果',
      starGain: { id: 'spark', n: [1, 2, 4], lv: 1 },
      desc: '升星后，获得{1/2/4}张【小火苗】的1星版本',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-flask"/></svg>'
    },

    /* ---------- 火球三阶进化链（v0.6.3） ----------
       小火苗 --升星--> 新生之焰 --升星--> 燎原之火
       ⚠️ 这就是 `noLv` 与 `starTo` 同时存在的意义：
          **不能靠升级卡升级**（noLv），但**能靠两张同名卡合成进化**（starTo）。
          所以 canMerge() 里判断的是「noLv 且没有 starTo」才算不可合成，
          别写成「noLv 一律不可合成」—— 那会把这条链整条堵死。 */
    spark: {
      name: '小火苗', cls: 'atk', q: 'gray', major: '攻击', minor: '火球',
      dmg: [50], hits: 1, noLv: true, starTo: 'blaze',
      desc: '升星后，本卡牌变为【新生之焰】的1星版本',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-spark"/></svg>'
    },

    /* 新生之焰：小火苗升星来的中间态，也可以直接在商店买（所有卡都能上货架）。 */
    blaze: {
      name: '新生之焰', cls: 'atk', q: 'blue', major: '攻击', minor: '火球',
      dmg: [100], hits: 1, noLv: true, starTo: 'wildfire',
      desc: '升星后，本卡牌变为【燎原之火】的1星版本',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-blaze"/></svg>'
    },

    /* 燎原之火：进化链终点，也可以直接在商店买（紫卡）。
       flameGrow 数的是「**本回合**已经打出过的燎原之火张数」——
       卡牌效果默认过回合清空，见 resolve() 里的 flameNow。 */
    wildfire: {
      name: '燎原之火', cls: 'atk', q: 'purple', major: '攻击', minor: '火球',
      dmg: [100, 200, 400], hits: 1, flameGrow: [100, 200, 400], maxLv: 4,
      desc: '每打出过1张【燎原之火】，本卡牌伤害+{100/200/400}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-wildfire"/></svg>'
    },

    /* ---------- 火球（第二批，v0.6.6） ---------- */

    /* 熔合：「开幕」给**所有**火球攻击牌加伤（不分前后，所以在 resolve 里走
       `minorAdds['火球']` 这个**按小类分开**的累加表，不是 atkAdd 那种"只在它之后"；
       v0.8.26 起才有这张表 —— 以前是单个数字，和糖果派对同时在场会串味）。
       ⚠️ 只作用于 minor === '火球' **且有伤害表**的卡 —— 辅助卡和幻化类不吃。 */
    fuse: {
      name: '熔合', cls: 'buff', q: 'blue', major: '辅助', minor: '火球',
      dmg: null, hits: 1, maxLv: 4,
      openMinorAdd: { minor: '火球', add: [50, 100, 200] },
      desc: '“开幕”：使所有【火球】攻击卡牌伤害+{50/100/200}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-fuse"/></svg>'
    },

    /* 焕生火苗：只给**下一张真正的牌**加连击数（空槽跳过），且那张必须是火球攻击牌。
       ⚠️ 以前是 `list[i + 1]` 字面下一格 —— 空槽是 null，于是"1 号位放焕生、3 号位放火球"
          会整个失效（用户 2026-10-26 报的 bug）。现在统一走 resolve 里的 `nextReal(i)`；
          但中间夹一张**别的牌**仍算"下一张不是它"，按描述失效，不往后找。 */
    revive: {
      name: '焕生火苗', cls: 'buff', q: 'blue', major: '辅助', minor: '火球',
      dmg: null, hits: 1, maxLv: 4,
      nextHitAdd: { minor: '火球', add: [1, 2, 4] },
      desc: '若下一张卡牌是【火球】攻击卡牌，使其连击数+{1/2/4}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-revive"/></svg>'
    },

    /* 幻化之火：和「幻化复刻」同一套做法（copy），只是目标换成**队尾**。
       copy: 'last' 就是这里的唯一开关 —— 别为它另写一条结算分支。 */
    phantom: {
      name: '幻化之火', cls: 'sp', q: 'purple', major: '变化', minor: '火球',
      dmg: null, hits: 1, copy: 'last', maxLv: 4,
      /* 四星（v0.8.36）：和幻化复刻同一套 —— 变成**末位卡牌的 4 星版本**；
         末位那张没有四星就按它能到的最高星。four:'special' = 四星换的是“变成几星”，
         不是再变身一次。 */
      four: 'special', desc4: '战斗开始时，变成末位卡牌的4星版本',
      fourTip: '四星：变成末位卡牌的 4 星版本（它没有四星就变成它能到的最高星）',
      desc: '战斗开始时，变成末位卡牌的{1/2/3}星版本',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-phantom"/></svg>'
    },

    /* 狂暴火焰：**乘法**成长，按"本回合此前打出过的燎原之火张数"累乘。
       ⚠️ 和燎原的起手式一样，不算自己：0 张时不乘、且标 dead（白板得让玩家看见）。 */
    fury: {
      name: '狂暴火焰', cls: 'atk', q: 'gold', major: '攻击', minor: '火球',
      dmg: [100, 200, 400], hits: 1, flameMul: [1.5, 2, 3], maxLv: 4,
      desc: '攻击前，每打出过一张【燎原之火】，本卡牌伤害x{1.5/2/3}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-fury"/></svg>'
    },

    /* ---------- 糖果（第三批，v0.8.26；用户 2026-10-26 从 _cardedit.html 导出的 9 张） ----------

       这一批的数值都照导出的记事本抄，**没有改动**。新增的机制字段见上方「效果字段」表：
         minorAdd {minor,add[]}       糖果派对 —— 所有该分类攻击牌每击 +N（**不限位置**，
                                      和「熔合」只差"不认最左"这一条）
         minorPct {minor,pct[],openPct[]}  糖果盛宴 —— 所有该分类攻击牌 ×(1+p%)，
                                      站最左时用 openPct **替代**（不是叠加）
         nextDmgAdd {minor,add[]}     宝石糖弹 —— 只给下一张牌（跳过空槽）该分类攻击牌每击 +N
         nextPct {minor,add[]}        过载糖弹 —— 只给下一张牌（跳过空槽）该分类攻击牌 ×(1+p%)
         selfPct [pct]                惊叫糖弹 —— 本卡自身 ×(1+p%)
         minorCountPct {minor,pct[]}  糖果连弹 —— 本回合**此前**每打出 1 张该分类卡 +p%
         passDmg true                 蓄能糖弹 —— 把本卡**最终每击伤害**传给下一张攻击牌
         descOpen                     只在"某个位置才生效"的那半句描述（糖果盛宴的「开幕」），
                                      卡面单独包一层 .dneed，备战页按位置决定要不要变暗

       ⚠️ 用户 2026-10-26 明确：第 8 张本来也叫「蓄能糖弹」，同名同品质会让玩家分不清、
          而且两张永远合成不了（合成要同 id），经确认改名为 **过载糖弹**。 */
    candyHit: {
      name: '硬糖弹', cls: 'atk', q: 'gray', major: '攻击', minor: '糖果',
      dmg: [50, 100, 200], hits: 1, maxLv: 4,
      desc: '造成伤害的基础攻击卡牌',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyHit"/></svg>'
    },
    candyGem: {
      name: '宝石糖弹', cls: 'atk', q: 'gray', major: '攻击', minor: '糖果',
      dmg: [25, 50, 100], hits: 1, nextDmgAdd: { minor: '糖果', add: [25, 50, 100] }, maxLv: 4,
      desc: '若下一张卡牌是【糖果】攻击卡牌，使其伤害+{25/50/100}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyGem"/></svg>'
    },
    candyLava: {
      name: '流心糖弹', cls: 'atk', q: 'gray', major: '攻击', minor: '糖果',
      dmg: [12, 24, 49], hits: 2, closeAdd: { dmg: [24, 49, 98], hit: 0 }, maxLv: 4,
      desc: '“谢幕”：攻击前，本卡牌伤害+{24/49/98}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyLava"/></svg>'
    },
    candyParty: {
      name: '糖果派对', cls: 'buff', q: 'blue', major: '辅助', minor: '糖果',
      dmg: null, hits: 1, minorAdd: { minor: '糖果', add: [33, 66, 132] }, maxLv: 4,
      desc: '使所有【糖果】攻击卡牌伤害+{33/66/132}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyParty"/></svg>'
    },
    candyScream: {
      name: '惊叫糖弹', cls: 'atk', q: 'blue', major: '攻击', minor: '糖果',
      dmg: [46, 61, 92], hits: 1, selfPct: [100, 200, 300], maxLv: 4,
      desc: '攻击前，本卡牌伤害+{100/200/300}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyScream"/></svg>'
    },
    candyChain: {
      name: '糖果连弹', cls: 'atk', q: 'blue', major: '攻击', minor: '糖果',
      dmg: [50, 67, 100], hits: 1, minorCountPct: { minor: '糖果', pct: [33, 66, 100] }, maxLv: 4,
      desc: '攻击前，你每打出过一张【糖果】卡牌，本卡牌伤害+{33/66/100}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyChain"/></svg>'
    },
    candyPass: {
      name: '蓄能糖弹', cls: 'atk', q: 'purple', major: '攻击', minor: '糖果',
      dmg: [79, 158, 315], hits: 1, passDmg: true,
      desc: '攻击前，若下一张卡牌是攻击卡牌，将本卡牌的伤害传递给它',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyPass"/></svg>'
    },
    candyOverload: {
      name: '过载糖弹', cls: 'atk', q: 'purple', major: '攻击', minor: '糖果',
      dmg: [75, 150, 300], hits: 1, nextPct: { minor: '糖果', add: [75, 150, 300] }, maxLv: 4,
      desc: '若下一张卡牌是【糖果】攻击卡牌，使其伤害+{75/150/300}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyOverload"/></svg>'
    },
    candyFeast: {
      name: '糖果盛宴', cls: 'buff', q: 'gold', major: '辅助', minor: '糖果',
      dmg: null, hits: 1,
      minorPct: { minor: '糖果', pct: [50, 100, 200], openPct: [66, 132, 266] }, maxLv: 4,
      desc: '使所有【糖果】攻击卡牌伤害+{50/100/200}%',
      /* 「开幕」那半句：**只有站最左才亮**（不站最左时前半句照常生效、照常亮）。
         卡面渲染见 cardEl 的 descOpen 分支，变暗由 paintPrep 按槽位加 .off。 */
      descOpen: '“开幕”：改为+{66/132/266}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-candyFeast"/></svg>'
    },


    /* ============================================================
       基米流派（v0.8.59）：一整套围绕「力量」的卡。
       ------------------------------------------------------------
       力量 = 所有攻击卡牌**每一击** +1 伤害/层。
       本回合涨的那份 nextRound 清空，只有【基米巨人】给的永久保留。
       卡面里的「力量」「开幕」都带引号 → 会自动变成可点的名词气泡（TERMS）。
       ============================================================ */

    /* 利爪：攻击前给自己涨力量 —— 自己也吃到，所以它比同伤害的裸卡强一档 */
    kimiClaw: {
      name: '基米利爪', cls: 'atk', q: 'gray', major: '攻击', minor: '基米',
      dmg: [38, 75, 150], hits: 1, powerAdd: [10, 20, 40], maxLv: 4,
      desc: '攻击前，“力量”+{10/20/40}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiClaw"/></svg>'
    },

    /* 飞扑：纯数值卡，三连击 */
    kimiPounce: {
      name: '基米飞扑', cls: 'atk', q: 'gray', major: '攻击', minor: '基米',
      dmg: [17, 33, 67], hits: 3, maxLv: 4,
      desc: '连击数较高的基础攻击卡牌',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiPounce"/></svg>'
    },

    /* 特调：开幕才加力量（和熔合/灼热同一套「开幕」语义） */
    kimiBrew: {
      name: '基米特调', cls: 'atk', q: 'gray', major: '攻击', minor: '基米',
      dmg: [50, 100, 200], hits: 1, openPowerAdd: [10, 20, 40], maxLv: 4,
      desc: '“开幕”：攻击前，“力量”+{10/20/40}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiBrew"/></svg>'
    },

    /* 巨人：唯一把力量写进**永久**桶的卡 */
    kimiGiant: {
      name: '基米巨人', cls: 'atk', q: 'blue', major: '攻击', minor: '基米',
      dmg: [25, 50, 100], hits: 1, powerKeepAdd: [4, 8, 15], maxLv: 4,
      desc: '攻击前，本局对战“力量”永久+{4/8/15}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiGiant"/></svg>'
    },

    /* 戏法：力量换连击（每 15 点 +1 击） */
    kimiTrick: {
      name: '基米戏法', cls: 'atk', q: 'blue', major: '攻击', minor: '基米',
      dmg: [25, 50, 100], hits: 1, powerHit: 15, maxLv: 4,
      desc: '攻击前，每有15点“力量”，本卡牌连击数+1',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiTrick"/></svg>'
    },

    /* 递增：按**当前**力量**加百分比**（自己那份也是临时的） */
    kimiRise: {
      name: '力的递增', cls: 'buff', q: 'blue', major: '辅助', minor: '基米',
      dmg: null, hits: 1, powerPct: [20, 40, 80], maxLv: 4,
      desc: '使你当前的“力量”+{20/40/80}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiRise"/></svg>'
    },

    /* 老吴：给"此后每张攻击牌"发一份攻击前 +力量（累计器，不是一次性） */
    kimiWarn: {
      name: '老吴警告', cls: 'buff', q: 'purple', major: '辅助', minor: '基米',
      dmg: null, hits: 1, powerWarn: [10, 20, 40], maxLv: 4,
      desc: '使所有攻击卡牌获得【攻击前，“力量”+{10/20/40}】',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiWarn"/></svg>'
    },

    /* 魔法基：所有"获得力量"都吃一份额外百分比；站最左换成更高那档 */
    kimiMagic: {
      name: '魔法基', cls: 'buff', q: 'purple', major: '辅助', minor: '基米',
      dmg: null, hits: 1, maxLv: 4,
      powerExtraPct: [20, 40, 80], powerExtraOpenPct: [25, 50, 100],
      desc: '每次获得“力量”时，额外获得{20/40/80}%',
      descOpen: '“开幕”：改为{25/50/100}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiMagic"/></svg>'
    },

    /* 愤怒基米连打：力量换伤害（每 10 点 +N，五连击，所以每击都加） */
    kimiFury: {
      name: '愤怒基米连打', cls: 'atk', q: 'gold', major: '攻击', minor: '基米',
      dmg: [10, 20, 40], hits: 5, powerPerDmg: { per: 10, add: [8, 15, 30] }, maxLv: 4,
      desc: '攻击前，每有10点“力量”，本卡牌伤害+{8/15/30}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-kimiFury"/></svg>'
    },

    /* ============================================================
       猛击流派（v0.8.64）：整套围绕「蓄力」—— 一个**只作用于下一张攻击牌**的
       百分比池。和力量（每击 +N）、蓄能（+连击）的区别：
         · 层数 × 每层 10% 直接乘**总伤害**（不是每击 +N，也不加连击）；
         · 攻击牌打完**全部消耗**（动能回收除外），所以是"攒一波、打一炮"；
         · 回合结束清零，不进 S（战斗内状态）。
       核心放大器是【我的回合】：让下一张辅助卡"多释放几遍"，多张叠起来是指数级的。
       ============================================================ */

    /* 普通一蓄：最基础的蓄力来源 */
    mightBasic: {
      name: '普通一蓄', cls: 'buff', q: 'gray', major: '辅助', minor: '猛击',
      dmg: null, hits: 1, loadAdd: [5, 10, 20], maxLv: 4,
      desc: '“蓄力”+{5/10/20}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightBasic"/></svg>'
    },

    /* 开幕一蓄：必须站最左，给得比普通一蓄多一点 */
    mightOpen: {
      name: '开幕一蓄', cls: 'buff', q: 'gray', major: '辅助', minor: '猛击',
      dmg: null, hits: 1, openLoadAdd: [6, 12, 24], maxLv: 4,
      desc: '“开幕”：“蓄力”+{6/12/24}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightOpen"/></svg>'
    },

    /* 离别馈赠：谢幕牌 —— 站最右时伤害翻倍 */
    mightFarewell: {
      name: '离别馈赠', cls: 'atk', q: 'gray', major: '攻击', minor: '猛击',
      dmg: [26, 53, 105], hits: 1, closeSelfAdd: [26, 53, 105], maxLv: 4,
      desc: '“谢幕”：攻击前，本卡牌伤害+{26/53/105}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightFarewell"/></svg>'
    },

    /* 认真一蓄：普通一蓄的蓝卡版，层级高、给得多 */
    mightSerious: {
      name: '认真一蓄', cls: 'buff', q: 'blue', major: '辅助', minor: '猛击',
      dmg: null, hits: 1, loadAdd: [10, 20, 40], maxLv: 4,
      desc: '“蓄力”+{10/20/40}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightSerious"/></svg>'
    },

    /* 蓄之真意：按**释放次数**（不是张数）给蓄力 —— 被【我的回合】叠起来之后是主要来源 */
    mightTruth: {
      name: '蓄之真意', cls: 'buff', q: 'blue', major: '辅助', minor: '猛击',
      dmg: null, hits: 1, loadFromSupport: [3, 5, 10], maxLv: 4,
      desc: '每释放过一次辅助卡牌，“蓄力”+{3/5/10}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightTruth"/></svg>'
    },

    /* 终末一击：蓄力越高越疼（加法先叠进 per），再吃蓄力本身的百分比 */
    mightFinal: {
      name: '终末一击', cls: 'atk', q: 'blue', major: '攻击', minor: '猛击',
      dmg: [50, 100, 200], hits: 1, loadHit: { per: 10, add: [4, 8, 16] }, maxLv: 4,
      desc: '攻击前，每有10层“蓄力”，本卡牌伤害+{4/8/16}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightFinal"/></svg>'
    },

    /* 动能回收：打完把蓄力原样还回来 —— 能反复吃同一池蓄力 */
    mightRecover: {
      name: '动能回收', cls: 'atk', q: 'purple', major: '攻击', minor: '猛击',
      dmg: [150, 300, 600], hits: 1, loadRefund: true, maxLv: 4,
      desc: '攻击后返还所有消耗的“蓄力”',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightRecover"/></svg>'
    },

    /* 我的回合：整套的放大器 —— 让下一张辅助卡多释放几遍，多张叠起来是乘法的 */
    mightTurn: {
      name: '我的回合', cls: 'buff', q: 'purple', major: '辅助', minor: '猛击',
      dmg: null, hits: 1, loadExtraReps: [1, 2, 4], maxLv: 4,
      desc: '若下一张卡牌是辅助卡牌，令其释放次数+{1/2/4}',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightTurn"/></svg>'
    },

    /* 力量增幅：把每层的 10% 抬上去（2/4/8 → 12/14/18%），只持续本回合 */
    mightAmp: {
      name: '力量增幅', cls: 'buff', q: 'gold', major: '辅助', minor: '猛击',
      dmg: null, hits: 1, loadStep: [2, 4, 8], maxLv: 4,
      desc: '令每层“蓄力”提供的伤害加成+{2/4/8}%',
      art: '<svg viewBox="0 0 240 160" aria-hidden="true"><use href="#jd-mightAmp"/></svg>'
    }
  };

  /* 连击数：可以是个数字，也可以按等级给数组（额外收获 2/2/3）。
     所有取连击的地方都走这里，别直接读 c.hits。 */
  /* 这张卡最高能到几星。默认 3；`maxLv: 4` = 参与四星
     （v0.8.31 飞弹 6 张、v0.8.35 通用 5 张、v0.8.36 火球 7 张、v0.8.37 糖果 8 张，共 26 张）。 */
  function maxLvOf(c) {
    var n = c && c.maxLv;
    return (n && n > 1) ? Math.min(n, MAX_LV) : 3;
  }

  /* 这张卡在 lv 星时**结算几遍**。
     四星默认 2 遍（「额外释放一次」）；但 `four: 'special'` 的卡四星换的是**别的效果**，
     不是再放一次 —— 目前四张：
       · 升值打击：领掉 3★ 的升星奖励（4 枚金币），之后没有效果；
       · 火焰瓶：领掉 3★ 的升星奖励（4 张 1 星小火苗），之后没有效果；
       · 幻化复刻：变成上一张的 **4 星版本**；
       · 幻化之火：变成**末位**卡牌的 **4 星版本**。
     ⚠️ 只在 resolve 里用，**别在别处按 lv>=4 直接判 2** —— 幻化变身之后要重算一次
        （4★ 幻化变成 4★ 无尽火力，就轮到那张牌打两遍了），所以 reps 是动态的。 */
  function repsOf(lv, c) {
    /* ⚠️ 还要问一句 maxLvOf(c)：resolve 本身不夹星级（夹星级是合成/升级/卡面那些入口的事），
       所以硬塞一个 lv=4 给"只有 3 星"的卡（蓄能糖弹 / 存档异常 / 测试）时，
       别让它莫名其妙打两遍。 */
    if ((lv || 1) < 4 || maxLvOf(c) < 4) return 1;
    return (c && c.four === 'special') ? 1 : 2;
  }

  /* **按等级取卡牌数据的唯一入口**。卡牌数据永远只有 1~3 档：
     四星不提供新数值（用户 2026-10-26：「升级四星不会给卡牌加伤害，只会给卡牌增加
     "额外释放一次"」），所以 4★ 一律读 **3★ 那一档**。
     ⚠️ 别直接写 `arr[dataIdx(lv)]`：4★ 会读到 `undefined`，各处的 `undefined → arr[0]`
        兜底会悄悄变成 1★ 的数值（伤害突然掉回去，比崩了更难查）。 */
  function dataIdx(lv) {
    var n = lv || 1;
    if (n > 3) n = 3;
    if (n < 1) n = 1;
    return n - 1;
  }
  /* 按**真实星级**取档：数组写几档就取几档，星级超了取最后一档。
     只给"四星有自己的数值"的字段用（动能积蓄 / 精准积蓄 这两个卖卡换蓄能的）；
     别的字段仍旧走 dataIdx —— 它们的四星是「额外释放一次」，数值不该变。 */
  function lvIdx(arr, lv) {
    var n = lv || 1;
    if (!arr || !arr.length) return 0;
    if (n < 1) n = 1;
    if (n > arr.length) n = arr.length;
    return n - 1;
  }

  function hitsOf(c, lv) {
    if (!c) return 1;
    if (Array.isArray(c.hits)) {
      var n = c.hits[dataIdx(lv)];
      return n === undefined ? (c.hits[0] || 1) : n;
    }
    return c.hits || 1;
  }

  /* 商店**买价**按品质定（卡牌库没给费用，这是最直接的一一映射）。
     要调就调这张表，别散在代码里。
     —— 灰 2 / 蓝 3 / 紫 4 / 金 5，用户 2026-10-26 再次确认。 */
  var PRICE = { gray: 2, blue: 3, purple: 4, gold: 5 };

  /* 出售**卖价**：按品质 × 等级（1★ / 2★ / 3★ / 4★），抄《出售价格.txt》（2026-10-27 用户更新）。
     灰色 2/3/6/12 · 蓝色 3/5/9/18 · 紫色 4/6/12/24 · 金色 5/8/16/32。
     noLv 卡只有 1 星，取第一档。
     ⚠️ 这是"卖成金币"的唯一一张表。不给币的那几张另有字段，别混进来：
        sellCharge（动能积蓄，换蓄能）/ sellChargePct（精准积蓄，换当前蓄能的 N%）/
        sellGain（蓄势技巧，换卡）。 */
  var SELL = {
    gray: [2, 3, 6, 12],
    blue: [3, 5, 9, 18],
    purple: [4, 6, 12, 24],
    gold: [5, 8, 16, 32]
  };

  /* ============================================================
     商店刷新的**品质概率表**（单位 %，按回合查）—— 来源《商店概率.txt》(2026-10-26 用户给)
     —— 表里只管"这一格出什么品质"；具体是哪张卡，在该品质的池子里**等概率**随机。
     —— 三格共用一张表、各自独立抽，所以"一次刷新出几张金"是二项分布，不是直接指定。
        用户说的「刷 10 次出 1 张金」≈ 单格 3%，「刷 5 次出 1 张」≈ 单格 7%（见 §16.8）。
     —— ⚠️ 这是**目标分布**，不是硬保证：攻击牌保底 / 事件保底 / 事件锁池都会让实测略偏。
        某档在当前池里抽空时，它的权重会归零后重抽（不会拿低品质顶上来充数）。
     —— 逐回合意图（用户原文大意）：
          R2 灰多蓝少、无紫金（典型一次刷出「两灰一蓝」）
          R3 比 R2 蓝更多
          R4 灰蓝持平
          R5 蓝多灰少、紫出现、仍无金
          R6 比 R5 紫更多
          R7 紫较多、金出现（约 10 次刷新出 1 张）
          R8 金升到约 5 次刷新出 1 张
          R9 蓝≈紫、灰≈金 */
  /* 每格抽到什么品质的权重（百分比，一行加起来 = 100）。
     ⚠️ **灰色这一列必须是单调递减**（用户 2026-10-26 要求「灰色缓慢一直下降」）：
        70 → 60 → 50 → 40 → 30 → 22 → 18 → 15，每档降 10 / 10 / 10 / 10 / 8 / 4 / 3。
        曾经写过 50 → 25 的断崖、以及 R9 回到 15 的回升，都被用户点名了 ——
        以后调这张表先看灰色这一列是不是一路往下，别出现回头。
     ⚠️ **紫色这一列必须是等步长的单调递增**（用户 2026-10-26 第二次要求「提升曲线更平滑」）：
        15 → 20 → 25 → 30 → 35，每档**固定 +5**。
        曾经是 15 → 30 → 34.5 → 34.5 → 35（R5→R6 一下 +15，然后三档不动），
        体验上就是「突然紫卡变多，之后再也不变」，被点名。
     **紫色先占固定额度，灰色按自己的曲线走，蓝色是补位**（= 100 − 灰 − 紫 − 金）。
     R9 保持用户定的「蓝紫持平、灰金持平」：蓝 35 = 紫 35、灰 15 = 金 15。 */
  var SHOP_ODDS = {
    1: { gray: 70, blue: 30, purple: 0, gold: 0 },   /* R1 本来就没有商店，兜底同 R2 */
    2: { gray: 70, blue: 30, purple: 0, gold: 0 },
    3: { gray: 60, blue: 40, purple: 0, gold: 0 },
    4: { gray: 50, blue: 50, purple: 0, gold: 0 },
    5: { gray: 40, blue: 45, purple: 15, gold: 0 },
    6: { gray: 30, blue: 50, purple: 20, gold: 0 },
    /* R7 / R8 的金给 3.5 / 7.5 而不是 3 / 7：这是"每格"概率，
       一次刷新三格 → 至少出 1 金的概率 = 1-(1-p)³，3.5% ≈ 每 10 次刷新 1 张、
       7.5% ≈ 每 4.8 次 1 张，正好对上用户说的「10 次 / 5 次」。 */
    7: { gray: 22, blue: 49.5, purple: 25, gold: 3.5 },
    8: { gray: 18, blue: 44.5, purple: 30, gold: 7.5 },
    9: { gray: 15, blue: 35, purple: 35, gold: 15 }
  };
  /* 品质的固定顺序（抽权重时按这个顺序扫，别用 for...in 依赖对象键序） */
  var QS = ['gray', 'blue', 'purple', 'gold'];

  /* 第 round 回合该用哪一行概率；超出表的范围就夹到末行，别返回 undefined */
  function shopOdds(round) {
    return SHOP_ODDS[round] || SHOP_ODDS[9];
  }

  /* 名词表：描述里用引号引出的词，一律到这里查解释 */
  var TERMS = {
    '开幕': '卡牌若放置在手牌队列最左侧，触发的额外效果',
    '谢幕': '卡牌若放置在手牌队列最右侧，触发的额外效果',
    '蓄能': '每 10 层给所有攻击卡牌 +1 连击数。永久存在，过回合不清空',
    '力量': '所有攻击卡牌每一击 +1 伤害（每层，上限 ' + MAX_POWER + ' 层）。回合结束清空，只有【基米巨人】给的永久保留',
    '蓄力': '每层让下一张攻击卡牌的总伤害 +10%（上限 ' + MAX_LOAD + ' 层）。攻击后全部消耗，回合结束清空',
    '积蓄': '【动能积蓄】和【精准积蓄】这两张卡。卖掉它们不给金币，改为提高「蓄能」层数'
  };

  /* ============================================================
     回合表：只有**三档分数线**，没有怪物血量。
     伤害不再被截断 —— 打多少记多少分，够线就额外给币。
     ⚠️ 阈值用 _sim_cards.js 反解，别手调：第 5 回合槽位就封顶 6 个，
        之后分数只能靠**卡牌等级**涨，不能靠数量。
     ============================================================ */
  /* mob 决定这一回合对面站的是谁：'small' 小怪 / 'boss' 精英。
     ⚠️ 现在**只是外观**，不影响任何数值（没有血量，也没有怪物行动）。
        想调哪一回合出 boss，改这里就够，别去 paintBattle 里写条件。

     th   = 三档分数线（来自《关卡分数要求.txt》）
     coin = 够到第 1 / 2 / 3 档**各**给多少币，累加：
            「6/1/1」= 够第一档给 6，再够第二档再加 1，再够第三档再加 1 → 全中一共 8。
     ⚠️ 第 9 回合是最后一回合，**不给金币**（coin 全 0）——
        那一回合打出来的伤害就是玩家的最终分数。 */
  var ROUNDS = [
    { name: '第 1 回合', th: [17, 25, 33], coin: [6, 1, 1], mob: 'small' },
    { name: '第 2 回合', th: [34, 50, 67], coin: [6, 1, 1], mob: 'small' },
    { name: '第 3 回合', th: [308, 460, 612], coin: [6, 1, 1], mob: 'small' },
    { name: '第 4 回合', th: [389, 580, 771], coin: [6, 1, 1], mob: 'boss' },
    { name: '第 5 回合', th: [462, 690, 918], coin: [6, 1, 1], mob: 'small' },
    { name: '第 6 回合', th: [1548, 2310, 3072], coin: [7, 1, 1], mob: 'small' },
    { name: '第 7 回合', th: [1809, 2700, 3591], coin: [7, 1, 1], mob: 'boss' },
    { name: '第 8 回合', th: [2064, 3080, 4096], coin: [7, 1, 1], mob: 'small' },
    { name: '第 9 回合', th: [5166, 7710, 10254], coin: [0, 0, 0], mob: 'boss' }
  ];

  function mobOfRound(r) {
    var row = ROUNDS[r - 1];
    return (row && row.mob) || 'small';
  }

  /* 旧的"全局统一价"（2/3/4）。已被 ROUNDS[].coin 取代，只留作越界时的兜底，
     ⚠️ 别再往这里加值 —— 每回合的价写在上面的表里。 */
  var TIER_COIN = [2, 3, 4];

  /* 这一回合的三档金币。所有"够线给多少币"的地方都走它，别直接摸 TIER_COIN。 */
  function tierCoinOf(round) {
    var row = ROUNDS[round - 1];
    return (row && row.coin) || TIER_COIN;
  }

  function tiersOf(round) {
    return ROUNDS[round - 1].th;
  }

  /* ============================================================
     事件（每回合开始二选一）
     ------------------------------------------------------------
     文案见 `事件.txt`。**每个回合从自己那张候选表里随机抽 2 个**，玩家点一个，
     效果立刻生效（`chooseEvent`）。来源只有这一处，别在别处写死事件名。

     kind = 'gift'  礼盒：白给 3 张灰卡 + 把商店池锁死成「通用 + 本系」
     kind = 'shop'  夜市 / 必现 / 复制：开启本回合商店，再加一份额外好处

     ⚠️ 跨回合的只有 `filter`（礼盒那条"选择之后商店便只会刷新…"是用户原话，
        属于"过回合清空"规则的特殊说明）。其余 coins/free/copy/minQ 都是**本回合**的。
     ⚠️ 「开启一轮商店」是这些事件的核心效果 —— 商店开不开由它决定，
        别再按回合号写死（那是旧方案 `SHOP_ROUNDS`，已废弃）。
     ============================================================ */
  var EVENTS = {
    giftFire: {
      name: '火球礼盒', kind: 'gift', minor: '火球',
      desc: '随机获得 1 张卡牌和 2 张【火球】卡牌，商店里【火球】卡牌的出现概率大幅提升',
      note: '三张都是灰色、不含飞弹；之后商店只刷通用和火球'
    },
    giftMissile: {
      name: '飞弹礼盒', kind: 'gift', minor: '飞弹',
      desc: '随机获得 1 张卡牌和 2 张【飞弹】卡牌，商店里【飞弹】卡牌的出现概率大幅提升',
      note: '三张都是灰色、不含火球；之后商店只刷通用和飞弹'
    },
    /* 糖果礼盒（v0.8.26）：不加它的话，糖果批 9 张卡**一局都刷不出来** ——
       礼盒会把商店整局锁成「通用 + 本系」，选火球/飞弹就等于把糖果挡在门外。 */
    giftCandy: {
      name: '糖果礼盒', kind: 'gift', minor: '糖果',
      desc: '随机获得 1 张卡牌和 2 张【糖果】卡牌，商店里【糖果】卡牌的出现概率大幅提升',
      note: '三张都是灰色、不含火球和飞弹；之后商店只刷通用和糖果'
    },
    /* 基米礼盒（v0.8.59）：和另外三个同规格。它这一系围绕「力量」——
       开局发的三张灰卡（利爪 / 飞扑 / 特调）都自带力量成长，正好撑起前期。 */
    giftKimi: {
      name: '基米礼盒', kind: 'gift', minor: '基米',
      desc: '随机获得 1 张卡牌和 2 张【基米】卡牌，商店里【基米】卡牌的出现概率大幅提升',
      note: '三张都是灰色、不含其它小类；之后商店只刷通用和基米'
    },
    /* 猛击礼盒（v0.8.64）：和另外四个同规格。这一系全靠「蓄力」滚雪球 ——
       开局发的三张灰卡（普通一蓄 / 开幕一蓄 / 离别馈赠）正好能自己转起来。 */
    giftMight: {
      name: '猛击礼盒', kind: 'gift', minor: '猛击',
      desc: '随机获得 1 张卡牌和 2 张【猛击】卡牌，商店里【猛击】卡牌的出现概率大幅提升',
      note: '三张都是灰色、不含其它小类；之后商店只刷通用和猛击'
    },
    night3: {
      name: '三金夜市', kind: 'shop', coins: 3,
      desc: '开启一轮商店，额外获得 3 金币'
    },
    night4: {
      name: '四新夜市', kind: 'shop', free: 4,
      desc: '开启一轮商店，额外获得 4 次免费刷新'
    },
    night10: {
      name: '十新夜市', kind: 'shop', free: 10,
      desc: '开启一轮商店，额外获得 10 次免费刷新'
    },
    night8: {
      name: '八金夜市', kind: 'shop', coins: 8,
      desc: '开启一轮商店，额外获得 8 金币'
    },
    copy3: {
      name: '三购复制', kind: 'shop', copy: 3,
      desc: '开启一轮商店，购买前 3 张卡牌时均可额外获得 1 张'
    },
    mustPurple: {
      name: 'A级必现', kind: 'shop', minQ: 'purple',
      desc: '开启一轮商店，商店每次刷新都至少包含 1 张紫色品质以上的卡牌'
    },
    mustGold: {
      name: 'S级必现', kind: 'shop', minQ: 'gold',
      desc: '开启一轮商店，商店每次刷新都至少包含 1 张金色品质的卡牌'
    }
  };

  /* 每回合的候选池（直接照 事件.txt 抄）。池子里不足 2 个时全部上桌。 */
  var ROUND_EVENTS = {
    1: ['giftFire', 'giftMissile', 'giftCandy', 'giftKimi', 'giftMight'],
    2: ['night3', 'night4'],
    3: ['night10', 'night8', 'copy3'],
    4: ['night3', 'night4'],
    5: ['night3', 'night4'],
    6: ['night10', 'night8', 'copy3', 'mustPurple'],
    7: ['night3', 'night4'],
    8: ['night3', 'night4'],
    9: ['night10', 'night8', 'copy3', 'mustGold']
  };

  /* ============================================================
     二、纯逻辑：结算
     ============================================================ */

  /* 输入出战顺序，输出战斗日志。
     list 的每一项是 { id, lv }（也兼容直接传 id 字符串，按 1 级算），空槽传 null。
     opt: { charge 蓄能层数, rng 随机源（给"50% 获得"这类用） } —— 都可省略。
     **不读全局状态、不改任何东西** —— 测试和模拟脚本都直接调它。

     ⚠️ 跟旧版最大的区别：**没有血量上限**。每一击的伤害原样累加成分数，
        不再 `Math.min(剩余血量, 伤害)`，也不会因为"怪被打死"而截断后面的卡。
     ⚠️ 得到的卡（开幕式/谢幕式获得）不打进当前这场：放进返回值 gain，
        由 applyResult 在结算后塞进手牌。resolve 自己仍然是纯的。 */
  /* ---------- 单张卡的加伤计算（**唯一实现**） ----------
     给"第 k 格"和一份**状态快照**，算出它此刻出手的 per / times。
     两个调用方，必须共用这一份：
       ① resolve() 主循环 —— 传真实状态，结算真伤害
       ② playback() 演出层 —— 传日志里的 snap 快照，算"还没出手的卡**此刻**值多少"
     为什么抽出来：演出要**逐张揭示**数值（熔合生效后，后面的牌只该涨熔合那部分，
     不该提前把燎原/狂暴的最终值全亮出来），而这个"重算"必须和结算逐位相同，
     否则就会出现"卡面写 150、打出来 300"。
     ⚠️ 纯函数：不写 st、不改任何状态。nextHit 的"用掉"和 flameNow 的 "++"
        由调用方看 o.usedNextHit / o.flameUp 自己做 —— 在这里改会把预览算错。
     返回 { per, times, parts[], dead, usedNextHit, flameUp }：
       parts = 要追加到 note 的说明，**顺序必须和旧版逐字符一致**（卡面文案靠它）。 */
  function hitCalc(c, lv, k, st) {
    var per = c.dmg[dataIdx(lv)];
    if (per === undefined) per = c.dmg[0];       /* noLv 卡只有一档，别让越界变 NaN */
    var times = hitsOf(c, lv) + (st.bonus || 0);
    var charge = st.charge || 0;
    /* 四星的第几遍（v0.8.34）：1 = 第一遍；2 = 第二遍。
       语义（用户 2026-10-27 定）：「第二次释放**又吃到了一次卡片效果**」——
       第二遍不是从零重算，而是**接着第一遍的加成再叠一层**：
       无尽火力第 1 遍 64 + 999×16 = 16048，第 2 遍 64 + 999×16×2 = 32032。
       ⚠️ 只作用于「加到自己伤害上」的效果（下方 open / close / chargeAdd / chargePer / selfPct）。
          「加给别人」的一律不加倍 —— 追击指令第二遍给的是 +132（不是 +264），
          汇能/额外收获第二遍就是再给一张卡，那才是"再放一次"。
       ⚠️ 预览（refreshPreview）不传这个字段 → 恒为 1，卡面逐张揭示显示的是**第一遍**的数。 */
    var selfMul = st.selfMul || 1;
    /* 猛击流派（v0.8.64）：蓄力层数 + 力量增幅抬出来的"每层百分比"（默认 0 = 每层 10%）。
       蓄力是**乘总伤害**的百分比，不是每击 +N —— 和力量(每击+N)/蓄能(+连击)分属三种口径。 */
    var load = st.load || 0;
    var loadStep = st.loadStep || 0;
    /* 这一击时真正生效的力量 = 累加器 + 老吴给这一张的份额。
       ⚠️ 四处都要读**同一个 pw**（伤害 / 戏法连击 / 愤怒加伤），别各读各的。 */
    var pw = (st.power || 0) + (st.warn || 0);
    if (pw > MAX_POWER) pw = MAX_POWER;
    var o = { per: per, times: times, parts: [], dead: false, usedNextHit: false, flameUp: false };

    /* 加法顺序是硬规则：**所有加法先堆进 per，百分比/倍数最后乘**（见 resolve 的注释）。 */

    /* 追击指令：加到**每一击**上（不是总伤害） */
    if (st.atkAdd > 0) { o.per += st.atkAdd; o.parts.push('追击 +' + st.atkAdd); }

    /* 力量（基米流派）：**每一击** +力量，和追击/熔合同层 —— 先加法进 per，百分比最后乘。 */
    if (pw > 0) { o.per += pw; o.parts.push('力量 +' + pw + '（每击）'); }

    /* 基米戏法：每 15 点力量 +1 连击（读的是含老吴份额的力量）。
       ⚠️ 加到 o.times 上。v0.8.65 起连击不封顶，加多少就是多少。 */
    if (c.powerHit && pw > 0) {
      var phN = Math.floor(pw / c.powerHit);
      /* ⚠️ 这份连击是**加到自己身上**的，四星第二遍要跟着 selfMul 再叠一层（v0.8.63）：
         力量 9999 时 666 点 → 第二遍 +1332，基础 1 击 → 1333。
         ⚠️ v0.8.65 起连击不再封顶（原来会被压在 1001），1333 就是最终值。
         用户 2026-10-28 对账：第一遍 667、第二遍 1001（他先算成 999，后来确认上限是 1001）。 */
      var phAdd = phN * selfMul;
      if (phAdd > 0) {
        o.times += phAdd;
        o.parts.push('力量 +' + phAdd + ' 连击' + (selfMul > 1 ? '（叠 ' + selfMul + ' 层）' : ''));
      }
    }

    /* 愤怒基米连打：每 10 点力量，本卡伤害 +N（每一击都加） */
    if (c.powerPerDmg) {
      var ppd = c.powerPerDmg, ppdN = ppd.add[dataIdx(lv)];
      if (ppdN === undefined) ppdN = ppd.add[0];
      var ppdK = Math.floor(pw / (ppd.per || 10));
      if (ppdK > 0) { o.per += ppdK * ppdN; o.parts.push('力量 ' + ppdK + ' 档 +' + ppdK * ppdN); }
    }

    /* 分类加伤（熔合 / 糖果派对）：**按小类各记一份**。
       ⚠️ v0.8.26 从「一个数字 + 一个 tag」改成 { 小类: {n, tag} }：
          以前两套不同小类的加伤卡同时在队列里时，后一张会把 tag 顶掉，
          于是前一类攒下的数字被算到后一类头上（糖果派对 + 熔合 同时在场就会踩）。
       tag 是"谁给的"（熔合 / 卡名），日志文案直接用它，所以熔合那条仍是原来的字。 */
    var ma = st.minorAdds && st.minorAdds[c.minor];
    if (ma && ma.n > 0) { o.per += ma.n; o.parts.push(ma.tag + ' +' + ma.n); }

    /* 承接上一张传过来的伤害（蓄能糖弹）。**不算连击**，只是每击变大。
       ⚠️ 它**不进 `o.per` 的加法**，而是单独滚（v0.8.30，用户 2026-10-26 定的规则）：
          承接过来的金额是"上一张的**最终**伤害"，里面**已经吃过全场加成**（糖果盛宴）了。
          再让本卡的全场加成把它乘一遍，等于同一份加成算两次 —— 实测那套 6 张 3★ 阵容里
          这一条直接把 4 万放大成 822 万（用户算出 26.8 万，差 30 倍）。
          现在的规则：**承接只跟着"收牌自己的百分比"滚**（惊叫 +X% / 连弹的层数 / 过载给的 +X% /
          燎原狂暴），**不吃 `pctBoost`（糖果盛宴这类全场加成）**，最后再加回 per。
          见下面百分比那段里每一处的 `passN *=`。 */
    var passN = 0;
    if (st.pass && st.pass.slot === k && st.pass.n > 0) {
      passN = st.pass.n;
      o.parts.push('承接 +' + passN);
    }
    /* 下一张牌吃到的加伤（宝石糖弹）。按 slot 认，天生不会漏给第三张。 */
    if (st.nextDmg && st.nextDmg.slot === k && st.nextDmg.n > 0) {
      o.per += st.nextDmg.n; o.parts.push('宝石糖 +' + st.nextDmg.n);
    }

    /* 焕生火苗：只作用一格，调用方用完要清掉 */
    if (st.nextHit && st.nextHit.slot === k && st.nextHit.n > 0) {
      o.times += st.nextHit.n;
      o.parts.push('焕生 +' + st.nextHit.n + ' 连击');
      o.usedNextHit = true;
    }

    /* 伤能转换：蓄能严格大于阈值才生效，效果是每击再叠一份 */
    if (c.chargeAdd) {
      var ca = c.chargeAdd, caN = ca.add[dataIdx(lv)];
      if (caN === undefined) caN = ca.add[0];
      caN *= selfMul;               /* 四星第二遍再叠一份（v0.8.34） */
      if (charge > ca.above) { o.per += caN; o.parts.push('「蓄能」充足 +' + caN); }
      else { o.dead = true; o.parts.push('「蓄能」不足 ' + (ca.above + 1) + ' 层，加成没生效'); }
    }

    /* 无尽火力：**每满 10 层**蓄能叠一份（分段线性，不是二元开关） */
    if (c.chargePer) {
      var step = Math.floor(charge / 10);
      var cpN = c.chargePer[dataIdx(lv)];
      if (cpN === undefined) cpN = c.chargePer[0];
      if (step > 0) {
        var cpAdd = step * cpN * selfMul;    /* 四星第二遍再叠一份（v0.8.34） */
        o.per += cpAdd; o.parts.push('蓄能 ' + step + ' 档 +' + cpAdd);
      }
      else { o.dead = true; o.parts.push('「蓄能」不足 10 层，本卡没有加成'); }
    }

    /* 终末一击（猛击）：每有 10 层「蓄力」，本卡**每击** +N —— 加法，进 per。
       ⚠️ 它和下面那段"蓄力 ×层数%"是两个不同的东西：这里加固定值，那里乘总伤害；
          所以这张卡**两样都吃**（先加、再乘），这是用户 2026-10-29 定的口径。 */
    if (c.loadHit) {
      var lhPer = c.loadHit.per || 10;
      var lhN = c.loadHit.add[dataIdx(lv)];
      if (lhN === undefined) lhN = c.loadHit.add[0];
      var lhK = Math.floor(load / lhPer);
      if (lhK > 0) {
        var lhAdd = lhK * lhN * selfMul;
        o.per += lhAdd; o.parts.push(
          '蓄力 ' + lhK + ' 档 +' + lhAdd);
      } else {
        /* ⚠️ 不标 dead：攻击照打出去了，只是没有这份加成。4★ 第二遍必然走到这里
           （第一遍已经把蓄力消耗光了），标 dead 会让卡面常态变暗、玩家当成 bug。 */
        o.parts.push('「蓄力」不足 ' + lhPer + ' 层，本卡没有加成');
      }
    }

    /* 开幕加伤（⚠️ 必须真的加：早期版本只写日志没动 per，v0.6.2 才修） */
    if (c.open) {
      if (k === st.firstReal) { o.per += c.open * selfMul; o.parts.push('开幕 +' + c.open * selfMul); }
      else { o.dead = true; o.parts.push('「开幕」没生效：这张牌不在最左'); }
    }
    /* 谢幕加伤：close 是固定值，closeAdd 是「按等级加伤 + 可带 +N 连击」 */
    if (c.close || c.closeAdd) {
      if (k === st.closeReal) {
        if (c.close) { o.per += c.close * selfMul; o.parts.push('谢幕 +' + c.close * selfMul); }
        if (c.closeAdd) {
          var cdN = c.closeAdd.dmg[dataIdx(lv)];
          if (cdN === undefined) cdN = c.closeAdd.dmg[0];
          cdN *= selfMul;                 /* 四星第二遍再叠一份（v0.8.34）；连击不叠 */
          o.per += cdN;
          var cdHit = c.closeAdd.hit || 0;
          o.times += cdHit;
          o.parts.push('谢幕 +' + cdN + (cdHit ? '、连击 +' + cdHit : ''));
        }
      } else { o.dead = true; o.parts.push('「谢幕」没生效：这张牌不在最右'); }
    }
    /* 离别馈赠（猛击）：「谢幕」时**攻击前**本卡伤害 +N（就是卡面那个翻倍）。
       单独一个字段而不是复用 close：close 是固定值，这张是按等级取档。 */
    if (c.closeSelfAdd) {
      if (k === st.closeReal) {
        var csN = c.closeSelfAdd[dataIdx(lv)];
        if (csN === undefined) csN = c.closeSelfAdd[0];
        var csAdd = csN * selfMul;
        o.per += csAdd; o.parts.push('谢幕 +' + csAdd);
      } else { o.dead = true; o.parts.push('「谢幕」没生效：这张牌不在最右'); }
    }
    /* ---------- 以下全是**百分比**，必须在所有加法之后（顺序：自身 → 计数 → 承接 → 全场 → 火焰） ---------- */

    /* 「蓄力」（猛击）：每层 +10%（【力量增幅】把它抬到 12 / 14 / 18%）→ 乘的是**总伤害**。
       ⚠️ 四星第二遍再叠一层（selfMul）—— 但攻击牌第一遍打完就把蓄力清空了，
          所以实际上只有【动能回收】（打完返还）的第二遍能吃到 ×2。
       ⚠️ 承接的份额也乘：蓄力加的是"这张卡造成的总伤害"，承接过来的那部分就在其中。 */
    var ldMul = 1;
    if (load > 0) {
      var ldEach = 10 + loadStep;
      ldMul = 1 + (load * ldEach * selfMul) / 100;
      o.per = o.per * ldMul;
      passN *= ldMul;
      o.parts.push('蓄力 ' + load + ' 层 ×' + (Math.round(ldMul * 100) / 100) + '（每层 +' + ldEach + '%）');
    }
    /* 惊叫糖弹：本卡自身 +N%（乘的是"含前面所有加成"的当前每击伤害） */
    if (c.selfPct) {
      var sp0 = c.selfPct[dataIdx(lv)];
      if (sp0 === undefined) sp0 = c.selfPct[0];
      var sp = sp0 * selfMul;   /* 四星第二遍百分比也再叠一份（v0.8.34） */
      o.per = o.per * (1 + sp / 100);
      passN *= (1 + sp / 100);      /* 承接的份额照吃"收牌自己的"加成 */
      o.parts.push('惊叫 +' + sp + '%');
    }
    /* 糖果连弹：本回合**此前**打出过的该分类卡张数 × N%（自己不算） */
    if (c.minorCountPct) {
      var mcp = c.minorCountPct, mcpN = mcp.pct[dataIdx(lv)];
      if (mcpN === undefined) mcpN = mcp.pct[0];
      var cn = st.minorCount || 0;
      if (cn > 0) {
        /* ⚠️ `* selfMul`：4★ 连弹的第二遍要再叠一份（用户 2026-10-27 对账时定的，
           4★ 连弹：第一遍 +4×100%=+400%（×5）、第二遍 +800%（×9））。 */
        var cnAdd = mcpN * selfMul * cn;
        o.per = o.per * (1 + cnAdd / 100);
        passN *= (1 + cnAdd / 100);
        o.parts.push('糖果 ×' + cn + '：+' + cnAdd + '%');
      } else { o.dead = true; o.parts.push('前面还没打出过【' + mcp.minor + '】卡牌，加成没生效'); }
    }
    /* 过载糖弹：上一格专门给本卡的 +N%（只对它指定的那一格生效） */
    if (st.nextPct && st.nextPct.slot === k && st.nextPct.pct > 0) {
      o.per = o.per * (1 + st.nextPct.pct / 100);
      passN *= (1 + st.nextPct.pct / 100);
      o.parts.push('过载 +' + st.nextPct.pct + '%');
    }
    /* 糖果盛宴：全场该分类攻击牌 ×(1+p%)；多张**累乘**（倍数在 resolve 里乘好传进来）。
       ⚠️ **承接的份额不吃这一条**（v0.8.30）：承接的金额是上一张的**最终**伤害、里面已经含过
          盛宴了，再乘一次就是同一份加成算两遍（用户那套 3 盛宴阵容 26.8 万 → 822 万）。 */
    if (st.pctBoost && st.pctBoost.mul > 1 && c.minor === st.pctBoost.minor) {
      o.per = o.per * st.pctBoost.mul;
      o.parts.push('盛宴 ×' + (Math.round(st.pctBoost.mul * 100) / 100));
    }

    /* 燎原之火：按"本回合此前打出过的张数"给**百分比**加成（所有加法之后） */
    if (c.flameGrow) {
      var fp = c.flameGrow[dataIdx(lv)];
      if (fp === undefined) fp = c.flameGrow[0];
      if (st.flameNow > 0) {
        var addPct = fp * st.flameNow;
        /* 四星第二遍把**同一个倍率再乘一次**（用户 2026-10-27 对账：3★ 燎原 flameNow=3 时
           第一遍 400×13=5200、第二遍 400×13²=67600）。
           ⚠️ 是 `pow(1+p, selfMul)` 而不是 `1 + p*selfMul` —— 后者会算成 +2400%（×25），对不上。 */
        var wlMul = Math.pow(1 + addPct / 100, selfMul);
        o.per = o.per * wlMul;
        passN *= wlMul;                /* 燎原是"本卡自己的"成长，承接的份额跟着涨 */
        o.parts.push('燎原 ×' + (st.flameNow + 1) + '：+' + Math.round((wlMul - 1) * 100) + '%');
      } else o.parts.push('第 1 张燎原之火，基础伤害');
      o.flameUp = true;
    }
    /* 狂暴火焰：每打出过一张燎原之火就**乘一次**（累乘），复用 flameNow */
    if (c.flameMul) {
      var fm = c.flameMul[dataIdx(lv)];
      if (fm === undefined) fm = c.flameMul[0];
      if (st.flameNow > 0) {
        /* 四星第二遍再乘一次 → 指数 ×selfMul（用户 2026-10-27：flameNow=4、×3 时
           第一遍 3^4=81 → 32400、第二遍 3^8=6561 → 2624400）。 */
        var mul = Math.pow(fm, st.flameNow * selfMul);
        o.per = o.per * mul;
        passN *= mul;
        o.parts.push('狂暴 ×' + (Math.round(mul * 100) / 100) + '（' + st.flameNow + ' 张燎原）');
      } else { o.dead = true; o.parts.push('本回合还没打出过【燎原之火】，倍数没生效'); }
    }

    /* 把"承接"那份额加回来。它只在上面几处"自己的百分比"里滚过，**没吃全场加成**。
       放在最后、只 round 一次，避免中途取整把误差滚大。 */
    /* 只在**最后**四舍五入一次（v0.8.39）：以前每个百分比步骤都 Math.round，
       一路乘下来会和手算差出几十点（用户 2026-10-27 拿 3 盛宴 + 过载 + 连弹 对账，
       程序 8,680,320、他算 8,680,350）。保持浮点到最后，和玩家按计算器的顺序一致。 */
    o.per = Math.round(o.per + passN);

    /* 这里原来是「每击 9,999,999 / 连击 1001」的封顶，v0.8.65 按用户要求删掉了。
       现在 `o.per` / `o.times` 就是最终值，resolve 的 `dmg = per × times` 直接用它。
       ⚠️ 以后要加任何"总数"限制，也只许加在 buff 层数上（蓄能/力量/蓄力），别再来封卡牌数字。 */

    return o;
  }

  function resolve(list, opt) {
    opt = opt || {};
    var bonus = Math.floor((opt.charge || 0) / 10);   /* 每 10 层蓄能 = 全体攻击牌 +1 连击 */
    var log = [], score = 0, coins = 0, gains = [];
    var firstReal = -1;      /* 第一个有牌的格子 —— 「开幕」只认这个位置 */
    var closeReal = -1;      /* 最后一个有牌的格子 —— 「谢幕」只认这个位置 */
    var lastIt = null;       /* 队尾那张本体（「幻化之火」的复刻目标） */
    var prev = null;         /* 上一张**有牌**的卡（幻化复刻拿它来复制；含无伤害的辅助卡，v0.8.29 起） */
    var atkAdd = 0;          /* 「追击指令」攒下的：后面每张攻击牌**每一击** +N */
    /* 「熔合」/「糖果派对」攒下的：**按小类分开记**，{ 小类: { n, tag } }。
       ⚠️ 以前是一个数字 + 一个标签，两套不同小类的加伤卡同时在队列里就会串味
          （后一张把标签顶掉，前一类攒的数字算到后一类头上）。v0.8.26 改成分表。
       atkAdd 只管它之后的，这里管**全场同小类**（结算从左往右，所以实际只影响后面）。 */
    var minorAdds = {};
    /* 「焕生火苗」攒下的：只作用于**紧邻的下一格**，所以带 slot 号，
       处理到那一格时才取出用掉（用掉即清零，免得影响更后面的牌）。 */
    var nextHit = { slot: -1, n: 0 };
    /* 糖果批（v0.8.26）：都按 slot 认"下一张真正的牌"（空槽由 nextReal 跳过），不会漏到第三张 */
    var nextDmg = { slot: -1, n: 0 };     /* 宝石糖弹：+N 伤害 */
    var nextPct = { slot: -1, pct: 0 };   /* 过载糖弹：+N% */
    var passDmg = { slot: -1, n: 0 };     /* 蓄能糖弹：把上一格的每击伤害接过来 */
    /* 糖果盛宴：全场【糖果】攻击牌的乘数（多张累乘）。minor 一起带着，
       以后要做"别的分类的盛宴"直接换 minor 就行。 */
    var feast = { minor: '', mul: 1 };
    /* 本回合**此前**打出过几张指定小类的卡（糖果连弹用）。
       和 flameNow 同规格：只数本回合、从 0 起、不接任何全局状态。 */
    var minorCount = 0;

    /* ---------- 力量（v0.8.59 基米流派）----------
       语义：**所有攻击卡牌每一击 +1 伤害/层**（用户 2026-10-28 定）。
       opt.power = 入场时的总力量（永久 + 本回合临时）。
       ⚠️ 它是个**累加器**，不是像 charge 那样全程不变的数：几张卡会在出手前给自己加力量，
          所以每张牌都要重新读 `power`，别在开头算一次就锁死。
       ⚠️ 新涨的默认进"本回合"桶；只有 keep=true 的那笔（基米巨人）回永久桶。 */
    var power = opt.power || 0;
    if (power < 0) power = 0;
    if (power > MAX_POWER) power = MAX_POWER;
    var powerStart = power;   /* 夹过之后的起点：增量要相对它算，别用 opt.power（可能越界） */
    var powerKeep = 0;          /* 本次结算里"永久"那部分 */
    var powerWarn = 0;          /* 老吴警告：此后每张攻击牌攻击前 +N 力量 */
    var powerExtra = 0;         /* 魔法基：每次获得力量额外 +N%（站最左换成开门那档） */
    /* ---------- 猛击流派（v0.8.64）----------
       load       = 当前「蓄力」层数（**只在战斗内**，不进 S）；
       loadStep   = 【力量增幅】把每层从 10% 抬上去的量（只在本次结算内有效）；
       buffReps   = 【我的回合】攒下的"下一张辅助卡额外释放次数"；
       supportUsed= 本回合**释放过**的辅助卡次数（蓄之真意按它算，注意是次数不是张数）。 */
    var load = opt.load || 0;
    if (load < 0) load = 0;
    if (load > MAX_LOAD) load = MAX_LOAD;
    var loadStep = opt.loadStep || 0;
    var buffReps = 0;
    var supportUsed = 0;
    /* 所有"获得力量"都走这里，魔法基的额外加成不会漏。
       ⚠️ 返回值是**实际涨了多少**（封顶后可能小于 v+ex）：
          日志、演出、"永久桶" 三处都得用实际值，否则 9999 之后还会显示 +40。
       ⚠️ `powerCapped` 每次调用先清，涨的时候被夹住才置 true（卡面文案靠它说"封顶"）。 */
    var powerCapped = false;
    function gainPower(v, keep) {
      powerCapped = false;
      if (!v) return 0;
      /* 魔法基的额外份**不单独取整**（v0.8.63）：v 和 ex 都保持浮点，加完只 floor 一次。
         以前 Math.round(v*ex) 会先把 base 抹成整数再乘，272×0.8 那一档会算成 926 而不是 924
         （用户 2026-10-28 拿 80 起手 + 递增 4★ 对账）。层数没有小数，末尾向下取整。 */
      var ex = powerExtra > 0 ? v * powerExtra / 100 : 0;
      var before = power, next = before + Math.floor(v + ex);
      if (next > MAX_POWER) { next = MAX_POWER; powerCapped = true; }
      if (next < 0) next = 0;
      power = next;
      var got = next - before;
      if (keep) powerKeep += got;
      return got;
    }

    /* 蓄力：唯一入口（和 addCharge / applyPower 一个道理，别在别处手写 `load += n`）。
       返回**实际涨了多少**（封顶后可能小于 n），日志/演出都用实际值。 */
    function gainLoad(n) {
      if (!n) return 0;
      var before = load;
      load = Math.min(MAX_LOAD, load + n);
      return load - before;
    }

    /* 力量卡那几条共用：涨到 0（封顶）时要说清楚是封顶，
       不能写「+0」（玩家会当 bug），也不能像递增那样误报"当前没有力量"。 */
    function applyPower(label, gain, keep) {
      var got = gainPower(gain, keep);
      if (got > 0) put(label + ' +' + got + (powerCapped ? '（封顶 ' + MAX_POWER + '）' : ''));
      else put('力量已封顶（上限 ' + MAX_POWER + '）');
      return got;
    }

    /* 某小类的加伤累加：同小类累加、记住是谁给的（日志文案用它，熔合那条保持原字） */
    function bumpMinorAdd(minor, n, tag) {
      var e = minorAdds[minor] || (minorAdds[minor] = { n: 0, tag: tag });
      e.n += n; e.tag = tag;
    }
    /* 日志快照必须**深拷一份**：minorAdds 是循环里一直改的对象，
       直接塞引用会让前面那些 log 的 snap 读到后面的新值（逐张揭示会跳数）。 */
    function snapMinorAdds() {
      var out = {};
      for (var sk in minorAdds) if (minorAdds.hasOwnProperty(sk)) {
        out[sk] = { n: minorAdds[sk].n, tag: minorAdds[sk].tag };
      }
      return out;
    }
    /* 「燎原之火」的成长计数：**本回合内**此前已经打出去几张。
       ⚠️ 卡牌效果默认过回合清空（全局只有 buff 例外），所以这里从 0 起，
         不接任何全局状态 —— 别再给它加 S.xxx 的持久化。
       不含自己这张 —— 第一张打基础伤害，第二张才开始 +(1×pct)%。 */
    var flameNow = 0;
    var i, it, c;

    for (i = 0; i < list.length; i++) {
      it = list[i];
      if (!it) continue;
      if (firstReal < 0) firstReal = i;
      closeReal = i;
      lastIt = it;
    }

    /* 从 from 往后还有没有"打得出伤害"的牌（含幻化复刻，它会复制成一次攻击）。
       追击指令靠它判断自己是不是白放 —— 放队尾就等于空过。 */
    function laterHasDmg(from) {
      for (var k = from + 1; k < list.length; k++) {
        var t = list[k];
        if (!t) continue;
        var cid = typeof t === 'string' ? t : t.id;
        var cc = CARDS[cid];
        if (cc && (cc.dmg || cc.copy)) return true;
      }
      return false;
    }

    /* **下一张真正的牌**：跳过空槽。
       用户 2026-10-26 报的 bug —— 把"给下一张加成"的卡放 1 号位、受益的卡放 3 号位，
       中间空着，效果就整个失效了。原因是 order() 会把空槽留成 null，
       `list[i + 1]` 摸到的是 null 而不是下一张牌。
       ⚠️ 只跳**空槽**，不跳"有牌但类型/小类不对"的那张：
          描述写的是"下一张卡牌"，中间夹一张辅助卡就该按描述失效（标 dead），
          别偷偷往后找 —— 那会让"下一张"变得不可预测。 */
    function nextReal(from) {
      for (var k = from + 1; k < list.length; k++) {
        if (list[k]) return k;
      }
      return -1;
    }

    /* 从 from 往后还有没有指定小类、**打得出伤害**的牌（糖果派对/糖果盛宴用：
       加了没人吃就是白放，要标 dead）。 */
    function laterHasMinor(from, minor) {
      for (var k = from + 1; k < list.length; k++) {
        var t = list[k];
        if (!t) continue;
        var cc = CARDS[typeof t === 'string' ? t : t.id];
        if (cc && cc.dmg && cc.minor === minor) return true;
      }
      return false;
    }

    /* 这一格"吃不吃得到辅助卡的加成"—— 只给演出层算粒子落点用（见 playback 的 sprayTo）。
       有伤害表的算；幻化卡会变成攻击牌，保守地也算进去（多飞一格粒子不亏）。
       ⚠️ 别拿它做真实判定：真判定在 hitCalc 里，这里只决定"粒子往哪飞"，
          两套逻辑分开是故意的 —— 演出错一格只是不好看，判定错一格是数值 bug。 */
    function eatsBuff(idx) {
      var t = list[idx];
      if (!t) return false;
      var cc = CARDS[typeof t === 'string' ? t : t.id];
      return !!(cc && (cc.dmg || cc.copy));
    }

    /* 50% 那种：没给随机源时按"成功"算（模拟脚本取的是上界，别拿它当期望值） */
    function rollGain(g) {
      if (!g || g.chance === undefined || g.chance >= 1) return true;
      return opt.rng ? (opt.rng() < g.chance) : true;
    }

    for (i = 0; i < list.length; i++) {
      it = list[i];
      if (!it) continue;
      var id = typeof it === 'string' ? it : it.id;
      var lv = (typeof it === 'object' && it.lv) || 1;
      c = CARDS[id];
      if (!c) continue;

      /* ---------- 四星：**额外释放一次**（v0.8.31） ----------
         用户 2026-10-26：「升级四星不会给卡牌加伤害，只会给卡牌增加一个效果
         "卡牌额外释放一次"（释放后还会再释放一次，不仅再攻击一次，其效果也会再生效一次）」。
         做法：把这一格的结算**整段跑两遍** —— 攻击牌多打一遍、辅助牌的加伤/给卡/连击
         再加一遍，数值全都是 3★ 的（四星不加数据，读数组走 dataIdx 夹在 3 档）。
         两遍各 push 一条 log，演出层自然就演两次，不用在 playback 里另写分支。
         ⚠️ reps 是**动态**的：见 `repsOf()`。四星默认 2 遍，但 `four:'special'` 的卡
            （升值打击 / 幻化复刻）四星换的是别的效果、只跑 1 遍；而 4★ 幻化变身成
            4★ 无尽火力之后，又该轮到那张牌打两遍 —— 所以在 copy 之后要重算一次。 */
      var reps = 1;   /* 真实值在循环体里、copy 之后由 repsOf() 定 */
      /* 【我的回合】给了多少额外释放次数（-1 = 还没算，第一遍过 copy 之后才定） */
      var bonusReps = -1;
      /* 这一格的几遍里有没有吃掉"焕生火苗"的 +N 连击 —— 每张卡重置，清 nextHit 放到循环外。 */
      var tookNextHit = false;
      for (var rp = 0; rp < reps; rp++) {
        /* 上一遍可能被"幻化"改成了目标卡，这里恢复成自己 */
        c = CARDS[id];
        /* 这是第几遍（1 / 2）。传给 hitCalc 的 `selfMul` —— 第二遍「接着第一遍的加成再叠一层」
           （用户 2026-10-27 定的规则，见 hitCalc 头部注释）。加给别人的效果不看这个字段。 */
        var selfMul = rp + 1;
        var per = 0, times = 0, note = '', kind = 'pass', dead = false, addOut = 0, hitOut = 0;
        /* 这一格涨了多少「力量」（基米流派）。**不能塞进 addOut** —— 那个字段在演出层
           的字面是「全体攻击 +N」（追击 / 熔合），力量不是伤害。见 playback 的 mainTxt / floatNum。 */
        var pwOut = 0;
        /* 这一遍涨的「蓄力」、消耗掉的「蓄力」（演出层用） */
        var ldOut = 0, loadUsed = 0;
        /* 这张辅助卡给后面的牌改了**百分比**（糖果盛宴 / 过载糖弹）。
           为什么要单独一个字段：playback 只在 `dmg>0 || add>0 || hitAdd>0` 时才刷新
           "还没出手的牌此刻值多少"，纯百分比卡这三样都是 0，会被漏掉 →
           打完糖果盛宴，后面那些卡的数字要等下一张出手才跳，看着像没生效。 */
        var pctOut = 0;
        /* 这张辅助卡**实际作用到的格子号**（演出层照它飞粒子）。
           只有追击 / 熔合 / 焕生这三张会填，别的一律空数组。
           ⚠️ 变量名不能叫 tgt —— 下面幻化类那段已经用 `tgt` 表示"要变的哪张卡"，
              同名 var 会互相覆盖，升级卡/幻化卡的复制目标会被这个数组顶掉。 */
        var buffTgt = [];
        /* 幻化类（copy）变身后**实际变成的那张卡**，演出层靠它把整张卡面换掉。
           null = 没有变身（失败 / 本来就不是幻化卡）。 */
        var copyTo = null;
        /* 往 note 上追加一段说明（note 是单个字符串，用 · 连起来） */
        var put = function (s) { note = note ? note + ' · ' + s : s; };

        /* ---------- 幻化类（copy）：先当成它要变的那张卡，再按**那张卡**完整结算 ----------
           这一步必须排在所有机制之前。用户的原话是「效果上和玩家在那里装了一张对应变化的卡没区别」：
           变完之后伤害、连击、金币、燎原计数、追击/开幕/谢幕……全都要走目标卡那一套，
           所以这里不是"复制一个伤害数字"，而是**把 c / id / lv 整个换掉**，让后面的代码
           完全不知道自己摸到的是幻化卡。

           ⚠️ 只改本次结算的局部变量，**绝不改 list、也绝不改 S.deck** ——
              回到备战页还是那张幻化卡（这是"身份不变、效果等同"的唯一实现方式）。
           ⚠️ 解析失败时把 c 换成空壳（只留名字和类型）：后面所有 `if (c.xxx)` 自然全部不成立，
              不用再写一个 continue。 */
        if (c.copy) {
          var isLast = c.copy === 'last';
          var tgt = isLast
            ? (i === closeReal || !lastIt ? null
              : { id: (typeof lastIt === 'string' ? lastIt : lastIt.id),
                  lv: (typeof lastIt === 'object' && lastIt.lv) || 1 })
            : prev;
          if (!tgt || !CARDS[tgt.id]) {
            dead = true;
            put(isLast ? (i === closeReal ? '自己就在末位，没有可变的卡牌' : '队列里只有自己')
              : '前面没有可复刻的牌');
            c = { name: c.name, cls: c.cls };
          } else {
            var pc = CARDS[tgt.id];
            /* 变成几星：
               · 3★ 及以下 —— **幻化卡自己的等级**（这就是卡面「{1/2/3} 星版本」的字面意思），
                 但不能超过目标卡的档数（noLv 卡只有 1 档）。
               · 4★ —— 变成目标的 **4 星版本**（用户 2026-10-27 定）；目标没有四星就按它能到的
                 最高星。⚠️ 这里**不能**再按 `pc.dmg.length` 夹：4★ 卡的 dmg 数组只有 3 档
                 （四星不提供新数据），一夹就把四星夹回 3★。 */
            var plv;
            if (lv >= 4) plv = pc.noLv ? 1 : maxLvOf(pc);
            else plv = pc.dmg ? Math.min(lv, pc.dmg.length) : (tgt.lv || 1);
            copyTo = { id: tgt.id, lv: plv };
            /* 文案分三种，别一律写"空过"：
               —— 有伤害：报星级；
               —— 无伤害但本来就不做的事（升级道具 / 幻化卡）：这张牌战斗里确实什么都不干；
               —— 无伤害的普通辅助卡（糖果盛宴 / 熔合 / 追击……）：v0.8.29 起可以被复刻了，
                  它**不空过**，下面会接着按目标卡结算，所以别写"战斗里空过"误导玩家。 */
            put(pc.dmg ? '变成「' + pc.name + '」' + plv + ' 星'
              : (pc.upgrade || pc.copy)
                ? '变成「' + pc.name + '」（这张牌战斗里什么都不做）'
                : '变成「' + pc.name + '」');
            id = tgt.id; lv = plv; c = pc;
          }
        }

        /* 到这一步才真正知道"这一格是哪张卡、几星"（幻化可能刚把它换掉）→ 现在定放几遍。
           普通四星 = 2 遍；special（升值打击 / 幻化复刻）= 1 遍；
           4★ 幻化变成 4★ 无尽火力 → 这里会给 2，于是下面真的再打一遍。 */
        reps = repsOf(lv, c);
        /* 【我的回合】攒下的额外释放次数：只在**辅助卡**上生效，这一格一次性用掉。
           ⚠️ 必须写在 `reps = repsOf(...)` **之后**：每遍都会重算 reps，写在前面会被覆盖。
           ⚠️ 4★ 的"额外释放一次"已经算在 repsOf 里了，这里的加成是**在它之上再叠**，
              多张【我的回合】叠起来是乘法（每张 4★ 自己打两遍，各给 +N）。 */
        if (bonusReps < 0) {
          bonusReps = 0;
          if (buffReps > 0) {
            if (c.major === '辅助') { bonusReps = buffReps; buffReps = 0; }
            else {
              /* 下一张不是辅助卡 → 加成作废（但别静默，玩家会当 bug） */
              buffReps = 0; dead = true;
              put('「我的回合」没生效：下一张不是辅助卡牌');
            }
          }
        }
        reps += bonusReps;

        /* ---------- 力量（基米流派，v0.8.59）----------
           放在这里 = 排在所有"给别的牌加东西"之前、也排在 `if (c.dmg)` 之前，于是：
             · 攻击牌那几条（利爪 / 特调 / 巨人）先涨力量、**再算自己的伤害** —— 自己也吃到；
             · 辅助牌（力的递增 / 老吴 / 魔法基）在这一步就生效，影响它后面的牌。
           ⚠️ 力量是累加器：涨了就一直在（本回合内），不会因为换了一张牌就重置。 */
        if (c.powerAdd) {
          var paN = c.powerAdd[dataIdx(lv)];
          if (paN === undefined) paN = c.powerAdd[0];
          kind = 'buff'; pwOut = applyPower('力量', paN, false);
        }
        if (c.openPowerAdd) {
          var opN = c.openPowerAdd[dataIdx(lv)];
          if (opN === undefined) opN = c.openPowerAdd[0];
          if (i === firstReal) {
            kind = 'buff'; pwOut = applyPower('「开幕」：力量', opN, false);
          } else { dead = true; put('「开幕」没生效：这张牌不在最左'); }
        }
        if (c.powerKeepAdd) {
          var pkN = c.powerKeepAdd[dataIdx(lv)];
          if (pkN === undefined) pkN = c.powerKeepAdd[0];
          kind = 'buff'; pwOut = applyPower('力量永久', pkN, true);
        }
        if (c.powerPct) {
          var ppPct = c.powerPct[dataIdx(lv)];
          if (ppPct === undefined) ppPct = c.powerPct[0];
          /* 0 力量 = 真的没东西可乘；到顶 = 封顶。两种要分开报。 */
          if (power <= 0) { dead = true; put('当前没有力量，加成为 0'); }
          else {
            kind = 'buff';
            /* 传**浮点**进去：取整交给 gainPower 末尾那一次（别在这里 round） */
            pwOut = applyPower('力量 +' + ppPct + '%', power * ppPct / 100, false);
            /* 这张牌只会涨力量：封顶后一点没涨 = 这次真的空过 */
            if (!pwOut) dead = true;
          }
        }
        if (c.powerExtraPct) {
          var peN = c.powerExtraPct[dataIdx(lv)];
          if (peN === undefined) peN = c.powerExtraPct[0];
          /* 「开幕」：站最左时倍率换成更高那档（用户 2026-10-28 定：只改倍率，不叠加） */
          if (i === firstReal && c.powerExtraOpenPct) {
            var peO = c.powerExtraOpenPct[dataIdx(lv)];
            if (peO === undefined) peO = c.powerExtraOpenPct[0];
            peN = peO;
          }
          /* 四星放两遍：**累加**（赋值会让第二遍整个白放，等于四星没用）。
             两份魔法基同理。 */
          powerExtra += peN;
          kind = 'buff';
          put('此后获得力量 +' + peN + '%');
        }
        if (c.powerWarn) {
          var wn = c.powerWarn[dataIdx(lv)];
          if (wn === undefined) wn = c.powerWarn[0];
          powerWarn += wn;
          kind = 'buff';
          put('此后每张攻击牌攻击前 力量 +' + wn);
        }
        /* 老吴给的那一份：按当前魔法基倍率折算。**它自己也吃**（"所有攻击卡牌"包含第一张），
           所以交给 hitCalc 一起加进 per —— 预览那边也走同一个入口，不会两边不一致。 */
        var warnEach = powerWarn > 0 ? Math.round(powerWarn * (1 + powerExtra / 100)) : 0;
        var warnGain = c.dmg ? warnEach : 0;
        /* 力量已经到顶：老吴这份既不该再加伤害，也不该再涨力量 —— 按余量夹一次。 */
        var powerRoom = MAX_POWER - power;
        if (warnGain > powerRoom) warnGain = powerRoom > 0 ? powerRoom : 0;

        /* ---------- 蓄力（猛击流派）----------
           和力量同层：都排在 `if (c.dmg)` 之前，所以"自己也吃到"的那几张（没有）不影响。
           蓄力是累加器，涨了就一直在，直到攻击牌把它清空。 */
        if (c.loadAdd) {
          var laN = c.loadAdd[dataIdx(lv)];
          if (laN === undefined) laN = c.loadAdd[0];
          var laGot = gainLoad(laN);
          ldOut += laGot;
          kind = 'buff';
          if (laGot > 0) put('「蓄力」+' + laGot);
          else put('「蓄力」已封顶（上限 ' + MAX_LOAD + ' 层）');
        }
        if (c.openLoadAdd) {
          var olN = c.openLoadAdd[dataIdx(lv)];
          if (olN === undefined) olN = c.openLoadAdd[0];
          if (i === firstReal) {
            var olGot = gainLoad(olN);
            ldOut += olGot; kind = 'buff';
            if (olGot > 0) put('「开幕」：「蓄力」+' + olGot);
            else put('「蓄力」已封顶（上限 ' + MAX_LOAD + ' 层）');
          } else { dead = true; put('「开幕」没生效：这张牌不在最左'); }
        }
        /* 蓄之真意：按**释放次数**（不是张数）—— supportUsed 每释放一遍 +1，
           4★ 打两遍、被【我的回合】叠出来的那些遍都算。 */
        if (c.loadFromSupport) {
          var lsN = c.loadFromSupport[dataIdx(lv)];
          if (lsN === undefined) lsN = c.loadFromSupport[0];
          if (supportUsed > 0) {
            var lsGot = gainLoad(lsN * supportUsed);
            ldOut += lsGot; kind = 'buff';
            put('此前释放过 ' + supportUsed + ' 次辅助卡：「蓄力」+' + lsGot);
          } else { dead = true; put('前面还没释放过辅助卡，效果没生效'); }
        }
        /* 力量增幅：把每层 10% 抬上去（只在本回合/本次结算内有效，不进 S） */
        if (c.loadStep) {
          var lzN = c.loadStep[dataIdx(lv)];
          if (lzN === undefined) lzN = c.loadStep[0];
          loadStep += lzN; kind = 'buff';
          put('每层「蓄力」+' + lzN + '%（现在 ' + (10 + loadStep) + '%/层）');
        }
        /* 我的回合：攒给**下一张辅助卡**的额外释放次数 */
        if (c.loadExtraReps) {
          var leN = c.loadExtraReps[dataIdx(lv)];
          if (leN === undefined) leN = c.loadExtraReps[0];
          buffReps += leN; kind = 'buff';
          put('下一张辅助卡释放次数 +' + leN);
        }

        /* ---------- 先处理"给别的牌加东西"的那几张（它们自己没有伤害） ---------- */

        /* 熔合：「开幕」给**所有**同分类攻击牌每击加伤。
           只在最左成立，所以实际上只会累加一次；但累加器放在循环外，
           这样它加完之后**前面打过的牌不受影响**（前面本来就打完了）。 */
        if (c.openMinorAdd) {
          var om = c.openMinorAdd, omN = om.add[dataIdx(lv)];
          if (omN === undefined) omN = om.add[0];
          if (i === firstReal) {
            bumpMinorAdd(om.minor, omN, '熔合');
            /* addOut 让演出把它当"全体 +N"播（大字 + 后面所有牌当场涨）。
               熔合必须站最左，所以"它后面的牌"就是全场，恰好对。 */
            addOut = omN;
            kind = 'buff';
            /* 粒子落点：它后面所有同分类、吃得到加成的格（前面已经打完了，不算） */
            for (var mj = i + 1; mj < list.length; mj++) {
              var mt = list[mj];
              var mc = mt ? CARDS[typeof mt === 'string' ? mt : mt.id] : null;
              if (mc && mc.minor === om.minor && eatsBuff(mj)) buffTgt.push(mj);
            }
            put('「开幕」：所有【' + om.minor + '】攻击牌 +' + omN);
          } else { dead = true; put('「开幕」没生效：这张牌不在最左'); }
        }

        /* 糖果派对（v0.8.26）：**所有**同小类攻击牌每击 +N，**不要求站最左**。
           和熔合唯一的差别就是没有那个 `i === firstReal` 判断。
           后面一张该分类攻击牌都没有时标 dead（加了也没人吃），别静默空过。 */
        if (c.minorAdd) {
          var mAdd = c.minorAdd, mAddN = mAdd.add[dataIdx(lv)];
          if (mAddN === undefined) mAddN = mAdd.add[0];
          if (laterHasMinor(i, mAdd.minor)) {
            bumpMinorAdd(mAdd.minor, mAddN, c.name);
            addOut = mAddN;
            kind = 'buff';
            for (var cj = i + 1; cj < list.length; cj++) {
              var ct = list[cj];
              var cc3 = ct ? CARDS[typeof ct === 'string' ? ct : ct.id] : null;
              if (cc3 && cc3.minor === mAdd.minor && eatsBuff(cj)) buffTgt.push(cj);
            }
            put('所有【' + mAdd.minor + '】攻击牌 +' + mAddN);
          } else {
            dead = true;
            put('后面没有【' + mAdd.minor + '】攻击卡牌，加成无处生效');
          }
        }

        /* 糖果盛宴（v0.8.26）：**所有**同小类攻击牌 ×(1+p%)。
           站最左时换成 openPct —— 是"改为"，不是两段都吃（用户 2026-10-26 原话）。 */
        if (c.minorPct) {
          var mp = c.minorPct;
          var mpIsOpen = (i === firstReal && !!mp.openPct);
          var mpP = mpIsOpen ? mp.openPct[dataIdx(lv)] : mp.pct[dataIdx(lv)];
          if (mpP === undefined) mpP = (mpIsOpen ? mp.openPct : mp.pct)[0];
          if (laterHasMinor(i, mp.minor)) {
            feast.minor = mp.minor;
            feast.mul *= (1 + mpP / 100);
            kind = 'buff';
            pctOut = mpP;
            for (var fj = i + 1; fj < list.length; fj++) {
              var ft = list[fj];
              var fc = ft ? CARDS[typeof ft === 'string' ? ft : ft.id] : null;
              if (fc && fc.minor === mp.minor && eatsBuff(fj)) buffTgt.push(fj);
            }
            put('所有【' + mp.minor + '】攻击牌 +' + mpP + '%' + (mpIsOpen ? '（开幕）' : ''));
          } else {
            dead = true;
            put('后面没有【' + mp.minor + '】攻击卡牌，加成无处生效');
          }
        }

        /* 宝石糖弹（v0.8.26）：只给**下一张真正的牌**（跳过空槽）——必须是同小类攻击牌。
           和焕生火苗同一套写法，区别只在加的是伤害不是连击。 */
        if (c.nextDmgAdd) {
          var nd = c.nextDmgAdd, ndN = nd.add[dataIdx(lv)];
          if (ndN === undefined) ndN = nd.add[0];
          var ndK = nextReal(i);
          var ndIt = ndK < 0 ? null : list[ndK];
          var ndC = ndIt ? CARDS[typeof ndIt === 'string' ? ndIt : ndIt.id] : null;
          if (ndC && ndC.dmg && ndC.minor === nd.minor) {
            /* 同一格连着吃两次要**累加**（4★ 宝石糖弹：+100 打两遍 = 下一张 +200）。
               ⚠️ 以前是直接赋值，第二遍会把第一遍盖掉 → 四星等于白放一次（v0.8.37 修，
                  和焕生火苗那次同一个坑）。 */
            nextDmg = (nextDmg.slot === ndK)
              ? { slot: ndK, n: nextDmg.n + ndN }
              : { slot: ndK, n: ndN };
            addOut = ndN;
            kind = 'buff';
            buffTgt.push(ndK);
            put('下一张【' + nd.minor + '】伤害 +' + ndN);
          } else {
            dead = true;
            put('后一张不是【' + nd.minor + '】攻击卡牌，效果没生效');
          }
        }

        /* 过载糖弹（v0.8.26）：只给**下一张真正的牌**（跳过空槽）的同小类攻击牌 ×(1+p%) */
        if (c.nextPct) {
          var np = c.nextPct, npN = np.add[dataIdx(lv)];
          if (npN === undefined) npN = np.add[0];
          var npK = nextReal(i);
          var npIt = npK < 0 ? null : list[npK];
          var npC = npIt ? CARDS[typeof npIt === 'string' ? npIt : npIt.id] : null;
          if (npC && npC.dmg && npC.minor === np.minor) {
            /* 同一格连着吃两次：**乘数累乘**（4★ 过载糖弹 +300% 打两遍 → 下一张 ×4×4 = ×16）。
               ⚠️ 这里存的是"等效百分比"，所以要把倍数乘完再折回百分比：
                  (1+p1/100)×(1+p2/100) - 1。以前直接赋值，第二遍会把第一遍盖掉（v0.8.37 修）。 */
            var npMul = (1 + npN / 100) * (nextPct.slot === npK ? (1 + nextPct.pct / 100) : 1);
            nextPct = { slot: npK, pct: Math.round((npMul - 1) * 100) };
            kind = 'buff';
            pctOut = npN;
            buffTgt.push(npK);
            put('下一张【' + np.minor + '】伤害 +' + npN + '%');
          } else {
            dead = true;
            put('后一张不是【' + np.minor + '】攻击卡牌，效果没生效');
          }
        }

        /* 焕生火苗：只给**下一张真正的牌**加连击数（跳过空槽），且必须是同小类攻击牌。
           ⚠️ v0.8.26.1 起是 `nextReal(i)`，不是 `list[i+1]` —— 空槽算 null，
              以前"1 号位放焕生、3 号位放火球"会整个失效（用户报的 bug）。
              中间夹一张别的牌仍算"下一张不是它"，按描述失效，别往后找。 */
        if (c.nextHitAdd) {
          var nh = c.nextHitAdd, nhN = nh.add[dataIdx(lv)];
          if (nhN === undefined) nhN = nh.add[0];
          var nk = nextReal(i);
          var nxtIt = nk < 0 ? null : list[nk];
          var nxtC = nxtIt ? CARDS[typeof nxtIt === 'string' ? nxtIt : nxtIt.id] : null;
          if (nxtC && nxtC.dmg && nxtC.minor === nh.minor) {
            /* 同一格连着吃两次要**累加**（4★ 焕生火苗：+4 打两遍 = 下一张 +8）。
               ⚠️ 以前是直接赋值，第二遍会把第一遍盖掉 → 四星等于白放一次（v0.8.36 修）。
                  换目标（正常不会发生）才重置。 */
            nextHit = (nextHit.slot === nk)
              ? { slot: nk, n: nextHit.n + nhN }
              : { slot: nk, n: nhN };
            hitOut = nhN;
            kind = 'buff';
            buffTgt.push(nk);    /* 焕生只认下一张，粒子也只有一个落点 */
            put('下一张【' + nh.minor + '】连击 +' + nhN);
          } else {
            dead = true;
            put('后一张不是【' + nh.minor + '】攻击卡牌，效果没生效');
          }
        }

        if (c.dmg) {
          /* 加伤规则**只在 hitCalc 里写一份**（结算和演出预览共用），这里只负责：
             把结果落到 per/times、把说明按顺序拼进 note、再做它的副作用。
             ⚠️ 顺序硬规则仍然成立：所有加法先堆进 per，百分比/倍数最后乘 —— 见 hitCalc。 */
          var hc = hitCalc(c, lv, i, {
            atkAdd: atkAdd, minorAdds: minorAdds,
            nextHit: nextHit, nextDmg: nextDmg, nextPct: nextPct, pass: passDmg,
            pctBoost: feast, minorCount: minorCount,
            flameNow: flameNow, charge: opt.charge || 0, selfMul: selfMul,
            bonus: bonus, firstReal: firstReal, closeReal: closeReal,
            power: power, warn: warnGain,
            load: load, loadStep: loadStep
          });
          per = hc.per; times = hc.times;
          /* 老吴那笔要留在累加器里，后面的攻击牌才吃得到（它自己那份已经在上面算进 per 了） */
          if (warnGain > 0) power += warnGain;
          kind = 'hit';
          for (var hp = 0; hp < hc.parts.length; hp++) put(hc.parts[hp]);
          if (hc.dead) dead = true;
          /* 副作用：焕生只作用一格（用掉即废）、燎原计数 +1（只影响它后面的牌） */
          if (hc.usedNextHit) tookNextHit = true;
          /* 燎原的 flameNow 计数**不在这里**加 —— 见重复循环外面那段（一张卡 +1）。 */
          /* 蓄能糖弹：把**本卡最终每击伤害**传给**下一张真正的牌**（跳过空槽），
             且那张必须是攻击牌。
             传的是"最终值" → 它自己吃到的加伤/百分比也一并传过去（用户 2026-10-26 明确）；
             **不传连击数**，也不从自己身上扣掉。后面没有牌 / 不是攻击牌就标 dead。 */
          if (c.passDmg) {
            var pdK = nextReal(i);
            var pdIt = pdK < 0 ? null : list[pdK];
            var pdC = pdIt ? CARDS[typeof pdIt === 'string' ? pdIt : pdIt.id] : null;
            if (pdC && pdC.dmg && per > 0) {
              passDmg = { slot: pdK, n: per };
              put('伤害 ' + per + ' 传给下一张');
            } else { dead = true; put('后一张不是攻击卡牌，伤害没传出去'); }
          }
        } else if (c.atkAdd) {
          /* 追击指令：只影响**它后面**的牌。卡面本身没有伤害，
             但如果后面一张攻击牌都没有，这 N 点加成根本无处落地 → dead。 */
          addOut = c.atkAdd[dataIdx(lv)];
          if (addOut === undefined) addOut = c.atkAdd[0];
          if (laterHasDmg(i)) {
            atkAdd += addOut;
            kind = 'buff';
            /* 粒子落点：它后面所有吃得到加成的格（追击只管自己之后的牌） */
            for (var aj = i + 1; aj < list.length; aj++) if (eatsBuff(aj)) buffTgt.push(aj);
            put('之后每张攻击牌 +' + addOut);
          } else {
            dead = true;
            addOut = 0;
            put('后面没有攻击卡牌，加成无处生效');
          }
        } else if (c.upgrade) {
          /* 升级卡空过**不算 dead**：它的效果在备战阶段已经用掉了，
             战斗里空过是本职，不是"条件没满足"。
             幻化卡变成升级卡时 note 已经有"变成「」"了，别再补一句。 */
          if (!note) put('升级道具，战斗里空过');
        } else if (!note) {
          /* 熔合 / 焕生火苗这类"给别的牌加成"的卡，上面已经写过 note 了，
             别在这再无脑补一句"辅助卡空过"（note 会变成两条）。 */
          put('辅助卡，战斗里空过');
        }

        /* 开幕：白送一张卡（汇能指令）。没站最左就是空过 —— 描述区要变暗。 */
        if (c.openGain) {
          var og = c.openGain[dataIdx(lv)];
          if (og) {
            if (i !== firstReal) { dead = true; put('「开幕」没生效：这张牌不在最左'); }
            else if (rollGain(og)) {
              gains.push({ id: og.id, lv: og.lv || 1 });
              put('开幕：获得「' + CARDS[og.id].name + '」' + (og.lv || 1) + ' 星');
            } else put('开幕：这回合没触发（50%）');
          }
        }
        /* 谢幕：只在**最后一个有牌的格子**生效（额外收获）。 */
        if (c.closeGain) {
          var cg2 = c.closeGain[dataIdx(lv)];
          if (cg2) {
            if (i !== closeReal) { dead = true; put('「谢幕」没生效：这张牌不在最右'); }
            else {
              gains.push({ id: cg2.id, lv: cg2.lv || 1 });
              put('谢幕：获得「' + CARDS[cg2.id].name + '」' + (cg2.lv || 1) + ' 星');
            }
          }
        }

        /* 糖果连弹的计数见**循环外**（每张卡只算 1 张，四星打两遍也只算 1 张）。 */

        /* 蓄力消耗：**攻击牌打完就清空**（【动能回收】是例外，原样返还）。
           放在这里 = 本卡的 per 已经算完，所以自己吃得到，后面的牌才开始看到 0。
           ⚠️ 4★ 第二遍同理：第一遍消耗掉之后，第二遍就是没有蓄力的裸打。 */
        if (c.dmg && load > 0) {
          if (c.loadRefund) {
            put('返还 ' + load + ' 层「蓄力」');
          } else {
            loadUsed = load;
            load = 0;
            put('消耗 ' + loadUsed + ' 层「蓄力」');
          }
        }

        var dmg = per * times;
        if (dmg > 0) score += dmg;

        /* 复刻目标 = **上一张有牌的卡**（v0.8.29 改）。
           ⚠️ 以前只在 `dmg > 0` 时更新，理由是"复刻一张空过卡等于空过，玩家会当成 bug"。
              糖果批（v0.8.26）进来之后这个前提就不成立了 —— 糖果盛宴 / 糖果派对 / 熔合
              都是**无伤害却影响全场**的牌，玩家把幻化放在它们后面就是想复制它们，
              旧规则直接标 dead（用户 2026-10-26 报的："糖果流这个幻化复刻为啥不生效"）。
              现在按卡面文字「变成上一张卡片」的字面来。
           目标确实是什么都做不了的卡（升级道具 / 已经空过的牌）时，上面 copy 分支会写
           「变成「X」（没有伤害，战斗里空过）」，不静默 —— 不会让玩家以为又出 bug。
           顺带：幻化卡自己也会更新 prev，而且记的是**变身之后**的 id，
           所以"幻化 → 幻化"能顺着链一路传下去。 */
        prev = { id: id, lv: lv };

        /* 出手时先拿的金币（金币打击） */
        var cg = 0;
        if (c.coin) { cg = c.coin[dataIdx(lv)]; coins += cg; }

        log.push({
          slot: i, id: id, lv: lv, name: c.name, cls: c.cls,
          per: per, times: times, bonus: dmg > 0 ? bonus : 0,
          dmg: dmg, score: score, coins: cg, add: addOut, hitAdd: hitOut, pct: pctOut,
          /* 这一格涨的力量（只有基米那几张会 >0）：演出层用它报「力量 +N」，
             和 add 分开 —— add 的字面是「全体攻击 +N」。 */
          pw: pwOut,
          /* 猛击：这一遍涨的蓄力 / 消耗掉的蓄力 / 被「我的回合」叠了几次 */
          ld: ldOut, ldUse: loadUsed, reps: Math.max(0, bonusReps),
          note: note, kind: kind, dead: dead,
          /* 这张辅助卡作用到了哪几格（演出层用它飞粒子）。没有加成的牌永远是空数组，
             所以 playback 里只判 `e.tgt.length` 就够，不用再看 add/hitAdd。 */
          tgt: buffTgt,
          copyTo: copyTo,     /* 幻化类变身后的卡（演出层换卡面用），别的牌永远是 null */
          /* 处理完这张牌之后的**状态快照** —— 演出层拿它重算"还没出手的牌此刻值多少"，
             实现逐张揭示（见 playback 的 refreshPreview）。
             ⚠️ 必须在上面所有副作用（nextHit 用掉 / flameNow++）都做完之后再读，
                否则后面那张的预览会少算一步。 */
          snap: {
            atkAdd: atkAdd, minorAdds: snapMinorAdds(),
            nextHit: { slot: nextHit.slot, n: nextHit.n },
            nextDmg: { slot: nextDmg.slot, n: nextDmg.n },
            nextPct: { slot: nextPct.slot, pct: nextPct.pct },
            pass: { slot: passDmg.slot, n: passDmg.n },
            pctBoost: { minor: feast.minor, mul: feast.mul },
            minorCount: minorCount,
            flameNow: flameNow, charge: opt.charge || 0, bonus: bonus,
            /* 力量是累加器：快照存的是**这张牌处理完**的值，
               warn = 之后每张攻击牌各自还会自动 +N（老吴）。逐张揭示靠这两个字段往后推。 */
            power: power, warn: warnEach,
            load: load, loadStep: loadStep,
            firstReal: firstReal, closeReal: closeReal
          }
        });
        /* 蓄之真意要的"释放次数"：**每释放一遍 +1**（4★ 两遍算 2 次，被【我的回合】
           叠出来的那些遍也都算）—— 用户 2026-10-29 特别强调过，不是"打出的张数"。
           ⚠️ 必须在 rp 循环**里面**（遍末）：放外面就变成按张数了，
              而且本卡的每一遍都看不到自己。 */
        if (c.major === '辅助') supportUsed++;
      }

      /* 焕生火苗给的那 +N 连击是"这一格这一回合"的加成，**用完就废**，
         但要在这一格几遍都打完才清（v0.8.40）：4★ 狂暴火焰两遍都该吃到那 +8，
         以前第一遍就把 nextHit 清掉，第二遍只剩基础 1 击（用户 2026-10-27：
         32400×9 和 2624400×9，不是 ×9 和 ×1）。 */
      if (tookNextHit) nextHit = { slot: -1, n: 0 };

      /* 糖果连弹的计数：**一张卡 +1**，四星打两遍也只算 1 张（用户 2026-10-27 对账时定的）。
         辅助类的糖果卡也算（原话"每打出过一张【糖果】卡牌"，不分攻击/辅助）。
         ⚠️ 必须放在**重复循环之外**：
            · 放循环里 → 4★ 卡会 +2，后面的连弹凭空多吃一层；
            · 放本卡第一遍之前 → 连弹自己会数到自己。
         幻化把这一格换成糖果卡时，也应该算糖果 → 所以看的是 `c`（变身之后的卡）。 */
      var counted = false;
      if (c && c.minor === '糖果') { minorCount++; counted = true; }
      /* 燎原的张数同理：**一张卡 +1**（v0.8.40）。
         用户 2026-10-27 对账：4★ 燎原的两遍都该看到"此前 0 张"，也就是自己不算自己，
         但它打完之后要给后面 +1。以前在重复循环里 ++，4★ 的两遍会当成两张。 */
      if (c && c.flameGrow) { flameNow++; counted = true; }
      /* ⚠️ 计数是在**所有 log 都 push 完之后**才 +1 的，而演出层靠最后一条 log 的 snap
         重算"后面那些牌此刻打多少"。不把 +1 补进快照，后面的连弹/燎原/狂暴会先显示
         "少算一张"的值，等它自己出手才跳一下 —— 看着像预览错。 */
      if (counted && log.length) {
        var lastE = log[log.length - 1];
        lastE.snap.minorCount = minorCount;
        lastE.snap.flameNow = flameNow;
      }
    }

    /* 力量增量：总增量里减去永久那部分 = 本回合临时的（nextRound 清空） */
    var powerTemp = (power - powerStart) - powerKeep;
    return { dmg: score, coins: coins, log: log, gain: gains, loadEnd: load,
             powerTemp: powerTemp, powerKeep: powerKeep, powerEnd: power };
  }

  function tierCount(score, round) {
    var th = tiersOf(round), n = 0;
    for (var i = 0; i < 3; i++) if (score >= th[i]) n++;
    return n;
  }

  /* 本回合靠**分数线**拿到的金币（不含金币打击那种出手时给的）。
     价从 ROUNDS[回合].coin 取 —— 每回合不一样，第 9 回合全 0（最终回合不给币）。 */
  function coinsFor(score, round) {
    var th = tiersOf(round), cs = tierCoinOf(round), sum = 0;
    for (var i = 0; i < 3; i++) if (score >= th[i]) sum += cs[i];
    return sum;
  }

  /* 当前所有**非零**的增益，给界面画徽章用。
     opt.keepOnly = true → 只要过回合不清空的那些（备战页就显示这一批）。 */
  /* 「力量」合计 = 永久 + 本回合临时。**唯一读法**：别在别处手写 S.power + S.powerRound，
     漏掉一桶就会出现"卡面写一个数、打出去另一个数"。 */
  function powerNow() {
    if (!S) return 0;
    var v = (S.power || 0) + (S.powerRound || 0);
    return v < 0 ? 0 : (v > MAX_POWER ? MAX_POWER : v);
  }

  /* 演出期间顶栏「力量」的显示值：-1 = 不接管，照旧读 powerNow()。
     战斗中力量是**逐张累加**的（巨人 / 利爪 / 特调 / 递增 / 老吴），
     但 S.power / S.powerRound 要等 applyResult 才回写 —— 不接管的话顶栏整场停在
     开场值、最后一跳，玩家会以为力量根本没进结算（用户 2026-10-28 报的）。
     ⚠️ 只有 playback 会改它，且每条 log 取的是 `snap.power`（= 那张**处理完**的值）；
        别把它当状态存进 S —— S 要进存档，演出的中间量不能进去。 */
  var livePower = -1;
  /* 演出期间的「蓄力」层数：蓄力**不进 S**（回合结束清零、攻击后消耗），
     所以顶栏徽章只能由演出层接管，逐条 log 按 snap.load 更新。
     -1 = 不在战斗中（不显示）。 */
  var liveLoad = 0;

  function buffList(opt) {
    var keepOnly = !!(opt && opt.keepOnly), out = [];
    if (!S) return out;
    if (S.charge > 0 && (!keepOnly || BUFFS.charge.keep)) {
      out.push({ key: 'charge', name: BUFFS.charge.name, n: S.charge, every: BUFFS.charge.every });
    }
    /* 力量没有 every（不给连击），但是**永久那份要一直显示**，
       所以不受 keepOnly 过滤 —— 备战时 powerRound 已经是 0，显示的正好是永久值。 */
    /* opt.power 是**演出层专用**覆盖（livePower）：战斗中力量逐张涨，
       而 S 里的两桶要等结算才回写。其余调用方（备战页 / 测试）不传，照旧读两桶。
       蓄能没有同类问题 —— 它只在备战阶段变，演出一路都是同一个值。 */
    var pw = (opt && opt.power != null)
      ? opt.power
      : ((S.power || 0) + (S.powerRound || 0));
    if (pw > MAX_POWER) pw = MAX_POWER;
    if (pw > 0) out.push({ key: 'power', name: BUFFS.power.name, n: pw });
    /* 蓄力（猛击）：只在战斗内存在，由演出层传进来（opt.load）。
       备战页没有这个值 —— 回合结束就清零了。 */
    var ld = (opt && opt.load != null) ? opt.load : 0;
    if (ld > 0) out.push({ key: 'load', name: BUFFS.load.name, n: ld });
    return out;
  }

  /* 蓄能折算成的额外连击数 —— 只用来做提示文案，真正的加算在 resolve() 里 */
  function chargeBonus() { return Math.floor((S ? S.charge : 0) / 10); }

  /* 加蓄能 —— **唯一入口**，加完夹在 [0, MAX_CHARGE]。
     返回值 = 实际加了层数（被上限吃掉的部分不返还，也不报错）。
     传 0 就是"什么都不加"，要清零请显式写 S.charge = 0（见实验室的「清空」）。 */
  function addCharge(n) {
    var before = S ? (S.charge || 0) : 0;
    var v = before + (n || 0);
    S.charge = v < 0 ? 0 : (v > MAX_CHARGE ? MAX_CHARGE : v);
    return S.charge - before;
  }

  /* ============================================================
     三、状态机
     ============================================================ */

  var S = null;
  var uidSeq = 1;
  var battleSeq = 0;             /* 每开一场 +1。排队的演出步会核对它，过期就自己作废 ——
                                    这样"跳过"和新开一局都不会被上一条 step 追上重算一次 */
  /* 「重开本回合」用的快照（v0.8.43）：**每回合开始那一刻**把整个 S 序列化存一份。
     为什么存整份而不是只存几个字段：本回合会改的东西太多了（金币、卡组、槽位、蓄能、
     商店锁池、事件给的免费刷新 / 买一送一 / 保底品质…），漏一个就会出现"重开之后还留着上一次的
     好处"。整份存 + 整份还，语义最干净：**重开 = 回到这一回合刚开始的样子**。 */
  var roundSnap = null;
  var rng = mulberry32(1);       /* 商店货架用它，测试里可换种子 */

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---------- 跨页存档（v0.8.58）：去排行榜再回来，这一局要还在 ----------
     排行榜是**另一个页面**（同一份 index.html 的 LB_PAGE 形态），点「返回游戏」是整页重载。
     不在离开前存一份，回来跑的就是 newGame() 的第 1 回合 —— 卡组/金币/回合全丢。

     ⚠️ 只在「去排行榜 → 回来」这一条路上生效：靠 RESUME_KEY 这个**一次性**标记。
        平时刷新页面照旧开新局（那是玩家主动重开的习惯动作，不能偷偷改掉）。
     ⚠️ 存的是整份 S（和「重开本回合」的 roundSnap 同一套），外加 uidSeq 和 roundSnap：
        uidSeq 不还原会出现重复 uid（合成 / 出售 / 槽位全乱），roundSnap 不还原则回来后
        「重开本回合」点不动。
     ⚠️ 只在 prep / shop / over 存。battle 存下来接不上（演出游标、排队的定时器都没了），
        result 是回合结算面板、页头那颗按钮也点不到，都不存。
     ⚠️ sessionStorage 跟标签页：不跨标签、关掉即清 —— 正好就是"这一局"。 */
  var SAVE_KEY = 'rogue.save';
  var RESUME_KEY = 'rogue.resume';
  var SAVE_VER = 1;              /* 存档结构版本：S 的形状变了就 +1，旧档自动作废 */

  /* ⚠️ LB_PAGE（排行榜页本身）两个函数都不许碰存档：它也跑同一份启动代码，
     不加这条会把存档在排行榜页上就"还原"掉并清空，返回游戏时正好什么也不剩。 */
  function gameSave() {
    if (!LB_ON || LB_PAGE || LAB || TUTO || !S) return;
    if (S.phase !== 'prep' && S.phase !== 'shop' && S.phase !== 'over') return;
    try {
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({
        s: S, uid: uidSeq, round: roundSnap, ver: SAVE_VER
      }));
      sessionStorage.setItem(RESUME_KEY, '1');
    } catch (e) {
      /* 隐私模式 / 配额满：存不下就当没存，回来照旧是新局 —— 不能因为存档失败拦住跳转 */
    }
  }

  function gameRestore() {
    if (!LB_ON || LB_PAGE || LAB || TUTO) return false;
    var raw, flag;
    try {
      flag = sessionStorage.getItem(RESUME_KEY);
      raw = sessionStorage.getItem(SAVE_KEY);
    } catch (e) { return false; }
    if (flag !== '1') return false;
    /* 标记是一次性的：不管还原成不成功都清掉，免得以后某次刷新莫名其妙"复活"一局 */
    try { sessionStorage.removeItem(RESUME_KEY); sessionStorage.removeItem(SAVE_KEY); } catch (e) {}
    if (!raw) return false;
    var o;
    try { o = JSON.parse(raw); } catch (e) { return false; }
    if (!o || !o.s || o.ver !== SAVE_VER) return false;
    if (!o.s.deck || !o.s.slots || o.s.slots.length !== MAX_SLOT) return false;
    S = o.s;
    uidSeq = o.uid || 1;
    roundSnap = o.round || null;
    /* rng 是模块级的，跳过 newGame 就没被重新播种 —— 不补的话商店货架会永远摇同一批 */
    rng = mulberry32(Date.now() % 2147483647);
    return true;
  }

  function newGame(seed) {
    rng = mulberry32(seed === undefined ? (Date.now() % 2147483647) : seed);
    uidSeq = 1;
    S = {
      round: 1,
      phase: 'prep',              /* prep | shop | battle | result | over */
      coins: 0,
      /* 蓄能层数。⚠️ 它是 **buff**，按"只有 buff 过回合不清空"的规则才留得住；
         别拿它当先例去给普通卡牌效果开小灶（nextRound 里别重置它，也别加别的）。 */
      charge: 0,
      /* 力量（v0.8.59 基米流派）：**两桶**。
         · power      = 永久（只有【基米巨人】往这里加），跨回合保留；
         · powerRound = 本回合临时（利爪 / 特调 / 递增 / 老吴 / 魔法基），nextRound 清零。
         结算只读两者之和，别在卡牌里直接写 S.xxx。 */
      power: 0,
      powerRound: 0,
      total: 0,                   /* 9 回合累计分数 */
      score: 0,                   /* 本回合分数 */
      earnCoins: 0,               /* 本场战斗里**已经入账**的即时金币（金币打击那种） */
      step: -1,                   /* 演出游标：正在出手的槽位序号，-1 = 没有。纯表现用，不参与结算 */
      slots: [],                  /* uid 或 null，长度恒为 MAX_SLOT */
      deck: [],                   /* [{ uid, id, lv }]，手的顺序 */
      pending: 0,                 /* 已点起、等待放进槽位的 uid（0 = 没有） */
      targeting: 0,               /* 选中的是升级卡时 = 它的 uid；此时点别的卡 = 对它升级 */
      sellMode: false,            /* 出售模式：点卡 = 卖掉（左下角"出售"切换） */
      shop: null,                 /* [{ id, price, sold }]，进商店前为空 */
      lastRes: null,
      lastGain: 0,

      /* ---- 事件（见「事件」一节）。哪些跨回合：只有 shopFilter ----
         ⚠️ 全局规则是"卡牌效果过回合清空"，所以 freeReroll / buyCopy / shopMinQ / shopOn
            每回合都要重算（在 nextRound 里清零）。shopFilter 是礼盒那句
            "选择这个之后商店便只会刷新…"的整局效果，属于那条规则的特殊说明。 */
      events: [],                 /* 本轮抽到、摆上桌的两个事件 id */
      pickOpen: false,            /* 事件面板开着（纯 UI 状态，别拿它当玩法门槛） */
      event: null,                /* 本轮已选的事件 id */
      shopOn: false,              /* 本轮商店开不开 —— 由事件给，不再按回合号 */
      freeReroll: 0,              /* 免费刷新剩余次数（先扣这个，再花币） */
      buyCopy: 0,                 /* 三购复制：还剩几次"买一送一" */
      shopMinQ: null,             /* 'purple' | 'gold'：每次刷新至少 1 张该品质 */
      shopFilter: null            /* '火球' | '飞弹'：商店池只留「通用 + 这一类」（整局） */
    };
    /* 开局**一张卡都不给**（用户 2026-10-26 明确要求）——
       第 1 回合的卡全靠开局事件（火球礼盒 / 飞弹礼盒）发的三张。
       ⚠️ 别再往这里加起始卡组，那会和事件的发卡叠在一起，前期的分数/金币全乱。 */
    for (var i = 0; i < MAX_SLOT; i++) S.slots.push(null);
    battleSeq++;          /* 作废上一局还在排队的演出 */
    clearTimers();
    paint();
    snapRound();          /* 第 1 回合的"重开本回合"起点 */
    openEvents();         /* 第 1 回合也要选事件（面板盖在画好的备战屏上） */
  }

  function addCard(id, lv) {
    var uid = uidSeq++;
    S.deck.push({ uid: uid, id: id, lv: lv || 1 });
    return uid;
  }

  function cardById(uid) {
    for (var i = 0; i < S.deck.length; i++) if (S.deck[i].uid === uid) return S.deck[i];
    return null;
  }

  function inSlot(uid) {
    for (var i = 0; i < S.slots.length; i++) if (S.slots[i] === uid) return i;
    return -1;
  }

  /* 手牌 = 卡组里没放进槽位的那些，保持卡组原顺序 */
  function handCards() {
    return S.deck.filter(function (c) { return inSlot(c.uid) < 0; });
  }

  function slotCap() { return slotCountFor(S.round); }

  /* 出战顺序（{ id, lv } 数组），空槽用 null。
     带上等级是必须的 —— 结算要按等级取伤害，卡面也要按等级画星。 */
  function order() {
    var cap = slotCap(), out = [];
    for (var i = 0; i < cap; i++) {
      var uid = S.slots[i];
      var c = uid ? cardById(uid) : null;
      out.push(c ? { id: c.id, lv: c.lv || 1 } : null);
    }
    return out;
  }

  /* ---------- 备战操作 ---------- */

  /* 点一张手牌。选中升级卡时进入"选目标"状态（此时点别的卡 = 升级它）。 */
  function pickCard(uid) {
    if (S.phase !== 'prep') return false;
    if (!cardById(uid) || inSlot(uid) >= 0) return false;
    var c = cardById(uid);
    var isUp = !!(CARDS[c.id] && CARDS[c.id].upgrade);

    if (S.pending === uid) {            /* 再点一次取消 */
      S.pending = 0; S.targeting = 0;
    } else {
      S.pending = uid;
      S.targeting = isUp ? uid : 0;     /* 只有升级卡才进"选目标"状态 */
    }
    sound.play(S.pending ? 'pick' : 'back');
    paint();
    return true;
  }

  /* 点一张手牌卡（统一入口）：出售模式下 = 卖掉它；升级卡等着挑目标时，点谁都先试着升级 */
  function clickCard(uid) {
    if (S.phase !== 'prep') return false;
    if (S.sellMode) return sellCard(uid);
    /* 手里捏着升级卡：点到的卡在射程内就升它，不在射程内就当作重新选牌（别把点击吞掉） */
    if (S.targeting && uid !== S.targeting &&
        upgradeableBy(cardById(S.targeting), cardById(uid))) {
      return useUpgrade(S.targeting, uid);
    }
    if (S.targeting === uid) { S.targeting = 0; S.pending = 0; sound.play('back'); paint(); return true; }

    /* 手里已经捏着一张手牌：点到同名同级的卡 → 合成升星（点的那张保留并升级） */
    if (S.pending && S.pending !== uid) {
      var a = cardById(S.pending), b = cardById(uid);
      if (canMerge(a, b)) return mergeCards(uid, S.pending);
    }
    return pickCard(uid);
  }

  /* 升星奖励（starCoin / starGain）的取数下标 —— **唯一入口**，三处都走它。
     数组按「第几次升星」排：n[0] = 1→2 星给多少，n[1] = 2→3 星给多少。
     所以传入**升星后**的等级，减 2 才是指标；3 星是满级、再升不上去，最后一位用不到。
     ⚠️ 别写成 lv-1 —— 那会让 1→2 星取到 n[1]、奖励整整翻一倍（踩过：
        两个 1 星合成给 2 枚币 2 张小火苗，玩家实测报的 bug）。 */
  function starIdx(lv) {
    var i = (lv || 1) - 2;
    return i < 0 ? 0 : i;
  }

  /* 升级卡能不能作用在 tgt 上（**唯一判定**）：
     · 晋升激励（upgrade:2）能升 1~2 星的卡；升级补丁（upgrade:1）只能升 1 星的卡
     · 目标必须**有等级**：noLv 卡不能被升，**但带 starTo 的进化链例外** ——
       小火苗 / 新生之焰的"升星"就是整张换成下一档，所以它们照样吃升级卡
     · 已经满星的不行
     ⚠️ 这是 canMerge() 的平行判定：合成 = 耗同名同级卡，升级 = 耗升级卡。
        **拖拽 / 点选 / 高亮 / 卡面 canUp 全都走这一份**，别各写一遍。 */
  function upgradeableBy(src, tgt) {
    if (!src || !tgt || src.uid === tgt.uid) return false;
    var sc = CARDS[src.id], tc = CARDS[tgt.id];
    if (!sc || !sc.upgrade) return false;
    if (!tc) return false;
    if (tc.noLv && !tc.starTo) return false;
    if ((tgt.lv || 1) > sc.upgrade) return false;
    if ((tgt.lv || 1) >= maxLvOf(tc)) return false;
    return true;
  }

  /* 用掉一张升级卡，把 target 升 1 级。
     · 能不能升全看 upgradeableBy()
     · 进化链（starTo）：整张换成下一张的 1 星版本、等级不涨，和 mergeCards 的进化分支一致
     · 升星时给币：升值打击自己的 starCoin 生效
     · 升级卡是**消耗品**：用掉后从卡组消失（槽里也拿掉） */
  function useUpgrade(srcUid, tgtUid) {
    if (S.phase !== 'prep') return false;
    var src = cardById(srcUid), tgt = cardById(tgtUid);
    if (!upgradeableBy(src, tgt)) return false;
    var tc = CARDS[tgt.id];

    if (tc.starTo) {
      tgt.id = tc.starTo;
      tgt.lv = 1;
    } else {
      tgt.lv = (tgt.lv || 1) + 1;
      /* 升值打击：升星时给币。数组只到「第 3 次升星」，四星那一下还没数据 → 别加出 NaN */
      if (tc.starCoin) {
        var sch1 = tc.starCoin[starIdx(tgt.lv)];
        if (sch1 !== undefined) S.coins += sch1;
      }
    }

    var at = inSlot(srcUid);
    if (at >= 0) S.slots[at] = null;
    for (var i = 0; i < S.deck.length; i++) {
      if (S.deck[i].uid === srcUid) { S.deck.splice(i, 1); break; }
    }
    S.pending = 0; S.targeting = 0;
    sound.play('merge');
    paint();
    celebrateCard(tgtUid);
    return true;
  }

  /* ---------- 升星合成 ----------
     两张**同名同等级**的卡放到一起就合成：目标升 1 级，另一张消耗掉。
     桌面端是拖过去，触屏是点选一张再点另一张 —— 两条路都走 mergeCards()。
     ⚠️ 只有"同名同级"才触发，所以不会和"放进槽位"打架：不同名的卡照常放置。 */
  function canMerge(a, b) {
    if (!a || !b || a.uid === b.uid) return false;
    if (a.id !== b.id) return false;
    if ((a.lv || 1) !== (b.lv || 1)) return false;
    /* noLv 卡默认不能合成（晋升激励/升级补丁是消耗品，合了就是白丢），
       但带 starTo 的例外 —— 那是「进化链」（小火苗→新生之焰→燎原之火），
       两张同名合成就是往上进化一档。 */
    var ac = CARDS[a.id];
    if (ac.noLv && !ac.starTo) return false;
    if ((a.lv || 1) >= maxLvOf(ac)) return false;
    return true;
  }

  function mergeCards(keepUid, eatUid) {
    if (S.phase !== 'prep') return false;
    var keep = cardById(keepUid), eat = cardById(eatUid);
    if (!canMerge(keep, eat)) return false;

    var tc = CARDS[keep.id];
    if (tc.starTo) {
      /* 进化链：整张**换成下一张卡的 1 星版本**，等级不涨（noLv 卡本来也没有等级）。
         这里不能走下面那条 lv+1 的路 —— 那会让小火苗变成"2 级小火苗"。 */
      keep.id = tc.starTo;
      keep.lv = 1;
    } else {
      keep.lv = (keep.lv || 1) + 1;
      if (tc.starCoin) {
        var sch2 = tc.starCoin[starIdx(keep.lv)];
        if (sch2 !== undefined) S.coins += sch2;
      }
      /* 火焰瓶：升星时给**卡**（按是第几次升星取张数），直接进手牌 */
      if (tc.starGain) {
        var sg = tc.starGain;
        var sn = sg.n[starIdx(keep.lv)];
        if (sn === undefined) sn = sg.n[0];
        for (var sk = 0; sk < sn; sk++) addCard(sg.id, sg.lv || 1);
      }
    }

    var at = inSlot(eatUid);
    if (at >= 0) S.slots[at] = null;
    for (var i = 0; i < S.deck.length; i++) {
      if (S.deck[i].uid === eatUid) { S.deck.splice(i, 1); break; }
    }
    S.pending = 0; S.targeting = 0;
    sound.play('merge');
    paint();
    celebrateCard(keepUid);
    return true;
  }

  function clickSlot(i) {
    if (S.phase !== 'prep') return false;
    if (i < 0 || i >= slotCap()) return false;

    /* 出售模式：点有牌的槽 = 卖掉槽里那张（空槽什么也不做） */
    if (S.sellMode) return S.slots[i] ? sellCard(S.slots[i]) : false;

    /* 升级卡等着挑目标：点有牌的槽 = 升级那张卡（射程外就当普通过去，别吞掉点击） */
    if (S.targeting && S.slots[i] && S.slots[i] !== S.targeting &&
        upgradeableBy(cardById(S.targeting), cardById(S.slots[i]))) {
      return useUpgrade(S.targeting, S.slots[i]);
    }

    /* 捏着一张手牌，点到同名同级的卡 → 合成升星（槽里那张保留并升级） */
    if (S.pending && S.slots[i] && S.slots[i] !== S.pending) {
      var a = cardById(S.pending), b = cardById(S.slots[i]);
      if (canMerge(a, b)) return mergeCards(S.slots[i], S.pending);
    }

    /* 手里捏着牌：放进这个槽；槽里有人就换出来（换出来的回手牌，不自动再选中） */
    if (S.pending) {
      S.slots[i] = S.pending;
      S.pending = 0; S.targeting = 0;
      sound.play('place');
      paint();
      return true;
    }

    /* 手里没牌：点空槽无事，点有牌的取回 */
    if (!S.slots[i]) return false;
    S.slots[i] = null;
    sound.play('back');
    paint();
    return true;
  }

  function clearSlots() {
    if (S.phase !== 'prep') return false;
    for (var i = 0; i < S.slots.length; i++) S.slots[i] = null;
    S.pending = 0; S.targeting = 0;
    sound.play('back');
    paint();
    return true;
  }

  /* 把一个 uid 放到 toSlot —— 拖拽的落点，和点击放置共用同一套语义。
       fromSlot = -1 表示这张牌还在手牌里。
       目标槽已经有人：
         · 来自手牌 → 那张自动回手牌（它本来就没在别的槽里）
         · 来自别的槽 → 两张互换
     ⚠️ 这是纯状态操作，不碰 DOM / 不碰指针，所以拖拽的落点能被测试直接覆盖。 */
  function moveTo(uid, fromSlot, toSlot) {
    if (S.phase !== 'prep') return false;
    if (toSlot < 0 || toSlot >= slotCap()) return false;
    if (fromSlot === toSlot) return false;
    if (!cardById(uid)) return false;
    if (fromSlot >= 0 && S.slots[fromSlot] !== uid) return false;

    var target = S.slots[toSlot];
    if (fromSlot >= 0) S.slots[fromSlot] = target || null;
    S.slots[toSlot] = uid;
    S.pending = 0;
    sound.play(target ? 'swap' : 'place');
    paint();
    return true;
  }

  /* ---------- 出战 ---------- */

  /* 点右下角"出战"：先切屏、再开打。
     顺序很重要 —— phase 一改，paint() 就会把界面切成出战屏，
     所以这里是"进场 → 演出 → 结算面板"三段，中间都靠定时器留出呼吸。 */
  /* 只读取 resolve 的本次释放记录。幻化按目标卡，附加条件失败不抹掉基础伤害。 */
  var deckActions = {
    '基米': { attack:'hunt', buff:'pet' },
    '猛击': { attack:'upper', buff:'train' },
    '糖果': { attack:'sugar', buff:'snack' },
    '火球': { attack:'fire', buff:'assist' },
    '飞弹': { attack:'single', buff:'power' }
  };
  function animationFor(e) {
    var card = CARDS[e.copyTo ? e.copyTo.id : e.id];
    var actions = card && deckActions[card.minor];
    if (e.dmg > 0) {
      if (card === CARDS.coin && e.coins > 0) return 'coin';
      if (card && card.minor === '飞弹' && e.times >= 40) return 'swarm';
      return actions ? actions.attack : 'plain';
    }
    if (e.kind !== 'buff' || !card) return null;
    var changed = e.add > 0 || e.hitAdd > 0 || e.pct > 0 || e.pw > 0 || e.ld > 0 ||
      card.powerWarn || card.powerExtraPct || card.loadStep || card.loadExtraReps;
    if (!changed) return null;
    return actions ? actions.buff : 'cheer';
  }
  var stagePlayer;
  // 卡面规则仍在攻击前入账，右上角只显示已经飞到的部分。
  var pendingBattleCoins = 0;
  function makeStage(){
    const canvas=document.getElementById('battle-art'), c=canvas.getContext('2d');
    const resources={"head": [-58, -58, 116, 116, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNDgiIGhlaWdodD0iMzQ4IiB2aWV3Qm94PSItNTggLTU4IDExNiAxMTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoLTIxMCAtODEpIj48ZWxsaXBzZSBjeD0iMjEwIiBjeT0iODEiIHJ4PSI1MSIgcnk9IjUxIiBmaWxsPSIjZmZmOGU0IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNiIvPjxwYXRoIGQ9Ik0xNzAgNTRRMTU3IDk1IDIwNSAxMTFRMjM0IDEyMSAyNTUgOThRMjQxIDEzNyAxOTYgMTI3UTE0OCAxMTAgMTcwIDU0WiIgZmlsbD0iI2Y1Y2U5NSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNMTY2IDc0UTE3MyAxMDkgMjA2IDExN0wxOTUgMTE3IDIxOCAxMjZRMTY2IDEyNSAxNjMgODNaIiBmaWxsPSIjZTZhODc1IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzEuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzUuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzkuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxODMuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzMuMCIgY3k9Ijk3IiByeD0iMC45NTcwMDAwMDAwMDAwMDAxIiByeT0iMC45NTcwMDAwMDAwMDAwMDAxIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzcuMCIgY3k9Ijk3IiByeD0iMC45NTcwMDAwMDAwMDAwMDAxIiByeT0iMC45NTcwMDAwMDAwMDAwMDAxIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxODEuMCIgY3k9Ijk3IiByeD0iMC45NTcwMDAwMDAwMDAwMDAxIiByeT0iMC45NTcwMDAwMDAwMDAwMDAxIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzEuMCIgY3k9IjEwMSIgcng9IjAuODE0MDAwMDAwMDAwMDAwMSIgcnk9IjAuODE0MDAwMDAwMDAwMDAwMSIgZmlsbD0iI2MzN2I1YSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48ZWxsaXBzZSBjeD0iMTc1LjAiIGN5PSIxMDEiIHJ4PSIwLjgxNDAwMDAwMDAwMDAwMDEiIHJ5PSIwLjgxNDAwMDAwMDAwMDAwMDEiIGZpbGw9IiNjMzdiNWEiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PGVsbGlwc2UgY3g9IjE3My4wIiBjeT0iMTA1IiByeD0iMC42NzEiIHJ5PSIwLjY3MSIgZmlsbD0iI2MzN2I1YSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNMTgwIDUyUTE5NSAzNCAyMjEgMzgiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI1Ii8+PHBhdGggZD0iTTE5NSA5NEwxOTEgMTAxTTIwMiA5NkwxOTkgMTAyIiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMi4xIi8+PC9nPjwvc3ZnPg=="], "face": [-58, -58, 116, 116, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNDgiIGhlaWdodD0iMzQ4IiB2aWV3Qm94PSItNTggLTU4IDExNiAxMTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoLTIxMCAtODEpIj48cGF0aCBkPSJNMTk3IDY5TDIyNiA4NCAyMjUgODkgMTk0IDc4Wk0yNDEgODNMMjU4IDY1IDI1OSA3NSAyNDMgODlaIiBmaWxsPSIjMjAxYzI0IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDIxOCA5MSkgcm90YXRlKC0xMikgc2NhbGUoMSkiPjxlbGxpcHNlIGN4PSIwIiBjeT0iMCIgcng9IjQuNSIgcnk9IjkiIGZpbGw9IiMyMDFjMjQiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDI0OCA4OSkgcm90YXRlKDgpIHNjYWxlKDEpIj48ZWxsaXBzZSBjeD0iMCIgY3k9IjAiIHJ4PSIzLjciIHJ5PSI4IiBmaWxsPSIjMjAxYzI0IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjwvZz48cGF0aCBkPSJNMjIwIDExMVEyMjkgMTA2IDIzOSAxMDgiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjYiLz48L2c+PC9zdmc+"], "knot": [-180, -59, 360, 118, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDgwIiBoZWlnaHQ9IjM1NCIgdmlld0JveD0iLTE4MCAtNTkgMzYwIDExOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMTY5IC0xMjgpIj48cGF0aCBkPSJNMTU3IDEyNFExNjggMTA2IDE4MSAxMTRMMjE1IDEyNiAyMjAgMTQ0UTE5MCAxNTIgMTY3IDE0MUwxNTcgMTM0WiIgZmlsbD0iI2Y0NDIyNyIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuNSIvPjxwYXRoIGQ9Ik0xNjAgMTI0UTE4NCAxNDAgMjE1IDEzM0wyMTcgMTQyUTE4NiAxNDcgMTY4IDEzOFoiIGZpbGw9IiNhYzIzMzMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTE2OSAxMjlRMTg1IDE0MCAyMDIgMTM4IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZjlhNDYiIHN0cm9rZS13aWR0aD0iMi44Ii8+PHBhdGggZD0iTTE3NiAxNDJMMTg0IDEzN00xNTggMTI5TDE2NyAxMjkiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIyLjEiLz48L2c+PC9zdmc+"], "tail": [-180, -59, 360, 118, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDgwIiBoZWlnaHQ9IjM1NCIgdmlld0JveD0iLTE4MCAtNTkgMzYwIDExOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMTU5IC0xMzUpIj48cGF0aCBkPSJNMTY5IDEyNkMxMzAgMTA2IDk5IDE1MSA0OSAxNDNMNzIgMTU3IDU0IDE2M0MxMDAgMTc2IDEzNiAxMzggMTcwIDEzOVoiIGZpbGw9IiNmNDQyMjciIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0LjQiLz48cGF0aCBkPSJNNjYgMTYyTDEyMiAxMzkgMTU4IDEzMCAxNjQgMTM3UTEzNiAxMzMgOTQgMTU4WiIgZmlsbD0iI2FjMjMzMyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNNzAgMTQ3UTg5IDE1MSAxMzEgMTMwTDkwIDE1M1oiIGZpbGw9IiNmZmFjNDYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9nPjwvc3ZnPg=="], "tip": [-180, -59, 360, 118, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDgwIiBoZWlnaHQ9IjM1NCIgdmlld0JveD0iLTE4MCAtNTkgMzYwIDExOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtOTggLTExMykiPjxwYXRoIGQ9Ik0xMDkgOTdDODMgOTggNDAgMTE3IDkgODJMMjQgMTExIDkgMTA5UTMwIDE1MSAxMDEgMTI3WiIgZmlsbD0iI2Y0NDIyNyIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuNCIvPjxwYXRoIGQ9Ik0xNSAxMTRRNDAgMTM0IDk2IDExM0w5NiAxMjZRMzggMTQ2IDE1IDExNFoiIGZpbGw9IiNhYzIzMzMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTIzIDk5UTQ5IDEyMCAxMDAgMTAwTDk5IDEwOSA1OCAxMTcgNjUgMTEzUTM3IDExNSAyMyA5OVoiIGZpbGw9IiNmZmFiNDIiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTM3IDEyNEw0NyAxMjVNNTMgMTI1TDU1IDEyNSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIiLz48L2c+PC9zdmc+"], "streamer": [-180, -59, 360, 118, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDgwIiBoZWlnaHQ9IjM1NCIgdmlld0JveD0iLTE4MCAtNTkgMzYwIDExOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMTU4IC0xMjYpIj48cGF0aCBkPSJNMTczIDEyMFExMzcgODIgOTMgMTAwTDg4IDEzMFExMzUgMTE3IDE2NSAxMzlaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC41Ii8+PHBhdGggZD0iTTg2IDExM1ExMzYgOTQgMTY5IDEzM1ExMjEgMTE2IDkxIDEyOFoiIGZpbGw9IiNhYzIzMzMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTg5IDEwM1ExMjkgOTAgMTQ4IDEwNkwxMTIgMTA0IDk0IDExMFoiIGZpbGw9IiNmZjk3NDEiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTgzIDEwNEwxMDQgOTggMTA2IDExMiA4NCAxMTVaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik04MSAxMTRMMTA0IDEwOCAxMDQgMTI0IDg1IDEyOFoiIGZpbGw9IiNhYzIzMzMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTgyIDEwNUwxMDkgOTkgMTEwIDEwNCA4MiAxMTJaIiBmaWxsPSIjZmY5NzQxIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjwvZz48L3N2Zz4="], "footA": [-48, -59, 96, 118, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyODgiIGhlaWdodD0iMzU0IiB2aWV3Qm94PSItNDggLTU5IDk2IDExOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtNzkgLTMwNykiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDc5IDMwNykgcm90YXRlKDYpIHNjYWxlKDEpIj48cGF0aCBkPSJNLTEzLTEwTDctMTEgMTMtNFEzNC00IDM2IDlMMzUgMTVRMTYgMTktMTYgMTVMLTE3IDNaIiBmaWxsPSIjMzQzMzRiIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNSIvPjxwYXRoIGQ9Ik0tMTMgM0wtMi0zIDE4IDggMzMgNyAzNCAxNC0xMyAxNFoiIGZpbGw9IiMyMDFjMjQiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0xNiA3UTEzIDExIDM1IDdMMzYgMTVRMTEgMTgtMTYgMTVaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy4yIi8+PHBhdGggZD0iTS0xNCAxMEw0IDE0LTE0IDE0WiIgZmlsbD0iI2ZmODUyNiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNLTEyLTdMLTQtNyAwIDMtNyAyWiIgZmlsbD0iI2Y0NDIyNyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNOS0zTDUgMk0xNy0xTDEzIDQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZjlkZiIgc3Ryb2tlLXdpZHRoPSIzIi8+PHBhdGggZD0iTS0xMSAxM0wtMTAgMTZNLTYgMTRMLTUgMTYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIxLjciLz48L2c+PC9nPjwvc3ZnPg=="], "footB": [-48, -59, 96, 118, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyODgiIGhlaWdodD0iMzU0IiB2aWV3Qm94PSItNDggLTU5IDk2IDExOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjIzIC0zMDkpIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgyMjMgMzA5KSByb3RhdGUoMCkgc2NhbGUoMSkiPjxwYXRoIGQ9Ik0tMTMtMTBMNy0xMSAxMy00UTM0LTQgMzYgOUwzNSAxNVExNiAxOS0xNiAxNUwtMTcgM1oiIGZpbGw9IiMzNDMzNGIiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1Ii8+PHBhdGggZD0iTS0xMyAzTC0yLTMgMTggOCAzMyA3IDM0IDE0LTEzIDE0WiIgZmlsbD0iIzIwMWMyNCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNLTE2IDdRMTMgMTEgMzUgN0wzNiAxNVExMSAxOC0xNiAxNVoiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjIiLz48cGF0aCBkPSJNLTE0IDEwTDQgMTQtMTQgMTRaIiBmaWxsPSIjZmY4NTI2IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik0tMTItN0wtNC03IDAgMy03IDJaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik05LTNMNSAyTTE3LTFMMTMgNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmOWRmIiBzdHJva2Utd2lkdGg9IjMiLz48cGF0aCBkPSJNLTExIDEzTC0xMCAxNk0tNiAxNEwtNSAxNiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjEuNyIvPjwvZz48L2c+PC9zdmc+"], "fist": [-50, -50, 100, 100, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iMzAwIiB2aWV3Qm94PSItNTAgLTUwIDEwMCAxMDAiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMCAwKSI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMCAtMTQpIHJvdGF0ZSgwKSBzY2FsZSgxKSI+PHBhdGggZD0iTS0xNyAzTC0xNy04US0xNi0xMi0xMi0xMkwtOS0xOVEtNS0yMyAwLTIxTDYtMjNRMTItMjMgMTQtMTdRMjItMTggMjItMTBMMjIgMCAxMyAxMCA4IDEzLTExIDEyWiIgZmlsbD0iI2ZmZjlkZiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuMyIvPjxwYXRoIGQ9Ik0tMTUtNkwtMTAtOC04LTEgOCAyIDIwLTYgMjAgMCA4IDExLTkgMTBaIiBmaWxsPSIjZWZjMThlIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik0wLTIwTC0xLTEzTTEzLTE3TDEyLTEwTS0xNi05US05LTE0IDMtN0wxLTEtNi0xTTItMUw5IDMgMTctMSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuNSIvPjxwYXRoIGQ9Ik0tMTUgNUw5IDEwIDcgMjItMTYgMThaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy44Ii8+PHBhdGggZD0iTS0xNCA5TDggMTYgNiAyMC0xNCAxNloiIGZpbGw9IiNlZmMxOGUiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0xMiAxNEw3IDEzTS0xMCA3TDQgMTkiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIxLjYiLz48L2c+PC9nPjwvc3ZnPg=="], "card": [-35, -49, 70, 98, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMTAiIGhlaWdodD0iMjk0IiB2aWV3Qm94PSItMzUgLTQ5IDcwIDk4IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxyZWN0IHg9Ii0zMSIgeT0iLTQ1IiB3aWR0aD0iNjIiIGhlaWdodD0iOTAiIHJ4PSI2IiBmaWxsPSIjZmZkYTUzIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC4yIi8+PHBhdGggZD0iTS0yNi00MEgyNlY0MEgtMjZaIiBmaWxsPSIjYTQxZTMwIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMi4zIi8+PHBhdGggZD0iTS0yMi0yN0wtMTAtMzZIMTJMMjItMjhWMjdMMTEgMzZILTEyTC0yMiAyN1oiIGZpbGw9IiNmZmY0YzQiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIyLjEiLz48cGF0aCBkPSJNLTIxLTlMLTE2LTE4LTE0LTYtMy0yOCA5LTE5IDE4LTIzIDE3LTExIDIxLTkgMjEgMjAgNyAyNy0xNyAxOC0yMSAxMloiIGZpbGw9IiNmZmNiNWEiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMCAxKSByb3RhdGUoMCkgc2NhbGUoMC44OCkiPjxwYXRoIGQ9Ik0tNS0zMEMyLTEzLTIxLTEwLTE1IDRMLTIzLTJDLTI2IDEyLTE3IDI1LTIgMjVDMjEgMjYgMjkgNSAxNi0xMkwxNC0xUTEwLTIyLTUtMzBaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy4yIi8+PHBhdGggZD0iTTAtMThRMy03LTkgM0wtMTEtMVEtMTggMTQtMyAyMlExNyAyMiAxNiA2TDExIDExUTExLTMgMC0xOFoiIGZpbGw9IiNmZmNlMjkiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0xIDdRLTExIDIwLTIgMjJROSAyMiA0IDEwTDIgMTVaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjwvZz48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMjAgLTM0KSBzY2FsZSgwLjUpIj48cGF0aCBkPSJNMC0xMlExLTIgOSAwUTEgMSAwIDEyUS0xIDEtOSAwUS0xLTEgMC0xMloiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIwIi8+PC9nPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDIwIDM0KSBzY2FsZSgwLjUpIj48cGF0aCBkPSJNMC0xMlExLTIgOSAwUTEgMSAwIDEyUS0xIDEtOSAwUS0xLTEgMC0xMloiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIwIi8+PC9nPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDE1IC0yMikgc2NhbGUoMC40KSI+PHBhdGggZD0iTTAtMTJRMS0yIDkgMFExIDEgMCAxMlEtMSAxLTkgMFEtMS0xIDAtMTJaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMCIvPjwvZz48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgtMTAgMjYpIHNjYWxlKDAuMykiPjxwYXRoIGQ9Ik0wLTEyUTEtMiA5IDBRMSAxIDAgMTJRLTEgMS05IDBRLTEtMSAwLTEyWiIgZmlsbD0iI2Y0NDIyNyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjAiLz48L2c+PC9zdmc+"], "symbol": [-30, -32, 60, 64, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxODAiIGhlaWdodD0iMTkyIiB2aWV3Qm94PSItMzAgLTMyIDYwIDY0IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik0tNS0zMEMyLTEzLTIxLTEwLTE1IDRMLTIzLTJDLTI2IDEyLTE3IDI1LTIgMjVDMjEgMjYgMjkgNSAxNi0xMkwxNC0xUTEwLTIyLTUtMzBaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy4yIi8+PHBhdGggZD0iTTAtMThRMy03LTkgM0wtMTEtMVEtMTggMTQtMyAyMlExNyAyMiAxNiA2TDExIDExUTExLTMgMC0xOFoiIGZpbGw9IiNmZmNlMjkiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0xIDdRLTExIDIwLTIgMjJROSAyMiA0IDEwTDIgMTVaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjwvc3ZnPg=="], "palm": [-30, -60, 78, 80, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMzQiIGhlaWdodD0iMjQwIiB2aWV3Qm94PSItMzAgLTYwIDc4IDgwIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik0tMTEgMEwtMTctMTZRLTE5LTI0LTE1LTI5TC0xMC00OFEtNi01My0yLTQ4TDAtMjkgMTUtMzIgMjItMjQgMTgtMTIgOS0zIDggNFoiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjUiLz48cGF0aCBkPSJNLTEzLTI3TC03LTE2IDE0LTIzIDE0LTEyIDUgMS05IDFaIiBmaWxsPSIjZWZjMThlIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik0tMTItNkwxMS04IDEzIDYtMTAgOVoiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjMiLz48cGF0aCBkPSJNLTkgM0wxMC0zIDExIDQtOSA2WiIgZmlsbD0iI2VmYzE4ZSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNLTktMkwxMCAzTS00IDZMNy02IiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMS43Ii8+PC9zdmc+"], "digit0": [-10, -46, 20, 56, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MCIgaGVpZ2h0PSIxNjgiIHZpZXdCb3g9Ii0xMCAtNDYgMjAgNTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PHBhdGggZD0iTS01IDBMLTUgLTMyUS01IC00MCAxIC0zOVE2IC0zOSA1IC0zMkw1IDBaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik0tNSAwTC01IC0zMlEtNSAtNDAgMSAtMzlRNiAtMzkgNSAtMzJMNSAwIiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy40Ii8+PHBhdGggZD0iTS0zLTFWLTM0TDAtMloiIGZpbGw9IiNlZmMxOGUiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0zLTEyTDEtMTIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIxLjQiLz48L3N2Zz4="], "digit1": [-10, -46, 20, 56, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MCIgaGVpZ2h0PSIxNjgiIHZpZXdCb3g9Ii0xMCAtNDYgMjAgNTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PHBhdGggZD0iTS01IDBMLTUgLTI4US01IC0zNiAxIC0zNVE2IC0zNSA1IC0yOEw1IDBaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik0tNSAwTC01IC0yOFEtNSAtMzYgMSAtMzVRNiAtMzUgNSAtMjhMNSAwIiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy40Ii8+PHBhdGggZD0iTS0zLTFWLTMwTDAtMloiIGZpbGw9IiNlZmMxOGUiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0zLTEyTDEtMTIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIxLjQiLz48L3N2Zz4="], "digit2": [-10, -46, 20, 56, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MCIgaGVpZ2h0PSIxNjgiIHZpZXdCb3g9Ii0xMCAtNDYgMjAgNTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PHBhdGggZD0iTS01IDBMLTUgLTIxUS01IC0yOSAxIC0yOFE2IC0yOCA1IC0yMUw1IDBaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik0tNSAwTC01IC0yMVEtNSAtMjkgMSAtMjhRNiAtMjggNSAtMjFMNSAwIiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy40Ii8+PHBhdGggZD0iTS0zLTFWLTIzTDAtMloiIGZpbGw9IiNlZmMxOGUiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0zLTEyTDEtMTIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIxLjQiLz48L3N2Zz4="], "digit3": [-10, -46, 20, 56, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MCIgaGVpZ2h0PSIxNjgiIHZpZXdCb3g9Ii0xMCAtNDYgMjAgNTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PHBhdGggZD0iTS01IDBMLTUgLTE1US01IC0yMyAxIC0yMlE2IC0yMiA1IC0xNUw1IDBaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxwYXRoIGQ9Ik0tNSAwTC01IC0xNVEtNSAtMjMgMSAtMjJRNiAtMjIgNSAtMTVMNSAwIiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy40Ii8+PHBhdGggZD0iTS0zLTFWLTE3TDAtMloiIGZpbGw9IiNlZmMxOGUiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS0zLTEyTDEtMTIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIxLjQiLz48L3N2Zz4="], "thumb": [-25, -44, 52, 57, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNTYiIGhlaWdodD0iMTcxIiB2aWV3Qm94PSItMjUgLTQ0IDUyIDU3IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik0tMTItMTJMLTE3LTIwUS0xNy0yNS0xMS0yNkwtMS0yNSAxMC0zM1ExNi0zNSAxOC0zMVEyMC0yNyAxNi0yNEw0LTEzLTMtMTEiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjQiLz48cGF0aCBkPSJNLTEzLTIwTDAtMTggMTYtMzAgMTUtMjYgMy0xNS01LTEzWiIgZmlsbD0iI2VmYzE4ZSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48L3N2Zz4="], "tailBean": [223, 143, 134, 164, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMzUiIGhlaWdodD0iNDEwIiB2aWV3Qm94PSIyMjMgMTQzIDEzNCAxNjQiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgZGF0YS1wYXJ0PSJ0YWlsIj48cGF0aCBkPSJNMjQzIDI1NlEzMzAgMjY1IDMwNSAxOThMMjg3IDIwNyAzMDQgMTU3IDM0MCAxOTMgMzIyIDE5MlEzNTUgMjg3IDI0NCAyOTFaIiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNSIgLz48cGF0aCBkPSJNMzAyIDE2NUwzMzIgMTg5IDMxOCAxODMgMzExIDE5OCAzMDggMTg3IDI5NSAxOThaIiBmaWxsPSIjZDlmZjcyIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMjk0IDI0OEwzMDcgMjU5TTMwNyAyMzBMMzIyIDIzNyIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMiIC8+PC9nPjwvc3ZnPg=="], "feetBean": [23, 253, 254, 88, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MzUiIGhlaWdodD0iMjIwIiB2aWV3Qm94PSIyMyAyNTMgMjU0IDg4IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0icGF3Ij48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSg5OSAyOTkpIHJvdGF0ZSgtMTIpIHNjYWxlKDEpIj48cGF0aCBkPSJNMjktMjRMMzYgN1EzMiAyNy00MyAxOFEtNTYgMy0yOC05TC0xNy0yNFoiIGZpbGw9IiMxNTUyNjUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1IiAvPjxwYXRoIGQ9Ik0tNDMgMThMLTU1IDE3US01MiA1LTM2IDJMLTMyIDE3TS0yMyAxOUwtMzUgMTlRLTMxIDYtMTggNkwtMTUgMTlaIiBmaWxsPSIjZmZmOGU0IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy4yIiAvPjwvZz48L2c+PGcgZGF0YS1wYXJ0PSJwYXciPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDIyMiAzMDEpIHJvdGF0ZSg1KSBzY2FsZSgxKSI+PHBhdGggZD0iTTI5LTI0TDM2IDdRMzIgMjctNDMgMThRLTU2IDMtMjgtOUwtMTctMjRaIiBmaWxsPSIjMTU1MjY1IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNSIgLz48cGF0aCBkPSJNLTQzIDE4TC01NSAxN1EtNTIgNS0zNiAyTC0zMiAxN00tMjMgMTlMLTM1IDE5US0zMSA2LTE4IDZMLTE1IDE5WiIgZmlsbD0iI2ZmZjhlNCIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMuMiIgLz48L2c+PC9nPjwvc3ZnPg=="], "fin0": [18, 53, 321, 216, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDIiIGhlaWdodD0iNTQwIiB2aWV3Qm94PSIxOCA1MyAzMjEgMjE2IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0icXVpbGwiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDEwOCAxNDgpIHJvdGF0ZSgtMzIpIHNjYWxlKDAuODQpIj48cGF0aCBkPSJNLTI2IDRRLTYtMjctMjEtNjBRMTQtNTMgMjQtM1oiIGZpbGw9IiNkOWZmNzIiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1IiAvPjxwYXRoIGQ9Ik0tMTMtNTBRMTItMzUgNCAwTDIxLTFRMTItMzUtMTMtNTBaIiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNLTE5LTEwTDQtMTQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIyLjQiIC8+PC9nPjwvZz48L3N2Zz4="], "fin1": [18, 53, 321, 216, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDIiIGhlaWdodD0iNTQwIiB2aWV3Qm94PSIxOCA1MyAzMjEgMjE2IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0icXVpbGwiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDE2MyAxMzkpIHJvdGF0ZSgtNykgc2NhbGUoMSkiPjxwYXRoIGQ9Ik0tMjYgNFEtNi0yNy0yMS02MFExNC01MyAyNC0zWiIgZmlsbD0iI2Q5ZmY3MiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUiIC8+PHBhdGggZD0iTS0xMy01MFExMi0zNSA0IDBMMjEtMVExMi0zNS0xMy01MFoiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMTktMTBMNC0xNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuNCIgLz48L2c+PC9nPjwvc3ZnPg=="], "fin2": [18, 53, 321, 216, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDIiIGhlaWdodD0iNTQwIiB2aWV3Qm94PSIxOCA1MyAzMjEgMjE2IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0icXVpbGwiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDIyMyAxNTcpIHJvdGF0ZSgyMykgc2NhbGUoMS4wNSkiPjxwYXRoIGQ9Ik0tMjYgNFEtNi0yNy0yMS02MFExNC01MyAyNC0zWiIgZmlsbD0iI2Q5ZmY3MiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUiIC8+PHBhdGggZD0iTS0xMy01MFExMi0zNSA0IDBMMjEtMVExMi0zNS0xMy01MFoiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMTktMTBMNC0xNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuNCIgLz48L2c+PC9nPjwvc3ZnPg=="], "fin3": [18, 53, 321, 216, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDIiIGhlaWdodD0iNTQwIiB2aWV3Qm94PSIxOCA1MyAzMjEgMjE2IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0icXVpbGwiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDI2NiAxOTApIHJvdGF0ZSg2MSkgc2NhbGUoMC45MykiPjxwYXRoIGQ9Ik0tMjYgNFEtNi0yNy0yMS02MFExNC01MyAyNC0zWiIgZmlsbD0iI2Q5ZmY3MiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUiIC8+PHBhdGggZD0iTS0xMy01MFExMi0zNSA0IDBMMjEtMVExMi0zNS0xMy01MFoiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMTktMTBMNC0xNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuNCIgLz48L2c+PC9nPjwvc3ZnPg=="], "fin4": [18, 53, 321, 216, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDIiIGhlaWdodD0iNTQwIiB2aWV3Qm94PSIxOCA1MyAzMjEgMjE2IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0icXVpbGwiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDI3NCAyMjkpIHJvdGF0ZSg4NCkgc2NhbGUoMC43MSkiPjxwYXRoIGQ9Ik0tMjYgNFEtNi0yNy0yMS02MFExNC01MyAyNC0zWiIgZmlsbD0iI2Q5ZmY3MiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUiIC8+PHBhdGggZD0iTS0xMy01MFExMi0zNSA0IDBMMjEtMVExMi0zNS0xMy01MFoiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMTktMTBMNC0xNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuNCIgLz48L2c+PC9nPjwvc3ZnPg=="], "bean": [23, 93, 284, 228, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI3MTAiIGhlaWdodD0iNTcwIiB2aWV3Qm94PSIyMyA5MyAyODQgMjI4IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0iYm9keSI+PHBhdGggZD0iTTQxIDIzOVEzMCAyMDYgNTIgMTcxUTcwIDEyNiAxNDIgMTE3UTIxOCAxMDQgMjY0IDE2NlEzMDkgMjI4IDI3MiAyNzJRMjU0IDMwNCAxODYgMzA2TDExOSAzMDRRNDYgMjk1IDQxIDIzOVoiIGZpbGw9IiMyZmQ4YjEiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI2IiAvPjxwYXRoIGQ9Ik01MyAxNzRRMTE2IDk1IDIyMSAxNDJRMjU0IDE1OSAyNjUgMTg5UTIyNiAxNDIgMTcyIDE0NkwxOTQgMTUzUTEwMCAxMzYgNTMgMTc0WiIgZmlsbD0iIzk1ZmZjYiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTQ1IDIzMVE3NCAyNzkgMTgwIDI1OVEyNTIgMjM5IDI1OSAxNjdRMzEyIDI0MCAyNTMgMjg2UTIxMSAzMTUgOTkgMjk3UTU3IDI4OSA0NSAyMzFaIiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNODAgMjg0UTIxNCAzMTMgMjgwIDIzN0wyNjggMjcwIDI0NiAyODkgMTk2IDMwMiAxMTEgMzAwWiIgZmlsbD0iIzE1NTI2NSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIzMC4wIiBjeT0iMTgzIiByeD0iMS42IiByeT0iMS42IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjM2LjAiIGN5PSIxODMiIHJ4PSIxLjYiIHJ5PSIxLjYiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNDIuMCIgY3k9IjE4MyIgcng9IjEuNiIgcnk9IjEuNiIgZmlsbD0iIzE2OGI4YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI0OC4wIiBjeT0iMTgzIiByeD0iMS42IiByeT0iMS42IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjU0LjAiIGN5PSIxODMiIHJ4PSIxLjYiIHJ5PSIxLjYiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNjAuMCIgY3k9IjE4MyIgcng9IjEuNiIgcnk9IjEuNiIgZmlsbD0iIzE2OGI4YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI2Ni4wIiBjeT0iMTgzIiByeD0iMS42IiByeT0iMS42IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjMzLjAiIGN5PSIxODkiIHJ4PSIxLjM5MjAwMDAwMDAwMDAwMDEiIHJ5PSIxLjM5MjAwMDAwMDAwMDAwMDEiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyMzkuMCIgY3k9IjE4OSIgcng9IjEuMzkyMDAwMDAwMDAwMDAwMSIgcnk9IjEuMzkyMDAwMDAwMDAwMDAwMSIgZmlsbD0iIzE2OGI4YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI0NS4wIiBjeT0iMTg5IiByeD0iMS4zOTIwMDAwMDAwMDAwMDAxIiByeT0iMS4zOTIwMDAwMDAwMDAwMDAxIiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjUxLjAiIGN5PSIxODkiIHJ4PSIxLjM5MjAwMDAwMDAwMDAwMDEiIHJ5PSIxLjM5MjAwMDAwMDAwMDAwMDEiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNTcuMCIgY3k9IjE4OSIgcng9IjEuMzkyMDAwMDAwMDAwMDAwMSIgcnk9IjEuMzkyMDAwMDAwMDAwMDAwMSIgZmlsbD0iIzE2OGI4YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI2My4wIiBjeT0iMTg5IiByeD0iMS4zOTIwMDAwMDAwMDAwMDAxIiByeT0iMS4zOTIwMDAwMDAwMDAwMDAxIiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjMwLjAiIGN5PSIxOTUiIHJ4PSIxLjE4NCIgcnk9IjEuMTg0IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjM2LjAiIGN5PSIxOTUiIHJ4PSIxLjE4NCIgcnk9IjEuMTg0IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjQyLjAiIGN5PSIxOTUiIHJ4PSIxLjE4NCIgcnk9IjEuMTg0IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjQ4LjAiIGN5PSIxOTUiIHJ4PSIxLjE4NCIgcnk9IjEuMTg0IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjU0LjAiIGN5PSIxOTUiIHJ4PSIxLjE4NCIgcnk9IjEuMTg0IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjMzLjAiIGN5PSIyMDEiIHJ4PSIwLjk3NiIgcnk9IjAuOTc2IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjM5LjAiIGN5PSIyMDEiIHJ4PSIwLjk3NiIgcnk9IjAuOTc2IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjQ1LjAiIGN5PSIyMDEiIHJ4PSIwLjk3NiIgcnk9IjAuOTc2IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjUxLjAiIGN5PSIyMDEiIHJ4PSIwLjk3NiIgcnk9IjAuOTc2IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjMwLjAiIGN5PSIyMDciIHJ4PSIwLjc2OCIgcnk9IjAuNzY4IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjM2LjAiIGN5PSIyMDciIHJ4PSIwLjc2OCIgcnk9IjAuNzY4IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjQyLjAiIGN5PSIyMDciIHJ4PSIwLjc2OCIgcnk9IjAuNzY4IiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjMzLjAiIGN5PSIyMTMiIHJ4PSIwLjU1OTk5OTk5OTk5OTk5OTkiIHJ5PSIwLjU1OTk5OTk5OTk5OTk5OTkiIGZpbGw9IiMxNjhiOGMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyMzkuMCIgY3k9IjIxMyIgcng9IjAuNTU5OTk5OTk5OTk5OTk5OSIgcnk9IjAuNTU5OTk5OTk5OTk5OTk5OSIgZmlsbD0iIzE2OGI4YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIzMC4wIiBjeT0iMjE5IiByeD0iMC4zNTIiIHJ5PSIwLjM1MiIgZmlsbD0iIzE2OGI4YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTIxNyAxNDJMMjMzIDE3MyAyMzkgMTU4IDI0NSAxNzggMjUzIDE1N1oiIGZpbGw9IiMxNTUyNjUiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvZz48ZyBkYXRhLXBhcnQ9ImJlbGx5Ij48cGF0aCBkPSJNNTMgMjU1UTExMCAyMTUgMjA0IDI0NVEyMjggMjY0IDIyMSAyOTVRMTU5IDMxNSA5MiAyOTRRNjAgMjgzIDUzIDI1NVoiIGZpbGw9IiNkOWZmNzIiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0IiAvPjxwYXRoIGQ9Ik03MCAyNzZRMTI5IDI5OCAyMTkgMjc0TDIxOSAyOTNRMTMyIDMxOCA3MCAyNzZaIiBmaWxsPSIjODNjNjZkIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMTA2IDI4NVExMzQgMjk0IDE3MSAyODYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzE1NTI2NSIgc3Ryb2tlLXdpZHRoPSIyLjYiIC8+PC9nPjxnIGRhdGEtcGFydD0ibW91dGgiPjxwYXRoIGQ9Ik01NCAyMjRRMTQyIDI1NSAyMjggMjEwUTIwOSAyNzEgMTM2IDI3NlE3NyAyNzQgNTQgMjI0WiIgZmlsbD0iIzU3MjEzYyIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUiIC8+PHBhdGggZD0iTTEwMCAyNjRRMTE0IDI0NSAxNDUgMjU2UTE3NiAyNDAgMTkwIDI1N1ExNDQgMjg1IDEwMCAyNjRaIiBmaWxsPSIjZmY2NTk3IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNNzIgMjMwTDgxIDI1NiA5NiAyMzZNMTc0IDIzMEwxOTMgMjUwIDIwNCAyMjJaIiBmaWxsPSIjZmZmOGU0IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy43IiAvPjxwYXRoIGQ9Ik0yMTggMjA0UTIzMCAyMDQgMjM2IDIxOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMuNSIgLz48L2c+PC9zdmc+"], "sclera": [48, 113, 154, 139, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzODUiIGhlaWdodD0iMzQ3IiB2aWV3Qm94PSI0OCAxMTMgMTU0IDEzOSIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZWxsaXBzZSBjeD0iMTI1IiBjeT0iMTgzIiByeD0iNjUiIHJ5PSI1OCIgZmlsbD0iI2ZmZjhlNCIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUuOCIgLz48cGF0aCBkPSJNNjggMTY2UTYzIDIwNyAxMTIgMjIzUTE0OSAyMzcgMTgzIDIwMFExNjUgMjQ1IDExNCAyMzdRNTUgMjI2IDYzIDE3N1oiIGZpbGw9IiNmN2NmODYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvc3ZnPg=="], "iris": [53, 123, 119, 117, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyOTciIGhlaWdodD0iMjkyIiB2aWV3Qm94PSI1MyAxMjMgMTE5IDExNyIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZWxsaXBzZSBjeD0iMTEzIiBjeT0iMTgzIiByeD0iNDQiIHJ5PSI0NCIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuNCIgLz48cGF0aCBkPSJNNzQgMTg4UTk4IDIxNyAxNTIgMTgxUTE0NCAyMjcgMTA1IDIyNFE3OCAyMTcgNzQgMTg4WiIgZmlsbD0iI2ZmODUyNiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjEwNSIgY3k9IjE4MiIgcng9IjIzIiByeT0iMzMiIGZpbGw9IiMyMDFjMjQiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSI5NiIgY3k9IjE2NyIgcng9IjEwIiByeT0iMTAiIGZpbGw9IndoaXRlIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMTE1IiBjeT0iMTkzIiByeD0iNCIgcnk9IjQiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0xNDQgMTY5TDE0OSAxNzhNMTM4IDE2MUwxMzkgMTYyIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmY5ZGYiIHN0cm9rZS13aWR0aD0iMy42IiAvPjwvc3ZnPg=="], "cheeks": [23, 88, 214, 141, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MzUiIGhlaWdodD0iMzUyIiB2aWV3Qm94PSIyMyA4OCAyMTQgMTQxIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik03NyAxMzNRMTIzIDEwOCAxNjYgMTQxTDE3NSAxMzFRMTM3IDk1IDc3IDEzM1oiIGZpbGw9IiMyMDFjMjQiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDQ5IDIwOCkgcm90YXRlKC0xNCkgc2NhbGUoMSkiPjxlbGxpcHNlIGN4PSIwIiBjeT0iMCIgcng9IjEzIiByeT0iNyIgZmlsbD0iI2ZjNzU2MSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuNSIgLz48cGF0aCBkPSJNLTkgMkwtNS0zSC0yTC01IDJaTTAgM0w0LTNIN0w0IDNaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L2c+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMjA5IDE5Nikgcm90YXRlKC0xNCkgc2NhbGUoMSkiPjxlbGxpcHNlIGN4PSIwIiBjeT0iMCIgcng9IjEzIiByeT0iNyIgZmlsbD0iI2ZjNzU2MSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuNSIgLz48cGF0aCBkPSJNLTkgMkwtNS0zSC0yTC01IDJaTTAgM0w0LTNIN0w0IDNaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L2c+PC9zdmc+"], "pawBean": [183, 223, 94, 80, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMzUiIGhlaWdodD0iMjAwIiB2aWV3Qm94PSIxODMgMjIzIDk0IDgwIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0iZnJvbnRQYXciPjxwYXRoIGQ9Ik0yNTEgMjQyUTI2NSAyNTUgMjUyIDI3MUwyMjEgMjg0UTE5NCAyODMgMjAwIDI2MUwyMTcgMjQxIiBmaWxsPSIjMTY4YjhjIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC42IiAvPjxwYXRoIGQ9Ik0yMDQgMjY2UTIwNyAyNDYgMjI3IDI0NEwyMTUgMjYxWiIgZmlsbD0iIzk1ZmZjYiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTIxMiAyODBMMjE2IDI2OU0yMjQgMjgxTDIyOSAyNjgiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjIiIC8+PC9nPjwvc3ZnPg=="], "bs0": [228, 58, 85, 99, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMTIiIGhlaWdodD0iMjQ3IiB2aWV3Qm94PSIyMjggNTggODUgOTkiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMjY1IDEwMikgc2NhbGUoMS4yKSI+PHBhdGggZD0iTTAtMTJRMS0yIDkgMFExIDEgMCAxMlEtMSAxLTkgMFEtMS0xIDAtMTJaIiBmaWxsPSIjZDlmZjcyIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMi40IiAvPjwvZz48L3N2Zz4="], "bs1": [228, 58, 85, 99, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMTIiIGhlaWdodD0iMjQ3IiB2aWV3Qm94PSIyMjggNTggODUgOTkiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMjg2IDExOSkgc2NhbGUoMC42KSI+PHBhdGggZD0iTTAtMTJRMS0yIDkgMFExIDEgMCAxMlEtMSAxLTkgMFEtMS0xIDAtMTJaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMyIgLz48L2c+PC9zdmc+"], "wing": [-7, 63, 359, 171, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4OTciIGhlaWdodD0iNDI3IiB2aWV3Qm94PSItNyA2MyAzNTkgMTcxIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik0xMTYgMTg0UTMwIDEzNiAzMCA4NUwxNCAxNDUgMzQgMTM5IDE1IDE3NiA2NSAxODMgNTIgMTk3IDEyNiAyMTdNMjAxIDE4NFEyOTIgMTczIDMzNSA4OUwzMzEgMTY2IDMxMyAxNTEgMzMwIDE5OSAyODkgMTkzIDI5OCAyMDkgMjEyIDIxNloiIGZpbGw9IiM3ODQ0YzIiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1IiAvPjxwYXRoIGQ9Ik0yNjAgMTc1TDMxNSAxMzUgMjkxIDE2NSAzMTMgMTg0IDI3MSAxNzggMjg1IDE5NiAyMzEgMTk1Wk0zNyAxMzlMNjIgMTczIDM1IDE2NiA1MCAxNjJaIiBmaWxsPSIjYjU4OGZiIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L3N2Zz4="], "vapor": [83, 178, 254, 179, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2MzUiIGhlaWdodD0iNDQ3IiB2aWV3Qm94PSI4MyAxNzggMjU0IDE3OSIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48cGF0aCBkPSJNOTggMTk3UTEwNSAyODUgMTg5IDI4MEMyNTQgMjc2IDI2OCAzMjMgMjE5IDMyMFEyOTkgMzU1IDI5NiAyNzhMMzE2IDI4OVEzMTAgMjA2IDIzMiAyMThaIiBmaWxsPSIjNzg0NGMyIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNS41IiAvPjxwYXRoIGQ9Ik0xNzYgMjM5UTI1OSAyMjAgMjkzIDI3MUwyOTcgMjQ4IDMxMSAyODAgMjkwIDI3MVEyOTggMzE4IDI2MCAzMjJRMjg4IDI4NiAyNDEgMjcyWiIgZmlsbD0iI2I1ODhmYiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTEyMSAyMzFRMTc5IDI2OSAyMjMgMjU0UTI3MiAyNTEgMjc3IDI4OFEyNTEgMjYzIDIxNyAyNzdRMTM4IDI5NyAxMjEgMjMxWiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTI2MyAzMTVRMjgwIDMwOSAyNzUgMjg5IiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMi42IiAvPjwvc3ZnPg=="], "fox0": [-7, 13, 104, 114, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNjAiIGhlaWdodD0iMjg1IiB2aWV3Qm94PSItNyAxMyAxMDQgMTE0IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDQ5IDEwMSkgcm90YXRlKC0xOSkgc2NhbGUoMC42MykiPjxwYXRoIGQ9Ik0tMiA0Qy00MS00LTE2LTMxLTI0LTUxTC0xMi00MFEtNC02MS0xOC04M1EyNC02MiAxMi0yOUwyNC00MVEzMy01LTIgNFoiIGZpbGw9IiM1MGU3ZjEiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0LjQiIC8+PHBhdGggZD0iTS0yIDFRLTI1LTgtNy0zMUwtNS0yMVE4LTMxIDUtNDZRMjItMTQtMiAxWiIgZmlsbD0iI2ZmZjhlNCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PC9nPjwvc3ZnPg=="], "fox1": [229, 13, 123, 138, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDciIGhlaWdodD0iMzQ1IiB2aWV3Qm94PSIyMjkgMTMgMTIzIDEzOCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgyODUgMTI1KSByb3RhdGUoMjEpIHNjYWxlKDAuOTEpIj48cGF0aCBkPSJNLTIgNEMtNDEtNC0xNi0zMS0yNC01MUwtMTItNDBRLTQtNjEtMTgtODNRMjQtNjIgMTItMjlMMjQtNDFRMzMtNS0yIDRaIiBmaWxsPSIjNTBlN2YxIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC40IiAvPjxwYXRoIGQ9Ik0tMiAxUS0yNS04LTctMzFMLTUtMjFROC0zMSA1LTQ2UTIyLTE0LTIgMVoiIGZpbGw9IiNmZmY4ZTQiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvZz48L3N2Zz4="], "fox2": [-43, 73, 171, 198, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MjciIGhlaWdodD0iNDk1IiB2aWV3Qm94PSItNDMgNzMgMTcxIDE5OCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyBkYXRhLXBhcnQ9InNsZWV2ZSI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoOTMgMTc3KSByb3RhdGUoMjgpIHNjYWxlKDEpIj48ZyB0cmFuc2Zvcm09InNjYWxlKC0xIDEpIj48cGF0aCBkPSJNMC03UTM1IDE0IDc5LThMNjcgMTIgOTQgN1E2OSA1OSAyNSA2NUwtNCA0NloiIGZpbGw9IiM3ODQ0YzIiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1IiAvPjxwYXRoIGQ9Ik0xMyAxNFE0NSAzOCA3OSAxOVE2MyA1MSAyMSA2MloiIGZpbGw9IiMzYjIzNWMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik02MCAxTDc2LTIxIDgyIDEgOTktMTMgOTQgOSAxMDggNlExMDMgMjkgNzYgMzNaIiBmaWxsPSIjMzQzMzRiIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIgLz48cGF0aCBkPSJNNTkgMkw3OSAzMiA2NyA0MCA0NSA4WiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMiIC8+PHBhdGggZD0iTTU3IDhMNzEgMzIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvZz48L2c+PC9nPjwvc3ZnPg=="], "fox3": [177, 111, 170, 166, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MjUiIGhlaWdodD0iNDE1IiB2aWV3Qm94PSIxNzcgMTExIDE3MCAxNjYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgZGF0YS1wYXJ0PSJzbGVldmUiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDIwNSAxNzcpIHJvdGF0ZSgtOSkgc2NhbGUoMSkiPjxnIHRyYW5zZm9ybT0ic2NhbGUoMSAxKSI+PHBhdGggZD0iTTAtN1EzNSAxNCA3OS04TDY3IDEyIDk0IDdRNjkgNTkgMjUgNjVMLTQgNDZaIiBmaWxsPSIjNzg0NGMyIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNSIgLz48cGF0aCBkPSJNMTMgMTRRNDUgMzggNzkgMTlRNjMgNTEgMjEgNjJaIiBmaWxsPSIjM2IyMzVjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNNjAgMUw3Ni0yMSA4MiAxIDk5LTEzIDk0IDkgMTA4IDZRMTAzIDI5IDc2IDMzWiIgZmlsbD0iIzM0MzM0YiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQiIC8+PHBhdGggZD0iTTU5IDJMNzkgMzIgNjcgNDAgNDUgOFoiIGZpbGw9IiNmZmNlMjkiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzIiAvPjxwYXRoIGQ9Ik01NyA4TDcxIDMyIiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMiIgLz48L2c+PC9nPjwvZz48L3N2Zz4="], "fox4": [47, 127, 225, 160, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1NjIiIGhlaWdodD0iNDAwIiB2aWV3Qm94PSI0NyAxMjcgMjI1IDE2MCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyBkYXRhLXBhcnQ9Im1hbnRsZSI+PHBhdGggZD0iTTk2IDE1NFExNzAgMTI2IDIyNCAxNzFRMjE2IDIyNSAyNDggMjM5TDE5NiAyMzQgMTgxIDI1NiAxNDggMjQxIDExNCAyNjMgMTAxIDIzOCA2NyAyNDVROTcgMTk5IDk2IDE1NFoiIGZpbGw9IiMzYjIzNWMiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1IiAvPjxwYXRoIGQ9Ik0xMDAgMjAzTDgyIDIzNyAxMTAgMjI1IDEyMCAyNTEgMTQ2IDIyNCAxODAgMjQ5IDE5NCAyMjQgMjM1IDIzNSAyMTAgMjA1WiIgZmlsbD0iIzc4NDRjMiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTc5IDIzOEwxMDYgMjI4IDExNiAyNTMgMTQ3IDIzMiAxNzkgMjQ4IDE5NSAyMjcgMjMzIDIzNiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuMiIgLz48L2c+PC9zdmc+"], "fox5": [23, -2, 264, 222, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NjAiIGhlaWdodD0iNTU1IiB2aWV3Qm94PSIyMyAtMiAyNjQgMjIyIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0iaG9vZCI+PHBhdGggZD0iTTY4IDEwOEw2MCAyOCAxMjEgNjNRMTYyIDQ2IDE5OCA2M0wyNjQgMjIgMjQ3IDk3UTI3NSAxMjcgMjM1IDE2OEwyNTkgMTYyUTIzMCAyMDAgMTQ2IDE5N1EzNiAxOTcgNDcgMTMwWiIgZmlsbD0iIzc4NDRjMiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUuNSIgLz48cGF0aCBkPSJNNjcgNDNMOTIgOTUgMTExIDcxWk0yMDggNzVMMjUyIDM2IDIzNSAxMDBaIiBmaWxsPSIjM2IyMzVjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNNjggNDBMNzUgODkgODEgODFaTTI1MCAzNEwyMDkgNzQgMjE5IDc2IDIzOSA1OSAyMzMgNzRaIiBmaWxsPSIjYjU4OGZiIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNNTcgMTIzUTY5IDE3OSAxODAgMTY0UTIzMCAxNjQgMjUzIDEyMFEyNTIgMTUxIDIyNCAxNzZMMjQ1IDE3MVEyMTUgMjA1IDExMSAxOTJMNjYgMTc1WiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxMC4wIiBjeT0iMTIwIiByeD0iMS4yIiByeT0iMS4yIiBmaWxsPSIjM2IyMzVjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjE1LjAiIGN5PSIxMjAiIHJ4PSIxLjIiIHJ5PSIxLjIiIGZpbGw9IiMzYjIzNWMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyMjAuMCIgY3k9IjEyMCIgcng9IjEuMiIgcnk9IjEuMiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIyNS4wIiBjeT0iMTIwIiByeD0iMS4yIiByeT0iMS4yIiBmaWxsPSIjM2IyMzVjIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjMwLjAiIGN5PSIxMjAiIHJ4PSIxLjIiIHJ5PSIxLjIiIGZpbGw9IiMzYjIzNWMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyMzUuMCIgY3k9IjEyMCIgcng9IjEuMiIgcnk9IjEuMiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxMi41IiBjeT0iMTI1IiByeD0iMS4wNDQiIHJ5PSIxLjA0NCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxNy41IiBjeT0iMTI1IiByeD0iMS4wNDQiIHJ5PSIxLjA0NCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIyMi41IiBjeT0iMTI1IiByeD0iMS4wNDQiIHJ5PSIxLjA0NCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIyNy41IiBjeT0iMTI1IiByeD0iMS4wNDQiIHJ5PSIxLjA0NCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIzMi41IiBjeT0iMTI1IiByeD0iMS4wNDQiIHJ5PSIxLjA0NCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxMC4wIiBjeT0iMTMwIiByeD0iMC44ODgiIHJ5PSIwLjg4OCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxNS4wIiBjeT0iMTMwIiByeD0iMC44ODgiIHJ5PSIwLjg4OCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIyMC4wIiBjeT0iMTMwIiByeD0iMC44ODgiIHJ5PSIwLjg4OCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIyNS4wIiBjeT0iMTMwIiByeD0iMC44ODgiIHJ5PSIwLjg4OCIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxMi41IiBjeT0iMTM1IiByeD0iMC43MzIiIHJ5PSIwLjczMiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxNy41IiBjeT0iMTM1IiByeD0iMC43MzIiIHJ5PSIwLjczMiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIyMi41IiBjeT0iMTM1IiByeD0iMC43MzIiIHJ5PSIwLjczMiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxMC4wIiBjeT0iMTQwIiByeD0iMC41NzYiIHJ5PSIwLjU3NiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxNS4wIiBjeT0iMTQwIiByeD0iMC41NzYiIHJ5PSIwLjU3NiIgZmlsbD0iIzNiMjM1YyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjIxMi41IiBjeT0iMTQ1IiByeD0iMC40MiIgcnk9IjAuNDIiIGZpbGw9IiMzYjIzNWMiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvZz48L3N2Zz4="], "mask": [37, 48, 210, 159, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MjUiIGhlaWdodD0iMzk3IiB2aWV3Qm94PSIzNyA0OCAyMTAgMTU5IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik02MSA3MEwxMTYgOTBRMTQ2IDY4IDE3NSA4OUwyMjcgNjEgMjA4IDExNiAyMjcgMTM0IDIwMiAxMzkgMjExIDE0OVExODcgMTY2IDE0OCAxODBMMTMxIDE4OFExMDIgMTc0IDcwIDE1NUw3OCAxNDYgNTcgMTQwIDczIDEyMloiIGZpbGw9IiNmZmY4ZTQiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1IiAvPjxwYXRoIGQ9Ik0yMTggNzJMMTkwIDEyMiAyMDggMTMxIDE4MiAxMzMgMTkzIDE0MyAxNDAgMTc4IDE5MSAxNTUgMjA1IDE0OSAxOTQgMTM2IDIyMCAxMzMgMjAzIDExNloiIGZpbGw9IiNlOWI3YmEiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik02OSA4MEw5OCA5OCA3NyA5NiA4MyAxMTNaTTIxNiA3NEwyMDAgMTA2IDIwMiA4OSAxNzkgMTAyWiIgZmlsbD0iI2Y0NDIyNyIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTEzMyA4NUwxNDQgMTAyIDEzMiAxMTkgMTIyIDEwM1oiIGZpbGw9IiNmZmNlMjkiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzIiAvPjxwYXRoIGQ9Ik0xMTYgMTUxUTEyMyAxNjEgMTMyIDE1M1ExNDQgMTYxIDE1MiAxNDciIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjEiIC8+PHBhdGggZD0iTTEyNiAxNDVMMTM5IDE0NCAxMzIgMTUyWiIgZmlsbD0iIzIwMWMyNCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTkwIDE0MUwxMDMgMTQ2TTk1IDE1MEwxMDIgMTUzTTE2OCAxNDRMMTg2IDEzN00xNzIgMTUwTDE4MyAxNDUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2Y0NDIyNyIgc3Ryb2tlLXdpZHRoPSIzLjMiIC8+PC9zdmc+"], "visor": [63, 91, 154, 61, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzODUiIGhlaWdodD0iMTUyIiB2aWV3Qm94PSI2MyA5MSAxNTQgNjEiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PHBhdGggZD0iTTgwIDExMlExMDAgMTEyIDEyMCAxMzRROTAgMTQ1IDgwIDExMlpNMTQ5IDEzNFExNzAgMTA5IDE5OCAxMDZRMTg0IDE0MyAxNDkgMTM0WiIgZmlsbD0iIzIwMWMyNCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTk2IDEyMkwxMTEgMTMyIDk5IDEzMFpNMTYwIDEzMUwxODEgMTE4IDE3NCAxMjlaIiBmaWxsPSIjNTBlN2YxIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L3N2Zz4="], "collar": [53, 143, 184, 79, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NjAiIGhlaWdodD0iMTk3IiB2aWV3Qm94PSI1MyAxNDMgMTg0IDc5IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik03NiAxNzNRMTM3IDIxMSAyMjEgMTcxTDIxNCAxODlRMTQwIDIyMSA4NyAxODlaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIgLz48L3N2Zz4="], "chime": [101, 173, 74, 74, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxODUiIGhlaWdodD0iMTg1IiB2aWV3Qm94PSIxMDEgMTczIDc0IDc0IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxlbGxpcHNlIGN4PSIxMzkiIGN5PSIyMDciIHJ4PSIxOSIgcnk9IjE5IiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIgLz48cGF0aCBkPSJNMTI1IDIxM1ExNDQgMjIwIDE1NSAxOThRMTU5IDIxOCAxNDEgMjI0WiIgZmlsbD0iI2ZmODUyNiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTExOCAyMDVMMTU4IDIwMSAxNTkgMjA4IDExOCAyMTJaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMyIgLz48ZWxsaXBzZSBjeD0iMTQwIiBjeT0iMjE2IiByeD0iNCIgcnk9IjQiIGZpbGw9IiMyMDFjMjQiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0xNDAgMjE2TDE0MSAyMjYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIyLjciIC8+PGVsbGlwc2UgY3g9IjEzMiIgY3k9IjE5OCIgcng9IjQiIHJ5PSI0IiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L3N2Zz4="], "fs0": [13, 183, 319, 99, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI3OTciIGhlaWdodD0iMjQ3IiB2aWV3Qm94PSIxMyAxODMgMzE5IDk5IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDI2MCAyNDApIHNjYWxlKDEuMikiPjxwYXRoIGQ9Ik0wLTEyUTEtMiA5IDBRMSAxIDAgMTJRLTEgMS05IDBRLTEtMSAwLTEyWiIgZmlsbD0iIzUwZTdmMSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuMiIgLz48L2c+PC9zdmc+"], "fs1": [13, 183, 319, 99, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI3OTciIGhlaWdodD0iMjQ3IiB2aWV3Qm94PSIxMyAxODMgMzE5IDk5IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDMwMSAyMjIpIHNjYWxlKDAuNikiPjxwYXRoIGQ9Ik0wLTEyUTEtMiA5IDBRMSAxIDAgMTJRLTEgMS05IDBRLTEtMSAwLTEyWiIgZmlsbD0iI2ZmZjlkZiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMiIC8+PC9nPjwvc3ZnPg=="], "fs2": [13, 183, 319, 99, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI3OTciIGhlaWdodD0iMjQ3IiB2aWV3Qm94PSIxMyAxODMgMzE5IDk5IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDQyIDIyMikgc2NhbGUoMS4wKSI+PHBhdGggZD0iTTAtMTJRMS0yIDkgMFExIDEgMCAxMlEtMSAxLTkgMFEtMS0xIDAtMTJaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMi40IiAvPjwvZz48L3N2Zz4="], "rockFeet": [48, 239, 239, 103, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1OTciIGhlaWdodD0iMjU3IiB2aWV3Qm94PSI0OCAyMzkgMjM5IDEwMyIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyBkYXRhLXBhcnQ9ImxlZyI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMTE2IDI5Mykgcm90YXRlKDApIHNjYWxlKDEpIj48cGF0aCBkPSJNLTI1LTM0TDI2LTMwIDMyIDE3IDIzIDI4LTM0IDI4LTM4IDEyLTI3LTJaIiBmaWxsPSIjNDkzMzQ4IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNS44IiAvPjxwYXRoIGQ9Ik0tMjggMUwyNC0zIDI2IDctMzAgMTFaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNLTM4IDExTC05IDYgMTkgMTAgMjYgMjYtNDIgMjZaIiBmaWxsPSIjNTkzMDNhIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIgLz48cGF0aCBkPSJNLTI0IDEyTC0yNSAyNU0tNSAxNEwtNCAyNiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMuNSIgLz48L2c+PC9nPjxnIGRhdGEtcGFydD0ibGVnIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgyMjYgMjkzKSByb3RhdGUoMCkgc2NhbGUoMSkiPjxwYXRoIGQ9Ik0tMjUtMzRMMjYtMzAgMzIgMTcgMjMgMjgtMzQgMjgtMzggMTItMjctMloiIGZpbGw9IiM0OTMzNDgiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1LjgiIC8+PHBhdGggZD0iTS0yOCAxTDI0LTMgMjYgNy0zMCAxMVoiIGZpbGw9IiNmNDQyMjciIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMzggMTFMLTkgNiAxOSAxMCAyNiAyNi00MiAyNloiIGZpbGw9IiM1OTMwM2EiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0IiAvPjxwYXRoIGQ9Ik0tMjQgMTJMLTI1IDI1TS01IDE0TC00IDI2IiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy41IiAvPjwvZz48L2c+PC9zdmc+"], "spikes": [33, 1, 329, 224, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MjIiIGhlaWdodD0iNTYwIiB2aWV3Qm94PSIzMyAxIDMyOSAyMjQiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgZGF0YS1wYXJ0PSJjcnlzdGFsIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgxMDggMTE2KSByb3RhdGUoLTQwKSBzY2FsZSgxKSI+PHBhdGggZD0iTS0yNyA5TC0yMy0yMCAxLTQ0IDI0LTM3IDM2IDAgMjAgMTNaIiBmaWxsPSIjNTkzMDNhIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNS4yIiAvPjxwYXRoIGQ9Ik0tMTktMTlMMy00MSAyMi0zNSA2LTI2IDAtNloiIGZpbGw9IiNmZjYzMzIiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMjEtMThMMy00MSAyMC0zNSAzLTM1WiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTMtNUw4LTIzIDIzLTMzIDMwLTNaIiBmaWxsPSIjNDkzMzQ4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L2c+PC9nPjxnIGRhdGEtcGFydD0iY3J5c3RhbCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMTU5IDkyKSByb3RhdGUoLTIwKSBzY2FsZSgxLjE2KSI+PHBhdGggZD0iTS0yNyA5TC0yMy0yMCAxLTQ0IDI0LTM3IDM2IDAgMjAgMTNaIiBmaWxsPSIjNTkzMDNhIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNS4yIiAvPjxwYXRoIGQ9Ik0tMTktMTlMMy00MSAyMi0zNSA2LTI2IDAtNloiIGZpbGw9IiNmZjYzMzIiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMjEtMThMMy00MSAyMC0zNSAzLTM1WiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTMtNUw4LTIzIDIzLTMzIDMwLTNaIiBmaWxsPSIjNDkzMzQ4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L2c+PC9nPjxnIGRhdGEtcGFydD0iY3J5c3RhbCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMjE3IDkzKSByb3RhdGUoMCkgc2NhbGUoMS4zKSI+PHBhdGggZD0iTS0yNyA5TC0yMy0yMCAxLTQ0IDI0LTM3IDM2IDAgMjAgMTNaIiBmaWxsPSIjNTkzMDNhIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNS4yIiAvPjxwYXRoIGQ9Ik0tMTktMTlMMy00MSAyMi0zNSA2LTI2IDAtNloiIGZpbGw9IiNmZjYzMzIiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMjEtMThMMy00MSAyMC0zNSAzLTM1WiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTMtNUw4LTIzIDIzLTMzIDMwLTNaIiBmaWxsPSIjNDkzMzQ4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L2c+PC9nPjxnIGRhdGEtcGFydD0iY3J5c3RhbCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMjY0IDEyNykgcm90YXRlKDI1KSBzY2FsZSgxLjQpIj48cGF0aCBkPSJNLTI3IDlMLTIzLTIwIDEtNDQgMjQtMzcgMzYgMCAyMCAxM1oiIGZpbGw9IiM1OTMwM2EiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1LjIiIC8+PHBhdGggZD0iTS0xOS0xOUwzLTQxIDIyLTM1IDYtMjYgMC02WiIgZmlsbD0iI2ZmNjMzMiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS0yMS0xOEwzLTQxIDIwLTM1IDMtMzVaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMy01TDgtMjMgMjMtMzMgMzAtM1oiIGZpbGw9IiM0OTMzNDgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvZz48L2c+PGcgZGF0YS1wYXJ0PSJjcnlzdGFsIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgzMDMgMTYyKSByb3RhdGUoNTMpIHNjYWxlKDAuOTMpIj48cGF0aCBkPSJNLTI3IDlMLTIzLTIwIDEtNDQgMjQtMzcgMzYgMCAyMCAxM1oiIGZpbGw9IiM1OTMwM2EiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1LjIiIC8+PHBhdGggZD0iTS0xOS0xOUwzLTQxIDIyLTM1IDYtMjYgMC02WiIgZmlsbD0iI2ZmNjMzMiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS0yMS0xOEwzLTQxIDIwLTM1IDMtMzVaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMy01TDgtMjMgMjMtMzMgMzAtM1oiIGZpbGw9IiM0OTMzNDgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvZz48L2c+PC9zdmc+"], "rockBody": [35, 52, 297, 247, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI3NDIiIGhlaWdodD0iNjE3IiB2aWV3Qm94PSIzNSA1MiAyOTcgMjQ3IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIGRhdGEtcGFydD0idG9yc28iPjxwYXRoIGQ9Ik01NCAxNDRMMTExIDkxIDIxMCA2OSAyNjggOTUgMzEzIDE0NyAyOTggMjAwIDI1OSAyMjIgMjMzIDI3MiAxNTMgMjgwIDk3IDI1OCA2NyAyMDRaIiBmaWxsPSIjY2UzNzMwIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNiIgLz48cGF0aCBkPSJNNzQgMTc1TDE1NyAxOTcgMjU0IDE2NiAyMzggMjMxIDIxOSAyNjkgMTU5IDI3NiAxMDIgMjU0WiIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTEwOCAxODhMMTgxIDIwNyAyMzggMTg0IDIxMyAyNDggMTczIDI3MCAxMjkgMjQ5WiIgZmlsbD0iIzMwMjgzYiIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuMyIgLz48cGF0aCBkPSJNMTI3IDIxNEwxNjUgMjI2IDIwMSAyMTAgMTc3IDIzMSAxODUgMjM1IDE1OSAyNTQgMTY0IDIzN1oiIGZpbGw9IiNmZjg1MjYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0xNDggMjI1TDE2NiAyMzIgMTg0IDIyMyAxNjUgMjQ0IDE2OCAyMzRaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L2c+PC9zdmc+"], "rockChest": [107, 193, 115, 79, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyODciIGhlaWdodD0iMTk3IiB2aWV3Qm94PSIxMDcgMTkzIDExNSA3OSIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48cGF0aCBkPSJNMTI3IDIxNEwxNjUgMjI2IDIwMSAyMTAgMTc3IDIzMSAxODUgMjM1IDE1OSAyNTQgMTY0IDIzN1oiIGZpbGw9IiNmZjg1MjYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0xNDggMjI1TDE2NiAyMzIgMTg0IDIyMyAxNjUgMjQ0IDE2OCAyMzRaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L3N2Zz4="], "farArm": [11, 107, 140, 165, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNTAiIGhlaWdodD0iNDEyIiB2aWV3Qm94PSIxMSAxMDcgMTQwIDE2NSIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48cGF0aCBkPSJNODIgMTI3TDM4IDE2MSAyOSAyMjkgOTEgMjUxIDEzMiAxNzhaIiBmaWxsPSIjY2UzNzMwIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNS44IiAvPjxwYXRoIGQ9Ik00OCAxNjVMNzQgMTQ3IDU1IDE4NSA0MyAxODVaIiBmaWxsPSIjZmY2MzMyIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L3N2Zz4="], "farFist": [-17, 178, 169, 169, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MjIiIGhlaWdodD0iNDIyIiB2aWV3Qm94PSItMTcgMTc4IDE2OSAxNjkiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoNjUgMjU5KSByb3RhdGUoMTEpIHNjYWxlKDAuOTQpIj48cGF0aCBkPSJNLTQ3IDhMLTQ4LTI4LTI1LTUzIDE1LTU1IDQ5LTMzIDYyIDMgNTAgNDQgMjEgNTYtMjUgNTEtNTYgMzVaIiBmaWxsPSIjODQyOTM4IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNiIgLz48cGF0aCBkPSJNLTQ1LTI2TC0yNC00OSAxNS01MiA0Ni0zMCAxOS0zNC0zMi0xM1oiIGZpbGw9IiNmZjYzMzIiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tNDkgMjFMMTYgMjAgNTAtMTggNTkgMyA0NyA0MSAxOCA1My0yMiA0Ny01MiAzNFoiIGZpbGw9IiM0OTMzNDgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tNTMtNkwtMjgtMjUgOC0xNiAyNyAzIDI0IDMwLTEwIDM5LTUzIDI4WiIgZmlsbD0iI2NlMzczMCIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQiIC8+PHBhdGggZD0iTS01MCAwTC0yNi0yMiA1LTE0IDIxIDMtOS05WiIgZmlsbD0iI2ZmNjMzMiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS00OSAwTC0yMS02LTEwIDUtNyAzOC0yNCA1MS01MCA0NC02MCAzMloiIGZpbGw9IiM1OTMwM2EiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0LjciIC8+PHBhdGggZD0iTS0yMi01TDEtOSAxNCA1IDE2IDQxIDEgNTQtMjQgNTEtMzEgMzVaIiBmaWxsPSIjNTkzMDNhIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC43IiAvPjxwYXRoIGQ9Ik01LTVMMjktMTAgNDYgNCA0MyAzNyAyOSA1MiAxIDU0LTQgNDJaIiBmaWxsPSIjNTkzMDNhIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC43IiAvPjxwYXRoIGQ9Ik0tNTMgMTBMLTQ2IDMtMjcgMC0zNiAxNC01MiAxOVpNLTI0IDlMLTE5LTMtMS01IDUgMy0xNiAxNVpNNyA5TDEwLTIgMjgtNiAzOCA0IDExIDE1WiIgZmlsbD0iIzk4NTE1MSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS01NSAyNkwtMzcgMzEtMzYgNDEtNDkgMzlaTS0yNSAyN0wtOCAzNy03IDQ3LTIwIDQ2Wk0yIDI4TDM2IDE0IDM4IDM1IDI2IDQ4IDQgNDlaIiBmaWxsPSIjNDkzMzQ4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNOCAxMUwyOSA4IDE5IDIyIDMxIDE4IDE0IDM5IDE3IDI1IDkgMjggMTcgMTZaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNLTQ2IDlMLTQwIDdNLTE3IDNMLTExIDFNMTUgNEwyMyAyIiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNLTUxLTMxTC0yOC00MiAwLTMyIDItMTYtMTktOS0zMy0xNi00OS04LTU5LTE2WiIgZmlsbD0iI2NlMzczMCIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuNyIgLz48cGF0aCBkPSJNLTQ4LTI5TC0yOC0zOS00LTMwLTMwLTMzLTQ4LTI0WiIgZmlsbD0iI2ZmODUyNiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PC9nPjwvc3ZnPg=="], "boulder": [178, 81, 167, 168, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MTciIGhlaWdodD0iNDIwIiB2aWV3Qm94PSIxNzggODEgMTY3IDE2OCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyBkYXRhLXBhcnQ9InNob3VsZGVyIj48cGF0aCBkPSJNMTkyIDEzNUwyMjYgOTggMjc4IDEwOSAzMjIgMTQ2IDMyMyAyMDQgMjkwIDIzMCAyMzUgMjA3IDIxNyAxNzVaIiBmaWxsPSIjY2UzNzMwIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNiIgLz48cGF0aCBkPSJNMjA0IDEzNUwyMzEgMTAxIDI3MyAxMTEgMzExIDE0MSAyNTUgMTIyIDIyMSAxNDZaIiBmaWxsPSIjZmY2MzMyIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMjIyIDEzOEwyMzMgMTA3IDI2NyAxMTEgMjM0IDExNloiIGZpbGw9IiNmZmNlMjkiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0yMjEgMTYyTDI2MCAxNzkgMzA5IDE1MCAzMTkgMjAxIDI4NyAyMjIgMjM2IDIwM1oiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNjkuMCIgY3k9IjE0NCIgcng9IjEuNjUiIHJ5PSIxLjY1IiBmaWxsPSIjODQyOTM4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjc1LjAiIGN5PSIxNDQiIHJ4PSIxLjY1IiByeT0iMS42NSIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI4MS4wIiBjeT0iMTQ0IiByeD0iMS42NSIgcnk9IjEuNjUiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyODcuMCIgY3k9IjE0NCIgcng9IjEuNjUiIHJ5PSIxLjY1IiBmaWxsPSIjODQyOTM4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjkzLjAiIGN5PSIxNDQiIHJ4PSIxLjY1IiByeT0iMS42NSIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI5OS4wIiBjeT0iMTQ0IiByeD0iMS42NSIgcnk9IjEuNjUiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNzIuMCIgY3k9IjE1MCIgcng9IjEuNDM1NSIgcnk9IjEuNDM1NSIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI3OC4wIiBjeT0iMTUwIiByeD0iMS40MzU1IiByeT0iMS40MzU1IiBmaWxsPSIjODQyOTM4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjg0LjAiIGN5PSIxNTAiIHJ4PSIxLjQzNTUiIHJ5PSIxLjQzNTUiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyOTAuMCIgY3k9IjE1MCIgcng9IjEuNDM1NSIgcnk9IjEuNDM1NSIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI5Ni4wIiBjeT0iMTUwIiByeD0iMS40MzU1IiByeT0iMS40MzU1IiBmaWxsPSIjODQyOTM4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjY5LjAiIGN5PSIxNTYiIHJ4PSIxLjIyMDk5OTk5OTk5OTk5OTkiIHJ5PSIxLjIyMDk5OTk5OTk5OTk5OTkiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNzUuMCIgY3k9IjE1NiIgcng9IjEuMjIwOTk5OTk5OTk5OTk5OSIgcnk9IjEuMjIwOTk5OTk5OTk5OTk5OSIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI4MS4wIiBjeT0iMTU2IiByeD0iMS4yMjA5OTk5OTk5OTk5OTk5IiByeT0iMS4yMjA5OTk5OTk5OTk5OTk5IiBmaWxsPSIjODQyOTM4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjg3LjAiIGN5PSIxNTYiIHJ4PSIxLjIyMDk5OTk5OTk5OTk5OTkiIHJ5PSIxLjIyMDk5OTk5OTk5OTk5OTkiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNzIuMCIgY3k9IjE2MiIgcng9IjEuMDA2NSIgcnk9IjEuMDA2NSIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI3OC4wIiBjeT0iMTYyIiByeD0iMS4wMDY1IiByeT0iMS4wMDY1IiBmaWxsPSIjODQyOTM4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZWxsaXBzZSBjeD0iMjg0LjAiIGN5PSIxNjIiIHJ4PSIxLjAwNjUiIHJ5PSIxLjAwNjUiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxlbGxpcHNlIGN4PSIyNjkuMCIgY3k9IjE2OCIgcng9IjAuNzkxOTk5OTk5OTk5OTk5OSIgcnk9IjAuNzkxOTk5OTk5OTk5OTk5OSIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PGVsbGlwc2UgY3g9IjI3NS4wIiBjeT0iMTY4IiByeD0iMC43OTE5OTk5OTk5OTk5OTk5IiByeT0iMC43OTE5OTk5OTk5OTk5OTk5IiBmaWxsPSIjODQyOTM4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMjIwIDE3NkwyNDggMTU3IDI1NyAxNjUgMjQ0IDE4OCAyNzMgMjAyIDI0OCAyMDZaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMy41IiAvPjwvZz48L3N2Zz4="], "cragFace": [3, 29, 228, 198, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1NzAiIGhlaWdodD0iNDk1IiB2aWV3Qm94PSIzIDI5IDIyOCAxOTgiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgZGF0YS1wYXJ0PSJob3JuRmFyIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSg4NSAxMjEpIHJvdGF0ZSgtMzYpIHNjYWxlKDAuOTgpIj48cGF0aCBkPSJNLTI1IDExUS01MC0zMy05LTc2TC01LTQ5IDMtNDMgMC0zMlE0LTE5IDMwLTEzTDIyIDEyWiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUuNiIgLz48cGF0aCBkPSJNLTExLTY3TC0xNy0zMS05LTEzIDIwIDYtMTQgNi0yOC0yOVoiIGZpbGw9IiNmZjg1MjYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMTYtNjFMLTI4LTIzLTI4LTQzWiIgZmlsbD0iI2ZmZjlkZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS0yOC0xOEwtNi0yOU0tMzAtMjdMLTExLTM2IiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMi42IiAvPjwvZz48L2c+PHBhdGggZD0iTTU5IDExNkwxMDAgODYgMTYxIDgzIDIwOSAxMDQgMjExIDE0NiAxOTIgMTg5IDE0OSAyMTEgODMgMjAyIDU0IDE3MVoiIGZpbGw9IiNjZTM3MzAiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI2IiAvPjxwYXRoIGQ9Ik02MCAxMjBMMTAxIDkwIDE1NSA4NSAxOTEgMTAzIDEyOSA5OCAxMjkgMTExIDEwNiA5OVoiIGZpbGw9IiNmZjYzMzIiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0xNjUgOTNMMTkzIDEwNiAxOTYgMTU1IDE4MyAxODQgMTQ1IDIwNSAxNjIgMTc1WiIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTQ4IDEyNkw3NiAxMTMgMTAzIDEzNSAxNTEgMTEyIDE4OCAxMTMgMTcxIDE0OSAxNDAgMTY5IDgzIDE2OCA2MCAxNTVaIiBmaWxsPSIjMzAyODNiIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC42IiAvPjwvc3ZnPg=="], "goldEyes": [48, 104, 129, 58, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMjIiIGhlaWdodD0iMTQ1IiB2aWV3Qm94PSI0OCAxMDQgMTI5IDU4IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik02MCAxMjhMOTUgMTQyIDgyIDE0OCA2NyAxNDRaTTExNSAxNDVMMTY0IDEyNCAxNDggMTQ1IDEyNSAxNTFaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMTI2IDE0M0wxNTIgMTMyIDE0MSAxNDFaIiBmaWxsPSIjZmZmOWRmIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L3N2Zz4="], "jaw": [37, 13, 269, 228, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NzIiIGhlaWdodD0iNTcwIiB2aWV3Qm94PSIzNyAxMyAyNjkgMjI4IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik02MyAxNjZMODkgMTUzIDEzMyAxNTggMTYzIDE1MCAxNzMgMTgzIDE0NiAyMTUgODMgMjA2IDY0IDE4N1oiIGZpbGw9IiM1OTMwM2EiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1IiAvPjxwYXRoIGQ9Ik03MyAxNzFMMTAwIDE2NSAxMzcgMTczIDE2MSAxNjIgMTUwIDE5MiA4NiAxODdaIiBmaWxsPSIjMjAxYzI0IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNNzQgMTc3TDY0IDE1MSA5MyAxNzRaTTEyNyAxODFMMTU3IDE0OSAxNDggMTg0WiIgZmlsbD0iI2ZmZjhlNCIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMuOCIgLz48cGF0aCBkPSJNOTIgMTg2TDEzOSAxODkgMTM2IDE5OSAxMTkgMTk1IDEwMSAxOTlaIiBmaWxsPSIjOTg1MTUxIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNOTMgMTY1TDk5IDE2MU0xMTQgMTYzTDExOSAxNjYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjEiIC8+PHBhdGggZD0iTTEwMiA5N0wxMTQgOTYgMTA1IDEwOCAxMjAgMTA1IDEwMiAxMjYgMTA1IDExNCA5NiAxMTVaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48ZyBkYXRhLXBhcnQ9Imhvcm5OZWFyIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgyMDMgMTIxKSByb3RhdGUoNTcpIHNjYWxlKDEuMTYpIj48cGF0aCBkPSJNLTI1IDExUS01MC0zMy05LTc2TC01LTQ5IDMtNDMgMC0zMlE0LTE5IDMwLTEzTDIyIDEyWiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjUuNiIgLz48cGF0aCBkPSJNLTExLTY3TC0xNy0zMS05LTEzIDIwIDYtMTQgNi0yOC0yOVoiIGZpbGw9IiNmZjg1MjYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tMTYtNjFMLTI4LTIzLTI4LTQzWiIgZmlsbD0iI2ZmZjlkZiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS0yOC0xOEwtNi0yOU0tMzAtMjdMLTExLTM2IiBmaWxsPSJub25lIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iMi42IiAvPjwvZz48cGF0aCBkPSJNMTc1IDEwOUwxOTcgOTUgMjMyIDExNSAyMTEgMTQ3IDE4MyAxNDggMTk1IDEzMFoiIGZpbGw9IiM4NDI5MzgiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0LjQiIC8+PHBhdGggZD0iTTE4MSAxMTFMMTk3IDk5IDIyMiAxMTQgMjAyIDExMSAxOTcgMTIwWiIgZmlsbD0iI2ZmNjMzMiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PC9nPjwvc3ZnPg=="], "nearArm": [183, 148, 179, 150, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NDciIGhlaWdodD0iMzc1IiB2aWV3Qm94PSIxODMgMTQ4IDE3OSAxNTAiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PHBhdGggZD0iTTI0MiAxODdMMjkxIDE2OSAzMjggMjAyIDMzNiAyNDkgMzEwIDI3NiAyMTkgMjM5WiIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjYiIC8+PHBhdGggZD0iTTI1MiAxOTBMMjg5IDE3NCAzMTcgMTk5IDI3OSAxOTBaIiBmaWxsPSIjZmY2MzMyIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNMjExIDIyMEwyMzAgMTg1IDI5NiAxOTggMzM4IDIzNCAzMzQgMjUxIDI0OSAyMzVaIiBmaWxsPSIjMzAyODNiIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNSIgLz48cGF0aCBkPSJNMjMyIDE5MUwyNzcgMjAzIDI1NyAyMDUgMjgwIDIxOSAyNDMgMjA1IDI0NyAyMDFaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48L3N2Zz4="], "nearFist": [178, 168, 197, 185, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0OTIiIGhlaWdodD0iNDYyIiB2aWV3Qm94PSIxNzggMTY4IDE5NyAxODUiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMjc1IDI2Nikgcm90YXRlKC05KSBzY2FsZSgxLjE1KSI+PHBhdGggZD0iTS00NyA4TC00OC0yOC0yNS01MyAxNS01NSA0OS0zMyA2MiAzIDUwIDQ0IDIxIDU2LTI1IDUxLTU2IDM1WiIgZmlsbD0iIzg0MjkzOCIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjYiIC8+PHBhdGggZD0iTS00NS0yNkwtMjQtNDkgMTUtNTIgNDYtMzAgMTktMzQtMzItMTNaIiBmaWxsPSIjZmY2MzMyIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNLTQ5IDIxTDE2IDIwIDUwLTE4IDU5IDMgNDcgNDEgMTggNTMtMjIgNDctNTIgMzRaIiBmaWxsPSIjNDkzMzQ4IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIgLz48cGF0aCBkPSJNLTUzLTZMLTI4LTI1IDgtMTYgMjcgMyAyNCAzMC0xMCAzOS01MyAyOFoiIGZpbGw9IiNjZTM3MzAiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0IiAvPjxwYXRoIGQ9Ik0tNTAgMEwtMjYtMjIgNS0xNCAyMSAzLTktOVoiIGZpbGw9IiNmZjYzMzIiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tNDkgMEwtMjEtNi0xMCA1LTcgMzgtMjQgNTEtNTAgNDQtNjAgMzJaIiBmaWxsPSIjNTkzMDNhIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNC43IiAvPjxwYXRoIGQ9Ik0tMjItNUwxLTkgMTQgNSAxNiA0MSAxIDU0LTI0IDUxLTMxIDM1WiIgZmlsbD0iIzU5MzAzYSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuNyIgLz48cGF0aCBkPSJNNS01TDI5LTEwIDQ2IDQgNDMgMzcgMjkgNTIgMSA1NC00IDQyWiIgZmlsbD0iIzU5MzAzYSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuNyIgLz48cGF0aCBkPSJNLTUzIDEwTC00NiAzLTI3IDAtMzYgMTQtNTIgMTlaTS0yNCA5TC0xOS0zLTEtNSA1IDMtMTYgMTVaTTcgOUwxMC0yIDI4LTYgMzggNCAxMSAxNVoiIGZpbGw9IiM5ODUxNTEiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjxwYXRoIGQ9Ik0tNTUgMjZMLTM3IDMxLTM2IDQxLTQ5IDM5Wk0tMjUgMjdMLTggMzctNyA0Ny0yMCA0NlpNMiAyOEwzNiAxNCAzOCAzNSAyNiA0OCA0IDQ5WiIgZmlsbD0iIzQ5MzM0OCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTTggMTFMMjkgOCAxOSAyMiAzMSAxOCAxNCAzOSAxNyAyNSA5IDI4IDE3IDE2WiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS00NiA5TC00MCA3TS0xNyAzTC0xMSAxTTE1IDRMMjMgMiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIiIC8+PHBhdGggZD0iTS01MS0zMUwtMjgtNDIgMC0zMiAyLTE2LTE5LTktMzMtMTYtNDktOC01OS0xNloiIGZpbGw9IiNjZTM3MzAiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0LjciIC8+PHBhdGggZD0iTS00OC0yOUwtMjgtMzktNC0zMC0zMC0zMy00OC0yNFoiIGZpbGw9IiNmZjg1MjYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIiAvPjwvZz48L3N2Zz4="], "starbadge": [-2, -2, 68, 68, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMDQiIGhlaWdodD0iMjA0IiB2aWV3Qm94PSItMiAtMiA2OCA2OCIgZmlsbD0ibm9uZSIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48cGF0aCBkPSJNNiAzNkwzMiAxNiA1MyA5IDQ1IDMyIDI0IDU0IDIzIDQyIDkgNTAgMTYgMzZaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIvPjxwYXRoIGQ9Ik0zMiAzTDQwIDIwIDYwIDIyIDQ1IDM2IDQ5IDU2IDMxIDQ2IDE0IDU1IDE4IDM2IDQgMjIgMjQgMjBaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIvPjxwYXRoIGQ9Ik0zMCAxMkwzMCAyNSAxMiAyNCAyNiAyMloiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTMxIDQyTDQ0IDQ5IDQxIDM1IDUzIDI1IDM1IDMyIDIwIDQ3WiIgZmlsbD0iI2ZmODUyNiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48L3N2Zz4="], "comet": [-102, -50, 155, 100, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NjUiIGhlaWdodD0iMzAwIiB2aWV3Qm94PSItMTAyIC01MCAxNTUgMTAwIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBzdHJva2UtbGluZWNhcD0icm91bmQiPjxwYXRoIGQ9Ik0tNzgtMTRMLTkyLTQwLTY1LTM3LTI1LTEzLTI1IDEzLTY1IDM3LTkyIDQwLTc4IDE0WiIgZmlsbD0iI2Y0NDIyNyIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjQuNyIvPjxwYXRoIGQ9Ik0tODYtMzZMLTY2LTMzLTQ0LTIxLTczLTI5Wk0tNzEgMjlMLTQ0IDIxLTY2IDMzLTg2IDM2WiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNLTg0LTEySC02NlYxMkgtODRaIiBmaWxsPSIjMzQzMzRiIiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIvPjxwYXRoIGQ9Ik0tNzEtMjBRLTgtMzIgMjYtMTNRMzktNiA0MSAwUTM2IDEwIDIxIDE2US0xMSAzMS03MSAyMFoiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI1Ii8+PHBhdGggZD0iTS02OS0xNkwtNjAtMTRWNFEtMTYgMjAgMjkgN1E3IDI3LTY5IDE4WiIgZmlsbD0iI2IyYWVjOCIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNLTcwIDExUS0yMiAyNiA3IDE1US0xMSAyNC03MCAxOFoiIGZpbGw9IiM3MTY4ODgiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTYtMjBRMjktMTYgNDEgMFEyNSAxOSA2IDIwUTEzIDAgNi0yMFoiIGZpbGw9IiNmNDQyMjciIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIzLjgiLz48cGF0aCBkPSJNMTIgMTFMMzQgNFEyNiAxMyA5IDE3WiIgZmlsbD0iI2EwMjMzYiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNMTItMTZMMjgtOCAxNC0xMFoiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTS02My0yMUwtNDctMjNWMjNMLTYzIDIxWiIgZmlsbD0iI2ZmY2UyOSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjMiLz48cGF0aCBkPSJNLTQ4LTE2TC01OS02TS00OC0xTC01OSA5TS00OCAxM0wtNTUgMTkiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSI0Ii8+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoLTM3IC0xNykgcm90YXRlKDApIHNjYWxlKDAuNTQpIj48cGF0aCBkPSJNNiAzNkwzMiAxNiA1MyA5IDQ1IDMyIDI0IDU0IDIzIDQyIDkgNTAgMTYgMzZaIiBmaWxsPSIjZjQ0MjI3IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIvPjxwYXRoIGQ9Ik0zMiAzTDQwIDIwIDYwIDIyIDQ1IDM2IDQ5IDU2IDMxIDQ2IDE0IDU1IDE4IDM2IDQgMjIgMjQgMjBaIiBmaWxsPSIjZmZjZTI5IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNCIvPjxwYXRoIGQ9Ik0zMCAxMkwzMCAyNSAxMiAyNCAyNiAyMloiIGZpbGw9IiNmZmY5ZGYiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBhdGggZD0iTTMxIDQyTDQ0IDQ5IDQxIDM1IDUzIDI1IDM1IDMyIDIwIDQ3WiIgZmlsbD0iI2ZmODUyNiIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48L2c+PHBhdGggZD0iTS00MS0xOEwtNy0xOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMjAxYzI0IiBzdHJva2Utd2lkdGg9IjIuMSIvPjwvc3ZnPg=="], "backHead": [-58, -58, 116, 116, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNDgiIGhlaWdodD0iMzQ4IiB2aWV3Qm94PSItNTggLTU4IDExNiAxMTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoLTIxMCAtODEpIj48ZWxsaXBzZSBjeD0iMjEwIiBjeT0iODEiIHJ4PSI1MSIgcnk9IjUxIiBmaWxsPSIjZmZmOGU0IiBzdHJva2U9IiMyMDFjMjQiIHN0cm9rZS13aWR0aD0iNiIvPjxwYXRoIGQ9Ik0xNzAgNTRRMTU3IDk1IDIwNSAxMTFRMjM0IDEyMSAyNTUgOThRMjQxIDEzNyAxOTYgMTI3UTE0OCAxMTAgMTcwIDU0WiIgZmlsbD0iI2Y1Y2U5NSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNMTY2IDc0UTE3MyAxMDkgMjA2IDExN0wxOTUgMTE3IDIxOCAxMjZRMTY2IDEyNSAxNjMgODNaIiBmaWxsPSIjZTZhODc1IiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzEuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzUuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzkuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxODMuMCIgY3k9IjkzIiByeD0iMS4xIiByeT0iMS4xIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzMuMCIgY3k9Ijk3IiByeD0iMC45NTcwMDAwMDAwMDAwMDAxIiByeT0iMC45NTcwMDAwMDAwMDAwMDAxIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzcuMCIgY3k9Ijk3IiByeD0iMC45NTcwMDAwMDAwMDAwMDAxIiByeT0iMC45NTcwMDAwMDAwMDAwMDAxIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxODEuMCIgY3k9Ijk3IiByeD0iMC45NTcwMDAwMDAwMDAwMDAxIiByeT0iMC45NTcwMDAwMDAwMDAwMDAxIiBmaWxsPSIjYzM3YjVhIiBzdHJva2U9Im5vbmUiIHN0cm9rZS13aWR0aD0iMiIvPjxlbGxpcHNlIGN4PSIxNzEuMCIgY3k9IjEwMSIgcng9IjAuODE0MDAwMDAwMDAwMDAwMSIgcnk9IjAuODE0MDAwMDAwMDAwMDAwMSIgZmlsbD0iI2MzN2I1YSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48ZWxsaXBzZSBjeD0iMTc1LjAiIGN5PSIxMDEiIHJ4PSIwLjgxNDAwMDAwMDAwMDAwMDEiIHJ5PSIwLjgxNDAwMDAwMDAwMDAwMDEiIGZpbGw9IiNjMzdiNWEiIHN0cm9rZT0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIyIi8+PGVsbGlwc2UgY3g9IjE3My4wIiBjeT0iMTA1IiByeD0iMC42NzEiIHJ5PSIwLjY3MSIgZmlsbD0iI2MzN2I1YSIgc3Ryb2tlPSJub25lIiBzdHJva2Utd2lkdGg9IjIiLz48cGF0aCBkPSJNMTgwIDUyUTE5NSAzNCAyMjEgMzgiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI1Ii8+PC9nPjwvc3ZnPg=="], "cheekMarks": [-58, -58, 116, 116, "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNDgiIGhlaWdodD0iMzQ4IiB2aWV3Qm94PSItNTggLTU4IDExNiAxMTYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoLTIxMCAtODEpIj48cGF0aCBkPSJNMTk1IDk0TDE5MSAxMDFNMjAyIDk2TDE5OSAxMDIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzIwMWMyNCIgc3Ryb2tlLXdpZHRoPSIyLjEiLz48L2c+PC9zdmc+"]};
    const ready=Promise.all(Object.values(resources).map(async a=>{
      const img=new Image();a[5]=img;img.src='data:image/svg+xml;base64,'+a[4];
      await img.decode()
    }));
    let unit=1,offsetX=0,offsetY=0,extra=0,wide=1;
    const HUD=document.getElementById('battle-caption');
    function resizeArt(){
      const dpi=min(2,window.devicePixelRatio||1),w=Math.round(canvas.clientWidth*dpi),h=Math.round(canvas.clientHeight*dpi);
      if(!w||!h)return;
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      unit=min(w/1160,h/550);
      offsetX=(w-unit*1160)/2;offsetY=(h-unit*566)/2;
      extra=offsetX/unit;wide=1+extra/580;
    }
    function view(){c.setTransform(unit,0,0,unit,offsetX,offsetY)}
    function panorama(x){return 580+(x-580)*wide}
    function ground(){
      const w=480+extra*.64;
      at(580,486,0,w/480,1,()=>{
        const shade=c.createLinearGradient(-480,0,480,0);
        shade.addColorStop(0,'#ffbf5000');shade.addColorStop(.24,'#fff0bd');shade.addColorStop(.77,'#ffedbc');shade.addColorStop(1,'#ffbf5000');
        poly([-510,29,-388,-14,312,-21,518,22,310,42,-275,43],shade);
        poly([-502,32,263,24,488,29,-168,36],black);
        poly([-427,40,315,31,386,35,-175,43],orange);
        poly([-486,7,-341,1,-384,6,24,3,-321,10],paper);
        poly([75,9,341,1,287,7,467,5],paper);
      })
    }
    const PI=Math.PI,R=PI/180,{sin,cos,sqrt,atan2,abs,max,min,hypot}=Math;
const black='#201c24',paper='#fff8e5',red='#f73617',orange='#ff7a16',gold='#ffce26';
const cap=x=>min(1,max(0,x)),mix=(a,b,t)=>a+(b-a)*t,sm=t=>(t=cap(t),t*t*(3-2*t)),ease=(a,b,t)=>sm((t-a)/(b-a)),band=(t,a,b,d,e)=>ease(a,b,t)*(1-ease(d,e,t)),fract=x=>x-Math.floor(x),rnd=i=>fract(sin(722.91*i+13.72)*24362.13);
function at(x,y,ang,sx,sy,fn){c.save();c.translate(x,y);c.rotate(ang*R);c.scale(sx,sy);fn();c.restore()}
function alpha(a,fn){if(a<=0)return;c.save();c.globalAlpha*=cap(a);fn();c.restore()}
function pic(k,x=0,y=0,angle=0,s=1,v=s){const [X,Y,w,h,,img]=resources[k];at(x,y,angle,s,v,()=>c.drawImage(img,X,Y,w,h))}
function paint(fill,stroke,width){if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}}
function oval(x,y,w,h,f,b,line=1){c.beginPath();c.ellipse(x,y,max(0,w),max(0,h),0,0,2*PI);paint(f,b,line)}
function poly(points,f,b,w=1){c.beginPath();for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);if(f)c.closePath();paint(f,b,w)}
function glow(x,y,r,color){if(r<1)return;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'#ff6b0000');oval(x,y,r,r,g)}
function mark(x,y,r,f=paper){poly([x-r,y,x-r*.21,y-r*.23,x,y-1.5*r,x+.22*r,y-.22*r,x+r,y,x+.18*r,y+.2*r,x,y+1.5*r,x-r*.22,y+.27*r],f)}
function limb(x,y,X,Y,r,q){
 const a=atan2(Y-y,X-x),L=hypot(X-x,Y-y);
 at(x,y,a/R,1,1,()=>{oval(0,0,r,r,black);oval(L,0,q,q,black);poly([0,-r,L,-q,L,q,0,r],black);poly([1,3-r,L-5,3-q,.41*L,-2,3,-1],'#4c495f')})
}
function chain(a,b,u,v,side){
 const x=b[0]-a[0],y=b[1]-a[1],d=max(.01,hypot(x,y)),z=(d*d+u*u-v*v)/(2*d),k=side*sqrt(max(0,u*u-z*z));
 return [a[0]+(x*z-y*k)/d,a[1]+(y*z+x*k)/d]
}
function key(t,list){
 let i=1;while(i<list.length-1&&list[i][0]<t)i++;
 let a=list[i-1],b=list[i],f=cap((t-a[0])/(b[0]-a[0]));
 return a.slice(1).map((x,j)=>{
 let p=list[max(0,i-2)],q=list[min(list.length-1,i+1)],u=b[j+1],v0=(u-p[j+1])*(b[0]-a[0])/(b[0]-p[0]),v1=(q[j+1]-x)*(b[0]-a[0])/(q[0]-a[0]);
 if((u-x)*(x-p[j+1])<=0)v0=0;if((u-x)*(q[j+1]-u)<=0)v1=0;
 return mix(x,u,sm(f))+f*(1-f)*((1-f)*v0-f*v1)
 })
}
let target=3;
const enemies=[null,{x:768,y:196,s:.94,hit:[819,374]},{x:744,y:115,s:1.01,hit:[836,287]},{x:731,y:130,s:1.15,hit:[817,312]}];
const base=[167,208,18,0,79,307,0,223,309,0,272,137,34,171,185,64,0];
// pelvis, spine pitch, head angle, ankles and sole angles, left wrist, right wrist, scarf
const poses=[
 [0,...base],[.12,...base],
 [.34,159,218,13,3,79,307,0,223,309,0,230,211,61,152,199,58,8],
 [.45,159,210,8,4,79,307,0,223,309,0,281,184,52,144,193,48,2],
 [.59,166,198,7,0,79,307,0,223,309,0,304,130,15,141,190,43,-13],
 [.75,168,201,8,5,79,307,0,223,309,0,290,145,6,146,189,50,-6],
 [1.08,166,203,12,12,79,307,0,223,309,0,292,151,4,149,192,55,1],
 [1.48,165,204,13,13,79,307,0,223,309,0,291,152,4,150,193,55,-3],
 [1.79,164,207,11,11,79,307,0,223,309,0,292,155,15,130,197,40,0],
 [1.97,160,211,6,9,79,307,0,223,309,0,284,164,42,104,183,26,7],
 [2.18,156,217,12,-6,79,307,0,223,309,0,281,161,53,93,181,15,3],
 [2.42,148,235,27,-10,79,307,0,223,309,0,283,182,70,76,204,32,12],
 [2.62,139,251,44,-8,79,306,3,223,309,0,290,205,76,68,213,46,17],
 [2.74,171,235,49,-9,83,300,14,230,298,-10,302,205,64,101,204,52,11],
 [2.88,186,206,53,-8,73,269,39,258,278,-14,255,224,98,195,192,76,0],
 [2.98,189,217,49,-6,74,288,34,281,309,0,160,200,132,379,165,88,3],
 [3.12,189,217,49,-6,74,288,34,281,309,0,160,200,132,379,165,88,3],
 [3.25,204,222,55,-4,90,290,31,281,309,0,164,214,139,380,166,91,10],
 [3.45,198,226,44,-5,89,296,25,281,309,0,168,201,117,327,185,72,-4],
 [3.62,194,239,24,-7,111,296,24,281,309,0,288,177,50,219,219,67,3],
 [3.74,167,203,9,-9,124,287,25,260,289,-11,279,143,45,169,174,49,-16],
 [3.96,164,132,-8,2,107,218,25,237,209,17,257,84,48,114,131,12,-28],
 [4.13,166,163,4,5,83,263,18,224,268,-5,268,122,57,156,165,63,9],
 [4.22,...base],
 [4.31,168,241,33,12,79,307,0,223,309,0,283,203,61,181,231,90,23],
 [4.52,169,203,16,-3,79,307,0,223,309,0,270,131,29,168,181,55,-8],
 [4.7,...base]];
const hit=2.98,end=4.7;
function pose(t){
 const e=enemies[target],p=key(t,poses),f=band(t,2.85,hit,3.24,3.56),dy=(e.hit[1]-312)/1.14,dx=(e.hit[0]-817)/1.14;
 p[1]+=dy*.34*f;p[2]+=dy*.23*f;p[3]+=dy*.18*f;p[14]+=dy*f;p[15]+=dy*.3*f;
 const advance=key(t,[[0,0],[2.72,0],[2.81,61],[2.91,212],[2.98,256+dx],[3.12,256+dx],[3.26,272+dx],[3.61,272+dx],[3.75,229+dx],[4.08,49],[4.22,0],[end,0]])[0];
 return [advance,...p]
}
function leg(pelvis,foot,angle,far,t){
 let knee=chain(pelvis,foot,far?66:64,far?66:65,-1);
 if(!far){let n=band(t,1.85,2.58,2.66,2.86)+band(t,4.22,4.31,4.33,4.51);
 knee=[mix(knee[0],pelvis[0]-14,n),mix(knee[1],pelvis[1]+29,n)]}
 limb(...pelvis,...knee,12,9.7);limb(...knee,...foot,9.7,11);
 pic(far?'footB':'footA',...foot,angle)
}
function sheet(t){
 const b=ease(1.22,1.89,t),display=band(t,.43,.56,1.87,1.9);
 if(!display)return;
 const v=1-ease(.43,.59,t);
 at(8,-57,5+v*98,.96*(1-.94*v),.96*(1-.6*v),()=>{
 const cut=x=>51-108*b+(4*sin(x*.16+t*30)+3.5*sin(x*.37+t*17)+2.3*sin(.97*x))*sin(PI*b);
 if(b>.97)return;if(b>0)glow(0,cut(0),78,'#ff7200c9');
 c.save();c.beginPath();c.moveTo(-38,-52);c.lineTo(38,-52);
 for(let x=38;x>=-38;x--)c.lineTo(x,cut(x));c.clip();pic('card');
 if(b>0){for(let j=0;j<3;j++){let pts=[];for(let x=-36;x<=36;x++)pts.push(x,cut(x)-j*2);poly(pts,null,['#471917','#ff6600','#ffef51'][j],[8,6,3][j])}}
 c.restore();
 if(b>0){
 for(let j=0;j<11;j++){let x=-29+5.8*j;flamelet(x,cut(x)+3,(11+11*rnd(j))*sin(PI*b)**.35,(26+23*sin(j*7+t*28))*sin(PI*b)**.4,t*33+j*1.9)}
 }
 alpha(band(t,.5,.555,.64,.83),()=>{mark(30,-42,15);mark(-29,25,7,gold)})
 })
}
function leftHand(t,x,y,rot){
 const opened=band(t,.23,.36,1.96,2.16),flick=band(t,.24,.39,.46,.6)+band(t,1.72,1.9,1.95,2.12);
 if(opened<.08){pic('fist',x,y,rot,.97);return}
 at(x,y,rot,1,1,()=>{
 pic('palm');pic('digit1',0,-18,-9-flick*8,1,.85);pic('digit2',8,-14,55+flick*7,1,.45+.55*flick);pic('digit3',13,-11,80+flick*8,1,.39+.61*flick);
 sheet(t);pic('digit0',-10,-15,57-64*flick,.93,.89);pic('thumb',5,6,14,.91);
 })
}
function flamelet(x,y,w,h,ph){
 if(w<.01||h<.01)return;
 at(x,y,0,w,h,()=>{
 let a=.28*sin(ph),b=.44*sin(ph+1.6);
 function tongue(q,f){c.beginPath();c.moveTo(-.51*q,0);c.bezierCurveTo(-.8*q,-.42*q,(a+.1)*q,-.53*q,b*q,-1.1*q);c.bezierCurveTo(.72*q,-.52*q,.35*q,-.37*q,.63*q,-.21*q);c.quadraticCurveTo(.7*q,.13*q,-.51*q,0);paint(f)}
 tongue(1,'#f43310');tongue(.78,'#ff9612');tongue(.55,'#ffed4b');tongue(.29,'#fffbd8')
 })
}
function fire(t,x,y,level,run,front){
 if(!level)return;
 at(x,y,0,level,level,()=>{
 if(!front){
 glow(0,0,115,'#ff6900ef');
 at(0,0,-run*103,1,1,()=>{
 for(let j=0;j<10;j++){let s=j/9;flamelet((s-.5)*63,8+7*sin(6*s),30+10*sin(t*40+j),28+(1-abs(2*s-1))*(62+run*77)+13*sin(j*3+t*29),j*7+t*19)}
 oval(0,1,37,34,orange,red,3);oval(-2,0,31,29,'#fff168');
 })
 }else{
 for(let j=0;j<6;j++){let a=(j*61+52*t)*R;let dx=cos(a)*26,dy=sin(a)*24;
 at(dx,dy,-run*60,1,1,()=>flamelet(0,6,13,12+14*abs(sin(j+19*t)),j+t*32))}
 }
 })
}
function sparks(t,n,x,y,r,dx,dy,amount,start=0){
 for(let i=0;i<n;i++){
 let a=fract(t*1.95+rnd(i+199)),b=rnd(i+24)-.5,z=rnd(i+18),u=x+r*b*2+dx*a*(z+.3)+7*sin(a*7+i),v=y+r*(rnd(i+17)-.5)+dy*a*(z+.48);
 let k=(1-a*a)*amount*(1+4*z);if(k<.16)continue;
 at(u,v,-atan2(dx,dy)/R,1,1,()=>poly([0,k*2,-k,0,k*.55,-k*3,k,.21*k],i%3?orange:gold,i%2?red:'#fffad3',1))
 }
}
function actor(t,data){
 const [offset,hx,hy,pitch,look,ax,ay,aa,bx,by,ba,lx,ly,la,rx,ry,ra,sc]=data;
 let bust=[hx+sin(pitch*R)*66,hy-cos(pitch*R)*66],neck=[bust[0]+4,bust[1]-12];
 const punch=band(t,2.83,2.98,3.32,3.7),head=[neck[0]+18+8*punch,neck[1]-48],l=[bust[0]+15-35*punch,bust[1]+1],r=[bust[0]-13+35*punch,bust[1]+4];
 const charge=band(t,1.83,2.04,3.2,3.63),rush=band(t,2.59,2.93,3.16,3.47);
 const fx=rx+15*sin(ra*R),fy=ry-15*cos(ra*R);
 let el=chain(l,[lx,ly],55,55,1);
 let er=key(t,[[0,110,176],[.34,98,183],[.59,92,165],[1.48,101,172],[1.79,86,179],[2.1,76,200],[2.44,110,232],[2.63,125,241],[2.74,145,228],[2.88,166,218],[2.94,242,218],[2.98,317,172],[3.12,317,172],[3.25,318,181],[3.45,263,216],[3.62,167,221],[3.74,106,176],[3.96,78,117],[4.13,104,153],[4.22,110,176],[4.31,121,216],[4.52,109,171],[4.7,110,176]]);
 const follow=band(t,2.84,2.98,3.25,3.56);
 er[1]+=follow*(enemies[target].hit[1]-312)*.59;
 if(t>2.81&&t<3.73){const blend=band(t,2.81,2.954,3.48,3.73);
 el=[mix(el[0],l[0]-48,blend),mix(el[1],l[1]+29,blend)]}
 leg([hx+6,hy-2],[bx,by],ba,true,t);leg([hx-6,hy],[ax,ay],aa,false,t);
 limb(hx,hy,...bust,13,16);limb(...l,...r,10,10);limb(...bust,...neck,13,10);
 limb(...l,...el,9.4,8.5);limb(...el,lx,ly,8.5,9.3);
 if(t>.36&&t<.63)alpha(band(t,.36,.47,.52,.63),()=>{
 for(let i=0;i<3;i++){c.beginPath();c.arc(l[0],l[1],125+13*i,-.55,.82-i*.16);paint(null,i===0?black:i===1?paper:orange,4-i)}
 });
 leftHand(t,lx,ly,la);
 at(neck[0]-22,neck[1]-1,0,1,1,()=>{
 at(0,0,sc,1,1,()=>cloth(t*6/4.7,'idle'));
 });
 at(...head,look+band(t,.12,.36,.46,.64)*9-7*band(t,.54,.65,.68,.93)+band(t,1.63,1.88,1.94,2.09)*5,1,1,()=>{
 pic('head');let glance=band(t,.54,.94,1.93,2.16);pic('face',-3.5*glance,5*glance-2*punch);
 alpha(glance*ease(1.21,1.5,t),()=>oval(34,14,1.6,2.8,gold));
 });
 if(t>1.7&&t<2.04){
 for(let i=0;i<14;i++){let z=cap((t-1.7-i*.007)/.235);if(z>0&&z<1){
 let x=mix(lx+14,fx,z),y=mix(ly-85,fy,z)+93*sin(PI*z)+12*sin(i*6.7);
 at(x,y,atan2(fy-ly+85+293*cos(PI*z),fx-lx)/R,1,1,()=>poly([-17,0,0,-3.2,8,0,0,3.2],gold,red,1.4))
 }}
 }
 if(t>1.23&&t<2.09)sparks(t,24,lx+10,ly-12-98*ease(1.23,1.9,t),31,-22,-76,band(t,1.23,1.44,1.79,2.09));
 limb(...r,...er,10,9);limb(...er,rx,ry,9,11);
 fire(t,fx,fy,charge,rush,false);
 pic('fist',rx,ry,ra,1.03+punch*.29);
 if(charge){fire(t,fx,fy,charge,rush,true);sparks(t,25,fx,fy,37,-156*rush,-82+72*rush,charge)}
}


function shadow(x,y,s,a){alpha(a,()=>{oval(x,y,s,s*.094,'#6433397d');oval(x,y,s*.72,s*.061,'#40212c94')})}
function dust(t,x,y,scale,dir){
 if(t<0||t>.45)return;
 at(x,y,0,dir*scale,scale,()=>alpha(1-ease(.12,.45,t),()=>{
 const k=1-(1-min(1,t*2.8))**3;
 for(let i=0;i<13;i++){
 let u=rnd(i),dx=-(20+127*u)*k,dy=-(12+38*rnd(i+4))*sin(PI*t*2);
 if(i%3===0)at(dx,dy-16,380*t+i,1,1,()=>poly([0,-6,9,2,2,6,-6,2],'#97534a',black,1.7));
 else oval(dx,dy*.67,7+u*16,5+12*k,'#fff1c9','#bc744d',1.8)
 }
 poly([16,-4,-150*k,-9,-81*k,-16,-192*k,-19,-84*k,-25,-105*k,-53*k,12,-12],paper)
 }))
}
function burst(x,y,n,inner,outer,col,seed=0){
 let points=[];for(let i=0;i<n*2;i++){let a=(PI*i/n)+.04*rnd(i+seed),r=i%2?inner*(.8+.35*rnd(i+seed)):outer*(.44+.6*rnd(i+seed));points.push(x+r*cos(a),y+r*sin(a))}poly(points,col)
}
function lines(t,x,y,opacity){
 alpha(opacity,()=>{
 for(let i=0;i<72;i++){
 const a=PI*2*rnd(i),r=(260+250*rnd(i+239))*(1+.12*sin(i+t*40)),w=.007+rnd(i+92)*.018;
 poly([x+r*cos(a),y+r*.61*sin(a),x+1420*cos(a-w),y+940*sin(a-w),x+1420*cos(a+w),y+940*sin(a+w)],i%4===1?'#35152a':i%4===2?'#ff9023':'#fff9ca')
 }
 })
}
function impact(t,x,y){
 const d=t-hit;if(d<0||d>.73)return;
 const f=max(0,d-.14),k=cap(f/.54),grow=ease(0,.25,f);
 at(x+32,y,0,.75,.86,()=>{
 alpha(1-ease(.03,.31,f),()=>{
 let r=1+.54*grow;
 burst(0,0,17,40*r,156*r,'#251425',14);burst(0,0,17,36*r,141*r,'#ff3e13',14);burst(0,0,12,27*r,129*r,'#ffd727',2);
 burst(0,0,10,22*r,99*r,'#fffbe4',2);
 poly([-129*r,8,55,-13,254*r,-20,76,1,106,4,10,6,-58,15,-36,8],'#fffdf0');
 });
 alpha(1-ease(.08,.39,f),()=>{
 at(6+f*80,0,-8,1,1,()=>{
 for(let j=0;j<2;j++){c.beginPath();c.ellipse(0,0,32+grow*45,111+grow*110,0,-1.5+j*3.14,1.1+j*3.14);paint(null,j?'#fffadd':'#ffda46',7*(1-grow)+1)}
 })
 });
 for(let i=0;i<59;i++){
 let a=rnd(i+31)*PI*2,v=rnd(i+321),s=(.34+.8*v),r=(82+390*(1-(1-k)**2))*s;
 let dx=cos(a)*r+45*k,dy=sin(a)*r*.8+158*k*k;
 alpha(1-ease(.1+v*.36,.55+v*.45,k),()=>at(dx,dy,a/R+90*k,1,1,()=>{
 if(i%6===0)poly([-6,-5,1,-8,12,0,5,7,-9,5],'#5a3041',black,2);
 else if(i%8===0)mark(0,0,4+v*7,gold);
 else poly([-(18+40*v)*(1-k),0,0,-4*s,10*s,0,0,5*s],i%3?gold:paper,i%2?red:orange,1.5)
 }))
 }
 });
}
function draw(t){
 if(t>=end)t=0;
 view();c.lineJoin='round';c.lineCap='round';
 const e=enemies[target],dt=t-hit,f=max(0,dt-.14),stop=dt>=0&&dt<.14;if(stop)t=hit;const p=pose(t),[x,y]=e.hit;
 let zoom=key(t,[[0,1],[.34,1],[.88,1.19],[1.64,1.19],[2.26,1.13],[2.65,1.08],[2.94,1],[2.98,1.19],[3.12,1.19],[3.42,1.07],[3.85,1],[end,1]])[0];
 const camera=band(t,.1,.95,2.45,2.94),shake=dt>=.14?14*(1-ease(.14,.39,dt)):0;
 c.save();c.translate(580+shake*sin(f*164),283+shake*.65*cos(f*125));c.scale(zoom,zoom);c.translate(-580+min(127*camera,(zoom-1)*574/zoom)-min(105,(zoom-1)*550/zoom)*band(t,2.85,2.98,3.4,3.8),-283);
 ground();
 alpha(.22*band(t,1.21,1.94,2.76,2.95)+.18*band(t,2.87,2.98,3.13,3.46),()=>{c.fillStyle='#4a1939';c.fillRect(-4000,-1100,9200,3000)});
 HUD.style.filter=stop?'drop-shadow(0 0 5px #fff8e5) drop-shadow(0 0 3px #fff8e5)':'none';if(stop){
 c.fillStyle='#52172c';c.fillRect(-4000,-1100,9200,3000);
 burst(x,y,31,206,1260,'#b42122',8);burst(x,y,26,124,970,'#ff5a15',22);burst(x,y,20,102,615,'#ffcc21',6)
 }
 let speed=band(t,2.65,2.83,3.13,3.46);
 if(speed)lines(stop?hit:t,x,y,speed*.84);
 let jump=band(t,3.64,3.97,3.97,4.26);
 shadow(75+(p[0]+160)*1.14,500,143-52*jump,.95-.45*jump);
 const knock=dt<0?0:key(f,[[0,0],[.118,58],[.205,66],[.385,25],[.5,-3],[.7,0]])[0];
 let stun=dt<0?0:1-ease(.015,.24,f);
 enemyFrame(target,(t-min(.14,max(0,t-hit)))*6/(end-.14),knock,stun);
 dust(t-2.675,168,495,1.24,1);dust(t-3.63,703,491,.86,-1);
 if(speed)alpha(speed,()=>{
 for(let i=0;i<22;i++){
 let u=rnd(i)*205+220,xx=75+1.14*(p[0]+rnd(8+i)*280),l=90+230*rnd(i+88);poly([xx,u,xx-l,u+8,xx-12,u+2+rnd(i+1)*7],i%4===0?black:i%3===1?'#ff5b18':'#ffefac')
 }
 });
 at(75,124,0,1.14,1.14,()=>{c.translate(p[0],0);actor(stop?hit:t,p)});
 impact(t,x,y);dust(t-4.215,185,500,.69,1);dust(t-4.24,325,501,.65,-1);
 c.restore();
}

// The same six-second clock drives preview, frame stepping and hit stop.
function pivot(x,y,a,sx,sy,fn){
 at(x,y,a,sx,sy,()=>{c.translate(-x,-y);fn()})
}
function joint(name,x,y,a,sx=1,sy=1){pivot(x,y,a,sx,sy,()=>pic(name))}
function twinkle(name,x,y,u){
 const s=.84+.25*sin(u);joint(name,x,y,14*cos(u),s,s)
}
function beanIdle(t,w,stun,anchor){
 const jump=(start,len,h)=>{const a=cap((t-start)/len);return 4*h*a*(1-a)};
 const lift=jump(1.71,.48,34)+jump(2.31,.31,15);
 const compression=key(t,[[0,0],[1.32,0],[1.59,1],[1.73,-.84],[1.97,-.09],[2.14,-.38],[2.24,1.04],[2.33,-.46],[2.48,0],[2.59,-.18],[2.68,.74],[2.85,-.22],[3.08,.08],[3.28,0],[6,0]])[0];
 const breath=.027*sin(3*w)+.011*sin(6*w-.35),q=.115*compression-breath;
 const glance=band(t,3.98,4.19,4.73,4.91),blink=max(stun,band(t,.84,.91,.94,1.05),band(t,3.23,3.3,3.32,3.42),band(t,4.84,4.91,4.94,5.04));
 at(0,-lift,0,1,1,()=>{
 joint('feetBean',155,298,0,1-.08*lift/34,1-.25*lift/34);
 pivot(156,303,1.75*sin(2*w)+1.4*compression,1+.69*q,1-q,()=>{
 joint('tailBean',246,268,10*sin(4*w-.3)+4.2*sin(7*w)+5.5*compression);
 [[108,148],[163,139],[223,157],[266,190],[274,229]].forEach(([x,y],i)=>joint('fin'+i,x,y,4.3*sin(5*w-.67*i)+6*compression));
 pic('bean');pic('sclera');
 c.save();c.beginPath();c.ellipse(125,183,64,57,0,0,TAU);c.clip();
 pic('iris',-2+2*sin(2*w)+12*glance,-7*glance+2.6*cos(3*w)+3*compression);
 if(blink>0){
 const y=118+69*blink,z=248-61*blink;
 c.beginPath();c.moveTo(54,254);c.lineTo(54,z);c.quadraticCurveTo(125,z+10*blink,196,z);c.lineTo(196,254);paint('#169891',black,4);
 c.beginPath();c.moveTo(54,112);c.lineTo(54,y);c.quadraticCurveTo(125,y+10*blink,196,y);c.lineTo(196,112);paint('#2fd8b1',black,5);
 }
 c.restore();pic('cheeks');if(anchor)anchor(213,144);
 joint('pawBean',236,243,6*sin(3*w-.4)+compression*8+9*glance);
 twinkle('bs0',265,102,5*w);twinkle('bs1',286,119,5*w-2)
 })
 });
}
function coolLight(x,y,r){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#83ffffad');g.addColorStop(1,'#43fbff00');oval(x,y,r,r,g)
}
function foxIdle(t,w,stun,anchor){
 const drift=sin(2*w),lag=sin(2*w-1.08),tilt=band(t,2.4,2.85,3.15,3.92);
 joint('wing',158,184,-3.3*lag,1+.026*lag,1+.09*sin(2*w-.53));
 joint('vapor',159,212,9.3*sin(2*w-1.1)+3.6*sin(w),1+.056*cos(2*w),1+.055*lag);
 for(let i=0;i<2;i++){
 const hand=sin(2*w-.72+i*1.36),dir=i?1:-1;
 joint('fox'+(2+i),i?205:93,177,dir*(6.1*hand-2*tilt));
 const x=i?285:49,y=i?125:101,dx=4*sin(3*w+i*3),dy=8*hand+4*cos(4*w+i*2),f=sin(13*w+2*i);
 at(dx,dy,0,1,1,()=>{
 coolLight(x,y-20,44+5*f);
 joint('fox'+i,x,y,7*sin(6*w+2*i)+3*f,1-.06*f,1+.105*f+.055*sin(19*w-i));
 for(let j=0;j<3;j++){
 const u=fract(t+j/3+i*.4),px=x+dir*11+8*sin(4*w+j*2)+dir*u*11,py=y-(i?43:33)-u*43;
 alpha(sin(PI*u),()=>{coolLight(px,py,8);mark(px,py,2.7*sin(PI*u),'#b6ffff')})
 }
 })
 }
 joint('fox4',157,176,2.5*lag,1,1+.046*lag);
 pivot(146,184,-3.6*sin(w-.4)+7*tilt+1.6*drift,1,1,()=>{
 pic('fox5');pic('mask');if(anchor)anchor(222,104);
 const squint=max(stun,.88*band(t,2.74,2.84,2.96,3.16),.49*band(t,5.28,5.43,5.52,5.78));
 joint('visor',136,129,0,1,1-.83*squint);
 alpha((1-squint)*(.43+.26*cos(4*w)),()=>{coolLight(101,128,15);coolLight(170,126,17)})
 });
 pic('collar');
 pivot(139,190,17*sin(3*w+.1)+8*sin(2*w-1.2),1,1,()=>{
 pic('chime');mark(131,198,2+4*band(t,1.32,1.53,1.55,1.76),'#fff')
 });
 twinkle('fs0',260,240,4*w);twinkle('fs1',301,222,6*w);twinkle('fs2',42,222,4*w+2);
}
function rockIdle(t,w,stun,anchor,step){
 const inhale=sin(w*2)+.18*sin(w*4-.48),heave=band(t,3.16,3.82,4.1,4.68),clench=band(t,4.15,4.49,4.67,5.18);
 const shift=3.7*sin(w)-2.5*clench,heat=.5+.4*sin(2*w-.52)+.1*sin(6*w),nod=band(t,1.53,1.86,2.04,2.52);
 if(step)mightyFeet(step);else pic('rockFeet');
 at(shift,0,0,1,1,()=>pivot(166,275,-1.7*sin(w),1+.016*inhale,1+.053*inhale+.022*heave,()=>{
 joint('spikes',215,132,1.42*sin(2*w-.62));
 pic('rockBody');
 alpha(.69*heat,()=>{glow(166,230,51,'#ff6300b0');c.globalCompositeOperation='lighter';pic('rockChest')});
 pic('farArm');joint('boulder',247,189,3.8*inhale-4.1*heave,1+.028*heave,1+.095*heave);
 pivot(146,170,2.7*sin(2*w-.59)-5.9*nod+2.4*heave,1,1,()=>{
 pic('cragFace');
 const lid=max(stun,band(t,1.12,1.37,1.52,1.76),.6*clench);
 pivot(113,143,0,1,1-.68*lid,()=>{
 pic('goldEyes');alpha(.82*heat,()=>{c.globalCompositeOperation='lighter';pic('goldEyes');glow(136,140,38,'#ff7400bb');glow(78,139,27,'#ff6a00cc')})
 });
 pic('jaw');if(anchor)anchor(188,134);
 for(let i=0;i<2;i++){
 const u=(t-1.68-i*3)/.86;
 if(u>0&&u<1)for(let k=0;k<2;k++){
 const x=k?115:96,y=164,spread=1-(1-u)**2;
 alpha(.88*sin(PI*Math.pow(u,.68)),()=>{
 const vx=x-(k?56:101)*spread,vy=y+(k?55:33)*spread-52*u*u;
 const r=(k?12:16)*spread;
 c.beginPath();c.moveTo(x-3,y+1);
 c.quadraticCurveTo(vx+r,vy-r*.6,vx+r*.69,vy-r*.61);
 c.bezierCurveTo(vx+r*.37,vy-r*1.72,vx-r*.82,vy-r*1.5,vx-r*.72,vy-r*.43);
 c.bezierCurveTo(vx-r*1.65,vy-r*.14,vx-r*.98,vy+r*.94,vx-r*.4,vy+r*.82);
 c.bezierCurveTo(vx-r*.17,vy+r*1.52,vx+r*.96,vy+r*.8,vx+r*.86,vy+r*.33);
 c.quadraticCurveTo(vx+2*r,vy+.7*r,x-3,y+1);
 paint('#fff5d9','#aa645a',1.45);
 oval(vx-r*1.6,vy-r*.99,r*.27,r*.27,'#fff7e2')
 })
 }
 }
 });
 joint('nearArm',277,239,2.7*inhale+2.5*heave,1,1+.064*heave);
 }));
 for(let i=0;i<2;i++){
 const x=i?275:65,y=i?325:308;
 pivot(x,y,0,1+.034*clench,1-.075*clench+.01*inhale,()=>{
 pic(i?'nearFist':'farFist');
 alpha(.54*heat+.4*clench,()=>{c.globalCompositeOperation='lighter';glow(i?301:79,i?286:277,32,'#ff6300b5')})
 })
 }
 for(let j=0;j<7;j++){
 const u=fract(t*.5+rnd(j+1)),x=161+rnd(j+42)*145+12*sin(2*w+j)+16*u,y=45+.0038*(x-186)**2-10*inhale-65*u;
 alpha(sin(PI*u)*(.4+.56*heat),()=>{glow(x,y,9,'#ff6717cc');at(x,y,26,1,1,()=>poly([0,-5,2,0,0,4,-2,0],gold,'#f45119',1.25))})
 }
}
function enemyFrame(i,time,knock=0,stun=0,e=enemies[i],anchor=null){
 const t=time%6,w=TAU*t/6;
 const h=i===1?max(0,1-((t-1.95)/.24)**2,.44*(1-((t-2.465)/.155)**2)):0;
 const sway=i===2?9*sin(w):0,levitate=i===2?14*sin(2*w)+2*sin(4*w):0;
 if(!e.air)shadow(e.x+180*e.s+knock+sway,501,i===2?100-.75*levitate:145-29*h,i===2?.55-.006*levitate:.93-.3*h);
 at(e.x+knock+e.s*200+sway,e.y+e.s*318-.39*knock-levitate,stun*3+knock*.16,e.s*(1-.105*stun),e.s*(1+.04*stun),()=>{
 c.translate(-200,-318);trackTarget(i,h);
 [null,beanIdle,foxIdle,rockIdle][i](t,w,stun,anchor,e.step)
 })
}

// Breathing cycle and scarf motion share one clock. The ankles stay fixed.
const TAU=2*PI;
function rest(s){
 const u=s*TAU/6,b=sin(2*u),w=sin(3*u),sway=sin(u);
 return [0,167+1.6*sway,208+2.6*b,18+1.3*b+.5*w,.96*w-1.6*b,
 79,307,0,223,309,0,272+2.6*w,137+3.1*b+1.4*sway,34+2.4*w,
 171+2.1*sway,185+2.9*b,64-2*b,0]
}
function supportPose(t){
 const intro=pose(min(t,1.48));
 const gather=key(t,[
 [1.48,165,204,13,13,291,152,4,150,193,55],
 [1.82,165,205,12,12,287,156,12,151,194,52],
 [2.05,164,209,11,14,276,172,26,156,187,49],
 [2.37,164,212,7,9,249,185,29,177,163,40],
 [2.7,164,206,3,2,239,195,36,184,158,43],
 [3.19,164,201,1,-7,251,216,74,179,161,53],
 [3.49,165,198,0,-12,263,211,89,177,162,50],
 [3.94,165,199,0,-11,262,213,94,178,162,52],
 [4.32,165,201,3,-7,256,208,84,180,161,50],
 [4.63,165,205,8,2,248,179,56,179,167,47],
 [4.94,166,211,17,4,263,150,46,169,186,66],
 [5.17,167,206,18,-1,273,135,32,171,182,62],
 [5.4,167,208,18,0,272,137,34,171,185,64]]);
 const p=t<1.48?intro:[0,...gather.slice(0,4),79,307,0,223,309,0,...gather.slice(4),0];
 p[0]=0;p.splice(5,6,79,307,0,223,309,0);
 return p
}
function eyes(s,mode,punch,smile=0){
 let blink=mode==='idle'?max(band(s,1.08,1.148,1.19,1.28),band(s,4.32,4.385,4.41,4.49),band(s,4.56,4.61,4.63,4.72)):0;
 const closed=mode==='assist'?band(s,1.99,2.14,4.48,4.69):0;
 let g=mode==='idle'?0:band(s,.54,.94,1.93,2.16);
 const lid=max(blink,closed),relax=mode==='assist'?band(s,2,2.37,4.25,4.78):0;
 at(-3.5*g,5*g-2*punch,0,1,1,()=>{
 for(let j=0;j<2;j++){
 const x=j?36:8,y=j?8:10,sign=j?-1:1;
 at(x,y-8-3*relax,sign*-17*relax,1,1,()=>{
 if(!j)poly([-21,-14,8,1,7,6,-24,-5],black);
 else poly([-6,2,11,-16,12,-6,-4,8],black)
 });
 if(lid<.96)at(x,y+lid*2,j?8:-12,1,1-lid,()=>oval(0,0,j?3.7:4.5,j?8:9,black));
 if(lid>.05)alpha(lid,()=>{
 c.beginPath();c.moveTo(x-8,y);c.quadraticCurveTo(x,y+6,x+6,y+.5);paint(null,black,3.8)
 })
 }
 c.beginPath();c.moveTo(10,30);c.quadraticCurveTo(19,25+6*relax+11*smile,29,27+relax-4*smile);paint(null,black,3.5);
 });
 alpha(g*ease(1.21,1.5,s),()=>oval(34,14,1.6,2.8,gold))
}
// Analytic integral of the wind speed avoids discontinuities as the spell rises and fades.
function windPhase(t){
 function integral(t,a,b){let q=cap((t-a)/(b-a));return (b-a)*q*q*q*(1-.5*q)+max(0,t-b)}
 const gain=integral(t,2.03,3.33)-integral(t,3.95,5.08);
 const base=TAU*4/6;
 return base*t+(TAU*9-base*5.4)*gain/1.835
}
function cloth(t,mode){
 const boost=mode==='assist'?band(t,2.03,3.33,3.95,5.08):0;
 const phase=mode==='assist'?windPhase(t):t*TAU*4/6;
 for(let layer=1;layer>=0;layer--){
 const length=layer?115:158,amp=(layer?6:8)+boost*(layer?8:11);
 function point(q,d){
 let v=q*length;
 let wave=phase-q*(layer?6.6:6.95)+.97*layer;
 let wind=amp*(.08+.92*q**.83)*(sin(wave)+.21*sin(2*wave+.2));
 let x=2-v+q*q*((layer?4:6)*sin(wave+1.37)+7*boost);
 let y=(layer?6:-1)+(layer?32:-16)*q-boost*(layer?54:51)*q+wind-12*sin(q*PI)*(layer?-1:1);
 let w=(layer?8:13)+(layer?2:4.5)*sin(q*PI)+q*3.5;
 return [x,y+w*d]
 }
 function edge(a,b,d){
 let pts=[],n=max(2,Math.ceil(abs(b-a)*42));for(let i=0;i<=n;i++)pts.push(...point(mix(a,b,i/n),d));return pts
 }
 let path=[...edge(0,1,-1),...point(.865,-.12),...point(.97,.14),...edge(.945,0,1)];
 poly(path,layer?'#d82a20':'#f54024');
 c.save();c.clip();
 poly([...edge(0,1,.09),...edge(1,0,1.1)],layer?'#8f2134':'#ac1e31');
 poly([...edge(.29,.92,-.72),...point(.81,-.43),...point(.85,-.35),...edge(.66,.34,-.41)],boost>.6?'#ffcd51':'#ff9645');
 poly([...edge(.04,.67,.91),...edge(.63,.08,.51)],'#e8331d');
 c.restore();poly(path,null,black,4.2)
 }
 pic('knot')
}
function stillActor(t,mode){
 const idle=mode==='idle',p=idle?rest(t):supportPose(t);
 const [,hx,hy,pitch,look,ax,ay,aa,bx,by,ba,lx,ly,la,rx,ry,ra]=p;
 let bust=[hx+sin(pitch*R)*66,hy-cos(pitch*R)*66],neck=[bust[0]+4,bust[1]-12];
 const head=[neck[0]+18,neck[1]-48],l=[bust[0]+15,bust[1]+1],r=[bust[0]-13,bust[1]+4];
 let el=chain(l,[lx,ly],55,55,1);
 let er=idle?[110+1.6*sin(t*TAU/6),176+2.6*sin(t*TAU/3)]:key(t,[[0,110,176],[.34,98,183],[.59,92,165],[1.48,101,172],[1.9,104,181],[2.43,121,207],[3.47,125,205],[4.3,126,207],[4.8,114,192],[5.4,110,176]]);
 leg([hx+6,hy-2],[bx,by],ba,true,0);leg([hx-6,hy],[ax,ay],aa,false,0);
 limb(hx,hy,...bust,13,16);limb(...l,...r,10,10);limb(...bust,...neck,13,10);
 limb(...l,...el,9.4,8.5);limb(...el,lx,ly,8.5,9.3);
 if(!idle&&t>.36&&t<.63)alpha(band(t,.36,.47,.52,.63),()=>{
 for(let i=0;i<3;i++){c.beginPath();c.arc(l[0],l[1],125+13*i,-.55,.82-i*.16);paint(null,i===0?black:i===1?paper:orange,4-i)}
 });
 leftHand(idle?0:t,lx,ly,la);
 at(neck[0]-22,neck[1]-1,0,1,1,()=>cloth(t,mode));
 const nod=idle?0:band(t,.12,.36,.46,.64)*9-7*band(t,.54,.65,.68,.93)+band(t,1.63,1.88,1.94,2.09)*5;
 at(...head,look+nod,1,1,()=>{pic('head');eyes(t,mode,0)});
 if(!idle&&t>1.23&&t<2.09)sparks(t,24,lx+10,ly-12-98*ease(1.23,1.9,t),31,-22,-76,band(t,1.23,1.44,1.79,2.09));
 limb(...r,...er,10,9);limb(...er,rx,ry,9,11);pic('fist',rx,ry,ra,1.03)
}
function upGlyph(x,y,k,phase){
 if(k<=0)return;
 at(x,y,-4,k,k,()=>{
 glow(0,-6,39,'#ffd728ad');
 for(let i=0;i<2;i++)at(0,i*13,0,1,1,()=>{
 poly([-15,-2,0,-16,15,-2,15,7,0,-3,-15,7],i?'#ffb616':'#ffe148','#903222',2.2);
 poly([-14,0,0,-14,14,0,14,3,0,-9,-14,3],'#fffac0')
 });
 alpha(.6+.4*sin(phase),()=>mark(0,-18,6))
 })
}
function halo(t,front){
 const power=band(t,2.15,3.44,3.99,4.99),lift=band(t,2.52,3.29,4.05,4.83),peak=band(t,3.25,3.49,3.53,4.02);
 if(!power)return;
 const x=264,y=493;
 if(!front){
 alpha(.65*power,()=>glow(x,373,320,'#ffb914'));
 alpha(power,()=>{
 const gradient=c.createLinearGradient(0,166,0,y);gradient.addColorStop(0,'#ffcc2a00');gradient.addColorStop(.8,'#ffbf2c45');gradient.addColorStop(1,'#ffdb6ca8');
 poly([x-131,y,x-177,166,x+177,166,x+131,y],gradient);
 for(let i=0;i<24;i++){
 let h=fract(.7*t+rnd(i)),xx=x+(rnd(i+331)-.5)*298;
 let w=2+5*rnd(32+i),u=y-h*310;
 alpha(sin(h*PI)*.74,()=>poly([xx,u-100,xx+w,u+6,xx+w*.86,u+29,xx-w,u+69,xx-w,u],i%2?'#fff5b4':'#ffb320'))
 }
 });
 alpha(power,()=>{
 at(x,y,0,1,.166,()=>{
 for(let i=0;i<3;i++){
 let r=(i===0?169:i===1?142:129)*(.6+.4*power);oval(0,0,r,r,null,'#fc5b0d',10);oval(0,0,r,r,null,'#fff37c',5)
 }
 for(let i=0;i<18;i++){
 let a=TAU*i/18+t*.91;at(cos(a)*155,sin(a)*155,a/R,1,1,()=>poly([-7,0,0,-12,7,0,0,12],'#fff9ac','#f97910',2))
 }
 });
 });
 }
 // Two helices orbit on opposite sides, behind the silhouette on the far half.
 for(let j=0;j<2;j++){
 const phi=windPhase(t)*.25+PI*j;
 const upper=[],lower=[],center=[];
 function finish(){
 if(upper.length<4){upper.length=lower.length=center.length=0;return}
 poly([...upper,...lower.reverse().flat()],gold,'#f96112',1.25);
 poly(center,null,'#fff6a8',1.35);
 upper.length=lower.length=center.length=0
 }
 alpha(power,()=>{
 for(let i=0;i<=120;i++){
 const u=i/120,a=phi-u*2.7;
 const xx=x+cos(a)*(165-27*u),yy=433-186*lift+u*137+sin(a)*20;
 if((sin(a)>0)!==front||(yy<311&&abs(xx-x)<91)){finish();continue}
 const w=4.8*(1-u)*power;
 upper.push(xx,yy-w);lower.push([xx,yy+w]);center.push(xx,yy-w*.23)
 }
 finish()
 });
 }
 for(let i=0;i<66;i++){
 const q=fract((t-2.1)*(.73+.5*rnd(i))+rnd(i+42)),a=rnd(i+5)*TAU+q*2.6;
 const u=x+cos(a)*(123+65*rnd(i+99))+(q-.5)*43,v=y-q*(244+167*rnd(i+61));
 if((sin(a)>0)!==front)continue;
 if(front&&v<312&&abs(u-x)<85)continue;
 const size=power*(.5+.62*rnd(i+22))*sin(q*PI)**.63;
 alpha(size*1.6,()=>{
 if(i%4===0)at(u,v,cos(a)*15,size,size,()=>{glow(0,-11,38,'#ff8419b3');flamelet(0,0,17,30+17*rnd(i+213),t*24+i)});
 else if(i%3===0)at(u,v,0,size,size,()=>{mark(0,0,11,orange);mark(0,0,7,paper)});
 else at(u,v,15*cos(a),size,size,()=>poly([0,-11,4,0,0,6,-4,0],gold,'#f45113',1.8))
 })
 }
 if(!front)return;
 for(let j=0;j<6;j++){
 const q=cap((t-2.48-.163*j)/1.28),xx=x+(j%2?1:-1)*[142,147,193,191,110,113][j];
 let yy=476-(252+42*rnd(j))*(q*.78+.22*q*q);
 upGlyph(xx,yy,(.75+.39*rnd(j))*band(q,0,.2,.77,1)*lift,t*13+j)
 }
 alpha(peak,()=>{
 let r=171+90*ease(3.28,4.01,t);
 c.beginPath();c.ellipse(x,y,r,r*.147,0,0,PI);paint(null,'#fff7ab',4*(1-ease(3.4,4.03,t))+.1)
 });
 for(let i=0;i<16;i++){
 let a=i*TAU/16+.1,rr=137+96*ease(3.28,4.24,t);
 if(abs(rr*cos(a))>86||322+rr*.95*sin(a)>295)alpha(peak,()=>mark(x+rr*cos(a),322+rr*.95*sin(a),3+8*rnd(90+i),i%3?paper:gold))
 }
}
function tableau(t,mode){
 const idle=mode==='idle';
 if(idle)t=t%6;
 const amp=idle?0:band(t,2.09,3.36,4,5.13);
 const pan=idle?0:band(t,.16,.96,4.29,5.4);
 const zoom=1+.14*pan-.012*amp;
 view();c.lineJoin='round';c.lineCap='round';
 c.save();c.scale(zoom,zoom);c.translate(0,-(zoom-1)*300/zoom);ground();
 const e=enemies[target];
 shadow(75+160*1.14,500,143,.95);
 enemyFrame(target,idle?t:t*6/5.4);
 if(!idle){
 alpha(.19*band(t,1.22,1.86,2.3,3.22)+.54*amp,()=>{c.fillStyle='#301634';c.fillRect(-4000,-1100,9200,3000)});
 halo(t,false)
 }
 at(75,124,0,1.14,1.14,()=>stillActor(t,mode));
 if(!idle)halo(t,true);
 c.restore();
}


function remote(t){
 const press=band(t,.786,.889,.98,1.14),ready=ease(.43,.64,t),live=ease(.85,.893,t);
 // Fingers curl around the far side. The thumb meets the moving red cap.
 poly([-11,3,-22,-8,-24,-30,-13,-48,14,-43,25,-22,13,0],paper,black,3.7);
 poly([-14,-7,-21,-19,18,-11,11,2], '#efbd84');
 at(5,-14,-3,1,1,()=>{
 poly([-16,-39,15,-39,22,-31,20,6,14,13,-12,13,-19,6,-21,-31],'#474961',black,4);
 poly([-19,-30,-9,-24,18,-27,17,4,11,9,-12,9,-16,2],'#272539');
 poly([-20,-32,-14,-40,13,-40,20,-32,14,-26,-12,-26],gold,black,3);
 for(let i=-1;i<=1;i++)poly([i*9-4,-29,i*9,-36,i*9+5,-36,i*9+1,-29],black);
 at(0,9*press,0,1,1,()=>{
 poly([-13,-50,13,-50,13,-40-9*press,9,-37-9*press,-9,-37-9*press,-13,-40-9*press],'#bc2341',black,2.9);
 oval(0,-50,13,5,'#ff442c',black,2.9);oval(-4,-51,5,1.65,paper)
 });
 pic('starbadge',-9,-21,0,.31);
 oval(12,-19,3,3,live?'#83fff3':'#967577',black,1.6);
 if(live)coolLight(12,-19,9);
 });
 for(let j=0;j<3;j++){
 at(21-j, -34+j*10,-9,1-.06*j,1,()=>{
 c.beginPath();c.roundRect(-11,-4,19,10,5);paint(paper,black,2.7);
 poly([-7,2,5,1,4,4,-7,4],'#eeb67a')
 })
 }
 poly([-15,-9,6,-5,12,4,-12,9,-18,4],paper,black,3.5);
 poly([-11,-5,3,3,-11,3,3,-4],null,black,1.45);
 const thumb=-74+14*press+5*(1-ready);
 c.beginPath();c.moveTo(-20,-24);c.bezierCurveTo(-33,-33,-29,thumb+13,-17,thumb+4);
 c.quadraticCurveTo(-10,thumb-5,4,thumb-1);c.bezierCurveTo(13,thumb+2,10,thumb+10,4,thumb+11);
 c.lineTo(-7,thumb+12);c.quadraticCurveTo(-13,-40,-6,-32);paint(paper,black,3.45);
 poly([-24,-38,-17,thumb+12,0,thumb+8,-10,thumb+10,-15,-33,-10,-31,-20,-27],'#efbc86');
 poly([-19,thumb+10,-14,thumb+14],null,black,1.7);
 alpha(band(t,.47,.56,.62,.77),()=>mark(23,-53,9));
 alpha(band(t,.84,.9,.96,1.1),()=>{
 for(let j=0;j<3;j++)at(4,-54,-54+j*53,1,1,()=>poly([-2,-19,2,-17,5,-32,-2,-35],gold,black,1.9))
 })
}

// One corner of the mouth moves up. Both lids settle while the gaze stays level.
function smirk(t,s){
 if(s<.001){eyes(t,'neutral',0);return}
 c.save();c.beginPath();c.arc(0,0,48,0,TAU);c.clip();
 alpha(s*.18,()=>poly([-55,-17,55,-24,55,4,-55,8],'#64536c'));c.restore();
 for(let j=0;j<2;j++){
 const x=j?36:8,y=j?8:10;
 at(x,y-8+s*1.35,j?4*s:-4*s,1,1,()=>{
 if(!j)poly([-21,-14+4*s,8,1,7,6,-24,-5+4*s],black);
 else poly([-6,2,11,-16+3*s,12,-6+3*s,-4,8],black)
 });
 at(x+s*.7,y+s*.45,j?8:-12,1,1-.36*s,()=>oval(0,0,j?3.7:4.5,j?8:9,black))
 }
 c.beginPath();c.moveTo(10+s,30-1.7*s);
 c.bezierCurveTo(16,27+2.5*s,24,26+3.3*s,29+.5*s,27-3.6*s);
 paint(null,black,3.3)
}
const turnAt=1.50,strideStart=2.08,pace=.60,stepSize=55;
function walkCenter(t){
 if(t<strideStart)return key(t,[[1.5,163],[1.64,160],[1.87,139],[2.08,116],[2.68,61]])[0];
 return 116-stepSize*(t-strideStart)/pace
}
function walkingScarf(t,clock,x,y){
 const lag=ease(1.69,2.29,t);
 // Cloth follows the shoulders with a delayed bend from the collar to the tips.
 at(x,y,0,1,1,()=>{
 for(let layer=1;layer>=0;layer--){
 const len=layer?115:158;
 function edgePoint(q,d){
 const f=ease(1.54+.15*q,2.02+.23*q+.055*layer,t),a=PI*f;
 const phase=clock*TAU*4/6-q*(layer?6.6:6.95)+.97*layer;
 const wave=(layer?6:8)*(.08+.92*q**.83)*(sin(phase)+.21*sin(2*phase+.2));
 let dx=(2-q*len*(1-.25*lag)+q*q*(layer?4:6)*sin(phase+1.37))*cos(a);
 const dy=(layer?6:-1)+(layer?32:-16)*q+wave-12*sin(q*PI)*(layer?-1:1)+q*(layer?83:96)*sin(a)+q*lag*(layer?27:42);
 const w=(layer?8:13)+(layer?2:4.5)*sin(q*PI)+q*3.5;
 return [dx+w*d*sin(a),dy+w*d*cos(a)]
 }
 function strip(a,b,d){const pts=[];for(let i=0;i<=36;i++)pts.push(...edgePoint(mix(a,b,i/36),d));return pts}
 const ribbon=[...strip(0,1,-1),...edgePoint(.865,-.12),...edgePoint(.97,.14),...strip(.945,0,1)];
 poly(ribbon,layer?'#d82a20':'#f54024');
 c.save();c.clip();
 poly([...strip(0,1,.09),...strip(1,0,1.1)],layer?'#8f2134':'#ac1e31');
 poly([...strip(.29,.92,-.72),...edgePoint(.81,-.43),...edgePoint(.85,-.35),...strip(.66,.34,-.41)],'#ff9645');
 poly([...strip(.04,.67,.91),...strip(.63,.08,.51)],'#e8331d');
 c.restore();poly(ribbon,null,black,4.2)
 }
 })
}
function walkAway(t,clock){
 const spin=ease(1.52,2.01,t),headSpin=ease(1.5,1.94,t),side=cos(PI*spin),face=cos(PI*headSpin);
 const step=max(0,(t-strideStart)/pace),swing=fract(step),sway=cos(PI*step),bob=sin(PI*swing)**2;
 const hx=walkCenter(t),hy=key(t,[[1.5,202],[1.64,205],[1.89,192],[2.08,193]])[0]-6.8*bob;
 const tilt=mix(5,-4.2,spin)+1.2*spin*sin(PI*step),bx=hx+66*sin(tilt*R),by=hy-66*cos(tilt*R);
 const neck=[bx+4*side,by-12],head=[neck[0]+18*face,neck[1]-48-3*sin(PI*headSpin)];
 const l=[bx+15*side,by+1],r=[bx-13*side,by+4];
 const lower=ease(1.5,1.98,t),stow=ease(1.58,1.85,t);
 // The remote moves to the far hip while the right arm swings forward.
 const lx=mix(280,hx-34*sway,lower)-35*sin(PI*lower),ly=mix(140,by+103-6*sway*sway,lower)+20*sin(PI*lower);
 const rx=mix(164,hx+41*sway,lower),ry=mix(189,by+106-7*sway*sway,lower);
 const elbow=chain(l,[lx,ly],55,55,1);
 const er=chain(r,[rx,ry],55,55,1);
 er[0]=mix(103,er[0],lower);er[1]=mix(188,er[1],lower);
 function armL(){
 limb(...l,...elbow,9.4,8.5);limb(...elbow,lx,ly,8.5,9.3);
 if(stow<1)at(lx,ly,8+70*stow,1-.68*stow,1-.68*stow,()=>remote(t));
 alpha(ease(1.75,1.85,t),()=>pic('fist',lx,ly,175-22*sway,1))
 }
 function armR(){
 limb(...r,...er,10,9);limb(...er,rx,ry,9,11);
 pic('fist',rx,ry,mix(63,172+20*sway,lower),1.03)
 }
 function foot(far){
 // The supporting ankle stays in world coordinates during the entire stride.
 const twist=far?ease(1.68,2.035,t):ease(1.51,1.79,t);
 const ph=max(0,(step-(far?0:1))*.5),u=cap(2*fract(ph)),lift=sin(PI*u);
 const fx=(far?mix(223,143.5,twist):mix(79,88.5,twist))-2*stepSize*(Math.floor(ph)+sm(u));
 const fy=(far?309:307)-sin(PI*twist)*(far?17:6)-lift*(18+5*cos(PI*u));
 const hip=[hx+(far?6:-6)*side,hy-(far?2:0)];
 const ankle=[fx,fy],k0=chain(hip,ankle,far?66:64,far?66:65,-1),k1=chain(hip,ankle,far?66:64,far?66:65,1);
 const knee=[mix(k0[0],k1[0],twist),mix(k0[1],k1[1],twist)];
 limb(...hip,...knee,12,9.7);limb(...knee,fx,fy,9.7,11);
 at(fx,fy,-lift*(19*cos(PI*u)+4),1,1,()=>{
 const dir=cos(PI*twist);
 if(abs(dir)>.28)at(0,0,0,Math.sign(dir)*(.5+.5*abs(dir)),1,()=>pic(far?'footB':'footA',0,0,far?0:-6*twist));
 else{oval(0,3,17,13,'#34334b',black,4);poly([-16,7,16,7,15,15,-15,15],paper,black,3)}
 })
 }
 at(75,124,0,1.14,1.14,()=>{
 if(spin<.5){foot(true);foot(false)}else{foot(false);foot(true)}
 if(spin>.5)armR();
 limb(hx,hy,bx,by,13,16);limb(...l,...r,10,10);limb(bx,by,...neck,13,10);
 if(spin<=.5)armL();
 walkingScarf(t,clock,neck[0]-22*side,neck[1]-1);
 at(neck[0],neck[1],-6*sin(spin*PI),side>0?1:-1,1,()=>pic('knot',-22,-1));
 at(...head,mix(-3,-5,headSpin)+5*sin(PI*headSpin)+1.3*sin(step*PI),1,1,()=>{
 const sign=face<0?-1:1,profile=abs(face),fade=ease(.16,.64,profile);
 pic('backHead');
 c.save();c.beginPath();c.arc(0,0,48,0,TAU);c.clip();
 at(sign*(1-profile)*49,0,0,sign,1,()=>{
 alpha(fade,()=>{pic('cheekMarks');smirk(t,face>0?1:.27)})
 });c.restore()
 });
 if(spin<=.5)armR();else armL()
 })
}



function remoteHero(t,storm,clock){
 if(storm&&t>=turnAt){
 if(t<5.06)at(-extra*ease(2.08,4.18,t),0,0,1,1,()=>walkAway(t,clock));
 else if(t>5.29)at(75,124,0,1.14,1.14,()=>stillActor(clock,'idle'));
 return
 }
 const put=band(t,.29,.47,3.58,3.99),grin=band(t,1.03,1.27,3.42,3.94);
 const p=key(t,[[0,167,208,18,0,272,137,34,171,185,64],[.12,167,209,16,2,255,164,26,167,188,65],
 [.29,158,217,11,10,180,215,-26,147,183,47],[.46,167,205,10,12,252,174,19,153,192,60],
 [.59,168,199,7,6,287,122,6,158,199,68],[.77,166,204,8,9,282,134,4,162,193,74],
 [.89,168,209,11,10,285,148,9,166,189,69],[1.03,167,205,9,3,284,139,6,165,187,70],
 [1.28,163,201,5,-3,281,137,7,163,190,64],[1.50,163,202,5,-3,280,140,8,164,189,63],
 [2.12,165,206,9,-3,278,155,12,160,182,63],[2.89,166,206,12,-6,276,170,17,167,188,62],
 [3.13,157,213,6,-11,261,161,5,152,185,51],[3.47,164,205,9,-5,272,169,13,168,186,67],
 [3.83,165,212,13,6,196,214,-22,149,181,51],[4.15,171,201,19,-1,279,139,38,171,182,61],
 [4.48,167,208,18,0,272,137,34,171,185,64],[5,167,208,18,0,272,137,34,171,185,64]]);
 let [hx,hy,pitch,look,lx,ly,la,rx,ry,ra]=p;

 const bust=[hx+sin(pitch*R)*66,hy-cos(pitch*R)*66],neck=[bust[0]+4,bust[1]-12],head=[neck[0]+18,neck[1]-48];
 const l=[bust[0]+15,bust[1]+1],r=[bust[0]-13,bust[1]+4],el=chain(l,[lx,ly],55,55,1),er=[110-7*put,176+12*put];
 at(75,124,0,1.14,1.14,()=>{
 leg([hx+6,hy-2],[223,309],0,true,0);leg([hx-6,hy],[79,307],0,false,0);
 limb(hx,hy,...bust,13,16);limb(...l,...r,10,10);limb(...bust,...neck,13,10);
 limb(...l,...el,9.4,8.5);limb(...el,lx,ly,8.5,9.3);
 if(put>.02)at(lx,ly,la,.56+.44*put,.41+.59*put,()=>remote(t));else pic('fist',lx,ly,la,.97);
 at(neck[0]-22,neck[1]-1,0,1,1,()=>cloth(clock,'idle'));
 at(...head,look,1,1,()=>{pic('head');smirk(t,grin)});
 limb(...r,...er,10,9);limb(...er,rx,ry,9,11);pic('fist',rx,ry,ra,1.03)
 });
}




function focusSeal(x,y,t,firing){
 const a=band(t,0,.12,firing-.12,firing+.02);
 if(!a)return;
 const set=ease(0,.33,t),snug=band(t,.26,.34,.35,.49);
 const size=(1.7-.7*set-.13*snug+.035*sin(9*t))*(target===1?.84:1);
 at(x,y,54*(1-set),size,size,()=>alpha(a,()=>{
 const hot='#fe2142';
 for(let k=0;k<2;k++){
 const col=k?hot:'#fffdf5',width=k?4.3:8;
 for(let j=0;j<4;j++)at(0,0,j*90,1,1,()=>{
 c.beginPath();c.arc(0,0,86,.15,1.42);paint(null,col,width);
 poly([57,0,111,0],null,col,width);
 poly([62,88,88,88,88,62],null,col,width+1)
 });
 oval(0,0,10,10,null,col,width-1.2);
 }
 oval(0,0,3,3,hot);
 at(0,0,65*t,1,1,()=>{for(let i=0;i<20;i++)at(0,0,18*i,1,1,()=>poly([72,0,78,0],null,'#fffef3',2.4))});
 if(snug>0)alpha(snug,()=>oval(0,0,93,93,'#ff244236','#fffced',3));
 }))
}

// Every distant glint has a matching flight, independent of the opponent.
// Stable per-shot variations make scrubbing reproduce the same picture.
const volley=Array.from({length:45},(_,i)=>{
 const jitter=k=>rnd(113*i+791*k+43);
 const col=i*7%15,row=Math.floor(i/15),z=jitter(1);
 const sx=101+col*67+61*(jitter(2)-.5),sy=163+row*72+65*(jitter(3)-.5)+19*sin(col*1.15);
 const flash=.93+.38*jitter(4)+.12*row;
 const start=turnAt+.022*i+.17*jitter(5)*(i===0?0:1);
 const impact=3.94+.024*i+(i===0?0:.048*jitter(6));
 const x=i===0?647:38+1080*fract(i*.618034+.23+jitter(7)*.142);
 const y=i===0?481:407+131*z;
 const bend=(jitter(8)-.5)*675;
 return {i,sx,sy,flash,start,impact,x,y,z,
 bx:sx+bend*.55,by:sy-89-166*jitter(9),
 cx:mix(sx,x,.58)+bend,cy:17+253*jitter(10),
 size:.6+.55*z+.27*jitter(11)}
});
function farStars(t){
 if(t<.92||t>2.9)return;
 for(const v of volley){
 const {sx,sy,flash,start,i}=v;
 if(t<=flash||t>start+.24)continue;
 const k=t-flash,glint=band(k,0,.111,.145,.49),fire=band(t,start-.12,start,start+.015,start+.19);
 const level=(.21+.16*sin(17*t+i))*band(t,flash,flash+.1,start,start+.2)+glint+.56*fire;
 const r=(6.3+7.8*rnd(i+341))*level;
 if(r<=.05)continue;
 at(panorama(sx),sy,-8+14*sin(i*37)+16*k,1,1,()=>{
 glow(0,0,r*2.29,'#ff9313f2');
 const points=[0,-1.76*r,.17*r,-.26*r,1.28*r,0,.17*r,.21*r,0,1.87*r,-.17*r,.21*r,-1.28*r,0,-.17*r,-.26*r];
 poly(points,'#fffadc','#e36624',min(1.85,r*.15));
 if(r>7){at(0,0,45,.5,.5,()=>mark(0,0,r,'#ffde52'));mark(0,0,r*.84,'white')}
 })
 }
}
function flightTime(i){const v=volley[i];return v.impact-v.start}
function flyArc(u,j,storm,x,y){
 if(storm){
 const {sx,sy,bx,by,cx,cy,size}=volley[j],v=1-u;
 const X=v*v*v*sx+3*v*v*u*bx+3*v*u*u*cx+u*u*u*x;
 const Y=v*v*v*sy+3*v*v*u*by+3*v*u*u*cy+u*u*u*y;
 return [panorama(X),Y,.042+size*(.21*u+.79*u*u*u)]
 }
 const v=u*u,k=1-u;
 return [k*k*k*595+3*k*k*u*342+3*k*v*532+v*u*x,k*k*k*320+3*k*k*u*74+3*k*v*60+v*u*y,.046*1.18+v*(.58+.81*u)*1.18]
}


function comet(t,j,storm,x,y){
 const u=t/(storm?flightTime(j):1.04);
 if(u<=0||u>=1)return;
 const p=a=>flyArc(max(0,a),j,storm,x,y),[X,Y,s]=p(u),[px,py]=p(u-.004),angle=atan2(Y-py,X-px)/R;
 const nodes=[],len=min(u,storm?.14+.065*u:.38);
 for(let h=0;h<=16;h++){
 const k=h/16,q=u-len*k,[a,b,w]=p(q),[m,n]=p(q-.01);
 const r=atan2(b-n,a-m),rad=(19*w+2)*(1-k**1.3);
 nodes.push([a,b,rad*sin(r),-rad*cos(r)])
 }
 const ribbon=(width,col)=>{
 let pts=[];for(let f of [1,-1])for(let i=0;i<=16;i++){
 const [a,b,m,n]=nodes[f===1?i:16-i];pts.push(a+m*width*f,b+n*width*f)
 }poly(pts,col)
 };
 ribbon(1.12,'#793045');ribbon(1,'#ff7541');ribbon(.68,'#ffe09a');ribbon(.39,paper);
 at(X,Y,angle,s,s,()=>{
 glow(-98,0,60,'#ff9320dd');
 const v=14*sin(47*t+j);
 poly([-70,-15,-131,-14,-117,-6,-191+v,0,-123,9,-146,14,-74,14],orange,red,3);
 poly([-76,-11,-116,-7,-108,-4,-166+v,0,-114,5,-132,9,-77,10],'#fffbbf');
 pic('comet',-41,0);
 });
 if(u<.32)alpha(sin(u/.32*PI),()=>mark(X,Y,storm?5:11,'white'));
}
const puffCache=[];
function cloudlet(x,y,r,turn,hot,seed){
 if(r<.5)return;
 const id=hot?1:0;
 if(!puffCache[id]){
 const tile=document.createElement('canvas');tile.width=tile.height=720;
 const ctx=tile.getContext('2d');
 ctx.setTransform(3,0,0,3,360,360);ctx.lineJoin=ctx.lineCap='round';
 paintPuff(ctx,hot);puffCache[id]=tile
 }
 at(x,y,turn,r/100,r/100,()=>c.drawImage(puffCache[id],-120,-120,240,240))
}
function paintPuff(c,hot){
 function paint(f,b,w){if(f){c.fillStyle=f;c.fill()}if(b){c.strokeStyle=b;c.lineWidth=w;c.stroke()}}
 function oval(x,y,w,h,f){c.beginPath();c.ellipse(x,y,w,h,0,0,TAU);paint(f)}
 const path=()=>{
 c.beginPath();c.moveTo(-91,10);
 c.bezierCurveTo(-114,-27,-83,-57,-63,-55);
 c.bezierCurveTo(-59,-98,-10,-113,22,-85);
 c.bezierCurveTo(52,-102,91,-67,81,-38);
 c.bezierCurveTo(114,-18,106,24,83,35);
 c.bezierCurveTo(88,76,51,99,21,84);
 c.bezierCurveTo(-16,114,-64,88,-61,64);
 c.bezierCurveTo(-84,62,-102,38,-91,10);c.closePath()
 };
 path();paint(hot?'#fb4b19':'#755672',black,5);
 c.save();c.clip();
 c.beginPath();c.moveTo(-111,5);c.quadraticCurveTo(-95,-26,-61,-1);
 c.bezierCurveTo(-61,24,-33,51,-6,36);c.bezierCurveTo(29,69,81,31,79,11);c.lineTo(115,-11);c.lineTo(103,110);c.lineTo(-113,110);paint(hot?'#c7222b':'#44354f');
 for(let i=0;i<6;i++)for(let j=0;j<10;j++)oval(-83+j*17+8*(i%2),23+12*i,1.5+i*.52,1.5+i*.52,hot?'#9b1e32':'#30273f');
 c.beginPath();c.moveTo(-93,-2);c.quadraticCurveTo(-97,-46,-57,-45);c.bezierCurveTo(-54,-77,-14,-108,20,-71);c.quadraticCurveTo(55,-87,73,-44);c.quadraticCurveTo(43,-66,27,-48);c.bezierCurveTo(0,-66,-46,-43,-42,-20);c.quadraticCurveTo(-73,-27,-93,-2);paint(hot?'#ffb11c':'#bb8990');
 c.restore();
 c.beginPath();c.moveTo(-42,-57);c.quadraticCurveTo(-32,-84,-4,-82);c.lineTo(-27,-69);paint(hot?'#fff5bd':'#f6c29a');
 c.beginPath();c.moveTo(7,27);c.bezierCurveTo(27,37,46,16,41,3);c.bezierCurveTo(62,-10,57,-34,40,-36);paint(null,hot?'#a62526':'#402841',3.5)
}
function boom(x,y,dt,scale,seed,main){
 if(dt<0||dt>1.64)return;
 const rise=1-(1-cap(dt/.32))**3,f=rise*(1-ease(.44,1.52,dt)),pulse=1-ease(.08,.68,dt),heat=1-ease(.26,.93,dt);
 at(x,y,0,scale,scale,()=>{
 if(pulse>0){
 const r=(.46+.72*rise)*pulse;
 burst(0,0,18,158*r,445*r,black,seed);burst(0,0,18,137*r,418*r,'#ff6120',seed);burst(0,0,18,110*r,381*r,gold,seed);
 oval(0,0,214*rise+37,164*rise+31,null,'#fff3b5',9*pulse);
 }
 for(let i=0;i<(main?12:6);i++){
 const a=i*TAU/(main?12:6)+seed,r=(91+68*rnd(i+seed))*rise+55*dt;
 const dx=r*cos(a),dy=r*.78*sin(a)-dt*(50+54*rnd(i+17));
 const size=(65+57*rnd(i+seed+22))*f;
 cloudlet(dx,dy,size,(rnd(i+54)-.5)*78+dt*31,false,i)
 }
 if(heat>0){
 for(let i=0;i<(main?9:5);i++){
 const a=i*TAU/(main?9:5)+seed+.26,k=rise*(65+56*rnd(i+88));
 cloudlet(cos(a)*k,sin(a)*k*.79-dt*107,(59+46*rnd(i+33))*heat*rise,38*sin(a)+dt*18,true,i)
 }
 const r=(77+95*rise)*heat;
 burst(0,-49*dt,15,.59*r,1.56*r,'#ff8b11',seed+76);
 burst(0,-49*dt,15,.51*r,1.31*r,'#ffe043',seed+76);
 burst(0,-49*dt,15,.36*r,r,'#fff9c6',seed+76);
 }
 for(let i=0;i<(main?52:13);i++){
 const u=cap(dt/(.5+.8*rnd(i+seed+44))),a=TAU*rnd(i+seed+56),r=(169+317*rnd(71+i+seed))*(1-(1-u)**3);
 if(u===1||u<.032)continue;
 const v=1-u,X=r*cos(a),Y=r*.7*sin(a)+237*u*u-100*u;
 at(X,Y,a/R+u*83,v,v,()=>{
 if(i%5===1)poly([-11,-5,2,-10,14,2,1,8,-8,5],'#673247',black,3);
 else if(i%5===0)mark(0,0,10,gold);
 else poly([-55,0,1,-4,17,0,0,5],i%2?gold:paper,red,2)
 })
 }
 })
}




// The crest starts below the stage. The last smoke follows it out at the top.
function finale(dt){
 if(dt<0||dt>2.35)return;
 const rise=cap(dt/.99),lift=rise*(1.31-.31*rise),top=747-904*lift;
 const drift=ease(1.16,2.27,dt),cool=ease(.88,1.5,dt);
 const crest=x=>top+56*sin(.016*x+3*dt)+25*cos(.033*x-6*dt)+12*sin(.064*x+4*dt);
 // Solid backing under the inked clouds prevents any gaps at peak coverage.
 const edge=[];
 for(let i=-1;i<=59;i++)edge.push(i*20,crest(i*20)+52);
 const tail=659-1110*drift;
 const floor=[];
 for(let i=59;i>=-1;i--)floor.push(i*20,tail+32*cos(.023*i*20-4*dt));
 if(tail>top+64&&dt<1.55)alpha(1-ease(1.23,1.55,dt),()=>{
 poly([...edge,...floor],'#55324a');
 alpha(1-cool,()=>poly([...edge,...floor],'#ed3720'))
 })
 for(let row=0;row<6;row++){
 for(let j=-1;j<=8;j++){
 const seed=101+row*31+j,n=rnd(seed),x=j*161+78*(row%2)+29*sin(seed+dt*2.6);
 const y=crest(x)+row*177+28*sin(seed*78+4*dt)-drift*(1140+152*n)-32*dt;
 if(y>818||y<-245)continue;
 const r=(139+n*58)*(1+.06*sin(dt*9+seed))*(1-.23*drift);
 const spin=(n-.5)*81+dt*24*(j%2===0?1:-1);
 cloudlet(x,y,r,spin,false,seed);
 const heat=1-ease(.75+.21*n+.04*row,1.32+.16*n,dt);
 if(heat>.01)cloudlet(x,y+19,r*.98*heat,spin+3,true,seed)
 }
 }
 // A second tier of fireballs overtakes the smoke, then cools into it.
 const light=1-ease(.79,1.36,dt);
 if(light>0){
 for(let j=0;j<8;j++){
 const n=rnd(812+j),x=36+j*155+63*sin(j*45+dt*2),y=crest(x)+270+145*n;
 const r=(148+79*rnd(j+542))*light;
 if(y-r>600)continue;
 cloudlet(x,y,r,23+sin(j+1.7*dt)*33,true,j)
 }
 for(let j=0;j<6;j++){
 const v=rnd(153+j),x=34+j*212+48*sin(771*j),y=crest(x)+370+215*v;
 const grow=ease(.22+.11*v,.59+.11*v,dt),r=(132+98*v)*light*grow;
 if(y-r*2>600||r<1)continue;
 at(x,y,-21+38*rnd(j+356),1,1.24+.4*rnd(j),()=>{
 const spin=35+j*13;
 burst(0,0,13,.76*r,1.94*r,'#ff7810',spin);
 burst(0,0,13,.69*r,1.76*r,'#ffce1c',spin);
 burst(0,0,13,.52*r,1.47*r,'#fff16c',spin);
 burst(0,0,13,.44*r,1.24*r,'#fffad4',spin)
 })
 }
 }

 for(let i=0;i<86;i++){
 const k=cap((dt-rnd(i+44)*.68)/(1.16+rnd(i+100)*.78));
 if(k<=0||k>=1)continue;
 const x=rnd(i+7)*1180+45*sin(i+k*6),y=644-(784+190*rnd(i+268))*(1-(1-k)**1.54);
 const a=sin(PI*k)**.54;
 at(x,y,18*sin(i+k*4),a,a,()=>{
 if(i%4===0)mark(0,0,7,paper);
 else poly([0,-24-47*rnd(i+438),4,0,-1,11,-4,1],i%2?gold:paper,orange,1.9)
 })
 }
}
function scatter(t){
 // First the distant arcs, then the closer ones with heavier outlines.
 for(const v of volley)if(t>=v.start&&t<v.impact)comet(t-v.start,v.i,true,v.x,v.y);
 for(const v of volley){
 const d=t-v.impact;
 if(d<0||d>1.12)continue;
 if(v.i===0||v.i%3===1){
 const s=v.i===0?.68:.32+.29*v.z;
 boom(panorama(v.x),v.y,d,s,37+v.i,false)
 }else if(d<.33){
 const q=1-d/.33,k=sin(PI*(.14+.86*d/.33)),r=(51+88*v.z)*k;
 at(panorama(v.x),v.y,0,1,1.16,()=>{
 burst(0,0,10,r*.38,r*1.38,'#b42a2b',v.i);
 burst(0,0,10,r*.32,r*1.17,'#ffcb1c',v.i);
 burst(0,0,10,r*.19,r*.88,'#fff6d4',v.i);
 oval(0,0,r*.78,10*q,null,'#fff3a3',2.7)
 })
 }
 }
}



function showComets(t,storm){
 const duration=storm?7.2:4.9,clock=t*6/duration;
 if(t<=0||t>=duration){tableau(0,'idle');HUD.style.opacity=1;return}
 const e=enemies[target],x=e.x+e.s*[0,136,138,141][target], y=e.y+e.s*[0,192,136,161][target];
 const hitAt=storm?3.94:3.05,dt=t-hitAt,lockAt=1.59;
 const close=storm?band(t,.14,.71,1.11,1.75)*(1-.34*ease(.87,1.12,t)):band(t,.14,.71,1.34,1.94);
 const charge=storm?band(t,.88,1.24,3.99,4.51):band(t,lockAt-.2,lockAt+.38,hitAt-.05,hitAt+.51);
 const shock=band(dt,-.01,.035,storm?1.11:.1,storm?1.58:.54);
 const sh=shock*(storm?8:11),zoom=1+.57*close+.051*charge+.082*shock;
 const cx=storm?88+492*ease(3.94,4.22,t):580-492*close+charge*232,cy=283-43*close;
 const veil=storm?band(t,4.55,5.03,5.96,6.63):0;
 HUD.style.opacity=1-veil;HUD.style.filter='none';
 view();c.lineJoin='round';c.lineCap='round';c.save();
 c.translate(cx+sh*sin(159*dt),cy+sh*.69*sin(193*dt));c.scale(zoom,zoom);c.translate(-cx,-cy);
 ground();
 alpha((storm?.43:.32)*charge+.12*close,()=>{c.fillStyle='#2b2147';c.fillRect(-4000,-1100,9200,3000)});
 if(storm)farStars(t);
 const departing=storm&&t>=turnAt&&t<=5.29;
 if(departing)shadow(75+1.14*walkCenter(t)-extra*ease(2.08,4.18,t),500,143-50*ease(1.55,2.1,t),.91);
 else shadow(257,500,143,.95);
 const stun=storm?band(dt,.03,.16,.92,1.22):dt<0?0:1-ease(.21,.5,dt);
 const recoil=dt<0?0:storm?(3+5*sin(35*dt))*stun:key(dt,[[0,0],[.16,68],[.26,65],[.52,-3],[.66,0]])[0];
 let sweat=null;
 enemyFrame(target,clock,recoil,stun,e,storm&&t>2.14&&t<3.92?(px,py)=>{
 sweat=c.getTransform().translate(px,py)
 }:null);

 if(!storm)remoteHero(t,storm,clock);
 if(!storm&&t>lockAt)focusSeal(x,y-(target===2?14*sin(clock*TAU/3):0),t-lockAt,hitAt-lockAt);
 const speed=band(t,hitAt-.51,hitAt-.12,hitAt+.01,hitAt+.25);
 if(!storm&&speed)lines(t,x,y,speed*.6);
 if(!storm){
 comet(dt+1.04,1,false,x,y);
 boom(x,y,dt,1.08,16,true)
 }else{
 scatter(t);
 nervousBeat(t,sweat);
 remoteHero(t,storm,clock)
 }
 c.restore();
 if(storm)at(-extra,0,0,wide,1,()=>finale(t-4.34))
}





// Capture the face transform before the rig unwinds. The single comic drop
// stays readable even when the foreground volley crosses the monster.
function nervousBeat(t,anchor){
 if(!anchor||t<=2.14||t>=3.92)return;
 const k=t-2.14,slide=ease(.51,1.72,k),shiver=band(k,.12,.24,.48,.87);
 const size=key(k,[[0,0],[.14,1.16],[.25,.91],[.36,1],[1.49,1],[1.78,.76]])[0];
 const fade=1-ease(1.49,1.78,k);
 c.save();c.setTransform(anchor);
 alpha(fade,()=>at(4*slide+1.7*shiver*sin(46*k),26*slide+9*slide**4,
  10-12*slide+5*shiver*sin(39*k),size*(1+.07*shiver*sin(31*k)),size*(1+.14*slide),()=>{
  c.beginPath();c.moveTo(0,-21);
  c.bezierCurveTo(-2,-14,-14,-4,-14,6);
  c.bezierCurveTo(-14,24,13,25,13,6);
  c.bezierCurveTo(13,-2,6,-14,0,-21);c.closePath();
  paint('#4cdfff','#fffbea',7.4);paint('#4cdfff','#191e32',3.85);
  c.beginPath();c.moveTo(-10,10);c.quadraticCurveTo(1,17,8,-1);c.bezierCurveTo(17,14,0,23,-10,10);paint('#2284d9');
  oval(-5,2,3.15,5.9,'white');oval(-5,10,1.7,1.7,paper);
  alpha(band(k,.04,.14,.3,.53),()=>{
   poly([16,-13,25,-25,29,-20],paper,black,2);
   poly([20,-4,33,-10,34,-4],paper,black,2)
  })
 }));
 c.restore()
}


// Each pose stores the pelvis, torso, gaze, ankles, wrists, scarf and near elbow.
const guard=[...base,110,176];
const strike=[
 [0,...guard],[.08,...guard],
 [.22,158,216,9,-4,79,307,0,223,309,0,259,147,33,137,180,49,3,91,183],
 [.36,145,239,29,-6,79,307,0,223,309,0,268,182,50,119,192,60,12,83,211],
 [.45,167,222,42,-7,76,296,19,235,284,-9,284,174,45,137,189,58,7,99,202],
 [.54,180,199,45,-6,83,265,42,258,264,-16,229,198,73,179,175,66,0,122,195],
 [.61,193,205,40,-5,83,274,36,271,288,-9,176,190,88,264,164,75,1,194,184],
 [.68,201,217,43,-6,91,290,29,273,309,0,170,199,102,341,160,85,4,288,165],
 [.76,201,217,43,-6,91,290,29,273,309,0,170,199,102,341,160,85,4,288,165],
 [.845,209,220,46,-4,97,289,30,273,309,0,178,212,110,351,165,89,10,299,170],
 [.97,197,226,32,-4,105,291,24,273,309,0,245,194,68,242,190,64,3,181,213],
 [1.055,180,239,19,-8,106,295,18,273,309,0,277,173,43,187,201,55,-3,127,211],
 [1.15,166,193,8,-9,103,274,28,253,279,0,267,134,38,152,163,41,-15,103,179],
 [1.285,157,146,-6,0,106,232,28,233,215,14,245,100,44,126,130,22,-23,82,129],
 [1.425,161,170,5,4,83,263,18,227,251,-6,260,112,43,148,154,39,5,94,156],
 [1.535,166,210,19,4,79,307,0,223,309,0,272,151,38,168,184,54,15,110,189],
 [1.625,165,232,30,10,79,307,0,223,309,0,281,188,51,179,220,75,20,120,211],
 [1.81,167,205,16,-2,79,307,0,223,309,0,270,130,29,170,181,56,-5,108,174],
 [1.95,...guard]
];
const cheer=[
 [0,167,208,18,0,272,137,34,171,185,64,0,110,176],
 [.23,164,217,11,9,251,184,69,156,197,54,4,105,190],
 [.35,163,224,12,14,260,186,53,131,171,23,7,92,193],
 [.565,168,198,7,-10,259,165,42,109,84,-3,-11,95,145],
 [.67,168,198,6,-9,258,168,42,108,89,-2,-8,95,149],
 [.825,164,211,12,8,269,156,31,146,149,26,9,105,191],
 [.96,166,203,8,-1,264,147,33,142,135,18,2,99,177],
 [1.17,166,205,9,1,264,149,34,143,138,20,-2,101,180],
 [1.38,164,211,12,5,250,183,69,154,169,45,4,102,193],
 [1.61,168,206,19,-1,273,133,32,172,184,63,-3,110,175],
 [1.75,167,208,18,0,272,137,34,171,185,64,0,110,176]
];
const contact=.68,freeze=.08;
function motion(t,kind){
 if(kind==='idle')return [...rest(t),110+1.6*sin(t*TAU/6),176+2.6*sin(t*TAU/3)];
 if(kind==='assist'){
 const p=key(t,cheer);
 return [0,...p.slice(0,4),79,307,0,223,309,0,...p.slice(4)]
 }
 const e=commonTarget(),p=key(t,strike);
 const reach=(e.hit[0]-75)/1.14-376;
 const slope=band(t,.48,.665,.85,1.055)*(e.hit[1]-307)/1.14;
 p[1]+=.25*slope;p[2]+=.22*slope;p[3]+=.19*slope;
 p[11]+=.25*slope;p[14]+=slope;p[15]+=.32*slope;p[18]+=.66*slope;
 const dx=key(t,[[0,0],[.36,0],[.45,.08],[.54,.47],[.61,.84],[.68,1],[1.055,1],[1.15,.84],[1.425,.16],[1.535,0],[1.95,0]])[0]*reach;
 return [dx,...p]
}
function fighter(t,kind,p){
 const [dx,hx,hy,pitch,look,ax,ay,aa,bx,by,ba,lx,ly,la,rx,ry,ra,sc,ex,ey]=p;
 const punch=kind==='attack',pump=kind==='assist',locked=punch?band(t,.56,.68,.78,.93):0;
 const faceUp=pump?band(t,.38,.55,1.18,1.46):0;
 const bust=[hx+sin(pitch*R)*66,hy-cos(pitch*R)*66],neck=[bust[0]+4,bust[1]-12];
 const head=[neck[0]+18,neck[1]-48],l=[bust[0]+15,bust[1]+1],r=[bust[0]-13,bust[1]+4];
 let el=chain(l,[lx,ly],55,55,1);
 const tuck=punch?band(t,.47,.595,.885,1.035):0;
 el=[mix(el[0],lx+46,tuck),mix(el[1],ly+22,tuck)];
 baseLeg([hx+6,hy-2],[bx,by],ba,true,0);baseLeg([hx-6,hy],[ax,ay],aa,false,0);
 limb(hx,hy,...bust,13,16);limb(...l,...r,10,10);limb(...bust,...neck,13,10);
 limb(...l,...el,9.4,8.5);limb(...el,lx,ly,8.5,9.3);pic('fist',lx,ly,la,.97);
 const clock=punch?t-min(freeze,max(0,t-contact)):t;
 at(neck[0]-22,neck[1]-1,sc,1+(punch?.09*band(t,.36,.52,.79,.97):0),1,()=>cloth(clock,'idle'));
 at(...head,look,1,1,()=>{
 pic('head');
 eyes(kind==='idle'?t:1.16*(pump?band(t,.245,.34,.375,.46):0),'idle',locked,faceUp)
 });
 limb(...r,ex,ey,10,9);limb(ex,ey,rx,ry,9,11);pic('fist',rx,ry,ra,1.03+.085*locked)
}
function soleDust(t,x,dir){
 if(t<0||t>.24)return;
 const u=t/.24;
 for(let i=0;i<4;i++){
 const k=(1-u)*(.7+rnd(i+1)*.65);
 at(x+dir*(12+(i*13+11)*(2-u)*u),498-(9+4*i)*sin(u*PI),-dir*(15+11*i),k,k,()=>{
 poly([-8,0,-1,-3,6,-1,3,2,-5,3],i%2?'#fef8dd':'#e4ad65','#945d3d',1.3)
 })
 }
}
function punchLines(t,p){
 const [dx]=p;
 alpha(.82*band(t,.415,.52,.59,.685),()=>{
 for(const [x,y,len] of [[38,164,80],[104,201,117],[80,247,61]]){
 const X=75+1.14*(dx+x),Y=124+y*1.14;
 poly([X-len,Y+6,X,Y-3,X-7,Y+1],paper,'#603e32',1.1)
 }
 });
 soleDust(t-.409,164,-1);soleDust(t-1.08,enemies[target].hit[0]-120,1);
 soleDust(t-1.535,150,-1);soleDust(t-1.545,350,1)
}
function contactInk(t){
 const u=(t-contact)/.214;
 if(u<0||u>1)return;
 const [x,y]=commonTarget().hit;
 const v=ease(.25,1,u);
 at(x+15*v,y-4,-11,1,1,()=>alpha(1-v,()=>{
 for(const [a,r,l] of [[-111,20,26],[-70,14,48],[-27,21,36],[33,21,31],[76,16,45],[121,24,23]]){
 at(0,0,a,1,1,()=>{
 const q=r+31*v;
 poly([q,-3.4,q+l*(1-v),0,q,4],gold,black,1.9)
 })
 }
 const k=(1-v)*1.06;
 at(1,1,0,k,k,()=>poly([-12,-4,-9,-23,1,-8,21,-18,11,-2,29,8,8,8,6,25,-4,10,-16,14,-10,4,-26,1],paper,black,2.3))
 }))
}
function encouragement(t){
 // A small group of hand-inked glints follows the upward gesture.
 for(const [x,y,start,size,drift] of [[68,157,.407,8,-8],[141,60,.48,5,8],[65,96,.52,11,-11],[268,123,.63,7,13],[97,228,.69,5,-9],[246,242,.74,6,13],[307,189,.825,8,12],[67,189,.87,5,-9],[110,111,.9,5,-6]]){
 const u=(t-start)/.55;if(u<0||u>1)continue;
 const k=sin(PI*u)**.75*size;
 at(x+u*drift,y-40*(2-u)*u,0,k,k,()=>{
 poly([-1,0,-.27,-.28,0,-1.47,.26,-.25,1,0,.25,.26,0,1.47,-.27,.27],size>5?gold:paper,'#643f28',1.4/size);
 if(size>5)mark(0,0,.45,paper)
 })
 }
}
function simpleScene(t,kind){
 const punch=kind==='attack',p=motion(t,kind),dx=p[0];
 const pause=punch?min(freeze,max(0,t-contact)):0;
 const enemyClock=t-pause;
 const knock=punch?key(t,[[0,0],[.68,0],[.76,0],[.875,1],[.98,.82],[1.19,-.06],[1.32,0],[1.95,0]])[0]*[0,34,27,18][target]:0;
 const stun=punch?band(t,.677,.68,.83,1.07):0;
 const air=punch?band(t,1.055,1.26,1.31,1.535)+.35*band(t,.43,.55,.56,.675):0;
 view();c.lineJoin='round';c.lineCap='round';
 ground();
 shadow(75+1.14*(dx+(p[5]+p[8])*.5+9),500,143-46*air,.95-.48*air);
 enemyFrame(target,enemyClock,knock,stun);
 if(punch)punchLines(t,p);
 at(75+1.14*dx,124,0,1.14,1.14,()=>{
 fighter(t,kind,p);
 if(kind==='assist')encouragement(t)
 });
 if(punch)contactInk(t)
}

function commonTarget(){return target===2?{...enemies[2],hit:[836,272]}:enemies[target]}
function baseLeg(pelvis,foot,angle,far,t){
 const dx=foot[0]-pelvis[0],dy=foot[1]-pelvis[1],d=hypot(dx,dy);
 const bend=far?min(43,Math.sqrt(max(0,66**2-d*d/4))):min(30,max(0,133-d)*.76);
 const knee=[pelvis[0]+.5*dx+bend*dy/d,pelvis[1]+.5*dy-bend*dx/d];
 limb(...pelvis,...knee,12,9.7);limb(...knee,...foot,9.7,11);pic(far?'footB':'footA',...foot,angle)
}

// Original hand-cut numerals. The ink contour and the colored face are
// rasterized once per value, then shared across every hit in that sequence.
const glyphs=[
'M14 0H39L49 10V59L37 70H11L1 60V12ZM19 15V55H31V15Z',
'M1 12L17 0H34V55H44V70H1V55H15V20L1 26Z',
'M1 11L13 0H39L49 10V31L19 52V54H49V70H1V44L31 23V15H19V24H1Z',
'M1 10L12 0H39L49 10V28L42 34L49 40V59L38 70H11L1 60V47H19V55H31V41H16V27H31V15H19V22H1Z',
'M21 0H44V40H51V55H44V70H26V55H0V39ZM26 18L15 40H26Z',
'M2 0H48V15H20V26H39L49 36V59L38 70H11L1 60V48H19V55H31V40H2Z',
'M1 12L14 0H40L49 10V20H31V15H19V29L25 25H40L49 34V59L38 70H11L1 60ZM19 40V55H31V40Z',
'M0 0H48V15L26 70H6L29 16H0Z',
'M11 0H39L49 10V27L42 34L49 40V59L38 70H11L1 60V41L8 34L1 28V10ZM19 14V27H31V14ZM19 41V56H31V41Z',
'M1 11L12 0H39L49 10V58L37 70H11L1 60V50H19V55H31V41L25 45H10L1 36ZM19 15V30H31V15Z'
].map(d=>new Path2D(d));
const inks={
 sugar:['#ffffff','#fff1ca','#ffc4d7','#ff749b','#d11753','#32132f'],
 upper:['#ffffff','#fff68b','#ffcd24','#ff8e19','#b9241c','#261729'],
 hunt:['#ffffff','#fffcba','#ffdc34','#ff9f2e','#e55421','#341527'],
 plain:['#ffffff','#fff4c5','#ffcc2e','#ff9f22','#cf421b','#201c27'],
 fire:['#fffddb','#fff48b','#ffbb0b','#ff6417','#df2718','#351426'],
 single:['#ffffff','#d5ffff','#63f4ff','#37c0f9','#375cec','#171e38']
};
const chipCache=new Map();
function digits(num,kind){
 const str=String(num),id=kind+str;
 if(chipCache.has(id))return chipCache.get(id);
 if(chipCache.size>18)chipCache.clear();
 const palette=inks[kind],w=55*str.length+44,h=118,buffer=document.createElement('canvas');
 buffer.width=w*2;buffer.height=h*2;
 const pen=buffer.getContext('2d');pen.scale(2,2);
 pen.translate(30,19);pen.transform(1,0,-.16,1,0,0);pen.lineJoin='round';
 const group=new Path2D();
 [...str].forEach((n,i)=>group.addPath(glyphs[n],new DOMMatrix().translate(i*55+(n==='1'?2:0),0)));
 function outline(x,y,width,color){
 pen.save();pen.translate(x,y);pen.lineWidth=width;pen.strokeStyle=color;pen.fillStyle=color;
 pen.stroke(group);pen.fill(group,'evenodd');pen.restore()
 }
 outline(-2,7,15,'#fff9de');outline(0,0,15,'#fff9de');
 outline(-2,7,10,palette[5]);outline(0,0,10,palette[5]);
 outline(-2,6,2,palette[4]);outline(0,0,6.7,palette[5]);
 pen.save();pen.clip(group,'evenodd');
 const ramp=pen.createLinearGradient(0,0,5,70);
 [0,.45,.46,1].forEach((q,i)=>ramp.addColorStop(q,palette[i]));
 pen.fillStyle=ramp;pen.fillRect(-2,0,w,72);
 pen.fillStyle='#fffdf2';pen.fillRect(0,0,w,4);
 pen.fillStyle='#fffef788';pen.beginPath();pen.moveTo(-3,19);pen.lineTo(w,1);pen.lineTo(w,7);pen.lineTo(-3,28);pen.fill();
 pen.fillStyle=palette[4];pen.globalAlpha=.5;
 for(let j=0;j<4;j++)for(let x=j%2*3;x<w;x+=6){pen.beginPath();pen.arc(x,53+j*5,.66+j*.29,0,TAU);pen.fill()}
 pen.restore();
 const tile={buffer,w,h};chipCache.set(id,tile);return tile
}
const attacks={sugar:{get impact(){return sugarHit}},upper:{get impact(){return upperHit}},hunt:{impact:2.38},plain:{impact:.68},fire:{impact:2.98},single:{impact:3.05},swarm:{impact:3.94}};
function numberLimit(){return innerWidth<620||canvas.clientWidth<620?120:240}
const volleyMarks=volley.map(e=>e.impact).sort((a,b)=>a-b);
function hitSchedule(name,count){
 const n=min(count,numberLimit()),span=name==='upper'?.22:name==='plain'?.58:name==='swarm'?1.05:.84;
 const gap=min(.18,span/max(1,n-1)),times=[];
 for(let i=0;i<n;i++){
 let s=i*gap;
 if(name==='hunt'){
  const bucket=Math.floor(i*3/n);
  s=scratches[bucket]-scratches[0]+(n>3?.13*fract(i*3/n):0)
 }
 if(name==='swarm'&&n>1){
 const phase=i*44/(n-1),j=Math.floor(phase);
 s=mix(volleyMarks[j],volleyMarks[min(j+1,44)],phase-j)-3.94
 }
 times.push(s)
 }
 return times
}
function accents(kind,age,width,k){
 const u=cap(age/.36),f=1-ease(.27,1,u);
 if(kind==='fire'){
 for(let j=0;j<7;j++){
 const q=cap((age-.03*rnd(j))/.56);
 if(!q||q===1)continue;
 const x=(rnd(j+4)-.5)*width*1.28+sin(q*4+j)*10,y=31-q*(89+46*rnd(j+26));
 at(x,y,15+22*sin(j+q*5),sin(q*PI),sin(q*PI),()=>poly([0,-12,4,-1,3,4,-2,7,-4,1],gold,'#b32013',2))
 }
 }
 if(!f)return;
 alpha(f,()=>{
 for(const sign of [-1,1])at(sign*(width/2+10+u*17),0,0,sign,1,()=>{
 if(kind==='single'){
 poly([-4,-25,-4,-41,-26,-41],null,black,9);poly([-4,-25,-4,-41,-26,-41],null,'#67faff',4);
 poly([-4,25,-4,41,-26,41],null,black,9);poly([-4,25,-4,41,-26,41],null,'#67faff',4)
 }else{
 poly([0,-15,23,-32,16,-17],kind==='fire'?orange:gold,black,2.7);
 poly([5,0,33,-6,23,3],paper,black,2.4)
 }
 })
 })
}
// Capture the monster's position after scaling, recoil and camera movement.
let hitArea;
function trackTarget(i,jump){
 const m=c.getTransform(),ratio=1/unit;
 const [mx,my,rx,above,below]=[null,[163,184-34*jump,143,167,105],[153,128,150,135,127],[160,153,158,152,135]][i];
 const x=(m.a*mx+m.c*my+m.e-offsetX)*ratio,y=(m.b*mx+m.d*my+m.f-offsetY)*ratio;
 const scale=min(1.14,hypot(m.a,m.b)*ratio);
 const left=max(0,x-rx*scale-18),right=min(1155,x+rx*scale+18);
 const top=max(88,y-above*scale-40),bottom=min(535,y+below*scale+10);
 hitArea={x:(left+right)*.5,y,left,right,top,bottom}
}
function hitNumbers(name,time,{times,per}){
 if(times<1||per<1)return 0;
 // 炮弹单独结算一次跳字。先预留最后一跳，手机和桌面的显示上限都包含这一次。
 const candy=name==='sugar',rain=candy&&time<sugarHit;
 if(candy)times=rain?min(times,numberLimit())-1:1;
 const age=rain?time:time-attacks[name].impact;
 if(age<0||times<1||(rain&&time<sugarLandings[0]))return 0;
 const style=name==='swarm'?'single':name,moments=rain?sugarRainHits(times):hitSchedule(name,times);
 const n=moments.length,heavy=n>18,mass=n>60;
 const {w,h,buffer}=digits(per,style);
 const {x:cx,y:cy,left,right,top,bottom}=hitArea;
 const areaW=right-left,areaH=bottom-top;
 c.save();view();
 c.beginPath();c.rect(left,top,areaW,areaH);c.clip();
 const scale0=style==='sugar'?.91:style==='upper'?.77:style==='fire'?1.2:style==='plain'?.96:style==='hunt'?.88:1.03;
 let count=0;
 for(let i=0;i<n;i++){
 const d=age-moments[i];if(d<0)break;
 const ttl=mass?.355:heavy?.51:n>5?.66:n>2?.71:rain?.76:name==='plain'?.87:1.07;
 if(d>=ttl)continue;
 count++;
 const q=d/ttl,seed=i+target*31,rise=1-(1-cap(q/.39))**3;
 const recoil=ease(.38,.66,q),out=ease(.72,1,q);
 const peak=key(q,[[0,.38],[.088,1.2],[.176,.94],[.26,1],[.68,1],[1,.7]])[0];
 let x,y,size,tilt,span;
 if(n<4){
 const pair=n===2,tri=n===3,dir=i%2?1:-1;
 span=min(areaW*.69,tri?120:pair?142:270);
 const goal=cx+areaW*(tri?[-.265,.265,0][i]:pair?[-.223,.223][i]:-.025);
 const high=top+areaH*(tri?[.386,.345,.141][i]:pair?[.30,.18][i]:.217);
 const entrance=ease(-.02,.18,q);
 x=mix(cx+(name==='hunt'?.10:-.115)*areaW,goal,entrance)+dir*(q-.5)*10;
 y=mix(cy-(name==='hunt'?72:15),high-(name==='hunt'?26:0),rise)+recoil*(style==='fire'?6:14)-out*27;
 size=scale0*(tri?.7:pair?.83:1);tilt=(i%2?3:-7)+(1-entrance)*(i%2?-15:13);
 }else{
 // All combos share one local footprint. At high counts the labels overlap.
 const a=-1.86+i*2.399963+(.5-rnd(71+seed))*.32;
 const r=heavy?sqrt(rnd(seed+10)):.35+.61*rnd(seed+10);
 const kx=cos(a)*r,ky=sin(a)*r;
 x=cx+areaW*(.37*kx*(.69+.31*rise)+.029*sin(6*q+seed));
 y=top+areaH*(.578+.31*ky)-rise*(heavy?46:65)+recoil*7-27*out;
 span=mass?100:heavy?119:136;size=(mass?.49:heavy?.62:.79)*(.81+.29*rnd(seed+12));
 tilt=-7+15*kx+6*rnd(seed);
 }
 size=min(size,span/(w-26));
 const pop=min(peak*size,(areaW-12)/(w*1.16+22)),sx=pop*(1+.18*(1-rise)),sy=pop*(.78+.22*rise);
 const safeX=(w*.5-6)*sx+abs(sin(tilt*R))*47*sy+3,safeY=(h*.5-10)*sy+abs(sin(tilt*R))*safeX+3;
 if(name==='upper'&&n===1)x+=.19*areaW;x=max(left+safeX,min(right-safeX,x));y=max(top+safeY,min(bottom-safeY,y));
 alpha(1-out,()=>at(x,y,tilt,sx,sy,()=>{
 if(n<=3&&x-left>safeX+16&&right-x>safeX+16)accents(style,d,w-28,i);
 c.drawImage(buffer,-w*.5,-h*.5,w,h);
 if(n<=3&&d>.09&&d<.38)mark(w*.5-22,-31,10*sin(PI*(d-.09)/.29),paper)
 }))
 }
 c.restore();return count
}

const pressTimes=[[1.11, 0], [1.38, 1], [1.57, 2], [1.91, 1], [2.11, 0], [2.32, 2], [2.58, 1], [2.78, 0], [3.01, 1], [3.32, 2]],fillTimes=[1.11,1.57,2.11,2.58,3.32];

const neon='#62ffe2',inkBlue='#20283c',skyBlue='#32d5ff';
function boxPower(x,y,w,h,r,f,b,l=1){
 c.beginPath();c.roundRect(x,y,w,h,r);paint(f,b,l)
}
function zapMark(x,y,s,color=gold,line=black){
 at(x,y,0,s,s,()=>{
 poly([-2,-22,14,-22,3,-4,15,-5,-12,25,-5,5,-16,6],color,line,3.5);
 poly([0,-19,8,-19,-2,-3,-10,1],paper)
 })
}
function chargeAura(x,y,r,strength,full=false){
 if(r<=0||strength<=0)return;
 alpha(strength,()=>{
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,full?'#9fffaee8':'#8bfffdda');g.addColorStop(.48,full?'#18ff9691':'#00d8ff76');g.addColorStop(1,'#00beff00');oval(x,y,r,r,g)
 })
}
function readTouches(t){
 let depth=0,which=0,keyX=0,stroke=0,boost=0,last=-1;
 for(const [when,index] of pressTimes){
 const d=t-when;
 keyX=mix(keyX,index,ease(-.151,-.028,d));
 const v=band(d,-.084,0,.024,.12);
 if(v>depth){depth=v;which=index}
 if(d>=0){last=index;stroke=d}
 }
 let level=0;
 for(const q of fillTimes){
 const d=t-q-.192;
 level+=ease(0,.134,d);
 boost=max(boost,band(d,-.03,.052,.085,.27))
 }
 return {depth,which,keyX,last,stroke,level,boost,full:band(t,3.52,3.69,4.12,4.52)}
}
function controller(t,k){
 // The display faces up and left. Only the rim and the rear casing are visible.
 poly([-19,10,-11,-1,17,-8,28,-6,27,14,17,31,1,36,-15,28],paper,black,3.4);
 poly([-15,21,16,14,24,7,19,23,7,32,-8,30],'#edb982');
 poly([-22,-25,-18,-31,11,-39,20,-36,24,-31,24,18,20,24,-5,32,-17,30,-22,25],'#303148',black,4.2);
 poly([-21,-24,-17,-29,-10,-26,-10,26,-15,29,-21,24],'#656c87',black,2.3);
 poly([-17,-30,11,-37,19,-35,-9,-26],'#a9b2c5');
 poly([-9,-26,19,-34,23,-31,23,18,19,23,-6,30,-10,26],'#49506b',black,2.5);
 poly([-8,-24,18,-31,20,-30,-3,-21,-7,16],'#8993ab');
 poly([21,-27,21,17,17,21,-6,28,-7,23,14,16],'#33354e');
 for(let i=0;i<3;i++)poly([-1+6*i,-18-1.7*i,1+6*i,-14-1.7*i],null,black,2.6);
 poly([-4,6,5,-10,14,-13,8,-3,15,-5,0,15,4,4],gold,black,2);
 poly([6,-9,11,-10,2,1],'#fff9ca');
 for(const [x,y] of [[-4,22],[17,-27]])oval(x,y,1.7,1.7,'#272435');
 poly([-21,-20,-21,18],null,'#1d2236',3);
 alpha(.44+.53*k.depth,()=>poly([-21,-19,-21,15],null,neon,1.9));
 // Fingers curl over the far edge, leaving the charge port free.
 for(let j=0;j<3;j++)at(22-j*1.5,-7+j*10,-17,1,1,()=>{
 boxPower(-7,-4.5,15,10,4,paper,black,2.6);poly([-4,2,5,.2,4,4,-4,4],'#eab47c')
 });
 poly([0,31,17,26,21,33,3,38],paper,black,3);
 poly([4,32,16,33,8,35,13,29],null,black,1.4);
}
function typingHand(angle,depth){
 at(0,0,angle,1,1,()=>{
 poly([-8,-10,5,-16,25,-13,30,-4,25,13,11,20,-8,14],paper,black,3.6);
 poly([-3,5,9,12,25,7,22,14,10,17,0,13],'#eab17d');
 c.beginPath();c.moveTo(4,-13);c.lineTo(17,-20);c.quadraticCurveTo(22,-22,26,-17);
 c.lineTo(44,-6);c.quadraticCurveTo(52,-1,45,4);c.quadraticCurveTo(42,6,37,3);c.lineTo(21,-5);c.lineTo(16,-2);paint(paper,black,3.2);
 poly([24,-9,39,1,45,1,43,3,37,1,22,-6],'#edbd88');
 boxPower(11,-3,18,10,5,paper,black,2.9);boxPower(8,6,16,9,4,paper,black,2.7);
 poly([-11,-9,1,-12,6,16,-7,17],paper,black,3.3);
 poly([-7,-4,1,10,-6,8,1,-7],null,black,1.55)
 })
}
function powerPose(t,k){
 const [hx,hy,pitch,look,px,py,angle,rx,ry,ra,ex,ey]=key(t,[
 [0,167,208,18,0,272,137,34,171,185,64,110,176],
 [.11,167,209,17,2,253,161,31,165,191,59,102,181],
 [.29,158,218,12,13,175,213,53,130,183,52,99,183],
 [.42,161,210,12,18,219,186,27,137,175,55,98,186],
 [.59,163,201,10,17,274,143,-11,166,167,65,106,193],
 [.76,164,206,12,21,279,156,-7,186,157,73,115,200],
 [.96,165,208,14,24,276,161,-6,199,151,74,143,206],
 [1.63,163,205,12,20,272,157,-4,198,153,75,142,199],
 [2.24,165,210,14,24,279,163,-9,196,158,71,151,204],
 [2.82,164,207,11,19,274,154,-6,193,154,73,137,206],
 [3.22,161,200,8,17,276,149,-11,196,146,66,144,199],
 [3.39,167,214,16,27,278,168,-5,193,157,81,145,205],
 [3.62,165,196,7,4,282,146,-9,166,178,64,103,177],
 [3.87,163,202,6,-4,279,150,-8,158,194,58,102,181],
 [4.17,164,203,9,1,277,154,-7,163,193,62,103,182],
 [4.48,166,209,12,14,232,183,19,141,184,54,96,177],
 [4.70,160,216,10,11,177,217,53,138,179,61,93,183],
 [4.94,166,202,17,-2,267,145,37,172,182,65,109,170],
 [5.13,167,210,19,1,274,139,34,170,187,63,111,178],
 [5.4,167,208,18,0,272,137,34,171,185,64,110,176]]);
 const hit=k.depth,typing=band(t,.65,.96,3.39,3.66),pad=band(t,.27,.48,4.45,4.74);
 const X=px+8*pad,Y=py+3.4*hit,A=(angle+33*band(t,.36,.62,4.28,4.57)+1.65*hit)*R;
 function onPad(x,y){return [X+cos(A)*x-sin(A)*y,Y+sin(A)*x+cos(A)*y]}
 const [lx,ly]=onPad(10*pad,31*pad),[tapX,tapY]=onPad(-24+3*hit,-13+12*k.keyX);
 const fingerAngle=(-24+5*hit+7*k.keyX)*R;
 const wrist=[mix(rx,tapX-43*cos(fingerAngle)-(1-hit)*11,typing),mix(ry,tapY-43*sin(fingerAngle)-(1-hit)*(4+2*sin(13*t)),typing)];
 const bust=[hx+sin(pitch*R)*66,hy-cos(pitch*R)*66+1.9*hit],neck=[bust[0]+4,bust[1]-12];
 const head=[neck[0]+18,neck[1]-48],l=[bust[0]+15,bust[1]+1],r=[bust[0]-13,bust[1]+4];
 const el=chain(l,[lx,ly],56,55,1),solve=chain(r,wrist,57,55,1);
 const er=[mix(ex,solve[0],typing),mix(ey,solve[1],typing)];
 leg([hx+6,hy-2],[223,309],0,true,0);leg([hx-6,hy],[79,307],0,false,0);
 limb(hx,hy,...bust,13,16);limb(...l,...r,10,10);limb(...bust,...neck,13,10);
 limb(...l,...el,9.4,8.5);limb(...el,lx,ly,8.5,9.3);
 if(pad<.12)pic('fist',px,py,angle,.97);
 at(neck[0]-22,neck[1]-1,0,1,1,()=>cloth(t,'assist'));
 at(...head,look+1.7*hit,1,1,()=>{
 pic('head');
 const gaze=band(t,.24,.58,3.39,3.69)+band(t,4.25,4.53,4.72,4.92);
 at(-2*gaze+typing*(k.keyX-1)*2,3.7*gaze,0,1,1,()=>{
 if(k.full>0)smirk(t,.57*k.full);
 else eyes(t<3.96?0:t-.37,'idle',0)
 })
 });
 limb(...r,...er,10,9);limb(...er,...wrist,9,11);
 if(typing<.19)pic('fist',...wrist,ra,1.03);
 else at(...wrist,0,.68+.32*typing,.84+.16*typing,()=>typingHand(fingerAngle/R,hit));
 if(hit>.025)alpha(hit,()=>{
 chargeAura(tapX-3,tapY-2,22,.84);mark(tapX-4,tapY-3,6,'#fbfff9');
 poly([tapX-12,tapY-10,tapX-16,tapY-15],null,neon,2.4)
 });
 if(pad>.005)at(X,Y,A/R,.16+.84*pad,.16+.84*pad,()=>controller(t,k));
 const [portX,portY]=onPad(20,-33);
 return [75+1.14*portX,124+1.14*portY]
}



function gauge(t,k){
 const appear=key(t,[[0,0],[.56,0],[.76,1.13],[.9,1],[3.48,1],[3.64,1.14],[3.79,1.06],[4.12,1.06],[4.23,1.12],[4.48,0],[5.4,0]])[0];
 if(appear<.01)return;
 const bx=562,by=244+4*sin(4*t)-8*k.full,scale=appear+.047*k.boost;
 const n=k.level,frame=n<.03?'#ff6442':n<2?'#ffb923':n<4?skyBlue:neon;
 at(bx,by,-6+2*sin(3*t),scale,scale,()=>{
 chargeAura(0,0,131, .22+.12*n+.23*k.boost,n>4.6);
 if(k.boost)alpha(k.boost,()=>boxPower(-60,-93,120,187,21,null,paper,3.4));
 boxPower(-20,-93,40,22,6,paper,black,5);
 boxPower(-16,-89,32,12,2,frame);
 boxPower(-48,-77,99,163,13,black,black,4);
 boxPower(-51,-82,99,163,13,paper,black,5);
 boxPower(-43,-74,83,147,8,inkBlue,black,3.4);
 for(let i=0;i<5;i++){
 const y=42-i*27.5,q=cap(n-i);
 boxPower(-37,y,71,22.5,3,'#41445b');
 if(q>0){
 c.save();c.beginPath();c.rect(-39,y+22.5*(1-q),77,25*q);c.clip();
 boxPower(-37,y,71,22.5,3,frame);
 poly([-36,y+19,-18,y+1,3,y+1,-17,y+22,-36,y+22],'#ffffff42');
 poly([-33,y+3,29,y+3],null,'#f6fff5',1.8);
 poly([-35,y+18,31,y+18,31,y+21,-35,y+21],'#18645b68');
 c.restore()
 }
 }
 if(n<.35)alpha((1-n/.35)*(.6+.38*cos(19*t)),()=>boxPower(-37,60,71,4,2,'#ff4633'));
 at(-3,1,0,1,1,()=>{
 zapMark(0,0,1.51,k.full?'#ffde24':n<.2?'#ff7958':gold);
 });
 if(k.full){
 alpha(k.full,()=>{
 mark(-48,-76,12+3*cos(15*t));mark(47,61,8);mark(70,-46,5,gold);
 for(let j=0;j<3;j++)at(55,-70,22+j*28,1,1,()=>poly([-2,-10,0,-30,7,-27,2,-10],gold,black,2));
 });
 }
 });
}
function powerMotes(t,k,front){
 const entry=band(t,1.02,1.49,3.97,4.69);
 if(!entry)return;
 const amp=.38+.095*k.level+.17*k.full;
 for(let j=0;j<56;j++){
 const a=rnd(j+107)*TAU,side=sin(a);
 if((side>0)!==front)continue;
 const speed=.66+rnd(300+j)*.58;
 const life=fract(t*speed+rnd(j+73)),dist=124+80*rnd(j+93);
 const x=301+cos(a+.13*sin(5*life))*dist+13*sin(6*life+j),y=501-life*(238+139*rnd(53+j))+22*side;
 if(front&&y<334&&x>216&&x<449)continue;
 const v=entry*sin(life*PI)*amp*1.27;
 if(v<.05)continue;
 alpha(v*(front?1:.91),()=>{
 const r=(.7+.4*rnd(j+9))*(.55+.45*v);
 at(x,y,0,r,r,()=>{
 chargeAura(0,0,20,.73,true);
 if(j%6===0)zapMark(0,0,.46,gold,'#674111');
 else if(j%3===0){poly([-8,-2,-2,-2,-2,-8,2,-8,2,-2,8,-2,8,2,2,2,2,8,-2,8,-2,2,-8,2],neon,'#154756',1.5)}
 else if(j%2===0)mark(0,0,5.6,paper);
 else{poly([0,22,0,-4],null,'#91ffea',1.8);boxPower(-3,-7,6,7,1,paper)}
 })
 })
 }
 const wave=band(t,1.1,1.72,3.93,4.52)*amp;
 alpha(wave,()=>{
 for(let j=0;j<3;j++){
 const a=t*2.2+j*TAU/3;
 c.beginPath();c.ellipse(279,494,161+7*j,17+j*4,0,front?0:PI,front?PI:TAU);
 paint(null,j===1?'#befff0':'#53eedd95',j===1?2.4:1.2);
 for(let h=0;h<4;h++){
 const u=a+h*1.57;
 if((sin(u)>0)===front)mark(279+(161+7*j)*cos(u),494+(17+4*j)*sin(u),3+1.7*sin(7*t+h),j?paper:gold)
 }
 }
 });
 if(front)return;
 for(let j=0;j<12;j++){
 const v=fract(t*1.1+rnd(j+11)),x=281+cos(j*2.18)*184;
 const y=489-v*197;
 alpha(sin(PI*v)*wave*.43,()=>{
 const w=5+15*rnd(j+37);poly([x-w,495,x,y,x+w,495],'#7dffeb')
 })
 }
}
function sendCharge(t,k,src){
 for(const [when,index] of pressTimes){
 const u=(t-when)/.215;if(u<0||u>1.1)continue;
 const thick=fillTimes.includes(when);
 const point=a=>[mix(src[0],523,a),mix(src[1],250,a)-sin(PI*a)*(24+14*index)];
 const path=[];
 for(let j=0;j<12;j++){const q=cap(u*(1-j/11));let [x,y]=point(q);path.push(x,y+(j%3===0?3:-1)*sin(PI*q))}
 alpha(sin(PI*u/1.1),()=>{
 poly(path,null,'#117283',thick?6:3);
 poly(path,null,neon,thick?4:2);
 const [x,y]=point(cap(u));chargeAura(x,y,18,1);mark(x,y,thick?9:5,paper)
 })
 }
}
function fullPulse(t){
 const d=t-3.51;
 if(d<=0||d>.96)return;
 const u=d/.96,f=1-ease(.24,.96,d);
 alpha(f,()=>{
 const r=64+171*(1-(1-u)**3);
 oval(290,479,r,r*.146,null,neon,3.6*(1-u));
 for(let i=0;i<17;i++){
 const a=i*TAU/17,r=(128+37*rnd(i+92))*(.74+u*.85);
 const x=293+r*cos(a),y=319+r*sin(a)*1.08;
 const m=sin(PI*cap(u*1.48));
 if(m<.01)continue;
 if(i%4===0)zapMark(x,y,.62*m,gold,inkBlue);else mark(x,y,(6+5*rnd(i))*m,i%3?paper:neon)
 }
 })
}
function powerShow(t){
 HUD.style.opacity=1;HUD.style.filter='none';
 if(t<=0||t>=5.4){tableau(0,'idle');return}
 const k=readTouches(t),close=band(t,.14,.85,3.37,4.93),w=1+.173*close-.034*k.full;
 const clock=t*6/5.4;
 view();
 c.lineJoin=c.lineCap='round';c.save();c.translate(164,299);c.scale(w,w);c.translate(-164,-299);ground();
 shadow(257,500,143,.95);enemyFrame(target,clock);
 alpha(.26*close+.16*band(t,1.08,2.98,3.67,4.34),()=>{c.fillStyle='#0c203f';c.fillRect(-4000,-1100,9200,3000)});
 chargeAura(285,359,235,close*(.08*k.level+.2*k.full),true);
 powerMotes(t,k,false);fullPulse(t);
 let src;at(75,124,0,1.14,1.14,()=>{src=powerPose(t,k)});
 powerMotes(t,k,true);sendCharge(t,k,src);gauge(t,k);
 c.restore()
}



// 基米 · 身体和头部独立转向。四爪分别落地，尾巴沿脊柱的延长线摆动。
const ginger='#ffab2d',toast='#dd621d',stripe='#6d321f',milk='#fff6d9',peach='#ff8276';
function inkPath(d,f,b=black,w=3.5){
 const path=new Path2D(d);
 if(f){c.fillStyle=f;c.fill(path)}
 if(b){c.strokeStyle=b;c.lineWidth=w;c.stroke(path)}
}
function kittenHead(t,hiss,love,face,attack){
 // Ears flatten outwards as the back arches.
 for(const side of [-1,1])at(side*31,-20,side*(hiss*43+love*(8+6*sin(t*13))),side,1,()=>{
  inkPath('M-26 -9 Q-11 -20 12 -38 Q19 -44 18 -31 L15 12Z',ginger);
  inkPath('M-11 -13 L12 -31 9 -5Z','#f37765',null)
 });
 inkPath('M-44 -20 Q-33 -39 -3 -37 Q33 -39 44 -17 Q51 -4 46 8 L54 5 49 17 54 18 Q44 41 -2 41 Q-44 40 -54 18 L-47 18 -54 6 -47 9 Q-51 -5 -44 -20Z',ginger);
 inkPath('M-45 23 Q-14 38 14 28 Q39 25 46 14 L41 25 Q21 45 -17 37Z','#f17d27',null);
 inkPath('M-20 -33 L-11 -20 -11 -35 -5 -36 1 -16 6 -35 15 -34 12 -22 23 -32 Q4 -38 -20 -33 M-48 -10 L-32 -1 -47 -2 M-48 5 L-35 12 -43 14 M47 -11 L34 -5 47 -4 M48 4 L34 11 45 13',stripe,null);
 inkPath('M-38 -21Q-29 -31 -22 -31L-29 -22Z','#ffdd69',null);
 at(7*face,0,0,1,1,()=>{
 inkPath('M-47 22 Q-23 -7 0 6 Q24 -5 39 18 Q28 39 0 39 Q-30 39 -47 22',milk,null);
 for(const side of [-1,1])at(18*side,0,0,side,1,()=>{
  const blink=max(love,band(t,1.47,1.51,1.55,1.62));
  if(blink<.99)at(0,0,-hiss*13,1,1-blink,()=>{
   oval(0,0,6,8.3,black);oval(-1.8,-3,2.2,2.2,paper);
  });
  alpha(blink,()=>inkPath('M-9 2 Q0 -10 9 2',null,black,4));
  alpha(max(hiss,attack*.85*band(t,2.12,2.24,3.37,3.48)),()=>inkPath('M-12 -5 L13 -17 12 -10 -11 1Z',black,null));
  inkPath('M10 14L34 10 M13 19L32 24',null,black,2.3);
  inkPath('M2 10L-1 14 M8 10L5 14',null,peach,3.2)
 });
 inkPath('M-5 7H5L0 12Z','#eb6358',black,2.4);
 if(hiss>.18){
  at(0,12,0,1,.35+.65*hiss,()=>{
   inkPath('M-14 1 Q-6 5 0 -1 Q6 5 14 1 L10 17 Q1 25 -11 17Z','#602434',black,2.7);
   inkPath('M-9 16Q0 9 9 16 Q1 23 -9 16',peach,null);
   poly([-13,3,-7,11,-5,4],paper);poly([12,3,7,11,5,4],paper)
  })
 }else inkPath('M-13 14Q-7 21 0 12Q8 21 13 14',null,black,2.9)
 })
}
function kittenTail(t,q){
 const {hiss:h,love,run,turn}=q,swish=sin(t*5+1),puff=sin(t*7)*love;
 const pts=[];
 for(let j=0;j<=22;j++){
  const u=j/22;
  let x=-43-44*sin(u*2.24)-22*u*u*(swish+.6*puff)-54*run*u-19*h*u;
  let y=-58-100*u+28*u**3+sin(u*4+t*5)*u*10+55*run*u+15*h*sin(7*u)-25*love*u;
  pts.push([x*turn,y])
 }
 function brush(a,b,color,w){
  c.beginPath();for(let i=a;i<=b;i++)c.lineTo(...pts[i]);paint(null,color,w+6*h)
 }
 brush(0,22,black,26);brush(0,22,ginger,18);
 for(const i of [6,11,16])brush(i,i+1,stripe,16);
 brush(20,22,milk,18)
}
function catPaw(x,y,a,far,claws=0){
 at(x,y,a,1,1,()=>{
  if(claws>0)for(let j=-1;j<=1;j++)at(9,j*6,15*j,claws,1,()=>inkPath('M0 -5L24 0 0 4Z',paper,black,2));
  inkPath('M-12 3 Q-12 -12 2 -12 Q17 -11 17 2 Q16 10 9 10 L-6 10 Q-13 10 -12 3Z',far?'#ffd099':milk,black,3.2);
  inkPath('M5 9L5 4 M11 8L10 4',null,stripe,1.7)
 })
}
function catLimb(from,via,to,far,claws=0,angle=0){
 function pipe(w,color){
  c.beginPath();c.moveTo(...from);c.lineTo(...via);c.lineTo(...to);paint(null,color,w)
 }
 pipe(25,black);pipe(18,far?'#d96623':ginger);
 catPaw(...to,angle,far,claws)
}
function kitten(t,q){
 const {x,y,phase,run,walk,hiss:h,love,turn,fly,reach,arm,headY,headTilt,bodyTilt,squash}=q;
 const side=turn<0?-1:1,profile=abs(turn),stretch=1+.13*run*cos(phase*TAU)-.12*h;
 const bob=walk*2.8*sin(phase*TAU*2)+run*8*sin(phase*TAU);
 const hip=-52-bob+12*squash-9*h,shoulder=hip-4-7*fly;
 at(x,y,bodyTilt,1,1,()=>{
 kittenTail(t,q);
 function legPair(far){
  for(const front of [false,true]){
   const u=fract(phase+(far?.5:0)+(front?.25:0)),a=TAU*u;
   const gait=walk+run,off=(front?1:-1),base=off*36*turn*stretch+(far?-1:1)*(7+13*(1-profile));
   let dx=gait*(run?43:22)*cos(a),dy=-max(0,-sin(a))*(walk*15+run*31);
   let px=base+side*(dx+off*(h*9+fly*17)),py=-10+dy-fly*(front?45:22);
   let root=[base,front?shoulder:hip];
   if(front&&arm&&far===arm.far){
    px=mix(px,arm.x,reach);py=mix(py,arm.y,reach)
   }else if(front&&fly>0){px-=side*12*fly;py-=17*fly}
   const bend=(front?-1:1)*side,dist=hypot(px-root[0],py-root[1]);
   const joint=[mix(root[0],px,.51)+bend*max(2,19-dist*.21),mix(root[1],py,.51)+abs(dx)*.13];
   if(front&&arm&&far===arm.far&&reach>.25){
    // The shoulder pivots behind the head. Keep the moving paw legible against the face.
    const tip=[px,py],heading=arm.angle;
    catLimb(root,joint,tip,far,reach,heading);
    q.fore=()=>catPaw(...tip,heading,far,reach)
   }else catLimb(root,joint,[px,py],far,0,front?-8:0)
  }
 }
 legPair(true);
 at(0,hip,0,side*(.59+.41*profile)*stretch,1,()=>{
  const arch=34*h;
  inkPath('M-56 0 Q-58 '+(-30-arch)+' 0 '+(-33-arch)+' Q42 '+(-35-arch)+' 55 -9 Q65 28 5 27 Q-56 33 -56 0Z',ginger,black,4);
  inkPath('M-45 12Q-8 28 44 0L46 12Q21 30 -22 24Z',milk,null);
  for(let i=0;i<3;i++)at(-33+i*19,-26-arch+(i?0:6),-13+i*9,1,1,()=>poly([-6,0,1,20,6,-2],stripe));
  if(h>.01)at(0,-26-arch,0,1,h,()=>inkPath('M-43 9L-50 -3 -31 0 -36 -13 -17 -5 -20 -19 0 -8 11 -19 18 -5 34 -10 32 0 40 1',ginger,black,3.2))
 });
 legPair(false);
 at(43*turn,headY,headTilt,side*.96,.96,()=>{
  inkPath('M-37 17Q0 40 33 18L31 38Q-5 57 -40 34Z','#e63f25',black,3);
  oval(5,43,9,9,gold,black,3);poly([-1,44,10,44],null,black,2);
  kittenHead(t,h,love,profile,q.arm!==undefined?1:0)
 });if(q.fore)q.fore()
 })
}

// 时间统一用秒。爪击的落点同时驱动挥爪、怪物后仰、墨痕、音轨与跳字。
const scratches=[2.38,2.72,3.15];
function commandHero(t){
 const u=band(t,.05,.36,3.47,4.35),throwArm=band(t,.31,.52,3.4,4.16);
 const p=rest(t*6/4.64),s=key(t,[[0,167,208,18,0,272,137,171,185,110,176],[.30,156,220,5,-8,194,105,139,204,97,185],[.5,174,215,29,-6,332,147,148,211,111,171],[.65,172,212,26,-4,325,150,152,204,108,176],[1.8,170,210,25,6,323,160,158,201,110,176],[2.32,169,210,23,0,320,149,163,196,107,179],[3.35,170,210,25,-2,321,154,159,199,107,179],[3.86,168,214,15,4,275,210,154,192,100,184],[4.35,167,208,18,0,272,137,171,185,110,176]]);
 let [hx,hy,pitch,look,lx,ly,rx,ry,ex,ey]=s;
 const nod=band(t,1.34,1.61,2.13,2.28);look+=nod*3;ly+=nod*6;
 const r=1-u;hx+=(p[1]-167)*r;hy+=(p[2]-208)*r;pitch+=(p[3]-18)*r;look+=p[4]*r;
 const bx=hx+66*sin(pitch*R),by=hy-66*cos(pitch*R),l=[bx+15,by+1],el=chain(l,[lx,ly],55,55,1);
 leg([hx+6,hy-2],[223,309],0,true,0);leg([hx-6,hy],[79,307],0,false,0);
 limb(hx,hy,bx,by,13,16);limb(bx+15,by+1,bx-13,by+4,10,10);
 limb(...l,...el,9.4,8.5);limb(...el,lx,ly,8.5,9.3);
 const open=band(t,.32,.46,3.55,3.85);
 if(!open)pic('fist',lx,ly,34+45*band(t,3.57,3.87,3.95,4.34),.98);
 else at(lx,ly,-35*(1-throwArm)+look*.7,1,1,()=>{
  inkPath('M-8 -9 L4 -18 Q12 -22 24 -19 L'+(23+34*open)+' -18 q13 5 0 12 L28 -5 Q32 2 26 6 Q27 13 20 13 Q15 21 3 16 L-9 10Z',paper,black,4);
  inkPath('M-6 4L18 8 23 5 19 12 10 16 1 12Z','#f5b96f',null);
  inkPath('M28 -5L13 -5Q9 0 15 3L27 4M13 3Q10 9 18 11M1 -10Q15 -20 21 -12L13 -6',null,black,2.6);
  alpha(band(t,.42,.5,.59,.83),()=>{for(let i=-1;i<=1;i++)at(75,-12,32*i,1,1,()=>poly([3,0,25,-5,29,2],gold,black,2.4))})
 });
 at(bx-18,by-13,-6*throwArm,1,1,()=>cloth(t*6/4.64,'idle'));
 at(bx+22,by-60,look,1,1,()=>{pic('head');eyes(t*6/4.64,'idle',.75*throwArm)});
 limb(bx-13,by+4,ex,ey,10,9);limb(ex,ey,rx,ry,9,11);pic('fist',rx,ry,64+24*u,1.03)
}
function petHero(t,q,clock){
 const f=band(t,.22,.95,3.95,4.84),spin=cos(f*PI),face=cos(PI*band(t,.12,.72,4.02,4.72)),bend=band(t,.81,1.66,3.47,4.16),touch=band(t,1.33,1.72,3.35,3.7);
 const hx=167+114*f+4*bend,hy=208-17*sin(f*PI)+37*bend-8*f+2*sin(6*t)*bend;
 const pitch=18-23*f-31*bend,bx=hx+66*sin(pitch*R),by=hy-66*cos(pitch*R),neck=[bx+4*spin,by-12];
 const l=[bx+15*spin,by+1],r=[bx-13*spin,by+4];
 const ax=79+150*band(t,.28,.74,4.21,4.71),cx=223+113*band(t,.59,1.08,3.85,4.4);
 function foot(x,far,a){
  const hip=[hx+(far?6:-6)*spin,hy],y=(far?309:307)-23*sin(a*PI);
  const k0=chain(hip,[x,y],66,66,-1),k1=chain(hip,[x,y],66,66,1);
  const knee=[mix(k0[0],k1[0],a)+(far?16:0)*bend,mix(k0[1],k1[1],a)-(far?23:0)*bend];
  limb(...hip,...knee,12,9.7);limb(...knee,x,y,9.7,11);
  const dir=cos(a*PI);
  if(abs(dir)>.26)at(x,y,-8*sin(a*PI),Math.sign(dir)*(.5+.5*abs(dir)),1,()=>pic(far?'footB':'footA'));
  else at(x,y,0,1,1,()=>{oval(0,3,17,13,'#34334b',black,4);poly([-16,7,16,7,15,15,-15,15],paper,black,3)})
 }
 foot(cx,true,band(t,.59,1.08,3.85,4.4));foot(ax,false,band(t,.28,.74,4.21,4.71));
 const stroke=sin((t-1.76)*TAU/.63);
 const tx=(q.x+43+stroke*15-75)/1.14,ty=(q.y+q.headY-39-124)/1.14;
 const lx=mix(mix(272,bx-54-25*bend,f),tx,touch),ly=mix(mix(137,by+78-47*bend,f),ty,touch);
 const rx=mix(171,hx+23-78*bend,f),ry=mix(185,by+96-53*bend,f);
 const elbow=chain(l,[lx,ly],55,55,1),er=chain(r,[rx,ry],55,55,1);
 function front(){
  limb(...l,...elbow,9.4,8.5);limb(...elbow,lx,ly,8.5,9.3);
  if(touch<.14)pic('fist',lx,ly,34+130*f,.97);
  else at(lx,ly,stroke*8-5,1,.82,()=>{
   inkPath('M10 -9 Q-1 -21 -21 -13 Q-28 -12 -26 -7 Q-34 -3 -29 3 Q-31 10 -21 10 L0 7 12 6Z',paper,black,3.8);
   inkPath('M-29 3L-15 1M-26 -7L-14 -8M-5 6Q-15 14 -22 10',null,black,2.4)
  })
 }
 function rear(){
  let x=mix(110,er[0],f),y=mix(176,er[1],f);
  limb(...r,x,y,10,9);limb(x,y,rx,ry,9,11);pic('fist',rx,ry,64+82*f,1.01)
 }
 if(spin<0)rear();else front();
 limb(hx,hy,bx,by,13,16);limb(...l,...r,10,10);limb(bx,by,...neck,13,10);
 const scarfX=neck[0]-22*spin;
 walkingScarf(1.48+.9*f,clock,scarfX,neck[1]-1);
 at(scarfX,neck[1]-1,0,spin<0?-1:1,1,()=>pic('knot'));
 at(neck[0]+18*face,neck[1]-48,-f*(21+11*bend)+3*stroke*touch,1,1,()=>{
  pic('backHead');c.save();c.beginPath();c.arc(0,0,48,0,TAU);c.clip();
  const sign=face<0?-1:1;
  at(sign*(1-abs(face))*48,0,0,sign,1,()=>{
   alpha(ease(.14,.67,abs(face)),()=>{
    pic('cheekMarks');if(f<.6)eyes(clock,'idle',0);
    else{
     for(let x of [8,35]){
      inkPath('M'+(x-8)+' -3q8 -5 14 -2',null,black,3.3);
      at(x,11,0,1,1,()=>{oval(0,0,4,7*(1-touch),black);alpha(touch,()=>inkPath('M-8 1Q-2 -7 6 0',null,black,3.5))})
     }
     inkPath('M10 26Q20 35 30 25',null,black,3.6);
     alpha(touch,()=>inkPath('M-10 16L-13 21M-4 16L-7 21',null,peach,3))
    }
   })
  });c.restore()
 });
 if(spin<0)front();else rear()
}
function petScene(t){
 const clock=t*6/5.2,turn=cos(PI*ease(3.58,4.02,t)),love=band(t,1.44,1.78,3.4,3.72),arrive=ease(0,1.42,t),leave=ease(3.87,5.19,t);
 const x=-148-extra+(310+extra)*(arrive-leave),walk=band(t,0,.22,1.12,1.44)+band(t,3.82,4.09,5.01,5.2),phase=(arrive+leave)*3.48;
 const q={x,y:499,headY:-79+walk*3*sin(phase*TAU*2)-love*(10+4*cos((t-1.76)*TAU/.63)),headTilt:-11*love+sin(12*t)*love*5,turn,walk,phase,love,run:0,hiss:0,fly:0,bodyTilt:0,squash:0};
 const zoom=1+.225*band(t,.32,1.52,3.59,4.98);
 view();c.lineJoin=c.lineCap='round';c.save();c.translate(122,411);c.scale(zoom,zoom);c.translate(-122,-411);
 ground();enemyFrame(target,clock);
 shadow(258+134*band(t,.22,.95,3.95,4.84),500,137,.92);
 shadow(x,501,78,.75);kitten(t,q);
 at(75,124,0,1.14,1.14,()=>petHero(t,q,clock));
 for(let i=0;i<9;i++){
  const u=(t-1.71-i*.203)/.88;if(u<0||u>=1)continue;
  let s=(.65+.47*rnd(i+42))*min(1.14,6*u)*(1-ease(.63,1,u));
  at(x+9+35*sin(i*2.4)+15*sin(u*4+i),393-45*rnd(i+5)-u*88,17*sin(5*u+i),s,s,()=>{
   inkPath('M0 14C-35 -6 -11 -25 0 -11C11 -25 35 -6 0 14Z',i%3?'#ff4870':'#ff8eaa','#622039',2.6);
   inkPath('M-12 -6Q-10 -12 -6 -10',null,paper,3);mark(19,-13,4,paper)
  })
 }
 c.restore()
}

function clawInk(t,cx,cy){
 scratches.forEach((stamp,i)=>{
  const dt=t-stamp;if(dt<0||t>4.38)return;
  const angle=[38,-41,32][i],dx=[-30,32,0][i],dy=[6,18,38][i],L=[56,54,72][i];
  const show=ease(0,.081,dt),spark=1-ease(.025,.19,dt);
  alpha((1-ease(4.04+.055*i,4.31+.035*i,t))*((i===2?.94:.74)+.16*spark),()=>at(cx+dx,cy+dy,angle,1,1,()=>{
   alpha(spark,()=>{
    for(let n=0;n<9;n++)at(0,0,n*40+i*18,1,1,()=>{
     const r=57+43*(1-spark)+rnd(n)*26;
     poly([r-33,-3,r+33,-9,r+6,3],n%3?paper:gold,black,1.8)
    })
   });
   for(let j=-1;j<=1;j++)at(j*17,0,-j*3,1,1-abs(j)*.18,()=>{
    const h=L*(show*2-1),w=5+spark*5;
    const ink='M-4 '+(-L)+' Q'+(-w-6)+' '+((h-L)/2)+' -2 '+h+' Q'+(w+6)+' '+(h*.36)+' -4 '+(-L)+'Z';
    inkPath(ink,'#ff5925','#51142a',4.8);
    inkPath(ink,'#bc2835','#ffb82f',1.7);
    inkPath('M-4 '+(-L+5)+' Q3 '+((h-L)/2)+' -2 '+(h-7)+' Q-4 0 -4 '+(-L+5)+'Z',paper,null);
    alpha(spark,()=>mark(-3,h,10+4*abs(j),paper))
   })
  }))
 })
}
function huntScene(t){
 const clock=t*6/4.64,phase=4.14*cap((t-.48)/1.18),run=band(t,.48,.62,1.42,1.68),hiss=band(t,1.51,1.77,2.03,2.22);
 const fly=band(t,2.11,2.34,3.21,3.53),leap=cap((t-3.65)/.61),charge=band(t,1.94,2.1,2.13,2.23)+band(t,3.46,3.59,3.65,3.76);
 let knock=0,stun=0,shake=0;
 for(let i=0;i<3;i++){
  const dt=t-scratches[i],v=band(dt,-.01,.07,.09,.29);
  knock+=v*(i===2?37:20);stun+=band(dt,-.01,.01,.11,.32);
  shake+=v*4*cos(dt*110)
 }
 const camera=band(t,1.32,2.22,3.39,4.15),zoom=1+.112*camera;
 view();c.lineJoin=c.lineCap='round';c.save();
 c.translate(829+shake,355+shake*.53);c.scale(zoom,zoom);c.translate(-829,-355);
 ground();shadow(259,500,143,.95);enemyFrame(target,clock,knock,stun);
 at(75,124,0,1.14,1.14,()=>commandHero(t));
 const centerX=(hitArea.x-829-shake)/zoom+829,centerY=(hitArea.y-355-shake*.53)/zoom+355;
 const x0=key(t,[[0,-153-extra],[.48,-153-extra],[.67,-68-extra*.75],[1.1,308],[1.45,596],[1.61,675],[1.74,665],[2.08,655],[2.37,767],[2.53,720],[2.72,776],[2.93,721],[3.15,785],[3.34,759],[3.58,735],[3.65,743],[3.87,923],[4.25,1346+extra]])[0];
 const airY=key(t,[[2.1,0],[2.31,-30],[2.38,-9],[2.52,42],[2.65,-15],[2.72,-5],[2.91,59],[3.08,-48],[3.15,-15],[3.34,35],[3.52,0]])[0];
 const y=499-fly*(499-(centerY+65+airY))-4*leap*(1-leap)*214-80*leap-run*13*max(0,-sin(phase*TAU));
 let arm=null,reach=0,tilt=0;
 scratches.forEach((s,i)=>{
  const dt=t-s;if(dt<-.14||dt>.189)return;
  const k=ease(-.054,.079,dt),wind=band(dt,-.14,-.075,-.05,.012),r=band(dt,-.104,-.014,.067,.189);
  const dir=i===1?1:-1;
  arm={far:i===1,x:127+dir*(k-.5)*62-32*wind,y:-125+112*k-10*wind,angle:-34+63*k};
  reach=r;tilt=15*r*(2*k-1)
 });
 const q={x:x0,y,run,phase,walk:0,turn:1,fly:fly+sin(PI*leap),hiss,love:0,headY:-79+17*hiss+12*charge-run*6*sin(phase*TAU)-fly*8,headTilt:8*hiss-4*run-6*fly,bodyTilt:tilt-18*sin(PI*leap)-fly*6,arm,reach,squash:charge};
 if(t<4.25){
  shadow(x0,502,79-28*fly,.72-.46*fly-.5*leap);
  for(const a of [.79,.98,1.19,1.41,1.57,1.65,2.14,3.55,3.69])soleDust(t-a,a<1.6?x0-103: a>3?730:646,-1);
  alpha(run,()=>{for(let i=0;i<4;i++)poly([x0-90,437+i*16,x0-132-98*rnd(i+3),439+i*17,x0-103,442+i*16],paper,'#8f4926',1.1)});
  if(arm&&reach>.3)alpha(reach*.9,()=>at(x0,y,tilt-fly*6,1,1,()=>{
   for(let n=0;n<3;n++){
    const px=arm.x+6+n*6,py=arm.y+3*n;
    c.beginPath();c.moveTo(px,py);c.quadraticCurveTo(px+12,py-52,px+(arm.far?-43:22),py-81);paint(null,n===1?gold:paper,5-n)
   }
  }));
  kitten(t,q);
  alpha(hiss,()=>{
   for(let i=-1;i<=1;i++)at(x0+103,y-52,26*i-13,1,1,()=>{
    let r=54+sin(t*50+3*i)*11;
    poly([0,-1,r,-8,r+7,1,2,4],paper,black,2.5)
   });
   for(let j=0;j<3;j++)at(x0-38+j*28,y-139,25*j-28,1,1,()=>poly([-4,0,-7,-22,6,-23,1,0],gold,black,2.6))
  })
 }
 clawInk(t,centerX,centerY);
 c.restore()
}


// 猛击。冲刺、定帧、击飞和落地分别按绝对时间采样，支持倒拖和逐帧。
const upperHit=1.72, liftOff=1.86, starTime=2.77;
function upperPose(t){
 const [x,y]=enemies[target].hit,dx=369+(x-819)/1.14,v=(374-y)/1.14;
 const lock=[dx,166,243-v*.77,21,-13,94,303-v*.18,24,220,309,-2,206,210-v*.77,41,284,219-v,-26,14,231,249-v*.83];
 const p=key(t,[
 [0,0,...guard],[.28,0,157,220,12,5,79,307,0,223,309,0,257,161,39,140,158,22,-6,100,198],
 [.67,0,145,238,24,11,79,307,0,223,309,0,266,158,20,114,211,38,4,82,192],
 [1.31,0,139,245,31,7,79,307,0,223,309,0,271,179,21,101,218,35,17,76,195],
 [1.42,0,144,252,40,5,79,307,0,223,309,0,278,188,31,100,224,32,21,75,203],
 [1.521,dx*.56,166,215,61,3,66,263,44,257,256,-14,274,228,42,110,217,41,1,139,201],
 [1.62,dx-25,173,252,46,-3,61,290,39,236,309,0,258,221,56,158,272,39,4,137,224],
 [1.67,dx-8,171,257-v*.3,38,-7,78,299,34,225,309,0,230,227,50,234,286-v*.5,3,12,174,265],
 [upperHit,...lock],[liftOff,...lock],
 [1.99,dx+3,166,187-v*.52,3,-22,102,279-v*.5,37,216,294-v*.5,19,208,170-v*.6,59,289,76-v*.48,-55,24,248,142-v*.53],
 [2.14,dx+5,166,171-v*.31,-2,-24,116,257-v*.3,45,215,287-v*.3,23,215,160-v*.31,49,274,39-v*.30,-70,28,237,107-v*.31],
 [2.43,dx+4,168,223,3,-25,106,307,1,225,309,0,216,207,53,278,91,-67,5,248,157],
 [2.68,dx+2,168,209,5,-23,106,307,0,225,309,0,228,188,50,276,94,-62,-9,245,156],
 [2.94,dx,168,240,15,-19,106,307,0,225,309,0,245,200,48,255,174,-12,-6,198,213],
 [3.09,dx*.80,163,172,-6,-9,102,277,19,239,270,27,250,126,30,167,138,36,-19,110,165],
 [3.295,dx*.46,158,130,-9,-4,84,224,-6,244,197,30,249,81,22,167,109,46,-13,99,115],
 [3.53,dx*.085,161,184,10,-2,64,267,-7,228,279,22,262,125,25,164,153,59,10,102,151],
 [3.625,0,160,224,24,3,79,307,0,223,309,0,271,161,38,172,192,60,19,111,190],
 [3.71,0,161,243,33,11,79,307,0,223,309,0,273,194,42,176,213,62,16,119,213],
 [4.04,0,...guard],[5.6,0,...guard]]);
 const tremor=band(t,.69,1.35,1.4,1.48);
 p[14]+=1.65*tremor*sin(t*97);p[15]+=1.3*tremor*cos(t*91);
 if(t>4.04){
  const breathe=motion(t+.4,'idle');
  return p.map((value,i)=>mix(value,breathe[i],ease(4.04,4.38,t)))
 }
 return p
}
function coilWind(t,x,y,front){
 const power=band(t,.24,.8,1.405,1.55),s=ease(.35,1.42,t);
 alpha(power,()=>at(x,y,0,1,1,()=>{
 if(!front)glow(0,0,82+40*s,'#ffab11db');
 for(let i=0;i<14;i++){
  const u=fract(rnd(i+71)+t*.64+.66*t*t),a=TAU*rnd(i+9)+t*.62;
  if((i%3===0)!==front)continue;
  const side=[],edge=[];
  for(let j=0;j<=18;j++){
   const k=j/18,dist=u-.37*(1-k),r=17+(1-dist)**1.52*(115+73*rnd(i)),angle=a+dist*1.17;
   const b=(4.9+7*rnd(13+i))*sin(PI*k)*k*(1+s*.58);
   side.push((r+b)*cos(angle),.72*(r+b)*sin(angle));edge.unshift((r-b)*cos(angle),.72*(r-b)*sin(angle))
  }
  alpha(band(u,0,.32,.84,1),()=>poly(side.concat(edge),i%3?paper:gold,i%2?'#833720':black,1.9))
 }
 for(let i=0;i<24;i++){
  const f=fract(t*1.86+rnd(i)),a=i*2.4+t*.35,r=26+151*(1-f);
  if((i%2===0)!==front)continue;
  at(r*cos(a),r*.77*sin(a),a/R,1,1,()=>alpha(sin(f*PI),()=>poly([-6,0,6,-2,19+s*10,0,4,2],i%3?paper:gold,'#a26135',.9)))
 }
 if(!front)at(0,0,450*t,1,1,()=>{
  for(let j=0;j<3;j++)at(0,0,j*120,1,1,()=>{
   inkPath('M-105 -9 Q-95 -107 33 -58 Q-48 -75 -57 -10 L-59 -26 Q-81 -13 -75 21 Q-91 -17 -70 -43 Q-94 -30 -105 -9',paper,'#81311c',1.9);
   inkPath('M-115 -22 Q-93 -94 2 -74 Q-83 -78 -115 -22',gold,black,1.6)
  })
 });
 if(front){
  at(0,0,t*265,1,1,()=>{
   for(let i=0;i<3;i++)at(0,0,120*i,1,1,()=>inkPath('M-33 2 Q-31 -24 -6 -31 Q-26 -21 -28 -6 Z',paper,'#ce631b',1.3))
  });
  mark(16,-16,3+14*s,gold);mark(16,-16,2+9*s,'white')
 }
 }))
}
function upperBlast(t,x,y){
 const d=t-upperHit;
 if(d<0||d>.52)return;
 const u=cap((d-.12)/.4),a=1-ease(.12,1,u),b=.81+.21*ease(0,.042,d);
 alpha(a,()=>at(x,y,-13,b,b,()=>{
  if(d<.23)alpha(1-ease(.145,.23,d),()=>{
   burst(0,0,16,49,139,black,19);burst(0,0,16,44,126,orange,19);
   burst(0,0,16,35,112,gold,19);burst(0,0,12,24,79,paper,36)
  });
  for(let i=0;i<16;i++)at(0,0,i*22.5+9*rnd(i),1,1,()=>{
   const r=(52+95*u)*(.7+rnd(i+2)),len=16+41*rnd(i+40);
   poly([r,0,r+11,-4,r+len,0,r+9,4],i%3?gold:paper,black,1.65)
  })
 }));
 alpha(.93*a,()=>at(x-19,y,21,1,1,()=>{
  oval(0,0,86+92*u,31+27*u,null,'#fffde5',6*(1-u));oval(0,0,96+94*u,35+32*u,null,'#ff9a20',2*(1-u))
 }))
}
function upperStar(t){
 const d=t-starTime,x=829,y=139;
 if(d<-.06||d>.59)return;
 const u=cap(d/.59),k=band(d,-.06,.039,.07,.52);
 alpha(1-ease(.15,.59,d),()=>{
  glow(x,y,110*k,'#ffcd22ef');
  at(x,y,-12+u*59,k,k,()=>{
   mark(0,0,52,black);mark(0,0,46,gold);mark(0,0,32,'white');
   oval(0,0,21,21,'white')
  });
  for(let i=0;i<7;i++){
   const a=TAU*i/7,r=25+80*(1-(1-u)**3);
   at(x+r*cos(a),y+r*.7*sin(a),30*i,1,1,()=>mark(0,0,(i%3+2)*3*sin(PI*u),i%2?orange:black))
  }
 })
}
// 返场时赤岩拳王左右交替迈步，跳豆用短跳，夜铃狐轻浮滑行。
function mightyOpponent(t){
 const e=enemies[target],clock=t*.54;
 if(t<liftOff){enemyFrame(target,min(t,upperHit)*.54,0,t>=upperHit?1:0);return}
 if(t<starTime){
  const u=(t-liftOff)/(starTime-liftOff),q=1-(1-u)**2.20;
  const [sx,sy]=[null,[927,367],[915,252],[923,317]][target];
  const x=mix(sx,829,q)+78*sin(PI*q),y=mix(sy,139,q)-21*sin(PI*q),s=(1-u)**1.94;
  shadow(e.x+180*e.s,501,142*(1-q),.91*(1-q));
  alpha(band(u,.01,.16,.61,.92),()=>{
   for(let j=0;j<15;j++){
    const p=fract(rnd(j)+u*2.7),r=42+p*205,a=(25+125*rnd(j+30))*R;
    at(x,y,a/R,1,1,()=>poly([r,0,r+48,-3,r+105,0,r+48,2],j%3?paper:gold,'#8f572e',1))
   }
  });
  at(x,y,585*(u*.58+u*u*.42),s,s,()=>{
   c.translate(-sx,-sy);enemyFrame(target,clock,0,1,{...e,air:true})
  })
 }
 upperStar(t);
 if(t<3.69)return;
 const u=cap((t-3.69)/1.59),walk=u+.10*sin(PI*u),a=walk*TAU*3,k=1-ease(.81,1,u);
  const offset=(1-walk)*(470+extra),hop=(target===1?47:target===2?12:13)*abs(sin(a))*k;
 const x=e.x+offset+e.s*180,clk=6+t-5.6;
 shadow(x,501,(target===2?100:145)-.48*hop,(target===2?.55:.93)-.006*hop);
 pivot(x,501,(-2+sin(a)*3)*k,1,1,()=>{
  c.translate(offset,-hop);
  enemyFrame(target,clk,0,0,{...e,air:true,step:target===3?{a,k}:null})
 });
 if(target!==2)for(let i=1;i<=6;i++)soleDust((walk-i/6)*1.45,e.x+e.s*180+(1-i/6)*(470+extra)+(target===3?85*(i%2?1:-1):0),1)
}
function mightyFeet({a,k}){
 for(let side of [-1,1]){
  const h=max(0,side*sin(a))*k;
  at(-side*17*cos(a)*k,13*abs(sin(a))*k-h*24,0,1,1,()=>{
   c.beginPath();c.rect(side<0?-200:168,-100,side<0?368:400,550);c.clip();pic('rockFeet')
  })
 }
}
function mightScene(t){
 const p=upperPose(t),[x,y]=enemies[target].hit,X=75+1.14*(p[0]+p[14]),Y=124+p[15]*1.14;
 const rush=band(t,1.41,1.5,1.61,1.715),hit=band(t,1.71,1.72,1.87,2.12),air=band(t,2.945,3.29,3.3,3.625);
 view();c.lineJoin=c.lineCap='round';ground();
 alpha(.17*band(t,.4,1.4,1.44,1.56)+.14*hit,()=>{c.fillStyle='#37152b';c.fillRect(-4000,-1100,9200,3000)});
 lines(t,x,y,.54*hit);
 c.save();
 const kick=t<upperHit?0:8*(1-ease(upperHit,2,t));
 c.translate(kick*sin(118*t),kick*.68*cos(95*t));
 shadow(75+1.14*(p[0]+165),500,143-58*air,.95-.5*air);
 mightyOpponent(t);
 dust(t-1.435,186,496,1,1);dust(t-1.92,694,496,.67,1);dust(t-2.99,716,496,.76,-1);
 dust(t-3.619,182,496,.66,1);soleDust(t-3.615,331,1);
 alpha(rush,()=>{
  for(let i=0;i<21;i++){
   const a=215+i*12,b=60+120*rnd(i),d=1.14*p[0]+214+55*rnd(i+8);
   poly([b,a+7,d,a-3-rnd(i)*3,d-20,a+1],i%3?paper:gold,'#833736',1.1)
  }
  for(const dt of [.096,.05]){
   const old=upperPose(t-dt);
   alpha(.24,()=>at(75+1.14*old[0],124,0,1.14,1.14,()=>fighter(0,'idle',old)))
  }
 });
 coilWind(t,X,Y,false);
 alpha(band(t,1.65,1.72,2.05,2.3),()=>at(X,Y,0,1,1,()=>{
  const h=min(269,485-Y);
  at(0,0,0,1,h/242,()=>{
   inkPath('M-14 -8 Q-23 177 -279 225 Q-53 218 4 102 L-13 157 Q46 91 17 -14Z',gold,black,3);
   inkPath('M-4 1 Q-7 149 -205 216 Q-53 171 -22 129 L-46 164 Q24 91 9 -6Z',paper,null);
   inkPath('M-39 53 Q-68 160 -226 185 Q-85 147 -39 53',paper,'#aa4823',1.2)
  })
 }));
 if(t>=upperHit)upperBlast(t,x,y);
 at(75+1.14*p[0],124,0,1.14,1.14,()=>{
  fighter(t<1.42?t:t>4.04?t+.4:t<liftOff?min(t,upperHit):t-.14+.54*ease(3.3,4.04,t),'idle',p);
  const swell=band(t,1.55,1.71,2.13,2.39);
  if(swell)pic('fist',p[14],p[15],p[16],1.03+.34*swell)
 });
 coilWind(t,X,Y,true);
 alpha(hit,()=>{mark(X+15,Y-20,21,gold);mark(X+15,Y-20,15,'white')});
 c.restore()
}



// 双手哑铃弯举。手腕围绕肘关节转动，器械与手心共用锚点。
function dumbbell(x,y,angle,k){
 if(k<=0)return;
 at(x,y,angle,k,k,()=>{
  poly([-49,-6,49,-6,49,6,-49,6],'#aca7ac',black,3.6);
  poly([-44,-3,44,-3],null,paper,2.4);
  for(let dir of [-1,1])at(0,0,0,dir,1,()=>{
   inkPath('M25 -15 L30 -21 H39 L44 -16 V16 L39 21 H30 L25 15Z','#504b68',black,3.6);
   inkPath('M28 -14 L32 -18 H39 L41 -14 V-8 H28Z','#a59ab6',null);
   poly([28,6,42,6,42,14,37,18,31,18,28,14],'#322c47');
   inkPath('M40 -11 L44 -15 H50 L54 -11 V11 L50 15 H44 L40 11Z','#766783',black,3);
   poly([43,-9,51,-9,51,-4,43,-4],gold);
   poly([31,-14,37,-14],null,paper,2)
  })
 })
}
function pumpMuscle(a,b,side,k){
 if(k<=.001)return;
 const d=hypot(b[0]-a[0],b[1]-a[1]);
 at(...a,atan2(b[1]-a[1],b[0]-a[0])/R,d/70,side,()=>{
  c.beginPath();c.moveTo(3,-6);c.bezierCurveTo(25,-7,20,-8-29*k,42,-8-29*k);
  c.bezierCurveTo(63,-8-29*k,60,-9,70,-6);c.lineTo(66,6);c.lineTo(2,6);c.closePath();paint(black);
  alpha(k,()=>at(0,-8,0,1,k,()=>{
   inkPath('M19 2 Q38 -41 55 -15 Q44 -24 32 -5Z','#686079',null);
   inkPath('M38 -21 Q45 -26 50 -20',null,paper,2.3)
  }))
 })
}
function liftAura(t,x,y,flex){
 const power=band(t,.58,1.02,3.01,3.5);
 alpha(power,()=>{
  for(let i=0;i<6;i++){
   const u=fract(.99*t+i*.327),side=i%2?1:-1;
   upGlyph(x+side*(152+37*(i%3))+sin(PI*u)*12,451-243*u,sin(PI*u)**.64*1.07,TAU*u)
  }
  for(let i=0;i<23;i++){
   const side=i%2?1:-1,f=fract(rnd(i+9)+t*(.74+rnd(i)*.46)),r=116+98*rnd(i+3);
   const X=x+side*(r+15*sin(i+f*4)),Y=475-299*f;
   alpha(sin(PI*f),()=>at(X,Y,side*6,.55+.55*rnd(i),.55+.55*rnd(i),()=>{
    if(i===7){
     poly([-14,4,0,-10,14,4,14,14,0,1,-14,14],gold,black,2.2);
     poly([-8,4,0,-4,8,4],null,paper,2)
    }else if(i%3)mark(0,0,4+rnd(i)*6,i%2?orange:gold);
    else poly([-2,9,0,-32,3,9],paper,'#d98825',1.4)
   }))
  }
 });
 alpha(flex,()=>{
  for(let i=0;i<16;i++){
   const a=(187+i*10.8)*R,r=161+29*rnd(i),l=24+50*rnd(i+6);
   at(x,y+24,a/R,1,1,()=>poly([r,0,r+l,-6,r+l-9,0,r+l,6],i%2?gold:paper,black,1.9))
  }
 })
}
function gymScene(t){
 view();c.lineJoin=c.lineCap='round';ground();shadow(257,500,143,.95);enemyFrame(target,t*6/5.45);
 const take=band(t,.03,.34,4.68,5.34),equip=band(t,.31,.495,3.22,3.43);
 const face=band(t,.1,.72,4.67,5.36),flex=band(t,3.54,3.93,4.59,5.12);
 const bulge=key(t,[[0,0],[3.84,0],[3.993,1.22],[4.1,.94],[4.24,1],[4.58,1],[4.91,0],[5.45,0]])[0];
 const curl=(s)=>key(s,[[0,0],[.72,0],[1.04,1],[1.15,1],[1.46,0],[1.8,1],[1.9,1],[2.19,0],[2.53,1],[2.73,1],[3.05,0],[5.45,0]])[0];
 const L=curl(t),N=curl(t-.098*(1-ease(1.97,2.35,t))),effort=(L+N)*.5;
 const tuck=band(t,0,.31,.36,.69)+band(t,3.01,3.34,3.43,3.68);
 const s=key(t,[
  [0,167,208,18,0,0],[.34,166,232,27,15,8],[.68,161,214,4,6,2],
  [3,161,214,4,6,2],[3.37,167,232,24,16,7],[3.65,163,218,4,4,-9],
  [3.94,162,197,-3,-9,10],[4.13,162,204,-1,-7,3],[4.63,162,201,-2,-6,-3],
  [5.14,165,217,13,4,7],[5.45,167,208,18,0,0]]);
 let [hx,hy,pitch,look,sc]=s;hy-=12*effort;pitch-=5*effort;look-=12*effort;
 const bust=[hx+sin(R*pitch)*66,hy-cos(R*pitch)*66],neck=[bust[0]+4,bust[1]-12];
 const center=75+1.14*bust[0];
 liftAura(t,center,124+1.14*bust[1],band(t,3.81,3.99,4.33,4.66));
 at(75,124,0,1.14,1.14,()=>{
  const restL=chain([bust[0]+15,bust[1]+1],[272,137],55,55,1);
  const shoulders=[];
  function arm(side,q){
   const far=side>0,i=far?0:1;
   const shoulder=[bust[0]+side*((far?15:13)+face*9),bust[1]+(far?1:4)];
   const elbow=[mix(far?restL[0]:110,hx+side*(48+q*6),take),mix(far?restL[1]:176,hy-9-q*14,take)];
   const a=(37+105*q)*R;
   let wx=mix(far?272:171,elbow[0]+side*53*sin(a),take);
   let wy=mix(far?137:185,elbow[1]+53*cos(a),take);
   wx=mix(wx,hx+side*(far?36:28),tuck);wy=mix(wy,hy+1,tuck);
   elbow[0]=mix(elbow[0],hx+side*111,flex);elbow[1]=mix(elbow[1],hy-65,flex);
   wx=mix(wx,hx+side*102,flex);wy=mix(wy,hy-125,flex);
   const ang=mix(mix(far?34:64,side*(56-89*q),take),side*-28,flex);
   shoulders[i]={shoulder,elbow,wx,wy,ang,side,q}
  }
  arm(1,L);arm(-1,N);
  baseLeg([hx+6,hy-2],[223,309],0,true,0);baseLeg([hx-6,hy],[79,307],0,false,0);
  limb(hx,hy,...bust,13,16);limb(...shoulders[0].shoulder,...shoulders[1].shoulder,10,10);limb(...bust,...neck,13,10);
  function drawArm({shoulder,elbow,wx,wy,ang,side,q}){
   limb(...shoulder,...elbow,10,9);pumpMuscle(shoulder,elbow,side,bulge);
   limb(...elbow,wx,wy,9,11);
   const rot=side*(17-27*q+14*tuck);
   dumbbell(wx+side*3,wy-8,rot,equip);
   pic('fist',wx,wy,ang,side>0?.97:1.03);
   if(q>.74)alpha(ease(.74,.98,q),()=>mark(wx+side*35,wy-21,9,paper));
   if(bulge>.39)alpha(ease(.39,.9,bulge),()=>{
    const X=elbow[0]-side*32,Y=elbow[1]-50;
    mark(X,Y,10+3*sin(16*t+side),orange);mark(X,Y,6+2*sin(16*t+side),paper)
   })
  }
  if(face<.01)drawArm(shoulders[0]);
  at(neck[0]-22,neck[1]-1,sc,1,1,()=>cloth(t*6/5.45,'idle'));
  at(neck[0]+18-21*face,neck[1]-48,look,1,1,()=>{
   pic('head');
   at(-12*face,-2*face,0,1,1,()=>eyes(1.16*(band(t,.26,.31,.33,.41)+band(t,3.31,3.38,3.41,3.46)),'idle',effort,flex))
  });
  if(face>=.01)drawArm(shoulders[0]);drawArm(shoulders[1])
 })
}



// 糖果。糖纸、旋纹硬糖、棒棒糖共用卡面的四种口味。按需缓存避免反复描边。
const sweetPalette=[['#ff507b','#bb174d'],['#55e7c2','#0b888c'],['#ffcf2e','#ec661d'],['#bc93ff','#7744b7']];
const sweetSprites=new Map();
function sweetPiece(x,y,ang,k,id=0,kind=0){
 if(k<.002)return;
 const code=kind*4+id;
 let stamp=sweetSprites.get(code);
 if(!stamp){
  const [main,deep]=sweetPalette[id];
  stamp=document.createElement('canvas');stamp.width=336;stamp.height=360;
  const g=stamp.getContext('2d');g.translate(168,118);g.scale(3,3);
  g.lineJoin=g.lineCap='round';
  const path=(str,f,b=black,w=3.7)=>{
   const p=new Path2D(str);if(f){g.fillStyle=f;g.fill(p)}if(b){g.lineWidth=w;g.strokeStyle=b;g.stroke(p)}
  };
  const dot=(x,y,r,col,b,w)=>{g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=col;g.fill();if(b){g.strokeStyle=b;g.lineWidth=w;g.stroke()}};
  if(kind===2){
   path('M-4 19 H4 V73 Q0 78 -4 73Z',paper,black,3);
   path('M-3 39 L-17 45 L-15 31 L-2 36 L14 30 L16 44 L3 39Z','#56e7c9',black,2.7);
   dot(0,37,5,'#15a89a',black,2.5)
  }
  if(!kind){
   for(let i of [-1,1]){
    g.save();g.scale(i,1);
    path('M14 0 L46 -20 L44 -7 L49 -1 L44 6 L46 21 Z',main);
    path('M24 3 L44 5 L44 17Z',deep,null);
    path('M39 -9 L24 -1 L37 3',null,black,2.6);g.restore()
   }
   g.scale(1,.88)
  }
  const r=kind?29:25;
  dot(0,0,r,deep,black,4);dot(-1,-2,r-2,main);
  if(kind){
   path('M0 -1 C0 -8 -10 -5 -7 3 C-4 12 14 9 11 -6 C8 -20 -16 -19 -19 -2 C-22 21 16 28 22 3 Q25 -18 0 -25',null,paper,6.4);
  }else{
   path('M-22 0 Q-16 6 -10 5 Q-9 -9 -16 -16 L-7 -22 Q1 -9 -1 8 Q10 7 8 -21 L17 -14 Q23 8 9 18 Q-13 24 -22 0',id===0?paper:deep,null);
   path('M-16 15 Q-1 21 19 7 Q6 27 -16 15',deep,null)
  }
  path('M-21 -8 Q-18 -19 -6 -20 L-6 -15 Q-13 -13 -17 -6Z','#fff',null);
  dot(-18,-2,2.6,'white');sweetSprites.set(code,stamp)
 }
 at(x,y,ang,k,k,()=>c.drawImage(stamp,-56,-118/3,112,120))
}
const sugarHit=4.42,sugarShot=4.015;
function sugarCord(t){
 const [x,y]=key(t,[[0,420,-100],[.1,420,-80],[.43,420,254],[.58,413,207],[.74,413,221],[.89,413,221],[1.015,400,382],[1.105,402,367],[1.19,402,367],[1.4,420,-90]]);
 if(y< -60)return;
 const sway=band(t,.08,.35,.48,.8)*15*sin(t*19);
 const pts=[],h=y-28,top=-25-max(0,offsetY/unit);
 const point=u=>[420+(x-420)*u+sway*sin(u*PI),mix(top,h,u)];
 for(let i=0;i<=32;i++)pts.push(...point(i/32));
 poly(pts,null,black,14);poly(pts,null,'#ff4675',8);
 for(let j=0;j<h-top;j+=16){
  const [sx,sy]=point(1-j/(h-top));
  poly([sx-3,sy+3,sx+3,sy-3],null,paper,4.6)
 }
 for(let j=0;j<5;j++){
  const d=32+62*j;if(d>h+22)break;
  const [X,Y]=point(1-d/(h-top));sweetPiece(X,Y,(j%2?19:-18)+sway,.59,j%4,j%2)
 }
 at(x,y,0,1,1,()=>{
  oval(0,0,29,29,null,black,14);oval(0,0,29,29,null,gold,7.4);
  inkPath('M-25 -10 Q-21 -22 -9 -25',null,paper,3);
  sweetPiece(0,-30,4,.48,0,1)
 });
 alpha(band(t,.94,1,1.09,1.23),()=>{
  for(let i of [-1,1])at(x+i*50,y-9,0,i,1,()=>{
   poly([0,0,10,-18,24,-24,17,-8],gold,black,2);
   poly([5,8,29,2,21,11],paper,black,1.7)
  })
 })
}
const sugarPile=(()=>{
 const pieces=[];
 for(let row=0;row<12;row++){
  const n=[12,12,11,11,10,10,9,8,7,6,4,2][row];
  for(let i=0;i<n;i++){
   const j=pieces.length+104,rel=i-(n-1)/2;
   const x=rel*48+(rnd(j)*2-1)*10,y=481-32*row+9*(rnd(j+5)-.5)+.6*rel*rel;
   const land=1.62+row*.122+rnd(j+34)*.17,fall=.40+.18*rnd(j+13);
   const kind=rnd(j+72)<.22?1:0,k=kind?.88+rnd(j+44)*.24:.77+rnd(j+45)*.34;
   pieces.push({x,y,land,fall,kind,k,id:Math.floor(rnd(j+45)*4),rot:(rnd(j+56)-.5)*92,j})
  }
 }
 return pieces
})();
// 只采样怪物上方的糖果落点。少量连击对齐实际落点，密集连击在相邻落点之间插值。
const sugarLandings=sugarPile.filter(p=>Math.abs(p.x)<151).map(p=>p.land).sort((a,b)=>a-b);
function sugarRainHits(n){
 const last=sugarLandings.length-1;
 const end=n===2?Math.round(last*.6):last;
 return Array.from({length:n},(_,i)=>{
  const pos=end*i/max(1,n-1);
  if(n<=sugarLandings.length)return sugarLandings[Math.round(pos)];
  const j=Math.floor(pos);
  return mix(sugarLandings[j],sugarLandings[min(last,j+1)],pos-j)
 })
}
function sugarRain(t,X){
 if(t<1.04||t>sugarHit+.09)return;
 const cover=ease(1.58,3.08,t),depth=380*cover;
 shadow(X,505,290*ease(1.52,2.18,t),.81);
 if(depth>1){
  at(X,496,0,1,depth/380,()=>{
   inkPath('M-264 -2 Q-241 -91 -185 -167 Q-118 -320 -13 -355 Q128 -324 190 -162 Q252 -92 264 -2Z','#ca3461',black,4)
  })
 }
 // Each piece has a fixed landing time, free fall, two diminishing hops and a contact squash.
 for(let layer=0;layer<2;layer++)for(const {x,y,land,fall,kind,k,id,rot,j} of sugarPile){
  const age=t-land;if(age < -fall||Number(age<0)!==layer)continue;
  const f=cap(1+age/fall),hop=age>=0?Math.abs(sin(31*age))*Math.exp(-age*12):0;
  const Y=mix(-68-max(0,offsetY/unit),y,f*f)-hop*52,X1=X+x+(1-f)*(rnd(j+7)-.5)*245+hop*(rnd(j+90)-.5)*26;
  if(age<-.02){
   const l=(34+62*rnd(j))*f;
   poly([X1-6,Y-21,X1,Y-l-31,X1+5,Y-21],paper,'#ce4162',1.4)
  }
  const squash=band(age,-.016,.01,.024,.08);
  at(X1,Y,0,1+.11*squash,1-.14*squash,()=>{
   sweetPiece(0,0,rot+(1-f)*(j%2?414:-482)+hop*31,k,id,kind)
  })
 }
 for(let j=0;j<19;j++){
  const q=cap((t-1.54-j*.078)/.68);if(q<=0||q>=1)continue;
  const v=j%2?1:-1;
  sweetPiece(X+v*(182+q*(137+90*rnd(j))),477-(93+85*rnd(j+5))*4*q*(1-q)+q**5*144,440*v*q,.62,j%4,j%3?0:1)
 }
 for(let j=0;j<11;j++){
  const r=rnd(107+j),d=t-2.52-r*.85;if(d<0)continue;
  const h=cap(d/.30),side=j%2?1:-1;
  const x=X+side*(50+146*rnd(j+1)),y=168+245*rnd(j+9);
  if(j<3){
   const theta=[-35,36,15][j],py=[170,211,135][j],px=X+[-115,125,2][j];
   sweetPiece(px,mix(-48-max(0,offsetY/unit),py,h*h)-18*band(d,.3,.37,.39,.49),theta+(1-h)*113,1.22,j===0?1:j===1?2:0,2)
  }else{
   const k=max(0,sin(9*d+j))*13;
   mark(x,y,k+1,gold);mark(x,y,k*.78,'white')
  }
 }
}
function sugarLauncher(){
 // Flared muzzle, striped pressure chamber, sight, pistol grip and vented rear bell.
 inkPath('M-117 -21 L-81 -13 H-52 V13 H-82 L-117 21 Z','#4c405b',black,5);
 inkPath('M-112 -17 L-85 -9 V-2 L-112 -9Z','#968ea5',null);
 inkPath('M-116 -24 H-106 L-103 24 H-116Z',gold,black,4);
 inkPath('M-30 15 H10 L-1 54 H-25 L-18 32Z M68 13 H99 L101 47 H77Z','#423955',black,5);
 inkPath('M76 -18 L85 -42 H108 L113 -18Z','#413753',black,4);
 oval(97,-33,6,6,'#74efc2',black,2.4);
 inkPath('M-81 -23 H142 V23 H-81Z','#fa4167',black,5);
 inkPath('M-79 8 H143 V20 H-79Z','#aa204f',null);
 for(let j=0;j<6;j++)at(-71+j*35,0,0,1,1,()=>{
  poly([-5,20,11,-20,25,-20,10,20],paper);
  poly([-5,20,0,8,15,8,10,20],'#e5b99f')
 });
 poly([-77,-13,134,-13],null,'#fff5c1',3);
 for(let x of [-79,42,123])at(x,0,0,1,1,()=>{
  inkPath('M-6 -27 H8 V27 H-6Z','#514665',black,4);poly([-2,-19,-2,-5],null,paper,3)
 });
 inkPath('M-36 -26 H21 L28 -17 V17 L19 26 H-35 L-43 15 V-18Z','#ffb325',black,4);
 sweetPiece(-7,0,-18,.77,0,1);
 inkPath('M132 -24 L165 -34 V34 L132 24Z','#29c8af',black,5);
 inkPath('M137 10 L163 14 V30 L137 22Z','#197785',null);
 poly([138,-16,158,-22],null,paper,5);
 oval(167,0,14,35,gold,black,4.5);oval(169,0,8.7,26,'#39243e',black,3.5);
 oval(172,-1,4.8,18,'#a52249');
 for(let j=0;j<3;j++)oval(64+j*17,14,3,3,black)
}
function sugarMissile(t,X){
 const d=t-sugarShot,u=cap(d/(sugarHit-sugarShot));
 if(d<0||t>=sugarHit)return;
 const distance=X-202-455;
 const a=455+distance*u,y=301+10*u-23*sin(PI*u);
 alpha(1-ease(.035,.195,d),()=>{
  burst(461,301,12,27,96,black,39);burst(461,301,12,24,85,gold,39);burst(461,301,12,18,62,paper,39);
  for(let j=0;j<5;j++)oval(122-d*(332+130*rnd(j)),287+(j-2)*(5+94*d),10+96*d,9+75*d,paper,black,2.1)
 });
 for(let j=1;j<15;j++){
  const q=u-j*.043;if(q<0)break;
  const x=455+distance*q,Y=301+10*q-23*sin(PI*q);
  const r=17-j*.98;
  oval(x,Y+sin(j*5)*6,r,r,j%2?paper:'#ff98b0','#bf3e6c',1.8);
  if(j%3===0)mark(x,Y-24*cos(2*j),r*.63,gold)
 }
 at(a,y,2-15*cos(PI*u),1,1,()=>{
  inkPath('M-25 -14 L-107 0 L-53 5 L-70 18 L-22 12Z',gold,black,3);
  poly([-25,-9,-69,0,-30,9],paper);
  inkPath('M-50 -10 L-60 -31 L-14 -17 V17 L-60 31 L-50 10Z','#21cead',black,3.4);
  inkPath('M-46 -16 H5 V16 H-46Z','#ec3363',black,4);
  sweetPiece(2,0,u*540,1.16,0,1);mark(20,-20,10,'white')
 })
}
function sugarBang(t,X){
 const d=t-sugarHit;if(d<0||d>1.29)return;
 const y=302,q=cap(d/1.29),rise=1-(1-cap(d/.245))**3;
 const edge=X-202;
 alpha(1-ease(.045,.26,d),()=>{
  at(edge,308,-13,1,1,()=>{
   burst(0,0,12,43,151,black,23);burst(0,0,12,39,141,gold,23);burst(0,0,12,31,119,paper,23);
   mark(0,0,68,'white')
  })
 });
 alpha(1-ease(.11,.43,d),()=>{
  burst(X,y,24,163,458,black,24);burst(X,y,24,153,434,gold,24);burst(X,y,24,130,379,paper,24)
 });
 const fade=1-ease(.46,1.055,d);
 alpha(fade,()=>at(X-128*(1-rise),y-38*q,0,.7+rise*.43,.7+rise*.43,()=>{
  for(let layer=0;layer<2;layer++){
   for(let i=0;i<16;i++){
    const a=i*TAU/16,r=(128+34*rnd(i))*rise+q*87,b=(70+42*rnd(i+30))*(1-ease(.54,1.2,d)*.88);
    const x=r*cos(a),y=.81*r*sin(a);
    oval(x,y,b+4*(1-layer),b+4*(1-layer),layer?'#fa618e':black);
    if(layer){
     oval(x-8,y-9,b*.91,b*.91,'#ffadc0');oval(x-15,y-15,b*.78,b*.77,paper)
    }
   }
  }
  oval(0,0,190,164,paper);
  burst(0,0,15,106,231,'#ff7c9b',18);burst(0,0,15,94,206,gold,18);burst(0,0,14,67,174,'#fffbea',42);
  alpha(1-ease(.18,.46,d),()=>mark(0,0,123,'white'));
  for(let j=0;j<9;j++)at(0,0,j*40+d*52,1,1,()=>{
   const r=111+29*rnd(24+j);
   poly([r,-6,r+18,-9,r+52,-4,r+9,1],j%2?'#cc416c':'#f38a21')
  })
 }));
 for(let i=0;i<47;i++){
  const a=TAU*(i*.382+rnd(i)*.05),f=cap(d/(.67+.63*rnd(i+74))),r=(1-(1-f)**2)*(198+rnd(i+26)*268);
  const x=X+r*cos(a),Y=y+.79*r*sin(a)+243*f*f-138*f;
  const k=1-ease(.63,1,f);
  if(i%5===0)sweetPiece(x,Y,i+f*(i%2?460:-460),.68*k,i%4,i%2);
  else if(i%3===0)mark(x,Y,k*16,i%2?paper:gold);
  else at(x,Y,i*41+f*310,k,k,()=>poly([-6,-9,4,-8,7,9,-4,7],sweetPalette[i%4][0],black,2))
 }
}



// 前手拉环，后手扳机。两只手在炮筒坐标系内锁定，后坐时随炮筒一起移动。
function sugarPose(t,eating){
 const p=eating?key(t,[
 [0,167,208,18,0,272,137,34,171,185,64,0,110,176],
 [.34,164,224,27,12,193,224,65,160,201,54,9,109,183],
 [.73,165,208,15,6,289,152,18,153,190,49,-6,108,182],
 [1.07,165,207,13,8,288,144,17,154,189,49,2,109,184],
 [1.38,168,211,20,5,253,148,2,165,184,48,3,112,183],
 [1.56,167,210,13,-7,245,141,-12,173,182,39,0,111,181],
 [1.83,164,215,16,5,258,164,15,161,191,55,-6,105,187],
 [2.08,164,208,12,-3,250,187,52,143,196,65,3,104,182],
 [2.34,165,214,14,6,248,181,53,149,202,66,-2,101,183],
 [2.72,164,202,9,-4,255,164,36,145,175,41,5,94,170],
 [3.32,164,204,10,-3,254,167,41,146,178,42,-4,95,175],
 [3.72,167,209,13,2,261,159,44,149,185,49,6,102,183],
 [4.12,167,208,18,0,272,137,34,171,185,64,0,110,176]
 ]):key(t,[
 [0,167,208,18,0,272,137,34,171,185,64,0,110,176],
 [.33,163,218,10,-17,255,157,34,164,177,51,-9,110,186],
 [.56,164,211,13,-12,274,122,12,162,192,58,-4,109,186],
 [.74,171,203,19,-9,296.5,85,-20,157,184,56,8,108,175],
 [.89,171,202,19,-10,296.5,85,-20,157,184,56,8,108,175],
 [1.015,159,249,35,11,285,226,56,138,217,68,21,80,197],
 [1.105,161,238,30,9,287,213,48,140,216,68,12,88,197],
 [1.19,161,238,30,9,287,213,48,140,216,68,12,88,197],
 [1.425,165,207,9,-7,250,178,40,154,177,44,-5,100,177],
 [1.8,167,208,18,-8,272,137,34,171,185,64,0,110,176],
 [2.5,166,212,18,3,269,150,37,157,187,54,-5,104,184],
 [2.83,162,228,25,10,224,207,63,115,230,40,6,86,188],
 [3.15,166,218,13,6,249,208,58,147,201,8,4,100,190],
 [3.53,163,210,11,-2,250,190,34,155,192,9,-4,106,181],
 [3.81,168,211,15,2,255,190,34,155,192,9,1,112,189],
 [sugarShot,168,211,15,2,255,190,34,155,192,9,1,112,189],
 [4.094,142,219,-2,-14,228,178,14,124,203,0,17,69,193],
 [4.26,151,220,3,-7,239,185,20,133,204,3,9,83,191],
 [4.61,165,211,13,0,255,190,34,155,192,9,-6,108,183],
 [5.03,165,211,13,0,255,190,34,155,192,9,1,108,183],
 [5.39,163,227,24,11,221,204,48,132,221,33,9,87,190],
 [5.69,164,215,14,4,252,171,46,145,184,47,0,98,177],
 [6.04,167,208,18,0,272,137,34,171,185,64,0,110,176]
 ]);
 return p
}
function sweetSmile(t){
 const smile=band(t,2.26,2.71,3.36,3.8);
 const bite=band(t,1.13,1.35,1.435,1.55),chew=band(t,1.51,1.64,2.2,2.49);
 const h=chew*(.5+.5*cos((t-1.62)*21));
 const shut=band(t,1.174,1.33,3.55,3.78);
 if(!shut){eyes(0,'idle',0);return}
 // A small softening of the brows and one lifted lip corner leave the usual face intact.
 for(const [x,y,dir] of [[8,10,1],[36,8,-1]]){
  at(x,y,0,1,1,()=>{
   at(0,-8-3*shut,dir*(-14*shut),1-.27*shut,1-.4*shut,()=>{
    if(dir===1)poly([-21,-14,8,1,7,6,-24,-5],black);
    else poly([-6,2,11,-16,12,-6,-4,8],black)
   });
   if(shut<.95)at(0,shut*2,dir===1?-12:8,1,1-shut,()=>oval(0,0,dir===1?4.5:3.7,dir===1?9:8,black));
   alpha(shut,()=>{
    const r=dir===1?8.2:6.5;
    c.beginPath();c.moveTo(-r,1);c.quadraticCurveTo(0,5.4-1.65*smile,r,.2);paint(null,black,3.65);
    alpha(.22*smile,()=>oval(-dir*2,10,7.7,3.6,'#f77065'))
   })
  })
 }
 if(bite){
  oval(22,29,9*bite,7*bite,black);
  oval(23,32,5*bite,2*bite,'#ff8190')
 }
 alpha(1-bite,()=>{
  const w=9.5-3.9*shut+2.45*smile-1.45*h;
  const m=19.5+shut;
  c.beginPath();c.moveTo(m-w,30-2.2*shut);
  c.quadraticCurveTo(m,25+5.9*shut+1.4*smile-2.7*h,m+w,27+.4*shut-1.9*smile);
  paint(null,black,3.3)
 })
}
function candyBite(t,x,y,head,look){
 const k=band(t,.34,.6,1.357,1.49);
 if(!k)return;
 const wrap=1-ease(.97,1.2,t),u=cap((t-.97)/.43);
 const b=ease(1.04,1.384,t);
 const mx=head[0]+22*cos(look*R)-29*sin(look*R),my=head[1]+22*sin(look*R)+29*cos(look*R);
 const X=mix(x-2,mx,b),Y=mix(y-33,my,b);
 if(t>=.97&&t<1.4){
  for(let dir of [-1,1])at(X+dir*(22+u*36),Y-34*sin(u*PI)+62*u*u,dir*(20+230*u),dir*(1-u),1-u,()=>{
   poly([0,0,22,-11,20,0,24,10],dir<0?'#ff5680':'#59e6c4',black,2.8);poly([4,0,19,-4],null,paper,2)
  })
 }
 if(wrap>.01)alpha(wrap,()=>sweetPiece(X,Y,-8,.89*k,0,0));
 alpha(1-wrap,()=>sweetPiece(X,Y,-9+70*b,.68*k,0,1));
 alpha(band(t,.55,.67,.96,1.14),()=>{mark(X+39,Y-19,13,gold);mark(X+39,Y-19,8,paper);mark(X-35,Y+15,7,paper)})
}
function sugarHero(t,eating){
 let [hx,hy,pitch,look,lx,ly,la,rx,ry,ra,sc,ex,ey]=sugarPose(t,eating);
 const clock=t*6/(eating?4.12:6.04);
 const bust=[hx+sin(pitch*R)*66,hy-cos(pitch*R)*66],neck=[bust[0]+4,bust[1]-12];
 const head=[neck[0]+18,neck[1]-48],l=[bust[0]+15,bust[1]+1],r=[bust[0]-13,bust[1]+4];
 const gun=eating?0:band(t,2.805,3.27,5.14,5.52);
 let gx,gy,angle;
 if(gun){
  [gx,gy,angle]=key(t,[[2.805,119,219,56],[3.17,154,172,17],[3.55,165,156,-4],[3.78,167,158,-1],[sugarShot,167,158,-1],[4.095,125,174,-13],[4.28,143,169,-7],[4.62,165,158,0],[5.05,165,158,0],[5.36,145,198,34],[5.52,120,220,65]]);
  const grip=(X,Y,x,y)=>[mix(x,gx+gun*(X*cos(angle*R)-Y*sin(angle*R)),ease(0,.53,gun)),mix(y,gy+gun*(X*sin(angle*R)+Y*cos(angle*R)),ease(0,.53,gun))];
  [lx,ly]=grip(84,31,lx,ly);[rx,ry]=grip(-9,33,rx,ry);
  la=mix(la,angle+7,gun);ra=mix(ra,angle+2,gun)
 }
 const elbow=chain(l,[lx,ly],55,55,1);
 baseLeg([hx+6,hy-2],[223,309],0,true,0);baseLeg([hx-6,hy],[79,307],0,false,0);
 limb(hx,hy,...bust,13,16);limb(...l,...r,10,10);limb(...bust,...neck,13,10);
 limb(...l,...elbow,9.4,8.5);limb(...elbow,lx,ly,8.5,9.3);
 at(neck[0]-22,neck[1]-1,sc,1,1,()=>cloth(clock,'idle'));
 at(...head,look,1,1,()=>{
  pic('head');
  if(eating)sweetSmile(t);
  else eyes(1.16*(band(t,.97,1.014,1.09,1.17)+band(t,4.015,4.08,4.16,4.26)+band(t,5.34,5.38,5.4,5.46)),'idle',0,.68*band(t,1.68,2.1,2.55,2.8))
 });
 if(gun)at(gx,gy,angle,gun,gun,()=>sugarLauncher());
 if(eating)candyBite(t,lx,ly,head,look);
 pic('fist',lx,ly,la,.97);
 limb(...r,ex,ey,10,9);limb(ex,ey,rx,ry,9,11);pic('fist',rx,ry,ra,1.03)
}
function sweetBuff(t,front){
 const gain=band(t,1.52,2.36,3.36,3.97);
 if(!gain)return;
 alpha(gain,()=>{
  if(!front){
   glow(270,348,252,'#ff8a96ad');
   for(let j=0;j<2;j++){
    const u=fract((t-1.6)*.93+j*.5);
    alpha(1-u,()=>{oval(264,496,103+94*u,12+14*u,null,'#ed4271',5);oval(264,494,103+94*u,12+14*u,null,paper,2.7)})
   }
   for(let j=0;j<6;j++){
    const u=fract((t-1.68)*.83+j*.332);
    upGlyph(270+(j%2?1:-1)*(135+35*(j%3))+12*sin(TAU*u),471-u*281,1.14*sin(PI*u)**.65,t*10)
   }
  }
  for(let i=0;i<32;i++){
   const b=fract((t-1.6)*(.61+.44*rnd(i))+rnd(i+44)),a=TAU*rnd(i)+t*1.63;
   if((sin(a)>.36)!==front)continue;
   const x=270+cos(a)*(125+73*rnd(i+39)),y=505-359*b+33*sin(a);
   if(front&&x>205&&x<346&&y<331)continue;
   const k=sin(PI*b),color=sweetPalette[i%4][0];
   if(i%6===0)at(x,y,12*sin(t*7+i),k,k,()=>inkPath('M0 11 C-22 -2 -9 -17 0 -6 C9 -17 22 -2 0 11Z','#ff6685',black,2.3));
   else {mark(x,y,k*11,color);mark(x,y,k*6,paper)}
  }

 })
}
function sugarScene(t,eating=false){
 const d=t-sugarHit,X=[0,921,906,920][target];
 view();c.lineJoin=c.lineCap='round';ground();
 c.save();const force=eating?0:3*band(t,1.012,1.03,1.074,1.19)+2*band(t,1.64,1.86,2.89,3.12)+8*band(t,sugarHit,sugarHit+.015,sugarHit+.071,sugarHit+.33);
 c.translate(sin(109*t)*force,cos(93*t)*force*.79);
 shadow(257,500,143,.95);
 if(eating){
  enemyFrame(target,t*6/4.12);sweetBuff(t,false)
 }else{
  const buried=band(t,1.57,2.85,4.45,4.66);
  const stun=band(t,1.53,1.71,4.66,5.06);
  const knock=key(t,[[0,0],[4.44,0],[4.62,36],[4.98,-3],[5.21,0],[6.04,0]])[0];
  alpha(1-ease(.7,1,buried),()=>pivot(X,500,0,1+.04*buried,1-.36*buried,()=>{
   enemyFrame(target,t*6/6.04,knock+(t>1.58&&t<2.62?5*sin(t*63):0),stun)
  }));
  // 糖堆挡住怪物时也要刷新跳字边界，拖动时间轴后仍以当前怪物为准。
  if(t>=sugarLandings[0]&&d<.56){
   const e=enemies[target];
   at(e.x+knock,e.y,0,e.s,e.s,()=>trackTarget(target,0))
  }
  sugarRain(t,X);sugarCord(t);soleDust(t-1.014,180,-1);soleDust(t-sugarShot,171,-1)
 }
 at(75,124,0,1.14,1.14,()=>sugarHero(t,eating));
 if(eating)sweetBuff(t,true);
 else {sugarMissile(t,X);sugarBang(t,X)}
 c.restore()
}



    // 金币跨越战场与顶栏。直接用战斗面板的本地坐标，兼容竖屏旋转和窗口缩放。
    const coinLayer=document.getElementById('battle-loot');
    const balance=document.getElementById('b-coin'), wallet=balance.parentElement;
    const coinIcon=wallet.querySelector('.money'), coinGap=.14, collectAt=contact+1.04;
    let loot=null;
    function clearLoot(){
      if(!loot)return;
      loot=null;
      coinLayer.replaceChildren();
      balance.style.removeProperty('transform');
      wallet.style.removeProperty('filter');
      pendingBattleCoins=0;
      balance.textContent=S.coins
    }
    function beginLoot(n){
      const drops=[];
      for(let i=0;i<n;i++){
        const node=coinIcon.cloneNode(true);
        node.setAttribute('class','strike-coin');
        node.setAttribute('width',42);node.setAttribute('height',42);
        const tail=document.createElementNS('http://www.w3.org/2000/svg','path');
        tail.setAttribute('class','coin-streak');
        const spark=document.createElementNS('http://www.w3.org/2000/svg','path');
        spark.setAttribute('class','coin-spark');
        spark.setAttribute('d','M0 -11 L2 -2 9 0 2 2 0 11 -2 2 -9 0 -2 -2 Z');
        coinLayer.append(tail,node,spark);
        drops.push({node,tail,spark,index:i,spread:n===1?.22:2*i/(n-1)-1})
      }
      loot={drops,collected:0};
      sound.battle('coinStrike')
    }
    function tickLoot(time){
      if(!loot)return;
      const {drops}=loot;
      const layer=localRect(coinLayer),stage=localRect(canvas),to=localRect(balance);
      const scale=unit*stage.width/canvas.width;
      const left=stage.left-layer.left+offsetX*stage.width/canvas.width;
      const top=stage.top-layer.top+offsetY*stage.height/canvas.height;
      const endX=to.left-layer.left+to.width/2,endY=to.top-layer.top+to.height/2;
      const size=max(18,min(40,scale*63)),age=time-contact;
      const [hx,hy]=commonTarget().hit;
      const floor=top+504*scale-size*.42;
      let received=0,pulse=0;
      for(const {node,tail,spark,index:i,spread} of drops){
        const arrive=collectAt+i*coinGap,fly=arrive-.53;
        const u=cap((age-.017*i)/.385),f=cap((time-fly)/.53);
        const startX=left+(hx+48+spread*32)*scale,startY=top+(hy-9+12*sin(i*2))*scale;
        const landX=min(stage.right-layer.left-size*.65,left+934*scale+spread*min(184*scale,stage.width*.185));
        const height=(64+26*cos(3.9*i))*scale+size*.49;
        const landY=floor-size*.13*(i%2);
        const bounce=cap((age-.017*i-.385)/.12);
        let x=mix(startX,landX,u*(1.32-.32*u)),y=mix(startY,landY,u)-4*height*u*(1-u)-size*.58*sin(PI*bounce);
        let angle=spread*24+u*370+f*334,spin=.22+.78*abs(cos((u*1.54+f*1.45+i*.083)*TAU));
        const trail=(a,b,p,q,r,s,w)=>{
          const len=max(1,hypot(r-a,s-b)),dx=(s-b)*w/len,dy=(a-r)*w/len;
          tail.setAttribute('d','M'+a+' '+b+' Q'+(p+dx)+' '+(q+dy)+' '+(r+dx)+' '+(s+dy)+' L'+(r-dx)+' '+(s-dy)+' Q'+(p-dx)+' '+(q-dy)+' '+a+' '+b+'Z')
        };
        let radius=size*.5*mix(.56,1,ease(0,.125,age-i*.017));
        if(time>=arrive){
          received++;
          const p=cap((time-arrive)/.19);
          pulse=max(pulse,sin(PI*p));
          node.style.display=tail.style.display='none';
          spark.setAttribute('transform','translate('+(endX+(i%2?1:-1)*size*.58)+' '+(endY-size*.21)+') rotate(13) scale('+(1.16*sin(PI*p))+')');
          continue
        }
        spin=mix(spin,.95,ease(.91,1,u)*(1-ease(0,.1,f)));
        tail.style.display=time>=fly||u<1?'':'none';
        if(time>=fly){
          // 回收时沿弧线先向上弹，再依次吸入计数器。
          const cx=mix(landX,endX,.45)+spread*size*1.4,cy=endY+(landY-endY)*.24;
          const path=q=>[(1-q)**2*landX+2*(1-q)*q*cx+q*q*endX,(1-q)**2*landY+2*(1-q)*q*cy+q*q*endY];
          const k=f*f*(2-f);
          [x,y]=path(k);
          const back=max(0,k-.235);
          trail(...path(back),...path((back+k)*.5),x,y,size*.111*sin(PI*f));
          radius*=1-.51*k;spin=mix(spin,1,k)
        }else{
          const q=max(0,u-.21);
          const tx=mix(startX,landX,q*(1.32-.32*q)),ty=mix(startY,landY,q)-4*height*q*(1-q);
          trail(tx,ty,(tx+x)/2,(ty+y)/2-3,x,y,size*.078*sin(PI*u))
        }
        node.setAttribute('transform','translate('+x+' '+y+') rotate('+angle+') scale('+(radius*spin/20)+' '+(radius/20)+') translate(-21 -21)');
        const shine=max(0,sin(age*17+i*3))*(1-f);
        spark.setAttribute('transform','translate('+(x-radius*.62)+' '+(y-radius*.65)+') scale('+(shine*size/42)+')')
      }
      if(received>loot.collected){
        loot.collected=received;
        pendingBattleCoins=drops.length-received;
        balance.textContent=S.coins-pendingBattleCoins;
        sound.battle('coinCollect',{index:received-1})
      }
      balance.style.transform='scale('+(1+.21*pulse)+')';
      wallet.style.filter=pulse>0?'brightness('+(1+pulse*.29)+') drop-shadow(0 0 '+(pulse*6)+'px #ffb31c)':''
    }


    // 时长、命中 / 增益提示时刻、绘制函数。分数仍按每条释放记录更新一次。
    const stageScenes={
      coin:[1.95,contact,t=>simpleScene(t,'attack')],
      plain:[1.95,contact,t=>simpleScene(t,'attack')],cheer:[1.75,.825,t=>simpleScene(t,'assist')],
      fire:[4.7,hit,draw],assist:[5.4,3.47,t=>tableau(t,'assist')],
      single:[4.9,3.05,t=>showComets(t,false)],swarm:[7.2,3.94,t=>showComets(t,true)],power:[5.4,3.52,powerShow],
      hunt:[4.64,scratches[0],huntScene],pet:[5.2,1.71,petScene],
      upper:[5.6,upperHit,mightScene],train:[5.45,1.04,gymScene],
      sugar:[6.04,sugarHit,sugarScene],snack:[4.12,2.38,t=>sugarScene(t,true)]
    };
    let running=false,frameId=0,active=null,clock=0,stamp=0;
    function renderFrame(name,time,entry){
      c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);
      if(name==='idle'){tableau(time,'idle');return}
      stageScenes[name][2](time);
      if(entry && entry.dmg>0){
        const opacity=name==='upper'?1-ease(liftOff+.04,liftOff+.30,time):1;
        alpha(opacity,()=>hitNumbers(name==='coin'?'plain':name,time,entry))
      }
    }
    function frame(now){
      if(!running)return;
      const elapsed=max(0,(now-stamp)/1000);stamp=now;
      const a=active;
      clock=(clock+elapsed)%6;
      if(a){
        const [baseLength,cue]=stageScenes[a.name],next=a.time+elapsed;
        const length=a.name==='coin'?max(baseLength,collectAt+(a.entry.coins-1)*coinGap+.21):baseLength;
        const landed=!a.didLand&&next>=cue;
        a.time=landed?min(next,cue+.028):next;
        if(a.time>=length){
          clearLoot();
          active=null;clock=0;canvas.dataset.action='idle';
          renderFrame('idle',clock);
          a.done()
        }else{
          renderFrame(a.name,a.time,a.entry);
          if(landed){
            a.didLand=true;a.land();
            if(a.name==='coin')beginLoot(a.entry.coins)
          }
          if(loot)tickLoot(a.time)
        }
      }else renderFrame('idle',clock);
      if(running)frameId=requestAnimationFrame(frame)
    }
    function start(round){
      target=mobOfRound(round)==='boss'?3:([2,5,8].includes(round)?2:1);
      canvas.dataset.enemy=['','独眼跳豆','夜铃狐','赤岩拳王'][target];
      canvas.setAttribute('aria-label','火柴人对战'+canvas.dataset.enemy);
      canvas.dataset.action='idle';
      resizeArt();running=true;clock=0;stamp=performance.now();renderFrame('idle',0);
      frameId=requestAnimationFrame(frame)
    }
    function perform(name,entry,land,done){
      HUD.style.opacity='1';HUD.style.filter='none';
      active={name,entry,land,done,time:0,didLand:false};stamp=performance.now();
      canvas.dataset.action=name;
      sound.battle('scene',{clip:name});
      renderFrame(name,0,entry)
    }
    function stop(){
      const wasRunning=running;running=false;cancelAnimationFrame(frameId);active=null;
      clearLoot();pendingBattleCoins=0;
      canvas.dataset.action='idle';HUD.style.opacity='1';HUD.style.filter='';
      if(wasRunning)renderFrame('idle',0)
    }
    if(window.ResizeObserver)new ResizeObserver(()=>{if(running)resizeArt()}).observe(canvas);
    else window.addEventListener('resize',resizeArt);
    document.addEventListener('visibilitychange',()=>{
      if(!running)return;
      stamp=performance.now();
      if(!document.hidden&&active&&(active.name!=='coin'||active.time<stageScenes.plain[0]))sound.battle('scene',{clip:active.name,seek:active.time})
    });
    return {ready,start,perform,stop}
  }


  // 真实点击才翻页。画面遮满时提交一次操作，调试接口仍然同步返回。
  var pageTurn = null;
  function turnPage(fight, round, commit) {
    if (pageTurn) return;
    var page = $('turn-page'), sheet = $('turn-sheet');
    if (!page || document.hidden || !window.requestAnimationFrame) return commit();
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var duration = reduced ? 440 : fight ? 1090 : 1190;
    var direction = fight ? 1 : -1, changed = false, frameId, start = performance.now();
    var hero=$('turn-hero'), title=$('turn-title'), hand=$('turn-hand'), head=$('turn-head');
    var cape=$('turn-cape'), rays=$('turn-rays'), speed=$('turn-speed'), glints=$('turn-glints');
    function range(t,a,b) { return Math.min(1,Math.max(0,(t-a)/(b-a))); }
    function out(t) { return 1-Math.pow(1-t,3); }
    function smooth(t) { return t*t*(3-2*t); }
    function pose(obj,x,y,scale,angle,cx,cy) {
      obj.setAttribute('transform','translate('+(x+cx)+' '+(y+cy)+') rotate('+angle+') scale('+scale+') translate('+(-cx)+' '+(-cy)+')');
    }
    function draw(t) {
      if (reduced) {
        page.style.opacity = Math.min(range(t,0,.32),1-range(t,.62,1));
        t = .54;
      }
      var sweep = smooth(range(t,0,.315)), leave = smooth(range(t,.65,1));
      sheet.style.transform = 'translateX('+(direction*96*(sweep-1+leave))+'%) skewX(-14deg)';
      var fly=out(range(t,.12,.43)), punch=out(range(t,.24,.46)), drift=range(t,.32,.88);
      var stamp=out(range(t,.21,.42)), settle=smooth(range(t,.42,.54));
      var hit=Math.sin(Math.PI*range(t,.35,.52));
      hero.style.opacity = range(t,.11,.26);
      title.style.opacity = range(t,.21,.32);
      pose(hero,-296*(1-fly)+20*drift,50*(1-fly)+5*drift,.85+.15*fly+.034*drift,6*(1-fly),367,315);
      pose(head,0,0,1,(fight?-5:6)*(1-punch)-2*drift,367,315);
      if (!fight) {
        var fan=out(range(t,.32,.53));
        $('turn-left').setAttribute('transform','translate('+(531-60*fan)+' '+(351+26*fan)+') rotate('+(-27*fan)+')');
        $('turn-right').setAttribute('transform','translate('+(531+60*fan)+' '+(351+5*fan)+') rotate('+(19*fan)+')');
        var wink=smooth(range(t,.37,.44))*(1-smooth(range(t,.63,.72)));
        pose($('turn-eye'),0,0,1-wink,0,463,206);
        $('turn-wink').style.opacity=wink;
      }
      pose(cape,-14*drift,0,1,5*Math.sin(t*10),322,318);
      pose(hand,-60*(1-punch),95*(1-punch),.6+.4*punch+.05*hit,(fight?-15:24)*(1-punch)-4*drift,460,470);
      pose(title,220*(1-stamp)-16*drift,0,.56+.5*stamp-.06*settle,9*(1-stamp),851,270);
      pose(rays,0,0,.82+.2*fly+.07*drift+.04*hit,0,565,274);
      speed.setAttribute('transform','translate('+direction*(465*t-225)+' 0)');
      glints.style.opacity = range(t,.31,.4)*(1-range(t,.61,.78));
      pose(glints,0,0,.93+.11*drift+.04*hit,2*drift,604,258);
    }
    function change() {
      if (changed) return;
      changed = true;
      commit();
    }
    function end() {
      cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',finish);
      page.hidden = true;
      document.body.classList.remove('turning');
      var after = pageTurn.after;
      pageTurn = null;
      if (after) after();
    }
    function finish() {
      try { change(); } finally { end(); }
    }
    function visibility() { if (document.hidden) finish(); }
    function tick(now) {
      var t = Math.max(0,(now-start)/duration);
      if (t >= 1) return finish();
      draw(t);
      if (t >= .32 && !changed) {
        try { change(); } catch (err) { end(); throw err; }
      }
      frameId = requestAnimationFrame(tick);
    }
    pageTurn = {fight:fight, finish:finish};
    $('turn-word').textContent = fight ? '开战' : '备战';
    $('turn-count').textContent = '第 ' + round + ' 回合';
    page.className = fight ? 'to-fight' : 'to-prep';
    page.style.opacity = '';
    document.body.classList.add('turning');
    draw(0);
    page.hidden = false;
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',finish);
    sound.turn(fight, reduced);
    frameId = requestAnimationFrame(tick);
  }
  // 盖页期间拦截重复触发。Esc 可直接揭页，M 静音仍可用。
  document.addEventListener('keydown',function (e) {
    if (!pageTurn || e.key === 'm' || e.key === 'M') return;
    if (e.key === 'Escape') { sound.stop('turn'); pageTurn.finish(); }
    if (['Escape',' ','Enter','Tab'].indexOf(e.key) !== -1) {
      e.preventDefault(); e.stopImmediatePropagation();
    }
  },true);


  function startBattle() {
    if (S.phase !== 'prep') return false;
    var ord = order();
    if (!ord.some(function (x) { return !!x; })) return false;   /* 一张牌都没放 */
    S.phase = 'battle';
    S.pending = 0;
    S.targeting = 0;
    S.sellMode = false;
    S.step = -1;
    S.score = 0;
    /* 蓄能 / 力量都带进结算；rng 给"50% 获得一张"那种用（和商店摇货共用一个随机源） */
    var res = resolve(ord, { charge: S.charge, power: powerNow(), rng: rng });
    S.lastRes = res;
    playback(res);
    return true;
  }

  var timers = [];
  function clearTimers() {
    if(stagePlayer)stagePlayer.stop();
    sound.stop('battle');
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
  }

  /* 演出：一条日志一步。演完才 applyResult —— 中途玩家看到的是**过程**，
     最终状态由 applyResult 一次写定，所以演出被打断也不会算出两个结果。 */
  function playback(res) {
    clearTimers();
    if(!pageTurn && res.log.some(animationFor))sound.battle('start');
    var my = ++battleSeq;
    var i = 0;
    /* 播放序列 = 原始日志，**一条一步**。
       ⚠️ v0.8.66 起撤掉了日志压缩（用户 2026-10-29：「不要省略战斗动画，
          「我的回合」叠了多少次就表演释放多少次」）。所以【我的回合】叠出 170 遍，
           演出就是 170 步 —— 嫌慢只能按"跳过"，别再自作主张合并。 */
    var playLog = res.log;
    S.score = 0;
    S.earnCoins = 0;
    S.step = -1;
    livePower = powerNow();     /* 开场值：跨回合带过来的永久 + 上一张都没打时的临时 */
    liveLoad = 0;               /* 蓄力每个回合都从 0 起（回合结束清零） */
    if (!stagePlayer && $('battle-art') && $('battle-art').getContext) stagePlayer=makeStage();
    shownActions = 0;
    buildBattleSlots();      /* 队列在这一刻定格：演出期间不许再动槽位 */
    paint();
    setStage('准备出手', '待 命', '', true);

    /* 幻化复刻 / 幻化之火：开打**之前**先变一次身（见 morphStep）。
       先把要变的槽挑好，再决定 LEAD 之后是直接开打还是先播变身。 */
    var morphs = [];
    for (var q = 0; q < playLog.length; q++) {
      if (playLog[q].copyTo && animationFor(playLog[q])) morphs.push(playLog[q]);
    }

    /* 用这一步的**状态快照**重算后面还没出手的牌"此刻打出去是多少"，再刷到卡面上。
       为什么不直接读日志里的 per/times：那是**最终**值（含后面才发生的燎原/狂暴放大），
       一把刷上去等于开打就剧透结局 —— 用户 2026-10-26 报的就是这个：
       熔合生效后，第二张燎原当场显示 300，而它此刻其实只有 150（200 是等第一张
       燎原打完之后才涨上去的）。
       规则只有一份（hitCalc），和结算同源，所以"卡面写的"和"真打出来的"永远一致。 */
    function refreshPreview(e) {
      if (!e || !e.snap || !S.lastRes) return;
      var L = S.lastRes.log;
      for (var j = 0; j < L.length; j++) {
        var nx = L[j];
        if (nx.slot <= e.slot || nx.dmg <= 0) continue;   /* 已经出手的 / 没有伤害的都不管 */
        var nc = CARDS[nx.id];
        if (!nc || !nc.dmg) continue;                     /* 变身后没伤害的：等它自己那条 */
        /* 力量是累加器：从快照走到这一格，中间每张攻击牌都会因为「老吴警告」再涨一截。
           不补这一段，第二张起就会少算 warn×（中间的攻击牌数），表现为"预览一个数、打出去跳一下"。 */
        var pw = Math.min(MAX_POWER, e.snap.power || 0), we = e.snap.warn || 0;
        if (we > 0) {
          for (var q = 0; q < L.length; q++) {
            var mid = L[q];
            if (mid.slot <= e.slot || mid.slot >= nx.slot) continue;
            var mcc = CARDS[mid.id];
            if (mcc && mcc.dmg) pw = Math.min(MAX_POWER, pw + we);
          }
        }
        var use = {};
        for (var uq in e.snap) if (e.snap.hasOwnProperty(uq)) use[uq] = e.snap[uq];
        use.power = pw; use.warn = we;
        var r = hitCalc(nc, nx.lv, nx.slot, use);
        setSlotVal(nx.slot, r.per, r.times);
      }
    }

    /* 辅助卡把加成"注"进别的卡：从它自己的卡面冒出一串粒子，沿直线钻进每张受影响的卡面，
       到达那一刻目标卡面亮一下。落点名单来自 resolve 的 `e.tgt`（结算层才知道谁真吃到加成），
       演出层**不自己再判一遍条件**，否则两边迟早漂移。
       ⚠️ 坐标一律用 getBoundingClientRect 换算（相对 .bslots），别写 px 常量 ——
          窄屏时列宽会跟着 --bw 缩，写死就飞偏。
       ⚠️ 裸 vm 的假 DOM 没有 getBoundingClientRect，开头必须先做能力守卫，
          否则一次单测就把整场演出带崩。 */
    var BUFF_DOT = [[-2, -5], [3, 4], [-4, 2], [4, -3], [0, 6], [-3, -1]];
    function sprayTo(from, targets, color) {
      var layer = elBslots, src = bslotEls[from];
      if (!layer || !src || !targets || !targets.length) return;
      if (typeof layer.getBoundingClientRect !== 'function') return;
      var base = layer.getBoundingClientRect();
      if (!base || !base.width) return;
      /* 假横屏时 body 转过 90°：rect 是视口坐标，粒子写的是本地坐标 → 起点过一次 toLocal */
      var b0 = toLocal(base.left, base.top);
      var sc = src.querySelector ? src.querySelector('.cf') : null;
      if (!sc || typeof sc.getBoundingClientRect !== 'function') sc = src;
      var sr = sc.getBoundingClientRect();
      if (!sr || !sr.width) return;
      var sp = toLocal(sr.left + sr.width / 2, sr.top + sr.height / 3);
      var sx = Math.round(sp.x - b0.x);
      var sy = Math.round(sp.y - b0.y);
      var span = Math.round(ANIM * 0.62);          /* 粒子必须在下一张牌开口前到位 */
      var n = targets.length > 3 ? 2 : 3;          /* 目标多就少飞几颗，免得糊成一片 */

      for (var t = 0; t < targets.length; t++) {
        var box = bslotEls[targets[t]];
        if (!box) continue;
        var tc = box.querySelector ? (box.querySelector('.cf') || box) : box;
        if (typeof tc.getBoundingClientRect !== 'function') continue;
        var tr = tc.getBoundingClientRect();
        if (!tr || !tr.width) continue;
        var tp = toLocal(tr.left + tr.width / 2, tr.top + tr.height / 2);
        var tx = Math.round(tp.x - b0.x);
        var ty = Math.round(tp.y - b0.y);
        var lag = t * 55;    /* 多个目标依次点亮，不是一起炸 */

        for (var k = 0; k < n; k++) {
          (function (dx, dy, delay) {
            var dot = document.createElement('i');
            /* 用确定性的抖动（BUFF_DOT 轮转），不用 Math.random ——
               粒子的走位要可复现，截图才好比对。 */
            var jx = BUFF_DOT[k % BUFF_DOT.length][0];
            var jy = BUFF_DOT[k % BUFF_DOT.length][1];
            dot.className = 'buffdot';
            dot.style.cssText = 'position:absolute;left:0;top:0;width:7px;height:7px;' +
              'margin:-3.5px 0 0 -3.5px;border-radius:50%;pointer-events:none;z-index:5;' +
              'background:' + color + ';box-shadow:0 0 7px ' + color + ';opacity:0;' +
              'transform:translate(' + sx + 'px,' + sy + 'px) scale(.35);' +
              'transition:transform ' + span + 'ms cubic-bezier(.3,.05,.5,1),' +
              'opacity ' + Math.round(span * .7) + 'ms linear';
            layer.appendChild(dot);
            void dot.offsetWidth;    /* 强制回流：不回流的话起点终点同帧，transition 不触发 */
            timers.push(setTimeout(function () {
              dot.style.opacity = '1';
              dot.style.transform = 'translate(' + (dx + jx) + 'px,' + (dy + jy) + 'px) scale(1)';
            }, delay));
            timers.push(setTimeout(function () { dot.style.opacity = '0'; }, delay + span * .68));
            timers.push(setTimeout(function () {
              if (dot.parentNode) dot.parentNode.removeChild(dot);
            }, delay + span + 60));
          })(tx, ty, lag + k * 45);
        }

        /* 目标卡亮一下，表示"吃到了"（时长和 CSS 的 .24s × --spd 对齐，别写死 240） */
        (function (b, delay) {
          timers.push(setTimeout(function () {
            if (!b.classList) return;
            b.classList.add('fed');
            timers.push(setTimeout(function () { b.classList.remove('fed'); },
              Math.round(240 * SPEED)));
          }, delay + span - 50));
        })(box, lag);
      }
    }

    function finish() {
      if (my !== battleSeq) return;
      S.step = -1;
      paint();
      setStage('本回合结束', String(S.score), '共出手 ' + playLog.length + ' 次', false);
      timers.push(setTimeout(function () {
        if (my !== battleSeq) return;
        applyResult(res);
      }, TAIL));
    }

    function step() {
      if (my !== battleSeq) return;      /* 已经跳过 / 已经换场，这条迟到的 step 作废 */
      if (i >= playLog.length) { finish(); return; }
      var e,action;
      do {
        e=playLog[i++];action=animationFor(e);
        if (!action) shownActions=i;
      } while (!action && i<playLog.length);
      if (!action) {finish();return}

      S.step = e.slot;
      shownActions = i;
      /* 顶栏力量跟着这一张走：snap.power 是**这张处理完**的值（巨人/老吴涨完的），
         取它做显示值，玩家看到的就是逐张往上加，而不是结算时凭空多出一截。
         ⚠️ 必须在 paint() 之前设，paintBattle 就是靠它画徽章的。 */
      if (e.snap && e.snap.power != null) livePower = e.snap.power;
      if (e.snap && e.snap.load != null) liveLoad = e.snap.load;
      if (!(e.dmg > 0)) S.score = e.score;   /* 攻击在命中时更新分数和档位 */
      if (e.coins) {
        S.coins += e.coins; S.earnCoins += e.coins;
        if (action === 'coin' && stagePlayer) pendingBattleCoins = e.coins;
      }

      /* 左上角数值换成**这一击的实际值**（蓄能加的连击、开幕/谢幕/追击的加伤都在里面） */
      if (e.dmg > 0) setSlotVal(e.slot, e.per, e.times);
      /* 后面还没出手的牌：按**这一步的状态快照**重算"现在打是多少"。
         只跟着"真有动作"的牌更新（打伤害 / 给全场加伤 / 给下一格加连击），
         空过卡（升级道具之类）不带动别人，免得整排数字无端闪一下。 */
      /* ⚠️ pw 必须一起判：力量是累加器，力的递增/利爪涨完之后，后面每一张攻击牌的数都要跟着跳。 */
      if (e.dmg > 0 || e.add > 0 || e.hitAdd > 0 || e.pct > 0 || e.pw > 0) refreshPreview(e);

      paint();                  /* 先画（把 .act 亮起来），再炸数字 */


      /* 中间演出席：幻化类已经变成目标卡了，这一格要报**目标卡**的名字和星级，
         否则玩家会以为卡面显示错了。 */
      var eName = e.copyTo ? CARDS[e.copyTo.id].name : e.name;
      var eLv = e.copyTo ? e.copyTo.lv : e.lv;
      var lab = (e.slot + 1) + '号位 · ' + eName + (eLv > 1 ? ' ' + eLv + '★' : '');
      var sub = [];
      if (e.times > 1) sub.push(e.per + ' × ' + e.times + ' 连击');
      if (e.bonus > 0) sub.push('蓄能 +' + e.bonus + ' 连击');
      if (e.note) sub.push(e.note);
      if (e.coins) sub.push('+' + e.coins + ' 金币');
      if (e.reps > 0) sub.push('释放 ' + (e.reps + 1) + ' 次');
      if (e.ldUse > 0 && !(e.note||'').includes('消耗 ')) sub.push('蓄力 ' + e.ldUse + ' 层');
      /* 大字：有伤害显示伤害；追击 / 熔合（只有加成没伤害）显示"全体 +N"；
         焕生火苗显示"连击 +N"；其余才是空过。
         灰色只在真的什么都没发生时用 —— 这些有效的加成都不能灰。 */
      var mainTxt = e.dmg > 0 ? String(e.dmg)
        : (e.ld > 0 ? '蓄力 +' + e.ld
        : (e.pw > 0 ? '力量 +' + e.pw
          : (e.add > 0 ? '全体 +' + e.add
            : (e.hitAdd > 0 ? '连击 +' + e.hitAdd
              : (e.pct > 0 ? '伤害 +' + e.pct + '%' : '空 过')))));
      var indirect = e.dmg === 0 && !(e.add > 0) && !(e.hitAdd > 0) && !(e.pct > 0) &&
        !(e.pw > 0) && !(e.ld > 0);
      /* 回复、层数、后续规则均可生效。只有实际打出伤害才播攻击和跳字。 */
      setLabel(lab, sub.join(' · '));
      $('hitnum').classList.add('dim');
      var box=bslotEls[e.slot];
      if(box)box.classList.add('fire');
      var extra=CARDS[e.copyTo?e.copyTo.id:e.id];
      if(!e.dmg && indirect){
        mainTxt=extra.powerWarn?'力量增益':extra.powerExtraPct?'力量增幅':
          extra.loadExtraReps?'追加释放':'蓄力增幅';
      }
      function onLand(){
        if(my!==battleSeq)return;
        if(e.dmg>0){
          var before=tierCount(S.score,S.round);
          S.score=e.score;paintBattle();bumpScore();
          var nextTier=tierCount(S.score,S.round);
          if(nextTier>before)sound.battle('stageTier',{tier:nextTier});
        }else if(e.tgt && e.tgt.length){
          sprayTo(e.slot,e.tgt,QBUF[extra.q]||QBUF.gold)
        }
        setNum(mainTxt,false)
      }
      function onDone(){
        if(my!==battleSeq)return;
        if(box)box.classList.remove('fire');
        step()
      }
      if(stagePlayer)stagePlayer.perform(action,e,onLand,onDone);
      else{onLand();timers.push(setTimeout(onDone,ANIM))}
    }

    function begin(){
      if(my!==battleSeq)return;
      if(stagePlayer)stagePlayer.start(S.round);
      if(!playLog.some(animationFor)){
        shownActions=playLog.length;
        setStage('本回合结束',String(res.dmg),'本回合没有生效的卡牌',true);
        applyResult(res);return
      }
      function firstAction(){
        if(my!==battleSeq)return;
        if(pageTurn && pageTurn.fight){pageTurn.after=firstAction;return}
        if(morphs.length)morphStep();else step()
      }
      timers.push(setTimeout(firstAction,LEAD))
    }
    if(stagePlayer)stagePlayer.ready.then(begin,function(err){
      if(my!==battleSeq)return;
      console.error('战斗贴图加载失败',err);stagePlayer=null;begin()
    });else begin();


    /* 幻化类变身：把槽里的**卡面元素**整张换成目标卡（名字 / 图标 / 品质 / 数字全换），
       之后这一格看起来、数起来都和"直接装了一张那张卡"一模一样。
       ⚠️ 只动 DOM，不碰 S.deck / S.slots —— 回到备战页 paintPrep 一重建就变回幻化卡，
          这是"效果等同、身份不变"的唯一实现方式，别去改状态。
       ⚠️ 换完的元素必须保留 `.cf` 和 data-card / data-lv：setSlotVal 靠 baseValOf()
          从这两个属性反查基础伤害，换错属性黄字判断就全错。 */
    function morphStep() {
      if (my !== battleSeq) return;
      sound.battle('morph');
      var names = [];
      for (var k = 0; k < morphs.length; k++) {
        var e = morphs[k];
        var b = bslotEls[e.slot];
        var tc = CARDS[e.copyTo.id];
        if (!b || !tc) continue;
        var novo = cardEl(e.copyTo.id, e.copyTo.lv, { tight: true });
        novo.className += ' morph';
        var old = b.querySelector ? b.querySelector('.cf') : null;
        if (old && old.parentNode) old.parentNode.replaceChild(novo, old);
        else b.insertBefore(novo, b.firstChild || null);
        names.push(tc.name);
        floatNum(b, '幻化 → ' + tc.name, '#7A5CC0');
      }
      if (names.length) {
        /* 大数字固定写「变 身」两个字 —— 目标卡名太长（4 个字）在大字号下会折成两行，
           名单放进下面那行小字里。张数放在上方标签。 */
        setStage(names.length > 1 ? '幻化 ×' + names.length : '幻 化',
          '变 身', names.join(' · '), false);
      }
      timers.push(setTimeout(step, MORPH));
    }
  }

  /* 跳过演出：立刻把最终结果写进去（按 Esc 或点右下角"跳过"） */
  function skipBattle() {
    if (S.phase !== 'battle' || !S.lastRes) return;
    battleSeq++;             /* 作废排队的演出步，免得结算完又补演一遍 */
    clearTimers();
    $('bslots').querySelectorAll('.buffdot').forEach(function(el){el.remove()});
    bslotEls.forEach(function(el){if(el)el.classList.remove('fire','fed')});
    setStage('本回合结束', String(S.lastRes.dmg), '', false);
    applyResult(S.lastRes);
  }

  function applyResult(res) {
    if (S.phase !== 'battle') return;    /* 结果只算一次：重复触发（迟到的定时器）直接忽略 */
    battleSeq++;
    clearTimers();
    S.phase = 'result';
    S.step = -1;
    livePower = -1;            /* 演出结束，徽章回到读 S 两桶 */
    liveLoad = 0;              /* 蓄力回合结束清零（不进 S，结算面板不该还挂着它） */
    S.score = res.dmg;
    S.total += res.dmg;

    /* 跳过演出时，即时金币还没入过账，这里补上（已经入过的不重复加） */
    var rest = res.coins - S.earnCoins;
    if (rest > 0) S.coins += rest;
    S.earnCoins = res.coins;

    /* 力量回写：永久那份（基米巨人）落 S.power、跨回合保留；
       其余落 S.powerRound，下一回合开始由 nextRound 清掉。 */
    /* ⚠️ 封的是**总量**：先给永久桶，余下的额度才给本回合桶，
       否则两个桶各涨到 9999 就变成 19998 了。 */
    S.power = Math.min(MAX_POWER, (S.power || 0) + (res.powerKeep || 0));
    var powerLeft = MAX_POWER - S.power;
    S.powerRound = Math.min(powerLeft > 0 ? powerLeft : 0,
                            (S.powerRound || 0) + (res.powerTemp || 0));

    var tier = coinsFor(res.dmg, S.round);
    S.coins += tier;
    S.lastGain = res.coins + tier;

    /* 战斗里"获得"的卡（汇能指令 / 额外收获）在**结算后**才进手牌：
       本场结算已经算完，它们从下一回合开始用。 */
    (res.gain || []).forEach(function (g) { addCard(g.id, g.lv); });

    paint();
    showResult(res);
  }

  /* ---------- 回合推进 ---------- */

  /* 「重开本回合」的存档点：每回合开始（事件还没抽）把整个 S 存一份。
     ⚠️ 存的是**事件抽取之前**的状态，所以重开时会重新抽事件、重新摇货架 ——
        这正是用户要的"商店的商品和事件也会随重开变化"。 */
  function snapRound() {
    if (!S) { roundSnap = null; return; }
    try { roundSnap = JSON.stringify(S); } catch (e) { roundSnap = null; }
  }

  /* 重开本回合（v0.8.43）：回到这一回合刚开始的样子，然后从**事件选择**重来一遍。
     本地打开和内网联机都能用（它跟协议无关，只是一次状态回滚）。
     做的事：
       ① battleSeq++ 作废还在排队的演出（战斗中直接点重开也不会被旧的 step 追上）；
       ② 把 S 整体换回快照 —— 金币 / 卡组 / 槽位 / 蓄能 / 商店锁池 / 事件给的免费刷新等一起回滚；
       ③ phase 回 prep、清掉演出游标，重新 paint + openEvents()（事件重抽、货架随后重摇）。
     ⚠️ 教程模式（TUTO）不挂这个按钮：教程的步骤机是按固定流程推进的，中途回滚会把引导打乱。 */
  function restartRound() {
    if (!S || !roundSnap) return false;
    var snap;
    try { snap = JSON.parse(roundSnap); } catch (e) { return false; }
    battleSeq++;
    clearTimers();
    Object.assign(S, snap);
    S.phase = 'prep';
    S.step = -1;
    S.pending = 0;
    S.targeting = 0;
    S.sellMode = false;
    S.lastRes = null;
    hideMask();
    paint();
    openEvents();
    return true;
  }

  function nextRound() {
    if (S.phase !== 'result') return false;
    hideMask();
    if (S.round >= TOTAL_ROUNDS) { S.phase = 'over'; showFinal(); paint(); return true; }
    if (!pageTurn) sound.play('back');
    S.round++;
    S.phase = 'prep';
    S.score = 0;
    /* 力量：临时那份过回合清空（基米巨人给的永久那份在 S.power 里，留着） */
    S.powerRound = 0;
    S.step = -1;
    S.pending = 0;
    S.targeting = 0;
    S.sellMode = false;
    S.earnCoins = 0;
    S.lastRes = null;
    /* 出战顺序**跨回合保留**（用户 2026-10-26：「构筑好之后打一场，卡牌不要全部回到卡组，
       保持上次战斗的顺序」）—— 不用每回合重新摆一遍。
       · 只清掉"已经不在卡组里"的 uid（被合成 / 卖掉 / 升级换卡的情况），其余原样留着；
         新解锁的槽位自然是空的。
       · ⚠️ **教程模式例外**：tuto=1 时照旧清空 —— 教程第 13 步教的就是"槽位每回合会清空"，
         这里跟着保留的话，那一课就说不通了。 */
    if (TUTO) {
      for (var i = 0; i < S.slots.length; i++) S.slots[i] = null;
    } else {
      for (var k = 0; k < S.slots.length; k++) {
        if (S.slots[k] && !cardById(S.slots[k])) S.slots[k] = null;
      }
    }

    /* 事件带来的东西**每回合重算**（shopFilter 除外，那是礼盒的整局效果）。
       货架先清空 —— 等玩家选完事件，由 chooseEvent 决定开不开、要摇什么货。 */
    S.event = null;
    S.events = [];
    S.shopOn = false;
    S.freeReroll = 0;
    S.buyCopy = 0;
    S.shopMinQ = null;
    S.shop = null;

    paint();
    snapRound();          /* 每回合开始都存一份 —— "重开本回合"就是回到这里 */
    openEvents();
    return true;
  }

  /* ⚠️ 已废弃：商店不再按回合号开放（改由事件给）。只给 `__cards.isShopRound` 留着。 */
  function isShopRound(r) { return SHOP_ROUNDS.indexOf(r) >= 0; }

  /* 本回合能不能进商店。**唯一判据是 S.shopOn**（事件给的），
     所有"要不要开商店"的地方都走这里，别直接摸 S.shopOn 或回合号。 */
  function shopAvailable() {
    if (SHOP_ALWAYS) return true;      /* 调试开关，正式为 false */
    return !!(S && S.shopOn);
  }

  /* ---------- 事件：抽两个、选一个 ---------- */

  /* 从本回合的候选池里**不重复**抽。池子不足时有多少给多少。
     ⚠️ 第 1 回合**全部上桌**（v0.8.26）：加了糖果礼盒之后候选有 3 个，
        还按"抽 2 个"的话会有局从头到尾见不到糖果礼盒，等于那 9 张卡不存在。
        其余回合照旧抽 2 个。 */
  function rollEvents(round) {
    var pool = (ROUND_EVENTS[round] || []).slice(), out = [];
    var want = round === 1 ? pool.length : 2;
    while (out.length < want && pool.length) {
      out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    }
    return out;
  }

  /* 回合开始：抽好两个事件并弹面板。
     ⚠️ 这是**玩法流程**，不是提示 —— newGame / nextRound / 实验室跳回合都必须走它。 */
  function openEvents() {
    if (!S) return;
    /* 教程：第 1 回合两个选项**都换成礼盒**（保证一定拿到卡，不然可能选了夜市没牌可打）；
       第 2 回合直接跳过事件，把商店开出来当教材。 */
    if (TUTO) {
      if (S.round >= 2) {
        S.events = []; S.pickOpen = false; S.event = null;
        S.shopOn = true;
        S.coins = Math.max(S.coins, 8);
        /* 手上保证有一对「同名同星」—— 不然"拖过去合成"那一步没东西可教。
           礼盒发的是随机三张，撞不上太正常了。 */
        if (!tutoHasPair() && S.deck.length) addCard(S.deck[0].id, S.deck[0].lv || 1);
        paint();
        return;
      }
      S.events = ['giftFire', 'giftMissile'];
      S.pickOpen = true;
      paint();
      showEventPanel();
      return;
    }
    S.events = rollEvents(S.round);
    S.pickOpen = S.events.length > 1;
    paint();
    if (S.events.length === 1) chooseEvent(S.events[0]);
    else showEventPanel();
  }

  /* 某一分类的全部灰色卡（礼盒发的三张必须是灰的） */
  function grayOf(minor) {
    return Object.keys(CARDS).filter(function (id) {
      return CARDS[id].q === 'gray' && CARDS[id].minor === minor;
    });
  }

  /* 回合事件只展示公开效果，数值从 EVENTS 读取。 */
  var EVENT_GIFTS = {
    giftFire: ['fire', '#ff9573'], giftMissile: ['missile', '#8bd6ff'],
    giftCandy: ['candy', '#ffacd0'], giftKimi: ['kimi', '#7ce3ce'],
    giftMight: ['might', '#ffca49']
  };
  function eventOption(id) {
    var e = EVENTS[id], gift = EVENT_GIFTS[id], art, tint, main, sub;
    if (gift) {
      art = 'ev-art-' + gift[0];
      tint = gift[1];
      main = '<strong>2 张' + e.minor + '牌</strong><i> + </i><span>1 张随机牌</span>';
      sub = '<span>商店' + e.minor + '牌</span><span>出现率大幅提升</span>';
    } else {
      sub = '开启一轮商店';
      if (e.coins) {
        art = 'jd-coin'; tint = '#ffce47';
        main = '额外获得 <strong>' + e.coins + ' 金币</strong>';
      } else if (e.free) {
        art = 'ev-art-refresh'; tint = '#75e3c5';
        main = '额外获得 <strong>' + e.free + ' 次免费刷新</strong>';
      } else if (e.copy) {
        art = 'ev-art-copy'; tint = '#98daff';
        main = '前 <strong>' + e.copy + ' 张</strong> 买一送一';
      } else if (e.minQ) {
        var gold = e.minQ === 'gold';
        art = 'ev-art-' + e.minQ; tint = gold ? '#ffce47' : '#cda1ff';
        main = '每次刷新至少 <strong>1 张' + (gold ? '金卡' : '紫卡或金卡') + '</strong>';
      } else {
        art = 'jd-harvest'; tint = '#ffce47'; main = e.desc; sub = '';
      }
    }
    return '<button class="ev" type="button" data-ev="' + id + '" style="--tint:' + tint +
      '" aria-label="' + e.name + '，' + e.desc + '">' +
      '<span class="ev-picture" aria-hidden="true"><svg viewBox="0 0 240 160"><use href="#' + art + '"/></svg></span>' +
      '<b class="ev-name">' + e.name + '</b>' +
      '<span class="ev-detail"><span class="ev-reward">' + main + '</span>' +
      '<span class="ev-effect">' + sub + '</span></span></button>';
  }

  function showEventPanel() {
    var gift = EVENTS[S.events[0]] && EVENTS[S.events[0]].kind === 'gift';
    var h = '<section class="ev-sheet' + (gift ? ' ev-gifts' : '') + (S.events.length > 2 ? ' ev-wide' : '') +
      (TUTO ? ' ev-lesson' : '') + '" role="dialog" aria-labelledby="ev-title">' +
      '<header><span class="ev-round">第 <em>' + S.round + '</em> / ' + TOTAL_ROUNDS + ' 回合</span>' +
      '<h2 id="ev-title">选择事件</h2>' +
      '<svg class="ev-hero" aria-hidden="true" viewBox="0 0 540 216" preserveAspectRatio="xMaxYMax meet" fill="none" stroke-linecap="round" stroke-linejoin="round"><use href="#ev-hero-ink"/></svg></header>' +
      '<div class="evs">' + S.events.map(eventOption).join('') + '</div></section>';
    elPanel.innerHTML = h;
    elMask.classList.add('on');
    var btns = elPanel.querySelectorAll('[data-ev]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        chooseEvent(this.getAttribute('data-ev'));
      });
    }
  }

  /* 选事件 + 立刻生效。礼盒发卡，其余开商店并加增益。 */
  function chooseEvent(id) {
    var e = EVENTS[id];
    if (!e || !S) return false;

    S.event = id;
    S.pickOpen = false;

    if (e.kind === 'gift') {
      /* 「1 张随机 + 2 张本系」，三张**必定灰色**、且**不会出现对家分类**：
         第一张从「通用灰 + 本系灰」里抽，后两张只从本系灰里抽（可重复）。 */
      var mine = grayOf(e.minor);
      var any = grayOf('通用').concat(mine);
      addCard(any[Math.floor(rng() * any.length)], 1);
      for (var i = 0; i < 2; i++) addCard(mine[Math.floor(rng() * mine.length)], 1);
      /* 整局锁商店池（用户文案是"选择这个之后"）。弱于 S.shopFilter 的只有下一局的 newGame。 */
      S.shopFilter = e.minor;
      S.shopOn = false;
    } else {
      S.shopOn = true;
      if (e.coins) S.coins += e.coins;
      if (e.free) S.freeReroll += e.free;
      if (e.copy) S.buyCopy = e.copy;
      if (e.minQ) S.shopMinQ = e.minQ;
      S.shop = rollShop();       /* 先把货摇好，点"商店"就能看到 */
    }

    sound.play('deal');
    hideMask();
    paint();
    return true;
  }

  /* 备战屏左上角那枚事件徽章：事件名 + 这一回合还剩多少增益。没有事件时返回空串。 */
  function eventChipText() {
    if (!S || !S.event || !EVENTS[S.event]) return '';
    var e = EVENTS[S.event], tail = [];
    if (S.freeReroll > 0) tail.push('免费刷新 ' + S.freeReroll);
    if (S.buyCopy > 0) tail.push('买一送一 ' + S.buyCopy);
    if (S.shopOn && S.shopMinQ) tail.push(S.shopMinQ === 'gold' ? '金卡必现' : '紫卡必现');
    if (S.shopFilter) tail.push('商店：通用 + ' + S.shopFilter);
    return e.name + (tail.length ? '　' + tail.join(' · ') : '');
  }

  /* ---------- 商店 ---------- */

  /* 货架：从**全部卡牌**里抽 3 张不重复的 —— 所有卡都有可能上货架（含小火苗 /
     新生之焰这种进化链上的卡，买到就等于省了一次合成）。
     唯一保留的软约束：**至少一张是打得出伤害的牌**。全随机时会摇出
     「磨刀石 + 号角 + 烈焰」这种三张全是增益的货架，玩家花了钱卡组里却
     一张能打人的都没多，后期直接卡死（_sim_cards.js 跑出来的，不是玩家菜）。
     ⚠️ 「有伤害」只能写 `!!CARDS[id].dmg` —— dmg 是数组，
        `dmg > 0` 永远 false，货架会一张攻击牌都没有。 */
  /* 按**品质概率**从 bag 里抽一张，抽中即从 bag 移除（保证一次刷新三格不重复）。
     needDmg = true 时只在"有伤害的卡"里挑（攻击牌保底用），但用的还是同一份权重。
     —— 某一档在当前池里已经空了（事件锁池 / 前面几格抽光 / 该档没有攻击牌），
        把它的权重清零后**重新归一化再抽**：不会把别的品质顶上来充数，也不会永远卡住。
     —— 四档全点不着才退化成随便抽一张（理论上到不了，留着防货架空位）。 */
  function pickShopCard(bag, odds, needDmg) {
    for (var tries = 0; tries < QS.length; tries++) {
      var w = [], tot = 0, k, q;
      for (k = 0; k < QS.length; k++) {
        q = QS[k];
        w[k] = odds[q] || 0;
        tot += w[k];
      }
      if (tot <= 0) break;
      var r = rng() * tot, sel = null;
      for (k = 0; k < QS.length; k++) {
        r -= w[k];
        if (r < 0 && w[k] > 0) { sel = QS[k]; break; }
      }
      /* 浮点兜底：r 正好等于 tot 时扫不到，取最后一个非零档 */
      if (!sel) { for (k = QS.length - 1; k >= 0; k--) if (w[k] > 0) { sel = QS[k]; break; } }
      if (!sel) break;

      var cand = [];
      for (k = 0; k < bag.length; k++) {
        var cid = bag[k];
        if (CARDS[cid].q !== sel) continue;
        if (needDmg && !CARDS[cid].dmg) continue;
        cand.push(cid);
      }
      if (cand.length) {
        var pick = cand[Math.floor(rng() * cand.length)];
        bag.splice(bag.indexOf(pick), 1);
        return pick;
      }

      /* 这一档空了：复制一份权重、把它清零，下一轮重新归一化。
         ⚠️ SHOP_ODDS 是常量，绝不能就地改它。 */
      var o2 = {};
      for (k = 0; k < QS.length; k++) o2[QS[k]] = odds[QS[k]] || 0;
      o2[sel] = 0;
      odds = o2;
    }
    for (var z = 0; z < bag.length; z++) {
      if (!needDmg || CARDS[bag[z]].dmg) {
        var f = bag[z];
        bag.splice(z, 1);
        return f;
      }
    }
    return null;
  }

  function rollShop() {
    /* 池子先按事件过滤：礼盒把商店锁成「通用 + 本系」。
       ⚠️ 过滤只在**抽之前**做一次（ids / bag 用同一份），否则保底那几步会挑回被排除的卡。 */
    var ids = Object.keys(CARDS).filter(function (id) {
      if (!S || !S.shopFilter) return true;
      var mn = CARDS[id].minor;
      return mn === '通用' || mn === S.shopFilter;
    });
    var hasDmg = function (id) { return !!CARDS[id].dmg; };
    var odds = shopOdds(S ? S.round : 1);
    var picked = [], bag = ids.slice(), i;

    /* 三格：**每格先按本回合的品质概率定品质**，再在该品质里等概率挑一张。
       ⚠️ 别退回"全池均匀随机"（v0.8.8 之前的做法）—— 那样品质分布完全不受控，
          紫金全靠卡池占比碰运气，R2 也可能刷出金卡。 */
    for (i = 0; i < 3 && bag.length; i++) {
      var got = pickShopCard(bag, odds, false);
      if (got) picked.push(got);
    }

    /* 保底 ①：三张都没伤害 → 用**同一份品质权重**在攻击牌里挑一张替换一格。
       此时 picked 里没有攻击牌，新抽的又从 bag 里拿，所以不会和另外两格重复。 */
    var anyAtk = false;
    for (i = 0; i < picked.length; i++) if (hasDmg(picked[i])) anyAtk = true;
    if (picked.length && !anyAtk) {
      var atkId = pickShopCard(bag, odds, true);
      if (atkId) picked[Math.floor(rng() * picked.length)] = atkId;
    }

    /* 保底 ②：A级必现 / S级必现 —— 三格里至少一张够品质。
       放在攻击牌保底**之后**，替换时优先挑「不是攻击牌」的那一格，
       免得刚补好的攻击牌又被换掉（两个保底互相打架）。 */
    var minQ = S && S.shopMinQ;
    if (minQ && picked.length) {
      var okQ = minQ === 'gold' ? ['gold'] : ['purple', 'gold'];
      var hasQ = false;
      for (i = 0; i < picked.length; i++) if (okQ.indexOf(CARDS[picked[i]].q) >= 0) hasQ = true;
      if (!hasQ) {
        var cand = ids.filter(function (id) {
          return okQ.indexOf(CARDS[id].q) >= 0 && picked.indexOf(id) < 0;
        });
        if (cand.length) {
          var at = -1;
          for (i = 0; i < picked.length; i++) {
            if (!hasDmg(picked[i])) { at = i; break; }
          }
          if (at < 0) at = Math.floor(rng() * picked.length);
          picked[at] = cand[Math.floor(rng() * cand.length)];
        }
      }
    }

    return picked.map(function (id) {
      /* ⚠️ **商店只卖 1 星**（用户 2026-10-26 设定）：
         货架上永远是该卡的最低等级，价格也只按品质走、不跟等级挂钩。
         以后真要卖高级卡，就改这里的 lv —— 价格得另外加字段，别拿 PRICE 凑。 */
      return { id: id, lv: 1, price: PRICE[CARDS[id].q] || 2, sold: false };
    });
  }

  /* 进商店 = 切到商店屏（phase 改成 shop，屏幕归属由它派生）。
     只有商店回合、且当前在备战阶段才进得去。 */
  function openShop() {
    if (S.phase !== 'prep') return false;
    if (!shopAvailable()) return false;
    if (!S.shop) S.shop = rollShop();
    S.pending = 0;               /* 手上捏着的牌放掉，回来时不会莫名其妙选中一张 */
    S.sellMode = false;
    S.phase = 'shop';
    sound.play('shop');
    paint();
    return true;
  }

  /* 左下角"备战"：回备战屏。货架**留着**（还能再进来，已买的还是已售） */
  function closeShop() {
    if (S.phase !== 'shop') return false;
    S.phase = 'prep';
    sound.play('back');
    paint();
    return true;
  }

  function rerollCost() { return REROLL_COST; }   /* 固定价，不看刷了几次 */

  function rerollShop() {
    if (S.phase !== 'shop') return false;
    /* 免费刷新（四新 / 十新夜市）先扣次数，扣完才花钱；钱不够就刷不动 */
    if (S.freeReroll > 0) {
      S.freeReroll--;
    } else {
      var cost = rerollCost();
      if (S.coins < cost) return false;
      S.coins -= cost;
    }
    S.shop = rollShop();         /* 已买的卡不会回来：整架重摇 */
    sound.play('refresh');
    paint();
    return true;
  }

  function buyOffer(k) {
    if (S.phase !== 'shop') return false;
    if (!S.shop || !S.shop[k]) return false;
    var o = S.shop[k];
    if (o.sold || S.coins < o.price) return false;
    S.coins -= o.price;
    o.sold = true;
    addCard(o.id, o.lv || 1);
    /* 三购复制：前 N 次购买各额外送一张**同名同星**（货架现在恒为 1 星，但别写死） */
    if (S.buyCopy > 0) { S.buyCopy--; addCard(o.id, o.lv || 1); }
    sound.play('buy', {gold:CARDS[o.id].q === 'gold'});
    paint();
    return true;
  }

  /* ---------- 出售 ----------
     卖出价 = `SELL[品质][等级-1]`（灰 2/3/6/12、蓝 3/5/9/18、紫 4/6/12/24、金 5/8/16/32，四档）。
     **飞弹系的两张积蓄卡例外**：不给币，换成「蓄能」——
       动能积蓄：固定层数（sellCharge）
       精准积蓄：**当前蓄能的百分比**（sellChargePct），所以蓄能越厚它越值钱
     ⚠️ 三者都走这一个函数，别在 sellCard / 界面里再各自判一次。
     base 参数只为测试用（不传就读当前 S.charge）。 */
  function sellValue(id, lv, base) {
    var c = CARDS[id];
    if (!c) return { coins: 0, charge: 0 };
    /* noLv 卡（小火苗这种）永远只有 1 星。夹一下，免得外面递进来一个 3★
       就让出售区报出「+6 金币」、实际到手却是 1★ 的 +2 —— 报价必须等于到手。 */
    if (c.noLv) lv = 1;
    var from = base === undefined ? (S ? S.charge : 0) : base;

    /* 蓄势技巧：换的是**卡**，不是币也不是蓄能（拿到手还得自己再卖一次） */
    if (c.sellGain) {
      var gl = c.sellGain.lv[lvIdx(c.sellGain.lv, lv)];
      if (gl === undefined) gl = c.sellGain.lv[0];
      return { coins: 0, charge: 0, gain: c.sellGain.n, gainLv: gl };
    }
    if (c.sellChargePct) {
      var p = c.sellChargePct[lvIdx(c.sellChargePct, lv)];
      if (p === undefined) p = c.sellChargePct[0];
      /* 向下取整：宁可少给一点，也别让百分比在高蓄能时膨胀成无限层 */
      return { coins: 0, charge: Math.floor(from * p / 100), pct: p };
    }
    if (c.sellCharge) {
      var n = c.sellCharge[lvIdx(c.sellCharge, lv)];
      return { coins: 0, charge: n === undefined ? c.sellCharge[0] : n };
    }
    /* 普通卡：按品质 × 等级查表。**四星单独一档**（2026-10-27 用户给的 4 档价），
       所以这里用**真实等级**取下标，不能走 dataIdx（那个会把 4★ 夹回 3★）。 */
    var row = SELL[c.q] || SELL.gray;
    var k = Math.max(1, Math.min(MAX_LV, lv || 1)) - 1;
    var sv = row[k];
    return { coins: sv === undefined ? row[0] : sv, charge: 0 };
  }

  /* 出售模式下卡片 title 用的文案 —— 让玩家（尤其是百分比卡）卖之前就知道能拿到什么 */
  function sellText(id, lv) {
    var v = sellValue(id, lv);
    /* 蓄能已满时诚实地告诉他"卖了也不涨"，否则玩家会以为白卖了 */
    var full = !!(S && (S.charge || 0) >= MAX_CHARGE);
    if (v.gain) return '出售：获得 ' + v.gain + ' 张“积蓄”的 ' + v.gainLv + ' 星版本';
    if (v.pct) {
      if (full) return '出售：蓄能已满（' + MAX_CHARGE + ' 层），卖了也不涨';
      return v.charge > 0
        ? '出售：蓄能 +' + v.charge + '（当前蓄能的 ' + v.pct + '%）'
        : '出售：蓄能 +0（占当前蓄能的 ' + v.pct + '%，蓄能太低）';
    }
    if (v.charge > 0) {
      if (full) return '出售：蓄能已满（' + MAX_CHARGE + ' 层），卖了也不涨';
      return '出售：蓄能 +' + v.charge;
    }
    return '出售：+' + v.coins + ' 金币';
  }

  /* 出售区的"报价"：把 sellValue 的结果翻成一句话 + 一个色标。
     ⚠️ 判定一律复用 sellValue，这里不许再分一次支（尤其是积蓄系和蓄势技巧）——
        否则界面报的价和真正到手的东西会不一致。 */
  function sellOffer(id, lv) {
    var v = sellValue(id, lv);
    var full = !!(S && (S.charge || 0) >= MAX_CHARGE);
    if (v.gain) return { t: '获得 ' + v.gain + ' 张积蓄（' + v.gainLv + '★）', cls: 'chg' };
    if (v.pct || v.charge) {
      if (full) return { t: '蓄能已满 ' + MAX_CHARGE + ' 层，卖了也不涨', cls: 'full' };
      return { t: '蓄能 +' + v.charge + (v.pct ? '（当前蓄能的 ' + v.pct + '%）' : ''), cls: 'chg' };
    }
    return { t: '+' + v.coins + ' 金币', cls: '' };
  }

  function sellCard(uid) {
    if (S.phase !== 'prep') return false;
    var c = cardById(uid);
    if (!c) return false;
    var v = sellValue(c.id, c.lv);
    var at = inSlot(uid);
    if (at >= 0) S.slots[at] = null;
    for (var i = 0; i < S.deck.length; i++) {
      if (S.deck[i].uid === uid) { S.deck.splice(i, 1); break; }
    }
    S.coins += v.coins;
    addCharge(v.charge);           /* 夹在 MAX_CHARGE 内，蓄能溢出时多的部分直接丢 */
    /* 蓄势技巧：随机 3 张「积蓄」直接进手牌（和 汇能指令/额外收获 一样，先入卡组，
       下一回合才可能上场）。随机源用全局 rng，测试里换种子就能复现。 */
    if (v.gain) {
      var pool = CARDS[c.id].sellGain.pool;
      for (var k = 0; k < v.gain; k++) {
        addCard(pool[Math.floor(rng() * pool.length)], v.gainLv);
      }
    }
    if (S.pending === uid) S.pending = 0;
    if (S.targeting === uid) S.targeting = 0;
    sound.play(v.coins ? 'sell' : 'buff');
    paint();
    return true;
  }

  /* 开关出售模式。开着的时点卡 = 卖掉，所以顺手把"捏着的牌 / 挑目标"清掉，
     否则一进出售模式还留着上一轮的选中状态，点一下会先卖掉刚选的那张以外的卡。 */
  function toggleSell(on) {
    if (S.phase !== 'prep') return false;
    S.sellMode = on === undefined ? !S.sellMode : !!on;
    if (S.sellMode) { S.pending = 0; S.targeting = 0; }
    paint();
    return true;
  }

  /* ============================================================
     四、DOM
     ============================================================ */

  var $ = function (id) { return document.getElementById(id); };
  var elSlots = $('slots'), elHand = $('hand'), elMask = $('mask'), elPanel = $('panel');
  var elBslots = $('bslots'), elShelf = $('shelf');
  /* 电脑端的出售区（触屏整个隐藏，见 CSS 的 pointer:coarse 段） */
  var elSell = $('sellzone'), elSzCard = $('sz-card'), elSzVal = $('sz-val');
  var slotEls = [];        /* 备战屏的槽位 DOM */
  var shownActions = 0;      /* 只用于界面计数，空槽不占次数，重复出手逐次计入。 */
  var bslotEls = [];       /* 出战屏的槽位 DOM（演出的飘字挂在这里） */

  /* 把演出倍率推给 CSS：飘字 / 冲击圈 / 弹数字的 animation-duration 都是
     calc(… * var(--spd))，靠这一个变量跟 SPEED 一起走。 */
  (function () {
    var de = document.documentElement;
    if (de && de.style && de.style.setProperty) de.style.setProperty('--spd', SPEED);
  })();

  /* ---------- 两屏切换 ---------- */

  /* 屏幕归属是**派生**的：prep 归备战屏，shop 归商店屏，其余阶段
     （出战 / 结算 / 通关）全部留在出战屏 —— 结算面板是盖在擂台上的一层，不是第四屏。
     所以不需要往 S 里再存一个 screen 字段，也就不会出现两者打架的情况。 */
  function screenOf(phase) {
    if (phase === 'shop') return 'shop';
    return phase === 'prep' ? 'prep' : 'battle';
  }

  function syncScreen() {
    /* 测试环境是假 DOM，没有 body，这里兜一下 */
    var b = document.body;
    if (!b || !b.classList) return;
    var scr = screenOf(S.phase);
    if (!LB_PAGE) sound.setScreen(scr);
    b.classList.toggle('battle', scr === 'battle');
    b.classList.toggle('shop', scr === 'shop');
  }

  /* ---------- 卡面渲染（与 _codex.html 同一套规则） ---------- */

  var STAR = '<svg><use href="#ic-star"/></svg>';

  /* 左上角数值的统一格式：`27×2`。
     ⚠️ 连击数 **1 也要写 ×1**（用户 2026-10-26 要求）—— 以前只写伤害，
        而后续会有"直接加连击数"的 buff，战斗中这个数字要能当场变大，
        不写 ×1 就完全看不出变化。
     up（可选）= { per, hit }：哪一部分比**卡面基础值**高了，就把那一部分染成黄色。
       两个都不高时**返回的字符串和不传 up 完全一样**（不加空 span），
       这样 setSlotVal 的 `innerHTML === next` 比较不会因为包了一层而误判成"变了"。 */
  function fmtDmg(per, times, up) {
    if (per === undefined || per === null || per === '') return '';
    var t = (times === undefined || times === null) ? 1 : times;
    var hp = !!(up && up.per), ht = !!(up && up.hit);
    /* 数字长度分档缩字号（v0.8.38）：上限放开到 9999999×1001 之后，
       "9999999×1001" 有 12 个字符，按原字号会顶穿卡片右边界、压到星星上。
       ⚠️ 用**字符数**判档、不量宽度：卡面会在备战/商店/图鉴/出战四种尺寸下渲染，
          而且演出里 setSlotVal 是逐张调的，每次量宽（强制回流）会明显卡顿。 */
    var n = String(per).length + String(t).length;
    /* v0.8.65 删掉封顶之后，数字还能更长（十几位），所以多一档 f3。 */
    var fit = n >= 16 ? ' f3' : (n >= 12 ? ' f2' : (n >= 8 ? ' f1' : ''));
    return '<span class="dm' + fit + '" style="--digits:' + n + '">' +
      (hp ? '<span class="vup">' + per + '</span>' : per) +
      '<i' + (ht ? ' class="vup"' : '') + '>×' + t + '</i></span>';
  }

  /* 卡面**基础值**：槽位里那张卡的原始伤害 / 连击数。
     从 cardEl 落在 DOM 上的 data-card / data-lv 反查（别再往槽位上存一份，
     存了就得跟着升级、合并一起更新，迟早漂移）。
     拿不到（空槽 / 无伤害卡）返回 null —— 调用方按"没被提升"处理。 */
  function baseValOf(slot) {
    var b = bslotEls[slot];
    if (!b || !b.querySelector) return null;
    var cf = b.querySelector('.cf');
    if (!cf || !cf.getAttribute) return null;
    var c = CARDS[cf.getAttribute('data-card')];
    var lv = Number(cf.getAttribute('data-lv')) || 1;
    if (!c || !c.dmg) return null;
    var n = c.dmg[dataIdx(lv)];
    if (n === undefined) return null;
    return { per: n, times: hitsOf(c, lv) };
  }

  /* ov（可选）= { per, times }：演出中要显示"实际打出值"时传它。
     不传就是卡面基础值（备战页 / 队列初始态用这个）。 */
  function dmgHtml(c, lv, ov) {
    if (ov && ov.per !== undefined) return fmtDmg(ov.per, ov.times);
    if (!c.dmg || !lv) return '';
    var n = c.dmg[dataIdx(lv)];
    if (n === undefined) return '';
    return fmtDmg(n, hitsOf(c, lv));   /* 连击数可以按等级不同（额外收获 2/2/3） */
  }

  /* 星级：1~3 星一颗单色星；4 星是**四颗彩色星**。
     can4 = 这张卡的 maxLv >= 4 时，**3 星**要多画一颗**暗色空位**，
     告诉玩家"它还能升一星"（否则玩家永远不知道新出的四星存在）。
     ⚠️ 空位只在 3 星出现（用户 2026-10-27 指定），1~2 星不画 —— 免得看着像"已经有 4 星了"。 */
  function starsHtml(lv, can4) {
    var s = '';
    for (var i = 0; i < lv; i++) {
      /* 四星：四颗**彩色**星（红 / 橙 / 绿 / 蓝），和 1~3 星的单色区分开 ——
         这是玩家唯一能一眼认出"这张牌会额外释放一次"的标记。
         1~3 星还是原来那颗，走父级的 `--star`，一个字都没改。 */
      s += lv >= 4 ? '<svg class="st4 c' + (i + 1) + '"><use href="#ic-star"/></svg>' : STAR;
    }
    if (can4 && lv === 3) s += '<svg class="st4 ghost" title="可升到 4 星"><use href="#ic-star"/></svg>';
    return s;
  }

  /* 描述里的 {1/2/3} → 按等级取第几个。
     ⚠️ 必须在 emphasize() **之前**跑：先换数字，再包名词。 */
  var LV_RE = /\{([^{}]*)\}/g;
  function levelText(s, lv) {
    /* 占位 `{4/8/16}` **写几档就用几档**，星级超了取最后一档。
       ⚠️ 不能直接写 (lv||1)-1：只有 3 档的卡到了 4★ 会取到 parts[3] = undefined，
          再被下面的兜底静默换成 parts[0] —— 四星卡面就写着 1★ 的数
          （无尽火力四星显示 +4、实际打 +16，v0.8.33 用户报的）。
       现在 `pick = min(lv, 档数) - 1`：3 档的卡四星读第 3 档（和以前一样），
       真要给四星单独一个数就在占位里写第 4 档（动能积蓄 / 精准积蓄）。 */
    var n = lv || 1;
    return s.replace(LV_RE, function (whole, body) {
      var parts = body.split('/');
      var pick = Math.min(n, parts.length) - 1;
      if (pick < 0) pick = 0;
      return (parts[pick] !== undefined ? parts[pick] : parts[0]).trim();
    });
  }

  /* 描述里用引号包住的词 → 可悬停的名词。中英文两套引号都认。
     ⚠️ 必须在外面再包一层 .cf-desc-in：.cf-desc 是 flex 容器，
        文字和 span 会被拆成并排的几个 flex item，句子就断了。 */
  var KW_RE = /[“「]([^”」]{1,12})[”」]/g;
  function emphasize(s) {
    return s.replace(KW_RE, function (whole, word) {
      return '<span class="kw" data-kw="' + word + '">' + whole + '</span>';
    });
  }

  /* 只修饰卡面呈现，不改原始效果文本与关键词节点。 */
  function printEffect(text) {
    return emphasize(text).replace(/([+x]?\d+(?:\.\d+)?%?)/g, '<strong class="num">$1</strong>')
      .replace(/(<strong class="num">[^<]+<\/strong>)([点层张枚星])/g, '<span class="cf-unit">$1$2</span>')
      .replace(/【([^】]{1,6})】/g, '<span class="term">$&</span>');
  }

  function celebrateCard(uid) {
    if (!document.querySelector || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var el = document.querySelector('#slots .cf[data-uid="' + uid + '"],#hand .cf[data-uid="' + uid + '"]');
    if (!el || !el.animate) return;
    el.animate([
      { transform: 'scale(.91)', filter: 'brightness(1.6)' },
      { transform: 'scale(1.045) rotate(1.5deg)', filter: 'brightness(1.15)', offset: .42 },
      { transform: 'scale(1)', filter: 'brightness(1)' }
    ], {duration: 430, easing:'ease-out'});
    var stars = el.querySelector('.cf-stars');
    if (stars) stars.animate([{transform:'scale(.65)'},{transform:'scale(1.24)'},{transform:'scale(1)'}],
      {duration:420, easing:'ease-out', delay:55});
  }


  // 从原有 symbol 引用各个图层，低星沿用原来的整幅插画。
  var liveArt = {
    promo: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-promo-1"/><g transform="translate(121 85) rotate(0) scale(1.32)"><g class="motion" style="--motion:inkWing;--period:1.58s;--offset:0s;transform-origin:-28px 5px"><use href="#ink-promo-2"/></g><g class="motion" style="--motion:inkOtherWing;--period:1.58s;--offset:0s;transform-origin:28px 5px"><use href="#ink-promo-3"/></g></g><g class="motion" style="--motion:inkRise;--period:2.6s;--offset:0s;transform-origin:120px 82px"><g transform="translate(120 82) rotate(-6) scale(1.19)"><use href="#ink-promo-4"/><g class="motion" style="--motion:inkUp;--period:2.6s;--offset:0s;transform-origin:0px 0px"><use href="#ink-promo-5"/></g><use href="#ink-promo-6"/></g></g><g class="motion" style="--motion:inkBeat;--period:2.6s;--offset:0s;transform-origin:175px 55px"><use href="#ink-promo-7"/></g><g class="motion" style="--motion:inkBeat;--period:2.6s;--offset:0.24s;transform-origin:55px 47px"><use href="#ink-promo-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-promo-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-promo-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-promo-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-promo-12"/></g></svg>',
    patch: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-patch-1"/><g class="motion" style="--motion:inkNod;--period:2.5s;--offset:0s;transform-origin:115px 90px"><g transform="translate(115 90) rotate(-28) scale(1.07)"><use href="#ink-patch-2"/><g class="motion" style="--motion:inkBeat;--period:1.7s;--offset:0s;transform-origin:0px 0px"><use href="#ink-patch-3"/></g></g></g><g class="motion" style="--motion:inkBounce;--period:2.5s;--offset:0s;transform-origin:62px 64px"><use href="#ink-patch-4"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:0.0s;transform-origin:51.0px 105.0px"><use href="#ink-patch-5"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:0.63s;transform-origin:173.0px 104.0px"><use href="#ink-patch-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:1.26s;transform-origin:33.0px 58.0px"><use href="#ink-patch-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:1.8900000000000001s;transform-origin:205.0px 111.0px"><use href="#ink-patch-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:2.52s;transform-origin:181.0px 40.0px"><use href="#ink-patch-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:3.15s;transform-origin:52.0px 123.0px"><use href="#ink-patch-10"/></g></svg>',
    mirror: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-mirror-1"/><g class="motion" style="--motion:inkNod;--period:4.2s;--offset:0s;transform-origin:120px 95px"><use href="#ink-mirror-2"/></g><g class="motion" style="--motion:inkMirror;--period:3s;--offset:0s;transform-origin:79px 94px"><use href="#ink-mirror-3"/></g><g class="motion" style="--motion:inkReflection;--period:3s;--offset:0s;transform-origin:158px 78px"><use href="#ink-mirror-4"/></g><g class="motion" style="--motion:inkFlash;--period:1.5s;--offset:0.22s;transform-origin:121px 81px"><use href="#ink-mirror-5"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:0.0s;transform-origin:38.0px 45.0px"><use href="#ink-mirror-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.63s;transform-origin:199.0px 116.0px"><use href="#ink-mirror-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:1.26s;transform-origin:216.0px 96.0px"><use href="#ink-mirror-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.8900000000000001s;transform-origin:102.0px 30.0px"><use href="#ink-mirror-9"/></g><use href="#ink-mirror-10"/></svg>',
    aim: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-aim-1"/><g class="motion" style="--motion:inkLock;--period:3.4s;--offset:0s;transform-origin:122px 85px"><g transform="translate(122 85) rotate(0) scale(1.15)"><use href="#ink-aim-2"/><g class="motion steady" style="--motion:inkTurn;--period:10s;--offset:0s;transform-origin:0px 0px"><use href="#ink-aim-3"/></g></g></g><g class="motion" style="--motion:inkVolt;--period:3.4s;--offset:0s;transform-origin:123px 83px"><use href="#ink-aim-4"/></g><g class="motion" style="--motion:inkFlash;--period:2s;--offset:0s;transform-origin:58px 115px"><use href="#ink-aim-5"/></g><g class="motion" style="--motion:inkFlash;--period:2s;--offset:1s;transform-origin:182px 47px"><use href="#ink-aim-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-aim-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-aim-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-aim-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-aim-10"/></g></svg>',
    endless: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-endless-1"/><g class="motion" style="--motion:inkJet;--period:2.5s;--offset:0s;transform-origin:179px 42px"><use href="#ink-endless-2"/></g><g class="motion" style="--motion:inkReverseJet;--period:2.5s;--offset:0s;transform-origin:67px 126px"><use href="#ink-endless-3"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-endless-4"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-endless-5"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-endless-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-endless-7"/></g><g class="motion steady" style="--motion:inkTrace;--period:2.5s;--offset:0s;transform-origin:0px 0px"><path class="extra" fill="none" stroke="#ffffd4" stroke-width="6" stroke-linecap="round" pathLength="100" stroke-dasharray="6 44" transform="translate(118 87) rotate(-12) scale(1.27)" d="M0 0C-90-114-104 107 0 0S100 112 0 0"/></g></svg>',
    hoard: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-hoard-1"/><g class="motion" style="--motion:inkMirror;--period:2.8s;--offset:0s;transform-origin:59px 98px"><use href="#ink-hoard-2"/></g><g class="motion" style="--motion:inkReflection;--period:2.8s;--offset:0s;transform-origin:177px 91px"><use href="#ink-hoard-3"/></g><g class="motion" style="--motion:inkRise;--period:2.8s;--offset:0s;transform-origin:116px 77px"><g transform="translate(116 77) rotate(-4) scale(1.16)"><use href="#ink-hoard-4"/><g class="motion" style="--motion:inkCell;--period:2.8s;--offset:0.0s;transform-origin:0px 0px"><use href="#ink-hoard-5"/></g><g class="motion" style="--motion:inkCell;--period:2.8s;--offset:0.27s;transform-origin:0px 0px"><use href="#ink-hoard-6"/></g><g class="motion" style="--motion:inkCell;--period:2.8s;--offset:0.54s;transform-origin:0px 0px"><use href="#ink-hoard-7"/></g><g class="motion" style="--motion:inkCell;--period:2.8s;--offset:0.81s;transform-origin:0px 0px"><use href="#ink-hoard-8"/></g><use href="#ink-hoard-9"/><g class="motion" style="--motion:inkVolt;--period:2.8s;--offset:0.25s;transform-origin:0px 0px"><use href="#ink-hoard-10"/></g></g></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:0.0s;transform-origin:68.0px 43.0px"><use href="#ink-hoard-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:0.63s;transform-origin:140.0px 65.0px"><use href="#ink-hoard-12"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:1.26s;transform-origin:33.0px 58.0px"><use href="#ink-hoard-13"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:1.8900000000000001s;transform-origin:205.0px 111.0px"><use href="#ink-hoard-14"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:2.52s;transform-origin:181.0px 40.0px"><use href="#ink-hoard-15"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:3.15s;transform-origin:52.0px 123.0px"><use href="#ink-hoard-16"/></g></svg>',
    wildfire: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><g transform="translate(0 -6) scale(1 1.04)"><use href="#ink-wildfire-1"/><g class="motion" style="--motion:inkFlame;--period:1.82s;--offset:0s;transform-origin:122px 147px"><use href="#ink-wildfire-2"/></g><g class="motion" style="--motion:inkFlame;--period:1.27s;--offset:0.38s;transform-origin:120px 130px"><use href="#ink-wildfire-3"/></g><g class="motion" style="--motion:inkNod;--period:2.18s;--offset:0s;transform-origin:120px 138px"><use href="#ink-wildfire-4"/></g><use href="#ink-wildfire-5"/><g class="motion" style="--motion:inkEmber;--period:1.71s;--offset:0s;transform-origin:120px 60px"><use href="#ink-wildfire-6"/></g><g class="motion" style="--motion:inkEmber;--period:1.98s;--offset:0.81s;transform-origin:120px 60px"><use href="#ink-wildfire-7"/></g></g><use href="#ink-wildfire-8"/><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:57.0px 81.0px"><use href="#ink-wildfire-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:189.0px 43.0px"><use href="#ink-wildfire-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:24.0px 52.0px"><use href="#ink-wildfire-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:73.0px 43.0px"><use href="#ink-wildfire-12"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:2.52s;transform-origin:202.0px 91.0px"><use href="#ink-wildfire-13"/></g></svg>',
    phantom: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-phantom-1"/><g class="motion" style="--motion:inkMirror;--period:2.85s;--offset:0s;transform-origin:82px 91px"><use href="#ink-phantom-2"/></g><g class="motion" style="--motion:inkRise;--period:2.85s;--offset:0.91s;transform-origin:154px 79px"><g transform="translate(154 79) rotate(12) scale(1.16)"><g class="motion" style="--motion:inkFlame;--period:1.63s;--offset:0s;transform-origin:0px 29px"><use href="#ink-phantom-3"/></g><use href="#ink-phantom-4"/></g></g><g class="motion" style="--motion:inkBeat;--period:1.8s;--offset:0s;transform-origin:115px 97px"><use href="#ink-phantom-5"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:0.0s;transform-origin:77.0px 59.0px"><use href="#ink-phantom-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:0.63s;transform-origin:162.0px 35.0px"><use href="#ink-phantom-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:1.26s;transform-origin:33.0px 58.0px"><use href="#ink-phantom-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:1.8900000000000001s;transform-origin:205.0px 111.0px"><use href="#ink-phantom-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:2.52s;transform-origin:181.0px 40.0px"><use href="#ink-phantom-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:3.15s;transform-origin:52.0px 123.0px"><use href="#ink-phantom-11"/></g><g class="motion" style="--motion:inkEmber;--period:1.88s;--offset:0s;transform-origin:200px 70px"><path class="extra" fill="#a2ffff" stroke="#30236a" stroke-width="2" d="M200 76q-10 -6 0 -23q-1 6 4 11t-4 12Z"/></g></svg>',
    fury: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-fury-1"/><g class="motion" style="--motion:inkFlame;--period:1.1s;--offset:0s;transform-origin:52px 134px"><use href="#ink-fury-2"/></g><g class="motion" style="--motion:inkFlame;--period:1.29s;--offset:0.36s;transform-origin:193px 134px"><use href="#ink-fury-3"/></g><g class="motion" style="--motion:inkRise;--period:2.2s;--offset:0s;transform-origin:122px 74px"><g transform="translate(122 74) rotate(-5) scale(1.29)"><g class="motion" style="--motion:inkFlame;--period:1.35s;--offset:0s;transform-origin:0px 30px"><use href="#ink-fury-4"/></g><use href="#ink-fury-5"/><g class="motion" style="--motion:inkNod;--period:2.2s;--offset:0.4s;transform-origin:0px 0px"><use href="#ink-fury-6"/></g></g></g><g class="motion" style="--motion:inkFlame;--period:1.49s;--offset:0s;transform-origin:120px 160px"><use href="#ink-fury-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:86.0px 49.0px"><use href="#ink-fury-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:166.0px 73.0px"><use href="#ink-fury-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:33.0px 58.0px"><use href="#ink-fury-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:205.0px 111.0px"><use href="#ink-fury-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:2.52s;transform-origin:181.0px 40.0px"><use href="#ink-fury-12"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:3.15s;transform-origin:52.0px 123.0px"><use href="#ink-fury-13"/></g><g class="motion" style="--motion:inkEmber;--period:1.35s;--offset:0.0s;transform-origin:35px 85px"><path class="extra" fill="#ffd133" stroke="#922127" stroke-width="1.4" d="M35 85q-6 -5 2 -13q0 6 3 8t-5 5Z"/></g><g class="motion" style="--motion:inkEmber;--period:1.56s;--offset:0.36s;transform-origin:76px 56px"><path class="extra" fill="#fff1a0" stroke="#922127" stroke-width="1.4" d="M76 56q-6 -5 2 -13q0 6 3 8t-5 5Z"/></g><g class="motion" style="--motion:inkEmber;--period:1.77s;--offset:0.72s;transform-origin:198px 65px"><path class="extra" fill="#ffb122" stroke="#922127" stroke-width="1.4" d="M198 65q-6 -5 2 -13q0 6 3 8t-5 5Z"/></g><g class="motion" style="--motion:inkEmber;--period:1.35s;--offset:1.08s;transform-origin:152px 49px"><path class="extra" fill="#fff19e" stroke="#922127" stroke-width="1.4" d="M152 49q-6 -5 2 -13q0 6 3 8t-5 5Z"/></g><g class="motion" style="--motion:inkEmber;--period:1.56s;--offset:1.44s;transform-origin:218px 106px"><path class="extra" fill="#ff8230" stroke="#922127" stroke-width="1.4" d="M218 106q-6 -5 2 -13q0 6 3 8t-5 5Z"/></g></svg>',
    candyPass: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-candyPass-1"/><g class="motion" style="--motion:inkBounce;--period:2.35s;--offset:0s;transform-origin:64px 85px"><use href="#ink-candyPass-2"/></g><g class="motion" style="--motion:inkBounce;--period:2.35s;--offset:1.18s;transform-origin:180px 85px"><use href="#ink-candyPass-3"/></g><g class="motion" style="--motion:inkPass;--period:2.35s;--offset:0s;transform-origin:121px 83px"><use href="#ink-candyPass-4"/></g><g class="motion" style="--motion:inkVolt;--period:2.35s;--offset:1.04s;transform-origin:68px 78px"><use href="#ink-candyPass-5"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:115.0px 44.0px"><use href="#ink-candyPass-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:130.0px 121.0px"><use href="#ink-candyPass-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:33.0px 58.0px"><use href="#ink-candyPass-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:205.0px 111.0px"><use href="#ink-candyPass-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:2.52s;transform-origin:181.0px 40.0px"><use href="#ink-candyPass-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:3.15s;transform-origin:52.0px 123.0px"><use href="#ink-candyPass-11"/></g></svg>',
    candyOverload: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-candyOverload-1"/><g class="motion steady" style="--motion:inkRain;--period:2.4s;--offset:0.0s;transform-origin:120px 84px"><use href="#ink-candyOverload-2"/></g><g class="motion steady" style="--motion:inkRain;--period:2.55s;--offset:0.76s;transform-origin:120px 84px"><use href="#ink-candyOverload-3"/></g><g class="motion steady" style="--motion:inkRain;--period:2.6999999999999997s;--offset:1.52s;transform-origin:120px 84px"><use href="#ink-candyOverload-4"/></g><g class="motion steady" style="--motion:inkRain;--period:2.8499999999999996s;--offset:2.2800000000000002s;transform-origin:120px 84px"><use href="#ink-candyOverload-5"/></g><g class="motion" style="--motion:inkBeat;--period:2.32s;--offset:0.18s;transform-origin:120px 82px"><use href="#ink-candyOverload-6"/></g><g class="motion" style="--motion:inkShake;--period:2.32s;--offset:0s;transform-origin:120px 86px"><g transform="translate(120 86) rotate(0) scale(1)"><use href="#ink-candyOverload-7"/><g class="motion" style="--motion:inkVolt;--period:2.32s;--offset:0s;transform-origin:0px 0px"><use href="#ink-candyOverload-8"/></g></g></g><g class="motion" style="--motion:inkArc;--period:2.32s;--offset:0s;transform-origin:120px 82px"><use href="#ink-candyOverload-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-candyOverload-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-candyOverload-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-candyOverload-12"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-candyOverload-13"/></g></svg>',
    candyFeast: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-candyFeast-1"/><g class="motion steady" style="--motion:inkRain;--period:2.4s;--offset:0.0s;transform-origin:120px 84px"><use href="#ink-candyFeast-2"/></g><g class="motion steady" style="--motion:inkRain;--period:2.55s;--offset:0.76s;transform-origin:120px 84px"><use href="#ink-candyFeast-3"/></g><g class="motion steady" style="--motion:inkRain;--period:2.6999999999999997s;--offset:1.52s;transform-origin:120px 84px"><use href="#ink-candyFeast-4"/></g><g class="motion steady" style="--motion:inkRain;--period:2.8499999999999996s;--offset:2.2800000000000002s;transform-origin:120px 84px"><use href="#ink-candyFeast-5"/></g><g class="motion" style="--motion:inkBounce;--period:2.18s;--offset:0s;transform-origin:53px 73px"><use href="#ink-candyFeast-6"/></g><g class="motion" style="--motion:inkBounce;--period:2.18s;--offset:1.1s;transform-origin:192px 65px"><use href="#ink-candyFeast-7"/></g><g class="motion" style="--motion:inkRise;--period:3.25s;--offset:0s;transform-origin:118px 89px"><g transform="translate(118 89) rotate(-5) scale(1.01)"><use href="#ink-candyFeast-8"/><g class="motion" style="--motion:inkBounce;--period:1.63s;--offset:0s;transform-origin:0px -28px"><use href="#ink-candyFeast-9"/></g><use href="#ink-candyFeast-10"/></g></g><g class="motion" style="--motion:inkBounce;--period:2.2s;--offset:0.65s;transform-origin:46px 121px"><use href="#ink-candyFeast-11"/></g><g class="motion" style="--motion:inkBounce;--period:2.2s;--offset:1.85s;transform-origin:196px 128px"><use href="#ink-candyFeast-12"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-candyFeast-13"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-candyFeast-14"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-candyFeast-15"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-candyFeast-16"/></g></svg>',
    kimiWarn: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-kimiWarn-1"/><g class="motion" style="--motion:inkShake;--period:2.65s;--offset:0s;transform-origin:94px 77px"><g transform="translate(94 77) rotate(-11) scale(1.09)"><use href="#ink-kimiWarn-2"/><g class="motion" style="--motion:inkBeat;--period:2.65s;--offset:0s;transform-origin:0px 0px"><use href="#ink-kimiWarn-3"/></g></g></g><g class="motion" style="--motion:inkNod;--period:2.65s;--offset:0s;transform-origin:175px 106px"><g transform="translate(175 91) rotate(16) scale(0.79)"><use href="#ink-kimiWarn-4"/><g class="motion" style="--motion:inkPass;--period:2.65s;--offset:0s;transform-origin:0px 0px"><use href="#ink-kimiWarn-5"/></g><use href="#ink-kimiWarn-6"/></g></g><g class="motion" style="--motion:inkPaw;--period:2.65s;--offset:2.15s;transform-origin:151px 119px"><use href="#ink-kimiWarn-7"/></g><g class="motion" style="--motion:inkArc;--period:2.65s;--offset:0s;transform-origin:175px 90px"><use href="#ink-kimiWarn-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-kimiWarn-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-kimiWarn-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-kimiWarn-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-kimiWarn-12"/></g></svg>',
    kimiMagic: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-kimiMagic-1"/><g class="motion" style="--motion:inkNod;--period:3.6s;--offset:0s;transform-origin:116px 95px"><use href="#ink-kimiMagic-2"/></g><g class="motion" style="--motion:inkRise;--period:2.8s;--offset:0s;transform-origin:122px 101px"><g transform="translate(122 101) rotate(-8) scale(1.04)"><use href="#ink-kimiMagic-3"/><g class="motion" style="--motion:inkBeat;--period:1.6s;--offset:0s;transform-origin:-19px -3px"><use href="#ink-kimiMagic-4"/></g><g class="motion" style="--motion:inkBeat;--period:1.6s;--offset:0s;transform-origin:20px -3px"><use href="#ink-kimiMagic-5"/></g><use href="#ink-kimiMagic-6"/></g></g><g class="motion" style="--motion:inkRise;--period:2.8s;--offset:-0.18s;transform-origin:110px 54px"><use href="#ink-kimiMagic-7"/></g><g class="motion" style="--motion:inkWand;--period:2.8s;--offset:0s;transform-origin:179px 122px"><g transform="translate(193 95) rotate(18) scale(0.86)"><use href="#ink-kimiMagic-8"/><g class="motion" style="--motion:inkBeat;--period:2.8s;--offset:0s;transform-origin:0px -31px"><use href="#ink-kimiMagic-9"/></g></g></g><g class="motion" style="--motion:inkNod;--period:2.8s;--offset:0s;transform-origin:179px 122px"><use href="#ink-kimiMagic-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-kimiMagic-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-kimiMagic-12"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-kimiMagic-13"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-kimiMagic-14"/></g><g class="motion" style="--motion:inkEmber;--period:1.4s;--offset:0.42s;transform-origin:179px 56px"><path class="extra" d="M179 44L182 53L190 56L182 58L179 67L176 58L168 56L176 53Z" fill="#fff8a0" stroke="#4d2d62" stroke-width="2"/></g></svg>',
    kimiFury: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-kimiFury-1"/><g class="motion" style="--motion:inkScarf;--period:1.32s;--offset:0s;transform-origin:112px 122px"><use href="#ink-kimiFury-2"/></g><use href="#ink-kimiFury-3"/><g class="motion" style="--motion:inkNod;--period:1.91s;--offset:0s;transform-origin:125px 110px"><use href="#ink-kimiFury-4"/></g><g class="motion" style="--motion:inkPaw;--period:1.91s;--offset:0.955s;transform-origin:193px 91px"><use href="#ink-kimiFury-5"/></g><g class="motion" style="--motion:inkPaw;--period:1.91s;--offset:0s;transform-origin:62px 113px"><use href="#ink-kimiFury-6"/></g><g class="motion" style="--motion:inkFlash;--period:1.91s;--offset:0.23s;transform-origin:62px 123px"><use href="#ink-kimiFury-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:54.0px 53.0px"><use href="#ink-kimiFury-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:202.0px 46.0px"><use href="#ink-kimiFury-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:16.0px 84.0px"><use href="#ink-kimiFury-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:158.0px 137.0px"><use href="#ink-kimiFury-11"/></g><g class="motion" style="--motion:inkArc;--period:1.91s;--offset:0s;transform-origin:125px 80px"><use href="#ink-kimiFury-12"/></g></svg>',
    mightRecover: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-mightRecover-1"/><g class="motion steady" style="--motion:inkTurn;--period:6.5s;--offset:0s;transform-origin:121px 83px"><use href="#ink-mightRecover-2"/></g><g class="motion" style="--motion:inkBeat;--period:1.95s;--offset:0s;transform-origin:121px 81px"><use href="#ink-mightRecover-3"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.0s;transform-origin:66.0px 68.0px"><use href="#ink-mightRecover-4"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:0.63s;transform-origin:173.0px 109.0px"><use href="#ink-mightRecover-5"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.26s;transform-origin:33.0px 58.0px"><use href="#ink-mightRecover-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:1.8900000000000001s;transform-origin:205.0px 111.0px"><use href="#ink-mightRecover-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:2.52s;transform-origin:181.0px 40.0px"><use href="#ink-mightRecover-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:3.15s;transform-origin:52.0px 123.0px"><use href="#ink-mightRecover-9"/></g></svg>',
    mightTurn: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-mightTurn-1"/><g class="motion" style="--motion:inkPass;--period:2.7s;--offset:0.8s;transform-origin:90px 100px"><use href="#ink-mightTurn-2"/></g><g transform="translate(88 82) rotate(-6) scale(1.14)"><g class="motion" style="--motion:inkScarf;--period:1.35s;--offset:0s;transform-origin:-9px 22px"><use href="#ink-mightTurn-3"/></g><use href="#ink-mightTurn-4"/><g class="motion" style="--motion:inkNod;--period:2.7s;--offset:0s;transform-origin:0px 21px"><use href="#ink-mightTurn-5"/></g><use href="#ink-mightTurn-6"/></g><g class="motion" style="--motion:inkCast;--period:2.7s;--offset:0s;transform-origin:145px 123px"><use href="#ink-mightTurn-7"/></g><g class="motion" style="--motion:inkArc;--period:2.7s;--offset:-0.39s;transform-origin:135px 56px"><use href="#ink-mightTurn-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:33.0px 58.0px"><use href="#ink-mightTurn-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:205.0px 111.0px"><use href="#ink-mightTurn-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:181.0px 40.0px"><use href="#ink-mightTurn-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:52.0px 123.0px"><use href="#ink-mightTurn-12"/></g></svg>',
    mightAmp: '<svg class="ink-live" viewBox="0 0 240 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><use href="#ink-mightAmp-1"/><g class="motion" style="--motion:inkUp;--period:2.45s;--offset:0.3s;transform-origin:47px 87px"><use href="#ink-mightAmp-2"/></g><g class="motion" style="--motion:inkUp;--period:2.45s;--offset:0.12s;transform-origin:191px 79px"><use href="#ink-mightAmp-3"/></g><g class="motion" style="--motion:inkBeat;--period:2.45s;--offset:0.74s;transform-origin:118px 78px"><use href="#ink-mightAmp-4"/></g><g class="motion" style="--motion:inkLift;--period:2.45s;--offset:0s;transform-origin:120px 102px"><use href="#ink-mightAmp-5"/></g><g class="motion" style="--motion:inkVolt;--period:2.45s;--offset:0.43s;transform-origin:119px 89px"><use href="#ink-mightAmp-6"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:0.0s;transform-origin:71.0px 76.0px"><use href="#ink-mightAmp-7"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:0.63s;transform-origin:154.0px 37.0px"><use href="#ink-mightAmp-8"/></g><g class="motion" style="--motion:inkSpark;--period:2.33s;--offset:1.26s;transform-origin:33.0px 58.0px"><use href="#ink-mightAmp-9"/></g><g class="motion" style="--motion:inkSpark;--period:2.46s;--offset:1.8900000000000001s;transform-origin:205.0px 111.0px"><use href="#ink-mightAmp-10"/></g><g class="motion" style="--motion:inkSpark;--period:2.5900000000000003s;--offset:2.52s;transform-origin:181.0px 40.0px"><use href="#ink-mightAmp-11"/></g><g class="motion" style="--motion:inkSpark;--period:2.2s;--offset:3.15s;transform-origin:52.0px 123.0px"><use href="#ink-mightAmp-12"/></g></svg>'
  };

  function cardPicture(id, c, level, uid) {
    if (level < 3 || (c.q !== 'purple' && c.q !== 'gold') || !liveArt[id]) return c.art;
    // 手牌和出战队列经常重建，用共用时钟延续当前动作。
    var elapsed = (document.timeline && document.timeline.currentTime) || 0;
    var phase = Math.round(elapsed) + (Number(uid) || id.length) * 137;
    return liveArt[id].replace('class="ink-live"', 'class="ink-live" style="--phase:-' + phase + 'ms"');
  }

  /* opt: { sel 选中, tight 紧凑(不显示描述), upable 可被升级, pick 可点击 } */
  function cardEl(id, lv, opt) {
    opt = opt || {};
    var c = CARDS[id];
    var d = document.createElement('div');
    if (!c) return d;
    /* 无法升级的卡（noLv）也**照样显示 1 星**（用户 2026-10-26 明确要求）：
       之前是不画星，现在统一画 1 颗。所以这里不再为 noLv 特判成 0 —— 
       卡面数值、星数、data-lv 三处都按 1 走，避免"卡面 0 级、查询 1 级"对不上。
       另外**按卡自己的上限夹一刀**：图鉴切到"4 级"时，没有四星的卡显示成 3 星，
       而不是画 4 颗彩星却按 3 星数值（看着像四星，实际不是）。 */
    var L = Math.min(lv || 1, maxLvOf(c));
    /* 这张卡的四星是不是「额外释放一次」那一种（v0.8.35）：
       `four: 'special'`（升值打击 / 幻化复刻）四星换的是别的效果 → 不画那行、也不缩图形。 */
    var hasDbl = (L >= 4 && c.four !== 'special');

    d.className = 'cf ' + c.cls +
      (opt.tight ? ' tight' : '') + (opt.sel ? ' sel' : '') +
      (opt.upable ? ' upable' : '') + (opt.pick ? ' pick' : '') +
      (opt.dim ? ' dim' : '') +           /* 效果没生效：只暗描述区，卡面其余照旧 */
      (hasDbl ? ' dbl4' : '') +           /* 有四星那行的卡，图形要缩一档给它腾地方 */
      (opt.sell ? ' sellable' : '');       /* 出售模式：整张加一圈红边 */
    d.setAttribute('data-card', id);
    d.setAttribute('data-lv', L);
    d.setAttribute('data-q', c.q || 'gray');
    if (opt.uid) d.setAttribute('data-uid', opt.uid);   /* 拖拽落点要靠它认出是哪一张 */
    if (opt.dim) {
      d.setAttribute('data-dead', '1');
      d.title = opt.why || '这张牌的效果在当前顺序里不生效';
    } else if (opt.sellTip) {
      d.title = opt.sellTip;      /* 出售模式：卖之前就知道能换到多少 */
    } else if (L >= 4) {
      /* 四星的说明放悬停里：卡面描述区是固定高度，塞不下这句话，
         四颗彩星本身当标记（用户 2026-10-26 指定的表现）。
         special 的两种四星各有自己的说法（升值打击 = 已领完奖励，幻化 = 变成 4 星版本）。 */
      d.title = c.fourTip || '四星：这张牌会额外释放一次（攻击再打一遍、效果再生效一次）';
    }
    var desc = (L >= 4 && c.desc4) ? c.desc4 : levelText(c.desc, L);
    var open = c.descOpen ? levelText(c.descOpen, L) : '';
    var dmg = dmgHtml(c, L, opt.per === undefined ? null : { per: opt.per, times: opt.times });
    var length = (desc + open).replace(/[0-9+. %x]/g,'').length + (desc + open).replace(/[^0-9+. %x]/g,'').length * .6;
    var cls = length > 23 ? ' dense' : (length > 15 ? ' medium' : '');
    d.innerHTML =
      '<div class="face ' + c.cls + ' ' + (c.q || 'gray') + '">' +
        '<div class="stock">' +
          '<div class="cf-art">' + cardPicture(id,c,L,opt.uid) + '</div>' +
          '<div class="cf-top"><div class="cf-dmg">' +
          (dmg || '<span class="alt">' + c.major + '</span>') + '</div>' +
          '<div class="cf-stars">' + starsHtml(L, maxLvOf(c) >= 4) + '</div></div>' +
          '<div class="cf-kind"><b>' + c.major + '</b><span>' + c.minor + '</span></div>' +
          '<div class="cf-desc' + cls + '"><div class="cf-desc-in">' +
            printEffect(desc) + (open ? ' <span class="dneed">' + printEffect(open) + '</span>' : '') +
          '</div>' + (hasDbl ? '<div class="cf-dbl">额外释放一次！</div>' : '') + '</div>' +
        '</div>' +
        '<div class="cf-name' + (c.name.length > 5 ? ' long' : '') + '"><i></i><b>' + c.name + '</b><i></i></div>' +
        (c.q === 'gold' ? '<i class="twinkle" style="--x:9%;--y:36%;--t:0s"></i><i class="twinkle" style="--x:79%;--y:17%;--t:-1.4s"></i><i class="twinkle" style="--x:89%;--y:57%;--t:-.8s"></i>' : '') +
      '</div>';

    return d;
  }

  /* ---------- 名词解释浮层 ----------
     位置靠 getBoundingClientRect() 现算，卡片缩放到多大都跟得准。
     事件挂在 document 上：卡片是 paint() 反复重建的，挂到名词自己身上早晚漏绑。 */

  var tipWord = '';        /* 现在挂着的是哪个名词（空 = 没显示）。用来做"再点一下收起" */
  var lastPtr = 'mouse';   /* 上一次交互是鼠标还是手指：触屏上要把 hover 那条路拦掉 */

  function showTip(el) {
    var tip = $('kw-tip');
    if (!tip) return;
    var word = el.getAttribute('data-kw');
    tipWord = word;
    var txt = TERMS[word];
    tip.innerHTML = '<b>' + word + '</b>' + (txt || '这个名词还没有写解释。');
    tip.classList.add('on');
    placeTip(el);
  }

  function placeTip(el) {
    var tip = $('kw-tip');
    if (!tip) return;
    /* ⚠️ 假横屏时 body 转过 90°：rect 是视口坐标、tip 的 left/top 是本地坐标，
       宽高在本地还是反的 —— 统一走 localRect() / viewBox()。 */
    var r = localRect(el);
    var vb = viewBox();
    var w = tip.offsetWidth, h = tip.offsetHeight, gap = 10;

    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vb.w - w - 8));

    var top = r.top - h - gap, below = false;
    if (top < 8) { top = r.bottom + gap; below = true; }

    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
    tip.classList.toggle('below', below);

    var ax = r.left + r.width / 2 - left;
    ax = Math.max(11, Math.min(ax, w - 11));
    tip.style.setProperty('--ax', ax + 'px');
  }

  function hideTip() {
    var tip = $('kw-tip');
    if (tip) tip.classList.remove('on');
    tipWord = '';
  }

  /* ---------- 浮层的开关（v0.8.52）----------
     触屏没有 hover：原来只挂 mouseover/mouseout，手指点出来的气泡会一直挂着
     （用户 2026-10-28 报的就是"点空白也不消失"）。现在分两条路：
       · 鼠标：hover 显示 / 移开隐藏（原样，桌面不受影响）；
       · 手指（含笔）：点一下显示，点空白或再点同一个词收起。
     ⚠️ pointerdown 必须走 **capture**（要比卡牌自己的监听早），但**不要 stopPropagation** ——
        长按拖卡还得靠这次 pointerdown 起手。真正拦"选中卡牌"的是下面那个 click。
     ⚠️ 触屏上浏览器还会补一串 mouseover/mouseout，必须用 lastPtr 把 hover 那条路掐掉，
        否则刚收起的气泡会被 synthetic mouseover 立刻弹回来。 */
  document.addEventListener('pointerdown', function (e) {
    var t = (e.pointerType === 'touch') ? 'touch' : 'mouse';
    lastPtr = t;
    var el = e.target && e.target.closest ? e.target.closest('.kw') : null;
    if (!el) { hideTip(); return; }             /* 点空白 / 点别的地方 → 收起 */
    var word = el.getAttribute('data-kw');
    if (t === 'touch' && tipWord === word) { hideTip(); return; }   /* 再点一下收起 */
    showTip(el);
  }, true);
  /* 鼠标一动就把判据切回鼠标（触屏 + 鼠标的混合设备，别把 hover 永久关掉） */
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType) lastPtr = (e.pointerType === 'touch') ? 'touch' : 'mouse';
  }, true);

  /* 点名词**不要**顺带把这张卡选中：一选中就 paint()，卡面被重建，气泡的锚点就没了
     （表现成"点一下闪一下"）。卡牌的监听挂在卡自己身上，document 的 capture 先跑，
     这里 stopPropagation 就够拦住了。 */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('.kw') : null;
    if (!el) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);

  document.addEventListener('mouseover', function (e) {
    if (lastPtr !== 'mouse') return;            /* 触屏的 synthetic hover 不理 */
    var el = e.target && e.target.closest ? e.target.closest('.kw') : null;
    if (el) showTip(el);
  });
  document.addEventListener('mouseout', function (e) {
    if (lastPtr !== 'mouse') return;
    var el = e.target && e.target.closest ? e.target.closest('.kw') : null;
    if (!el) return;
    var to = e.relatedTarget;
    if (to && el.contains(to)) return;
    hideTip();
  });
  window.addEventListener('scroll', hideTip, true);
  window.addEventListener('resize', hideTip);

  /* 飘字挂在**传进来的槽位元素**上，不再按序号去查 ——
     两屏各有一套槽位，按序号查会飘到备战的格子里去。 */
  function floatNum(box, text, color) {
    if (!box) return;
    var s = document.createElement('span');
    s.textContent = text;
    /* top: -15px —— 浮在卡**上面**。压在卡顶会和卡自己的「27×2」叠成「27×2+54」。
       槽位没有 overflow:hidden，让它溢出到框外是安全的。 */
    s.style.cssText = 'position:absolute;left:50%;top:-15px;transform:translateX(-50%);' +
      'font-size:12.5px;font-weight:800;color:' + (color || '#A97517') + ';' +
      'pointer-events:none;white-space:nowrap;z-index:3;' +
      'animation:fly ' + (FLY / 1000) + 's ease forwards';
    box.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, FLY);
  }

  /* fly 关键帧用 JS 注入一次，省得 CSS 里再写一段跟它无关的东西 */
  (function () {
    var st = document.createElement('style');
    st.textContent = '@keyframes fly{0%{opacity:0;transform:translate(-50%,4px)}' +
                     '20%{opacity:1}100%{opacity:0;transform:translate(-50%,-22px)}}';
    document.head.appendChild(st);
  })();

  /* 出战屏的队列：**进战斗时建一次**，之后只切 class。
     每次都重建的话，新元素没有"上一帧"，transform 过渡会直接跳变，看起来是硬闪。 */
  function buildBattleSlots() {
    if (!elBslots) return;
    elBslots.innerHTML = '';
    bslotEls = [];
    var cap = slotCap();
    for (var i = 0; i < cap; i++) {
      var b = document.createElement('div');
      b.className = 'slot';
      b.setAttribute('data-bslot', i);
      var uid = S.slots[i];
      var c = uid ? cardById(uid) : null;
      /* 队列里的卡用紧凑卡面（不显示描述）：6 张并排只够放
         「数字 / 星 / 图形 / 卡名 / 类型」。 */
      if (c) b.appendChild(cardEl(c.id, c.lv, { tight: true }));
      else b.classList.add('empty');
      var no = document.createElement('span');
      no.className = 'slotno';
      no.textContent = (i + 1);
      b.appendChild(no);
      bslotEls.push(b);
      elBslots.appendChild(b);
    }
    /* 列数交给 CSS 变量（--cap）。不要直接写 gridTemplateColumns ——
       窄屏要靠媒体查询换一套卡宽，内联样式会把那条规则压死。 */
    elBslots.style.setProperty('--cap', cap);
  }

  /* 出战队列里的**实时数值**：把某张牌左上角从"卡面基础值"换成"实际打出值"。
     per / times 直接取 resolve() 日志里的数 —— 别在这里重算加算逻辑，
     否则两套算法迟早漂移（这坑在 S.score 上踩过）。

     比卡面基础值高的那一部分会变黄（伤害和连击**各自独立判断**：
     追击指令只顶伤害、蓄能只顶连击，两者分开才看得出来是谁干的）。

     后面再加"直接加连击数"的 buff 时，唯一要动的就是调用点：
     数值变了就 setSlotVal(槽位, per, times)，它负责重绘 + 闪一下。 */
  function setSlotVal(slot, per, times) {
    var b = bslotEls[slot];
    if (!b || !b.querySelector) return;
    var el = b.querySelector('.cf-dmg');
    if (!el) return;
    var base = baseValOf(slot);
    var t = (times === undefined || times === null) ? 1 : times;
    /* base 为 null 只可能是「幻化复刻」这种自己卡面没伤害数字的卡：
       它平时是空的，战斗中才有数，所以从"无"到"有"也算顶上去（变黄更显眼）。 */
    var up = base
      ? { per: per > base.per, hit: t > base.times }
      : { per: per > 0, hit: false };
    var next = fmtDmg(per, times, up);
    if (el.innerHTML === next) return;         /* 没变就别重排，免得抖一下 */
    el.innerHTML = next;
    el.classList.remove('bump');
    if (el.offsetWidth !== undefined) el.offsetWidth;   /* 强制回流，连着触发也能重播动画 */
    el.classList.add('bump');
  }

  function paint() {
    if (!S) return;
    /* 卡面是整块重建的，名词气泡的锚点跟着没了 —— 别让它留在屏幕上指着一片空白 */
    hideTip();
    syncScreen();
    paintPrep();
    paintPeek();          /* 手牌点开的那张（切屏/换卡/取消选中都要跟着收） */
    paintShop();
    paintBattle();
    if (LAB) labPaint();      /* 实验室面板跟着一起刷（正常玩不执行） */
  }

  /* ---------- 备战屏 ---------- */

  /* 这张卡能不能被"S.targeting 那张升级卡"升级？
     条件三件套：目标不是无等级卡、目标等级没超出升级卡的权限、还没满级。 */
  function canUp(uid) {
    if (!S.targeting || uid === S.targeting) return false;
    return upgradeableBy(cardById(S.targeting), cardById(uid));
  }

  /* 增益徽章：备战页只要 keep:true 的（过回合不清空的那种），出战页全要。
     ⚠️ 别在别处再写一份"要不要显示"的判断 —— 只由 BUFFS[key].keep 决定。
     尾巴固定是「+N 连击」（N = 层数 / every），别在"进度 x/10"和"+N"之间来回换 ——
     同一块地方两种含义，玩家会以为数值在跳。 */
  function paintBuffs(el, opt) {
    if (!el) return;
    var list = buffList(opt);
    el.innerHTML = list.map(function (b) {
      var every = b.every || 0;
      var tail = every > 0 ? '+' + Math.floor(b.n / every) + ' 连击' : '';
      return '<span class="bchip" title="' + (BUFFS[b.key].tip || '') + '">' +
        b.name + '<i>' + b.n + '</i>' + (tail ? '<em>' + tail + '</em>' : '') + '</span>';
    }).join('');
  }

  // 只在手牌溢出时提供翻页，拖放时保留原有的触屏交互。
  function updateHandNav() {
    var prev = $('prev-hand'), next = $('next-hand');
    var max = elHand.scrollWidth - elHand.clientWidth;
    prev.parentNode.hidden = max <= 1;
    prev.disabled = elHand.scrollLeft < 1;
    next.disabled = elHand.scrollLeft >= max - 1;
  }
  function shiftHand(dir) {
    elHand.scrollBy({left:dir * elHand.clientWidth * .78, behavior:'smooth'});
  }
  $('prev-hand').addEventListener('click',function(){ shiftHand(-1); });
  $('next-hand').addEventListener('click',function(){ shiftHand(1); });
  elHand.addEventListener('scroll',updateHandNav,{passive:true});
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updateHandNav).observe(elHand);
  function paintPrep() {
    var cap = slotCap();

    $('s-round-n').textContent = S.round;
    $('s-coin').textContent = S.coins;
    $('s-deck').textContent = S.deck.length;
    paintBuffs($('s-buffs'), { keepOnly: true });
    /* 本回合的事件徽章（礼盒 / 夜市 / 必现 / 复制） */
    var ev = $('s-event');
    if (ev) {
      var evTxt = eventChipText();
      ev.textContent = evTxt;
      ev.classList.toggle('on', !!evTxt);
    }

    /* 备战屏不再显示"预计得分"（玩家要求去掉），但 order() 还要用一次：
       判断有没有牌、决定出战按钮亮不亮。 */
    var any = order().some(function (x) { return !!x; });

    /* 「效果没生效」的查表：{ 槽位序号: 原因 }。
       **判定规则只写在 resolve() 里**（复活一次就是重跑一遍同一套逻辑），
       这里只把结果搬给卡面，绝不另写一份条件 —— 两边一旦分叉，
       会出现"卡面说明亮、打出来却没生效"这种事。
       例：抢占先机没放最左、幻化复刻前面没有能复刻的牌。
       ⚠️ 这里必须把蓄能传进去：蓄能会改连击数，虽然不影响 dead，
          但同一次结算要两端一致，别让预览和实战跑在两个世界上。 */
    var deadAt = {};
    if (any) {
      resolve(order(), { charge: S.charge, power: powerNow() })
        .log.forEach(function (e) { if (e.dead) deadAt[e.slot] = e.note; });
    }

    $('s-cap').textContent = S.slots.slice(0, cap).filter(function (x) { return !!x; }).length + ' / ' + cap;

    /* 第一个有牌的槽 —— 「开幕」类的那半句描述只有落在这里才该亮着。
       和 resolve 里的 firstReal 同义（那边是"整条队列第一个有牌的"，备战页只看解锁的槽）。 */
    var firstFilled = -1;
    for (var fq = 0; fq < cap; fq++) if (S.slots[fq]) { firstFilled = fq; break; }

    /* 槽位：DOM 只建一次，之后只改 class 和内容（paint 每次操作都会跑） */
    if (slotEls.length !== MAX_SLOT) {
      elSlots.innerHTML = '';
      slotEls = [];
      for (var i = 0; i < MAX_SLOT; i++) {
        var b = document.createElement('div');
        b.className = 'slot';
        b.setAttribute('data-slot', i);
        b.addEventListener('click', (function (k) {
          return function () { if (!swallowClick()) clickSlot(k); };
        })(i));
        slotEls.push(b);
        elSlots.appendChild(b);
      }
    }
    for (var j = 0; j < MAX_SLOT; j++) {
      var box = slotEls[j];
      var locked = j >= cap;
      box.classList.toggle('lock', locked);
      if (locked) {
        var opens = S.round + 1;
        while (opens < TOTAL_ROUNDS && slotCountFor(opens) <= j) opens++;
        box.setAttribute('data-unlock', '第 ' + opens + ' 回合解锁');
      } else box.removeAttribute('data-unlock');
      var uid = S.slots[j];
      var c = uid ? cardById(uid) : null;
      /* ⚠️ 槽里可能留着一个**已经不存在的 uid**（卡被卖了 / 合成了，而槽位没同步清）。
         这里必须兜住：直接 c.id 会把整个 paint 崩掉，整页白屏。
         顺手把这个死 uid 清掉，免得每帧都要兜一次。 */
      if (uid && !c) { S.slots[j] = null; uid = null; }
      var filled = !!uid;
      box.classList.toggle('empty', !locked && !filled);
      box.classList.toggle('can', !locked && !!S.pending && S.phase === 'prep');
      /* 内容每次重建：最多 6 个槽，重建比差分便宜，也不会有残留。
         序号放右下角（放左上会被卡牌盖住），锁着的槽不显示 */
      box.innerHTML = '<span class="slotno">' + (j + 1) + '</span>';
      if (!locked && filled) {
        var ce = cardEl(c.id, c.lv, {
          upable: canUp(uid), pick: true, uid: uid,
          dim: !!deadAt[j], why: deadAt[j], sell: S.sellMode,
          sellTip: S.sellMode ? sellText(c.id, c.lv) : ''
        });
        (function (k, u, el) {
          el.addEventListener('click', function (ev) {
            ev.stopPropagation();
            if (swallowClick()) return;      /* 刚拖完，别把浏览器补的 click 当成"取回" */
            clickSlot(k);   /* 升级卡等目标时，clickSlot 内部会转成"升级这张" */
          });
          el.addEventListener('pointerdown', function (ev) { armDrag(ev, u, k, el); });
        })(j, uid, ce);
        /* 描述里"只在最左才生效"的那半句（糖果盛宴）：
           没摆在第一个有牌的槽位就单独变暗，前半句照常。
           ⚠️ 这里不能写 `c.descOpen` —— paintPrep 里的 c 是**卡组里的那张卡**
              （{uid,id,lv}），不是 CARDS 里的定义。直接看有没有渲染出 .dneed 最稳。 */
        var dne = ce.querySelector('.dneed');
        if (dne && j !== firstFilled) dne.classList.add('off');
        box.appendChild(ce);
      }
    }

    /* 手牌 */
    elHand.innerHTML = '';
    /* 手机上那张卡只有 70×93，塞描述等于看不清（用户 2026-10-28）：
       手牌一律用**紧凑卡面**（`.tight` = 不要描述，和出战顺序那排一样），
       想看效果就点一下 —— paintPeek() 会把它原地放大。 */
    var phone = phoneUI();
    var hs = handCards();
    $('in-hand').textContent = '手牌 ' + hs.length + ' 张';
    if (!hs.length) {
      var tip = document.createElement('div');
      tip.className = 'empty-tip';
      /* 开局一张卡都没有（起始卡组已删，第 1 回合的卡由事件发），
         这句话要分开说 —— 不然零卡时显示"卡都放上去了"会让人以为游戏坏了 */
      tip.textContent = S.deck.length ? '手牌已全部上阵' : '可通过事件或商店获得卡牌';
      elHand.appendChild(tip);
    }
    hs.forEach(function (c) {
      var e = cardEl(c.id, c.lv, {
        sel: S.pending === c.uid,
        pick: true,
        tight: phone,       /* 手机手牌不显示描述，点开才看完整卡面 */
        upable: canUp(c.uid),
        uid: c.uid,
        sell: S.sellMode,
        sellTip: S.sellMode ? sellText(c.id, c.lv) : ''
      });
      e.addEventListener('click', function () {
        if (swallowClick()) return;
        clickCard(c.uid);          /* 升级卡挑目标时，点别的卡 = 升级它 */
      });
      /* 桌面端可以直接把手牌拖进槽位；触屏这条路会被 armDrag 自己挡掉 */
      e.addEventListener('pointerdown', function (ev) { armDrag(ev, c.uid, -1, e); });
      elHand.appendChild(e);
    });

    updateHandNav();
    $('btn-fight').disabled = !any;
    /* 商店不是每回合都有 —— 没有的时候按钮**留着但变灰**，不消失（位置固定，免得布局跳） */
    $('btn-shop').disabled = !shopAvailable();
    /* 出售：一张卡都没有的时候没法卖（也就没法点） */
    var sellBtn = $('btn-sell');
    if (sellBtn) {
      sellBtn.classList.toggle('on', !!S.sellMode);
      sellBtn.disabled = !S.deck.length;
    }
    $('hint').textContent =
      S.sellMode ? '出售模式：点一张卡把它卖掉（再点"出售"退出）' :
      S.targeting ? '点一张卡把它升 1 级（再点自己取消）' :
      (S.pending ? '选择出战槽位放入' :
        (any ? '点已上阵的卡收回，也可拖动换位' : '先选手牌，再点槽位上阵'));
    maybeDragTip();          /* 触屏第一次进备战页时弹一次"长按能拖"的提示 */
  }

  /* ---------- 商店屏 ---------- */

  function paintShop() {
    if (S.phase !== 'shop') return;

    var cost = rerollCost();

    $('sh-round-n').textContent = S.round;
    $('sh-coin').textContent = S.coins;
    var details = eventChipText();
    $('sh-event').textContent = details;
    $('sh-event').classList.toggle('on', !!details);
    $('stock').textContent = '在售 ' + (S.shop || []).filter(function(o){return o && !o.sold;}).length + ' / 3';
    /* 有免费次数就显示还剩几次（此时按钮不花钱）；否则显示 1 币 */
    $('sh-rcost').textContent = S.freeReroll > 0 ? ('免费 × ' + S.freeReroll) : (cost + ' 金币');
    $('sh-rcost').classList.toggle('free', S.freeReroll > 0);
    /* 钱不够就灰着，但**位置不动** —— 按钮忽隐忽现比变灰难受得多 */
    $('sh-btn-reroll').disabled = S.freeReroll > 0 ? false : S.coins < cost;

    buildShelf();
  }

  /* 货架上这张卡能不能和**手里已有的牌**合成升星（商店屏高亮用）。
     · 判定只复用 canMerge()，不在这儿另写一套"同名同级"比较
     · 扫 S.deck 就等于「出战槽 + 卡组」都扫了 —— S.slots 里存的是 **uid**，
       卡本体全在 deck 里（inSlot / cardById 就是这么分工的）
     · ⚠️ 升级卡（晋升激励 / 升级补丁）**故意不算**：它们是拿去升别人星的道具，
       自己不能合成。noLv 卡本来就被 canMerge 挡掉了，这里再显式挡一道 c.upgrade，
       免得以后给它们加了字段又漏出来高亮成"可合成"骗人（用户明确要求排除）。 */
  function shelfMerges(o) {
    if (!o || o.sold) return false;
    var c = CARDS[o.id];
    if (!c || c.upgrade) return false;
    var probe = { id: o.id, lv: o.lv || 1 };
    for (var i = 0; i < S.deck.length; i++) if (canMerge(probe, S.deck[i])) return true;
    return false;
  }

  /* 三格货架。货是 rollShop() 摇出来的（全部卡都可能出现，见那边的注释），
     这一层只负责画：卡片 + 下面一颗买按钮。
     ⚠️ 每次都整块重建：最多 3 格，重建比差分便宜，也不会有"已售"残留。
     顺带也是「可合成」高亮**唯一的刷新点** —— 买完牌 paint() 会重跑这里，
     刚合出来的 2 星不会再被别的同名 1 星高亮，逻辑天然自洽，不用额外监听。 */
  function buildShelf() {
    if (!elShelf) return;
    elShelf.innerHTML = '';
    var list = S.shop || [];

    for (var i = 0; i < 3; i++) {
      var cell = document.createElement('div');
      cell.className = 'baycell';
      var o = list[i];

      if (!o) {
        cell.className += ' none';
        var tip = document.createElement('span');
        tip.className = 'baynone';
        tip.textContent = '空';
        cell.appendChild(tip);
        elShelf.appendChild(cell);
        continue;
      }

      var mg = shelfMerges(o);
      if (o.sold) cell.className += ' sold';
      else if (mg) cell.className += ' merge';
      cell.appendChild(cardEl(o.id, o.lv || 1));

      if (mg) {
        var tag = document.createElement('b');
        tag.className = 'baymerge';
        tag.textContent = '可合成';
        cell.appendChild(tag);
      }

      var b = document.createElement('button');
      b.className = 'buy' + (o.sold ? '' : ' pri');
      if (o.sold) {
        b.textContent = '已售出';
      } else {
        var shortBy = o.price - S.coins;
        b.innerHTML = '<span>' + (shortBy > 0 ? '还差 ' + shortBy + ' 币' : '买下') + '</span><b><svg aria-hidden="true" class="money" viewBox="0 0 42 42" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="21" cy="22" rx="17" ry="17" fill="#d67619" stroke="#201c24" stroke-width="2.9"/><ellipse cx="19.5" cy="19.5" rx="16.5" ry="16.5" fill="#ffce29" stroke="#201c24" stroke-width="2.6"/><ellipse cx="19.5" cy="19.5" rx="12" ry="12" fill="#ffb319" stroke="#9b4d19" stroke-width="1.4"/><path d="M6 18Q8 9 15 7" fill="none" stroke="#fff9df" stroke-width="2.9"/><g transform="translate(19.5 20) rotate(9) scale(1)"><path d="M0.0 -10.0L3.1 -4.2L9.5 -3.1L4.9 1.6L5.9 8.1L0.0 5.2L-5.9 8.1L-4.9 1.6L-9.5 -3.1L-3.1 -4.2Z" fill="#fff394" stroke="#201c24" stroke-width="2"/></g></svg>' + o.price + '</b>';
      }
      b.setAttribute('aria-label', CARDS[o.id].name + (o.sold ? '，已售出' : '，' + o.price + ' 金币，' + (shortBy > 0 ? '还差 ' + shortBy + ' 金币' : '买下')));
      b.disabled = o.sold || S.coins < o.price;
      if (mg) b.title = '买下后可以和手里的同名卡合成升星';
      (function (k) {
        b.addEventListener('click', function () { buyOffer(k); });
      })(i);
      cell.appendChild(b);

      elShelf.appendChild(cell);
    }
  }

  /* ---------- 出战屏 ---------- */

  function bumpScore() {
    var el = $('b-score');
    el.classList.remove('bump');
    void el.offsetWidth;          /* 强制作废上一轮动画（假 DOM 里是 undefined，无害） */
    el.classList.add('bump');
  }

  function paintBattle() {
    if (S.phase === 'prep' || S.phase === 'shop') return;   /* 这两屏不碰这块，省得白跑一遍 */

    var th = tiersOf(S.round);
    var max = th[2] || 1;

    $('b-round-n').textContent = S.round;
    $('b-coin').textContent = S.coins - pendingBattleCoins;
    $('b-score').textContent = S.score;
    $('b-score').style.setProperty('--digits', Math.max(6, String(S.score).length));
    $('boss-round').hidden = mobOfRound(S.round) !== 'boss';
    /* 演出席左上角的增益徽章：出战页**全部**显示（含会清空的那种），
       和备战页只显示 keep 的那批不一样，所以这里不传 keepOnly。 */
    paintBuffs($('b-buffs'), {
      power: livePower >= 0 ? livePower : null,
      load: S.phase === 'battle' ? liveLoad : 0
    });

    /* 条长 = 第三档阈值，够了就顶满（分数不封顶，会继续涨） */
    var pct = Math.min(100, S.score / max * 100);
    $('b-fill').style.width = pct + '%';
    $('b-fill').parentNode.setAttribute('aria-valuenow', Math.floor(pct));

    /* 三档标记上的金币数按**本回合**的表来（第 9 回合是 [0,0,0]，
       那一回合不靠档位给币，所以干脆不写"+0 币"） */
    var tc = tierCoinOf(S.round);
    var noCoin = !tc[0] && !tc[1] && !tc[2];
    for (var t = 0; t < 3; t++) {
      var hit = S.score >= th[t];
      var tick = $('b-tick-' + t);
      tick.style.left = Math.min(100, th[t] / max * 100) + '%';
      tick.classList.toggle('on', hit);
      $('b-tk-' + t).textContent = th[t];
      $('b-tg-' + t).textContent = noCoin ? '' : ('+' + tc[t] + ' 币');
    }

    var got = coinsFor(S.score, S.round);
    var reached = tierCount(S.score, S.round);
    $('b-goal').innerHTML = reached >= 3 ? '<b>三档全部达成</b>' :
      '距第' + ['一','二','三'][reached] + '档还差 <b>' + (th[reached] - S.score) + '</b> 分';
    $('b-gain').textContent = noCoin ? '最终回合 · 无档位奖励' : ('档位奖励  +' + got + ' 金币');
    $('b-gain').classList.toggle('zero', !noCoin && got === 0);
    $('b-gain').classList.toggle('final', noCoin);

    var total = S.lastRes && S.lastRes.log ? S.lastRes.log.length : 0;
    var ended = S.phase !== 'battle' || (S.step < 0 && shownActions > 0);
    $('b-step').textContent = (ended ? total : shownActions) + ' / ' + total;

    for (var i = 0; i < bslotEls.length; i++) {
      var b = bslotEls[i];
      b.classList.toggle('act', S.phase === 'battle' && i === S.step);
      b.classList.toggle('done', !!S.slots[i] && (ended || i < S.step));
    }

    $('btn-skip').hidden = S.phase !== 'battle';
  }

  /* 动作开始时显示牌名，命中或增益生效时更新数值。 */
  function setLabel(label, sub) {
    var lab = $('hitlab'); if (lab) lab.textContent = label;
    var s = $('hitsub'); if (s) s.textContent = sub || '';
  }
  function setNum(num, idle) {
    var n = $('hitnum');
    if (!n) return;
    n.textContent = num;
    n.classList.toggle('idle', !!idle);
    n.classList.remove('dim', 'pop');
    void n.offsetWidth;              /* 强制作废上一轮动画，否则连击时不会再弹 */
    if (!idle) n.classList.add('pop');
    n.style.setProperty('--value-size', Math.min(4, 31 / Math.max(1, String(num).length)) + 'cqw');
  }
  function setStage(label, num, sub, idle) { setLabel(label, sub); setNum(num, idle); }

  /* ---------- 拖拽（桌面鼠标专用） ----------

     ⚠️ 为什么不用 HTML5 的 draggable：它拖出来的"幽灵图"是浏览器自绘的快照，样式改不了，
        而且**触屏上根本不触发**。这里用 Pointer Events 自己画。
     ⚠️ 为什么不做 setPointerCapture：卡片是 paint() 每次重建的，元素随时会换人，
        capture 会跟着旧元素一起丢。监听挂在 document 上更稳。

     分工：这一层只管坐标和视觉；真正的落位是 moveTo()（纯状态，测试直接覆盖）。 */

  var DRAG_MIN = 6;        /* 鼠标：位移超过这么多像素才算拖，否则仍然算一次点击 */
  var DRAG_HOLD = 220;     /* 触屏：按住这么久才"拿起来"（再短就会和滚动打架） */
  var TOUCH_MIN = 10;      /* 触屏：还没拿起来时手先动了这么多 = 他想滚页面，放弃拖 */
  var drag = null;         /* { uid, fromSlot, sx, sy, offX, offY, started, srcEl, ghost, touch, hold, aborted } */
  var clickShield = 0;     /* 拖动结束后的这一小段时间，吞掉浏览器补发的 click */

  /* 把"这张卡卖了多少"写进底部出售区。
     文案走 sellOffer()（内部就是 sellValue），所以和真正到手的完全同源；
     积蓄系会自动变成「蓄能 +N」、蓄势技巧变成「获得 N 张积蓄」。 */
  function paintSellZone(uid) {
    if (!elSell) return;
    var c = uid ? cardById(uid) : null;
    if (!elSzCard || !elSzVal) return;
    if (!c) { elSzCard.textContent = ''; elSzVal.textContent = ''; return; }
    var o = sellOffer(c.id, c.lv || 1);
    elSzCard.textContent = CARDS[c.id].name + ' ' + (c.lv || 1) + '★';
    elSzVal.textContent = o.t;
    elSzVal.className = 'szval ' + o.cls;
  }

  function swallowClick() { return Date.now() < clickShield; }

  /* ---------- 横竖屏（v0.8.49 / v0.8.50）----------
     手机按横屏设计。有些浏览器（内嵌 WebView、锁了方向的定制浏览器）**根本转不过来**，
     所以规矩是：竖屏先盖 3 秒「请横屏游玩」，时间一到不管能不能转都**把内容横过来** ——
     旋转整个 body，玩家自己把手机横过来看。
     ⚠️ 判断"是不是手机"用 maxTouchPoints / ontouchstart，**不要用 matchMedia('(hover:none)')**
        —— 某些内嵌浏览器和模拟器上它不跟着设备走（踩过：JS 判不出触屏）。
     ⚠️ 沙箱里没有 navigator / window.innerHeight / 真的 setTimeout，全部要守卫。 */
  var TOUCH_DEV = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
                  (typeof window !== 'undefined' && 'ontouchstart' in window);
  var ORIENT_GRACE = 3000;        /* 竖屏提示停多久；过时就把内容横过来（用户 2026-10-28 定 3 秒） */
  var orientTimer = 0;

  /* 是不是"手机界面"（横屏那套排版）。判据必须跟 CSS 那条媒体查询一字不差，
     否则会出现"CSS 按小卡排版、JS 按大卡渲染"的错位。
     ⚠️ 沙箱里没有 matchMedia → 返回 false（当桌面处理，测试不受影响）。 */
  function phoneUI() {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    try {
      return window.matchMedia('(pointer: coarse) and (max-height: 520px), ' +
        '(pointer: coarse) and (orientation: portrait)').matches;
    } catch (e) { return false; }
  }

  function landForcedOn() {
    return !!(document.body && document.body.classList &&
              document.body.classList.contains('land-forced'));
  }
  /* 视口坐标 → body 本地坐标（假横屏时 body 转过 90°）。
     ⚠️ 只给**要写 left/top** 的地方用：getBoundingClientRect / elementFromPoint 都是视口坐标，
        而 CSS 定位写的 left/top 是本地坐标，中间差这一步。
     ⚠️ 符号跟 CSS 的 rotate(90deg) 对应，改 -90deg 这里也要翻。 */
  function toLocal(x, y) {
    if (!landForcedOn()) return { x: x, y: y };
    var W = document.body.clientWidth || 0, H = document.body.clientHeight || 0;
    var vw = (typeof window !== 'undefined' && window.innerWidth) || 0;
    var vh = (typeof window !== 'undefined' && window.innerHeight) || 0;
    if (!W || !H || !vw || !vh) return { x: x, y: y };
    /* body 用 translate(-50%,-50%) 居中在视口中心，两个中心点重合 */
    return { x: W / 2 + (y - vh / 2), y: H / 2 - (x - vw / 2) };
  }
  /* 元素 rect → 本地 rect（旋转 90° 后宽高互换、中心反旋转）。
     90° 旋转把矩形转成矩形，所以这一步是精确的，不是近似。 */
  function localRect(el) {
    var r = el.getBoundingClientRect();
    if (!landForcedOn()) return r;
    var lw = r.height, lh = r.width;
    var c = toLocal(r.left + r.width / 2, r.top + r.height / 2);
    return { left: c.x - lw / 2, top: c.y - lh / 2, right: c.x + lw / 2,
             bottom: c.y + lh / 2, width: lw, height: lh };
  }
  /* 定位用的"屏幕尺寸"：假横屏时是 body 的本地宽高，不是视口宽高。
     用来 clamp 的地方（浮层 / 教程气泡 / 阻挡矩形）都要用它，别直接用 innerWidth。 */
  function viewBox() {
    if (landForcedOn()) {
      return { w: document.body.clientWidth || 0, h: document.body.clientHeight || 0 };
    }
    return { w: (typeof window !== 'undefined' && window.innerWidth) || 0,
             h: (typeof window !== 'undefined' && window.innerHeight) || 0 };
  }

  /* 回到"正常"状态：撤提示、撤假横屏、撤计时器（转回横屏 / 进了排行榜都走这里） */
  /* 假横屏的舞台尺寸：宽 = 视口高、高 = 视口宽，用**像素**写 inline style。
     ⚠️ 不交给 CSS 的 vh/vw 算：iOS/安卓的 vh 是"地址栏收起"时的高度，比可见区高，
        舞台会宽出去、左右两侧被裁掉几个像素；dvh/dvw 又有内核把长边当基准。 */
  function applyStageSize() {
    var b = document.body;
    if (!b || !b.style) return;
    if (!landForcedOn()) { b.style.width = ''; b.style.height = ''; return; }
    var vw = (typeof window !== 'undefined' && window.innerWidth) || 0;
    var vh = (typeof window !== 'undefined' && window.innerHeight) || 0;
    if (!vw || !vh) return;
    b.style.width = vh + 'px';      /* 视口高 → 舞台宽 */
    b.style.height = vw + 'px';     /* 视口宽 → 舞台高 */
  }

  /* 手牌太小看不清效果：点中一张手牌（= 选中）就在**原地**把它放大成完整卡面。
     只读、不挡点击（`pointer-events:none`），所以"点卡 → 点槽位放入"照旧。
     ⚠️ 位置一律 localRect()/viewBox()：假横屏时 body 转过 90°，直接写 clientX 会跑到屏幕外。
     ⚠️ 只在 phase === 'prep' 显示 —— 切到商店/出战必须自己收起来（那边不会调 paintPrep）。 */
  function paintPeek() {
    var pk = $('peek');
    if (!pk) return;
    var uid = (S && S.phase === 'prep' && phoneUI()) ? S.pending : 0;
    var c = uid ? cardById(uid) : null;
    var src = (c && elHand && elHand.querySelector)
      ? elHand.querySelector('.cf[data-uid="' + uid + '"]') : null;
    if (!c || !src) {
      if (pk.className !== 'peek') { pk.className = 'peek'; pk.innerHTML = ''; }
      return;
    }
    /* 先藏起来再换内容：不藏的话上一张的尺寸会影响这次量出来的位置 */
    pk.className = 'peek';
    pk.innerHTML = '';
    pk.appendChild(cardEl(c.id, c.lv));
    pk.className = 'peek on';
    var r = localRect(src), vb = viewBox();
    var w = pk.offsetWidth, h = pk.offsetHeight;
    var x = r.left + r.width / 2 - w / 2;      /* 以那张手牌为中心放大 */
    var y = r.top + r.height / 2 - h / 2;
    x = Math.max(8, Math.min(x, vb.w - w - 8));
    y = Math.max(8, Math.min(y, vb.h - h - 8));
    pk.style.left = Math.round(x) + 'px';
    pk.style.top = Math.round(y) + 'px';
  }

  function orientReset() {
    if (orientTimer) { clearTimeout(orientTimer); orientTimer = 0; }
    if (document.body && document.body.classList) {
      document.body.classList.remove('portrait-touch');
      document.body.classList.remove('land-forced');
      applyStageSize();               /* 摘掉假横屏要把 inline 尺寸一起还回去 */
    }
  }

  function updateOrientationNow() {
    if (!document.body || !document.body.classList) return;
    var vw = (typeof window !== 'undefined' && window.innerWidth) || 0;
    var vh = (typeof window !== 'undefined' && window.innerHeight) || 0;
    /* 排行榜是"读内容"的页面，不参与旋转（转过来反而不好读） */
    if (!TOUCH_DEV || vh <= vw || document.body.classList.contains('lbon')) {
      orientReset();
      return;
    }
    if (landForcedOn()) { applyStageSize(); return; }   /* 已经横过来了：只跟一下尺寸（地址栏收起等） */
    document.body.classList.add('portrait-touch');
    if (!orientTimer) {
      orientTimer = setTimeout(function () {
        orientTimer = 0;
        document.body.classList.remove('portrait-touch');
        document.body.classList.add('land-forced');
        applyStageSize();
      }, ORIENT_GRACE);
    }
  }
  function updateOrientation() {
    updateOrientationNow();
    paintPeek();          /* 舞台尺寸/旋转变了 → 点开的那张要跟着挪 */
  }
  updateOrientation();
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', function () {
      updateOrientation();
      /* 有些浏览器在 orientationchange 那一刻 innerWidth/innerHeight 还是旧值；
         250ms 后再核一次 —— 转了要立刻摘掉假横屏，不然会卡在"自己转过的画面"里 */
      setTimeout(updateOrientation, 250);
    });
  }

  /* 触屏一次性提示：告诉玩家"长按能拖"。
     ⚠️ 只在 `(hover: none)` 的设备上弹，桌面不受影响；`dragTipDone` 三态
        （null 还没问过 / true 弹过或不需要 / 弹过就永不再弹）。
     ⚠️ 沙箱里没有 localStorage / matchMedia，两处都要 try 或 typeof 守卫。 */
  var DRAG_TIP_KEY = 'rogue.dragTip';
  var dragTipDone = null;
  var dragTipTimer = 0;
  function maskOpen() {
    var mk = document.getElementById('mask');
    return !!(mk && mk.classList && mk.classList.contains('on'));
  }
  /* ⚠️ 不能"这一帧没浮层就立刻弹"：newGame() 里 paintPrep 先跑、openEvents() 后跑，
     这时候弹出来的提示正好被事件面板盖住，玩家第一下点击又把它关掉 —— 等于白弹。
     所以延后 420ms 再看一眼遮罩：还开着就放弃这一轮（不写标记），等选完事件那次 paint 再来。 */
  function maybeDragTip() {
    if (dragTipDone === null) {
      try { dragTipDone = localStorage.getItem(DRAG_TIP_KEY) === '1'; }
      catch (e) { dragTipDone = true; }
    }
    if (dragTipDone || dragTipTimer) return;
    var coarse = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
                 (typeof window !== 'undefined' && 'ontouchstart' in window) ||
                 ((typeof matchMedia === 'function') && matchMedia('(hover: none)').matches);
    if (!coarse || !document.body || !document.createElement) { dragTipDone = true; return; }
    if (maskOpen()) return;              /* 浮层开着：等它关掉的那次 paint */
    dragTipTimer = setTimeout(function () {
      dragTipTimer = 0;
      if (maskOpen() || cdxOpen()) return; /* 这中间又开了浮层 → 这一轮不作数 */
      dragTipDone = true;
      try { localStorage.setItem(DRAG_TIP_KEY, '1'); } catch (e) {}
      var t = document.createElement('div');
      t.className = 'dragtip';
      t.innerHTML = '<b>点一下</b>看完整效果 · <b>长按</b>可以拖：' +
        '<b>拖到同名卡</b>升星 · <b>拖到空槽</b>装配 · <b>拖到底部</b>卖掉';
      document.body.appendChild(t);
      var kill = function () {
        if (t.parentNode) t.parentNode.removeChild(t);
        document.removeEventListener('pointerdown', kill, true);
      };
      setTimeout(kill, 9000);
      document.addEventListener('pointerdown', kill, true);
    }, 420);
  }

  /* 桌面：按下就开始（移动 6px 才算真拖）；触屏：先按住 170ms。
     两种指针共用下面那套 ghost / 落点判定，只是"何时拿起来"不同。 */
  function armDrag(e, uid, fromSlot, srcEl) {
    if (S.phase !== 'prep') return;
    var touch = (e.pointerType === 'touch' || e.pointerType === 'pen');
    if (!touch && (e.pointerType !== 'mouse' || e.button !== 0)) return;
    drag = { uid: uid, fromSlot: fromSlot, sx: e.clientX, sy: e.clientY,
             offX: 0, offY: 0, started: false, srcEl: srcEl, ghost: null,
             touch: touch, hold: 0, aborted: false };

    if (touch) {
      drag.hold = setTimeout(touchHold, DRAG_HOLD);
      /* 拿起来之后必须拦住页面滚动。pointermove 拦不住 touch 滚动，
         只能挂非 passive 的 touchmove（默认 passive 的 preventDefault 是空操作）。 */
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      document.addEventListener('contextmenu', onTouchContext, true);
    }
    document.addEventListener('pointermove', onDragMove);
    document.addEventListener('pointerup', onDragEnd);
    document.addEventListener('pointercancel', onDragEnd);
  }

  /* 触屏按住到点：这一刻才建 ghost、才拦滚动 */
  function touchHold() {
    if (!drag || drag.started || drag.aborted) return;
    drag.hold = 0;
    startGhost();
    if (!drag.ghost) { cancelHold(); return; }
    /* 轻震一下当"拿起来了"的反馈（不支持就算了，别抛错） */
    try { if (navigator.vibrate) navigator.vibrate(10); } catch (err) {}
  }

  function onTouchMove(e) {
    if (drag && drag.started) e.preventDefault();
  }
  /* 长按在 iOS / Android 上会弹"拷贝 / 存储图像"菜单，拖拽期间吃掉它 */
  function onTouchContext(e) {
    if (drag && drag.started) e.preventDefault();
  }
  /* 放弃这次拖拽（手先动了 = 他想滚动）：清长按计时，剩下的交给浏览器 */
  function cancelHold() {
    if (!drag) return;
    if (drag.hold) { clearTimeout(drag.hold); drag.hold = 0; }
    drag.aborted = true;
  }

  function onDragMove(e) {
    if (!drag || drag.aborted) return;
    if (!drag.started) {
      var dx = Math.abs(e.clientX - drag.sx), dy = Math.abs(e.clientY - drag.sy);
      if (drag.touch) {
        /* 还没到长按时间就动了 → 他在滚页面，别抢 */
        if (dx > TOUCH_MIN || dy > TOUCH_MIN) { cancelHold(); return; }
        return;
      }
      if (dx < DRAG_MIN && dy < DRAG_MIN) return;
      startGhost();
      if (!drag.ghost) return;
    }
    /* 假横屏时 body 转过 90°：指针是视口坐标，left/top 要本地坐标 */
    var gp = toLocal(e.clientX, e.clientY);
    drag.ghost.style.left = (gp.x - drag.offX) + 'px';
    drag.ghost.style.top = (gp.y - drag.offY) + 'px';
    var at = dropAt(e.clientX, e.clientY, drag.touch);
    markDropTarget(at, drag.uid);
    e.preventDefault();
  }

  function startGhost() {
    var c = cardById(drag.uid);
    if (!c || !drag.srcEl.getBoundingClientRect) return;
    sound.play('pick');
    var r = drag.srcEl.getBoundingClientRect();
    var g = cardEl(c.id, c.lv, { tight: true });
    g.className += ' ghostcard';
    /* 假横屏时 body 转过 90°：本地宽高和屏幕上的宽高是反的，按**本地**尺寸给，
       否则幽灵卡会被拉成一条细长条（屏幕上 112×147，本地得给 147×112）。 */
    var gw = r.width, gh = r.height;
    if (landForcedOn()) { gw = r.height; gh = r.width; }
    g.style.width = gw + 'px';
    g.style.height = gh + 'px';
    document.body.appendChild(g);

    drag.ghost = g;
    drag.offX = gw / 2;           /* 让卡片的中心跟着指针 */
    drag.offY = gh / 2;
    drag.started = true;
    drag.srcEl.classList.add('src-fade');
    document.body.classList.add('dragging');
    /* 拖起来的时候把"点开看"的大卡收掉：否则同一张牌会同时以两种尺寸出现 */
    var pkG = $('peek');
    if (pkG) pkG.className = 'peek';
    if (drag.touch) document.body.classList.add('touchdrag');   /* "出售"按钮呼吸提示只给触屏 */

    var cap = slotCap();
    for (var i = 0; i < cap; i++) slotEls[i].classList.add('hot');

    /* 同名同级的卡亮起来：告诉玩家"拖到这张身上就升星" */
    markMergeTargets(drag.uid);

    /* 底部出售区这时才显形，并写上这张卡的卖价（平时是隐藏的） */
    paintSellZone(drag.uid);
  }

  /* 指针底下是什么？返回 { slot, uid, sell }：slot = 备战槽位序号（-1 没落在槽上），
     uid = 落点那张卡的 uid（0 表示没落在卡上），sell = 是否落在出售目标上。
     ghost 是 pointer-events:none，不会被自己挡住。
     ⚠️ `touch` 必须**当参数传**：onDragEnd 里 `drag` 已经置空了，
        在函数里读全局 `drag.touch` 永远拿不到（踩过：拖到「出售」上却判成没落在目标）。 */
  function dropAt(x, y, touch) {
    var out = { slot: -1, uid: 0, sell: false };
    if (!document.elementFromPoint) return out;
    var el = document.elementFromPoint(x, y);
    while (el && el !== document.body) {
      /* 桌面和触屏都拖到底部抛售区（触屏下它是从屏幕底滑出来的固定条）。 */
      if (el.id === 'sellzone') out.sell = true;
      if (!out.uid && el.classList && el.classList.contains('cf')) {
        var u = parseInt(el.getAttribute('data-uid'), 10);
        if (!isNaN(u)) out.uid = u;
      }
      if (out.slot < 0 && el.classList && el.classList.contains('slot')) {
        var k = parseInt(el.getAttribute('data-slot'), 10);
        if (!isNaN(k)) out.slot = k;
      }
      el = el.parentNode;
    }
    return out;
  }

  function markDropTarget(at, dragUid) {
    var cap = slotCap();
    var me = cardById(dragUid);
    var target = at.uid ? cardById(at.uid) : null;
    /* 落在可合成 / 可升级的卡上时，不再把那个槽位高亮成"放进去" —— 两个提示会打架 */
    var merging = canMerge(me, target) || upgradeableBy(me, target);

    /* 出售区自己亮不亮；指针一离开就立刻熄掉，别和槽位的提示同时亮 */
    if (elSell) elSell.classList.toggle('over', !!at.sell);

    for (var i = 0; i < cap; i++) {
      slotEls[i].classList.toggle('over', !at.sell && !merging && i === at.slot);
    }
  }

  /* 拖拽时把"能落上去的卡"标出来：
     · 普通卡 → 同名同等级（两张合成升 1 星）
     · 升级卡（晋升激励 / 升级补丁）→ 射程内的**任意**卡，整张消耗掉换 1 星 */
  function markMergeTargets(uid) {
    if (!document.querySelectorAll) return;
    var me = cardById(uid);
    var all = document.querySelectorAll('.cf.merge-hot');
    for (var i = 0; i < all.length; i++) all[i].classList.remove('merge-hot');
    if (!me || !CARDS[me.id]) return;

    /* 升级卡：目标不同名，不能用属性选择器筛，只能挨个问 upgradeableBy */
    if (CARDS[me.id].upgrade) {
      var pool = document.querySelectorAll('.cf');
      for (var k = 0; k < pool.length; k++) {
        var u = parseInt(pool[k].getAttribute('data-uid'), 10);
        if (isNaN(u) || u === uid) continue;
        if (upgradeableBy(me, cardById(u))) pool[k].classList.add('merge-hot');
      }
      return;
    }

    if (CARDS[me.id].noLv && !CARDS[me.id].starTo) return;   /* 进化链的 noLv 卡可以合 */
    if ((me.lv || 1) >= maxLvOf(me)) return;

    var same = document.querySelectorAll(
      '[data-card="' + me.id + '"][data-lv="' + (me.lv || 1) + '"]');
    for (var j = 0; j < same.length; j++) {
      if (same[j].getAttribute('data-uid') !== String(uid)) same[j].classList.add('merge-hot');
    }
  }

  function clearMergeHot() {
    if (!document.querySelectorAll) return;
    var all = document.querySelectorAll('.cf.merge-hot');
    for (var i = 0; i < all.length; i++) all[i].classList.remove('merge-hot');
  }

  function onDragEnd(e) {
    if (drag && drag.hold) { clearTimeout(drag.hold); drag.hold = 0; }
    document.removeEventListener('pointermove', onDragMove);
    document.removeEventListener('pointerup', onDragEnd);
    document.removeEventListener('pointercancel', onDragEnd);
    document.removeEventListener('touchmove', onTouchMove, { passive: false });
    document.removeEventListener('contextmenu', onTouchContext, true);

    var d = drag;
    drag = null;
    if (!d || !d.started) return;          /* 只是点了一下 → 交给 click 去处理 */

    var at = e.type === 'pointercancel' ? { slot: -1, uid: 0, sell: false }
                                        : dropAt(e.clientX, e.clientY, d.touch);
    cleanupDrag(d);
    clickShield = Date.now() + 300;

    /* 落在底部出售区 → 直接卖掉。走的是和左下角按钮同一个 sellCard()，
       所以积蓄系给蓄能、蓄势技巧给卡这些特例全都自动一致。 */
    if (at.sell) { if (!sellCard(d.uid)) paint(); return; }

    /* 落在卡上：同名同级 → 合成升星；手里是升级卡 → 直接把它用掉升 1 星。
       都不是就照常放槽位。 */
    var me = cardById(d.uid), hit = at.uid ? cardById(at.uid) : null;
    if (hit && canMerge(me, hit)) {
      mergeCards(at.uid, d.uid);
    } else if (hit && upgradeableBy(me, hit)) {
      useUpgrade(d.uid, at.uid);
    } else if (at.slot >= 0) {
      moveTo(d.uid, d.fromSlot, at.slot);
    } else {
      paint();                              /* 落在外面：原样回弹，状态一点没动 */
    }
  }

  function cleanupDrag(d) {
    if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
    if (d.srcEl) d.srcEl.classList.remove('src-fade');
    document.body.classList.remove('dragging');   /* 出售区跟着一起消失 */
    document.body.classList.remove('touchdrag');
    if (elSell) elSell.classList.remove('over');
    clearMergeHot();
    var cap = slotCap();
    for (var i = 0; i < cap; i++) {
      slotEls[i].classList.remove('hot');
      slotEls[i].classList.remove('over');
    }
  }

  /* ---------- 浮层 ---------- */

  function hideMask() { elMask.classList.remove('on'); elPanel.innerHTML = ''; }

  /* 关掉一个"叠在事件面板上面"的弹窗之后，要回到该回的那一屏：
     · 事件还没选（`S.pickOpen`）→ 把事件面板重新摆出来。**这一步不能省**：
       开局一张卡都不发，牌全靠事件给，事件面板没了就等于这局卡死（只能刷新）。
     · 其它情况就是普通地关掉遮罩、回备战屏。
     ⚠️ 凡是**可能在事件面板之上打开**的弹窗（昵称、教程询问…），关闭时必须走这里，
       不要再直接调 hideMask() —— v0.8.45 修的 bug 就是昵称弹窗把它挤没了。 */
  function closeOverlay() {
    if (S && S.pickOpen) showEventPanel();
    else hideMask();
  }

  function showResult(res) {
    var th = tiersOf(S.round), n = tierCount(res.dmg, S.round);
    sound.play('result', { tier:n, lastRound:S.round === TOTAL_ROUNDS });
    var tierCoin = coinsFor(res.dmg, S.round);
    var tc = tierCoinOf(S.round);
    /* 最后一回合不给币（ROUNDS 里 coin 全 0）—— 这回合的伤害就是最终分数 */
    var isLast = !tc[0] && !tc[1] && !tc[2];

    var h = '<h2 class="round-title"><svg aria-hidden="true" class="emblem" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M6 42L22 39 14 18 36 25 44 4 58 20 84 7 79 30 98 36 84 52 96 71 74 71 72 95 52 80 31 95 27 73 3 77 15 56Z" fill="#ffce29" stroke="#201c24" stroke-width="3.3"/><ellipse cx="51" cy="50" rx="33" ry="33" fill="#f44227" stroke="none" stroke-width="2"/><path d="M10 71L18 55 46 63 78 43 79 69Q49 91 26 78L5 86 14 73Z" fill="#f44227" stroke="#201c24" stroke-width="4"/><g transform="translate(54 45) rotate(10) scale(1.03)"><ellipse cx="0" cy="0" rx="27" ry="27" fill="#fff9df" stroke="#201c24" stroke-width="4.5"/><path d="M-21-12Q-22 17 12 21Q-19 31-24 6Z" fill="#dca872" stroke="none" stroke-width="2"/><path d="M-4-11L12-4 0-4M17-5L23-11 23-6Z" fill="#201c24" stroke="none" stroke-width="2"/><ellipse cx="7" cy="1" rx="2.7" ry="5" fill="#201c24" stroke="none" stroke-width="2"/><ellipse cx="20" cy="-1" rx="2.1" ry="4" fill="#201c24" stroke="none" stroke-width="2"/><path d="M9 12L19 10" fill="none" stroke="#201c24" stroke-width="2.8"/></g><g transform="translate(16 25) scale(0.9)"><path d="M0-12Q1-2 9 0Q1 1 0 12Q-1 1-9 0Q-1-1 0-12Z" fill="#fff9df" stroke="#201c24" stroke-width="2"/></g></svg><span>' + (isLast ? '最终回合结算' : '回合结算') + '</span></h2>' +
            '<p class="sub">第 ' + S.round + ' 回合 · ' +
              (n === 3 ? '三档全部达成' : '达成 ' + n + ' / 3 档') + '</p>' +
            '<div class="tierrow">';
    for (var i = 0; i < 3; i++) {
      h += '<div class="tier' + (n > i ? ' on' : '') + '">' +
        '<svg aria-hidden="true" class="mi" viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(12 12) rotate(0) scale(1)"><path d="M0.0 -10.0L3.1 -4.2L9.5 -3.1L4.9 1.6L5.9 8.1L0.0 5.2L-5.9 8.1L-4.9 1.6L-9.5 -3.1L-3.1 -4.2Z" fill="currentColor" stroke="#201c24" stroke-width="2"/></g></svg><b>' + th[i] + '</b>' + (isLast ? '' : '<small>+' + tc[i] + ' 币</small>') + '</div>';
    }
    if (isLast) {
      h += '</div>' +
           '<div class="res-line final"><span>最终分数</span><b>' + res.dmg + '</b></div>';
      if (res.coins) {
        h += '<div class="res-line coin"><span>卡牌给的金币</span><b>+' + res.coins + '</b></div>';
      }
    } else {
      h += '</div>' +
           '<div class="res-line"><span>本回合分数</span><b>' + res.dmg + '</b></div>';
      if (res.coins) {
        h += '<div class="res-line coin"><span>卡牌给的金币</span><b>+' + res.coins + '</b></div>';
      }
      h += '<div class="res-line coin"><span>档位奖励</span><b>+' + tierCoin + '</b></div>' +
           '<div class="res-line coin"><span>本回合共得</span><b>+' + (res.coins + tierCoin) + '</b></div>';
    }
    /* 战斗里"获得"的卡：告诉玩家卡片，否则手里多一张会莫名其妙 */
    (res.gain || []).forEach(function (g) {
      h += '<div class="res-line"><span>获得卡牌</span><b>' +
        CARDS[g.id].name + ' ' + g.lv + ' 星</b></div>';
    });
    h += '<div class="res-line"><span>累计分数</span><b>' + S.total + '</b></div>';
    h += '<button class="pri big" id="btn-next" style="margin-top:14px;width:100%">' +
         (S.round >= TOTAL_ROUNDS ? '看结果' : '进入第 ' + (S.round + 1) + ' 回合') + '</button>';
    elPanel.innerHTML = h;
    elMask.classList.add('on');
    $('btn-next').addEventListener('click', function () {
      if (S.round >= TOTAL_ROUNDS) nextRound();
      else turnPage(false,S.round+1,nextRound);
    });
  }

  function showFinal(noSubmit) {
    if (!noSubmit) sound.play('final');
    /* 评价只看累计分数和"三档总和"的关系；"打不过就输"还没做（框架版没有失败条件） */
    var sumTh = ROUNDS.reduce(function (a, r) { return a + r.th[2]; }, 0);
    var rate = S.total / sumTh;
    var title = rate >= 0.95 ? '井底通明' : rate >= 0.75 ? '看得见底' : '还差一口气';
    var h = '<h2 class="round-title"><svg aria-hidden="true" class="emblem" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M6 42L22 39 14 18 36 25 44 4 58 20 84 7 79 30 98 36 84 52 96 71 74 71 72 95 52 80 31 95 27 73 3 77 15 56Z" fill="#ffce29" stroke="#201c24" stroke-width="3.3"/><ellipse cx="51" cy="50" rx="33" ry="33" fill="#f44227" stroke="none" stroke-width="2"/><path d="M10 71L18 55 46 63 78 43 79 69Q49 91 26 78L5 86 14 73Z" fill="#f44227" stroke="#201c24" stroke-width="4"/><g transform="translate(54 45) rotate(10) scale(1.03)"><ellipse cx="0" cy="0" rx="27" ry="27" fill="#fff9df" stroke="#201c24" stroke-width="4.5"/><path d="M-21-12Q-22 17 12 21Q-19 31-24 6Z" fill="#dca872" stroke="none" stroke-width="2"/><path d="M-4-11L12-4 0-4M17-5L23-11 23-6Z" fill="#201c24" stroke="none" stroke-width="2"/><ellipse cx="7" cy="1" rx="2.7" ry="5" fill="#201c24" stroke="none" stroke-width="2"/><ellipse cx="20" cy="-1" rx="2.1" ry="4" fill="#201c24" stroke="none" stroke-width="2"/><path d="M9 12L19 10" fill="none" stroke="#201c24" stroke-width="2.8"/></g><g transform="translate(16 25) scale(0.9)"><path d="M0-12Q1-2 9 0Q1 1 0 12Q-1 1-9 0Q-1-1 0-12Z" fill="#fff9df" stroke="#201c24" stroke-width="2"/></g></svg><span>' + title + '</span></h2><p class="sub">9 回合结束</p>' +
            '<div class="res-line"><span>累计分数</span><b>' + S.total + ' / ' + sumTh + '</b></div>' +
            '<div class="res-line coin"><span>剩余金币</span><b>' + S.coins + '</b></div>' +
            '<div class="res-line"><span>卡组张数</span><b>' + S.deck.length + '</b></div>' +
            (LB_ON && LB_API !== false && lbName() && !noSubmit ? '<p class="sub" id="lb-send" style="margin-top:10px">正在记入排行榜…</p>' : '') +
            (LB_ON && LB_API !== false ? '<p class="sub" style="margin-top:8px">' +
              '<button class="lbmine" id="lb-goto">看看排行榜（卡组按卡面显示）</button></p>' : '') +
            '<button class="pri big" id="btn-again" style="margin-top:14px;width:100%">再来一局</button>';
    elPanel.innerHTML = h;
    elMask.classList.add('on');
    /* ⚠️ 这颗链接原来被写在「再来一局」的回调里，等于**从来没绑上**（点了不跳）。
       必须跟 btn-again 平级绑，否则通关后想去看看榜单根本点不动。 */
    if ($('lb-goto')) $('lb-goto').addEventListener('click', lbOpen);
    $('btn-again').addEventListener('click', function () {
      turnPage(false,1,function () { hideMask(); newGame(); paint(); });
    });
    /* 通关即上报（只有服务器版 + 有昵称才发）。
       noSubmit：从排行榜回来后重摆这份面板，分数没变，别重复上报。 */
    if (LB_ON && LB_API !== false && lbName() && !noSubmit) lbSubmit();
  }

  /* ---------- 首次进入：问一句要不要走教程（v0.8.25） ---------- */

  /* ⚠️ 必须在 `newGame()` **之后**调：
       ① 身后那一屏备战界面已经画好了，浮层盖上去才不显得空；
       ② newGame 已经把「开局事件」面板摆上来了，这里换掉面板内容后要**还原**它
          （只有 `S.pickOpen` 为真才还原 —— 那是"事件还没选"的唯一标志，
           为假说明事件已经自动生效，本来就不该有面板）。
     ⚠️ "第一次"靠 localStorage 里一个标记记着（`rogue.tutoAsked`）。这是本作**唯一**
        用到本地存储的地方，纯 UX 标记、不参与玩法；file:// 下某些浏览器会抛
        SecurityError，所以读写都包了 try —— 拿不到就当没问过，不报错。 */
  function tutoAsked() {
    try { return localStorage.getItem('rogue.tutoAsked') === '1'; } catch (e) { return false; }
  }
  function markTutoAsked() {
    try { localStorage.setItem('rogue.tutoAsked', '1'); } catch (e) {}
  }

  function askTutoFirst() {
    elPanel.innerHTML =
      '<h2>第一次来？</h2>' +
      '<p class="sub">要不要先走一遍新手教程？只打前 2 回合，大约 3 分钟，' +
        '把事件、摆放、合成、商店、出售都过一遍。</p>' +
      '<div style="display:flex;gap:8px;margin-top:14px">' +
        '<button id="f-skip" style="flex:1">直接开打</button>' +
        '<button class="pri" id="f-go" style="flex:1">先学教程</button>' +
      '</div>';
    elMask.classList.add('on');
    $('f-skip').addEventListener('click', function () {
      markTutoAsked();
      closeOverlay();
    });
    $('f-go').addEventListener('click', function () {
      markTutoAsked();
      location.href = '_tutorial.html';
    });
  }

  /* ---------- 退出：回游戏大厅（v0.8.24 接进大厅时接上） ---------- */

  /* 三种打开方式各走各的：
       ① 被 iframe 嵌着（以后挂在建筑里）→ postMessage 给父页 { type: 'rogue-exit' }
       ② http 起服务（server.js 的 /rogue/）→ 回大厅 '/'
       ③ file:// 双击调试 → 没有大厅可回，刷新重开一局
     ⚠️ 走 http 时 `location.href='/'` 能回大厅，是因为 server.js 把 `/rogue` 302 到了
        `/rogue/`（带尾斜杠）。要是哪天改成直接发 `/rogue`，这里和 `_tutorial.html`
        的相对跳转会一起坏掉，见 server.js 顶部「井底牌局」那段注释。 */
  function leaveGame() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'rogue-exit' }, '*');
        return;
      }
    } catch (e) {}
    /* ⚠️ 纯静态托管（GitHub Pages / Netlify / Vercel）也是 https，但**根路径没有大厅**：
       跳 '/' 会落到仓库根之外 → 404（用户 2026-11-12 报的就是这个）。
       判据用后面探出来的 LB_API：只有真后端（!== false）才跳大厅，否则退化成刷新重开一局。
       LB_API 是 var 声明，函数提升后这里能读到；点击必然发生在启动探测之后。 */
    if (LB_API !== false && /^https?:$/.test(location.protocol)) { location.href = '/'; return; }
    location.reload();
  }

  /* ============================================================
     排行榜（v1.10）—— **只有服务器版才有**
     file:// 双击打开时没有后端，整个功能关掉（按钮也藏起来）。

     两张榜（用户 2026-10-27 定）：
       · 总榜：按**最后一回合**的得分排（不是九回合累计）；
       · 流派榜：火球 / 飞弹 / 糖果 各一张 —— "流派"就是开局礼盒锁的那条线（S.shopFilter）。
     两张都记录达成该分数时的卡组（出战槽位从左到右）。

     ⚠️ score 传的是 `S.score`（本回合分），**不是** `S.total` —— 通关面板那一刻
        S.score 还停在最后一回合的分数上（nextRound 进 over 分支前不会清零）。
     ============================================================ */
  /* ⚠️ 前面那句 typeof 守卫是给**单元测试的假 DOM 沙箱**留的：那边没有 location，
     写成裸的 location.protocol 会让整个脚本在 vm 里直接抛错（四个测试文件全挂）。 */
  var LB_ON = (typeof location !== "undefined") && /^https?:$/.test(location.protocol);
  /* 纯静态托管（GitHub Pages / Netlify / Vercel）上协议同样是 https，但**没有后端**。
     探一次 /api/rogue/lb：不是 200 就把排行榜整套关掉 —— 否则点「排行」会跳到不存在的
     `/lb`（404），通关面板还会一直挂着"正在记入排行榜…"。
     LB_API：null = 还没探出来 / true = 有后端 / false = 纯静态。 */
  var LB_API = null;
  function lbHide() {
    LB_API = false;
    var b = $('btn-lb');
    if (b) { b.hidden = true; b.style.display = 'none'; }
  }
  function lbProbe() {
    if (!LB_ON) return;
    try {
      fetch('/api/rogue/lb', { cache: 'no-store' }).then(function (r) {
        if (r && r.ok) LB_API = true; else lbHide();
      }).catch(function () { lbHide(); });
    } catch (e) { lbHide(); }   /* 老浏览器没有 fetch / 假 DOM 沙箱 */
  }
  var LB_KEY = 'rogue.name';
  var LB_SKIP = 'rogue.nameSkip';   /* 点过「先不打榜」的标记 */
  /* 整页排行榜（v0.8.46）：server.js 的 `/rogue/lb` 发的**就是这份 index.html**，
     靠 pathname 认页面。⚠️ 别为了它另建一个 html —— 卡面 CSS 和 cardEl() 都在这里，
     复制一份以后改卡面必然两边走样。file:// 的 pathname 是 index.html，永远不会命中。 */
  var LB_PAGE = (typeof location !== "undefined") && /\/lb\/?$/.test(location.pathname);
  var LB_TABS = ['总榜', '火球', '飞弹', '糖果', '基米', '猛击'];
  var LB_DATA = { total: [], paths: {} };
  var lbTab = '总榜';

  function lbName() {
    try { return (localStorage.getItem(LB_KEY) || "").trim(); } catch (e) { return ""; }
  }
  function lbSaveName(n) {
    try { localStorage.setItem(LB_KEY, n); localStorage.removeItem(LB_SKIP); } catch (e) {}
  }
  /* 点过「先不打榜」就别每次刷新再问一遍（用户 2026-10-27：昵称弹窗太烦）。
     想上榜随时能从「排行」面板里补填昵称 —— 那里现在没有昵称也会画一个按钮。 */
  function lbNameSkipped() {
    try { return localStorage.getItem(LB_SKIP) === "1"; } catch (e) { return false; }
  }
  function lbNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  /* 昵称是玩家输入 —— 拼进 HTML 之前必须转义，不然一个人叫 `<img onerror=...>` 就能搞事 */
  function lbEsc(v) {
    return String(v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  /* 首次进入先要个昵称（只有服务器版会调）。next = 之后的流程（问教程）。 */
  function askNameFirst(next) {
    elPanel.innerHTML =
      "<h2>起个名字</h2>" +
      '<p class="sub">排行榜要用，最多 12 个字；之后可以在「排行」里改。</p>' +
      '<input id="lb-input" maxlength="12" placeholder="比如：井底老王" autocomplete="off"' +
        ' style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #E2DCCC;' +
        'background:#FFFDF8;font-size:14px;color:#4E473F;outline:none">' +
      '<div style="display:flex;gap:8px;margin-top:12px">' +
        '<button id="lb-skip" style="flex:0 0 32%">先不打榜</button>' +
        '<button class="pri" id="lb-ok" style="flex:1">就用这个昵称</button>' +
      "</div>";
    elMask.classList.add("on");
    var inp = $("lb-input");
    if (inp && inp.focus) inp.focus();
    var ok = function () {
      var v = ((inp && inp.value) || "").trim().slice(0, 12);
      if (!v) { if (inp && inp.focus) inp.focus(); return; }
      lbSaveName(v); closeOverlay(); next();
    };
    $("lb-ok").addEventListener("click", ok);
    if (inp) inp.addEventListener("keydown", function (e) { if (e.key === "Enter") ok(); });
    $("lb-skip").addEventListener("click", function () {
      try { localStorage.setItem(LB_SKIP, "1"); } catch (e) {}
      closeOverlay(); next();
    });
  }

  /* 页头的「排行」不再开浮层，直接进整页排行榜（v0.8.46）。
     file:// 下 LB_ON 为假，按钮本来就是隐藏的，走不到这里。 */
  function lbOpen() {
    /* ⚠️ 必须等到探测成功（LB_API === true）才跳：`lb` 是服务器的整页路由，
       静态托管下跳过去就是 404，而且玩家这一局的存档会白存。 */
    if (!LB_ON || LB_API !== true) return;
    gameSave();          /* 排行榜是另一个页面，返回时靠这份存档接上这一局 */
    location.href = 'lb';
  }

  /* 一排卡面。老记录里只有 id/name/lv：id 认不出来就退化成文字牌，
     别让一个坏 id 把整行搞没（数据只增不删，旧记录必须还能显示）。 */
  function lbpDeck(deck) {
    var wrap = document.createElement('div');
    wrap.className = 'lbp-deck';
    if (!deck || !deck.length) {
      wrap.innerHTML = '<span class="lbp-nocard">这局没有记录卡组</span>';
      return wrap;
    }
    for (var i = 0; i < deck.length; i++) {
      var c = deck[i] || {};
      if (c.id && CARDS[c.id]) { wrap.appendChild(cardEl(c.id, c.lv || 1)); continue; }
      var chip = document.createElement('span');
      chip.className = 'lbp-nocard';
      chip.textContent = (c.name || c.id || '?') + (c.lv > 1 ? ' ' + c.lv + '★' : '');
      wrap.appendChild(chip);
    }
    return wrap;
  }

  function lbpEmpty(msg) {
    var box = $('lbp-list');
    if (box) box.innerHTML = '<div class="lbempty">' + msg + '</div>';
  }

  function lbpPaint() {
    var box = $('lbp-list');
    if (!box) return;
    var list = (lbTab === '总榜') ? (LB_DATA.total || []) : ((LB_DATA.paths || {})[lbTab] || []);
    var tabs = $('lbp-tabs');
    if (tabs) {
      var bs = tabs.querySelectorAll('button');
      for (var t = 0; t < bs.length; t++) {
        bs[t].className = (bs[t].getAttribute('data-tab') === lbTab) ? 'on' : '';
      }
    }
    if (!list.length) { lbpEmpty('这个榜还没有人上榜'); return; }
    var me = lbName();
    box.innerHTML = '';
    for (var i = 0; i < list.length; i++) {
      var r = list[i] || {};
      var row = document.createElement('div');
      row.className = 'lbp-row' + (i === 0 ? ' top1' : '') + (me && r.name === me ? ' me' : '');
      row.innerHTML = '<div class="lbp-head">' +
        '<span class="lbrk">' + (i + 1) + '</span>' +
        '<span class="lbnm">' + lbEsc(r.name || '无名') + '</span>' +
        (r.path ? '<span class="lbp-path">' + lbEsc(r.path) + '</span>' : '') +
        '<b class="lbsc">' + lbNum(r.score || 0) + '</b>' +
        '</div>';
      row.appendChild(lbpDeck(r.deck));
      box.appendChild(row);
    }
  }

  /* 整页排行榜的外壳：只建一次，之后切标签只重画笔列表 */
  function lbpBoot() {
    document.body.classList.add('lbon');
    /* 排行榜不参与假横屏（竖屏读内容不该被转 90°），这里立刻重算一次状态 */
    updateOrientation();
    document.title = '排行榜 · 井底牌局';
    var el = $('lbpage');
    if (!el) return;
    var who = lbName();
    el.innerHTML =
      '<div class="lbp-top">' +
        '<div><div class="lbp-title">排行榜</div>' +
          '<div class="lbp-sub">名次按<b>最后一回合</b>的得分排；流派榜按开局礼盒锁的那条线' +
            '（火球 / 飞弹 / 糖果）分开排。下面那排卡就是打出这个分数时的出战卡组。</div></div>' +
        '<div class="lbp-act">' +
          '<span class="lbp-me">昵称：<b>' + (who ? lbEsc(who) : '未设置') + '</b> ' +
            '<button class="lbmine" id="lbp-rename">' + (who ? '改名' : '填昵称') + '</button></span>' +
          '<button class="qbtn lbp-back" id="lbp-back">返回游戏</button>' +
        '</div>' +
      '</div>' +
      '<div class="lbtabs lbp-tabs" id="lbp-tabs">' + LB_TABS.map(function (t) {
        return '<button data-tab="' + t + '" class="' + (t === lbTab ? 'on' : '') + '">' + t + '</button>';
      }).join('') + '</div>' +
      '<div class="lbp-list" id="lbp-list"><div class="lbempty">加载中…</div></div>';
    var bs = el.querySelectorAll('#lbp-tabs button');
    for (var i = 0; i < bs.length; i++) {
      bs[i].addEventListener('click', function () {
        lbTab = this.getAttribute('data-tab'); lbpPaint();
      });
    }
    $('lbp-back').addEventListener('click', function () { location.href = './'; });
    $('lbp-rename').addEventListener('click', function () {
      var v = window.prompt('新昵称（最多 12 个字）', lbName());
      if (v === null) return;
      v = (v || '').trim().slice(0, 12);
      if (!v) return;
      lbSaveName(v);
      lbpBoot();      /* 重画：昵称和"自己那行"的高亮都要跟着变 */
    });
    lbLoad();
  }

  function lbLoad() {
    fetch("/api/rogue/lb", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) { LB_DATA = d || { total: [], paths: {} }; lbpPaint(); })
      .catch(function () { lbpEmpty("连不上服务器，稍后再试"); });
  }

  /* 通关时提交：**只报最后一回合的分数**（S.score，不是 S.total） */
  function lbSubmit() {
    if (!LB_ON || LB_API === false || !lbName()) return;
    var deck = [];
    for (var i = 0; i < S.slots.length; i++) {
      var cd = S.slots[i] ? cardById(S.slots[i]) : null;
      if (cd) deck.push({ id: cd.id, name: CARDS[cd.id].name, lv: cd.lv || 1 });
    }
    var body = { name: lbName(), score: S.score, path: S.shopFilter || null, deck: deck, round: S.round };
    fetch("/api/rogue/lb", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (d) {
      var el = $("lb-send");
      if (!el) return;
      el.textContent = (d && d.ok)
        ? "已记入排行榜：本回合 " + lbNum(body.score) + " 分" + (d.better ? "（刷新了你的最好成绩）" : "")
        : "这次没能记入排行榜";
    }).catch(function () {
      var el = $("lb-send");
      if (el) el.textContent = "连不上服务器，没记入排行榜";
    });
  }

  function askQuit() {
    /* ⚠️ 不能只看协议：纯静态托管也是 https，但没有大厅（见 leaveGame 的注释）。 */
    var toLobby = LB_API !== false && /^https?:$/.test(location.protocol);
    var origin = document.activeElement;
    function action(id,icon,title,sub) {
      return '<button id="'+id+'"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">'+icon+'</svg>'+
        '<span><b>'+title+'</b>'+(sub?'<small>'+sub+'</small>':'')+'</span></button>';
    }
    elPanel.innerHTML =
      '<section class="quit-sheet" role="dialog" aria-modal="true" aria-labelledby="quit-title">'+
      '<header class="comic-hd"><h2 id="quit-title">退出本局？</h2>'+
        '<span class="comic-count">第 <strong>'+S.round+'</strong> 回合</span>'+
        '<button class="comic-x" id="q-close" aria-label="关闭退出确认" title="关闭（Esc）">×</button></header>'+
      '<div class="quit-body"><div class="quit-pic"><svg viewBox="0 0 230 292" class="quit-hero" aria-hidden="true" fill="none" stroke="#241f26" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path fill="#fffbe6" stroke="none" d="M-64 42L67 115L34 18L97 83L119 2L142 99L209 54L184 130L272 100L179 181L213 237L139 225L160 307L24 297L69 209L-62 252L27 181L-44 140L56 146Z"/><path d="M12 46L41 75M5 64L31 82M175 212L197 232M168 225L174 241" stroke-width="4"/><path fill="#ef4227" d="M113 186Q35 208 -14 136L-4 174L-44 153Q-30 216 36 219L-13 240Q44 250 85 217Z"/><path fill="#ff9e22" stroke="none" d="M67 201Q12 207 -8 177Q9 207 49 211L28 218Q51 217 67 201"/><path fill="#302c3c" d="M83 184L132 192L149 285L172 330H39L72 261Z"/><path fill="#686076" stroke="none" d="M86 213L118 203L137 255L116 235L102 246Z"/><path d="M85 211Q48 239 60 257Q74 274 133 246M131 207L150 246L167 178" stroke-width="23"/><path d="M82 214Q56 237 62 254L68 256M150 242L165 188" stroke="#575164" stroke-width="8"/><path fill="#fff8df" d="M109 245L119 231L137 228L147 242L139 257L116 261Z"/><path fill="#ed4427" d="M66 173L130 171L148 193L124 214L65 203L59 189Z"/><path fill="#ffb032" stroke="none" d="M72 188L130 195L121 201L72 195Z"/><g transform="rotate(-8 106 125)"><path fill="#fffcf0" d="M36 119C36 22 184 35 184 123C184 207 36 222 36 119Z"/><path fill="#efca90" stroke="none" d="M49 102Q44 183 149 177Q110 199 73 173Q36 150 49 102Z"/><path d="M98 111L113 103M150 107L165 112" stroke-width="5"/><g fill="#241f26" stroke="none"><ellipse cx="115" cy="130" rx="6" ry="12"/><ellipse cx="157" cy="128" rx="5.5" ry="11"/></g><path d="M124 157Q132 151 142 157" stroke-width="4"/><path d="M76 137L71 145M85 139L81 147" stroke="#ec9b62" stroke-width="3"/></g><path fill="#fff9e9" d="M149 203L139 184L117 175Q106 166 117 160L151 170L157 155Q163 149 170 156L176 165Q190 163 188 175L181 196L169 205Z"/><path d="M175 166L170 178M150 170L146 180" stroke-width="4"/><path fill="#ffbf33" d="M145 201L181 193L183 207L149 215Z"/><g transform="rotate(13 171 41)" fill="#ec3a21" stroke-width="4"><path d="M147 32Q145 7 171 6Q198 6 197 26Q197 40 182 47L180 55H164Q161 41 175 33Q186 24 173 21Q164 20 163 33Z"/><path d="M164 62H180L179 76H163Z"/></g><path fill="#fffcde" stroke-width="3" d="M33 90L37 106L49 111L37 116L33 133L29 116L16 111L29 106ZM180 240L184 252L195 257L184 260L180 274L176 260L166 256L176 252Z"/></svg></div><div class="quit-actions">'+
      action('q-back','<path fill="#fff9dd" d="M6 3L21 12L6 21Z"/>','继续游戏')+
      (TUTO ? '' : action('q-restart','<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>','重开本回合',
        '卡组和金币恢复到回合开始时的状态，事件和商店货架重新抽取。'))+
      action('q-go','<path d="M10 3H3V21H10M9 12H22M17 7L22 12L17 17"/>',toLobby?'回到大厅':'重开一局',
        toLobby?'退出后，本局进度不会保留。':'从第一回合重新开始，本局进度不会保留。')+
      '</div></div></section>';
    elMask.classList.add('on');
    function resumeGame() {
      hideMask();
      if (origin && origin.focus) origin.focus({preventScroll:true});
    }
    $('q-close').addEventListener('click',resumeGame);
    $('q-back').addEventListener('click',resumeGame);
    $('q-back').focus({preventScroll:true});
    if (!TUTO) $('q-restart').addEventListener('click', function () {
      if (screenOf(S.phase) === 'battle') turnPage(false,S.round,restartRound);
      else restartRound();
    });
    $('q-go').addEventListener('click', leaveGame);
  }

  /* 「教程」按钮：去 `_tutorial.html`（教程入口页 → index.html?tuto=1）。
     ⚠️ 教程是**另开一局**，当前进度不会保留 —— 已经在打就弹个确认，别让人手滑丢掉进度。
     一局还没开始（第 1 回合 + 手上没牌）就直接跳。 */
  function askTuto() {
    var started = S.round > 1 || S.deck.length > 0;
    if (!started) { location.href = '_tutorial.html'; return; }
    elPanel.innerHTML =
      '<h2>去新手教程？</h2>' +
      '<p class="sub">教程会重新开一局，当前这一局的进度不会保留。</p>' +
      '<div style="display:flex;gap:8px;margin-top:14px">' +
        '<button id="t-back" style="flex:1">继续打这局</button>' +
        '<button class="pri" id="t-go" style="flex:1">去教程</button>' +
      '</div>';
    elMask.classList.add('on');
    $('t-back').addEventListener('click', hideMask);
    $('t-go').addEventListener('click', function () { location.href = '_tutorial.html'; });
  }

  /* ---------- 事件 ---------- */

  $('btn-quit').addEventListener('click', askQuit);
  $('sh-btn-quit').addEventListener('click', askQuit);
  $('b-btn-quit').addEventListener('click', askQuit);
  $('btn-fight').addEventListener('click', function () {
    if (S.phase === 'prep' && order().some(Boolean)) turnPage(true,S.round,startBattle);
  });
  $('btn-shop').addEventListener('click', openShop);
  $('btn-prep').addEventListener('click', closeShop);
  $('btn-sell').addEventListener('click', function () { toggleSell(); });
  $('sh-btn-reroll').addEventListener('click', rerollShop);
  $('btn-skip').addEventListener('click', skipBattle);

  /* ============================================================
     卡牌图鉴（浮层）——页头的「图鉴」按钮打开
     ------------------------------------------------------------
     · 卡面复用 cardEl()，数据读 CARDS：和手牌 / 商店是**同一份渲染**，
       别在这儿另写一套卡表（`_codex.html` 里那份是当初的设计稿）
     · 两个筛选：分类（通用 / 飞弹 / 火球）+ 类型（攻击 / 辅助 / 变化），AND 关系
     · 等级只是**浏览用**的临时值（cdxLv），不碰任何真实卡牌状态
     ============================================================ */
  var cdxLv = 1, cdxMinor = '全部', cdxMajor = '全部';
  var CDX_MINOR = ['全部', '通用', '飞弹', '火球', '糖果', '基米', '猛击'];
  var CDX_MAJOR = ['全部', '攻击', '辅助', '变化'];

  function cdxIds() {
    return Object.keys(CARDS).filter(function (id) {
      var c = CARDS[id];
      if (cdxMinor !== '全部' && c.minor !== cdxMinor) return false;
      if (cdxMajor !== '全部' && c.major !== cdxMajor) return false;
      return true;
    });
  }
  var cdxIcons = {
    '全部':'<path fill="#ffcf3b" d="M2 2H10V10H2ZM14 2H22V10H14ZM2 14H10V22H2ZM14 14H22V22H14Z"/>',
    '通用':'<path d="M2 5L15 2L19 18L6 21Z" fill="#68c6dd"/><path d="M10 3L22 6L18 22L6 19Z" fill="#fff6d8"/><path fill="#ffbf26" d="M15 8L17 13L13 16L11 11Z"/>',
    '飞弹':'<path d="M6 12L2 11L6 7L11 7M12 18L13 22L17 18L17 13" fill="#f24c29"/><path d="M5 14Q12 2 22 2Q22 12 10 19Z" fill="#8dddf6"/><path fill="#ef5030" d="M14 4L20 10L22 2Z"/><path stroke="#e96721" d="M5 18L2 22M8 20L6 22"/>',
    '火球':'<path d="M10 2Q20 7 20 14Q20 22 12 22Q3 22 3 14L5 7L8 11Q12 8 10 2Z" fill="#ff5a2c"/><path d="M12 12Q20 20 12 21Q6 20 12 12" fill="#ffdf3a" stroke-width="1.2"/>',
    '糖果':'<path fill="#f2699b" d="M2 5L9 10L8 15L1 18L3 11ZM22 5L15 10L16 15L23 18L21 11Z"/><circle cx="12" cy="12" r="6.5" fill="#ffb7d4"/><path d="M12 7L9 16M16 9L13 17" stroke="#d93874"/>',
    '基米':'<path d="M3 4L9 8Q12 7 15 8L21 4V16Q20 21 12 21Q4 21 3 16Z" fill="#ffa633"/><path d="M8 13V14M16 13V14M11 16L12 17L13 16"/>',
    '猛击':'<path fill="#f25c2e" d="M5 20L3 13L5 6H9L10 3H14L15 5H19V8H22L20 17L16 21Z"/><path d="M5 11L12 10L15 14M10 5V9M15 6V9M19 8V11"/>',
    '攻击':'<path fill="#f27853" d="M6 15L17 3L22 2L21 7L10 18Z"/><path d="M3 12L13 22M7 18L3 22" stroke-width="3"/>',
    '辅助':'<path fill="#43c9a1" d="M8 2H16V8H22V16H16V22H8V16H2V8H8Z"/>',
    '变化':'<path fill="#ba91ff" d="M10 3Q12 12 20 13Q11 15 10 23Q8 15 1 13Q9 11 10 3Z"/><path d="M19 2V8M16 5H22" stroke="#8a53ca"/>'
  };
  function paintCdxFilters() {
    var el = $('cdx-fl');
    if (!el) return;
    function row(label,list,key) {
      var buttons=list.map(function (v) {
        return '<button class="cdxchip" data-'+key+'="'+v+'">'+
          '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="#241f26" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">'+cdxIcons[v]+'</svg>'+v+'</button>';
      }).join('');
      return '<div role="group" aria-label="'+label+'" data-kind="'+key+'" class="cdxset"><span class="cdxlab">'+label+'</span>'+buttons+'</div>';
    }
    if (!el.children.length) el.innerHTML=row('流派',CDX_MINOR,'minor')+row('类型',CDX_MAJOR,'major');
    el.querySelectorAll('button').forEach(function (b) {
      var on=b.dataset.minor===cdxMinor || b.dataset.major===cdxMajor;
      b.classList.toggle('on',on);
      b.setAttribute('aria-pressed',String(on));
    });
  }
  function paintCdx() {
    var grid = $('cdx-grid');
    if (!grid) return;
    var lvEl = $('cdx-lv');
    if (lvEl) Array.prototype.forEach.call(lvEl.querySelectorAll('button'), function (b) {
      var selected = +b.dataset.lv === cdxLv;
      b.classList.toggle('on',selected);
      b.setAttribute('aria-pressed',String(selected));
    });
    var ids = cdxIds();
    var y = grid.scrollTop;
    grid.innerHTML = '';
    ids.forEach(function (id) { grid.appendChild(cardEl(id, cdxLv)); });
    if (!ids.length) {
      grid.innerHTML = '<div class="cdxempty">没有符合条件的卡牌<br><button id="cdx-reset">查看全部卡牌</button></div>';
      $('cdx-reset').addEventListener('click',function () { cdxMinor = cdxMajor = '全部'; paintCdx(); });
    }
    grid.scrollTop = y;
    var n = $('cdx-n');
    if (n) n.innerHTML = '<strong>'+ids.length+'</strong> / '+Object.keys(CARDS).length+' 张';
    paintCdxFilters();
  }
  function cdxOpen() {
    var el = $('cdx');
    return !!(el && el.classList.contains('on'));
  }
  function openCodex() {
    var el = $('cdx');
    if (!el) return;
    el.classList.add('on');
    paintCdx();
    $('cdx-x').focus({preventScroll:true});
  }
  function closeCodex() {
    var el = $('cdx');
    if (el) el.classList.remove('on');
    hideTip();
    $('btn-codex').focus({preventScroll:true});
    maybeDragTip();
  }

  /* 图鉴里的交互：分类 / 类型 chip、等级、关闭 */
  $('cdx-fl').addEventListener('click', function (e) {
    var b = e.target.closest('.cdxchip');
    if (!b) return;
    $('cdx-grid').scrollTop = 0;
    if (b.hasAttribute('data-minor')) cdxMinor = b.getAttribute('data-minor');
    if (b.hasAttribute('data-major')) cdxMajor = b.getAttribute('data-major');
    paintCdx();
  });
  $('cdx-lv').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-lv]');
    if (!b) return;
    cdxLv = parseInt(b.getAttribute('data-lv'), 10) || 1;
    paintCdx();
  });
  // 弹窗打开时，Tab 只在本页的操作与卡牌列表之间移动。
  document.addEventListener('keydown',function(e) {
    if (e.key !== 'Tab') return;
    var dialog = cdxOpen() ? $('cdx') : $('q-back') ? elPanel : null;
    if (!dialog) return;
    var items = dialog.querySelectorAll('button:not(:disabled),[tabindex="0"]');
    var first = items[0], last = items[items.length-1];
    if (!first) return;
    if (!dialog.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus({preventScroll:true});
    }
  });
  $('cdx-x').addEventListener('click', closeCodex);
  $('cdx').addEventListener('click', function (e) {
    if (e.target === this) closeCodex();     /* 点空白关，点面板不关 */
  });
  $('btn-codex').addEventListener('click', openCodex);
  $('btn-tuto').addEventListener('click', askTuto);
  /* 排行榜按钮：只有服务器版、且不在教程模式里才有意义。
     先探一次后端：纯静态托管（GitHub Pages 等）探完会把按钮自己收掉。 */
  lbProbe();
  if (LB_ON && !TUTO) $('btn-lb').addEventListener('click', function () { lbOpen(); });
  else { var lbBtn = $('btn-lb'); if (lbBtn) lbBtn.style.display = 'none'; }
  $('sh-btn-codex').addEventListener('click', openCodex);

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if ($('q-back')) { $('q-back').click(); return; }
    if (cdxOpen()) { closeCodex(); return; }      /* 图鉴开着就先关图鉴，别顺手退商店 */
    if (S.phase === 'battle') skipBattle();
    else if (S.phase === 'shop') closeShop();     /* 商店里按 Esc 回备战，和点"备战"一样 */
    else if (S.sellMode) { S.sellMode = false; paint(); }   /* 出售模式先退出 */
    else if (S.targeting) { S.targeting = 0; S.pending = 0; paint(); }   /* 取消选中的升级卡 */
  });

  /* ============================================================
     五、实验室（LAB）—— 只在 `index.html?lab=1` 时启用
     ------------------------------------------------------------
     目的：不花金币、不抽卡，直接拿到**任意卡牌 / 任意星级**，把组合丢进
     真实的战斗流程里看效果。入口页 `_lab.html` 会自动跳到 ?lab=1。

     ⚠️ 一条铁律：**这里不许出现任何伤害 / 连击 / 生效条件的计算**。
        面板只做两件事 —— 造牌（addCard / mergeCards）和把 resolve() 的结果摆出来。
        一旦在面板里自己算一遍，实验室和实战就会分叉，测出来的东西是假的。

     ⚠️ 战斗 / 结算阶段是只读的：加卡、升星、铺位一律被挡住，
        只有「回合」和「重开」能硬切（切之前会作废排队的演出）。
     ============================================================ */
  /* typeof 守卫：数值模拟脚本（_sim_cards.js）在裸 vm 里跑这段，没有 location。
     ?lab=1 和 #lab=1 都认（file:// 下改 hash 更方便）。 */
  var LAB = (typeof location !== 'undefined') &&
    /lab=1/.test((location.search || '') + (location.hash || ''));

  /* 新手教程：真引擎 + 引导气泡（见文件末尾「新手教程」一节）。
     ⚠️ 教程**不另做一套战斗逻辑** —— 只是把前两回合的开局固定住 + 盖一层气泡。 */
  var TUTO = (typeof location !== 'undefined') &&
    /tuto=1/.test((location.search || '') + (location.hash || ''));

  var labPrevHtml = '';      /* 预览区上次的 HTML，变了才重写，免得演出时闪 */

  function labEl(id) { return document.getElementById(id); }

  function labMsg(txt) {
    var el = labEl('lab-msg');
    if (!el) return;
    el.textContent = txt;
    el.classList.add('on');
    clearTimeout(labMsg.t);
    labMsg.t = setTimeout(function () { el.classList.remove('on'); }, 2200);
  }

  function labMount() {
    var box = labEl('labp');
    if (!box) return;
    box.classList.add('on');
    box.setAttribute('aria-hidden', 'false');
    document.body.classList.add('lab-on');

    /* 回合按钮：1..9 */
    var r = '';
    for (var i = 1; i <= TOTAL_ROUNDS; i++) {
      r += '<button data-lab="round" data-n="' + i + '">' + i + '</button>';
    }
    labEl('lab-rounds').innerHTML = r;

    /* 卡池：按小类分组（通用 / 飞弹 / 火球），保持卡表里的定义顺序 */
    var groups = [], byMinor = {};
    Object.keys(CARDS).forEach(function (id) {
      var g = CARDS[id].minor || '其他';
      if (!byMinor[g]) { byMinor[g] = []; groups.push(g); }
      byMinor[g].push(id);
    });
    labEl('lab-pool').innerHTML = groups.map(function (g) {
      return '<div class="lgrp">' + g + '</div>' + byMinor[g].map(function (id) {
        var c = CARDS[id];
        /* noLv 卡只有 1 星这一个选项，别摆出点不动的 2 / 3 */
        var st = '<span class="st" data-give="' + id + '" data-lv="1" title="加入 1 星">1</span>';
        if (!c.noLv) {
          st += '<span class="st" data-give="' + id + '" data-lv="2" title="加入 2 星">2</span>' +
                '<span class="st" data-give="' + id + '" data-lv="3" title="加入 3 星">3</span>';
          /* 四星（v0.8.31）：只有 maxLv:4 的卡才给这个按钮，别让所有卡都能造出 4 星 */
          if (maxLvOf(c) >= 4) {
            st += '<span class="st st4" data-give="' + id + '" data-lv="4" ' +
                  'title="加入 4 星（额外释放一次）">4</span>';
          }
        }
        return '<div class="lcard" data-q="' + (c.q || 'gray') + '">' +
          '<span class="nm" data-give="' + id + '" data-lv="1" title="' + c.name + '">' +
            c.name + '</span>' + st + '</div>';
      }).join('');
    }).join('');

    box.addEventListener('click', labClick);
    labEl('lab-fold').addEventListener('click', function () {
      /* 收起只是缩成胶囊，`on` 一直留着 —— 否则面板藏起来后再也点不回来 */
      var shut = box.classList.toggle('shut');
      document.body.classList.toggle('lab-on', !shut);
      this.textContent = shut ? '展开' : '收起';
    });
    labEl('lab-quit').addEventListener('click', function () {
      location.href = location.pathname;      /* 去掉 ?lab=1，回到正常游戏 */
    });
    labPaint();
  }

  function labClick(e) {
    var t = e.target, hit;
    if ((hit = t.closest && t.closest('[data-give]'))) {
      return labGive(hit.getAttribute('data-give'), parseInt(hit.getAttribute('data-lv'), 10));
    }
    if ((hit = t.closest && t.closest('[data-star]'))) {
      return labStar(parseInt(hit.getAttribute('data-star'), 10));
    }
    if (!(hit = t.closest && t.closest('[data-lab]'))) return;
    var act = hit.getAttribute('data-lab');
    /* `data-n="max"` = 直接顶到当前上限（实验室「拉满」用），别写死数字，
       否则以后改 MAX_CHARGE 又会漏掉这个按钮。 */
    var rawN = hit.getAttribute('data-n');
    var n = rawN === 'max' ? MAX_CHARGE : (parseInt(rawN, 10) || 0);

    if (act === 'round') return labGotoRound(n);
    if (act === 'coin') { S.coins += n; paint(); return labMsg('金币 ' + S.coins); }
    if (act === 'charge') {
      if (!n) S.charge = 0;        /* n=0 是「清空」，不是「加 0」 */
      else addCharge(n);
      paint();
      return labMsg('蓄能 ' + S.charge + ' 层（+' + Math.floor(S.charge / 10) + ' 连击）' +
        (S.charge >= MAX_CHARGE ? ' · 已满' : ''));
    }
    if (act === 'power') {
      /* 加的是**永久**那份：实验室要「设一次就不用再管」，跳回合也不清。 */
      if (!n) S.power = 0;
      else S.power = Math.max(0, Math.min(MAX_POWER - (S.powerRound || 0), S.power + n));
      paint();
      return labMsg('力量 ' + powerNow() + '（永久 ' + S.power + ' / 本回合 ' + S.powerRound + '）');
    }
    if (act === 'fill') return labFill();
    if (act === 'clearSlots') return labClearSlots();
    if (act === 'clearDeck') return labClearDeck();
    if (act === 'restart') { newGame(); return labMsg('已重开（卡组回到起始 4 张）'); }
  }

  /* 造一张卡进手牌。noLv 卡强制 1 星（和卡表一致）。 */
  function labGive(id, lv) {
    if (!CARDS[id]) return;
    if (S.phase === 'battle') return labMsg('战斗中不能改卡组 —— 先跳过或打完');
    var c = CARDS[id];
    var L = c.noLv ? 1 : Math.max(1, Math.min(maxLvOf(c), lv || 1));
    addCard(id, L);
    paint();
    labMsg('+' + c.name + '（' + L + ' 星）');
  }

  /* 升星 = **补一张同名同级再走真实的 mergeCards()**。
     这样 starCoin（升星给币）、starGain（火焰瓶给卡）、starTo（进化链）
     全都走实战那条路，不在实验室里另写一套。 */
  function labStar(slotIdx) {
    if (S.phase !== 'prep') return labMsg('只能在备战阶段升星');
    var uid = S.slots[slotIdx];
    var c = uid ? cardById(uid) : null;
    if (!c) return;
    var def = CARDS[c.id];
    if ((c.lv || 1) >= maxLvOf(def)) return labMsg('「' + def.name + '」已经是 ' + maxLvOf(def) + ' 星了');
    if (def.noLv && !def.starTo) return labMsg('「' + def.name + '」不参与合成（消耗品）');
    var lvBefore = c.lv || 1, nameBefore = def.name;
    var extra = addCard(c.id, lvBefore);
    if (!mergeCards(uid, extra)) return labMsg('这张卡现在合成不了');
    var now = cardById(uid);
    labMsg('合成：' + nameBefore + ' ' + lvBefore + ' 星 → ' +
      CARDS[now.id].name + ' ' + (now.lv || 1) + ' 星');
  }

  /* 切回合：决定槽位数（round+1，封顶 6）和分数线，用来测同一套卡在不同回合的表现 */
  function labGotoRound(n) {
    battleSeq++;                 /* 作废还在排队的演出步，避免迟到的 step 追上来 */
    clearTimers();
    hideMask();
    S.round = Math.max(1, Math.min(TOTAL_ROUNDS, n || 1));
    S.phase = 'prep';
    S.score = 0;
    S.powerRound = 0;            /* 跳回合等同过回合：临时力量清空，永久那份留着 */
    S.step = -1;
    S.pending = 0;
    S.targeting = 0;
    S.sellMode = false;
    S.earnCoins = 0;
    S.lastRes = null;
    for (var i = 0; i < S.slots.length; i++) S.slots[i] = null;
    /* 事件跟实战一样重抽（跳回合后照样要二选一），shopFilter 保留 */
    S.event = null;
    S.events = [];
    S.shopOn = false;
    S.freeReroll = 0;
    S.buyCopy = 0;
    S.shopMinQ = null;
    S.shop = null;
    paint();
    snapRound();             /* 跳回合也算"这一回合的开始"，重开本回合回到跳跃点 */
    openEvents();            /* 会再 paint 一次，面板盖在备战屏上 */
    labMsg('第 ' + S.round + ' 回合 · ' + slotCap() + ' 个槽位');
  }

  /* 把手牌依次塞进空槽（不动已经放好的） */
  function labFill() {
    if (S.phase !== 'prep') return labMsg('只能在备战阶段铺位');
    var cap = slotCap(), hand = handCards(), k = 0;
    for (var i = 0; i < cap; i++) {
      if (S.slots[i]) continue;
      if (k >= hand.length) break;
      S.slots[i] = hand[k++].uid;
    }
    paint();
    if (!k) labMsg('没有空槽或没有手牌了');
  }

  function labClearSlots() {
    if (S.phase === 'battle') return labMsg('战斗中不能清槽');
    for (var i = 0; i < S.slots.length; i++) S.slots[i] = null;
    S.pending = 0; S.targeting = 0;
    paint();
  }

  /* 清空卡组：连槽位一起清（否则槽里留着指向已删卡的 uid） */
  function labClearDeck() {
    if (S.phase === 'battle') return labMsg('战斗中不能清卡组');
    S.deck = [];
    for (var i = 0; i < S.slots.length; i++) S.slots[i] = null;
    S.pending = 0; S.targeting = 0; S.sellMode = false;
    paint();
    labMsg('卡组已清空');
  }

  /* 干跑预览：用**和 paintPrep 完全相同的参数**跑 resolve（只传蓄能、不传 rng）。
     不传 rng 时 rollGain 恒成功 = 上界，和卡面 deadAt 同源 —— 不传才能保证
     预览和「卡面变灰」看到的是同一个世界。 */
  function labPreview() {
    var ord = order();
    if (!ord.some(function (x) { return !!x; })) {
      return { html: '<div class="lprev"><div class="empty">槽位是空的 —— 先在卡池点几张，再点「铺满槽位」</div></div>',
        dmg: 0, tier: 0 };
    }
    var res = resolve(ord, { charge: S.charge, power: powerNow() });
    var th = tiersOf(S.round);
    var n = tierCount(res.dmg, S.round);

    var h = res.log.map(function (e) {
      /* ⚠️ 幻化卡在 resolve 里已经被替换成目标卡（e.id / e.name / e.lv 都是目标卡的），
         所以这里要**从槽位反查真实那张卡**来判断「能不能补一张同名卡升星」，
         否则会给幻化卡挂一个点了必然失败的 ↑。 */
      var realUid = S.slots[e.slot];
      var real = realUid ? cardById(realUid) : null;
      var rdef = real ? CARDS[real.id] : null;
      var realLv = real ? (real.lv || 1) : 1;
      var isCopy = !!e.copyTo;
      var val = e.dmg > 0
        ? (e.times > 1 ? e.per + '×' + e.times + '=' + e.dmg : String(e.dmg))
        : '—';
      /* noLv 卡通常不能合成，但**带 starTo 的进化链例外**（小火苗 → 新生之焰），
         判断要和 canMerge() 保持一致，否则链上的卡在这里就没有升星入口。 */
      var canStar = rdef && (rdef.starTo || !rdef.noLv) && realLv < maxLvOf(rdef);
      var title = (isCopy && rdef)
        ? '<span class="n">' + rdef.name + ' → ' + e.name +
          ' <i style="font-style:normal;color:#C2BCAE">' + (e.lv || 1) + '★</i></span>'
        : '<span class="n">' + e.name +
          ' <i style="font-style:normal;color:#C2BCAE">' + (e.lv || 1) + '★</i></span>';
      return '<div class="pl' + (e.dead ? ' dead' : '') + '">' +
        '<span class="no">' + (e.slot + 1) + '</span>' +
        title +
        '<span class="d' + (e.dmg > 0 ? '' : ' zero') + '">' + val + '</span>' +
        (canStar ? '<span class="up" data-star="' + e.slot + '" title="补一张同级合成升星">↑</span>' : '') +
        (e.note ? '<span class="nt">' + e.note + '</span>' : '') +
        '</div>';
    }).join('');

    h += '<div class="lsum"><b>' + res.dmg + '</b><span>分 · ' + n + ' / 3 档 · 共得 ' +
      (res.coins + coinsFor(res.dmg, S.round)) + ' 币</span></div>';
    h += '<div class="lsum sm"><span>分数线 ' + th.join(' / ') +
      (res.gain && res.gain.length
        ? ' · 结算后获得 ' + res.gain.map(function (g) { return CARDS[g.id].name; }).join('、')
        : '') + '</span></div>';
    return { html: '<div class="lprev">' + h + '</div>', dmg: res.dmg, tier: n };
  }

  function labPaint() {
    if (!LAB || !S) return;
    var rounds = labEl('lab-rounds');
    if (!rounds) return;
    var btns = rounds.children;
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].classList) btns[i].classList.toggle('on', (i + 1) === S.round);
    }
    var coin = labEl('lab-coin'), charge = labEl('lab-charge'), powerEl = labEl('lab-power');
    if (coin) coin.textContent = S.coins;
    if (charge) charge.textContent = S.charge;
    if (powerEl) powerEl.textContent = powerNow();   /* 永久 + 本回合，和备战页徽章一致 */

    var pv = labPreview();
    if (pv.html !== labPrevHtml) {
      labPrevHtml = pv.html;
      var box = labEl('lab-prev');
      if (box) box.innerHTML = pv.html;
    }
    /* 常驻摘要 */
    var totalEl = labEl('lab-total'), tierEl = labEl('lab-tier'), slotEl = labEl('lab-slotnum');
    var filled = S.slots.slice(0, slotCap()).filter(function (x) { return !!x; }).length;
    if (totalEl) totalEl.textContent = pv.dmg;
    if (tierEl) tierEl.textContent = pv.tier + ' / 3 档';
    if (slotEl) slotEl.textContent = filled + ' / ' + slotCap() + ' 槽';
  }

  /* ============================================================
     六、测试钩子
     ============================================================ */
  window.__cards = {
    version: '0.9.14',
    MAX_SLOT: MAX_SLOT,
    MAX_LV: MAX_LV,
    maxLvOf: maxLvOf,       /* 单卡上限（默认 3，maxLv:4 的才有四星）*/
    dataIdx: dataIdx,       /* 按等级取数据时的下标（4★ 一律读 3★ 那一档）*/
    MAX_CHARGE: MAX_CHARGE,
    MAX_POWER: MAX_POWER,       /* 力量上限 9999（封的是永久+本回合的总量） */
    MAX_LOAD: MAX_LOAD,         /* 蓄力上限 9999（猛击流派） */
    lbOpen: lbOpen,             /* 排行榜面板（测试/调试用） */
    lbSubmit: lbSubmit,         /* 上报一条成绩（测试/调试用） */
    lbName: lbName,
    TOTAL_ROUNDS: TOTAL_ROUNDS,
    SHOP_ROUNDS: SHOP_ROUNDS,
    CARDS: CARDS,
    PRICE: PRICE,
    SELL: SELL,
    ROUNDS: ROUNDS,
    TIER_COIN: TIER_COIN,
    tierCoinOf: tierCoinOf,
    EVENTS: EVENTS,
    ROUND_EVENTS: ROUND_EVENTS,
    rollEvents: rollEvents,
    openEvents: openEvents,
    chooseEvent: chooseEvent,
    eventChipText: eventChipText,
    grayOf: grayOf,
    TERMS: TERMS,
    BUFFS: BUFFS,
    tiersOf: tiersOf,
    mobOfRound: mobOfRound,
    resolve: resolve,
    hitCalc: hitCalc,
    hitsOf: hitsOf,
    buffList: buffList,
    chargeBonus: chargeBonus,
    addCharge: addCharge,
    tierCount: tierCount,
    coinsFor: coinsFor,
    levelText: levelText,
    emphasize: emphasize,
    cardEl: cardEl,
    HIT_FLOAT: HIT_FLOAT,
    slotCountFor: slotCountFor,
    screenOf: screenOf,

    newGame: newGame,
    state: function () { return S; },
    order: order,
    hand: handCards,
    slotCap: slotCap,
    pick: pickCard,
    clickCard: clickCard,
    clickSlot: clickSlot,
    clearSlots: clearSlots,
    moveTo: moveTo,
    canMerge: canMerge,
    upgradeableBy: upgradeableBy,
    merge: mergeCards,
    useUpgrade: useUpgrade,
    canUp: canUp,
    sellValue: sellValue,
    sellText: sellText,
    sellOffer: sellOffer,
    sell: sellCard,
    toggleSell: toggleSell,
    preview: function () {
      var ord = order();
      return ord.some(function (x) { return !!x; })
        ? resolve(ord, { charge: S.charge }).dmg : 0;
    },

    fight: startBattle,
    skip: skipBattle,
    next: nextRound,
    animationFor: animationFor,
    SPEED: SPEED,
    /* 测试用：一次跑完整个战斗（不演出），返回结果 */
    fightFast: function () {
      if (S.phase !== 'prep') return null;
      var ord = order();
      if (!ord.some(function (x) { return !!x; })) return null;
      S.phase = 'battle';
      S.score = 0;
      S.earnCoins = 0;
      var res = resolve(ord, { charge: S.charge, power: powerNow(), rng: rng });
      S.lastRes = res;
      applyResult(res);
      return res;
    },

    shopOpen: openShop,
    buy: buyOffer,
    shopClose: closeShop,
    shopList: function () { return S.shop; },
    shelfMerges: shelfMerges,       /* 货架「可合成」高亮的判定（测试按它对账） */
    rollShop: rollShop,             /* 直接摇一次货架（统计品质分布用） */
    isShopRound: isShopRound,
    shopAvailable: shopAvailable,
    SHOP_ALWAYS: SHOP_ALWAYS,
    SHOP_ODDS: SHOP_ODDS,           /* 每回合的品质概率表（测试脚本按它对照实测分布） */
    shopOdds: shopOdds,
    reroll: rerollShop,
    rerollCost: rerollCost,
    openShop: openShop,
    closeShop: closeShop,
    shelfCells: function () { return elShelf ? elShelf.children.length : 0; },

    /* 实验室（?lab=1）—— 只有 .on 时才有 DOM，测试里一般用不到，
       但留着这四个入口，方便脚本一次造好一套卡组再跑 fightFast。 */
    LAB: LAB,
    labGive: labGive,
    labClick: labClick,
    labStar: labStar,
    labGotoRound: labGotoRound,
    labFill: labFill,
    labClearDeck: labClearDeck,
    labPreview: labPreview,

    /* 测试用：直接塞一张卡进卡组（绕过商店） */
    grant: function (id, lv) {
      if (!CARDS[id]) return 0;
      var uid = addCard(id, lv);
      paint();
      return uid;
    },
    placeAt: function (uid, i) {
      if (S.phase !== 'prep' || i < 0 || i >= slotCap()) return false;
      var at = inSlot(uid);
      if (at >= 0) S.slots[at] = null;
      S.slots[i] = uid;
      paint();
      return true;
    },
    _paint: paint
  };

  /* ============================================================
     新手教程（?tuto=1）—— 真引擎 + 一层气泡
     ------------------------------------------------------------
     · **不复制任何战斗逻辑**：还是 newGame → 选事件 → 放卡 → 出战 → 结算。
       教程只做两件事：把前两回合的开局钉死（礼盒 / 强制开商店，见 openEvents），
       再盖一层引导气泡（本段）。
     · 每一步 = { hi: 要高亮的 CSS 选择器（null = 整屏压暗居中），txt, adv }
       adv = 'next'（玩家点「下一步」）/ 'end'（结束页）/ function（条件满足自动过）
     · 高亮框每 300ms 按 getBoundingClientRect 重算 —— paint() 会整块重建
       手牌 / 槽位，缓存 rect 迟早错位；也**不要往游戏元素上加类**（会被冲掉）。
     ============================================================ */
  var tutoStep = -1, tutoTimer = 0, tutoGave = false, tutoEnt = {};

  /* 每一步：{ hi 高亮/气泡锚点, allow 允许操作区（默认=hi）, free 不挡操作,
                 adv 自动判定条件, ensurePair 进这步时保证有一对可合成的, txt }
     ⚠️ **每一步都是"玩家做出动作"才往下走**：没有"下一步"按钮，也没有定时自动播放。
        判定只读游戏状态（选过事件 / 点过卡 / 放过槽 / 打过一场 / 买过 / 刷过 / 合过 / 卖过…）。
        纯讲解不单独成步 —— 要么并进相邻的动作步，要么把"看完"变成一个小动作
        （比如"手牌这一步"要求玩家先点一张卡）。 */
  var TUTO_STEPS = [
    { hi: '#mask .evs', adv: function () { return !!S.event; }, txt:
      '<b>欢迎来到井底牌局</b><br>目标：9 个回合打出尽可能高的分，教程只走<b>前 2 回合</b>。<br><br>' +
      '<b>① 事件：每回合二选一</b><br>开局两个都是「礼盒」—— 直接给你 3 张卡。<b>点一个</b>。' },
    { hi: '#hand', adv: tutoPicked, txt:
      '<b>② 手牌 = 你的卡组</b><br>卡面左上 <b>伤害 × 连击</b>，右上星级，最下面一行是效果；灰底普通卡，蓝 / 紫 / 金越来越强。<br>' +
      '多给你的那张<b>「强力打击」是教学卡</b>，随便拖着玩 / 卖掉都行。<br><br><b>点一张卡</b>选中它。' },
    { hi: '#slots', allow: '#hand, #slots', adv: slotFilled, txt:
      '<b>③ 把卡放进出战槽</b><br><b>再点下面一个槽位</b>（也可以直接拖进去）。<br>' +
      '槽位随回合解锁，第 1 回合只有 2 格。' },
    { hi: '#btn-fight', adv: function () { return S.phase === 'battle'; }, txt:
      '<b>④ 出战</b><br>按槽位从左到右依次结算，<b>打多少伤害就是多少分</b>。点它开始。' },
    { hi: '.arena', adv: function () { return S.phase === 'result'; }, txt:
      '<b>⑤ 战斗演出</b><br>每次攻击都是「前摇 → 爆发 → 命中停顿」，本场<b>最后一击</b>是穿刺特写。<br>' +
      '嫌慢可以按「跳过演出」。' },
    { hi: '#panel', adv: function () { return S.round === 2 && S.phase === 'prep'; }, txt:
      '<b>⑥ 结算</b><br>分数够三档就给金币，金币留到下回合买卡。<br><b>点「下一回合」</b>。' },
    { hi: '#btn-shop', adv: function () { return S.phase === 'shop'; }, txt:
      '<b>⑦ 商店（第 2 回合）</b><br>买卡 / 刷新 / 合成升星都在这儿。<b>点「商店」进去</b>。' },
    { hi: '#shelf', adv: function () { return S.deck.length > tutoEnt.deck; }, txt:
      '<b>⑧ 货架</b><br>能和你手里的牌<b>合成</b>的那一格会亮金框 + 挂「可合成」。<br>' +
      '<b>买一张</b>（点货格下面的「买下」）。' },
    { hi: '#sh-btn-reroll', adv: function () { return S.shop !== tutoEnt.shop; }, txt:
      '<b>⑨ 刷新</b><br>货架不满意就点「刷新」：<b>固定 1 币</b>；有免费次数时先扣次数、不花钱。<br>' +
      '三格品质按回合查概率表，越往后越容易出紫卡 / 金卡。<b>点一下刷新试试</b>。' },
    { hi: '#btn-prep', adv: function () { return S.phase === 'prep'; }, txt:
      '<b>⑩ 回备战</b><br><b>点「备战」</b>回去，把新买的卡放进槽位。' },
    { hi: '#hand .cf', allow: '#hand', ensurePair: true, adv: function () { return !tutoHasPair(); }, txt:
      '<b>⑪ 合成升星</b><br>把一张卡<b>拖到另一张同名同星</b>的卡上松手 → 合成，等级 +1（伤害直接翻倍）。<br>' +
      '（手里没对子的话，这一格会给你补一张同名的。）' },
    { hi: '#sellzone', free: true, sell: true, adv: tutoSold, txt:
      '<b>⑫ 出售</b><br>按住一张卡往拖，底部中间的<b>出售区</b>会浮出来并标明能卖多少，拖进去就卖掉。<br>' +
      '拿那张教学卡练手正好。（触屏：点左下角「出售」再点卡。）' },
    /* ⚠️ 这一步的允许区必须**带上手牌和槽位**：nextRound() 每回合都会把槽位清空，
        第 2 回合进来时槽里一张牌都没有，「出战」是灰的、点不动。
        只允许点「出战」的话就会死在这一步（用户 2026-10-26 报的就是这个）。
        顺便这也是该教的机制：**每回合都要重新构筑一次。** */
    { hi: '#btn-fight', allow: '#hand, #slots, #btn-fight',
      adv: function () { return S.phase === 'battle'; }, txt:
      '<b>⑬ 第 2 回合出战</b><br><b>槽位每回合都会清空</b> —— 先把卡重新放进去（点卡 → 点槽位），' +
      '再点「出战」。看看新买的卡 / 合成后的卡怎么改变输出。' },
    { hi: '.arena', adv: function () { return S.phase === 'result'; }, txt:
      '<b>打完这一场，教程就结束了。</b><br>等演出收尾（或点「跳过演出」）。' },
    { hi: null, adv: 'end', txt:
      '<b>教程结束</b><br>后面还有 7 个回合：事件更多、槽位到 6 格、商店会出紫卡和金卡。<br>' +
      '剩下的就靠你自己摸了。' }
  ];

  function slotFilled() { return S.slots.some(function (x) { return !!x; }); }
  /* "看过手牌"这一步的动作 = 玩家点起一张卡（或者直接拖进槽位也算，拖的时候不经过 pending） */
  function tutoPicked() { return !!S.pending || !!S.targeting || slotFilled(); }
  /* "出售过了" = 卡变少，或者金币变多（卖积蓄系不给币但会给蓄能，卡照样少一张） */
  function tutoSold() {
    return S.deck.length < tutoEnt.deck || S.coins > tutoEnt.coins;
  }


  function tutoEl(sel) {
    try { return sel ? document.querySelector(sel) : null; } catch (e) { return null; }
  }
  /* 选择器可以是列表（逗号分隔）—— 取它们的**并集包围盒**当允许区。
     多块区域的真实并集做不出来（四块矩形夹洞只支持一个洞），
     但这些区域本来就挨着（手牌在槽位上面），包围盒够用。 */
  function tutoRect(sel) {
    if (!sel) return null;
    var list;
    try { list = document.querySelectorAll(sel); } catch (e) { return null; }
    var r = null;
    for (var i = 0; i < list.length; i++) {
      var b = localRect(list[i]);          /* 假横屏时 rect 要换成 body 本地坐标 */
      if (!b.width || !b.height) continue;
      if (!r) r = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      else {
        r.left = Math.min(r.left, b.left); r.top = Math.min(r.top, b.top);
        r.right = Math.max(r.right, b.right); r.bottom = Math.max(r.bottom, b.bottom);
      }
    }
    return r;
  }
  /* 手里有没有一对「同名同星」的卡（能拖到一起合成）—— 用 canMerge 探针，
     别在这儿另写一套"同名同级"比较（进化链 / 满级判定会和拖拽分叉）。 */
  function tutoHasPair() {
    if (!S || !S.deck) return false;
    for (var i = 0; i < S.deck.length; i++) {
      for (var j = i + 1; j < S.deck.length; j++) {
        if (canMerge(S.deck[i], S.deck[j])) return true;
      }
    }
    return false;
  }
  /* 讲"出售"那一步把出售区临时显出来 —— 它平时是 visibility:hidden（只有拖动时才出现），
     不显出来玩家根本看不到要往哪儿拖。 */
  function tutoSellHint(on) {
    var z = $('sellzone');
    if (!z) return;
    z.style.visibility = on ? 'visible' : '';
    z.style.opacity = on ? '1' : '';
  }
  /* 教学用的那张卡：选完开局事件之后，额外塞一张**固定的**「强力打击 1★」。
     用途是给玩家随便拖着玩 / 卖掉练手 —— 礼盒发的那三张是随机牌，不该被当试验品。
     ⚠️ 只在第 1 回合、且已经选过事件时发一次（tutoGave 兜住，轮询反复跑也不会多发）。 */
  var TUTO_GIFT = { id: 'hit', lv: 1 };
  function tutoGiveCard() {
    if (tutoGave || !S || S.round !== 1 || !S.event) return;
    tutoGave = true;
    addCard(TUTO_GIFT.id, TUTO_GIFT.lv);
    paint();
  }

  /* 挡操作：四块矩形夹出一个"回"字，只把 r 那块留空。
     r = null 表示整屏都挡（纯讲解步）。 */
  function tutoBlock(r) {
    var blk = $('tuto-blk');
    if (!blk) return;
    var vb = viewBox(), vw = vb.w, vh = vb.h;   /* 假横屏时是 body 本地宽高 */
    var t = blk.querySelector('.bt'), b = blk.querySelector('.bb'),
        l = blk.querySelector('.bl'), rt = blk.querySelector('.br');
    if (!r) {
      t.style.cssText = 'left:0;top:0;width:' + vw + 'px;height:' + vh + 'px';
      b.style.cssText = l.style.cssText = rt.style.cssText = 'left:0;top:0;width:0;height:0';
      return;
    }
    var x1 = Math.max(0, r.left - 8), y1 = Math.max(0, r.top - 8);
    var x2 = Math.min(vw, r.right + 8), y2 = Math.min(vh, r.bottom + 8);
    t.style.cssText = 'left:0;top:0;width:' + vw + 'px;height:' + y1 + 'px';
    b.style.cssText = 'left:0;top:' + y2 + 'px;width:' + vw + 'px;height:' + Math.max(0, vh - y2) + 'px';
    l.style.cssText = 'left:0;top:' + y1 + 'px;width:' + x1 + 'px;height:' + (y2 - y1) + 'px';
    rt.style.cssText = 'left:' + x2 + 'px;top:' + y1 + 'px;width:' + Math.max(0, vw - x2) + 'px;height:' + (y2 - y1) + 'px';
  }

  /* 把高亮框贴到目标上、气泡摆在它下面（放不下就摆上面；再不行贴顶） */
  function tutoPlace() {
    var st = TUTO_STEPS[tutoStep];
    var hi = $('tuto-hi'), bub = $('tuto-bub'), blk = $('tuto-blk');
    if (!st || !hi || !bub) return;
    var vb = viewBox(), vw = vb.w, vh = vb.h;   /* 假横屏时是 body 本地宽高 */
    var rAnchor = tutoRect(st.hi);
    var rAllow = st.free ? null : (tutoRect(st.allow || st.hi) || rAnchor);

    /* 挡操作：free 的步骤不挡（要拖卡，路径穿过大片空白） */
    if (blk) {
      blk.classList.toggle('on', !st.free);
      if (!st.free) tutoBlock(rAllow);
    }
    /* 高亮 = **允许操作的区域**（两者不一致时，亮的就是能点的地方） */
    var rLit = rAllow || rAnchor;
    if (!rLit) {
      hi.className = 'tuto-hi';
      hi.style.cssText = '';
      hi.className = 'tuto-hi on';
      hi.style.left = '50%'; hi.style.top = '50%';
      hi.style.width = '1px'; hi.style.height = '1px';
      hi.style.boxShadow = '0 0 0 9999px rgba(46,40,32,.45)';
      bub.style.left = Math.round((vw - bub.offsetWidth) / 2) + 'px';
      bub.style.top = Math.round((vh - bub.offsetHeight) / 2) + 'px';
      return;
    }
    hi.style.boxShadow = '';
    hi.className = 'tuto-hi on';
    hi.style.left = (rLit.left - 6) + 'px';
    hi.style.top = (rLit.top - 6) + 'px';
    hi.style.width = (rLit.right - rLit.left + 12) + 'px';
    hi.style.height = (rLit.bottom - rLit.top + 12) + 'px';

    var rB = rAnchor || rLit;
    var bw = bub.offsetWidth, bh = bub.offsetHeight;
    var x = Math.min(Math.max(8, rB.left + (rB.right - rB.left) / 2 - bw / 2), vw - bw - 8);
    var y = rB.bottom + 14;
    if (y + bh > vh - 8) y = rB.top - bh - 14;
    if (y < 8) y = Math.min(vh - bh - 8, 24);
    bub.style.left = Math.round(x) + 'px';
    bub.style.top = Math.round(y) + 'px';
  }

  function tutoRender() {
    var st = TUTO_STEPS[tutoStep], bub = $('tuto-bub');
    if (!st || !bub) return;
    /* "合成"这一步必须保证有牌可合：手里没有同名同星的一对，就**补两张一样的**。
       玩家可能在上一步顺手把对子合了、或者卖掉了一张，光靠"开局补一张"兜不住。 */
    if (st.ensurePair && !tutoHasPair()) {
      addCard(TUTO_GIFT.id, TUTO_GIFT.lv);
      addCard(TUTO_GIFT.id, TUTO_GIFT.lv);
      paint();
    }
    /* 记下这一步开始时的状态，用来判断"玩家做成这件事了没有" */
    tutoEnt = { deck: S.deck.length, shop: S.shop, round: S.round, phase: S.phase, coins: S.coins };
    bub.hidden = false;
    $('tuto-stp').textContent = st.adv === 'end' ? '教程结束'
      : ('第 ' + (tutoStep + 1) + ' / ' + TUTO_STEPS.length + ' 步');
    $('tuto-txt').innerHTML = st.txt;
    /* 只有结束页有按钮（那是"动作"，不是"下一步"） */
    $('tuto-next').hidden = st.adv !== 'end';
    tutoSellHint(!!st.sell);
    tutoPlace();
  }

  function tutoNext() {
    var st = TUTO_STEPS[tutoStep];
    if (st && st.adv === 'end') { location.href = 'index.html'; return; }
    if (tutoStep < 0) return;
    tutoStep++;
    if (tutoStep >= TUTO_STEPS.length) { tutoEnd(); return; }
    tutoRender();
  }

  function tutoEnd() {
    if (tutoTimer) { clearInterval(tutoTimer); tutoTimer = 0; }
    tutoStep = -1;
    var hi = $('tuto-hi'), bub = $('tuto-bub'), blk = $('tuto-blk');
    if (hi) { hi.className = 'tuto-hi'; hi.style.cssText = ''; }
    if (bub) bub.hidden = true;
    if (blk) blk.classList.remove('on');
    tutoSellHint(false);
  }

  function tutoTick() {
    if (tutoStep < 0) return;
    tutoGiveCard();          /* 选完事件后补发那张教学卡（只发一次） */
    var st = TUTO_STEPS[tutoStep];
    tutoPlace();             /* 每帧重算：paint() 会重建 DOM，缓存 rect 会错位 */
    if (st.adv === 'end') return;
    /* 只认玩家动作：没有任何"到点自动过"的兜底 —— 卡住就说明这一步的判定写错了，
       要修判定，不是加定时器。 */
    if (typeof st.adv === 'function' && st.adv()) tutoNext();
  }

  function tutoBoot() {
    $('tuto-next').addEventListener('click', tutoNext);   /* 只有结束页那颗按钮会用到 */
    $('tuto-skip').addEventListener('click', function () { location.href = 'index.html'; });
    window.addEventListener('resize', function () { if (tutoStep >= 0) tutoPlace(); });
    tutoStep = 0;
    tutoRender();
    tutoTimer = setInterval(tutoTick, 250);
  }

  /* 浏览器后退直接命中 bfcache 时页面根本没重载 —— 手里这份是活的、比存档新，
     把存档清掉，免得之后某次刷新把更早的进度搬回来。 */
  window.addEventListener('pageshow', function (e) {
    if (e && e.persisted) {
      try { sessionStorage.removeItem(RESUME_KEY); sessionStorage.removeItem(SAVE_KEY); } catch (err) {}
    }
  });

  /* 从排行榜回来的话整份还原，否则开新局 */
  sound.mount();
  var resumed = gameRestore();
  if (!resumed) newGame();
  paint();
  if (resumed && S.phase === 'over') showFinal(true);   /* 通关后去看榜再回来：把结算面板摆回来 */
  if (LAB) labMount();      /* 面板要等 S 建好再挂，否则首次 labPaint() 拿不到状态 */
  if (TUTO) tutoBoot();     /* 教程要在 newGame 之后挂（开局事件面板已经摆好了） */
  /* 首次进入自动问一句要不要走教程：教程 / 实验室模式里不问，问过一次就不再问 */
  /* 首次进入：**先要昵称**（只有服务器版），再问要不要走教程。
     顺序不能反 —— 教程询问会接管面板并把事件面板还原，昵称放后面会盖掉它。 */
  var afterName = function () {
    if (!LAB && !TUTO && !tutoAsked()) { askTutoFirst(); return; }
    closeOverlay();      /* 没有别的要问了 → 回到事件面板（或备战屏） */
  };
  if (LB_PAGE) lbpBoot();      /* 整页排行榜：不弹昵称/教程，直接把榜单摆出来 */
  else if (resumed) {
    /* 回到中途的一局：昵称 / 教程早问过了，只把该露的界面摆正。
       ⚠️ 通关那一下不能走 closeOverlay —— 它会把刚摆好的结算面板关掉。 */
    if (S.phase !== 'over') closeOverlay();
  }
  else if (LAB || TUTO || !LB_ON || lbName() || lbNameSkipped()) afterName();
  else askNameFirst(afterName);
};
