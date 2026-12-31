// Keep chat out of game snapshots and diagnostic exports.
function createChat(socket) {
    const $ = id => document.getElementById(id);
    const panel = $('chat-panel');
    const button = $('chat-toggle');
    const input = $('chat-input');
    const messages = $('messages');
    const unread = $('unread');
    const notice = $('chat-notice');
    let count = 0;

    function close() {
        input.blur();
        panel.hidden = true;
        button.setAttribute('aria-expanded', 'false');
    }

    function open() {
        panel.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        input.focus();
        messages.scrollTop = messages.scrollHeight;
        count = 0;
        unread.hidden = true;
    }

    function reset(code) {
        close();
        $('chat-code').textContent = code;
        messages.replaceChildren();
        input.value = '';
        count = 0;
        unread.hidden = notice.hidden = true;
    }

    function append(message) {
        const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 32;
        const row = document.createElement('p');
        const name = document.createElement('strong');
        name.style.color = Art.palettes[message.color][0];
        name.textContent = message.id === socket.id ? 'You' : message.name;
        row.append(name, document.createTextNode(' ' + message.text));
        messages.appendChild(row);
        while (messages.childElementCount > 40) messages.firstChild.remove();
        if (atBottom || message.id === socket.id) messages.scrollTop = messages.scrollHeight;
    }

    socket.on('chat_history', history => history.forEach(append));
    socket.on('chat', message => {
        append(message);
        if (panel.hidden && message.id !== socket.id) {
            unread.hidden = false;
            unread.textContent = ++count > 9 ? '9+' : count;
        }
    });
    socket.on('chat_limited', () => {
        notice.textContent = 'Slow down. Try again in a few seconds.';
        notice.hidden = false;
    });

    button.onclick = () => panel.hidden ? open() : close();
    $('chat-close').onclick = close;
    $('chat-form').onsubmit = event => {
        event.preventDefault();
        const text = input.value.trim();
        if (text && socket.connected) {
            socket.emit('chat', text);
            input.value = '';
            notice.hidden = true;
        }
        input.focus();
    };
    input.onkeydown = event => {
        event.stopPropagation();
        if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', event => {
        if (event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
            $('game-dialog').open || $('detail').open || !$('chat').offsetWidth) return;
        if (event.code === 'KeyT') {
            event.preventDefault();
            open();
        } else if (event.key === 'Escape' && !panel.hidden) {
            event.stopImmediatePropagation();
            close();
        }
    });
    document.addEventListener('pointerdown', event => {
        if (!panel.hidden && !$('chat').contains(event.target)) close();
    });

    return { reset, close, typing: () => document.activeElement === input };
}
