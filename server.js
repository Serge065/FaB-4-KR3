const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const webpush = require('web-push');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');

const vapidKeys = {
    publicKey: 'BL51kT_RaqK6MviHeRvrZtiiamw74FH8w516zKqIGMDzScfPJzM1Awo9asgSg6IJutGFGP-Lt7NUphfT68OWa_I',
    privateKey: 'zXgNb0Bxe8Z5xuFeoij9IZchmjpiDNbo1suAw6zCtSA'
};

webpush.setVapidDetails(
    'mailto:test@test.com',
    vapidKeys.publicKey,
    vapidKeys.privateKey
);

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, './')));

const subscriptions = new Map();
const reminders = new Map();

const server = http.createServer(app);
const io = socketIo(server);

function scheduleReminder(id, text, reminderTime) {
    const delay = reminderTime - Date.now();
    if (!delay || delay < 1000) return;

    if (reminders.has(id)) {
        clearTimeout(reminders.get(id).timeoutId);
    }

    const timeoutId = setTimeout(async () => {
        const payload = JSON.stringify({
            title: 'Напоминание',
            body: text,
            reminderId: id
        });

        const failed = [];
        for (const [endpoint, sub] of subscriptions.entries()) {
            try {
                await webpush.sendNotification(sub, payload);
            } catch (err) {
                if (err.statusCode === 410 || err.statusCode === 404) {
                    failed.push(endpoint);
                }
            }
        }
        failed.forEach(ep => subscriptions.delete(ep));

        reminders.delete(id);
    }, delay);

    reminders.set(id, { timeoutId, text, reminderTime });
}

io.on('connection', (socket) => {
    socket.on('newReminder', (reminder) => {
        const id = Number(reminder.id);
        const text = String(reminder.text || '');
        const reminderTime = Number(reminder.reminderTime);

        if (!id || !text || !reminderTime) return;

        scheduleReminder(id, text, reminderTime);
    });
});

app.post('/subscribe', (req, res) => {
    const sub = req.body;
    if (!sub || !sub.endpoint) return res.status(400).json({});

    subscriptions.set(sub.endpoint, sub);
    res.status(201).json({});
});

app.post('/unsubscribe', (req, res) => {
    const { endpoint } = req.body;
    if (endpoint) subscriptions.delete(endpoint);
    res.status(200).json({});
});

app.post('/snooze', (req, res) => {
    const reminderId = parseInt(req.query.reminderId, 10);
    if (!reminderId || !reminders.has(reminderId)) {
        return res.status(404).json({});
    }

    const reminder = reminders.get(reminderId);
    const newTime = Date.now() + 5 * 60 * 1000;
    scheduleReminder(reminderId, reminder.text, newTime);

    res.status(200).json({});
});

const PORT = 3001;
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});