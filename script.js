(() => {
    'use strict';
    document.getElementById('login').addEventListener('submit', e => e.preventDefault());
    try {

        // Підключення до хмарної платформи Supabase
        const SUPABASE_URL = 'https://snrgwzgbltukonavukbn.supabase.co';
        const KEY = 'sb_publishable_hZ202FbOkQa9Qzqt0-Kcow_difaNYgw';
        const $ = id => document.getElementById(id);
        const showStatus = message => $('status').textContent = message;
        if (KEY === 'PASTE_PUBLISHABLE_KEY_HERE') {
            showStatus('Вставте Publishable key у файл script.js.');
        }
        else {
            if (!window.supabase?.createClient) {
                showStatus('Не вдалося завантажити бібліотеку Supabase. Перевірте доступ до cdn.jsdelivr.net.');
                return;
            }
            const db = window.supabase.createClient(SUPABASE_URL, KEY);

            // Стан застосунку
            let editing = null;
            let activeUser = null;
            let view = 'all';
            let cachedNotes = [];
            let audio, soundEnabled = localStorage.getItem('nullnotes.sound') !== 'off';

            // Звукові сповіщення
            function sound(kind) {
                if (!soundEnabled || !audio || audio.state !== 'running')
                    return;
                if (kind === 'reminder') {
                    const start = audio.currentTime + 0.05;
                    const master = audio.createGain();
                    master.gain.value = 0.15;
                    master.connect(audio.destination);
                    const melody = [
                        [0.00, 392.00],
                        [0.75, 493.88],
                        [1.50, 587.33],
                        [2.50, 493.88],
                        [3.25, 440.00],
                        [4.00, 493.88],
                        [4.75, 392.00]
                    ];
                    const sources = [];
                    for (const [offset, frequency] of melody) {
                        const t = start + offset;
                        for (const [ratio, volume] of [
                            [1, 0.65],
                            [2, 0.08],
                            [3, 0.015]
                        ]) {
                            const osc = audio.createOscillator();
                            const gain = audio.createGain();
                            osc.type = 'sine';
                            osc.frequency.value = frequency * ratio;
                            gain.gain.setValueAtTime(0.0001, t);
                            gain.gain.exponentialRampToValueAtTime(volume, t + 0.12);
                            gain.gain.exponentialRampToValueAtTime(volume * 0.35, t + 0.55);
                            gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
                            osc.connect(gain);
                            gain.connect(master);
                            osc.start(t);
                            osc.stop(t + 1.75);
                            sources.push(osc);
                        }
                    }
                    return () => {
                        const now = audio.currentTime;
                        master.gain.cancelScheduledValues(now);
                        master.gain.setTargetAtTime(0, now, 0.025);
                        sources.forEach(osc => {
                            try {
                                osc.stop(now + 0.15);
                            }
                            catch {
                            }
                        });
                    };
                }
                const tones = kind === 'save'
                    ? [523.25, 659.25]
                    : [659.25];
                tones.forEach((f, i) => {
                    const t = audio.currentTime + i * 0.16;
                    const o = audio.createOscillator();
                    const g = audio.createGain();
                    o.type = 'sine';
                    o.frequency.value = f;
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.exponentialRampToValueAtTime(0.025, t + 0.025);
                    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
                    o.connect(g);
                    g.connect(audio.destination);
                    o.start(t);
                    o.stop(t + 0.7);
                });
            }
            function unlockAudio() {
                if (!soundEnabled)
                    return;
                try {
                    const C = window.AudioContext || window.webkitAudioContext;
                    if (!C)
                        return;
                    audio ||= new C();
                    if (audio.state === 'suspended')
                        audio.resume().catch(() => {
                        });
                }
                catch {
                }
            }
            document.addEventListener('pointerdown', unlockAudio);
            document.addEventListener('keydown', unlockAudio);
            function soundLabel() {
                $('soundToggle').textContent = soundEnabled ? 'Звук: увімкнено' : 'Звук: вимкнено';
                $('soundToggle').setAttribute('aria-pressed', String(soundEnabled));
            }
            soundLabel();
            $('soundToggle').onclick = () => {
                soundEnabled = !soundEnabled;
                localStorage.setItem('nullnotes.sound', soundEnabled ? 'on' : 'off');
                soundLabel();
                if (soundEnabled) {
                    unlockAudio();
                    if (audio)
                        audio.resume().then(() => sound('save')).catch(() => {
                        });
                }
            };

            // Налаштування та перевірка нагадувань
            function reminderField() {
                const on = $('reminderEnabled').checked;
                $('reminderField').hidden = !on;
                $('reminderAt').required = on;
            }
            $('reminderEnabled').onchange = reminderField;
            function localDate(value) {
                const d = new Date(value);
                return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
            }
            let checking = false;
            async function checkReminders() {
                if (!activeUser || checking)
                    return;
                checking = true;
                const user = activeUser;
                try {
                    const { data, error } = await db.from('notes').select('id,title,reminder_at').not('reminder_at', 'is', null).is('reminder_fired_at', null).lte('reminder_at', new Date().toISOString());
                    if (error || user !== activeUser)
                        return;
                    for (const n of data) {
                        if (user !== activeUser)
                            break;
                        const { data: claimed, error: err } = await db.from('notes').update({
                            reminder_fired_at: new Date().toISOString()
                        }).eq('id', n.id).eq('reminder_at', n.reminder_at).is('reminder_fired_at', null).select('id');
                        if (err || !claimed?.length || user !== activeUser)
                            continue;
                        const box = document.createElement('div');
                        box.className = 'reminder-alert';
                        const heading = document.createElement('strong');
                        heading.textContent = '🔔 Нагадування';
                        const text = document.createElement('p');
                        text.textContent = n.title;
                        const close = document.createElement('button');
                        close.textContent = 'Закрити';
                        close.onclick = () => box.remove();
                        box.append(heading, text, close);
                        $('reminderAlerts').append(box);
                        sound('reminder');
                    }
                }
                catch (e) {
                    console.warn(e);
                }
                finally {
                    checking = false;
                }
            }
            setInterval(checkReminders, 10000);
            document.addEventListener('visibilitychange', () => {
                if (!document.hidden)
                    checkReminders();
            });

            // Безпечне відображення форматованого тексту
            function renderFormatted(target, source) {
                target.replaceChildren();
                function inline(parent, text) {
                    const pattern = /(\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|__([^\n]+?)__|~~([^\n]+?)~~)/g;
                    let pos = 0;
                    for (const m of text.matchAll(pattern)) {
                        parent.append(document.createTextNode(text.slice(pos, m.index)));
                        const el = document.createElement(m[2] !== undefined ? 'strong' : m[3] !== undefined ? 'em' : m[4] !== undefined ? 'u' : 's');
                        el.textContent = m[2] ?? m[3] ?? m[4] ?? m[5];
                        parent.append(el);
                        pos = m.index + m[0].length;
                    }
                    parent.append(document.createTextNode(text.slice(pos)));
                }
                let list = null;
                for (const line of String(source ?? '').split('\n')) {
                    const bullet = line.match(/^\s*([-*]|\d+\.)\s+(.+)$/);
                    if (bullet) {
                        const tag = /\d/.test(bullet[1]) ? 'ol' : 'ul';
                        if (!list || list.localName !== tag) {
                            list = document.createElement(tag);
                            target.append(list);
                        }
                        const li = document.createElement('li');
                        inline(li, bullet[2]);
                        list.append(li);
                        continue;
                    }
                    list = null;
                    const heading = line.match(/^#{1,2}\s+(.+)$/);
                    const el = document.createElement(heading ? 'h4' : 'div');
                    if (!line)
                        el.append(document.createElement('br'));
                    else
                        inline(el, heading ? heading[1] : line);
                    target.append(el);
                }
            }

            // Редактор та попередній перегляд
            const editor = $('content');
            function refreshPreview() {
                renderFormatted($('notePreview'), editor.value);
            }
            editor.addEventListener('input', refreshPreview);
            document.querySelectorAll('[data-format]').forEach(button => {
                button.addEventListener('mousedown', e => e.preventDefault());
                button.addEventListener('click', () => {
                    const start = editor.selectionStart, end = editor.selectionEnd, selected = editor.value.slice(start, end), kind = button.dataset.format;
                    const marks = {
                        bold: '**', italic: '*', underline: '__', strike: '~~'
                    };
                    if (marks[kind]) {
                        const mark = marks[kind];
                        editor.setRangeText(mark + selected + mark, start, end, 'end');
                        editor.setSelectionRange(start + mark.length, start + mark.length + selected.length);
                    }
                    else {
                        const from = editor.value.lastIndexOf('\n', start - 1) + 1;
                        const next = editor.value.indexOf('\n', end);
                        const to = next < 0 ? editor.value.length : next;
                        const lines = editor.value.slice(from, to).split('\n');
                        const replacement = lines.map((line, i) => (kind === 'heading' ? '## ' : kind === 'list' ? '- ' : (i + 1) + '. ') + line).join('\n');
                        editor.setRangeText(replacement, from, to, 'end');
                    }
                    editor.focus();
                    refreshPreview();
                });
            });

            // Навігація між розділами
            function setView(next) {
                view = next;
                const all = view === 'all';
                $('noteForm').hidden = !all;
                document.querySelector('.columns').classList.toggle('cards-view', !all);
                $('viewTitle').textContent = all ? 'Створення нотаток' : view === 'recent' ? 'Усі нотатки' : 'Важливі нотатки';
                $('viewDescription').textContent = all ? 'Місце для ваших думок та ідей.' : view === 'recent' ? 'Усі створені нотатки, від найновіших до найстаріших.' : 'Нотатки, позначені зірочкою.';
                $('collectionTitle').textContent = all ? 'Нещодавні нотатки' : view === 'recent' ? 'Усі збережені нотатки' : 'Позначені нотатки';
                document.querySelectorAll('[data-view]').forEach(b => {
                    b.classList.toggle('active', b.dataset.view === view);
                    b.setAttribute('aria-pressed', String(b.dataset.view === view));
                });
                renderNotes();
            }
            document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
            $('newNote').onclick = () => {
                resetForm();
                setView('all');
                $('title').focus();
            };
            function resetForm() {
                editing = null;
                $('noteForm').reset();
                reminderField();
                refreshPreview();
                $('save').textContent = 'Додати нотатку';
                $('cancel').hidden = true;
            }

            // Завантаження нотаток із бази даних
            async function loadNotes() {
                const user = activeUser;
                const { data, error } = await db.from('notes').select('*').order('created_at', {
                    ascending: false
                });
                if (user !== activeUser)
                    return;
                if (error) {
                    showStatus(error.message);
                    return;
                }
                cachedNotes = data;
                renderNotes();
            }

            // Перегляд повного тексту
            const reader = $('noteDialog');
            $('closeReader').onclick = () => reader.close();
            reader.addEventListener('click', e => {
                if (e.target === reader) {
                    const r = reader.getBoundingClientRect();
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
                        reader.close();
                }
            });
            function openReader(note, edit) {
                $('fullTitle').textContent = note.title;
                $('fullMeta').textContent = new Date(note.created_at).toLocaleString('uk-UA') + (note.is_important ? ' · ★ Важлива нотатка' : '');
                renderFormatted($('fullBody'), note.content);
                $('readerEdit').onclick = () => {
                    reader.close();
                    edit();
                };
                reader.showModal();
                $('fullBody').scrollTop = 0;
            }

            // Формування карток нотаток
            function renderNotes() {
                const data = view === 'important' ? cachedNotes.filter(n => n.is_important) : view === 'all' ? cachedNotes.slice(0, 5) : cachedNotes;
                $('notes').replaceChildren();
                $('notes').scrollTop = 0;
                if (!data.length)
                    $('notes').textContent = 'Поки що немає нотаток.';
                for (const note of data) {
                    const card = document.createElement('article');
                    const title = document.createElement('h3');
                    title.textContent = note.title;
                    const body = document.createElement('div');
                    body.className = 'formatted-note note-body';
                    renderFormatted(body, note.content);
                    const date = document.createElement('small');
                    date.textContent = new Date(note.created_at).toLocaleString('uk-UA');
                    if (note.reminder_at) {
                        const badge = document.createElement('span');
                        badge.className = 'reminder-badge';
                        badge.textContent = '🔔 ' + new Date(note.reminder_at).toLocaleString('uk-UA');
                        date.append(document.createElement('br'), badge);
                    }
                    const edit = document.createElement('button');
                    edit.textContent = 'Редагувати';
                    edit.onclick = () => {
                        setView('all');
                        editing = note.id;
                        $('important').checked = !!note.is_important;
                        $('reminderEnabled').checked = !!note.reminder_at;
                        $('reminderAt').value = note.reminder_at ? localDate(note.reminder_at) : '';
                        reminderField();
                        $('title').value = note.title;
                        $('content').value = note.content;
                        refreshPreview();
                        $('save').textContent = 'Зберегти зміни';
                        $('cancel').hidden = false;
                        $('title').focus();
                    };
                    const del = document.createElement('button');
                    del.textContent = 'Видалити';
                    del.className = 'danger';
                    del.onclick = async () => {
                        if (!confirm('Видалити нотатку?'))
                            return;
                        const { error } = await db.from('notes').delete().eq('id', note.id);
                        if (error)
                            return showStatus(error.message);
                        if (editing === note.id)
                            resetForm();
                        showStatus('Нотатку видалено.');
                        await loadNotes();
                    };
                    const star = document.createElement('button');
                    star.type = 'button';
                    star.className = 'star';
                    star.textContent = note.is_important ? '★' : '☆';
                    star.setAttribute('aria-label', note.is_important ? 'Зняти позначку важливості' : 'Позначити важливою');
                    star.setAttribute('aria-pressed', String(!!note.is_important));
                    star.onclick = async () => {
                        star.disabled = true;
                        try {
                            const { error } = await db.from('notes').update({
                                is_important: !note.is_important
                            }).eq('id', note.id);
                            if (error)
                                throw error;
                            if (editing === note.id)
                                $('important').checked = !note.is_important;
                            sound('click');
                            await loadNotes();
                        }
                        catch (error) {
                            showStatus(error.message);
                        }
                        finally {
                            star.disabled = false;
                        }
                    };
                    const head = document.createElement('div');
                    head.className = 'note-head';
                    head.append(title, star);
                    card.classList.toggle('important-note', !!note.is_important);
                    const actions = document.createElement('div');
                    actions.className = 'note-actions';
                    const read = document.createElement('button');
                    read.type = 'button';
                    read.className = 'read-note';
                    read.textContent = 'Переглянути';
                    read.onclick = () => openReader(note, edit.onclick);
                    actions.append(read, edit, del);
                    body.tabIndex = 0;
                    body.setAttribute('aria-label', 'Текст нотатки');
                    card.append(head, body, date, actions);
                    $('notes').append(card);
                }
            }

            // Автентифікація користувача
            $('login').onsubmit = async (e) => {
                e.preventDefault();
                const button = $('loginButton');
                button.disabled = true;
                showStatus('Вхід до хмарного сервера...');
                let timer;
                try {
                    const { error } = await Promise.race([db.auth.signInWithPassword({
                            email: $('email').value.trim(), password: $('password').value
                        }), new Promise((_, reject) => {
                            timer = setTimeout(() => reject(new Error('Сервер не відповідає (15 секунд)')), 15000);
                        })]);
                    if (error)
                        throw error;
                    showStatus('Вхід виконано.');
                }
                catch (error) {
                    showStatus('Помилка: ' + error.message);
                    console.error(error);
                }
                finally {
                    clearTimeout(timer);
                    button.disabled = false;
                }
            };
            $('register').onclick = async () => {
                if (!$('login').reportValidity())
                    return;
                const button = $('register');
                button.disabled = true;
                button.textContent = 'Реєстрація...';
                showStatus('Підключення до хмарного сервера...');
                let timer;
                try {
                    const { data, error } = await Promise.race([
                        db.auth.signUp({
                            email: $('email').value.trim(),
                            password: $('password').value,
                            options: {
                                emailRedirectTo: location.origin
                            }
                        }),
                        new Promise((_, reject) => {
                            timer = setTimeout(() => {
                                reject(new Error('Сервер не відповідає (15 секунд)'));
                            }, 15000);
                        })
                    ]);
                    if (error)
                        throw error;
                    showStatus(data.session
                        ? 'Акаунт створено.'
                        : 'Перевірте пошту для підтвердження реєстрації.');
                }
                catch (error) {
                    console.error('Registration error:', error);
                    showStatus('Помилка: ' + error.message);
                }
                finally {
                    clearTimeout(timer);
                    button.disabled = false;
                    button.textContent = 'Зареєструватися';
                }
            };
            $('logout').onclick = async () => {
                const { error } = await db.auth.signOut();
                showStatus(error ? error.message : 'Ви вийшли з акаунта.');
            };
            $('cancel').onclick = resetForm;

            // Збереження нотатки
            $('noteForm').onsubmit = async (e) => {
                e.preventDefault();
                const title = $('title').value.trim(), content = $('content').value.trim();
                if (!title || !content)
                    return showStatus('Заповніть усі поля.');
                const reminder_at = $('reminderEnabled').checked ? new Date($('reminderAt').value).toISOString() : null;
                const old = cachedNotes.find(n => n.id === editing);
                const payload = {
                    title, content, is_important: $('important').checked, reminder_at
                };
                if (!old || old.reminder_at !== reminder_at)
                    payload.reminder_fired_at = null;
                $('save').disabled = true;
                try {
                    const { error } = await (editing ? db.from('notes').update(payload).eq('id', editing) : db.from('notes').insert(payload));
                    if (error)
                        return showStatus(error.message);
                    resetForm();
                    showStatus('Нотатку збережено у хмарі.');
                    sound('save');
                    await loadNotes();
                    checkReminders();
                }
                finally {
                    $('save').disabled = false;
                }
            };

            // Обробка зміни сеансу користувача
            db.auth.onAuthStateChange((_event, session) => {
                const user = session?.user?.id ?? null;
                if (user === activeUser)
                    return;
                if (reader.open)
                    reader.close();
                activeUser = user;
                $('reminderAlerts').replaceChildren();
                cachedNotes = [];
                setView('all');
                $('auth').hidden = !!user;
                $('app').hidden = !user;
                $('account').textContent = session?.user?.email ?? '';
                resetForm();
                $('notes').replaceChildren();
                if (user)
                    setTimeout(() => {
                        loadNotes();
                        checkReminders();
                    }, 0);
            });
        }
    }
    catch (error) {
        document.getElementById('status').textContent = 'Помилка запуску: ' + error.message;
        console.error(error);
    }
})();
