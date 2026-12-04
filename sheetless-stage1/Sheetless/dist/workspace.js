'use strict';
(() => {
  const LIBRARY_KEY = 'sheetless-local-library-v1';
  const ROOM_PREFIX = 'sheetless-local-room-v1:';
  const CHANNEL_NAME = 'sheetless-local-rooms-v1';
  let backendState = location.protocol.startsWith('http') ? null : false;
  let localPeerId = sessionStorage.getItem('sheetless-local-peer') || crypto.randomUUID();
  sessionStorage.setItem('sheetless-local-peer', localPeerId);
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

  function readLibrary() {
    try { return JSON.parse(localStorage.getItem(LIBRARY_KEY) || '[]'); } catch { return []; }
  }
  function writeLibrary(items) {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(items));
  }
  function readRoom(id) {
    try { return JSON.parse(localStorage.getItem(ROOM_PREFIX + id) || 'null'); } catch { return null; }
  }
  function writeRoom(id, room) {
    localStorage.setItem(ROOM_PREFIX + id, JSON.stringify(room));
    bc?.postMessage({ room: id });
  }

  function localApi(path, data) {
    if (path === 'me') return { name: 'Local workspace', local: true, staticMode: true };
    if (path === 'config') return { model: false };
    if (path === 'library' && data === undefined) {
      return readLibrary()
        .map(({ id, kind, title, time }) => ({ id, kind, title, time }))
        .sort((a, b) => b.time.localeCompare(a.time));
    }
    const itemMatch = path.match(/^library\/([\da-f-]+)$/);
    if (itemMatch && data === undefined) {
      const found = readLibrary().find(x => x.id === itemMatch[1]);
      if (!found) throw Error('Saved item could not be found in this browser.');
      return found;
    }
    if (path === 'library' && data) {
      const name = String(data.name || '').trim();
      if (!name || name.length > 90) throw Error('Give this item a name of 1–90 characters.');
      if (data.kind === 'recipe' && (!Array.isArray(data.steps) || !data.steps.length)) throw Error('Apply a command to record your first step.');
      const id = crypto.randomUUID();
      const items = readLibrary();
      items.push({
        id,
        kind: data.kind,
        name,
        title: encodeURIComponent(name),
        time: new Date().toISOString(),
        original: data.original,
        excel: data.excel,
        steps: data.steps || [],
        history: data.history || []
      });
      writeLibrary(items);
      return { id };
    }
    if (path === 'rooms/create' || path === 'rooms/join') {
      const name = String(data?.name || '').trim();
      if (!name || name.length > 90) throw Error('Enter a display name.');
      const host = path === 'rooms/create';
      let roomCode = host ? crypto.randomUUID() : String(data?.room || '').trim();
      if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(roomCode)) throw Error('Enter a valid room code.');
      const now = Date.now();
      let room = host ? {
        expires: now + 4 * 3600000,
        owner: localPeerId,
        presentation: data.presentation || null,
        board: {},
        members: {},
        mailbox: {}
      } : readRoom(roomCode);
      if (!room || room.expires <= now) throw Error('This meeting has ended or its invitation was not found in this browser.');
      const peer = host ? localPeerId : crypto.randomUUID();
      const token = crypto.randomUUID();
      room.members[peer] = { id: peer, token, name, seen: now, owner: host };
      room.mailbox[peer] = room.mailbox[peer] || [];
      writeRoom(roomCode, room);
      return { room: roomCode, peer, token, owner: host, iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
    }
    const rid = data?.room, peer = data?.peer;
    const room = rid ? readRoom(rid) : null;
    if (!room || room.expires <= Date.now()) throw Error('This meeting has ended.');
    const member = room.members?.[peer];
    if (!member || member.token !== data?.token) throw Error('Rejoin this meeting to continue.');

    if (path === 'rooms/leave') {
      if (peer === room.owner) room.expires = 0;
      delete room.members[peer];
      writeRoom(rid, room);
      return { ok: true };
    }
    if (path === 'rooms/present') {
      if (room.owner !== peer) throw Error('Only the presenter can update the worksheet.');
      room.presentation = data.presentation;
      writeRoom(rid, room);
      return { ok: true };
    }
    if (path === 'rooms/poll') {
      const now = Date.now();
      member.seen = now;
      const peers = Object.values(room.members)
        .filter(m => now - m.seen < 60000)
        .map(m => ({ id: m.id, name: m.name, owner: m.id === room.owner }));
      const messages = (room.mailbox[peer] || []).map(ev => ({ key: ev.id, payload: ev }));
      writeRoom(rid, room);
      const slide = peer === room.owner ? null : room.presentation;
      return {
        peers,
        messages,
        owner: room.owner,
        presentation: slide && slide.revision !== data.revision ? slide : null
      };
    }
    if (path === 'rooms/ack') {
      const keys = new Set(data.keys || []);
      room.mailbox[peer] = (room.mailbox[peer] || []).filter(ev => !keys.has(ev.id));
      writeRoom(rid, room);
      return { ok: true };
    }
    if (path === 'rooms/signal') {
      if (!room.members[data.to]) throw Error('Participant has left.');
      const ev = { id: crypto.randomUUID(), from: peer, description: data.description, time: Date.now() };
      room.mailbox[data.to] = room.mailbox[data.to] || [];
      room.mailbox[data.to].push(ev);
      writeRoom(rid, room);
      return { ok: true };
    }
    if (path === 'rooms/broadcast') {
      if (data.kind !== 'chat' && room.owner !== peer) throw Error('Only the meeting owner can change the board or packages.');
      const text = String(data.text || '').trim();
      if (!text || text.length > 1000) throw Error('Enter up to 1,000 characters.');
      const ev = { id: crypto.randomUUID(), from: member.name, kind: data.kind, text: data.text, time: Date.now() };
      for (const id of Object.keys(room.members)) {
        room.mailbox[id] = room.mailbox[id] || [];
        room.mailbox[id].push(ev);
      }
      if (data.kind !== 'chat') {
        const slot = data.kind === 'annotation' ? 'note' : ['forest', 'midnight'].includes(data.text) ? 'theme' : 'font';
        room.board[slot] = ev;
      }
      writeRoom(rid, room);
      return { ok: true };
    }
    if (path === 'rooms/board') {
      return Object.values(room.board || {});
    }
    throw Error('Unknown action.');
  }

  async function api(path, data) {
    if (backendState === false) return localApi(path, data);
    let r;
    try {
      r = await fetch('./api/' + path, data === undefined ? {} : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    } catch {
      if (backendState === null) {
        backendState = false;
        return localApi(path, data);
      }
      throw Error('Connection lost. Reconnect and try again. Your current view is still open.');
    }
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      backendState = false;
      return localApi(path, data);
    }
    backendState = true;
    const v = await r.json();
    if (!r.ok) throw Error(v.error || 'Sign in and try again.');
    return v;
  }

  window.api = api;
  window.localDeleteLibraryItem = id => {
    writeLibrary(readLibrary().filter(x => x.id !== id));
  };
  window.isLocalStaticMode = () => backendState === false;
})();

const guard = fn => async (...args) => { try { await fn(...args); } catch (e) { error(e); } };
function replay(original, steps) {
  let sheet = original;
  for (const [i, a] of steps.entries()) {
    try {
      if (a.action === 'match') validateSheet(a.lookup);
      sheet = execute(sheet, a);
    } catch (e) {
      throw Error('Step ' + (i + 1) + ' (' + a.action + ') could not run. ' + e.message);
    }
  }
  return sheet;
}
function validateSheet(s) {
  if (!s || !Array.isArray(s.headers) || !s.headers.length || s.headers.length > 256 ||
    !s.headers.every(h => typeof h === 'string' && h.trim()) ||
    new Set(s.headers.map(h => h.trim().toLowerCase())).size !== s.headers.length ||
    !Array.isArray(s.types) || s.types.length !== s.headers.length ||
    !s.types.every(t => ['number', 'text'].includes(t)) ||
    !Array.isArray(s.rows) || s.rows.length > 50000 ||
    !s.rows.every(r => Array.isArray(r) && r.length === s.headers.length &&
      r.every((v, j) => typeof v === 'string' && (s.types[j] !== 'number' || v === '' || /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v))))) {
    throw Error('The saved sheet is invalid. Import the original file again.');
  }
}
async function library(kind) {
  openDialog(kind === 'project' ? 'Saved projects' : 'Recipes');
  const intro = el('p', kind === 'project'
    ? 'Save a named copy of your sheet, including the original rows and applied steps.'
    : 'Save your applied steps and replay them on another sheet.');
  body.append(intro);
  const name = el('input');
  name.maxLength = 90;
  name.value = kind === 'project' ? state.name : state.name + ' recipe';
  name.setAttribute('aria-label', kind + ' name');
  name.className = 'field';
  const save = button(kind === 'project' ? 'Save project' : 'Save recipe', guard(async () => {
    save.disabled = true;
    try {
      await api('library', {
        kind,
        name: name.value.trim(),
        steps: state.steps || [],
        ...(kind === 'project' ? { original: state.original || state.sheet, history: audit, excel: state.excel } : {})
      });
      await library(kind);
      notice(window.isLocalStaticMode() ? 'Saved in browser storage.' : 'Saved to your account.');
    } finally { save.disabled = false; }
  }), 'primary');
  if (kind === 'recipe' && !state.steps?.length) {
    save.disabled = true;
    body.append(el('small', 'Apply a command first to record your first recipe step.'));
  }
  const line = el('div', undefined, 'line');
  line.append(name, save);
  body.append(line);
  const list = el('div', undefined, 'choiceList');
  body.append(list);
  list.append(el('p', 'Loading…'));
  const entries = (await api('library')).filter(x => x.kind === kind);
  if (!list.isConnected) return;
  list.replaceChildren();
  if (!entries.length) list.append(el('p', 'Your saved ' + (kind === 'project' ? 'projects' : 'recipes') + ' will appear here.'));
  for (const entry of entries) {
    const label = decodeURIComponent(entry.title);
    const row = el('div', undefined, 'line');
    row.style.margin = '0';
    const openBtn = button(label + ' · ' + new Date(entry.time).toLocaleString(), guard(async () => {
      const doc = await api('library/' + entry.id);
      const original = kind === 'project' ? doc.original : state.sheet;
      validateSheet(original);
      const next = replay(original, doc.steps);
      const project = kind === 'project'
          ? { name: doc.name, original, steps: doc.steps, sample: false, sheet: next, savedHistory: doc.history || [], excel: doc.excel }
        : { ...state, original: state.original || state.sheet, steps: [...(state.steps || []), ...doc.steps], sheet: next };
      preview(project, (kind === 'recipe' ? 'Run recipe · ' : 'Open project · ') + doc.name, doc.steps.length + ' recorded steps. ' + doc.steps.map((a, i) => (i + 1) + '. ' + describe(a)).join(' '));
    }));
    openBtn.style.flex = '1';
    row.append(openBtn);
    if (window.isLocalStaticMode()) {
      row.append(button('Delete', () => {
        window.localDeleteLibraryItem(entry.id);
        library(kind);
        notice('Deleted ' + label + '.');
      }));
    }
    list.append(row);
  }
}
$('projects').onclick = guard(() => library('project'));
$('recipes').onclick = guard(() => library('recipe'));
api('me').then(user => {
  $('accountName').textContent = user.name;
  if (!user.staticMode) {
    api('config').then(c => { modelEnabled = c.model === true; }).catch(() => {});
  }
}).catch(() => { $('accountName').textContent = 'Local workspace'; });

function setAppearance(type, value) {
  if (type === 'theme') document.documentElement.dataset.theme = value;
  else document.documentElement.dataset.font = value;
}
for (const type of ['theme', 'font']) {
  setAppearance(type, localStorage.getItem('sheetless-' + type) || (type === 'theme' ? 'forest' : 'sans'));
}
$('appearance').onclick = () => {
  openDialog('Workspace appearance');
  for (const [type, options] of [['theme', [['Forest light', 'forest'], ['Midnight dark', 'midnight']]], ['font', [['System sans', 'sans'], ['Editorial serif', 'serif']]]]) {
    body.append(el('h3', type === 'font' ? 'Typeface' : 'Theme'));
    const list = el('div', undefined, 'line');
    const current = localStorage.getItem('sheetless-' + type) || (type === 'theme' ? 'forest' : 'sans');
    for (const [label, value] of options) {
      const b = button(label, () => {
        setAppearance(type, value);
        localStorage.setItem('sheetless-' + type, value);
        list.querySelectorAll('button').forEach(btn => btn.classList.remove('primary'));
        b.classList.add('primary');
        notice(label + ' selected.');
      }, current === value ? 'primary' : 'button');
      list.append(b);
    }
    body.append(list);
  }
  actions.append(button('Done', close, 'primary'));
};
$('voice').onclick = () => {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) {
    error(Error('Voice input is unavailable in this browser. Try Chrome or Edge, or use keyboard dictation in the command field.'));
    return;
  }
  const recognition = new Speech();
  recognition.lang = navigator.language;
  recognition.interimResults = false;
  recognition.onstart = () => { $('voice').disabled = true; notice('Listening for your command…'); };
  recognition.onend = () => { $('voice').disabled = false; };
  recognition.onresult = e => { $('query').value = e.results[0][0].transcript; notice('Review your dictated command and select Preview.'); };
  recognition.onerror = e => notice(e.error === 'not-allowed' ? 'Allow microphone access for voice input, or type your command.' : 'Voice input stopped. Try again or type the command.');
  try { recognition.start(); } catch (e) { error(e); }
};
