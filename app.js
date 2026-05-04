const contentDiv = document.getElementById('app-content');
const homeBtn = document.getElementById('home-btn');
const aboutBtn = document.getElementById('about-btn');
const statusIndicator = document.getElementById('status-indicator');

let socket;
let socketReady = false;
const pendingReminders = [];

function initSocket() {
    if (socket) return;
    socket = io();
    socket.on('connect', () => {
        socketReady = true;
        while (pendingReminders.length > 0) {
            socket.emit('newReminder', pendingReminders.shift());
        }
    });
    socket.on('disconnect', () => {
        socketReady = false;
    });
}

function emitReminder(data) {
    if (socketReady) {
        socket.emit('newReminder', data);
    } else {
        pendingReminders.push(data);
        if (!socket) initSocket();
    }
}

function setActiveButton(activeId) {
    [homeBtn, aboutBtn].forEach(btn => btn.classList.remove('active'));
    document.getElementById(activeId).classList.add('active');
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');
    const rawData = window.atob(base64);
    return Uint8Array.from([...rawData].map(char => char.charCodeAt(0)));
}

async function subscribeToPush() {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
        subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array('BL51kT_RaqK6MviHeRvrZtiiamw74FH8w516zKqIGMDzScfPJzM1Awo9asgSg6IJutGFGP-Lt7NUphfT68OWa_I')
        });
    }

    const res = await fetch('/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription)
    });

    return res.ok;
}

async function unsubscribeFromPush() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();

    if (subscription) {
        await fetch('/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: subscription.endpoint })
        });
        await subscription.unsubscribe();
    }
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.cssText = `
        padding: 12px 20px;
        border-radius: 10px;
        font-size: 14px;
        font-family: system-ui, -apple-system, sans-serif;
        color: #fff;
        background: ${type === 'success' ? '#4caf50' : '#2196f3'};
        opacity: 0;
        transform: translateY(12px);
        transition: opacity 0.25s ease, transform 0.25s ease;
        pointer-events: none;
        white-space: nowrap;
        box-shadow: 0 4px 16px rgba(0,0,0,0.4);
    `;
    container.appendChild(toast);

    requestAnimationFrame(() => {
        toast.style.opacity = '1';
        toast.style.transform = 'translateY(0)';
    });

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(12px)';
        toast.addEventListener('transitionend', () => toast.remove());
    }, 3000);
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'reminder') {
            showToast('Напоминание: ' + event.data.body, 'info');
        }
    });
}

async function loadContent(page) {
    try {
        const response = await fetch(`/content/${page}.html`);
        const html = await response.text();
        contentDiv.innerHTML = html;
        if (page === 'home') initNotes();
    } catch {
        contentDiv.innerHTML = '<p>Ошибка загрузки</p>';
    }
}

homeBtn.addEventListener('click', () => {
    setActiveButton('home-btn');
    loadContent('home');
});

aboutBtn.addEventListener('click', () => {
    setActiveButton('about-btn');
    loadContent('about');
});

loadContent('home');

function initNotes() {
    const addBtn = document.getElementById('add-btn');
    const reminderText = document.getElementById('reminder-text');
    const reminderTime = document.getElementById('reminder-time');
    const list = document.getElementById('notes-list');
    const enableBtn = document.getElementById('enable-push');
    const disableBtn = document.getElementById('disable-push');

    function loadNotes() {
        const notes = JSON.parse(localStorage.getItem('notes') || '[]');

        if (notes.length === 0) {
            list.innerHTML = '<div class="empty-state">Заметок пока нет</div>';
            return;
        }

        list.innerHTML = notes.map(note => {
            let reminderInfo = '';
            if (note.reminder) {
                const date = new Date(note.reminder);
                reminderInfo = `<div class="time">${date.toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>`;
            }
            return `
                <li class="note">
                    <div class="note-text">${note.text}</div>
                    ${reminderInfo}
                    <button class="del" data-id="${note.id}" aria-label="Удалить">x</button>
                </li>
            `;
        }).join('');

        list.querySelectorAll('.del').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = Number(btn.dataset.id);
                let notes = JSON.parse(localStorage.getItem('notes') || '[]');
                notes = notes.filter(n => n.id !== id);
                localStorage.setItem('notes', JSON.stringify(notes));
                loadNotes();
            });
        });
    }

    function addNote(text, reminderTimestamp) {
        const notes = JSON.parse(localStorage.getItem('notes') || '[]');
        const newNote = { id: Date.now(), text, reminder: reminderTimestamp };
        notes.unshift(newNote);
        localStorage.setItem('notes', JSON.stringify(notes));
        loadNotes();

        if (reminderTimestamp) {
            emitReminder({
                id: newNote.id,
                text,
                reminderTime: Number(reminderTimestamp)
            });
        }

        showToast('Заметка добавлена');
    }

    addBtn.addEventListener('click', () => {
        const text = reminderText.value.trim();
        const datetime = reminderTime.value;

        if (!text || !datetime) {
            if (!text) reminderText.focus();
            else reminderTime.focus();
            return;
        }

        const timestamp = new Date(datetime).getTime();
        if (timestamp <= Date.now() + 1000) {
            reminderTime.focus();
            return;
        }

        addNote(text, timestamp);
        reminderText.value = '';
        reminderTime.value = '';
        reminderText.focus();
    });

    reminderText.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') reminderTime.focus();
    });

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').then(async (reg) => {
            await navigator.serviceWorker.ready;

            const subscription = await reg.pushManager.getSubscription();
            if (subscription) {
                enableBtn.style.display = 'none';
                disableBtn.style.display = '';
            } else {
                enableBtn.style.display = '';
                disableBtn.style.display = 'none';
            }

            enableBtn.addEventListener('click', async () => {
                const permission = await Notification.requestPermission();
                if (permission !== 'granted') return;

                const ok = await subscribeToPush();
                if (ok) {
                    enableBtn.style.display = 'none';
                    disableBtn.style.display = '';
                }
            });

            disableBtn.addEventListener('click', async () => {
                await unsubscribeFromPush();
                disableBtn.style.display = 'none';
                enableBtn.style.display = '';
            });
        });
    } else {
        enableBtn.style.display = 'none';
    }

    loadNotes();
}