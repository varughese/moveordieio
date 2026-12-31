function createUI(send, startTutorial, exitTutorial, fire, chat) {
    const $ = id => document.getElementById(id);
    const arena = $('arena');
    const modal = $('game-dialog');
    const touch = createTouchControls(arena, fire);
    let match, me, host, lastSecond, lastPhase;
    const lengths = [30, 60, 90];
    Art.skyline($('scenery'));
    Art.title($('title-art'));

    function node(tag, className, text) {
        const el = document.createElement(tag);
        el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    }

    function icon(name) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const use = document.createElementNS(svg.namespaceURI, 'use');
        use.setAttribute('href', '#' + name + '-icon');
        svg.appendChild(use);
        return svg;
    }

    function tint(el, color) {
        Art.palettes[color].forEach((value, i) => el.style.setProperty('--' + ['shine', 'base', 'mid', 'shade'][i], value));
    }

    // Short, synthesized sound effects. Audio starts only after interaction.
    let audio;
    let muted = localStorage.getItem('mute') === '1';
    const effects = { paint: [600, 910, .07], jump: [220, 530, .11], tick: [390, 310, .092],
        go: [740, 950, .22], finish: [910, 320, .45], tap: [420, 620, .06],
        pickup: [520, 1480, .24], fire: [1600, 130, .29] };
    function unlock() {
        if (!window.AudioContext || muted) return;
        if (!audio) audio = new AudioContext();
        if (audio.state === 'suspended') audio.resume();
    }
    function sound(name) {
        if (muted || !audio || audio.state !== 'running') return;
        const [start, end, duration] = effects[name];
        const time = audio.currentTime;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(start, time);
        osc.frequency.exponentialRampToValueAtTime(end, time + duration);
        gain.gain.setValueAtTime(.065, time);
        gain.gain.exponentialRampToValueAtTime(.001, time + duration);
        osc.connect(gain).connect(audio.destination);
        osc.start();
        osc.stop(time + duration);
    }
    function showSound() {
        $('sound').querySelector('use').setAttribute('href', muted ? '#mute-icon' : '#sound-icon');
        $('sound').setAttribute('aria-label', muted ? 'Enable sound' : 'Mute sound');
        $('audio-toggle').textContent = muted ? 'Enable sound' : 'Mute sound';
    }
    $('sound').onclick = $('audio-toggle').onclick = () => {
        muted = !muted;
        localStorage.setItem('mute', muted ? '1' : '0');
        unlock();
        showSound();
        sound('tap');
    };
    showSound();
    arena.addEventListener('pointerdown', unlock);

    function dialog(title, panel) {
        touch.reset();
        chat.close();
        $('dialog-heading').textContent = title;
        for (const id of ['guide', 'rename-form', 'share-link', 'join-form', 'options']) $(id).hidden = id !== panel;
        modal.showModal();
    }
    function editName() {
        $('nickname').value = me.name;
        dialog('Your name', 'rename-form');
        $('nickname').select();
    }
    $('rename-form').onsubmit = event => {
        event.preventDefault();
        const name = $('nickname').value.trim();
        if (!name) return $('nickname').focus();
        send('rename', name);
        modal.close();
    };
    $('menu').onclick = () => {
        if (touch.enabled) $('move-guide').textContent = 'Touch anywhere on the left to place the joystick. Drag sideways to run or down to fall faster. Hold Jump to leap higher. Push away from a wall to kick off it.';
        $('end-game').hidden = !host;
        $('end-game').textContent = 'End round for everyone';
        dialog('Round menu', 'guide');
    };
    $('end-game').onclick = () => {
        if ($('end-game').textContent !== 'Confirm end round') {
            $('end-game').textContent = 'Confirm end round';
            return;
        }
        send('lobby');
        modal.close();
    };
    $('cancel').onclick = () => modal.close();
    async function copy(button, value, title) {
        const label = button.querySelector('span');
        try {
            await navigator.clipboard.writeText(value);
            label.textContent = 'Copied!';
            clearTimeout(button.copyTimer);
            button.copyTimer = setTimeout(() => { label.textContent = title; }, 1700);
        } catch {
            $('share-link').value = value;
            $('share-link').setAttribute('aria-label', title);
            dialog(title, 'share-link');
            $('share-link').select();
        }
    }
    $('invite').onclick = () => copy($('invite'), location.origin + location.pathname + '?room=' + match.code, 'Copy link');
    $('copy-code').onclick = () => copy($('copy-code'), match.code, 'Code');
    const codeInput = $('join-code');
    $('join').onclick = () => {
        codeInput.value = '';
        $('join-error').hidden = true;
        dialog('Join by code', 'join-form');
        codeInput.focus();
    };
    function joinError(message) {
        $('join-error').textContent = message;
        $('join-error').hidden = false;
        codeInput.select();
    }
    $('join-form').onsubmit = event => {
        event.preventDefault();
        const code = codeInput.value.toUpperCase().replace(/[\s-]/g, '');
        if (!/^[A-Z0-9]{6}$/.test(code)) return joinError('Enter six letters or numbers.');
        if (code === match.code) return joinError('You’re already in this lobby.');
        $('join-error').hidden = true;
        send('join_lobby', code);
    };
    $('fresh').onclick = $('new-lobby').onclick = $('leave-game').onclick = () => {
        const url = new URL(location.href);
        url.searchParams.delete('room');
        send('leave');
        location.assign(url);
    };

    function choose(kind, items) {
        const maps = kind === 'map';
        const options = $('options');
        options.className = maps ? 'maps' : 'modes';
        options.replaceChildren();
        for (const item of items) {
            const button = node('button');
            button.setAttribute('aria-pressed', item.id === match[kind]);
            if (maps) {
                const preview = node('canvas');
                Arenas.preview(preview, item.id);
                button.appendChild(preview);
            }
            button.appendChild(node('b', '', item.name));
            if (item.description) button.appendChild(node('span', '', item.description));
            button.onclick = () => {
                send(kind, item.id);
                modal.close();
            };
            options.appendChild(button);
        }
        if (maps) {
            const random = node('button', 'random-map');
            random.append(node('strong', '', '?'), node('b', '', 'Surprise me'));
            random.onclick = () => {
                const others = items.filter(item => item.id !== match.map);
                send('map', others[Math.floor(Math.random() * others.length)].id);
                modal.close();
            };
            options.appendChild(random);
        }
        dialog(maps ? 'Choose a map' : 'Choose a mode', 'options');
    }
    $('choose-map').onclick = () => choose('map', Arenas.list);
    $('choose-mode').onclick = () => choose('mode', Teams.list);
    for (const kind of Powerups.kinds) {
        const item = Powerups.items[kind];
        const line = node('div');
        const copy = node('div');
        const name = node('strong', '', item.name);
        name.style.color = item.color;
        copy.append(name, node('span', '', item.description));
        line.append(GearArt.icon(kind), copy);
        $('items-list').appendChild(line);
    }

    function renderSlots() {
        const roster = Object.values(match.players);
        $('occupancy').textContent = roster.length + ' / 4';
        $('slots').replaceChildren();
        Art.colors.forEach((color, index) => {
            const p = roster.find(r => r.slot === index);
            const self = p && p.id === me.id;
            const slot = node('div', p ? 'slot' : 'slot empty');
            tint(slot, color);
            if (p) {
                const tag = node('div', 'tag', self ? 'YOU' : p.bot ? 'CPU' : 'P' + (index + 1));
                if (p.id === match.host) {
                    tag.prepend(icon('crown'));
                    tag.title = 'Lobby host';
                }
                const side = Teams.info(p.team, match.mode);
                if (side) {
                    const team = node('span', 'side', side.name);
                    tint(team, side.color);
                    tag.appendChild(team);
                }
                slot.appendChild(tag);
            }
            const pad = node('div', 'pad');
            for (let i = 0; i < 4; i++) pad.appendChild(node('i', ''));
            const label = node('div', 'name');
            const canManage = self || (host && (!p || p.bot));
            const button = node(canManage ? 'button' : 'strong', '');
            button.appendChild(node('span', '', p ? p.name : host ? 'Add bot' : 'Open slot'));
            if (self) {
                button.appendChild(icon('pencil'));
                button.title = 'Edit name';
                button.onclick = editName;
            } else if (host && (!p || p.bot)) {
                if (p) {
                    button.appendChild(node('span', '', '×'));
                    button.setAttribute('aria-label', 'Remove bot ' + p.name);
                } else {
                    button.prepend(icon('plus'));
                    button.setAttribute('aria-label', 'Add bot to slot ' + (index + 1));
                }
                button.onclick = () => {
                    sound('tap');
                    send('bot', index);
                };
            }
            label.appendChild(button);
            slot.append(Art.portrait(color), pad, label);
            $('slots').appendChild(slot);
        });
        $('choose-map').disabled = $('choose-mode').disabled = !host;
        $('choose-map').querySelector('b').textContent = Arenas.get(match.map).name;
        $('choose-mode').querySelector('b').textContent = Teams.get(match.mode).name;
        Arenas.preview($('mini-map'), match.map);
        $('seconds').textContent = match.duration + ' sec';
        $('weapons').disabled = !host;
        $('weapons').setAttribute('aria-pressed', match.weapons);
        $('weapons').querySelector('span').textContent = match.weapons ? 'On' : 'Off';
        $('fire-tip').hidden = !match.weapons;
        $('shorter').hidden = $('longer').hidden = $('start').hidden = !host;
        $('waiting').hidden = host;
        $('waiting').textContent = 'Waiting for ' + match.players[match.host].name;
    }

    const changeTime = delta => send('duration', lengths[(lengths.indexOf(match.duration) + delta + lengths.length) % lengths.length]);
    $('shorter').onclick = () => changeTime(-1);
    $('longer').onclick = () => changeTime(1);
    $('weapons').onclick = () => send('weapons', !match.weapons);
    let held, effectsLabel;
    function showFire(visible) {
        if ($('fire').hidden === visible) $('fire').hidden = !visible;
        if (!visible) held = null;
    }
    function showGear(data, now) {
        showFire(data.armed && data.frozenUntil <= now);
        if (!held && !$('fire').hidden) {
            held = data.weapon;
            $('held').replaceChildren(GearArt.icon(held));
            $('fire-name').textContent = Powerups.items[held].name;
            $('fire').setAttribute('aria-label', 'Shoot ' + Powerups.items[held].name);
        }
        const labels = [];
        for (const [key, label] of [['frozen', 'Frozen'], ['slow', 'Goo'], ['speed', 'Turbo'], ['shield', 'Shield']]) {
            const left = Math.ceil((data[key + 'Until'] - now) / 1000);
            if (left > 0) labels.push(label + ' ' + left + 's');
        }
        const summary = labels.join(' · ');
        if (summary !== effectsLabel) {
            effectsLabel = summary;
            $('effects').hidden = !summary;
            $('effects').textContent = summary;
        }
    }
    $('start').onclick = $('rematch').onclick = () => send('start');
    $('return').onclick = () => send('lobby');
    $('retry').onclick = () => location.reload();
    $('help').onclick = startTutorial;
    $('exit-lesson').onclick = exitTutorial;

    function teamScores(roster) {
        const list = $('team-scores');
        list.replaceChildren();
        if (arena.dataset.phase === 'tutorial') return;
        for (const side of Teams.standings(roster, match.mode)) {
            const el = node('div', 'side ' + side.id);
            tint(el, side.color);
            el.append(node('span', '', side.name), node('b', '', side.score));
            list.appendChild(el);
        }
    }
    function scoreboard(roster) {
        teamScores(roster);
        const list = $('scores');
        list.replaceChildren();
        const sorted = roster.slice().sort((a, b) => a.slot - b.slot);
        const slots = sorted.length === 2 ? [null, sorted[0], sorted[1], null] : sorted;
        for (let i = 0; i < 4; i++) {
            const p = slots[i];
            const el = node('div', 'runner-score');
            if (p) {
                tint(el, p.color);
                el.append(Art.portrait(p.color), node('span', 'handle', p.name));
                if (p.bot || p.id === me.id) el.appendChild(node('small', '', p.bot ? 'CPU' : 'YOU'));
                const side = Teams.info(p.team, match.mode);
                if (side) {
                    const team = node('small', 'side', side.name);
                    tint(team, side.color);
                    el.appendChild(team);
                }
                const total = node('b', '', p.score);
                total.id = 'points-' + p.slot;
                el.appendChild(total);
            } else if (i === 3 && slots.length === 1) {
                el.classList.add('mode-label');
                el.textContent = arena.dataset.phase === 'tutorial' ? 'Practice' : 'Solo round';
            }
            list.appendChild(el);
        }
    }

    function score(p) {
        const el = $('points-' + p.slot);
        if (!el || el.textContent === String(p.score)) return;
        el.textContent = p.score;
        if (p.team) teamScores(Object.values(match.players));
        el.classList.add('pulse');
        el.onanimationend = () => el.classList.remove('pulse');
    }

    function results() {
        const sides = Teams.standings(match.results, match.mode);
        const ranking = sides.length ? sides : match.results;
        const first = ranking[0];
        const draw = ranking[1] && first.score === ranking[1].score;
        $('winner').textContent = ranking.length === 1 ? 'Time’s up!' : draw ? 'It’s a tie!' :
            first.id === me.id ? 'You win!' : first.name + ' wins!';
        $('ranking').replaceChildren();
        ranking.forEach(p => {
            const rank = ranking.findIndex(r => r.score === p.score) + 1;
            const row = node('div', 'rank', '#' + rank);
            tint(row, p.color);
            if (!p.members) row.appendChild(Art.portrait(p.color));
            row.append(node('span', '', p.name), node('b', '', p.score + (p.score === 1 ? ' tile' : ' tiles')));
            $('ranking').appendChild(row);
            for (const member of p.members || []) {
                const detail = node('div', 'rank member');
                tint(detail, member.color);
                detail.append(Art.portrait(member.color), node('span', '', member.name), node('b', '', member.score));
                $('ranking').appendChild(detail);
            }
        });
        $('return').hidden = $('rematch').hidden = !host;
        $('waiting-next').hidden = host;
    }

    function timer(seconds, phase) {
        if (seconds === lastSecond && phase === lastPhase) return;
        lastSecond = seconds;
        lastPhase = phase;
        const countdown = phase === 'countdown';
        const remaining = countdown ? match.duration : seconds;
        $('clock').classList.toggle('urgent', remaining <= 10);
        $('clock').querySelector('span').textContent = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
        if (countdown) $('countdown-number').textContent = seconds || 'GO!';
        if (seconds && (countdown || seconds <= 5)) sound('tick');
    }

    function showRoom(next, id) {
        if (next.code !== match?.code) modal.close();
        match = next;
        me = match.players[id];
        host = match.host === id;
        $('gun-guide').hidden = !match.weapons;
        $('mode-guide').textContent = Arenas.get(match.map).name + ' · ' + Teams.get(match.mode).description;
        if (match.phase !== 'playing' || !match.weapons) {
            $('effects').hidden = true;
            effectsLabel = '';
        }
        const prev = arena.dataset.phase;
        if (prev !== match.phase) {
            touch.reset();
            modal.close();
        }
        if (prev !== match.phase && match.phase === 'countdown') chat.close();
        $('game-code').textContent = match.code;
        arena.dataset.phase = match.phase;
        if (match.phase === 'lobby') {
            renderSlots();
        } else if (match.phase === 'results') {
            timer(0, 'results');
            results();
            if (prev !== 'results') sound('finish');
        } else {
            scoreboard(Object.values(match.players));
            if (match.phase === 'countdown') $('countdown-map').textContent = Arenas.get(match.map).name;
            if (prev === 'countdown' && match.phase === 'playing') sound('go');
            timer(Math.max(0, Math.ceil((match.deadline - match.now) / 1000)), match.phase);
        }
    }

    function lesson(progress, p) {
        if (arena.dataset.phase !== 'tutorial') {
            touch.reset();
            chat.close();
            arena.dataset.phase = 'tutorial';
            $('lesson').hidden = false;
            scoreboard([p]);
        }
        const step = !progress.moved ? 0 : !progress.jumped ? 1 : p.score < 6 ? 2 : 3;
        $('clock').classList.remove('urgent');
        $('clock').querySelector('span').textContent = Math.min(6, p.score) + '/6';
        $('step').textContent = step === 3 ? 'Well done!' : 'Tutorial ' + (step + 1) + '/3';
        $('instruction').textContent = [
            touch.enabled ? 'Drag anywhere on the left to run.' :
                'Use ← and → to move. Touch a rival’s tile to steal it and take their point.',
            touch.enabled ? 'Hold Jump to leap higher. Drag down to fall fast.' :
                'Hold ↑ to jump higher. Walls and the undersides of platforms count too.',
            'Turn 6 tiles your color. Each tile you own is worth one point.',
            touch.enabled ? 'Steal tiles by touching them. Own the most to win!' :
                'Last touch wins each tile. Own the most when time runs out to win the round!'
        ][step];
        score(p);
    }

    const input = { left: {}, right: {}, down: {}, up: {} };
    function keys(cursors) {
        for (const key in input) input[key].isDown = !modal.open && !chat.typing() && (touch.read(key) || cursors[key].isDown);
        return input;
    }
    window.addEventListener('keydown', e => {
        if (modal.open || $('detail').open || e.repeat || e.metaKey || e.ctrlKey || e.altKey || chat.typing()) return;
        unlock();
        const phase = arena.dataset.phase;
        if (e.key === 'Escape' && phase === 'tutorial') exitTutorial();
        if (e.key === 'Escape' && phase === 'playing') $('menu').click();
        if (e.code === 'Space' && phase === 'playing' && match.weapons && !e.target.closest('aside,header,#stream')) {
            e.preventDefault();
            fire();
        }
        if (e.key === 'Enter' && host && e.target === document.body && ['lobby', 'results'].includes(phase)) send('start');
    });
    function status(text, retry) {
        touch.reset();
        modal.close();
        arena.dataset.phase = 'connecting';
        $('status-label').textContent = text;
        $('retry').hidden = !retry;
        $('fresh').hidden = !retry;
    }
    return { showRoom, status, joinError, timer, score, showFire, showGear, sound, keys, lesson, closeLesson: () => { $('lesson').hidden = true; } };
}
