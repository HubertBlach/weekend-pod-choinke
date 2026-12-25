/* Split-flap display engine shared by all five drafts.
   Flap.line(el, n)  -> a row of n flap cells; .set(text, opts) flips to it, .now(text) jumps.
   Flap.autosize(box, {row})  -> sets --cw on box so the visible cells of one row fill its width. */
window.Flap = (() => {
  const CH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZĄĆĘŁŃÓŚŹŻ0123456789:.,-?!/&';
  const MAX = 10; // a cell never shows more than this many intermediate letters
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const F = { CH, sound: false, speed: 64 };

  // Sound: a short filtered noise burst per flip, rate limited.
  let ctx = null, noise = null, last = 0;
  F.enableSound = on => {
    F.sound = !!on;
    if (F.sound && !ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const n = Math.floor(ctx.sampleRate * .014);
        noise = ctx.createBuffer(1, n, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
      } catch (e) { F.sound = false; }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return F.sound;
  };
  F.ctx = () => ctx; // lets a page play its own sounds on the same audio context
  function clack() {
    if (!F.sound || !ctx) return;
    const t = ctx.currentTime;
    if (t - last < .022) return;
    last = t;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.playbackRate.value = .8 + Math.random() * .5;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 1200; f.Q.value = .9;
    const g = ctx.createGain();
    g.gain.value = .35;
    s.connect(f); f.connect(g); g.connect(ctx.destination);
    s.start(t);
  }

  const HTML = '<span class="u"><b></b></span><span class="d"><b></b></span><span class="fu"><b></b></span><span class="fd"><b></b></span>';
  function cell() {
    const el = document.createElement('span');
    el.className = 'fl';
    el.innerHTML = HTML;
    const s = [...el.children];
    return { el, s, b: s.map(x => x.firstChild), ch: ' ', to: ' ', run: null };
  }
  function show(c, ch) { for (const b of c.b) b.textContent = ch; c.ch = ch; }
  function nextCh(a, b) {
    const n = CH.length, i = CH.indexOf(a), j = CH.indexOf(b);
    if (i < 0 || j < 0) return b;
    const d = (j - i + n) % n;
    return d > MAX ? CH[(j - MAX + n) % n] : CH[(i + 1) % n];
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function step(c, nx, ms) {
    const [u, d, fu, fd] = c.b, FU = c.s[2], FD = c.s[3];
    u.textContent = nx; fu.textContent = c.ch; d.textContent = c.ch; fd.textContent = nx;
    clack();
    const a = FU.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], { duration: ms / 2, easing: 'ease-in', fill: 'forwards' });
    return a.finished
      .then(() => FD.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }], { duration: ms / 2, easing: 'ease-out', fill: 'forwards' }).finished)
      .then(b => { d.textContent = nx; fu.textContent = nx; a.cancel(); b.cancel(); c.ch = nx; });
  }
  function go(c, t, delay, ms) {
    c.to = t;
    if (c.run) return c.run;
    if (reduce.matches || document.hidden || !c.el.animate) { show(c, t); return Promise.resolve(); }
    c.run = (async () => {
      try {
        if (delay) await wait(delay);
        let g = 0;
        while (c.ch !== c.to && g++ < 90) await step(c, nextCh(c.ch, c.to), ms);
      } catch (e) { show(c, c.to); }
      c.run = null;
    })();
    return c.run;
  }

  F.fit = (s, len, align) => {
    let a = [...String(s ?? '').toUpperCase()].map(ch => {
      if (CH.includes(ch)) return ch;
      const base = ch.normalize('NFD')[0];
      return CH.includes(base) ? base : ' ';
    }).slice(0, len);
    const pad = len - a.length;
    if (align === 'right') a = Array(pad).fill(' ').concat(a);
    else if (align === 'center') { const l = Math.floor(pad / 2); a = Array(l).fill(' ').concat(a, Array(pad - l).fill(' ')); }
    else a = a.concat(Array(pad).fill(' '));
    return a;
  };

  F.line = (el, len) => {
    el.textContent = '';
    el.classList.add('ln');
    el.setAttribute('aria-hidden', 'true');
    const cs = [];
    for (let i = 0; i < len; i++) { const c = cell(); show(c, ' '); el.appendChild(c.el); cs.push(c); }
    const api = {
      el, cells: cs, len, text: '',
      set(text, o = {}) {
        api.text = text;
        const t = F.fit(text, len, o.align), st = o.stagger ?? 22, ms = o.speed ?? F.speed, base = o.delay ?? 0, j = o.jitter ?? 60;
        return Promise.all(cs.map((c, i) => go(c, t[i], base + i * st + Math.random() * j, ms * (.8 + Math.random() * .4))));
      },
      now(text, o = {}) {
        api.text = text;
        const t = F.fit(text, len, o.align);
        cs.forEach((c, i) => { c.to = t[i]; if (!c.run) show(c, t[i]); });
      }
    };
    return api;
  };

  F.autosize = (box, o = {}) => {
    let lastW = -1;
    const fitNow = () => {
      const row = o.row instanceof Element ? o.row : box.querySelector(o.row || '.row');
      if (!row) return;
      const st = getComputedStyle(row);
      const w = row.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      if (w === lastW || w <= 0) return;
      lastW = w;
      const lines = [...row.querySelectorAll('.ln')].filter(l => getComputedStyle(l).display !== 'none');
      const n = lines.reduce((s, l) => s + l.children.length, 0);
      const units = n * 1.1 + Math.max(0, lines.length - 1) * (o.gap ?? .8) + (o.pad ?? 0);
      const cw = Math.max(o.min ?? 6, Math.min(o.max ?? 34, Math.floor(w / units * 10) / 10));
      box.style.setProperty('--cw', cw + 'px');
    };
    const sizeObserver = new ResizeObserver(fitNow);
    sizeObserver.observe(box);
    fitNow();
    return { refit() { lastW = -1; fitNow(); } };
  };

  F.wait = wait;
  F.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  F.wa = text => 'https://wa.me/' + String((window.TRIP && TRIP.phone) || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(text);
  // 'rail' = always by train; 'train' = Eurostar cities, by train only from the Benelux/Rhine side.
  F.train = (c, ap) => c.mode === 'rail' || (c.mode === 'train' && (!ap || ['EIN', 'BRU', 'DUS'].includes(ap.code)));
  F.go = (c, ap) => c.wild ? 'Kierunek: ' + (c.custom || 'dokądkolwiek') : (F.train(c, ap) ? 'Jedziemy ' : 'Lecimy ') + (c.dir || 'do ' + c.gen);
  // Message she sends back. ap = departure airport object or undefined.
  F.msg = (c, ap) => 'Wybrałam! ' + F.go(c, ap) + (ap && !c.wild ? (F.train(c, ap) ? ', wyjazd z ' : ', wylot z ') + ap.gen : '') + (F.train(c, ap) ? ' 🚆' : ' ✈️');
  F.dest = c => c.wild ? (c.custom || c.name) : c.name;
  return F;
})();
