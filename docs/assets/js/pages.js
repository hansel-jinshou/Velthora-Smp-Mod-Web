
const page = document.body.dataset.page;

async function loadBrowse() {
    const load = async () => {
        const query = encodeURIComponent(document.getElementById('query').value || '');
        const mods = await api(`/api/mods?q=${query}`);
        document.getElementById('mods').innerHTML = mods.map(mod => `
            <article class="mod-card">
                <div class="mod-art">✧</div>
                <div class="mod-card-content">
                    <span class="pill">${esc(mod.category)}</span>
                    <h3>${esc(mod.title)}</h3>
                    <p>${esc(mod.description)}</p>
                    <div class="meta">v${esc(mod.version)} · ${esc(mod.creator || 'Unknown creator')} · ${mod.downloads} downloads</div>
                    <p><a class="button button-quiet" href="mod.html?id=${mod.id}">View mod →</a></p>
                </div>
            </article>
        `).join('') || '<p class="muted">No mods found. Be the first to publish one.</p>';
    };

    document.getElementById('search')?.addEventListener('click', () => load().catch(error => status('upload-status', error.message)));
    document.getElementById('query')?.addEventListener('keydown', event => {
        if (event.key === 'Enter') load().catch(error => status('upload-status', error.message));
    });
    document.getElementById('show-upload')?.addEventListener('click', () => {
        document.getElementById('upload-panel').classList.toggle('hidden');
    });
    document.getElementById('mod-form')?.addEventListener('submit', async event => {
        event.preventDefault();
        try {
            await requireUser();
            await api('/api/mods', { method: 'POST', body: new FormData(event.target) });
            status('upload-status', 'Your mod is now listed in Browse.');
            event.target.reset();
            await load();
        } catch (error) {
            status('upload-status', error.message);
        }
    });

    const official = await api('/api/official-release').catch(() =>
        fetch('../latest.json').then(response => response.json()).catch(() => null)
    );

    if (official) {
        document.getElementById('official-release').innerHTML = `
            <span class="eyebrow">OFFICIAL VELTHORA SMP ADDON</span>
            <h2>Kaelthor: The 21 Cursed Relics</h2>
            <p class="muted">Version ${esc(official.version)} · ${esc(official.notes || '')}</p>
            <a class="button button-quiet" href="${official.downloadUrl ? `${API}${official.downloadUrl}` : `../${esc(official.file)}`}">Download official addon</a>
            <a class="text-link" href="updates.html">View release history →</a>
        `;
    }

    await load();
}

async function loadMyMods() {
    await requireUser();
    const user = currentUser();

    const official = await api('/api/official-release').catch(() =>
        fetch('../latest.json').then(response => response.json()).catch(() => null)
    );

    if (official) {
        const version = document.getElementById('official-main-version');
        if (version) version.textContent = `Current official version: ${official.version} · ${official.notes || official.title || ''}`;

        const download = document.getElementById('official-main-download');
        if (download) download.href = official.downloadUrl ? `${API}${official.downloadUrl}` : `../${official.file}`;

        const ownerNote = document.getElementById('official-owner-note');
        if (ownerNote) ownerNote.textContent = user?.xuid === '2535473808293260'
            ? 'Owner controls are available in Admin Sanctum.'
            : 'Official server addon. Publishing new main releases is restricted to the server owner.';

        document.getElementById('owner-admin-link')?.classList.toggle('hidden', user?.xuid !== '2535473808293260');
    }

    const mods = await api('/api/me/mods');

    document.getElementById('my-mods').innerHTML = mods.map(mod => `
        <article class="mod-card">
            <div class="mod-art">✧</div>
            <div class="mod-card-content">
                <span class="pill">${esc(mod.category)}</span>
                <h3>${esc(mod.title)}</h3>
                <p>${esc(mod.description)}</p>
                <div class="meta">v${esc(mod.version)} · ${mod.downloads} downloads</div>
                <a class="button button-quiet" href="mod.html?id=${mod.id}">Manage listing →</a>
            </div>
        </article>
    `).join('') || '<p class="muted">You have not published any mods yet.</p>';
}

async function loadModDetail() {
    const id = new URLSearchParams(location.search).get('id');
    if (!id) throw new Error('No mod selected.');

    const mod = await api(`/api/mods/${encodeURIComponent(id)}`);

    document.getElementById('detail').innerHTML = `
        <span class="pill">${esc(mod.category)}</span>
        <h1>${esc(mod.title)}</h1>
        <p>${esc(mod.description)}</p>
        <p class="meta">Version ${esc(mod.version)} · Creator ${esc(mod.creator || 'Unknown')} · ${mod.downloads} downloads</p>
        <a class="button" href="${API}/api/mods/${mod.id}/file">Download .mcaddon</a>
    `;

    const updates = await api(`/api/mods/${mod.id}/updates`);

    document.getElementById('mod-updates').innerHTML = updates.map(update => `
        <article class="post-card">
            <h3>Version ${esc(update.version)}</h3>
            <p>${esc(update.changelog)}</p>
            <span class="meta">${esc(update.updater || 'Creator')} · ${esc(update.created_at)}</span>
        </article>
    `).join('') || '<p class="muted">No updates published yet.</p>';

    if (currentUser()?.id === mod.creator_id || currentUser()?.role === 'admin') {
        document.getElementById('update-panel')?.classList.remove('hidden');
    }

    document.getElementById('update-form')?.addEventListener('submit', async event => {
        event.preventDefault();
        try {
            await requireUser();
            await api(`/api/mods/${mod.id}/update`, {
                method: 'POST',
                body: new FormData(event.target)
            });
            status('update-status', 'Mod update published.');
            event.target.reset();
            location.reload();
        } catch (error) {
            status('update-status', error.message);
        }
    });
}

async function loadForums() {
    const posts = await api('/api/forums');

    document.getElementById('posts').innerHTML = posts.map(post => `
        <article class="post-card">
            <div class="row-between">
                <span class="pill">${esc(post.category)}</span>
                <span class="meta">${esc(post.username)} · ${esc(post.created_at)}</span>
            </div>
            <h3>${esc(post.title)}</h3>
            <p class="post-body">${esc(post.body)}</p>
            <div class="media-grid">
                ${(post.media || []).map(item => item.type === 'video'
                    ? `<video controls preload="metadata" src="${API}${item.url}"></video>`
                    : `<a href="${API}${item.url}" target="_blank" rel="noopener"><img loading="lazy" src="${API}${item.url}" alt="Forum attachment"></a>`
                ).join('')}
            </div>
            <div class="meta">${post.replies} replies</div>
            <div id="replies-${post.id}"></div>
            <button class="button button-quiet" data-replies="${post.id}">View replies</button>
        </article>
    `).join('') || '<p class="muted">No discussions yet. Start the first one.</p>';

    document.querySelectorAll('[data-replies]').forEach(button => button.addEventListener('click', async () => {
        try {
            const id = button.dataset.replies;
            const container = document.getElementById(`replies-${id}`);
            const replies = await api(`/api/forums/${id}/replies`);

            container.innerHTML = replies.map(reply =>
                `<p class="meta"><b>${esc(reply.username)}</b> · ${esc(reply.body)}</p>`
            ).join('') + `
                <form class="reply-form">
                    <textarea name="body" placeholder="Write a reply" required></textarea>
                    <button class="button button-quiet">Reply</button>
                </form>
            `;

            container.querySelector('form').addEventListener('submit', async event => {
                event.preventDefault();
                try {
                    await requireUser();
                    await api(`/api/forums/${id}/replies`, {
                        method: 'POST',
                        body: JSON.stringify({ body: new FormData(event.target).get('body') })
                    });
                    await loadForums();
                } catch (error) {
                    alert(error.message);
                }
            });
        } catch (error) {
            alert(error.message);
        }
    }));
}

function mediaPreview() {
    const input = document.getElementById('post-media');
    if (!input) return;

    input.addEventListener('change', () => {
        const files = [...input.files].slice(0, 6);
        const preview = document.getElementById('media-preview');
        preview.innerHTML = '';

        for (const file of files) {
            const url = URL.createObjectURL(file);
            const element = file.type.startsWith('video/')
                ? document.createElement('video')
                : document.createElement('img');

            element.src = url;
            if (element.tagName === 'VIDEO') element.controls = true;
            preview.append(element);
        }
    });
}

async function createForumPost() {
    mediaPreview();

    document.getElementById('post-form')?.addEventListener('submit', async event => {
        event.preventDefault();
        try {
            await requireUser();

            const form = new FormData(event.target);
            const media = document.getElementById('post-media').files;
            const data = new FormData();

            data.append('title', form.get('title'));
            data.append('category', form.get('category'));
            data.append('body', form.get('body'));

            [...media].slice(0, 6).forEach(file => data.append('media', file));

            await api('/api/forums', { method: 'POST', body: data });
            status('status', 'Your forum post has been published.');
            event.target.reset();
            document.getElementById('media-preview').innerHTML = '';
        } catch (error) {
            status('status', error.message);
        }
    });
}

async function loadFriends() {
    await requireUser();

    const refresh = async () => {
        const data = await api('/api/friends');

        document.getElementById('incoming').innerHTML = data.incoming.map(friend => `
            <article class="post-card">
                <b>${esc(friend.username)}</b>
                <button class="button button-quiet" data-accept="${friend.id}">Accept</button>
            </article>
        `).join('') || '<p class="muted">No pending requests.</p>';

        document.getElementById('friends-list').innerHTML = data.friends.map(friend => `
            <article class="post-card row-between">
                <b>${esc(friend.username)}</b>
                <a class="text-link" href="chats.html?friend=${encodeURIComponent(friend.username)}">Message →</a>
            </article>
        `).join('') || '<p class="muted">Your friends list is empty.</p>';

        document.querySelectorAll('[data-accept]').forEach(button => button.addEventListener('click', async () => {
            try {
                await api(`/api/friends/${button.dataset.accept}/accept`, { method: 'POST', body: '{}' });
                await refresh();
            } catch (error) {
                status('status', error.message);
            }
        }));
    };

    document.getElementById('friend-form').addEventListener('submit', async event => {
        event.preventDefault();
        try {
            await api('/api/friends/request', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(event.target)))
            });
            status('status', 'Friend request sent.');
            event.target.reset();
            await refresh();
        } catch (error) {
            status('status', error.message);
        }
    });

    await refresh();
}

async function loadChats() {
    await requireUser();

    const me = currentUser();
    let socket;
    let activeType = 'public';
    let activeRoom = 'global';
    const messageBox = document.getElementById('messages');

    const connect = async () => {
        if (socket) socket.close();

        if (activeType === 'public') activeRoom = 'global';

        if (activeType === 'guild') {
            const guild = document.getElementById('guild-name').value.trim();
            if (!guild) {
                status('chat-status', 'Enter your guild name first.');
                return;
            }

            const slug = guild.toLowerCase().replace(/[^a-z0-9_-]/g, '');
            const membership = await api(`/api/guilds/${encodeURIComponent(slug)}/membership`);

            if (!membership.member) {
                status('chat-status', 'Your Bedrock guild membership has not synced to the portal yet.');
                return;
            }

            activeRoom = `guild:${slug}`;
        }

        if (activeType === 'friends') {
            const username = document.getElementById('friend-name').value.trim()
                || new URLSearchParams(location.search).get('friend') || '';

            if (!username) {
                status('chat-status', 'Enter a friend username.');
                return;
            }

            const peer = await api(`/api/users/lookup/${encodeURIComponent(username)}`);
            activeRoom = `dm:${Math.min(peer.id, me.id)}:${Math.max(peer.id, me.id)}`;

            const history = await api(`/api/messages/${peer.id}`);
            messageBox.innerHTML = history.map(message => renderMessage(message, me)).join('');
        } else {
            messageBox.innerHTML = '';
        }

        socket = new WebSocket(`${API.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(token())}`);

        socket.addEventListener('open', () =>
            socket.send(JSON.stringify({ type: 'join', room: activeRoom }))
        );

        socket.addEventListener('message', event => {
            const message = JSON.parse(event.data);
            if (message.type === 'message') {
                messageBox.insertAdjacentHTML('beforeend', renderMessage(message, me));
                messageBox.scrollTop = messageBox.scrollHeight;
            }
        });
    };

    document.querySelectorAll('[data-chat]').forEach(button => button.addEventListener('click', async () => {
        try {
            document.querySelectorAll('[data-chat]').forEach(item =>
                item.classList.toggle('active', item === button)
            );

            activeType = button.dataset.chat;

            document.getElementById('chat-title').textContent = {
                public: 'Public Chat',
                guild: 'Guild Chat',
                friends: 'Friend Chat'
            }[activeType];

            document.getElementById('chat-description').textContent = {
                public: 'Talk with everyone online.',
                guild: 'Talk privately with members of your guild.',
                friends: 'Direct messages with a friend.'
            }[activeType];

            document.getElementById('guild-picker').classList.toggle('hidden', activeType !== 'guild');
            document.getElementById('friend-picker').classList.toggle('hidden', activeType !== 'friends');

            await connect();
        } catch (error) {
            status('chat-status', error.message);
        }
    }));

    document.getElementById('chat-form').addEventListener('submit', event => {
        event.preventDefault();

        const input = document.getElementById('message');

        if (socket?.readyState === WebSocket.OPEN && input.value.trim()) {
            socket.send(JSON.stringify({
                type: 'message',
                room: activeRoom,
                body: input.value.trim()
            }));
            input.value = '';
        }
    });

    await connect();
}

function renderMessage(message, me) {
    const mine = message.user_id === me.id || message.username === me.username;
    return `<div class="bubble ${mine ? 'mine' : ''}"><b>${esc(message.username || 'Player')}</b><p>${esc(message.body)}</p></div>`;
}

async function loadEconomy() {
    await requireUser();

    const [wallet, products] = await Promise.all([
        api('/api/economy/me'),
        api('/api/shop')
    ]);

    document.getElementById('balance').textContent = Number(wallet.balance).toLocaleString();

    document.getElementById('shop').innerHTML = products.map(product => `
        <article class="shop-card">
            <span class="pill">VELTHORA MARKET</span>
            <h3>${esc(product.name)}</h3>
            <p>${esc(product.description)}</p>
            <div class="row-between">
                <b>${product.price.toLocaleString()} coins</b>
                <button class="button button-quiet" data-add="${product.id}">Add to cart</button>
            </div>
        </article>
    `).join('') || '<p class="muted">The market is waiting for products to be configured by an administrator.</p>';

    document.querySelectorAll('[data-add]').forEach(button => button.addEventListener('click', async () => {
        try {
            await api('/api/cart/items', {
                method: 'POST',
                body: JSON.stringify({ productId: Number(button.dataset.add), quantity: 1 })
            });
            status('status', 'Added to your cart.');
        } catch (error) {
            status('status', error.message);
        }
    }));

    document.getElementById('cart').addEventListener('click', async () => {
        try {
            const cart = await api('/api/cart');
            document.getElementById('cart-panel').classList.remove('hidden');

            document.getElementById('cart-items').innerHTML = cart.map(item => `
                <p>
                    ${esc(item.name)} × ${item.quantity} — ${item.price * item.quantity} coins
                    <button class="button button-quiet" data-remove="${item.productId}">Remove</button>
                </p>
            `).join('') || '<p class="muted">Your cart is empty.</p>';

            document.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', async () => {
                try {
                    await api(`/api/cart/items/${button.dataset.remove}`, { method: 'DELETE' });
                    document.getElementById('cart').click();
                } catch (error) {
                    status('status', error.message);
                }
            }));
        } catch (error) {
            status('status', error.message);
        }
    });

    document.getElementById('checkout').addEventListener('click', async () => {
        try {
            const result = await api('/api/cart/checkout', { method: 'POST', body: '{}' });
            status('status', `Order #${result.orderId} placed. Check your Mail for the receipt.`);
            document.getElementById('cart-items').innerHTML = '';
        } catch (error) {
            status('status', error.message);
        }
    });
}

async function loadMail() {
    await requireUser();

    const messages = await api('/api/mail');

    document.getElementById('mail').innerHTML = messages.map(message => `
        <article class="post-card">
            <div class="row-between">
                <h3>${esc(message.subject)}</h3>
                <span class="meta">${esc(message.sender)} · ${esc(message.created_at)}</span>
            </div>
            <p>${esc(message.body)}</p>
            ${message.read_at ? '' : `<button class="button button-quiet" data-read="${message.id}">Mark read</button>`}
        </article>
    `).join('') || '<p class="muted">Your inbox is empty.</p>';

    document.querySelectorAll('[data-read]').forEach(button => button.addEventListener('click', async () => {
        try {
            await api(`/api/mail/${button.dataset.read}/read`, { method: 'POST', body: '{}' });
            await loadMail();
        } catch (error) {
            status('status', error.message);
        }
    }));
}

async function loadLeaderboard() {
    const rows = await api('/api/leaderboard');

    document.getElementById('leaders').innerHTML = rows.map((player, index) => `
        <tr>
            <td>${index + 1}</td>
            <td>${esc(player.username)}</td>
            <td>${player.level}</td>
            <td>${esc(player.rank)}</td>
            <td>${Number(player.xp).toLocaleString()}</td>
            <td>${Number(player.balance).toLocaleString()}</td>
        </tr>
    `).join('') || '<tr><td colspan="6">No player data has synced yet.</td></tr>';
}

async function loadLogin() {
    const apiInput = document.getElementById('api-url');
    const saveButton = document.getElementById('save-api');
    const loginForm = document.getElementById('login-form');

    if (apiInput) apiInput.value = API;

    saveButton?.addEventListener('click', () => {
        const value = apiInput.value.trim().replace(/\/$/, '');

        if (!/^https?:\/\//i.test(value)) {
            status('api-status', 'Enter a valid http:// or https:// API URL.');
            return;
        }

        localStorage.setItem('kaelthor_api', value);
        status('api-status', 'API URL saved. Reloading…');
        location.reload();
    });

    loginForm?.addEventListener('submit', async event => {
        event.preventDefault();

        try {
            const result = await api('/api/auth/login', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(event.target)))
            });

            localStorage.setItem('kaelthor_token', result.token);
            localStorage.setItem('kaelthor_user', JSON.stringify(result.user));
            location.href = 'index.html';
        } catch (error) {
            status('status', error.message);
        }
    });
}

async function loadSettings() {
    await requireUser();

    const apiForm = document.getElementById('api-form');
    apiForm.elements.apiUrl.value = API;

    apiForm.addEventListener('submit', event => {
        event.preventDefault();

        const value = apiForm.elements.apiUrl.value.trim().replace(/\/$/, '');

        if (!/^https?:\/\//i.test(value)) {
            status('api-status', 'Enter a valid http:// or https:// API URL.');
            return;
        }

        localStorage.setItem('kaelthor_api', value);
        status('api-status', 'API URL saved. Reload the portal to use the new backend.');
    });

    document.getElementById('change-form').addEventListener('submit', async event => {
        event.preventDefault();

        try {
            await api('/api/auth/change-password', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(event.target)))
            });

            status('status', 'Password updated.');
            event.target.reset();
        } catch (error) {
            status('status', error.message);
        }
    });
}

async function loadAdmin() {
    await requireUser();

    const user = currentUser();
    const owner = user?.xuid === '2535473808293260';
    const releasePanel = document.getElementById('official-release-panel');

    if (releasePanel && !owner) releasePanel.classList.add('hidden');

    const [data, mods, audit, posts] = await Promise.all([
        api('/api/admin/overview'),
        api('/api/admin/mods'),
        api('/api/admin/audit'),
        api('/api/admin/posts')
    ]);

    document.getElementById('overview').innerHTML = Object.entries(data)
        .filter(([key]) => ['players', 'mods', 'posts', 'orders'].includes(key))
        .map(([key, value]) => `
            <div class="stat-card">
                <span class="meta">${esc(key)}</span>
                <strong>${value}</strong>
            </div>
        `).join('');

    document.getElementById('admin-mods').innerHTML = mods.map(mod => `
        <article class="post-card row-between">
            <div>
                <h3>${esc(mod.title)}</h3>
                <span class="meta">v${esc(mod.version)} · ${esc(mod.creator || 'Unknown')} · ${mod.downloads} downloads</span>
            </div>
            <button class="button button-quiet" data-delete-mod="${mod.id}">Remove</button>
        </article>
    `).join('') || '<p class="muted">No community mods.</p>';

    document.querySelectorAll('[data-delete-mod]').forEach(button => button.addEventListener('click', async () => {
        if (!confirm('Remove this community mod from the catalogue?')) return;

        try {
            await api(`/api/admin/mods/${button.dataset.deleteMod}`, { method: 'DELETE' });
            location.reload();
        } catch (error) {
            status('status', error.message);
        }
    }));

    document.getElementById('admin-audit').innerHTML = audit.slice(0, 30).map(item => `
        <article class="post-card">
            <b>${esc(item.action)}</b>
            <p>${esc(item.detail || '')}</p>
            <span class="meta">${esc(item.created_at)}</span>
        </article>
    `).join('') || '<p class="muted">No admin actions recorded.</p>';

    document.getElementById('admin-posts').innerHTML = posts.map(post => `
        <article class="post-card row-between">
            <div>
                <h3>${esc(post.title)}</h3>
                <p>${esc(post.body).slice(0,180)}</p>
                <span class="meta">${esc(post.username)} · ${esc(post.created_at)}</span>
            </div>
            <button class="button button-quiet" data-delete-post="${post.id}">Remove post</button>
        </article>
    `).join('') || '<p class="muted">No forum posts to moderate.</p>';

    document.querySelectorAll('[data-delete-post]').forEach(button => button.addEventListener('click', async () => {
        if (!confirm('Remove this forum post and its replies?')) return;

        try {
            await api(`/api/admin/posts/${button.dataset.deletePost}`, { method: 'DELETE' });
            location.reload();
        } catch (error) {
            status('status', error.message);
        }
    }));

    const admins = data.admins || [];

    document.getElementById('admin-list').innerHTML = admins.map(item => `
        <article class="post-card row-between">
            <div>
                <b>${esc(item.username)}</b>
                <span class="meta">XUID ${esc(item.xuid || 'not linked')}${String(item.xuid) === '2535473808293260' ? ' · OWNER' : ' · ADMIN'}</span>
            </div>
            ${String(item.xuid) === '2535473808293260'
                ? '<span class="pill">Protected owner</span>'
                : `<button class="button button-quiet" data-revoke-admin="${item.id}">Revoke</button>`}
        </article>
    `).join('');

    document.querySelectorAll('[data-revoke-admin]').forEach(button => button.addEventListener('click', async () => {
        if (!confirm('Revoke this administrator?')) return;

        try {
            await api(`/api/admin/admins/${button.dataset.revokeAdmin}`, { method: 'DELETE' });
            location.reload();
        } catch (error) {
            status('status', error.message);
        }
    }));

    document.getElementById('admin-form').addEventListener('submit', async event => {
        event.preventDefault();

        try {
            await api('/api/admin/admins', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(event.target)))
            });

            status('status', 'Admin granted.');
            event.target.reset();
            location.reload();
        } catch (error) {
            status('status', error.message);
        }
    });

    document.getElementById('product-form').addEventListener('submit', async event => {
        event.preventDefault();

        try {
            await api('/api/admin/products', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(event.target)))
            });

            status('product-status', 'Product added to the market.');
            event.target.reset();
        } catch (error) {
            status('product-status', error.message);
        }
    });

    document.getElementById('announce-form').addEventListener('submit', async event => {
        event.preventDefault();

        try {
            await api('/api/announcements', {
                method: 'POST',
                body: JSON.stringify(Object.fromEntries(new FormData(event.target)))
            });

            status('announce-status', 'Announcement published.');
            event.target.reset();
        } catch (error) {
            status('announce-status', error.message);
        }
    });

    document.getElementById('official-release-form')?.addEventListener('submit', async event => {
        event.preventDefault();

        if (!owner) return status('official-release-status', 'Only the owner can publish the main addon.');

        try {
            const form = new FormData(event.target);
            const result = await api('/api/admin/official-release', {
                method: 'POST',
                body: form
            });

            status('official-release-status', `Published Velthora SMP main addon ${result.version}. The official download and release history are updated.`);
            event.target.reset();
        } catch (error) {
            status('official-release-status', error.message);
        }
    });
}

async function loadAnnouncements() {
    const items = await api('/api/announcements');

    document.getElementById('announcements').innerHTML = items.map(item => `
        <article class="post-card">
            <h3>${esc(item.title)}</h3>
            <p>${esc(item.body)}</p>
            <span class="meta">${esc(item.admin)} · ${esc(item.created_at)}</span>
        </article>
    `).join('') || '<p class="muted">No announcements have been posted.</p>';
}

async function loadUpdates() {
    const staticPayload = await fetch('../releases.json')
        .then(response => response.json())
        .catch(() => ({ releases: [] }));

    const staticReleases = Array.isArray(staticPayload)
        ? staticPayload
        : (staticPayload.releases || []);

    const livePayload = await api('/api/official-releases')
        .catch(() => ({ releases: [] }));

    const liveReleases = Array.isArray(livePayload)
        ? livePayload
        : (livePayload.releases || []);

    const byVersion = new Map();

    [...staticReleases, ...liveReleases].forEach(release =>
        byVersion.set(String(release.v || release.version), release)
    );

    const releases = [...byVersion.values()].sort((a, b) =>
        String(b.v || b.version).localeCompare(
            String(a.v || a.version),
            undefined,
            { numeric: true }
        )
    );

    document.getElementById('releases').innerHTML = releases.map(release => `
        <article class="post-card">
            <h3>Kaelthor ${esc(release.v || release.version)}</h3>
            <p>${esc(release.title || release.summary || 'Release notes available in the download archive.')}</p>
            <span class="meta">${esc(release.date || release.created_at || '')}</span>
            ${release.changelogUrl
                ? `<p><a class="text-link" href="${API}${release.changelogUrl}">Read full changelog →</a></p>`
                : release.file
                    ? `<p><a class="text-link" href="../assets/releases/${encodeURIComponent(release.file)}">Read full changelog →</a></p>`
                    : ''}
        </article>
    `).join('') || '<p class="muted">Release history is unavailable in this preview.</p>';
}

function loadImport() {
    const input = document.getElementById('local-mod');
    const open = document.getElementById('open-minecraft');
    let selected = null;

    input.addEventListener('change', () => {
        selected = input.files[0] || null;
        const valid = selected && /\.(mcaddon|mcpack)$/i.test(selected.name);

        open.disabled = !valid;

        status('import-details', valid
            ? `${selected.name} · ${(selected.size / 1024 / 1024).toFixed(2)} MB selected.`
            : 'Choose a .mcaddon or .mcpack file.');
    });

    open.addEventListener('click', () => {
        if (!selected) return;

        const url = URL.createObjectURL(selected);
        const anchor = document.createElement('a');

        anchor.href = url;
        anchor.download = selected.name;
        anchor.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);

        status('import-details', 'File prepared. Open the downloaded addon with Minecraft to import it.');
    });
}

async function loadSearch() {
    await requireUser();

    const run = async () => {
        const query = document.getElementById('search-all').value.trim();
        const results = await api(`/api/search?q=${encodeURIComponent(query)}`);

        document.getElementById('results').innerHTML = [
            ...results.mods.map(mod => `
                <article class="post-card">
                    <span class="pill">MOD</span>
                    <h3>${esc(mod.title)}</h3>
                    <p>${esc(mod.description)}</p>
                    <a class="text-link" href="mod.html?id=${mod.id}">Open mod →</a>
                </article>
            `),
            ...results.players.map(player => `
                <article class="post-card">
                    <span class="pill">PLAYER</span>
                    <h3>${esc(player.username)}</h3>
                    <p>Level ${player.level} · Rank ${esc(player.rank)}</p>
                    <a class="text-link" href="friends.html">Add friend →</a>
                </article>
            `),
            ...results.posts.map(post => `
                <article class="post-card">
                    <span class="pill">FORUM</span>
                    <h3>${esc(post.title)}</h3>
                    <p>${esc(post.body)}</p>
                    <a class="text-link" href="forums.html">Open forums →</a>
                </article>
            `)
        ].join('') || '<p class="muted">No results found.</p>';
    };

    document.getElementById('search-button').addEventListener('click', () =>
        run().catch(error => status('results', error.message))
    );

    document.getElementById('search-all').addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            run().catch(error => status('results', error.message));
        }
    });
}

async function loadServer() {
    document.getElementById('copy').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText('velthora-smp.hostserv.xyz:24819');
            status('status', 'Server address and port copied.');
        } catch (error) {
            status('status', 'Clipboard access is unavailable in this browser.');
        }
    });
}

const loaders = {
    browse: loadBrowse,
    'my-mods': loadMyMods,
    mod: loadModDetail,
    forums: loadForums,
    publish: createForumPost,
    friends: loadFriends,
    chats: loadChats,
    economy: loadEconomy,
    mail: loadMail,
    leaderboard: loadLeaderboard,
    login: loadLogin,
    settings: loadSettings,
    admin: loadAdmin,
    announcements: loadAnnouncements,
    updates: loadUpdates,
    import: loadImport,
    search: loadSearch,
    server: loadServer
};

if (loaders[page]) {
    loaders[page]().catch(error => {
        console.error(error);

        const target = document.querySelector('.content-wrap');

        if (target) {
            const notice = document.createElement('p');
            notice.className = 'status';
            notice.textContent = error.message;
            target.prepend(notice);
        }
    });
}
