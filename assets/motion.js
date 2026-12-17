/* Motion layer. Everything here is decorative: the page reads fine without it. */
(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

    /* ---------- Split headings into masked words ---------- */
    function splitWords(el) {
        let wi = 0;
        const walk = node => {
            [...node.childNodes].forEach(child => {
                if (child.nodeType === Node.TEXT_NODE) {
                    const parts = child.textContent.split(/(\s+)/);
                    const frag = document.createDocumentFragment();
                    parts.forEach(part => {
                        if (!part) return;
                        if (/^\s+$/.test(part)) { frag.append(' '); return; }
                        const w = document.createElement('span');
                        w.className = 'w';
                        const i = document.createElement('span');
                        i.className = 'w__i';
                        i.style.setProperty('--wi', wi++);
                        i.textContent = part;
                        w.append(i);
                        frag.append(w);
                    });
                    child.replaceWith(frag);
                } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
                    // Keep styled inline elements whole and move them as one word.
                    if (child.classList.contains('hot-text') || child.children.length === 0 && child.tagName === 'EM') {
                        const w = document.createElement('span');
                        w.className = 'w';
                        const i = document.createElement('span');
                        i.className = 'w__i';
                        i.style.setProperty('--wi', wi++);
                        child.replaceWith(w);
                        i.append(child);
                        w.append(i);
                    } else {
                        walk(child);
                    }
                }
            });
        };
        if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
        walk(el);
        el.querySelectorAll('.w').forEach(w => w.setAttribute('aria-hidden', 'true'));
    }
    document.querySelectorAll('[data-split]').forEach(splitWords);

    /* ---------- First screen: no loader, the hero plays in at once ---------- */
    root.classList.add('is-loaded');
    document.querySelectorAll('.hero [data-reveal]').forEach(el => el.classList.add('is-in'));

    /* ---------- Placeholders whose image was already cached before this script ran ---------- */
    document.querySelectorAll('.ph img').forEach(img => {
        if (img.complete && img.naturalWidth) img.closest('.ph').classList.add('is-loaded');
        img.addEventListener('error', () => img.closest('.ph').classList.add('is-loaded'), { once: true });
    });

    /* ---------- YouTube facade: swap in the real player on click ---------- */
    document.querySelectorAll('[data-yt]').forEach(box => {
        const link = box.querySelector('.yt');
        link.addEventListener('click', e => {
            e.preventDefault();
            const iframe = document.createElement('iframe');
            iframe.src = `https://www.youtube-nocookie.com/embed/${box.dataset.yt}?autoplay=1&rel=0`;
            iframe.title = link.getAttribute('aria-label').replace(/^Play (video|short): /, '');
            iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
            iframe.allowFullscreen = true;
            box.classList.remove('is-loaded');
            iframe.addEventListener('load', () => box.classList.add('is-loaded'), { once: true });
            link.replaceWith(iframe);
        });
    });

    /* ---------- Resume preview loads only when opened ---------- */
    document.querySelectorAll('.cv-preview').forEach(d => {
        d.addEventListener('toggle', () => {
            const f = d.querySelector('iframe[data-src]');
            if (!d.open || !f) return;
            f.addEventListener('load', () => f.closest('.ph').classList.add('is-loaded'), { once: true });
            f.src = f.dataset.src;
            f.removeAttribute('data-src');
        });
    });

    /* ---------- Card stagger indexes ---------- */
    document.querySelectorAll('.card-grid').forEach(grid => {
        [...grid.children].forEach((li, i) => li.style.setProperty('--ci', i));
    });

    /* ---------- Spotlight cards ---------- */
    document.querySelectorAll('.card--link').forEach(card => {
        card.addEventListener('pointermove', e => {
            const r = card.getBoundingClientRect();
            card.style.setProperty('--mx', `${e.clientX - r.left}px`);
            card.style.setProperty('--my', `${e.clientY - r.top}px`);
        });
    });

    /* ---------- Statement words ---------- */
    const statement = document.querySelector('.statement');
    const statementWords = [];
    if (statement) {
        const text = statement.querySelector('.statement__text [data-words]');
        const label = text.textContent.replace(/\s+/g, ' ').trim();
        text.closest('.statement__text').setAttribute('aria-label', label);
        const walk = (node, hot) => {
            [...node.childNodes].forEach(child => {
                if (child.nodeType === Node.TEXT_NODE) {
                    const frag = document.createDocumentFragment();
                    child.textContent.split(/(\s+)/).forEach(part => {
                        if (!part) return;
                        if (/^\s+$/.test(part)) { frag.append(' '); return; }
                        const s = document.createElement('span');
                        s.className = hot ? 'sw sw--hot' : 'sw';
                        s.textContent = part;
                        statementWords.push(s);
                        frag.append(s);
                    });
                    child.replaceWith(frag);
                } else if (child.nodeType === Node.ELEMENT_NODE) {
                    walk(child, hot || child.tagName === 'EM');
                    if (child.tagName === 'EM') child.replaceWith(...child.childNodes);
                }
            });
        };
        walk(text, false);
        text.setAttribute('aria-hidden', 'true');
    }

    /* ---------- Marquee ---------- */
    const rows = [...document.querySelectorAll('.marquee__row')].map(row => {
        const set = row.querySelector('.marquee__set');
        // Enough copies to cover twice the widest screen.
        for (let i = 0; i < 3; i++) {
            const clone = set.cloneNode(true);
            clone.setAttribute('aria-hidden', 'true');
            row.append(clone);
        }
        return { row, set, x: 0, dir: Number(row.dataset.dir || -1) };
    });

    /* ---------- Timeline ---------- */
    const timeline = document.querySelector('.timeline');
    const stops = timeline ? [...timeline.querySelectorAll('.tl')] : [];

    /* ---------- Dock with scroll-spy ---------- */
    const dock = document.querySelector('.dock');
    const ind = dock?.querySelector('.dock__ind');
    const dockLinks = dock ? [...dock.querySelectorAll('a[href^="#"]:not(.dock__cta)')] : [];
    const targets = dockLinks.map(a => document.querySelector(a.getAttribute('href')));
    const film = document.querySelector('.scroll-film');
    const hero = document.querySelector('.hero');
    let current = null;
    function moveIndicator(link) {
        if (!ind) return;
        if (!link) { ind.style.setProperty('--o', 0); return; }
        ind.style.setProperty('--x', `${link.offsetLeft}px`);
        ind.style.setProperty('--w', `${link.offsetWidth}px`);
        ind.style.setProperty('--o', 1);
    }

    /* ---------- One scroll loop drives it all ---------- */
    const progress = document.querySelector('.progress');
    let lastY = window.scrollY, velocity = 0, lastT = performance.now();

    function frame(now) {
        const dt = Math.min(64, now - lastT);
        lastT = now;
        const y = window.scrollY;
        const vh = window.innerHeight;
        const dy = y - lastY;
        lastY = y;
        velocity += (dy - velocity) * .12;

        // Page progress.
        const max = root.scrollHeight - vh;
        progress?.style.setProperty('--scroll', max > 0 ? (y / max).toFixed(4) : 0);

        // Statement: each word lights in turn across the pinned distance.
        if (statement && statementWords.length) {
            const r = statement.getBoundingClientRect();
            const p = clamp(-r.top / Math.max(1, r.height - vh) * 1.15 - .05);
            const n = statementWords.length;
            statementWords.forEach((w, i) => {
                const lit = clamp(p * n - i);
                if (w._lit !== lit) { w._lit = lit; w.style.setProperty('--lit', lit.toFixed(3)); }
            });
        }

        // Timeline: the line fills up to the middle of the screen.
        if (timeline) {
            const r = timeline.getBoundingClientRect();
            const mark = vh * .6;
            const p = clamp((mark - r.top) / r.height);
            timeline.style.setProperty('--tl', p.toFixed(4));
            stops.forEach(s => s.classList.toggle('is-on', s.getBoundingClientRect().top + 12 < mark));
        }

        // Marquee: a steady drift plus a kick from scroll speed.
        if (!reduce.matches) {
            rows.forEach(m => {
                const w = m.set.offsetWidth;
                if (!w) return;
                const speed = .045 + Math.min(1.6, Math.abs(velocity) * .05);
                m.x += m.dir * speed * dt * (velocity < -0.5 ? -1 : 1);
                if (m.x <= -w) m.x += w;
                if (m.x > 0) m.x -= w;
                m.row.style.transform = `translate3d(${m.x.toFixed(2)}px,0,0)`;
            });
        }

        // Dock: current section, and hide it while the film is pinned.
        if (dock) {
            let found = null;
            targets.forEach((t, i) => {
                if (!t) return;
                const r = t.getBoundingClientRect();
                if (r.top < vh * .5 && r.bottom > vh * .5) found = dockLinks[i];
            });
            if (found !== current) {
                current?.classList.remove('is-current');
                found?.classList.add('is-current');
                current = found;
                moveIndicator(found);
            }
            // Hidden over the hero (it would cover the buttons) and while the film is pinned.
            const heroR = hero?.getBoundingClientRect();
            let hide = !!heroR && heroR.bottom > vh * .55;
            if (film) {
                const r = film.getBoundingClientRect();
                hide = hide || (r.top < vh * .1 && r.bottom > vh * .9);
            }
            dock.classList.toggle('is-hidden', hide);
        }

        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    window.addEventListener('resize', () => moveIndicator(current));
})();
