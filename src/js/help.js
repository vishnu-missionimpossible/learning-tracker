/**
 * Help: "?" tooltips (hover, keyboard focus or tap), a first-time welcome card and a "How it works" guide.
 */
const Help = {
    /** Small "?" bubble. Text is escaped; shows on hover / focus / tap. */
    tip: (text) => `<span class="tip" tabindex="0" role="button" aria-label="Help: ${Utils.esc(text)}" data-tip="${Utils.esc(text)}">?</span>`,

    init: () => {
        if (Help._ready) return;
        Help._ready = true;
        document.addEventListener('click', (e) => {
            const inMenu = e.target.closest && e.target.closest('details.menu');
            document.querySelectorAll('details.menu[open]').forEach(d => { if (d !== inMenu) d.open = false; });
            const t = e.target.closest && e.target.closest('.tip');
            document.querySelectorAll('.tip.open').forEach(x => { if (x !== t) x.classList.remove('open'); });
            if (t) { e.preventDefault(); e.stopPropagation(); t.classList.toggle('open'); }
        }, true);
        document.addEventListener('keydown', (e) => {
            // Arrow keys move between tabs (standard tab pattern)
            const tabEl = e.target && e.target.closest && e.target.closest('.tab-btn');
            if (tabEl && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
                const tabs = [...document.querySelectorAll('.tab-btn')];
                const next = tabs[(tabs.indexOf(tabEl) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
                if (next) { next.focus(); next.click(); e.preventDefault(); }
            }
            if (e.key === 'Escape') {
                Help.closeMenus();
                const m = document.getElementById('helpModal') || document.getElementById('quickLogModal');
                if (m) m.remove();
            }
            if (e.key === 'Escape') document.querySelectorAll('.tip.open').forEach(x => x.classList.remove('open'));
        });
    },

    /** Dropdown menu that keeps secondary actions out of sight. items: [{label, action, id?, hidden?}] (action is trusted code) */
    menuHtml: (items) => `
        <details class="menu">
            <summary class="btn btn-secondary" aria-label="Menu" aria-haspopup="menu">☰ Menu</summary>
            <div class="menu-list" role="menu">
                ${items.map(i => `<button type="button" role="menuitem" class="menu-item" ${i.id ? `id="${i.id}"` : ''} ${i.hidden ? 'style="display:none"' : ''} onclick="Help.closeMenus(); ${i.action}">${i.label}</button>`).join('')}
            </div>
        </details>`,

    /** The one menu shown on Home screens: everything secondary lives here */
    menuItemsHome: () => Help.menuHtml([
        { label: '👤 Profile', action: 'UIModule.showProfileModal()' },
        { label: '🤝 Study buddies', action: 'AppController.showBuddies()' },
        { label: '❓ How it works', action: 'Help.showGuide()' },
        { id: 'installBtn', label: '📲 Install app', action: 'AppController.installApp()', hidden: true },
        { label: 'Log out', action: 'AppController.logout()' }
    ]),

    closeMenus: () => document.querySelectorAll('details.menu[open]').forEach(d => { d.open = false; }),

    welcomeDismissed: () => SettingsModule.read('lt-welcome-off', '') === '1',
    dismissWelcome: () => {
        SettingsModule.write('lt-welcome-off', '1');
        const el = document.getElementById('welcomeCard');
        if (el) el.remove();
    },

    /** Three-step intro shown on Home until dismissed */
    welcomeHtml: () => Help.welcomeDismissed() ? '' : `
        <div class="form-section welcome-card" id="welcomeCard">
            <div class="section-head"><h2>👋 Welcome! It takes 3 steps</h2>
                <button class="icon-btn" title="Hide this" aria-label="Hide this" onclick="Help.dismissWelcome()">✕</button></div>
            <ol class="welcome-steps">
                <li><strong>Pick what to track.</strong> Choose a ready-made template below (gym, weight, food, study...). You can change anything.</li>
                <li><strong>Log it each day.</strong> Press <em>Log today</em> - it takes a few seconds.</li>
                <li><strong>Watch it grow.</strong> Streaks, charts and your goal progress appear automatically.</li>
            </ol>
            <button class="btn btn-secondary btn-sm" onclick="Help.showGuide()">❓ More help</button>
        </div>`,

    showGuide: () => {
        const old = document.getElementById('helpModal');
        if (old) old.remove();
        const overlay = document.createElement('div');
        overlay.id = 'helpModal';
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal-box help-box" role="dialog" aria-label="How it works">
                <h2>❓ How it works</h2>
                <p><strong>Tracker</strong> - one thing you want to keep up with (a course, the gym, your weight...). Start one from a template on Home.</p>
                <p><strong>Entry</strong> - one log. Press <em>Log today</em> on Home, or use the <em>Log</em> tab inside a tracker.</p>
                <p><strong>Goal</strong> - optional target such as "4 workouts a week" or "reach 70 kg". Progress shows on Home.</p>
                <p><strong>Streak 🔥</strong> - days in a row you logged something. A <strong>freeze 🧊</strong> forgives one missed day each week.</p>
                <p><strong>Consistency</strong> - the share of days you were active since you started.</p>
                <p><strong>Together 👯</strong> - invite a friend to a tracker to share progress, a leaderboard and chat.</p>
                <p><strong>Tip:</strong> look for the <span class="tip" style="pointer-events:none">?</span> bubbles - tap or hover for a quick explanation.</p>
                <div class="modal-actions"><button class="btn btn-primary" onclick="document.getElementById('helpModal').remove()">Got it</button></div>
            </div>`;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
    }
};
Help.init();
console.log('✓ Help module loaded');
