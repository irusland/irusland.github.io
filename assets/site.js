const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/* Lime tunnel grid: rays from the screen edges meet at a centre vanishing point,
   and nested rectangular rings travel towards the viewer, one every 1.5 s. */
(() => {
    const canvas = document.querySelector('.tunnel');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const color = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim() || '#A3E635';
    const RING_PERIOD = 1500;
    const RINGS = 14;
    const RAYS_PER_SIDE = 4;
    let width = 0, height = 0, dpr = 1, frame = 0, start = performance.now();

    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw(performance.now());
    }

    function draw(now) {
        const cx = width / 2, cy = height / 2;
        // Rings keep the viewport's aspect so the tunnel always frames the screen.
        const hw = width * 0.62, hh = height * 0.62;
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;

        ctx.beginPath();
        for (let side = 0; side < 4; side++) {
            for (let i = 0; i < RAYS_PER_SIDE; i++) {
                const t = i / RAYS_PER_SIDE;
                let x, y;
                if (side === 0) { x = -hw + 2 * hw * t; y = -hh; }
                else if (side === 1) { x = hw; y = -hh + 2 * hh * t; }
                else if (side === 2) { x = hw - 2 * hw * t; y = hh; }
                else { x = -hw; y = hh - 2 * hh * t; }
                ctx.moveTo(cx, cy);
                ctx.lineTo(cx + x * 1.4, cy + y * 1.4);
            }
        }
        ctx.stroke();

        // Evenly spaced depths projected with 1/z give the perspective rhythm.
        const phase = reducedMotion.matches ? 0.5 : ((now - start) / RING_PERIOD) % 1;
        ctx.beginPath();
        for (let i = 0; i < RINGS; i++) {
            const z = i + 1 - phase;
            const s = 1.15 / z;
            if (s < 0.02) continue;
            ctx.rect(cx - hw * s, cy - hh * s, 2 * hw * s, 2 * hh * s);
        }
        ctx.stroke();
    }

    function loop(now) {
        draw(now);
        frame = requestAnimationFrame(loop);
    }
    function setMode() {
        cancelAnimationFrame(frame);
        frame = 0;
        if (reducedMotion.matches) draw(performance.now());
        else frame = requestAnimationFrame(loop);
    }
    window.addEventListener('resize', resize);
    reducedMotion.addEventListener('change', setMode);
    resize();
    setMode();
})();

/* Header gains its blurred black backdrop once the page scrolls. */
(() => {
    const header = document.querySelector('.header');
    const update = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    window.addEventListener('scroll', update, { passive: true });
    update();
})();

/* Scroll reveal with stagger, count-up numbers and growing bars. */
(() => {
    const blocks = document.querySelectorAll('[data-reveal], .bars');
    document.querySelectorAll('[data-reveal]').forEach(block => {
        [...block.children].forEach((child, i) => child.style.setProperty('--i', i));
    });

    function countUp(el) {
        const target = Number(el.dataset.count);
        if (!Number.isFinite(target) || reducedMotion.matches) return;
        const decimals = (el.dataset.count.split('.')[1] || '').length;
        const duration = 900;
        const t0 = performance.now();
        const step = now => {
            const t = Math.min(1, (now - t0) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            el.textContent = (target * eased).toFixed(decimals);
            if (t < 1) requestAnimationFrame(step);
        };
        el.textContent = (0).toFixed(decimals);
        requestAnimationFrame(step);
    }

    if (!('IntersectionObserver' in window)) {
        blocks.forEach(block => block.classList.add('is-in'));
        return;
    }
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-in');
            entry.target.querySelectorAll('[data-count]').forEach(countUp);
            observer.unobserve(entry.target);
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    blocks.forEach(block => observer.observe(block));
})();

document.getElementById('year').textContent = new Date().getFullYear();

// Static caching is optional; the page still works when storage is disabled.
if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI), {
        updateViaCache: 'none',
    }).catch(() => {});
}
