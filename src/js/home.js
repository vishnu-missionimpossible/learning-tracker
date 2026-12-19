/**
 * Home screen: every tracker in one place - today's check-in with goal progress, one-tap logging,
 * overall stats and a template picker for starting something new.
 */

const HomeModule = {

    render: (courses, invitations, mine) => {
        const me = AuthModule.getCurrentUser();
        const esc = Utils.esc;
        const profile = ProfileManager.mine();
        const myName = profile && profile.displayName ? (profile.avatar || '🙂') + ' ' + profile.displayName : me.email;
        const today = Analytics.today();

        const live = new Set(courses.map(c => c.id));
        const entries = mine.filter(m => live.has(m.courseId));
        const streak = Analytics.streakInfo(entries);
        const wk = Analytics.weekStart(today);
        const weekDays = new Set(entries.filter(m => m.status === 'Done' && m.date >= wk && m.date <= today).map(m => m.date)).size;

        const rows = courses.map(c => {
            const tpl = Trackers.tpl(c);
            const mineHere = entries.filter(m => m.courseId === c.id);
            return { c, tpl, mineHere, prog: Trackers.goalProgress(c, mineHere), loggedToday: mineHere.some(m => m.date === today), streak: Analytics.streakInfo(mineHere).current };
        });
        const withGoal = rows.filter(r => r.prog);
        const goalsMet = withGoal.filter(r => r.prog.met).length;
        const pending = rows.filter(r => !r.loggedToday).length;

        const invitesHtml = invitations.map(c => `
            <div class="invite-card">
                <div><strong>👯 ${esc(c.memberEmails && c.memberEmails[c.userId] || 'A friend')}</strong>
                    invited you to <strong>${esc(c.courseName)}</strong> together!</div>
                <div class="invite-actions">
                    <button class="btn btn-primary btn-sm" onclick="AppController.acceptInvite(${Utils.js(c.id)})">Join the squad 🎉</button>
                    <button class="btn btn-secondary btn-sm" onclick="AppController.declineInvite(${Utils.js(c.id)})">Maybe later</button>
                </div>
            </div>`).join('');

        const todayRows = rows.map(({ c, tpl, prog, loggedToday, streak: s }) => {
            const members = (c.memberIds || []).length;
            const isOwner = c.userId === me.uid;
            return `
            <div class="today-row ${loggedToday ? 'is-done' : ''}">
                <div class="today-main" onclick="AppController.openCourse(${Utils.js(c.id)})">
                    <span class="today-emoji">${tpl.emoji}</span>
                    <div class="today-info">
                        <strong>${esc(c.courseName)}</strong>
                        <div class="muted">${esc(tpl.name)}${s ? ' &middot; 🔥 ' + s + '-day streak' : ''}${members > 1 ? ' &middot; 👯 ' + members : ''}</div>
                        ${prog ? `<div class="mini-goal ${prog.met ? 'met' : ''} ${prog.over ? 'over' : ''}">
                            <div class="progress-line"><div class="progress-fill ${prog.over ? 'danger' : ''}" style="width:${Number(prog.pct) || 0}%"></div></div>
                            <small>${esc(prog.text)}${prog.met ? ' 🎉' : ''}</small></div>` : ''}
                    </div>
                </div>
                <div class="today-act">
                    ${loggedToday ? '<span class="tag tag-shared">✅ Logged today</span>'
                        : `<button class="btn btn-primary btn-sm" onclick="AppController.quickLog(${Utils.js(c.id)})">Log today</button>`}
                    <button class="btn btn-secondary btn-sm" onclick="AppController.openCourse(${Utils.js(c.id)})">Open</button>
                    ${isOwner ? `<button class="icon-btn" title="Delete" onclick="AppController.deleteCourse(${Utils.js(c.id)})">🗑</button>` : ''}
                </div>
            </div>`;
        }).join('');

        const chooser = Trackers.order.map(key => {
            const t = Trackers.templates[key];
            return `<button class="cat-card" onclick="AppController.showCourseSetup(${Utils.js(key)})">
                <span class="cat-emoji">${t.emoji}</span><strong>${esc(t.name)}</strong><small>${esc(t.blurb)}</small></button>`;
        }).join('');

        const heat = Analytics.heatmap(entries, 18);
        const heatHtml = heat.map(col => `<div class="heat-col">${col.map(c =>
            `<div class="heat-cell heat-${c.state}" title="${c.date}${c.state === 'done' ? ' - active 🎉' : c.state === 'frozen' ? ' - streak freeze 🧊' : ''}"></div>`).join('')}</div>`).join('');

        // Brand-new user (no trackers yet): one simple question instead of the full dashboard
        if (!courses.length) {
            HomeModule.renderFirstRun(invitations, invitesHtml, me, myName);
            return;
        }

        document.getElementById('app-root').innerHTML = `
            <div class="main-container">
                <div class="header">
                    <div>
                        <h1>🏠 Home</h1>
                        <span class="user-email">${esc(Fun.pick(Fun.greetings))} &middot; ${esc(myName)}</span>
                    </div>
                    <div class="header-actions">
                        <button class="btn btn-secondary" title="Find friends to study or train with" onclick="AppController.showBuddies()">🤝 Buddies</button>
                        <button class="btn btn-secondary" title="Your name and avatar" onclick="UIModule.showProfileModal()">👤 Profile</button>
                        <button class="btn btn-secondary" title="How the app works" aria-label="Help" onclick="Help.showGuide()">❓ Help</button>
                        <button class="btn btn-secondary" id="installBtn" style="display:none" onclick="AppController.installApp()">📲 Install</button>
                        <button class="btn btn-secondary" onclick="AppController.logout()">Logout</button>
                    </div>
                </div>

                <div class="content">
                    <div class="quote-banner">💡 ${esc(Fun.dailyQuote())}</div>
                    ${!me.emailVerified ? `<div class="verify-card" id="verifyCard">
                        <h3>📧 Verify your email to unlock friends</h3>
                        <p>We sent a link to <strong>${esc(me.email)}</strong>. Open it (check spam / promotions too), then come back - this page updates by itself.
                        Friends' invitations only show up after you verify.</p>
                        <button class="btn btn-primary btn-sm" id="resendBtn" onclick="AppController.resendVerification()">Resend email</button>
                        <button class="btn btn-secondary btn-sm" onclick="AppController.refreshVerification()">I've verified</button>
                    </div>` : ''}
                    ${!profile ? `<div class="today-banner">👋 Pick a display name and avatar so friends see more than your email. <a href="#" onclick="UIModule.showProfileModal(); return false;">Set up profile</a></div>` : ''}
                    ${invitations.length ? `<div class="invites"><h2>📬 You have invitations!</h2>${invitesHtml}</div>` : ''}

                    <div class="stats-grid home-stats">
                        <div class="stat-card"><div class="stat-value">${streak.current}</div><div class="stat-label">Day streak 🔥${Help.tip('How many days in a row you logged something in any tracker.')}<br><small>best ${streak.best}</small></div></div>
                        <div class="stat-card"><div class="stat-value">${weekDays}/7</div><div class="stat-label">Active days this week 📅</div></div>
                        <div class="stat-card"><div class="stat-value">${courses.length}</div><div class="stat-label">Trackers 🎯</div></div>
                        <div class="stat-card"><div class="stat-value">${withGoal.length ? goalsMet + '/' + withGoal.length : '-'}</div><div class="stat-label">Goals on track ✅${Help.tip('Trackers where today or this week you have reached your goal. Set a goal when you create or edit a tracker.')}</div></div>
                    </div>

                    <div class="form-section">
                        <div class="section-head">
                            <h2>✅ Today</h2>
                            ${courses.length ? `<small class="muted">${pending ? pending + ' left to log' : 'All logged - amazing! 🎉'}</small>` : ''}
                        </div>
                        ${courses.length ? `<div class="today-list">${todayRows}</div>`
                            : '<p class="muted">Nothing tracked yet. Pick something below - a course, the gym, your weight, meals, sleep, a habit... 👇</p>'}
                    </div>

                    <details class="fold" ${courses.length ? '' : 'open'}>
                        <summary>✨ Start a new tracker ${Help.tip('A tracker is one thing you want to keep up with. Pick a template - you can rename fields and change the goal afterwards.')}<small>Pick a template, then change anything</small></summary>
                        <div class="fold-body"><div class="cat-grid">${chooser}</div></div>
                    </details>

                    ${entries.length ? `
                    <details class="fold">
                        <summary>🗓️ Everything you do <small>activity map</small></summary>
                        <div class="fold-body">
                        <div class="heatmap">${heatHtml}</div>
                        <div class="heat-legend"><span class="heat-cell heat-none"></span> none <span class="heat-cell heat-missed"></span> missed <span class="heat-cell heat-frozen"></span> freeze 🧊 <span class="heat-cell heat-done"></span> active</div>
                        </div>
                    </details>` : ''}

                    <div class="settings-strip">
                        <label for="reminderTime">⏰ Daily reminder ${Help.tip('Pick a time and the app nudges you to log. Works while the app is open or installed on your phone.')}</label>
                        <input type="time" id="reminderTime" value="${esc(SettingsModule.reminderTime())}">
                        <button class="btn btn-secondary btn-sm" onclick="AppController.saveReminder()">Save</button>
                        <small>Reminds you while the app is open or installed. Clear the time to turn it off.</small>
                    </div>
                </div>
            </div>`;
        AppController.refreshInstallButton();
    },

    /** Empty-state Home: 4 popular choices, everything else tucked away */
    renderFirstRun: (invitations, invitesHtml, me, myName) => {
        const esc = Utils.esc;
        const popular = ['study', 'fitness', 'weight', 'habit'];
        const card = (key, big) => {
            const t = Trackers.templates[key];
            return `<button class="cat-card ${big ? 'hero-card' : ''}" onclick="AppController.quickStart(${Utils.js(key)})">
                <span class="cat-emoji">${t.emoji}</span><strong>${esc(t.name)}</strong><small>${esc(t.blurb)}</small></button>`;
        };
        const rest = Trackers.order.filter(k => !popular.includes(k));
        document.getElementById('app-root').innerHTML = `
            <div class="main-container">
                <div class="header">
                    <div>
                        <h1>👋 Welcome</h1>
                        <span class="user-email">${esc(myName)}</span>
                    </div>
                    <div class="header-actions">
                        <button class="btn btn-secondary" title="How the app works" aria-label="Help" onclick="Help.showGuide()">❓ Help</button>
                        <button class="btn btn-secondary" onclick="AppController.logout()">Logout</button>
                    </div>
                </div>
                <div class="content">
                    ${!me.emailVerified ? `<div class="verify-card" id="verifyCard">
                        <h3>📧 Please verify your email</h3>
                        <p>We sent a link to <strong>${esc(me.email)}</strong> (check spam too). You can start tracking now - verifying is only needed for friends and invitations.</p>
                        <button class="btn btn-primary btn-sm" id="resendBtn" onclick="AppController.resendVerification()">Resend email</button>
                        <button class="btn btn-secondary btn-sm" onclick="AppController.refreshVerification()">I've verified</button>
                    </div>` : ''}
                    ${invitations.length ? `<div class="invites"><h2>📬 You have invitations!</h2>${invitesHtml}</div>` : ''}
                    <section class="hero" aria-labelledby="heroTitle">
                        <h2 id="heroTitle">What do you want to track?</h2>
                        <p class="muted">Pick one to start - it takes about 10 seconds. You can add more any time.</p>
                        <div class="hero-grid">${popular.map(k => card(k, true)).join('')}</div>
                        <details class="more-templates">
                            <summary>Something else? See ${rest.length} more options</summary>
                            <div class="cat-grid">${rest.map(k => card(k, false)).join('')}</div>
                        </details>
                        <ol class="how-steps">
                            <li><strong>Pick</strong> what to track</li>
                            <li><strong>Log</strong> it in a few seconds</li>
                            <li><strong>Watch</strong> your streak and charts grow</li>
                        </ol>
                    </section>
                </div>
            </div>`;
        AppController.refreshInstallButton();
    },

    quickLogModal: (course) => {
        const esc = Utils.esc;
        const tpl = Trackers.tpl(course);
        const old = document.getElementById('quickLogModal');
        if (old) old.remove();
        const overlay = document.createElement('div');
        overlay.id = 'quickLogModal';
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal-box">
                <h2>${tpl.emoji} ${esc(course.courseName)}</h2>
                <p class="muted">Log today in a few seconds.</p>
                ${tpl.showStatus ? `<div class="form-group"><label>Status</label>
                    <select id="qlStatus"><option value="Done">Done 🎉</option><option value="Missed">Missed (we forgive you) 🫶</option></select></div>` : ''}
                ${tpl.showDuration ? `<div class="form-group"><label>Minutes</label><input type="number" id="qlDuration" min="0" max="1440" placeholder="0"></div>` : ''}
                ${tpl.showTopic ? `<div class="form-group"><label>${esc(tpl.topicLabel || 'Topic')}</label><input type="text" id="qlTopic" maxlength="200" placeholder="${esc(tpl.topicPh || '')}"></div>` : ''}
                ${TrackerUI.formFieldsHtml(course, {}, 'q_')}
                <div class="form-group"><label>Notes</label><textarea id="qlNotes" rows="2" maxlength="2000"></textarea></div>
                <div class="modal-actions">
                    <button class="btn btn-primary" onclick="AppController.submitQuickLog(${Utils.js(course.id)})">Log it ✅</button>
                    <button class="btn btn-secondary" onclick="document.getElementById('quickLogModal').remove()">Cancel</button>
                </div>
            </div>`;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
    }
};

console.log('✓ Home module loaded');
