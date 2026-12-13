/* Kaelthor portal API configuration. Set this to your deployed backend URL. */
const API = localStorage.getItem('kaelthor_api') || 'https://velthora-smp-web.onrender.com';

const token = () => localStorage.getItem('kaelthor_token') || '';

async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };

    if (token()) {
        headers.Authorization = `Bearer ${token()}`;
    }

    if (options.body && !(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${API}${path}`, {
        ...options,
        headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
    }

    return data;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[char]));

function status(id, message) {
    const element = document.getElementById(id);
    if (element) element.textContent = message;
}

async function requireUser() {
    if (!token()) {
        location.href = document.body.dataset.rootPage === 'true' ? 'pages/login.html' : 'login.html';
        throw new Error('Please sign in first.');
    }
}

function currentUser() {
    try {
        return JSON.parse(localStorage.getItem('kaelthor_user') || 'null');
    } catch {
        return null;
    }
}

function mountShell() {
    const navigation = [
        ['Overview', 'index.html', '⌂'],
        ['Browse Mods', 'browse.html', '✧'],
        ['My Mods', 'my-mods.html', '▣'],
        ['Import Mods', 'import.html', '⇧'],
        ['Forums', 'forums.html', '⌘'],
        ['Create Post', 'publish.html', '＋'],
        ['Chats', 'chats.html', '◎'],
        ['Friends', 'friends.html', '♧'],
        ['Economy', 'economy.html', '◈'],
        ['Mail', 'mail.html', '✉'],
        ['Trading', 'trading.html', '⇄'],
        ['Announcements', 'announcements.html', '⚑'],
        ['Leaderboards', 'leaderboard.html', '♛'],
        ['Update History', 'updates.html', '◷'],
        ['My Server', 'server.html', '⌖']
    ];

    const currentPage = location.pathname.split('/').pop();
    const rootPage = document.body.dataset.rootPage === 'true';
    const nav = document.getElementById('side-nav');
    const account = document.getElementById('account-state');
    const user = currentUser();

    if (nav) {
        nav.innerHTML = navigation.map(([label, href, icon]) => `
            <a class="nav-link ${currentPage === href ? 'active' : ''}" href="${rootPage ? `pages/${href}` : href}">
                <span class="nav-icon">${icon}</span>
                <span>${label}</span>
            </a>
        `).join('') + (user?.role === 'admin' ? `
            <a class="nav-link ${currentPage === 'admin.html' ? 'active' : ''}" href="${rootPage ? 'pages/admin.html' : 'admin.html'}">
                <span class="nav-icon">⚒</span><span>Admin Sanctum</span>
            </a>
        ` : '');
    }

    if (account) {
        account.innerHTML = user ? `
            <div class="account-chip">
                <span class="account-avatar">${esc(user.username?.slice(0, 1).toUpperCase() || 'P')}</span>
                <span><b>${esc(user.username)}</b><small>${esc(user.role || 'Player')}</small></span>
                <button id="logout" class="icon-button" aria-label="Sign out">↗</button>
            </div>
        ` : `<a class="button button-quiet" href="${rootPage ? 'pages/login.html' : 'login.html'}">Sign in</a>`;
    }

    document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
        document.body.classList.toggle('sidebar-collapsed');
    });
    document.getElementById('nav-toggle')?.addEventListener('click', () => {
        document.body.classList.toggle('nav-open');
    });
    document.getElementById('sidebar-scrim')?.addEventListener('click', () => {
        document.body.classList.remove('nav-open');
    });
    document.getElementById('logout')?.addEventListener('click', () => {
        localStorage.removeItem('kaelthor_token');
        localStorage.removeItem('kaelthor_user');
        location.href = 'index.html';
    });
}

mountShell();
