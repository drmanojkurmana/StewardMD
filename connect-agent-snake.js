/* connect-agent-snake.js
   Enhanced smooth-rendered Snake mini-game widget. Buildless ES5 IIFE.
   window.SMD_SNAKE = { mount: function(container, opts), tick: function(state, dir) }
*/
(function () {
  'use strict';
  var DIRS = {
    up: [0, -1],
    down: [0, 1],
    left: [-1, 0],
    right: [1, 0]
  };
  function isReverse(a, b) {
    if (!a || !b) return false;
    return DIRS[a][0] === -DIRS[b][0] && DIRS[a][1] === -DIRS[b][1];
  }
  function cloneSnake(snake) {
    var out = [];
    for (var i = 0; i < snake.length; i++) out.push([snake[i][0], snake[i][1]]);
    return out;
  }
  function occupied(snake, x, y) {
    for (var i = 0; i < snake.length; i++) {
      if (snake[i][0] === x && snake[i][1] === y) return true;
    }
    return false;
  }
  function placeFood(cols, rows, snake, random) {
    var free = [];
    for (var x = 0; x < cols; x++) {
      for (var y = 0; y < rows; y++) {
        if (!occupied(snake, x, y)) free.push([x, y]);
      }
    }
    if (free.length === 0) return [0, 0];
    var idx = Math.floor(random() * free.length);
    if (idx >= free.length) idx = free.length - 1;
    return free[idx];
  }
  function tick(state, dir) {
    if (state.dead) {
      return {
        cols: state.cols, rows: state.rows,
        snake: cloneSnake(state.snake),
        food: [state.food[0], state.food[1]],
        dir: state.dir, score: state.score, dead: true
      };
    }
    var nextDir = state.dir;
    if (dir && DIRS[dir] && !isReverse(dir, state.dir)) nextDir = dir;
    var delta = DIRS[nextDir];
    var head = state.snake[0];
    var nx = head[0] + delta[0];
    var ny = head[1] + delta[1];
    var out = {
      cols: state.cols,
      rows: state.rows,
      dir: nextDir,
      score: state.score,
      food: [state.food[0], state.food[1]],
      snake: cloneSnake(state.snake),
      dead: false,
      random: state.random
    };
    if (nx < 0) nx = state.cols - 1;
    else if (nx >= state.cols) nx = 0;
    if (ny < 0) ny = state.rows - 1;
    else if (ny >= state.rows) ny = 0;
    var ate = nx === state.food[0] && ny === state.food[1];
    var body = ate ? state.snake : state.snake.slice(0, state.snake.length - 1);
    if (occupied(body, nx, ny)) {
      out.dead = true;
      return out;
    }
    var newSnake = [[nx, ny]].concat(cloneSnake(body));
    out.snake = newSnake;
    if (ate) {
      out.score = state.score + 1;
      out.food = placeFood(state.cols, state.rows, newSnake, state.random || Math.random);
    }
    return out;
  }
  function initState(cols, rows, random) {
    var midX = Math.floor(cols / 2);
    var midY = Math.floor(rows / 2);
    var snake = [[midX, midY], [midX - 1, midY], [midX - 2, midY]];
    return {
      cols: cols, rows: rows,
      snake: snake,
      food: placeFood(cols, rows, snake, random || Math.random),
      dir: 'right',
      score: 0,
      dead: false,
      random: random || Math.random
    };
  }
  function readBestScore() {
    try { return parseInt(window.localStorage.getItem('smd_snake_best') || '0', 10) || 0; } catch (e) { return 0; }
  }
  function saveBestScore(v) {
    try { window.localStorage.setItem('smd_snake_best', String(v)); } catch (e) {}
  }

  var THEMES = {
    default: {
      bg1: '#F8F5EE', bg2: '#EFE8D8', dot: 'rgba(17, 28, 68, 0.08)',
      head: '#0B6352', bodyA: '#0E7C66', bodyB: '#10997F', belly: 'rgba(255,255,255,0.22)',
      foodCore: '#FF6B2C', foodGlow: 'rgba(255, 107, 44, 0.28)', leaf: '#16A34A',
      ink: '#111C44', mut: '#475069', cardBg: 'rgba(255, 253, 249, 0.90)', line: '#D8CEBC', accent: '#0E7C66'
    },
    research: {
      bg1: '#FFFDF9', bg2: '#EEF2FC', dot: 'rgba(27, 65, 191, 0.10)',
      head: '#111C44', bodyA: '#1B41BF', bodyB: '#3563E9', belly: 'rgba(216, 227, 255, 0.35)',
      foodCore: '#E14924', foodGlow: 'rgba(245, 158, 113, 0.35)', leaf: '#0E9F6E',
      ink: '#111C44', mut: '#475069', cardBg: 'rgba(255, 253, 249, 0.92)', line: '#D8E0F0', accent: '#1B41BF'
    }
  };
  var GRID = 14, TICK_MS = Math.round(1000 / 5.5);

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function mount(container, opts) {
    opts = opts || {};
    var random = opts.random || Math.random;
    var pal = THEMES[opts.theme === 'research' ? 'research' : 'default'];
    if (container.__smdSnake) container.__smdSnake.stop();
    container.innerHTML = '';

    var wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '10px';
    wrap.style.width = '100%';

    var hud = document.createElement('div');
    hud.style.display = 'flex';
    hud.style.justifyContent = 'space-between';
    hud.style.alignItems = 'center';
    hud.style.width = '100%';
    hud.style.maxWidth = '320px';
    hud.style.fontSize = '13px';
    hud.style.fontWeight = '700';
    hud.style.color = pal.ink;
    var scoreSpan = document.createElement('span');
    var bestSpan = document.createElement('span');
    bestSpan.style.color = pal.mut;
    var bestScore = readBestScore();
    function updateHud() {
      scoreSpan.textContent = 'Score: ' + state.score;
      if (state.score > bestScore) { bestScore = state.score; saveBestScore(bestScore); }
      bestSpan.textContent = 'Best: ' + bestScore;
    }
    hud.appendChild(scoreSpan);
    hud.appendChild(bestSpan);
    wrap.appendChild(hud);

    var size = Math.min(Math.max(container.clientWidth || 300, 240), 320);
    var dpr = window.devicePixelRatio || 1;
    var canvas = document.createElement('canvas');
    canvas.className = 'smd-snk-cv';
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    canvas.style.borderRadius = '14px';
    canvas.style.border = '1.5px solid ' + pal.line;
    canvas.style.boxShadow = '0 4px 16px rgba(17, 28, 68, 0.08)';
    canvas.style.touchAction = 'none';
    canvas.style.display = 'block';
    wrap.appendChild(canvas);

    var controls = document.createElement('div');
    controls.style.display = 'grid';
    controls.style.gridTemplateColumns = 'repeat(3, 50px)';
    controls.style.gridTemplateRows = 'repeat(2, 44px)';
    controls.style.gap = '6px';
    controls.style.justifyContent = 'center';
    var PAD = [
      { key: '', label: '' },
      { key: 'up', label: '\u25B2', aria: 'Up' },
      { key: '', label: '' },
      { key: 'left', label: '\u25C0', aria: 'Left' },
      { key: 'down', label: '\u25BC', aria: 'Down' },
      { key: 'right', label: '\u25B6', aria: 'Right' }
    ];
    for (var pi = 0; pi < PAD.length; pi++) {
      var item = PAD[pi];
      if (!item.key) {
        var sp = document.createElement('span');
        controls.appendChild(sp);
        continue;
      }
      (function (k, lbl, aria) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = lbl;
        b.setAttribute('aria-label', aria);
        b.style.minHeight = '44px';
        b.style.borderRadius = '10px';
        b.style.border = '1px solid ' + pal.line;
        b.style.background = '#FFFFFF';
        b.style.color = pal.ink;
        b.style.fontWeight = '700';
        b.style.fontSize = '15px';
        b.style.cursor = 'pointer';
        b.style.touchAction = 'manipulation';
        b.addEventListener('click', function () { requestDir(k); });
        controls.appendChild(b);
      })(item.key, item.label, item.aria);
    }
    wrap.appendChild(controls);
    container.appendChild(wrap);

    var ctx = canvas.getContext('2d');
    var cell = size / GRID;
    var state = initState(GRID, GRID, random);
    var prevSnake = cloneSnake(state.snake);
    var dirQueue = [];
    var started = false;
    var timer = null;
    var rafId = null;
    var lastTickTs = Date.now();
    var particles = [];
    var touchX = 0, touchY = 0;

    function spawnEatBurst(gx, gy) {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) return;
      var cx = (gx + 0.5) * cell;
      var cy = (gy + 0.5) * cell;
      for (var i = 0; i < 10; i++) {
        var ang = (Math.PI * 2 * i) / 10 + (Math.random() * 0.3);
        var spd = 0.9 + Math.random() * 1.9;
        particles.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1.0 });
      }
    }

    function requestDir(d) {
      if (!DIRS[d]) return;
      if (!started) {
        started = true;
        lastTickTs = Date.now();
        startLoops();
      }
      if (state.dead) { restart(); return; }
      var lastPlanned = dirQueue.length ? dirQueue[dirQueue.length - 1] : state.dir;
      if (d !== lastPlanned && !isReverse(d, lastPlanned) && dirQueue.length < 2) {
        dirQueue.push(d);
      }
      draw();
    }

    function restart() {
      state = initState(GRID, GRID, random);
      prevSnake = cloneSnake(state.snake);
      dirQueue = [];
      particles = [];
      started = true;
      lastTickTs = Date.now();
      updateHud();
      startLoops();
      draw();
    }

    function tickOnce() {
      prevSnake = cloneSnake(state.snake);
      var oldFood = [state.food[0], state.food[1]];
      var nextD = dirQueue.length ? dirQueue.shift() : null;
      state = tick(state, nextD);
      lastTickTs = Date.now();
      if (!state.dead && state.snake[0][0] === oldFood[0] && state.snake[0][1] === oldFood[1]) {
        spawnEatBurst(oldFood[0], oldFood[1]);
      }
      updateHud();
      draw();
    }

    function interpPt(a, b, t) {
      if (Math.abs(b[0] - a[0]) > 1 || Math.abs(b[1] - a[1]) > 1) return [b[0], b[1]];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }

    function draw() {
      if (!ctx) return;
      var now = Date.now();
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var t = (!started || state.dead || reduce) ? 1 : Math.max(0, Math.min(1, (now - lastTickTs) / TICK_MS));

      ctx.save();
      ctx.scale(dpr, dpr);

      // Soft cream/blue turf background
      var bgGrad = ctx.createLinearGradient(0, 0, size, size);
      bgGrad.addColorStop(0, pal.bg1);
      bgGrad.addColorStop(1, pal.bg2);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, size, size);

      // Crisp micro-dots on cell centers
      ctx.fillStyle = pal.dot;
      for (var gx = 0; gx < GRID; gx++) {
        for (var gy = 0; gy < GRID; gy++) {
          ctx.beginPath();
          ctx.arc((gx + 0.5) * cell, (gy + 0.5) * cell, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Pulsing glossy apple/orb target
      var pulse = reduce ? 1 : (1 + Math.sin(now / 180) * 0.08);
      var fx = (state.food[0] + 0.5) * cell;
      var fy = (state.food[1] + 0.5) * cell;
      var fr = cell * 0.36 * pulse;
      ctx.fillStyle = pal.foodGlow;
      ctx.beginPath();
      ctx.arc(fx, fy, fr * 1.55, 0, Math.PI * 2);
      ctx.fill();

      var appleGrad = ctx.createRadialGradient(fx - fr * 0.3, fy - fr * 0.3, fr * 0.1, fx, fy, fr);
      appleGrad.addColorStop(0, '#FF9E6D');
      appleGrad.addColorStop(0.55, pal.foodCore);
      appleGrad.addColorStop(1, '#9E2A12');
      ctx.fillStyle = appleGrad;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();

      // Tiny green leaf on apple
      ctx.fillStyle = pal.leaf;
      ctx.beginPath();
      ctx.ellipse(fx + fr * 0.28, fy - fr * 0.92, fr * 0.32, fr * 0.16, -0.45, 0, Math.PI * 2);
      ctx.fill();

      // Smoothly interpolated anatomical snake spine points
      var pts = [];
      for (var i = 0; i < state.snake.length; i++) {
        var cur = state.snake[i];
        var prv = (prevSnake && prevSnake[i]) ? prevSnake[i] : cur;
        var p = interpPt(prv, cur, t);
        pts.push([(p[0] + 0.5) * cell, (p[1] + 0.5) * cell]);
      }

      // Connected organic spine + graduated body segments
      if (pts.length > 1) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = pal.bodyA;
        ctx.lineWidth = cell * 0.72;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (var j = 1; j < pts.length; j++) {
          if (Math.abs(pts[j][0] - pts[j - 1][0]) > cell * 2 || Math.abs(pts[j][1] - pts[j - 1][1]) > cell * 2) {
            ctx.moveTo(pts[j][0], pts[j][1]);
          } else {
            ctx.lineTo(pts[j][0], pts[j][1]);
          }
        }
        ctx.stroke();
      }
      for (var s = pts.length - 1; s >= 0; s--) {
        var frac = pts.length > 1 ? s / (pts.length - 1) : 0;
        var rad = cell * (s === 0 ? 0.44 : (0.39 - frac * 0.14));
        var sx = pts[s][0], sy = pts[s][1];
        ctx.fillStyle = s === 0 ? pal.head : (s % 2 === 0 ? pal.bodyA : pal.bodyB);
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
        if (s > 0 && s < pts.length - 1) {
          ctx.fillStyle = pal.belly;
          ctx.beginPath();
          ctx.arc(sx - rad * 0.22, sy - rad * 0.22, rad * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Eyes + forked tongue on snake head
      if (pts.length) {
        var hx = pts[0][0], hy = pts[0][1];
        var dVec = DIRS[state.dir] || [1, 0];
        var pVec = [-dVec[1], dVec[0]];
        var distFood = Math.abs(state.food[0] - state.snake[0][0]) + Math.abs(state.food[1] - state.snake[0][1]);
        if (started && !state.dead && distFood <= 3 && ((Math.floor(now / 160) % 2) === 0)) {
          var tLen = cell * 0.48;
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(hx + dVec[0] * cell * 0.36, hy + dVec[1] * cell * 0.36);
          ctx.lineTo(hx + dVec[0] * tLen, hy + dVec[1] * tLen);
          ctx.stroke();
        }
        var eyeOffF = cell * 0.13, eyeOffS = cell * 0.18;
        for (var side = -1; side <= 1; side += 2) {
          var ex = hx + dVec[0] * eyeOffF + pVec[0] * eyeOffS * side;
          var ey = hy + dVec[1] * eyeOffF + pVec[1] * eyeOffS * side;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ex, ey, cell * 0.115, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0A1230';
          ctx.beginPath();
          ctx.arc(ex + dVec[0] * 1.1, ey + dVec[1] * 1.1, cell * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Eat burst particles
      for (var pi2 = particles.length - 1; pi2 >= 0; pi2--) {
        var pt = particles[pi2];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.life -= 0.07;
        if (pt.life <= 0) { particles.splice(pi2, 1); continue; }
        ctx.fillStyle = 'rgba(225, 73, 36, ' + pt.life.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.5 * pt.life, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clean overlay pill before start / on game over
      if (!started || state.dead) {
        var boxW = size * 0.74, boxH = 54;
        var bx = (size - boxW) / 2, by = (size - boxH) / 2;
        ctx.fillStyle = pal.cardBg;
        roundRectPath(ctx, bx, by, boxW, boxH, 12);
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = pal.ink;
        ctx.font = '700 14px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(!started ? 'Swipe or tap to steer (walls wrap!)' : ('Score ' + state.score + ' - Tap to play again'), size / 2, size / 2);
        ctx.textAlign = 'left';
      }

      ctx.restore();
    }

    function rafStep() {
      if (!started) return;
      draw();
      rafId = window.requestAnimationFrame ? window.requestAnimationFrame(rafStep) : null;
    }
    function startLoops() {
      stopLoops();
      timer = setInterval(tickOnce, TICK_MS);
      if (window.requestAnimationFrame) rafId = window.requestAnimationFrame(rafStep);
    }
    function stopLoops() {
      if (timer) { clearInterval(timer); timer = null; }
      if (rafId && window.cancelAnimationFrame) { window.cancelAnimationFrame(rafId); rafId = null; }
    }
    var touchSwiped = false;
    function steerByTap(clientX, clientY) {
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      if (!rect || !rect.width || !rect.height) return;
      var tx = ((clientX - rect.left) / rect.width) * size;
      var ty = ((clientY - rect.top) / rect.height) * size;
      var hx = (state.snake[0][0] + 0.5) * cell;
      var hy = (state.snake[0][1] + 0.5) * cell;
      var dx = tx - hx;
      var dy = ty - hy;
      if (state.dir === 'left' || state.dir === 'right') {
        requestDir(dy < 0 ? 'up' : 'down');
      } else {
        requestDir(dx < 0 ? 'left' : 'right');
      }
    }
    function onCanvasTap(e) {
      if (!started) { started = true; lastTickTs = Date.now(); startLoops(); draw(); return; }
      if (state.dead) { restart(); return; }
      if (e && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
        steerByTap(e.clientX, e.clientY);
      }
    }
    function onTouchStart(e) {
      var t = e.changedTouches[0];
      touchX = t.clientX; touchY = t.clientY;
      touchSwiped = false;
    }
    function onTouchMove(e) {
      var t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      var dx = t.clientX - touchX, dy = t.clientY - touchY;
      if (Math.abs(dx) < 16 && Math.abs(dy) < 16) return;
      touchSwiped = true;
      touchX = t.clientX; touchY = t.clientY;
      if (Math.abs(dx) > Math.abs(dy)) requestDir(dx > 0 ? 'right' : 'left');
      else requestDir(dy > 0 ? 'down' : 'up');
    }
    function onTouchEnd(e) {
      var t = e.changedTouches[0];
      if (touchSwiped) return;
      var dx = t.clientX - touchX, dy = t.clientY - touchY;
      if (Math.abs(dx) < 16 && Math.abs(dy) < 16) { onCanvasTap(t); return; }
      if (Math.abs(dx) > Math.abs(dy)) requestDir(dx > 0 ? 'right' : 'left');
      else requestDir(dy > 0 ? 'down' : 'up');
    }
    function onVisibility() {
      if (document.hidden) stopLoops();
      else if (started && !state.dead) startLoops();
    }
    canvas.addEventListener('click', onCanvasTap);
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    updateHud();
    draw();
    var handle = {
      stop: function () {
        stopLoops();
        canvas.removeEventListener('click', onCanvasTap);
        canvas.removeEventListener('touchstart', onTouchStart);
        canvas.removeEventListener('touchmove', onTouchMove);
        canvas.removeEventListener('touchend', onTouchEnd);
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
    container.__smdSnake = handle;
    return handle;
  }
  window.SMD_SNAKE = { mount: mount, tick: tick };
})();
