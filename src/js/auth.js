/**
 * Authentication Module
 * Handles user authentication with Firebase
 */

const AuthModule = {
    currentUser: null,
    resendUntil: 0,

    /** Plain-language message for a Firebase auth error */
    friendly: (error) => {
        const c = error && error.code;
        const map = {
            'auth/invalid-credential': 'Wrong email or password. Please try again.',
            'auth/wrong-password': 'Wrong email or password. Please try again.',
            'auth/user-not-found': 'Wrong email or password. Please try again.',
            'auth/invalid-login-credentials': 'Wrong email or password. Please try again.',
            'auth/email-already-in-use': 'That email already has an account. Tap "Log in" instead.',
            'auth/invalid-email': 'That email address does not look right.',
            'auth/weak-password': 'Please choose a stronger password (8+ characters, letters and numbers).',
            'auth/too-many-requests': 'Too many tries. Please wait a few minutes, then try again.',
            'auth/network-request-failed': 'No internet connection. Please check it and try again.',
            'auth/user-disabled': 'This account has been disabled.'
        };
        return map[c] || (error && error.message) || 'Something went wrong. Please try again.';
    },

    /** Show a message inside the login/sign-up card (stays until the next try) */
    inlineError: (msg) => {
        const el = document.getElementById('authError');
        if (!el) return;
        el.textContent = msg || '';
        el.classList.toggle('show', !!msg);
    },

    /**
     * Initialize authentication listeners
     * @param {function} callback - Callback when auth state changes
     */
    init: (callback) => {
        auth.onAuthStateChanged((user) => {
            AuthModule.currentUser = user;
            if (callback) callback(user);
        });
    },

    /**
     * Sign up new user
     * @param {string} email - User email
     * @param {string} password - User password
     * @returns {Promise} - Firebase auth promise
     */
    signup: async (email, password, confirmPassword) => {
        AuthModule.inlineError('');
        try {
            const cleanEmail = (email || '').trim().toLowerCase();
            if (!Utils.isValidEmail(cleanEmail)) {
                throw new Error('Please enter a valid email');
            }
            const issue = Utils.passwordIssue(password);
            if (issue) {
                throw new Error(issue);
            }
            if (password !== confirmPassword) {
                throw new Error('Passwords do not match');
            }

            const result = await auth.createUserWithEmailAndPassword(cleanEmail, password);

            // Create user profile in Firestore
            await db.collection('users').doc(result.user.uid).set({
                email: cleanEmail,
                createdAt: new Date(),
                updatedAt: new Date()
            });

            // Ask the user to verify their email (required to accept invitations / use study buddies)
            try {
                await result.user.sendEmailVerification();
            } catch (e) {
                console.warn('Could not send verification email:', e.code);
            }

            SettingsModule.write('lt-has-account', '1');
            AuthModule.resendUntil = Date.now() + 60000;
            Utils.showSuccess(Fun.msg('signup') + ' Check your inbox (and spam) to verify your email 📧');
            return result.user;
        } catch (error) {
            const msg = AuthModule.friendly(error);
            AuthModule.inlineError(msg);
            Utils.showError(msg);
            throw error;
        }
    },

    /**
     * Sign in user
     * @param {string} email - User email
     * @param {string} password - User password
     * @returns {Promise} - Firebase auth promise
     */
    signin: async (email, password, remember) => {
        AuthModule.inlineError('');
        try {
            if (!email || !password) {
                throw new Error('Please enter your email and password');
            }
            // "Keep me signed in" off = sign out when the browser tab closes
            try {
                await auth.setPersistence(remember === false
                    ? firebase.auth.Auth.Persistence.SESSION
                    : firebase.auth.Auth.Persistence.LOCAL);
            } catch (e) { /* not supported: keep the default */ }

            const result = await auth.signInWithEmailAndPassword(email.trim().toLowerCase(), password);
            SettingsModule.write('lt-has-account', '1');
            Utils.showSuccess(Fun.msg('login'));
            return result.user;
        } catch (error) {
            const msg = AuthModule.friendly(error);
            AuthModule.inlineError(msg);
            Utils.showError(msg);
            throw error;
        }
    },

    /**
     * Send password reset email
     * @param {string} email - Account email
     */
    resetPassword: async (email) => {
        try {
            const clean = (email || '').trim();
            if (!Utils.isValidEmail(clean)) {
                throw new Error('Please enter a valid email');
            }
            await auth.sendPasswordResetEmail(clean);
            // Same message whether or not the account exists (avoids leaking who has an account)
            Utils.showSuccess('If an account exists for that email, a reset link is on its way 📬 (check spam too)');
            return true;
        } catch (error) {
            const msg = error.code === 'auth/too-many-requests'
                ? 'Too many attempts. Please wait a few minutes and try again.'
                : error.message;
            Utils.showError(msg);
            return false;
        }
    },

    /**
     * Sign out user
     * @returns {Promise} - Firebase auth promise
     */
    logout: async () => {
        try {
            await auth.signOut();
            AuthModule.currentUser = null;
            Utils.showSuccess(Fun.msg('logout'));
        } catch (error) {
            Utils.showError(error.message);
            throw error;
        }
    },

    /** Re-send the verification email */
    resendVerification: async () => {
        const wait = Math.ceil((AuthModule.resendUntil - Date.now()) / 1000);
        if (wait > 0) {
            Utils.showError('Please wait ' + wait + 's before asking for another email.');
            return false;
        }
        try {
            const user = auth.currentUser;
            if (!user) return false;
            // The account may have been verified in another tab/device meanwhile
            await user.reload();
            if (user.emailVerified) {
                await AuthModule.refreshVerification();
                Utils.showSuccess('Your email is already verified ✅');
                return 'verified';
            }
            await user.sendEmailVerification();
            AuthModule.resendUntil = Date.now() + 60000;
            Utils.showSuccess('Verification email sent to ' + user.email + ' 📧 It can take a minute - check spam / promotions too.');
            return true;
        } catch (error) {
            console.warn('Resend verification failed:', error.code);
            Utils.showError(AuthModule.friendly(error) + (error.code ? ' (' + error.code + ')' : ''));
            return false;
        }
    },

    /** Pick up a freshly verified email (refreshes the user and the ID token used by security rules) */
    refreshVerification: async () => {
        const user = auth.currentUser;
        if (!user) return false;
        await user.reload();
        await user.getIdToken(true);
        AuthModule.currentUser = auth.currentUser;
        return auth.currentUser.emailVerified;
    },

    isEmailVerified: () => !!(AuthModule.currentUser && AuthModule.currentUser.emailVerified),

    /**
     * Get current user
     * @returns {Object} - Current user object
     */
    getCurrentUser: () => {
        return AuthModule.currentUser;
    },

    /**
     * Check if user is authenticated
     * @returns {boolean} - Is authenticated
     */
    isAuthenticated: () => {
        return AuthModule.currentUser !== null;
    }
};

console.log('✓ Auth module loaded');