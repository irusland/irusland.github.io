/* Scroll-controlled film, drawn from a frame sequence on a canvas.
   Seeking a <video> on every scroll step stalls the decoder and needs the whole file first.
   Frames load in two tiers instead:
     1. previews (dp/, mp/ ≈ 1–1.5 MB in all): every frame, small and soft. The film scrubs
        smoothly within seconds, even on a slow connection;
     2. full quality (d/, m/): each frame replaces its preview as it arrives.
   Within a tier frames come coarse-to-fine (0, last, every 32nd, 16th, …). The canvas always
   shows one whole frame, the nearest loaded one; frames are never blended.

   Frames were made from assets/kite-scroll.mp4 (1920×1080, 94 frames):
     ffmpeg -i kite-scroll.mp4 d/%03d.png                        full, landscape
     ffmpeg -i kite-scroll.mp4 -vf crop=810:1080 m/%03d.png       full, portrait centre crop
     cwebp -q 78 -m 6 -sharp_yuv NNN.png -o NNN.webp
     previews: the same frames scaled to 640×360 (dp/) and 324×432 (mp/), cwebp -q 55 */
(() => {
    const section = document.querySelector('.scroll-film');
    if (!section) return;
    const stage = section.querySelector('.scroll-film__stage');
    const canvas = section.querySelector('.scroll-film__canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const story = section.querySelector('.scroll-film__story');
    const guide = section.querySelector('.scroll-film__guide');
    const card = section.querySelector('.scroll-film__title-card');
    const header = document.querySelector('.header');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const clamp = value => Math.max(0, Math.min(1, value));
    const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

    const COUNT = Number(section.dataset.frames) || 0;
    const version = section.dataset.framesV || '';
    const frames = new Array(COUNT).fill(null);   // best bitmap so far for each frame
    const sharp = new Array(COUNT).fill(false);   // true once the full-quality frame is in
    let set = null;            // 'd' (landscape) or 'm' (portrait)
    let generation = 0;        // bumps when the set changes, so stale loads are dropped
    let loadedCount = 0;
    let shown = 0;             // the frame position on screen, eased towards target
    let target = 0;
    let drawn = -1;
    let frame = 0;

    // Old builds cached the whole MP4 in Cache Storage; free that space.
    if ('caches' in window) caches.delete('irusland-scroll-video-v1').catch(() => {});

    /* ---------- Two-tier progressive frame loading ---------- */
    function order(n) {
        const seen = new Set(), out = [];
        const add = i => { if (i >= 0 && i < n && !seen.has(i)) { seen.add(i); out.push(i); } };
        add(0); add(n - 1);
        for (let step = 32; step >= 1; step = step / 2 | 0) {
            for (let i = 0; i < n; i += step) add(i);
            if (step === 1) break;
        }
        return out;
    }
    function pickSet() {
        return window.innerWidth / window.innerHeight < 0.9 ? 'm' : 'd';
    }
    async function decode(blob) {
        if ('createImageBitmap' in window) return createImageBitmap(blob); // off the main thread
        const img = new Image();
        img.src = URL.createObjectURL(blob);
        await img.decode();
        return img;
    }
    async function loadOne(i, dir, full, gen) {
        if (full ? sharp[i] : frames[i]) return;
        const url = `${section.dataset.framesBase}${dir}/${String(i + 1).padStart(3, '0')}.webp?v=${version}`;
        try {
            const res = await fetch(url);
            if (!res.ok) return;
            const bmp = await decode(await res.blob());
            if (gen !== generation || (!full && frames[i])) { bmp.close?.(); return; }
            if (!frames[i]) {
                loadedCount++;
                if (loadedCount === 1) section.classList.add('has-frames');
            } else {
                frames[i].close?.();
            }
            frames[i] = bmp;
            if (full) sharp[i] = true;
            drawn = -1; // a better frame may now exist for the current position
            schedule();
        } catch { /* a missing frame is bridged by its neighbours */ }
    }
    async function runQueue(dir, full, gen, workers) {
        const queue = order(COUNT);
        await Promise.all(Array.from({ length: workers }, async () => {
            while (queue.length && gen === generation) await loadOne(queue.shift(), dir, full, gen);
        }));
    }
    let loading = false;
    async function startLoading() {
        if (loading || !COUNT) return;
        loading = true;
        set = pickSet();
        const gen = ++generation;
        await runQueue(set + 'p', false, gen, 6);
        if (gen === generation) await runQueue(set, true, gen, 4);
    }
    // Start once the first screen is done, or earlier if the visitor heads for the film.
    const io = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) { io.disconnect(); startLoading(); }
    }, { rootMargin: '200% 0px' });
    io.observe(section);
    const idle = window.requestIdleCallback || (cb => setTimeout(cb, 1200));
    if (document.readyState === 'complete') idle(startLoading);
    else window.addEventListener('load', () => idle(startLoading), { once: true });

    /* ---------- Drawing ---------- */
    function nearest(pos) {
        let a = Math.floor(pos), b = Math.ceil(pos);
        while (a >= 0 && !frames[a]) a--;
        while (b < COUNT && !frames[b]) b++;
        return [a >= 0 ? a : -1, b < COUNT ? b : -1];
    }
    function cover(img) {
        const cw = canvas.width, ch = canvas.height;
        const s = Math.max(cw / img.width, ch / img.height);
        const w = img.width * s, h = img.height * s;
        return [(cw - w) / 2, (ch - h) / 2, w, h];
    }
    function draw(pos) {
        // One whole frame at a time, never a blend: the nearest loaded frame to the position.
        const [a, b] = nearest(pos);
        if (a < 0 && b < 0) return;
        const i = a < 0 ? b : b < 0 ? a : (pos - a <= b - pos ? a : b);
        const img = frames[i];
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, ...cover(img));
    }
    function resize() {
        // No more canvas pixels than the frames have: beyond that the canvas only
        // upscales on the CPU what the GPU scales better when it composites.
        const frameW = set === 'm' || (!set && pickSet() === 'm') ? 810 : 1920;
        const frameH = 1080;
        const coverCss = Math.max(stage.clientWidth / frameW, stage.clientHeight / frameH);
        const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 1 / coverCss));
        const w = Math.round(stage.clientWidth * dpr), h = Math.round(stage.clientHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w; canvas.height = h;
            drawn = -1;
        }
        // A rotation to/from portrait switches to the other frame set.
        if (loading && set !== pickSet()) {
            generation++;
            frames.forEach(f => f?.close?.());
            frames.fill(null); sharp.fill(false); loadedCount = 0; loading = false;
            startLoading();
        }
    }

    /* ---------- Idle auto-scroll guide (unchanged behaviour) ---------- */
    let guideTimer, previousProgress = null, autoFrame = 0, autoRunning = false;
    let lastAutoTime = null, autoElapsed = 0, inputHeld = false, pageActive = true;
    function canAssist() {
        const bounds = section.getBoundingClientRect();
        const distance = Math.max(1, section.offsetHeight - stage.offsetHeight);
        return loadedCount > 0 && !reducedMotion.matches && !document.hidden && pageActive && !inputHeld
            && bounds.top <= stage.offsetHeight * 0.15 && -bounds.top < distance * 0.96;
    }
    function stopAssist() {
        clearTimeout(guideTimer);
        guideTimer = undefined;
        cancelAnimationFrame(autoFrame);
        autoFrame = 0; autoRunning = false; lastAutoTime = null; autoElapsed = 0;
        guide.hidden = true;
    }
    function resetGuide() { stopAssist(); previousProgress = null; }
    function autoStep(now) {
        autoFrame = 0;
        if (!canAssist()) return stopAssist();
        const dt = lastAutoTime === null ? 0 : Math.min(now - lastAutoTime, 64);
        lastAutoTime = now;
        autoElapsed += dt;
        const remaining = section.getBoundingClientRect().top + (section.offsetHeight - stage.offsetHeight) * 0.96;
        const pixels = Math.min(remaining, 140 * smooth(autoElapsed / 800) * dt / 1000);
        if (pixels > 0) window.scrollBy({ top: pixels, behavior: 'instant' });
        schedule();
        if (remaining <= 1) return stopAssist();
        autoFrame = requestAnimationFrame(autoStep);
    }
    function updateGuide(progress) {
        const moved = previousProgress !== null && Math.abs(progress - previousProgress) > 0.0001;
        previousProgress = progress;
        if (!canAssist()) return stopAssist();
        if (autoRunning) return;
        if (moved) stopAssist();
        if (guideTimer === undefined) {
            guideTimer = setTimeout(() => {
                guideTimer = undefined;
                if (!canAssist()) return;
                autoRunning = true;
                guide.hidden = false;
                autoFrame = requestAnimationFrame(autoStep);
            }, 3000);
        }
    }
    function manualInput() { resetGuide(); schedule(); }

    /* ---------- Scroll → frame ---------- */
    function update() {
        frame = 0;
        const still = reducedMotion.matches;
        const bounds = section.getBoundingClientRect();
        const distance = section.offsetHeight - stage.offsetHeight;
        const progress = still ? 0 : clamp(-bounds.top / Math.max(1, distance));
        if (!still) updateGuide(progress);
        target = clamp(progress / 0.96) * (COUNT - 1);
        // Ease towards the target so a fast flick glides instead of jumping.
        shown += (target - shown) * 0.35;
        if (Math.abs(target - shown) < 0.01) shown = target;

        const blur = still ? 0 : smooth((progress - 0.65) / 0.16);
        const title = still ? 1 : smooth((progress - 0.73) / 0.12);
        section.style.setProperty('--film-blur', `${blur * 24}px`);
        section.style.setProperty('--film-scale', String(1 + blur * 0.08));
        section.style.setProperty('--story-opacity', String(title));
        story.inert = title < 0.95;
        card.classList.toggle('is-in', title > 0.9);

        const idx = Math.round(shown);
        if (loadedCount && drawn !== idx) { draw(idx); drawn = idx; }
        if (shown !== target) schedule(); // keep easing
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(update); }
    function setMode() {
        resetGuide();
        section.classList.toggle('is-reduced', reducedMotion.matches);
        schedule();
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('wheel', manualInput, { passive: true });
    window.addEventListener('keydown', manualInput);
    window.addEventListener('pointerdown', () => { inputHeld = true; manualInput(); }, { passive: true });
    for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { inputHeld = false; manualInput(); }, { passive: true });
    window.addEventListener('touchstart', () => { inputHeld = true; manualInput(); }, { passive: true });
    for (const ev of ['touchend', 'touchcancel']) window.addEventListener(ev, () => { inputHeld = false; manualInput(); }, { passive: true });
    window.addEventListener('blur', () => { pageActive = false; resetGuide(); });
    window.addEventListener('focus', () => { pageActive = true; schedule(); });
    document.addEventListener('visibilitychange', () => { resetGuide(); schedule(); });
    reducedMotion.addEventListener('change', setMode);
    const ro = new ResizeObserver(() => {
        document.documentElement.style.setProperty('--site-header-height', `${header.getBoundingClientRect().height}px`);
        resize();
        schedule();
    });
    ro.observe(header);
    ro.observe(stage);
    resize();
    setMode();
})();
