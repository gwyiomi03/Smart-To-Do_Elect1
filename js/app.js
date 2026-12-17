const KEY = 'taskflow.v1';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function toast(msg, undo) {
  const t = document.createElement('div'); t.className = 'toast'; t.append(document.createTextNode(msg));
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.addEventListener('click', () => { undo(); t.remove(); }); t.append(b); }
  $('toasts').append(t); setTimeout(() => t.remove(), undo ? 5000 : 2600);
}
function askConfirm(title, msg, okLabel, onOk) {
  $('cTitle').textContent = title; $('cMsg').textContent = msg; $('cYes').textContent = okLabel;
  $('cYes').onclick = () => { $('cdlg').close(); onOk(); };
  $('cNo').onclick = () => $('cdlg').close();
  $('cdlg').showModal();
}

const dayKey = d => { d = new Date(d); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const today = () => dayKey(new Date());
const parseD = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const diffDays = s => Math.round((parseD(s) - parseD(today())) / 864e5);
const short = s => parseD(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const dueText = t => { if (!t.due) return 'No due date'; const n = diffDays(t.due); return n < 0 ? 'Overdue \u00B7 ' + short(t.due) : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : short(t.due); };
const durText = m => !m ? '' : m >= 60 ? (+(m/60).toFixed(1)) + (m === 60 ? ' hour' : ' hours') : m + ' min';

const PRI = { High: 0, Medium: 1, Low: 2 };
const PROFILES = {
  structured: { name: 'Structured Planner', ico: '\uD83D\uDCC5', tag: 'Stay organized and ahead of deadlines.', feats: ['Deadline-based recommendations', 'Priority-based task organization', 'Scheduled reminders'] },
  flexible:   { name: 'Flexible Planner', ico: '\u2615', tag: 'Work at your own pace and on your own terms.', feats: ['Available-time recommendations', 'Flexible task organization', 'Minimal reminders'] }
};

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.tasks)) { if (s.smart === undefined) s.smart = true; return s; } } catch (e) {}
  return { tasks: [], profile: null, smart: true, minutes: 30, nextId: null, stats: { accepted: 0, rejected: 0, modified: 0 } };
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

if (/[?&]reset\b/.test(location.search)) { try { localStorage.removeItem(KEY); history.replaceState(null, '', location.pathname); } catch (e) {} }
let state = load();
const ui = { view: 'home', sort: state.profile === 'flexible' ? 'fit' : 'deadline', rejected: new Set(), modifying: false, draft: state.profile, editingId: null, menu: null, day: today() };

/* recommendation rules */
const cmp = (a, b) => (a.due || '9999-99-99').localeCompare(b.due || '9999-99-99') || PRI[a.priority] - PRI[b.priority] || a.created.localeCompare(b.created);
const pending = () => state.tasks.filter(t => !t.done);
const fitR = (t, m) => (t.mins && t.mins <= m) ? 0 : 1;

function recommend() {
  const pool = pending().filter(t => !ui.rejected.has(t.id) && t.id !== state.nextId).sort(cmp);
  if (!pool.length) return { msg: pending().length ? 'No more suggestions right now. You can pick any task yourself.' : state.tasks.length ? 'All caught up! Add a new task to get a suggestion.' : 'Add your first task in My Tasks to get a suggestion.' };
  if (state.profile === 'structured') {
    const t = pool[0], n = t.due ? diffDays(t.due) : null;
    const why = !t.due ? 'none of your tasks has a due date, so priority decides' : n < 0 ? 'it is overdue' : n === 0 ? 'it is due today' : n === 1 ? 'it is due tomorrow' : 'it has the earliest deadline (' + short(t.due) + ')';
    return { task: t, why: 'Based on your Structured Planner profile, ' + why + (t.priority === 'High' ? ' and it is high priority.' : '.') };
  }
  const m = Number(state.minutes);
  if (!m) return { msg: 'Enter how many minutes you have to get a suggestion.' };
  const fits = pool.filter(t => t.mins && t.mins <= m), noEst = pool.filter(t => !t.mins).length;
  if (!fits.length) return { msg: 'No task fits ' + m + ' minutes.' + (noEst ? ' ' + noEst + ' task(s) have no time estimate.' : '') + ' Change your time or choose a task yourself.' };
  return { task: fits[0], why: 'Based on your Flexible Planner profile, this fits your ' + m + ' available minutes' + (fits[0].due ? ' and has the earliest deadline among tasks that fit.' : '.') };
}

/* actions */
function toggleDone(id) {
  const t = state.tasks.find(x => x.id === id); if (!t) return;
  t.done = !t.done; t.completedAt = t.done ? new Date().toISOString() : null;
  if (t.done && state.nextId === id) state.nextId = null;
  commit(); toast(t.done ? 'Nice work! Task completed.' : 'Task moved back to pending.');
}
function remove(id) {
  const t = state.tasks.find(x => x.id === id); if (!t) return;
  askConfirm('Delete this task?', '\u201C' + t.title + '\u201D will be removed. You can undo right after.', 'Delete', () => {
    const idx = state.tasks.indexOf(t), wasNext = state.nextId === id;
    state.tasks.splice(idx, 1); if (wasNext) state.nextId = null;
    ui.menu = null; commit();
    toast('Task deleted', () => { state.tasks.splice(Math.min(idx, state.tasks.length), 0, t); if (wasNext) state.nextId = id; commit(); });
  });
}
function samples() {
  const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return dayKey(x); };
  [['Finish Thesis Chapter 3', 'Complete the research methodology and finalize the data gathering procedure.', d(1), 120, 'High'],
   ['Review class notes', '', d(2), 30, 'Medium'], ['Prepare presentation slides', '', d(3), 45, 'Medium'], ['Organize school files', '', d(4), 15, 'Low']
  ].forEach(([title, notes, due, mins, priority], i) => state.tasks.push({ id: 's' + Date.now() + i, title, notes, due, mins, priority, done: false, created: new Date(Date.now() + i).toISOString(), completedAt: null }));
  commit(); toast('Sample tasks added.');
}
const act = {
  add: () => openDlg(), edit: id => { ui.menu = null; openDlg(id); },
  done: toggleDone, undo: toggleDone, del: remove,
  pick: id => { state.nextId = state.nextId === id ? null : id; ui.menu = null; commit(); toast(state.nextId ? 'Set as your next task.' : 'Next task cleared.'); },
  menu: id => { ui.menu = ui.menu === id ? null : id; fillList(); },
  accept: id => { state.nextId = id; state.stats.accepted++; commit(); toast('Added to My next task.'); },
  reject: id => { ui.rejected.add(id); state.stats.rejected++; commit(); toast('Suggestion dismissed. The task stays pending.'); },   // task stays pending
  modify: () => { ui.modifying = true; fillRec(); },
  cancelMod: () => { ui.modifying = false; fillRec(); },
  confirmMod: () => { state.nextId = $('modSel').value; state.stats.modified++; ui.modifying = false; commit(); toast('Your choice is now your next task.'); },
  clearNext: () => { state.nextId = null; commit(); },
  resetRej: () => { ui.rejected.clear(); fillRec(); },
  samples,
  reset: () => askConfirm('Start over?', 'This deletes all your tasks and returns to the welcome screen.', 'Reset', () => {
    try { localStorage.removeItem(KEY); } catch (e) {}
    state = load(); ui.view = 'home'; ui.draft = null; ui.sort = 'deadline'; ui.modifying = false; ui.menu = null; ui.rejected.clear();
    render();
  }),
  draft: (id, b) => { ui.draft = b.dataset.p; render(); },
  confirmProfile: () => {
    if (!ui.draft) return;
    state.profile = ui.draft; ui.sort = ui.draft === 'flexible' ? 'fit' : 'deadline';
    ui.rejected.clear(); ui.modifying = false; ui.view = 'home'; commit(); toast('Planning style set to ' + PROFILES[state.profile].name + '.');
  }
};
function commit() { save(); render(); }

/* views */
const priPill = t => '<span class="pri ' + t.priority + '">' + t.priority + '</span>';
const metaText = t => dueText(t) + (t.mins ? ' \u00B7 ' + durText(t.mins) : '');

function rowHTML(t) {
  const star = state.nextId === t.id, od = t.due && diffDays(t.due) < 0;
  return '<div class="row"><button class="cb" data-a="done" data-id="' + t.id + '" aria-label="Mark ' + esc(t.title) + ' as completed"></button>' +
    '<div class="rb"><div class="rt">' + esc(t.title) + (star ? '<span class="nx">Next</span>' : '') + '</div><div class="rm' + (od ? ' over' : '') + '">' + metaText(t) + '</div></div>' + priPill(t) +
    '<div class="mw"><button class="dots" data-a="menu" data-id="' + t.id + '" aria-label="More options">\u22EF</button>' +
    (ui.menu === t.id ? '<div class="pop"><button data-a="edit" data-id="' + t.id + '">Edit</button><button data-a="pick" data-id="' + t.id + '">' + (star ? 'Unset as next' : 'Work on this next') + '</button><button class="red" data-a="del" data-id="' + t.id + '">Delete</button></div>' : '') + '</div></div>';
}

function renderHome() {
  const p = pending().length, flex = state.profile === 'flexible', on = state.smart;
  const opts = [['deadline', 'Deadline'], ['priority', 'Priority'], ['newest', 'Newest']].concat(flex ? [['fit', 'Fits my time']] : []);
  return '<div class="head"><div><h1>My Dashboard</h1><p class="sub">Plan your day, one task at a time.</p></div><button class="dark" data-a="add">+ Add Task</button></div>' +
    '<div class="home"><div class="left">' +
    '<div class="stats"><div class="card"><span>Total tasks</span><b>' + state.tasks.length + '</b></div><div class="card"><span>Pending</span><b>' + p + '</b></div><div class="card"><span>Completed</span><b>' + (state.tasks.length - p) + '</b></div></div>' +
    '<div id="remind"></div>' +
    '<section class="card sug" aria-live="polite"><div class="sh"><span class="sico">\u2726</span><div class="grow"><b>Smart Recommendation</b><div class="mute small">' + (on ? 'Personalized for your planning style' : 'Off \u00B7 you choose your own tasks') + '</div></div>' +
    '<label class="sw" title="Turn smart recommendations on or off"><input type="checkbox" id="smartToggle" role="switch" aria-label="Smart recommendations"' + (on ? ' checked' : '') + '><span class="track"></span></label></div>' +
    (on && flex ? '<label class="mins">I have <input id="minutes" type="number" min="1" max="600" value="' + esc(state.minutes) + '"> minutes</label>' : '') +
    '<div id="recBody"></div></section><div id="nextUp"></div></div>' +
    '<div class="right"><div class="lh"><h2>My Tasks</h2><label class="sortbox">Sort by <select id="sort" class="sel">' + opts.map(o => '<option value="' + o[0] + '"' + (ui.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label></div>' +
    '<div class="card list" id="list"></div></div></div>';
}
function fillRemind() {
  const st = state.profile === 'structured', soon = pending().filter(t => t.due && diffDays(t.due) <= (st ? 1 : -1));
  $('remind').innerHTML = soon.length ? '<div class="remind"><b>Reminder:</b> ' + soon.length + ' task' + (soon.length > 1 ? 's' : '') + (st ? ' due within a day or overdue: ' : ' overdue: ') + soon.map(t => esc(t.title)).join(', ') + '</div>' : '';
}
function fillRec() {
  const box = $('recBody'); if (!box) return;
  if (!state.smart) { box.innerHTML = '<p class="mute">Smart recommendations are off. Open the \u22EF menu on any task and choose "Work on this next" to pick your own.</p>'; return; }
  if (ui.modifying) {
    box.innerHTML = '<p class="why">Choose a different task to work on:</p><select id="modSel" class="msel" aria-label="Choose a task">' + pending().map(t => '<option value="' + t.id + '">' + esc(t.title) + '</option>').join('') + '</select><div class="btns3"><button class="yel" data-a="confirmMod">Confirm choice</button><button class="gry" data-a="cancelMod">Cancel</button></div>';
    return;
  }
  const r = recommend();
  if (!r.task) {
    box.innerHTML = '<p class="mute">' + esc(r.msg) + '</p><div class="btns3">' + (ui.rejected.size ? '<button class="gry" data-a="resetRej">Show dismissed again</button>' : '') + '</div>';
    return;
  }
  const t = r.task;
  box.innerHTML = '<h3>' + esc(t.title) + '</h3>' + (t.notes ? '<p class="mute">' + esc(t.notes) + '</p>' : '') +
    '<div class="tags">' + priPill(t) + '<span>' + dueText(t) + '</span>' + (t.mins ? '<span>' + durText(t.mins) + '</span>' : '') + '</div><hr>' +
    '<b>Why this task?</b><p class="why">' + esc(r.why) + '</p>' +
    '<div class="btns3"><button class="yel" data-a="accept" data-id="' + t.id + '">Accept</button><button class="gry" data-a="reject" data-id="' + t.id + '">Reject</button><button class="out" data-a="modify">Modify</button></div>' +
    '<p class="mute small">You\u2019re always in control of what you work on next.</p>';
}
function fillNext() {
  const t = state.tasks.find(x => x.id === state.nextId && !x.done);
  $('nextUp').innerHTML = t ? '<section class="card next"><div class="mute small">MY NEXT TASK</div><div class="nrow"><b>' + esc(t.title) + '</b><span>' + metaText(t) + '</span><button class="yel" data-a="done" data-id="' + t.id + '">Mark complete</button><button class="gry" data-a="clearNext">Clear</button></div></section>' : '';
}
function fillList() {
  const m = Number(state.minutes) || 0, s = ui.sort, l = pending();
  l.sort(s === 'priority' ? (a, b) => PRI[a.priority] - PRI[b.priority] || cmp(a, b) : s === 'newest' ? (a, b) => b.created.localeCompare(a.created) : s === 'fit' ? (a, b) => fitR(a, m) - fitR(b, m) || cmp(a, b) : cmp);
  const box = $('list'); box.classList.toggle('isempty', !l.length);
  box.innerHTML = l.length ? l.map(rowHTML).join('') : (state.tasks.length ? '<div class="none">All caught up! No pending tasks.</div>' : '<div class="none"><b>No tasks yet</b><br>Use <b>+ Add Task</b> at the top right to add your first task, or try some sample tasks.<br><br><button class="gry" data-a="samples">Add sample tasks</button></div>');
}
const fillHome = () => { fillRemind(); fillRec(); fillNext(); fillList(); };

function renderCompleted() {
  const l = state.tasks.filter(t => t.done).sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  return '<div class="head"><div><h1>Completed</h1><p class="sub">Everything you have finished.</p></div></div><div class="card list">' +
    (l.length ? l.map(t => '<div class="row done"><button class="cb on" data-a="undo" data-id="' + t.id + '" aria-label="Mark as not done">\u2713</button><div class="rb"><div class="rt">' + esc(t.title) + '</div><div class="rm">Completed ' + new Date(t.completedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '</div></div>' + priPill(t) + '<button class="dots" data-a="del" data-id="' + t.id + '" aria-label="Delete task">\u2715</button></div>').join('') : '<div class="none">No completed tasks yet.</div>') + '</div>';
}
function renderReport() {
  const l = state.tasks.filter(t => t.done && dayKey(t.completedAt) === ui.day).sort((a, b) => a.completedAt.localeCompare(b.completedAt)), s = state.stats;
  return '<div class="head"><div><h1>Report</h1><p class="sub">Your accomplishments, day by day.</p></div><label class="day mute">Day <input id="day" type="date" value="' + ui.day + '"></label></div>' +
    '<div class="card rep"><h3>' + l.length + ' task' + (l.length === 1 ? '' : 's') + ' completed</h3>' +
    (l.length ? '<ul>' + l.map(t => '<li>' + esc(t.title) + ' <span class="mute small">at ' + new Date(t.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</span></li>').join('') + '</ul>' : '<p class="mute">No tasks were completed on this day.</p>') + '</div>' +
    '<div class="card"><h3>Your decisions on suggestions</h3><div class="stats"><div><span>Accepted</span><b>' + s.accepted + '</b></div><div><span>Rejected</span><b>' + s.rejected + '</b></div><div><span>Modified</span><b>' + s.modified + '</b></div></div></div>';
}
function renderProfile() {
  const card = k => { const P = PROFILES[k], sel = ui.draft === k;
    return '<button class="pcard' + (sel ? ' sel' : '') + '" data-a="draft" data-p="' + k + '" aria-pressed="' + sel + '"><div class="ph"><span class="pico">' + P.ico + '</span><div><b>' + P.name + '</b><div class="mute">' + P.tag + '</div></div><span class="radio' + (sel ? ' on' : '') + '">' + (sel ? '\u2713' : '') + '</span></div><ul>' + P.feats.map(f => '<li>\u2713 ' + f + '</li>').join('') + '</ul>' + (state.profile === k ? '<div class="mute small">Current profile</div>' : '') + '</button>'; };
  return '<h1>Choose your planning style</h1><p class="sub">Personalize how your smart assistant helps you manage your tasks.</p><div class="pcards">' + card('structured') + card('flexible') + '</div>' +
    '<button class="yel big" data-a="confirmProfile"' + (ui.draft ? '' : ' disabled') + '>Confirm Profile</button><p class="mute small">\u24D8 Switching profiles changes your recommendations without deleting your existing tasks.</p><button class="out" data-a="reset">Reset app and start over</button>';
}

const LOGO = '<svg viewBox="0 0 64 64" width="84" height="84" role="img" aria-label="TaskFlow logo"><rect x="4" y="8" width="56" height="52" rx="16" fill="#ffc845"/><path d="M19 36l9 9 17-19" fill="none" stroke="#245044" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M49 3l2.3 5.2 5.2 2.3-5.2 2.3L49 18l-2.3-5.2-5.2-2.3 5.2-2.3z" fill="#245044"/><path d="M15 14l1.2 2.8 2.8 1.2-2.8 1.2L15 22l-1.2-2.8-2.8-1.2 2.8-1.2z" fill="#fff"/></svg>';
function renderWelcome() {
  const opt = (k, d) => { const P = PROFILES[k], sel = ui.draft === k;
    return '<button class="wopt' + (sel ? ' sel' : '') + '" data-a="draft" data-p="' + k + '" aria-pressed="' + sel + '"><span class="pico">' + P.ico + '</span><span class="wt"><b>' + P.name + '</b><span class="mute">' + d + '</span></span><span class="radio' + (sel ? ' on' : '') + '">' + (sel ? '\u2713' : '') + '</span></button>'; };
  return '<div class="wbox">' + LOGO + '<h1>Welcome to TaskFlow!</h1><p class="tag">Smart to-do, your way.</p>' +
    '<p class="sub">Everyone works differently. Let\u2019s find the planning style that works best for you.</p><h2>How do you prefer to manage your tasks?</h2>' +
    opt('structured', 'I prefer organized schedules, clear priorities, and deadlines.') + opt('flexible', 'I prefer working at my own pace and choosing tasks based on my available time.') +
    '<button class="yel big" data-a="confirmProfile"' + (ui.draft ? '' : ' disabled') + '>Get Started</button><p class="mute small">You can always change your planning style later.</p></div>';
}

function render() {
  const first = !state.profile;
  document.querySelector('.shell').classList.toggle('wel', first);
  if (first) { $('main').innerHTML = renderWelcome(); return; }
  document.querySelectorAll('.nav').forEach(b => b.classList.toggle('on', b.dataset.view === ui.view));
  const P = PROFILES[state.profile];
  $('chip').innerHTML = '<span class="av">' + P.name[0] + '</span><span><b>' + P.name + '</b><small>Current profile</small></span>';
  $('main').innerHTML = ({ home: renderHome, completed: renderCompleted, report: renderReport, profile: renderProfile })[ui.view]();
  if (ui.view === 'home') fillHome();
}

/* add and edit */
const dlg = $('dlg');
function openDlg(id) {
  ui.editingId = id || null; const t = id && state.tasks.find(x => x.id === id);
  $('dtitle').textContent = t ? 'Edit task' : 'Add task';
  $('fTitle').value = t ? t.title : ''; $('fNotes').value = t ? t.notes || '' : ''; $('fDue').value = t ? t.due || '' : ''; $('fMins').value = t ? t.mins || '' : ''; $('fPri').value = t ? t.priority : 'Medium';
  dlg.showModal();
}
$('tf').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('fTitle').value.trim(); if (!title) return;
  const f = { title, notes: $('fNotes').value.trim(), due: $('fDue').value || null, mins: Number($('fMins').value) || null, priority: $('fPri').value };
  if (ui.editingId) Object.assign(state.tasks.find(x => x.id === ui.editingId), f);
  else state.tasks.push(Object.assign({ id: 't' + Date.now() + Math.random().toString(36).slice(2, 6), done: false, created: new Date().toISOString(), completedAt: null }, f));
  dlg.close(); commit(); toast(ui.editingId ? 'Task updated.' : 'Task added.');
});
$('dCancel').addEventListener('click', () => dlg.close());

/* events */
document.addEventListener('click', e => {
  if (ui.menu && !e.target.closest('.mw')) { ui.menu = null; if ($('list')) fillList(); }
  const b = e.target.closest('[data-a],[data-view]'); if (!b) return;
  if (b.dataset.view) { ui.view = b.dataset.view; ui.modifying = false; ui.draft = state.profile; ui.menu = null; render(); return; }
  if (act[b.dataset.a]) act[b.dataset.a](b.dataset.id, b);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.menu) { ui.menu = null; if ($('list')) fillList(); } });
document.addEventListener('input', e => { if (e.target.id === 'minutes') { state.minutes = e.target.value; save(); fillRec(); fillList(); } });
document.addEventListener('change', e => {
  if (e.target.id === 'smartToggle') { state.smart = e.target.checked; ui.modifying = false; save(); render(); toast(state.smart ? 'Smart recommendations on.' : 'Smart recommendations off. You choose your own tasks.'); const t = $('smartToggle'); if (t) t.focus(); }
  if (e.target.id === 'sort') { ui.sort = e.target.value; fillList(); }
  if (e.target.id === 'day') { ui.day = e.target.value || today(); render(); }
});

render();
