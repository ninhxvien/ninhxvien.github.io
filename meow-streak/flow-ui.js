import {portrait, cafeColor, catMarkup} from './cafe/board.js';
import {playSparkles} from './animation.js';
import {closePopup} from './popup-ui.js';

const CONFETTI_COLORS = ['#ffcf56', '#ff7b89', '#7ec87e', '#76c7e8', '#c69df0', '#fff4d4'];

// Local-only outer loop. Does not alter puzzle state or animation timing.
export function createFlowUI({start, resume, home, settings, skipTutorial, sound, onHomePage, onPetCat}) {
  const shell = document.createElement('section');
  shell.id = 'flow-screen';
  shell.hidden = true;
  document.body.append(shell);
  let homeMoodTimer = 0, petRequestTimer = 0;
  function stopHomeDirector() {
    if (homeMoodTimer) { clearInterval(homeMoodTimer); homeMoodTimer = 0; }
    if (petRequestTimer) { clearTimeout(petRequestTimer); petRequestTimer = 0; }
  }

  const toolbar = document.createElement('div');
  toolbar.id = 'flow-toolbar';
  toolbar.innerHTML = '<button id="go-home" aria-label="Settings"></button><span id="coin-count">0 coins</span><button id="skip-guide" hidden>Skip</button>';
  document.querySelector('main').prepend(toolbar);
  toolbar.querySelector('#go-home').onclick = () => { sound('sfx_click_button'); settings(); };
  document.querySelector('#back-home').onclick = () => closePopup(document.querySelector('#settings'), home);
  toolbar.querySelector('#skip-guide').onclick = () => { sound('sfx_click_button'); skipTutorial(); };

  const main = document.querySelector('main');
  function show(content, result = false) {
    stopHomeDirector();
    shell.classList.toggle('result-sheet', result);
    if (result) {
      shell.setAttribute('role', 'dialog');
      shell.setAttribute('aria-modal', 'true');
      shell.setAttribute('aria-labelledby', 'result-title');
    } else {
      shell.removeAttribute('role');
      shell.removeAttribute('aria-modal');
      shell.removeAttribute('aria-labelledby');
    }
    shell.innerHTML = content;
    shell.hidden = false;
    main.hidden = !result;
    main.inert = result;
    if (!result) window.scrollTo(0, 0);
  }

  return {
    hud(coins, _guide, busy = false) {
      toolbar.querySelector('#coin-count').textContent = String(coins);
      // Unity 0a2e5c61: Level 1 guided tutorial removes the Skip button for a cleaner onboarding board.
      toolbar.querySelector('#skip-guide').hidden = true;
      toolbar.querySelectorAll('button').forEach(b => b.disabled = busy);
    },
    game() {
      stopHomeDirector();
      shell.hidden = true;
      shell.replaceChildren();
      main.hidden = false;
      main.inert = false;
    },
    home({account, next, nextDifficulty = 'normal', coins, canResume, shop, gift, life, claw, settings, profile, badges, earned, reveal, hasDailyGift, hasShopGift, clawReady, clawOrderReady}) {
      const holiday = document.body.classList.contains('holiday') || account.holiday.length > 0;
      // Pick 3 distinct lively cats for the cozy Home basket (newest unlocked first, with cute fallbacks).
      const trio = [];
      for (const id of [...account.classic].reverse().concat([5, 2, 4, 0, 1])) {
        if (!trio.includes(id)) trio.push(id);
        if (trio.length === 3) break;
      }
      const [hostCenter, hostLeft, hostRight] = trio;
      const avatar = Number.isInteger(account.avatar) ? account.avatar : 4;
      const isSpecial = account.specialAfter && account.specialAfter + 1 === next;
      const diffBadge = !canResume && !isSpecial && (nextDifficulty === 'hard' || nextDifficulty === 'superhard' || nextDifficulty === 'bonus')
        ? `<small class="play-diff-tag">${nextDifficulty === 'superhard' ? '🔥 Super Hard' : nextDifficulty === 'hard' ? '🔥 Hard' : '★ Bonus'}</small>` : '';
      const playText = canResume ? 'Resume' : isSpecial ? 'Play Special' : 'Play Level ' + next;

      const streakPill = account.winStreak > 0
        ? `<button type="button" class="home-streak" aria-label="Win streak: ${account.winStreak}" title="${account.winStreak} Win Streak"><img src="./cafe/art/icons/streak.webp" alt=""><span class="streak-count">${account.winStreak}</span></button>` : '';

      show(`<div class="home-motes" aria-hidden="true">
        <i style="--x:14%;--y:34%;--s:6px;--d:5.6s;--del:0s;--dx:12px"></i>
        <i style="--x:32%;--y:22%;--s:8px;--d:6.4s;--del:1.2s;--dx:-14px"></i>
        <i style="--x:72%;--y:24%;--s:7px;--d:5.8s;--del:.6s;--dx:16px"></i>
        <i style="--x:84%;--y:38%;--s:5px;--d:6.8s;--del:2.1s;--dx:-10px"></i>
        <i style="--x:24%;--y:46%;--s:6px;--d:6.1s;--del:2.8s;--dx:10px"></i>
        <i style="--x:78%;--y:48%;--s:7px;--d:5.4s;--del:1.7s;--dx:-12px"></i>
      </div>
      <div class="salon-bar">
        <button class="home-profile" aria-label="Profile and Badges"><img src="${portrait(avatar)}" alt=""><span class="profile-badge-count"><img class="profile-badge-icon" src="./cafe/art/icons/badge.webp" alt="">${earned}</span></button>
        <button class="home-life" aria-label="Lives"><img src="./cafe/art/icons/heart.webp" alt="">${account.unlimitedUntil > Date.now() ? '∞' : account.lives}</button>
        <button class="home-coins" aria-label="Coin shop"><img src="./cafe/art/icons/coin.webp" alt="">${coins.toLocaleString()}</button>
        <button class="home-settings" aria-label="Settings"><img src="./cafe/art/icons/settings.webp" alt=""></button></div>
       <img class="salon-logo" src="./cafe/art/meow-streak-logo.webp" alt="Meow Streak">
       ${streakPill}
       <div class="salon-trio">
         <button type="button" class="salon-cat salon-cat-left" data-cat-id="${hostLeft}" data-initial-pose="idle4" aria-label="Pet ${cafeColor(hostLeft)} cat"><img src="${portrait(hostLeft)}" alt=""></button>
         <button type="button" class="salon-cat salon-cat-right" data-cat-id="${hostRight}" data-initial-pose="idle3" aria-label="Pet ${cafeColor(hostRight)} cat"><img src="${portrait(hostRight)}" alt=""></button>
         <button type="button" class="salon-cat salon-cat-center" data-cat-id="${hostCenter}" data-initial-pose="idle2" aria-label="Pet ${cafeColor(hostCenter)} cat"><img src="${portrait(hostCenter)}" alt=""></button>
       </div>
       <section class="cat-album"><header><h2></h2><b class="album-count"></b></header>
         <div class="album-slots"></div><div class="album-pages" aria-label="Collections"></div></section>
       <button id="play-campaign" data-difficulty="${canResume ? 'normal' : nextDifficulty}"><span>${playText}</span>${diffBadge}</button>
       <div class="salon-links">
         <button class="home-gift${hasDailyGift ? ' has-dot' : ''}" aria-label="Daily Gift">Gifts</button>
         <button class="home-shop${hasShopGift ? ' has-dot' : ''}" aria-label="Shop">Shop</button>
         <button class="home-claw${clawReady ? ' has-dot' : ''}${clawOrderReady ? ' order-ready' : ''}" aria-label="Meow Arcade">Arcade</button>
       </div>`);

      let page = 0, down;
      const slots = shell.querySelector('.album-slots'), dots = shell.querySelector('.album-pages');
      function shelf(index, animateSwipe = false) {
        if (animateSwipe && index !== page) {
          sound(index > page ? 'sfx_slide_swipe_left' : 'sfx_slide_swipe_right', 1, .8);
        }
        page = index;
        onHomePage?.(page);
        const owned = page ? account.holiday : account.classic;
        shell.querySelector('.cat-album h2').textContent = page ? 'Christmas Cats' : 'Cat Collection';
        shell.querySelector('.album-count').textContent = (page && account.classic.length < 10 ? '🔒 ' : '') + owned.length + '/10';
        slots.classList.toggle('festive', Boolean(page));
        slots.innerHTML = Array.from({length: 10}, (_, i) => {
          const known = owned.includes(i);
          return `<span class="album-cat${known ? '' : ' missing'}"><img src="${portrait(i)}" alt="${known ? cafeColor(i) + ' cat' : 'Undiscovered cat'}"></span>`;
        }).join('');
        for (const [i, button] of [...dots.children].entries()) button.setAttribute('aria-pressed', String(page === i));
      }

      if (holiday) {
        for (const [i, name] of ['Classic', 'Christmas'].entries()) {
          const b = document.createElement('button');
          b.setAttribute('aria-label', name);
          b.onclick = () => shelf(i, true);
          dots.append(b);
        }
        slots.onpointerdown = e => { down = e.clientX; slots.setPointerCapture(e.pointerId); };
        slots.onpointerup = e => { if (Math.abs(e.clientX - down) > 45) shelf(e.clientX < down ? 1 : 0, true); };
      }

      const first = reveal?.holiday?.length && holiday ? 1 : 0;
      shelf(first, false);

      // Mount all 3 lively Spine cats with distinct starting actions, autonomous mood rotation,
      // occasional "pet me!" gold request bubbles, and playful floating icons when petted!
      const catSeats = [...shell.querySelectorAll('.salon-cat')];
      const portraits = [...catSeats.map(s => s.querySelector('img')), ...slots.querySelectorAll('img')];
      const moodPools = [
        ['idle4', 'nuzzleRight', 'idle2', 'lookRight', 'idle4'], // left: cozy napper & nuzzler
        ['idle3', 'nuzzleLeft', 'lookLeft', 'idle2', 'idle'],    // right: playful curious buddy
        ['idle2', 'lookRight', 'idle3', 'nuzzleRight', 'idle'],  // center: cheerful star host
      ];
      const clipDurations = {
        nuzzleRight: 1880,
        nuzzleLeft: 1880,
        lookRight: 1550,
        lookLeft: 1550,
        idle3: 2500,
        idle2: 1550,
        idle4: 2200,
        idle: 1500,
      };
      // Rich grounded pet reactions (affectionate nuzzle left/right with hearts, happy stretch/wiggle, curious peek, cozy blink)
      // — no flying/airborne clips, and each finishes completely before switching to another animation!
      const petReactions = [
        {pose: 'nuzzleRight', cls: 'pet-nuzzle', ms: 1880},
        {pose: 'nuzzleLeft', cls: 'pet-nuzzle', ms: 1880},
        {pose: 'idle3', cls: 'pet-squish', ms: 2500},
        {pose: 'lookRight', cls: 'pet-squish', ms: 1550},
        {pose: 'lookLeft', cls: 'pet-squish', ms: 1550},
        {pose: 'idle2', cls: 'pet-squish', ms: 1550},
      ];
      let moodTick = 0;
      let petReactionIdx = 0;
      let requestingSeat = null;
      let lastRequestIdx = -1;

      function clearPetBubble() {
        if (!requestingSeat) return;
        requestingSeat.classList.remove('wants-pet');
        requestingSeat.querySelector('.cat-pet-bubble')?.remove();
        requestingSeat = null;
      }

      function spawnPetIcons(seat, reward = 0) {
        const items = reward
          ? [
              {img: './cafe/art/icons/heart.webp', dx: -24, dy: -46, delay: 0},
              {img: './cafe/art/icons/coin.webp', dx: 24, dy: -50, delay: 70},
              {text: '✨', dx: -8, dy: -62, delay: 110},
              {text: '🐾', dx: 12, dy: -36, delay: 140},
            ]
          : [
              {img: './cafe/art/icons/heart.webp', dx: -18, dy: -44, delay: 0},
              {text: '🐾', dx: 18, dy: -42, delay: 70},
              {text: '♪', dx: 2, dy: -56, delay: 120},
            ];
        for (const item of items) {
          const el = document.createElement('span');
          el.className = 'cat-float-icon';
          if (item.img) {
            el.innerHTML = `<img src="${item.img}" alt="">`;
          } else {
            el.textContent = item.text;
          }
          el.style.setProperty('--dx', item.dx + 'px');
          el.style.setProperty('--dy', item.dy + 'px');
          el.style.animationDelay = item.delay + 'ms';
          seat.append(el);
          setTimeout(() => el.remove(), 920 + item.delay);
        }
        if (reward > 0) {
          const pop = document.createElement('span');
          pop.className = 'cat-coin-pop';
          pop.innerHTML = `<img src="./cafe/art/icons/coin.webp" alt="">+${reward}`;
          seat.append(pop);
          setTimeout(() => pop.remove(), 1150);
        }
      }

      function schedulePetRequest(delayMs) {
        if (petRequestTimer) { clearTimeout(petRequestTimer); petRequestTimer = 0; }
        petRequestTimer = setTimeout(() => {
          petRequestTimer = 0;
          if (!catSeats[0]?.isConnected || document.hidden || requestingSeat) return;
          const choices = catSeats.map((_, i) => i).filter(i => i !== lastRequestIdx);
          const pick = choices[Math.floor(Math.random() * choices.length)] ?? 0;
          lastRequestIdx = pick;
          const seat = catSeats[pick];
          requestingSeat = seat;
          seat.classList.add('wants-pet');
          const nextReward = ((account.petCount || 0) + 1) % 3 === 0 ? 10 : 5;
          const bubble = document.createElement('span');
          bubble.className = 'cat-pet-bubble';
          bubble.setAttribute('aria-hidden', 'true');
          bubble.innerHTML = `<img src="./cafe/art/icons/heart.webp" alt=""><b>+${nextReward}</b>`;
          seat.append(bubble);
          const rig = seat.querySelector('cafe-cat');
          if (rig) rig.dataset.pose = pick === 0 ? 'lookRight' : pick === 1 ? 'lookLeft' : 'idle2';
        }, Math.max(1200, delayMs));
      }

      catSeats.forEach((seat, seatIdx) => {
        const catId = Number(seat.dataset.catId);
        seat.onclick = () => {
          const now = performance.now();
          const wantsPet = seat === requestingSeat;
          const animBusy = now < (seat._petUntil || 0);
          // Wait for the current pet animation to finish before switching to the next one
          // (only a fresh gold-reward bubble claim may start immediately).
          if (animBusy && !wantsPet) return;
          const rig = seat.querySelector('cafe-cat');
          const reaction = wantsPet
            ? (seatIdx === 2 ? petReactions[1] : petReactions[0]) // affectionate nuzzle with hearts on gold reward
            : petReactions[(petReactionIdx++ + seatIdx) % petReactions.length];
          seat._petUntil = now + reaction.ms;
          seat.classList.remove('pet-nuzzle', 'pet-squish');
          void seat.offsetWidth;
          seat.classList.add(reaction.cls);
          if (rig) {
            if (rig.dataset.pose === reaction.pose) rig.dataset.pose = 'idle';
            rig.dataset.pose = reaction.pose;
            clearTimeout(seat._petTimer);
            seat._petTimer = setTimeout(() => {
              if (rig.isConnected && performance.now() >= (seat._petUntil || 0) - 20) {
                rig.dataset.pose = 'idle';
              }
            }, reaction.ms);
          }
          const res = onPetCat?.(catId, seat.getBoundingClientRect(), wantsPet) || {};
          const reward = Number(res.reward || 0);
          if (wantsPet) {
            clearPetBubble();
            const waitMs = Math.max(2500, (res.nextPetAt || Date.now() + 10000) - Date.now()) + Math.floor(Math.random() * 2500);
            schedulePetRequest(waitMs);
          }
          spawnPetIcons(seat, reward);
          if (reward > 0 && Number.isFinite(res.coins)) {
            const coinBtn = shell.querySelector('.home-coins');
            if (coinBtn) {
              coinBtn.innerHTML = `<img src="./cafe/art/icons/coin.webp" alt="">${res.coins.toLocaleString()}`;
              coinBtn.classList.remove('coin-bump');
              void coinBtn.offsetWidth;
              coinBtn.classList.add('coin-bump');
            }
          }
        };
      });
      Promise.allSettled(portraits.map(img => img.decode())).then(async () => {
        if (!catSeats[0]?.isConnected) return;
        await import('./cafe/cats.js');
        catSeats.forEach(seat => {
          if (!seat.isConnected) return;
          const catId = Number(seat.dataset.catId);
          seat.insertAdjacentHTML('beforeend', catMarkup(catId));
          const rig = seat.querySelector('cafe-cat');
          if (rig) rig.dataset.pose = seat.dataset.initialPose || 'idle';
        });
        stopHomeDirector();
        const initialWait = Math.max(2000, (account.nextPetAt || 0) - Date.now());
        schedulePetRequest(initialWait);
        homeMoodTimer = setInterval(() => {
          if (!catSeats[0]?.isConnected || document.hidden) { stopHomeDirector(); return; }
          const idx = moodTick % catSeats.length;
          const seat = catSeats[idx];
          const rig = seat?.querySelector('cafe-cat');
          if (rig && seat !== requestingSeat && performance.now() >= (seat._petUntil || 0)) {
            const pool = moodPools[idx];
            const nextPose = pool[Math.floor(moodTick / catSeats.length) % pool.length];
            seat._petUntil = performance.now() + (clipDurations[nextPose] || 1500);
            rig.dataset.pose = nextPose;
          }
          moodTick++;
        }, 2800);
      }).catch(error => console.warn('Home cats animation:', error));

      if (reveal) {
        const items = first ? reveal.holiday : reveal.classic;
        items.forEach((id, i) => {
          const slot = slots.children[id];
          if (!slot) return;
          const delay = 70 + i * 90;
          const image = slot.querySelector('img');
          image.animate([
            {filter: 'brightness(.24)', opacity: .45, transform: 'translateY(5%) scale(.94)'},
            {filter: 'brightness(1.06)', opacity: 1, transform: 'translateY(-2%) scale(1.025)', offset: .65},
            {filter: 'brightness(1)', opacity: 1, transform: 'none'}
          ], {duration: 440, delay, fill: 'backwards', easing: 'ease-out'});
          setTimeout(() => {
            if (slot.isConnected) sound('sfx_open_item_collection' + ((i % 5) + 1), 1, .85);
          }, delay);
          playSparkles(slot, 'album', delay + 75);
        });
      }

      shell.querySelector('#play-campaign').onclick = () => {
        sound('sfx_click_button');
        if (canResume) resume(); else start(next);
      };
      shell.querySelector('.home-profile').onclick = () => { sound('sfx_click_button'); (profile || badges)(); };
      shell.querySelector('.home-life').onclick = () => { sound('sfx_click_button'); life(); };
      shell.querySelector('.home-coins').onclick = () => { sound('sfx_click_button'); shop(); };
      shell.querySelector('.home-settings').onclick = () => { sound('sfx_click_button'); settings(); };
      const streakBtn = shell.querySelector('.home-streak');
      if (streakBtn) {
        streakBtn.onclick = () => {
          sound('sfx_click_button');
          streakBtn.querySelector('.streak-tip')?.remove();
          const tip = document.createElement('span');
          tip.className = 'streak-tip';
          const best = Math.max(account.bestStreak || 0, account.winStreak || 0);
          tip.textContent = best > account.winStreak
            ? `${account.winStreak} Win Streak · Best ${best}`
            : `${account.winStreak} Win Streak!`;
          streakBtn.append(tip);
          setTimeout(() => tip.remove(), 1650);
        };
      }
      shell.querySelector('.home-gift').onclick = () => { sound('sfx_click_button'); gift(); };
      shell.querySelector('.home-shop').onclick = () => { sound('sfx_click_button'); shop(); };
      shell.querySelector('.home-claw').onclick = () => { sound('sfx_ui_tab'); claw(); };
    },
    result({id, autoFps, award, toys, mascot, restingCat, nextFeature, nextLevel, winStreak = 0, continueHome, goNext, goHome}) {
      const prizes = toys.map(catId => ({src: portrait(catId), label: cafeColor(catId) + ' cat'}));
      if (mascot != null) prizes.push({src: portrait(mascot), label: 'Christmas ' + cafeColor(mascot) + ' cat', holiday: true});
      let headline = 'All cats settled!';
      if (prizes.length) {
        headline = mascot != null ? 'New Christmas cat!' : prizes.length === 1 ? 'New cat!' : prizes.length + ' new cats!';
        sound('new_toy');
      } else if (award) {
        headline = 'Coin reward';
        prizes.push({src: './assets/modern/shop_coin.webp', label: 'Coin reward'});
      } else {
        prizes.push({src: portrait(restingCat), label: cafeColor(restingCat) + ' cat'});
      }

      const featureIconSrc = nextFeature
        ? (nextFeature.feature.icon === 'bag' ? './cafe/art/mystery.png'
          : nextFeature.feature.icon === 'tunnel' ? './assets/modern/tunnel_spool.webp'
          : nextFeature.feature.icon === 'ice' ? './assets/modern/sparkle.webp'
          : './assets/modern/lock.webp')
        : '';
      const featureMarkup = nextFeature ? `
        <div class="win-feature-bar" aria-label="Next mechanic progress">
          <img class="win-feature-icon" src="${featureIconSrc}" alt="">
          <div class="win-feature-meta">
            <div class="win-feature-top">
              <strong>${nextFeature.after >= 1 ? 'Next up: ' : 'Coming: '}${nextFeature.feature.title}</strong>
              <span>${Math.round(nextFeature.after * 100)}%</span>
            </div>
            <div class="win-feature-track"><i class="win-feature-fill" style="--from:${Math.round(nextFeature.before * 100)}%;--to:${Math.round(nextFeature.after * 100)}%"></i></div>
          </div>
        </div>` : '';

      // Unity PlushWinNavigation: play straight into Next Level through Lv 9; offer Home starting at Lv 10.
      const primaryLabel = nextLevel ? (id < 10 ? 'Next Level' : 'Continue') : 'Continue';
      const showSecondaryHome = Boolean(nextLevel && id >= 10 && goHome && goNext);

      const streakTag = winStreak >= 2 ? `<div class="win-streak-pill"><img src="./cafe/art/icons/streak.webp" alt="">${winStreak} Win Streak!</div>` : '';

      show(`<div class="win-confetti" aria-hidden="true"></div>
      <div class="result-content win-card${nextFeature ? ' has-feature' : ''}">
        <div class="win-rays" aria-hidden="true"></div>
        <h1 id="result-title">Level Complete!</h1><b class="win-stage">Level ${id}</b>
        ${streakTag}
        <strong class="win-headline">${headline}</strong>
        <div class="win-prizes"></div>
        ${award ? '<strong class="win-coins" data-target="' + award + '">+0</strong>' : ''}
        ${featureMarkup}
        <div class="win-actions">
          ${showSecondaryHome ? '<button class="win-home-btn" id="result-home" type="button">Home</button>' : ''}
          <button class="win-continue" id="result-next" type="button">${showSecondaryHome ? 'Next Level' : primaryLabel}</button>
        </div>
      </div>`, true);

      if (autoFps) shell.querySelector('.win-stage').textContent += ' · ' + autoFps;

      // Confetti celebration pieces
      const confetti = shell.querySelector('.win-confetti');
      for (let i = 0; i < 24; i++) {
        const piece = document.createElement('i');
        piece.style.left = (4 + ((i * 37) % 92)) + '%';
        piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
        piece.style.setProperty('--fall-delay', (i * 35) + 'ms');
        piece.style.setProperty('--fall-dur', (1400 + (i % 5) * 240) + 'ms');
        piece.style.setProperty('--drift', ((i % 2 ? 1 : -1) * (14 + (i % 4) * 9)) + 'px');
        confetti.append(piece);
      }

      const shelf = shell.querySelector('.win-prizes');
      for (const [i, prize] of prizes.entries()) {
        const image = new Image();
        image.style.setProperty('--reveal-delay', (75 + i * 85) + 'ms');
        image.src = prize.src;
        image.alt = prize.label;
        image.classList.toggle('festive-prize', !!prize.holiday);
        shelf.append(image);
      }
      shelf.classList.toggle('many', prizes.length > 4);

      // Smooth muted coin count-up (Unity 2026-11-30: mute coin ticks during Win reward count-up)
      const coinEl = shell.querySelector('.win-coins');
      if (coinEl && award > 0) {
        const startAt = performance.now() + 180;
        const duration = 560;
        function tick(now) {
          if (!coinEl.isConnected) return;
          const t = Math.max(0, Math.min(1, (now - startAt) / duration));
          const eased = 1 - (1 - t) ** 3;
          coinEl.textContent = '+' + Math.round(award * eased);
          if (t < 1) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      }

      const nextBtn = shell.querySelector('#result-next');
      nextBtn.onclick = showSecondaryHome ? goNext : continueHome;
      const homeBtn = shell.querySelector('#result-home');
      if (homeBtn) homeBtn.onclick = goHome;
      nextBtn.focus({preventScroll: true});
      playSparkles(shelf, 'victory', 140);
    }
  };
}
