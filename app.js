const contentDiv = document.getElementById('app-content');
const homeBtn = document.getElementById('home-btn');
const aboutBtn = document.getElementById('about-btn');
const socket = io('http://localhost:3001');

function setActiveButton(activeId) {
    [homeBtn, aboutBtn].forEach(btn => btn.classList.remove('active'));
    document.getElementById(activeId).classList.add('active');
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
        .replace(/\-/g, '+')
        .replace(/_/g, '/');

    const rawData = window.atob(base64);
    return Uint8Array.from([...rawData].map(char => char.charCodeAt(0)));
}

async function subscribeToPush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;

    try {
        const registration = await navigator.serviceWorker.ready;

        const subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array('ВАШ_VAPID_KEY')
        });

        await fetch('http://localhost:3001/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(subscription)
        });

        console.log('Push подписка отправлена');
    } catch (err) {
        console.error('Ошибка push:', err);
    }
}

async function unsubscribeFromPush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;

    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();

    if (subscription) {
        await fetch('http://localhost:3001/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: subscription.endpoint })
        });

        await subscription.unsubscribe();
        console.log('Отписка выполнена');
    }
}

async function loadContent(page) {
    try {
        const response = await fetch(`/content/${page}.html`);
        const html = await response.text();
        contentDiv.innerHTML = html;

        if (page === 'home') {
            initNotes();
        }
    } catch (err) {
        contentDiv.innerHTML = `<p class="is-center text-error">Ошибка загрузки страницы</p>`;
        console.error(err);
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
    const form = document.getElementById('note-form');
    const input = document.getElementById('note-input');

    const reminderForm = document.getElementById('reminder-form');
    const reminderText = document.getElementById('reminder-text');
    const reminderTime = document.getElementById('reminder-time');

    const list = document.getElementById('notes-list');

    function loadNotes() {
        const notes = JSON.parse(localStorage.getItem('notes') || '[]');

        list.innerHTML = notes.map(note => {
            let reminderInfo = '';

            if (note.reminder) {
                const date = new Date(note.reminder);
                reminderInfo = `<br><small>⏰ ${date.toLocaleString()}</small>`;
            }

            return `
                <li class="card" style="margin-bottom: 0.5rem; padding:0.5rem;">
                    ${note.text}
                    ${reminderInfo}
                </li>
            `;
        }).join('');
    }

    function addNote(text, reminderTimestamp = null) {
        const notes = JSON.parse(localStorage.getItem('notes') || '[]');

        const newNote = {
            id: Date.now(),
            text,
            reminder: reminderTimestamp
        };

        notes.push(newNote);
        localStorage.setItem('notes', JSON.stringify(notes));

        loadNotes();

        if (reminderTimestamp) {
            socket.emit('newReminder', {
                id: newNote.id,
                text,
                reminderTime: reminderTimestamp
            });
        } else {
            socket.emit('newTask', {
                text,
                timestamp: Date.now()
            });
        }
    }


    form.addEventListener('submit', (e) => {
        e.preventDefault();

        const text = input.value.trim();
        if (!text) return;

        addNote(text);
        input.value = '';
    });

    reminderForm.addEventListener('submit', (e) => {
        e.preventDefault();

        const text = reminderText.value.trim();
        const datetime = reminderTime.value;

        if (!text || !datetime) return;

        const timestamp = new Date(datetime).getTime();

        if (timestamp <= Date.now()) {
            alert('Дата должна быть в будущем');
            return;
        }

        addNote(text, timestamp);

        reminderText.value = '';
        reminderTime.value = '';
    });


    socket.off('taskAdded')
    socket.on('taskAdded', (task) => {
        const notification = document.createElement('div');
        notification.textContent = `Новая задача: ${task.text}`;

        notification.style.cssText = `
            position: fixed;
            top: 10px;
            right: 10px;
            background: #4285f4;
            color: white;
            padding: 1rem;
            border-radius: 5px;
            z-index: 1000;
        `;

        document.body.appendChild(notification);
        setTimeout(() => notification.remove(), 3000);
    });


    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js')
            .then(async (reg) => {
                console.log('SW registered');

                const enableBtn = document.getElementById('enable-push');
                const disableBtn = document.getElementById('disable-push');

                if (!enableBtn || !disableBtn) return;

                const subscription = await reg.pushManager.getSubscription();

                if (subscription) {
                    enableBtn.style.display = 'none';
                    disableBtn.style.display = 'inline-block';
                }

                enableBtn.addEventListener('click', async () => {
                    if (Notification.permission === 'denied') {
                        alert('Разреши уведомления в браузере');
                        return;
                    }

                    if (Notification.permission === 'default') {
                        const permission = await Notification.requestPermission();
                        if (permission !== 'granted') return;
                    }

                    await subscribeToPush();

                    enableBtn.style.display = 'none';
                    disableBtn.style.display = 'inline-block';
                });

                disableBtn.addEventListener('click', async () => {
                    await unsubscribeFromPush();

                    disableBtn.style.display = 'none';
                    enableBtn.style.display = 'inline-block';
                });
            })
            .catch(err => console.log('SW error:', err));
    }

    loadNotes();
}