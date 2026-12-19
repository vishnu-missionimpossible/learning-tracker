/**
 * Main Application Controller
 * Orchestrates all modules and handles routing
 */

const AppController = {
    /**
     * Initialize application
     */
    init: () => {
        console.log('🚀 Initializing Learning Tracker App');

        SettingsModule.initTheme();
        AppController.mountThemeToggle();
        AppController.setupPWA();

        // Initialize auth and listen for state changes
        AuthModule.init(async (user) => {
            if (user) {
                console.log('✓ User authenticated');
                await SettingsModule.loadGoals();
                SettingsModule.startReminderLoop();
                AppController.showCourses();
            } else {
                console.log('✗ User not authenticated');
                UIModule.renderAuthScreen();
            }
        });
    },

    /**
     * Sign up new user
     */
    signup: async () => {
        const email = document.getElementById('signupEmail').value;
        const password = document.getElementById('signupPassword').value;
        const confirmPassword = document.getElementById('signupConfirm').value;

        try {
            await AuthModule.signup(email, password, confirmPassword);
            document.getElementById('signupEmail').value = '';
            document.getElementById('signupPassword').value = '';
            document.getElementById('signupConfirm').value = '';
        } catch (error) {
            console.error('Signup error:', error);
        }
    },

    /**
     * Sign in existing user
     */
    signin: async () => {
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        try {
            const remember = document.getElementById('rememberMe');
            await AuthModule.signin(email, password, remember ? remember.checked : true);
            document.getElementById('loginEmail').value = '';
            document.getElementById('loginPassword').value = '';
        } catch (error) {
            console.error('Signin error:', error);
        }
    },

    /**
     * Send password reset email
     */
    resetPassword: async () => {
        const email = document.getElementById('resetEmail').value;
        if (await AuthModule.resetPassword(email)) {
            UIModule.showLoginForm();
        }
    },

    resendVerification: async () => {
        const r = await AuthModule.resendVerification();
        if (r === 'verified') { AppController.showCourses(); return; }
        AppController.tickResend();
    },

    /** Keeps the "Resend" button disabled with a countdown after each send */
    tickResend: () => {
        clearInterval(AppController._resendTimer);
        const update = () => {
            const btn = document.getElementById('resendBtn');
            const left = Math.ceil((AuthModule.resendUntil - Date.now()) / 1000);
            if (!btn) { clearInterval(AppController._resendTimer); return; }
            btn.disabled = left > 0;
            btn.textContent = left > 0 ? 'Resend in ' + left + 's' : 'Resend email';
            if (left <= 0) clearInterval(AppController._resendTimer);
        };
        update();
        AppController._resendTimer = setInterval(update, 1000);
    },

    /** While the email is unverified, notice the moment it gets verified (tab focus + every 8s) */
    watchVerification: () => {
        clearInterval(AppController._verifyTimer);
        const user = AuthModule.getCurrentUser();
        if (!user || user.emailVerified) return;
        const check = async () => {
            if (!document.getElementById('verifyCard')) { clearInterval(AppController._verifyTimer); return; }
            try {
                if (await AuthModule.refreshVerification()) {
                    clearInterval(AppController._verifyTimer);
                    Utils.showSuccess('Email verified - thank you! ✅');
                    AppController.showCourses();
                }
            } catch (e) { /* offline: try again later */ }
        };
        AppController._verifyTimer = setInterval(check, 8000);
        if (!AppController._focusHooked) {
            AppController._focusHooked = true;
            window.addEventListener('focus', () => { if (document.getElementById('verifyCard')) check(); });
        }
        AppController.tickResend();
    },

    copyText: async (text) => {
        try {
            await navigator.clipboard.writeText(text);
            Utils.showSuccess('Copied! Now paste it to your friend 📋');
        } catch (e) {
            Utils.showError('Could not copy - please select the text and copy it yourself.');
        }
    },

    refreshVerification: async () => {
        const verified = await AuthModule.refreshVerification();
        Utils.showSuccess(verified ? 'Email verified - thank you! ✅' : 'Not verified yet. Open the link in the email, then try again.');
        AppController.showCourses();
    },

    /**
     * Log out user
     */
    logout: async () => {
        await AuthModule.logout();
    },

    /**
     * Show courses list screen
     */
    showCourses: async () => {
        try {
            UIModule.currentCourseId = null;
            UIModule.activeTab = 'log';
            UIModule.flash = null;
            UIModule.showSkeleton();
            ChatManager.stop();
            TimerModule.courseId = null;
            await ProfileManager.load([AuthModule.getCurrentUser().uid]);
            const [courses, invitations, mine] = await Promise.all([
                CourseManager.getCourses(),
                ShareManager.getInvitations(),
                MetricsManager.getMine()
            ]);
            // Don't show an invitation for a tracker I already belong to
            const have = new Set(courses.map(c => c.id));
            AppController.lastCourses = courses;
            HomeModule.render(courses, invitations.filter(c => !have.has(c.id)), mine);
            AppController.watchVerification();
        } catch (error) {
            console.error('Error loading home:', error);
            Utils.showError('Error loading your trackers');
            const root = document.getElementById('app-root');
            if (root) root.innerHTML = '<div class="main-container"><div class="content"><div class="empty-state"><p>We could not load your trackers. Check your connection and try again.</p><button class="btn btn-primary" onclick="AppController.showCourses()">Try again</button></div></div></div>';
        }
    },

    showHome: () => AppController.showCourses(),

    /**
     * Show course creation screen
     */
    showCourseSetup: (template) => {
        TrackerUI.renderSetup(template);
    },

    /**
     * Create new course
     */
    createCourse: async () => {
        const courseName = document.getElementById('courseName').value;
        const description = document.getElementById('courseDescription').value;
        const startDate = document.getElementById('startDate').value;
        const endDate = document.getElementById('endDate').value;

        let setup;
        const cta = document.getElementById('setupCta');
        try {
            setup = TrackerUI.collect();
        } catch (error) {
            const more = document.getElementById('moreOptions');
            if (more) more.open = true;   // the problem is in the optional section: show it
            Utils.showError(error.message);
            return;
        }

        const ctaText = cta ? cta.textContent : '';
        if (cta) { cta.disabled = true; cta.textContent = 'Creating…'; }
        try {
            await CourseManager.createCourse({
                courseName,
                description,
                startDate,
                endDate,
                category: setup.category,
                fields: setup.fields,
                goal: setup.goal
            });
        } catch (error) {
            console.error('Error creating tracker:', error);
            if (cta) { cta.disabled = false; cta.textContent = ctaText; }
        }
    },

    /** First-time one-tap start: creates the tracker from a template with sensible defaults and opens it */
    quickStart: async (key) => {
        const t = Trackers.templates[key];
        if (!t) return;
        // A "reach a target" goal needs the user's own number, so use the full form for those
        if (t.goal && t.goal.value == null) {
            AppController.showCourseSetup(key);
            const more = document.getElementById('moreOptions');
            if (more) more.open = true;
            Utils.showSuccess('Almost there - enter your target below, then press the button.');
            return;
        }
        try {
            TrackerUI.startDraft(key);
            const setup = TrackerUI.collect();
            await CourseManager.createCourse({
                courseName: t.name, description: '', startDate: Analytics.today(), endDate: '',
                category: key, fields: setup.fields, goal: setup.goal, openAfter: true
            });
        } catch (error) {
            console.error('Quick start failed:', error);
        }
    },

    /** Edit a tracker's name, end date, fields and goal (owner only) */
    editTracker: (courseId) => {
        const course = UIModule.currentCourse;
        if (!course || course.id !== courseId || course.userId !== AuthModule.getCurrentUser().uid) return;
        TrackerUI.renderEdit(course);
    },

    saveTracker: async (courseId) => {
        const course = UIModule.currentCourse;
        if (!course || course.id !== courseId) return;
        let setup;
        try {
            setup = TrackerUI.collect();
        } catch (error) {
            Utils.showError(error.message);
            return;
        }
        const name = document.getElementById('courseName').value.trim();
        if (!name) {
            Utils.showError('Please give your tracker a name');
            return;
        }
        const endDate = document.getElementById('endDate').value;
        if (endDate && endDate < course.startDate) {
            Utils.showError('End date cannot be before the start date');
            return;
        }
        try {
            await CourseManager.updateCourse(courseId, {
                courseName: name.slice(0, 100),
                description: document.getElementById('courseDescription').value.slice(0, 500),
                endDate: endDate || null,
                fields: setup.fields,
                goal: setup.goal
            });
            AppController.openCourse(courseId);
        } catch (error) {
            console.error('Error saving tracker:', error);
        }
    },

    // ---------- Quick log from Home ----------
    quickLog: (courseId) => {
        const course = AppController.lastCourses.find(c => c.id === courseId);
        if (course) HomeModule.quickLogModal(course);
    },

    submitQuickLog: async (courseId) => {
        const course = AppController.lastCourses.find(c => c.id === courseId);
        if (!course) return;
        const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
        const btn = document.querySelector('#quickLogModal .btn-primary');
        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        try {
            const created = await MetricsManager.addMetric({
                courseId,
                course,
                date: Analytics.today(),
                status: val('qlStatus') || 'Done',
                duration: val('qlDuration'),
                topic: val('qlTopic'),
                notes: val('qlNotes'),
                values: TrackerUI.readForm(course, 'q_'),
                stay: true
            });
            if (!created) { if (btn) { btn.disabled = false; btn.textContent = 'Save entry'; } return; }
            SettingsModule.write(UIModule.lastKey(courseId), JSON.stringify({ duration: val('qlDuration') || '', topic: val('qlTopic'), values: TrackerUI.readForm(course, 'q_') || {} }));
            const modal = document.getElementById('quickLogModal');
            if (modal) modal.remove();
            AppController.showCourses();
        } catch (error) {
            console.error('Quick log error:', error);
            if (btn) { btn.disabled = false; btn.textContent = 'Save entry'; }
        }
    },

    /**
     * Open course dashboard
     * @param {string} courseId - Course ID
     */
    openCourse: async (courseId) => {
        try {
            const course = await CourseManager.getCourse(courseId);
            const metrics = await MetricsManager.getCourseMetrics(courseId);
            await ProfileManager.load([
                ...(course.memberIds || [course.userId]),
                ...metrics.map(m => m.userId)
            ]);
            const stats = await MetricsManager.getCourseStats(courseId, course.startDate, metrics);

            const switching = UIModule.currentCourseId !== courseId;
            if (switching) {
                UIModule.openThreads = {};
                UIModule.fc = null;
                UIModule.editingResourceId = null;
                ViewsModule.resFilters = { q: '', type: '', tag: '', hideDone: false, sort: 'smart' };
            }
            const learning = Trackers.tpl(course).learning;
            [UIModule.resources, UIModule.flashcards, UIModule.reflections] = await Promise.all([
                learning ? ResourceManager.getForCourse(courseId) : Promise.resolve([]),
                learning ? FlashcardManager.getForCourse(courseId) : Promise.resolve([]),
                JournalManager.getForCourse(courseId)
            ]);

            UIModule.currentCourseId = courseId;
            UIModule.renderDashboardScreen(course, metrics, stats);

            // Live comments / group chat
            if (ChatManager.courseId !== courseId || !ChatManager.unsub) {
                ChatManager.subscribe(courseId, AppController.onChatChange);
            }
        } catch (error) {
            console.error('Error opening course:', error);
            Utils.showError('Error loading course');
        }
    },

    /**
     * Delete course
     * @param {string} courseId - Course ID
     */
    deleteCourse: async (courseId) => {
        try {
            await CourseManager.deleteCourse(courseId);
            setTimeout(() => {
                AppController.showCourses();
            }, 500);
        } catch (error) {
            console.error('Error deleting course:', error);
        }
    },

    /**
     * Add (or save edits to) a metric entry
     * @param {string} courseId - Course ID
     */
    addMetric: async (courseId) => {
        const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
        const course = UIModule.currentCourse || {};
        const date = val('metricDate');
        const status = val('metricStatus') || (Trackers.tpl(course).showStatus ? '' : 'Done');
        const duration = parseInt(val('metricDuration')) || 0;
        const topic = val('metricTopic');
        const notes = val('metricNotes');
        const values = TrackerUI.readForm(course, 'fld_');

        // Edit mode: save changes to an existing entry
        if (UIModule.editingMetricId) {
            if (!date || !status) {
                Utils.showError('Please choose a date and Done / Missed');
                return;
            }
            try {
                await MetricsManager.updateMetric(UIModule.editingMetricId, { date, status, duration, topic, notes, values });
                UIModule.editingMetricId = null;
                AppController.openCourse(courseId);
            } catch (error) {
                console.error('Error updating metric:', error);
            }
            return;
        }

        // Gentle nudge for check-in style trackers (study / habit): usually one entry per day
        if (Trackers.tpl(course).showStatus && (UIModule.myMetrics || []).some(m => m.date === date)) {
            if (!confirm('You already have an entry for this day. Add another one anyway?')) return;
        }

        const saveBtn = document.getElementById('submitMetric');
        if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving…'; }
        const resetBtn = () => { if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save entry'; } };

        const before = new Set(Analytics.badges(UIModule.myMetrics || []).filter(b => b.earned).map(b => b.id));

        try {
            const created = await MetricsManager.addMetric({
                courseId,
                course,
                date,
                status,
                duration,
                topic,
                notes,
                values
            });
            if (!created) { resetBtn(); return; }
            // Remember this entry so the next one starts pre-filled
            SettingsModule.write(UIModule.lastKey(courseId), JSON.stringify({ duration: duration || '', topic, values: values || {} }));
            const isFirstEntry = (UIModule.myMetrics || []).length === 0;

            // Badge unlock check
            const after = Analytics.badges([...(UIModule.myMetrics || []), created]).filter(b => b.earned);
            const fresh = after.filter(b => !before.has(b.id));
            if (fresh.length) {
                setTimeout(() => {
                    Utils.showSuccess('🏅 Badge unlocked: ' + fresh.map(b => b.emoji + ' ' + b.name).join(', '));
                    Fun.confetti();
                }, isFirstEntry ? 3800 : 1200);   // wait until the "first entry" toast has gone
            }

            // Clear form and refresh dashboard
            const clear = (id) => { const el = document.getElementById(id); if (el) el.value = ''; };
            if (Trackers.tpl(course).showStatus) { const st = document.getElementById('metricStatus'); if (st) st.value = 'Done'; }
            ['metricDuration', 'metricTopic', 'metricNotes'].forEach(clear);
            Trackers.fields(course).forEach(f => clear('fld_' + f.id));

            if (!isFirstEntry) {
                const st = Analytics.streakInfo([...(UIModule.myMetrics || []), created]);
                UIModule.flash = {
                    title: 'Saved!' + (st.current > 1 ? ' You are on a ' + st.current + '-day streak 🔥' : ''),
                    next: 'Come back tomorrow to keep it going.',
                    at: Date.now()
                };
            }
            if (isFirstEntry) {
                // Show the payoff right away: jump to Progress and celebrate
                UIModule.activeTab = 'progress';
                Fun.confetti();
                Utils.showSuccess('🎉 First entry logged! Here is your progress - log again tomorrow to build a streak.');
            }
            setTimeout(() => {
                AppController.openCourse(courseId);
            }, 500);
        } catch (error) {
            console.error('Error adding metric:', error);
            resetBtn();
        }
    },

    /**
     * Load an entry into the form for editing
     */
    editMetric: (metricId) => {
        const metric = (UIModule.allMetrics || []).find(m => m.id === metricId);
        if (!metric || metric.userId !== AuthModule.getCurrentUser().uid) return;
        UIModule.editingMetricId = metricId;
        const dateInput = document.getElementById('metricDate');
        if (dateInput._flatpickr) dateInput._flatpickr.setDate(metric.date, false);
        else dateInput.value = metric.date;
        const put = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        put('metricStatus', metric.status);
        put('metricDuration', metric.duration || '');
        put('metricTopic', metric.topic || '');
        put('metricNotes', metric.notes || '');
        const more = document.getElementById('moreDetails'); if (more && (metric.topic || metric.notes)) more.open = true;
        TrackerUI.fillForm(UIModule.currentCourse, metric.values, 'fld_');
        document.getElementById('formTitle').textContent = 'Editing entry ✏️';
        document.getElementById('submitMetric').textContent = 'Save changes';
        document.getElementById('cancelEdit').style.display = 'inline-block';
        UIModule.switchTab('log');
        document.getElementById('logForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    cancelEdit: () => {
        if (UIModule.currentCourseId) AppController.openCourse(UIModule.currentCourseId);
    },

    // ---------- Reactions, filters, timer ----------
    react: async (metricId, emoji) => {
        const result = await MetricsManager.react(metricId, emoji);
        if (result !== undefined) UIModule.refreshHistory();
    },

    applyFilters: () => {
        const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
        UIModule.filters = {
            q: val('fQ'), status: val('fStatus'), topic: val('fTopic'),
            member: val('fMember'), from: val('fFrom'), to: val('fTo')
        };
        UIModule.refreshHistory();
    },

    clearFilters: () => {
        ['fQ', 'fStatus', 'fTopic', 'fMember', 'fFrom', 'fTo'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        AppController.applyFilters();
    },

    /** Fill the log form from the focus timer */
    useTimer: () => {
        const minutes = TimerModule.minutes();
        const dur = document.getElementById('metricDuration');
        const st = document.getElementById('metricStatus');
        if (dur) dur.value = minutes;
        if (st) st.value = 'Done';
        TimerModule.reset();
        document.getElementById('logForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
        Utils.showSuccess('Filled in ' + minutes + ' min - now press Save entry ✅');
    },

    // ---------- Checklist ----------
    addChecklist: async (courseId) => {
        const input = document.getElementById('checklistInput');
        if (await SettingsModule.addChecklistItem(courseId, input.value)) UIModule.refreshChecklist(courseId);
    },
    toggleChecklist: async (courseId, itemId) => {
        await SettingsModule.toggleChecklistItem(courseId, itemId);
        UIModule.refreshChecklist(courseId);
    },
    removeChecklist: async (courseId, itemId) => {
        await SettingsModule.removeChecklistItem(courseId, itemId);
        UIModule.refreshChecklist(courseId);
    },

    // ---------- Profile ----------
    saveProfile: async () => {
        const name = document.getElementById('profileName').value;
        const avatar = document.getElementById('profileAvatar').value;
        if (await ProfileManager.save(name, avatar)) {
            document.getElementById('profileModal').remove();
            if (UIModule.currentCourseId) AppController.openCourse(UIModule.currentCourseId);
            else AppController.showCourses();
        }
    },

    // ---------- Challenge / members ----------
    startChallenge: async (courseId) => {
        const ok = await ShareManager.startChallenge(
            courseId,
            document.getElementById('chTitle').value,
            document.getElementById('chTarget').value,
            document.getElementById('chDays').value
        );
        if (ok) AppController.openCourse(courseId);
    },

    endChallenge: async (courseId) => {
        if (await ShareManager.endChallenge(courseId)) AppController.openCourse(courseId);
    },

    leaveCourse: async (courseId) => {
        if (!confirm('Leave this tracker? Your past entries stay visible to the group.')) return;
        if (await ShareManager.leave(courseId)) AppController.showCourses();
    },

    removeMember: async (courseId, uid) => {
        if (!confirm('Remove this person from the tracker? Their past entries stay in the history.')) return;
        if (await ShareManager.removeMember(courseId, uid)) AppController.openCourse(courseId);
    },

    // ---------- Sharing ----------
    invite: async (courseId) => {
        const input = document.getElementById('inviteEmail');
        const ok = await ShareManager.invite(courseId, input.value);
        if (ok) { UIModule.activeTab = 'together'; await AppController.openCourse(courseId); }
    },

    revokeInvite: async (courseId, email) => {
        if (await ShareManager.revoke(courseId, email)) AppController.openCourse(courseId);
    },

    acceptInvite: async (courseId) => {
        if (await ShareManager.accept(courseId)) AppController.openCourse(courseId);
    },

    declineInvite: async (courseId) => {
        if (await ShareManager.decline(courseId)) AppController.showCourses();
    },

    // ---------- Goals, reminders, export ----------
    saveGoal: async (courseId) => {
        const minutes = document.getElementById('goalMinutes').value;
        if (await SettingsModule.setGoal(courseId, minutes)) {
            Utils.showSuccess(Fun.msg('goal'));
            AppController.openCourse(courseId);
        }
    },

    saveReminder: () => {
        SettingsModule.setReminderTime(document.getElementById('reminderTime').value);
    },

    exportCSV: () => {
        const course = UIModule.currentCourse;
        if (!course) return;
        const emailOf = (uid) => (course.memberEmails && course.memberEmails[uid]) || (uid === course.userId ? 'Tracker owner' : 'Former member');
        const sorted = UIModule.filteredMetrics().sort((a, b) => (a.date > b.date ? 1 : -1));
        const name = course.courseName.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'course';
        Analytics.downloadCSV('learning-' + name + '.csv', Analytics.toCSV(course, sorted, emailOf));
        Utils.showSuccess(Fun.msg('csv'));
    },

    // ---------- Theme toggle + PWA ----------
    mountThemeToggle: () => {
        if (document.getElementById('themeToggle')) return;
        const btn = document.createElement('button');
        btn.id = 'themeToggle';
        btn.className = 'theme-toggle';
        btn.title = 'Toggle dark mode';
        btn.textContent = document.body.classList.contains('dark') ? '☀️' : '🌙';
        btn.onclick = SettingsModule.toggleTheme;
        document.body.appendChild(btn);
    },

    deferredInstall: null,

    setupPWA: () => {
        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            AppController.deferredInstall = e;
            AppController.refreshInstallButton();
        });
        window.addEventListener('appinstalled', () => {
            AppController.deferredInstall = null;
            AppController.refreshInstallButton();
        });
        if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
            navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW registration failed:', err));
        }
    },

    /** iPhone / iPad (iPadOS reports itself as a Mac with touch) */
    isIOS: () => {
        const ua = navigator.userAgent || '';
        return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    },

    isStandalone: () => {
        return window.navigator.standalone === true ||
            (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    },

    refreshInstallButton: () => {
        const btn = document.getElementById('installBtn');
        if (!btn) return;
        // Android/desktop: browser offers a native prompt. iOS: no prompt exists, so we show instructions.
        const canShow = !AppController.isStandalone() &&
            (AppController.deferredInstall || AppController.isIOS());
        btn.style.display = canShow ? 'inline-block' : 'none';
    },

    installApp: async () => {
        const evt = AppController.deferredInstall;
        if (evt) {
            evt.prompt();
            await evt.userChoice;
            AppController.deferredInstall = null;
            AppController.refreshInstallButton();
            return;
        }
        if (AppController.isIOS()) AppController.showIOSInstallHelp();
    },

    showIOSInstallHelp: () => {
        if (document.getElementById('iosInstall')) return;
        const ua = navigator.userAgent || '';
        // On iOS, only Safari (and, from iOS 16.4, other browsers' share menu) can add to Home Screen
        const note = /CriOS|FxiOS|EdgiOS/.test(ua)
            ? '<p class="muted">Tip: if you do not see "Add to Home Screen", open this page in Safari.</p>' : '';
        const overlay = document.createElement('div');
        overlay.id = 'iosInstall';
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal-box">
                <h2>📲 Install on iPhone / iPad</h2>
                <ol class="ios-steps">
                    <li>Tap the <strong>Share</strong> button <span class="ios-share">⬆️</span> (bottom of Safari, or top-right on iPad)</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong> ➕</li>
                    <li>Tap <strong>Add</strong> - done! 🎉</li>
                </ol>
                ${note}
                <p class="muted">Reminders also work on iPhone once the app is added to your Home Screen (iOS 16.4+).</p>
                <button class="btn btn-primary" onclick="document.getElementById('iosInstall').remove()">Got it</button>
            </div>`;
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
    },

    /**
     * Delete metric
     * @param {string} metricId - Metric ID
     */
    deleteMetric: async (metricId) => {
        try {
            await MetricsManager.deleteMetric(metricId);
            setTimeout(() => {
                AppController.openCourse(UIModule.currentCourseId);
            }, 500);
        } catch (error) {
            console.error('Error deleting metric:', error);
        }
    }
};

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', AppController.init);

console.log('✓ App controller loaded');