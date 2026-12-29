const TOPICS = [
  { id: "t1", title: "نامه‌ای که ۵۰ سال دیر رسید", desc: "راز یک نامه قدیمی در انباری خانه مادربزرگ" },
  { id: "t2", title: "آخرین کتاب‌فروشی زمین", desc: "در سال ۲۱۲۰ فقط یک نفر هنوز کتاب کاغذی می‌فروشد" },
  { id: "t3", title: "کارآگاه در تهران بارانی", desc: "یک پرونده مرموز در شبی که برق کل شهر رفته است" },
  { id: "t4", title: "مسافر قطار نیمه‌شب", desc: "دو غریبه در کوپه‌ای که مقصدش روی نقشه نیست" },
  { id: "t5", title: "کلید برنزی طبقه هفتم", desc: "ساختمانی که فقط شش طبقه دارد اما آسانسورش دکمه ۷ دارد" },
  { id: "t6", title: "شهری که کسی در آن نمی‌خوابد", desc: "داستان نویسنده‌ای که برای اولین بار خواب می‌بیند" }
];

const state = {
  mode: null, // "host" | "guest" | "demo"
  roomCode: "",
  myName: "",
  oppName: "",
  oppConnected: false,
  selectedTopic: TOPICS[0].title,
  wordGoal: 500,
  durationMin: 15,
  matchStarted: false,
  remainingSec: 15 * 60,
  timerId: null,
  bookTitle: "",
  chapters: [{ id: 1, title: "فصل اول", content: "" }],
  activeChapterId: 1,
  editorFontSize: 17,
  myWords: 0,
  oppWords: 0,
  oppTyping: false,
  isTyping: false,
  typingTimeout: null,
  demoInterval: null
};

// Networking (PeerJS P2P + BroadcastChannel fallback for same-browser tabs)
let peer = null;
let conn = null;
let bc = null;

// DOM Elements
const viewLobby = document.getElementById("view-lobby");
const viewRoom = document.getElementById("view-room");
const viewArena = document.getElementById("view-arena");
const connectionPill = document.getElementById("connection-pill");
const toastEl = document.getElementById("toast");

// Theme
(function initTheme() {
  const saved = localStorage.getItem("hamketab_theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", saved || (prefersDark ? "dark" : "light"));
})();

document.getElementById("theme-toggle").addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("hamketab_theme", next);
});

// Toast helper
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

// View switching
function showView(name) {
  viewLobby.hidden = name !== "lobby";
  viewRoom.hidden = name !== "room";
  viewArena.hidden = name !== "arena";
}

function setConnectionPill(text, visible = true) {
  connectionPill.textContent = text;
  connectionPill.hidden = !visible;
}

// Word count helper (supports Persian & English cleanly)
function countWords(text) {
  const cleaned = text
    .replace(/[#*_`>~—–-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(" ").filter(Boolean).length;
}

function getTotalWords() {
  return state.chapters.reduce((sum, ch) => sum + countWords(ch.content), 0);
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `HK-${code}`;
}

function normalizeCode(raw) {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!clean) return "";
  return clean.startsWith("HK-") ? clean : `HK-${clean}`;
}

function peerIdForRoom(code) {
  return `hamketab-v1-${code.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
}

// Send message over PeerJS and/or BroadcastChannel
function sendPeerMessage(payload) {
  const msg = { ...payload, sender: state.mode, ts: Date.now() };
  if (conn && conn.open) {
    try { conn.send(msg); } catch {}
  }
  if (bc) {
    try { bc.postMessage(msg); } catch {}
  }
}

function setupBroadcastChannel(code) {
  if (bc) bc.close();
  if (typeof BroadcastChannel === "undefined") return;
  bc = new BroadcastChannel(`hamketab-room-${code}`);
  bc.onmessage = (event) => {
    const data = event.data;
    if (!data || data.sender === state.mode) return;
    handleIncomingMessage(data);
  };
}

function cleanupNetwork() {
  if (conn) { try { conn.close(); } catch {} conn = null; }
  if (peer) { try { peer.destroy(); } catch {} peer = null; }
  if (bc) { try { bc.close(); } catch {} bc = null; }
  if (state.demoInterval) { clearInterval(state.demoInterval); state.demoInterval = null; }
  if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
}

// Create Room (Host)
document.getElementById("create-room-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("host-name").value.trim();
  if (!name) return;

  cleanupNetwork();
  state.mode = "host";
  state.myName = name;
  state.oppName = "";
  state.oppConnected = false;
  state.roomCode = generateRoomCode();
  state.matchStarted = false;

  enterRoomUI();
  setupBroadcastChannel(state.roomCode);

  if (typeof Peer !== "undefined") {
    setConnectionPill("در حال ساخت اتاق...");
    peer = new Peer(peerIdForRoom(state.roomCode));

    peer.on("open", () => {
      setConnectionPill(`اتاق ${state.roomCode} آنلاین`);
      showToast("اتاق ساخته شد! کد یا لینک را برای رقیبت بفرست.");
    });

    peer.on("connection", (incomingConn) => {
      conn = incomingConn;
      conn.on("data", handleIncomingMessage);
      conn.on("open", () => {
        sendPeerMessage({
          type: "room_sync",
          hostName: state.myName,
          topic: state.selectedTopic,
          wordGoal: state.wordGoal,
          durationMin: state.durationMin
        });
      });
      conn.on("close", () => {
        state.oppConnected = false;
        updatePlayersUI();
        showToast("اتصال رقیب قطع شد.");
      });
    });

    peer.on("error", () => {
      setConnectionPill(`اتاق ${state.roomCode} (حالت محلی)`);
    });
  }
});

// Join Room (Guest)
document.getElementById("join-room-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("guest-name").value.trim();
  const code = normalizeCode(document.getElementById("join-code").value);
  if (!name || !code) return;

  cleanupNetwork();
  state.mode = "guest";
  state.myName = name;
  state.roomCode = code;
  state.oppName = "در حال اتصال به میزبان...";
  state.oppConnected = false;
  state.matchStarted = false;

  enterRoomUI();
  setupBroadcastChannel(state.roomCode);
  sendPeerMessage({ type: "guest_hello", guestName: state.myName });

  if (typeof Peer !== "undefined") {
    setConnectionPill("در حال اتصال به اتاق...");
    peer = new Peer();

    peer.on("open", () => {
      conn = peer.connect(peerIdForRoom(state.roomCode), { reliable: true });
      conn.on("open", () => {
        setConnectionPill(`متصل به ${state.roomCode}`);
        sendPeerMessage({ type: "guest_hello", guestName: state.myName });
      });
      conn.on("data", handleIncomingMessage);
      conn.on("close", () => {
        state.oppConnected = false;
        updatePlayersUI();
        showToast("اتصال با میزبان قطع شد.");
      });
    });

    peer.on("error", () => {
      showToast("اتاق پیدا نشد یا میزبان آنلاین نیست. کد اتاق را بررسی کن.");
      setConnectionPill("خطای اتصال");
    });
  }
});

// Demo Mode (Practice vs Simulated Opponent)
document.getElementById("start-demo-btn").addEventListener("click", () => {
  cleanupNetwork();
  state.mode = "demo";
  state.myName = document.getElementById("host-name").value.trim() || "شما";
  state.oppName = "نیما (رقیب آزمایشی)";
  state.oppConnected = true;
  state.roomCode = "DEMO-01";
  state.matchStarted = false;

  enterRoomUI();
  setConnectionPill("حالت آزمایشی");
  showToast("موضوع و زمان را انتخاب کن و مسابقه آزمایشی را شروع کن!");
});

// Incoming P2P / Broadcast Messages
function handleIncomingMessage(msg) {
  switch (msg.type) {
    case "guest_hello":
      if (state.mode === "host") {
        state.oppName = msg.guestName || "رقیب";
        state.oppConnected = true;
        updatePlayersUI();
        showToast(`${state.oppName} وارد اتاق شد!`);
        sendPeerMessage({
          type: "room_sync",
          hostName: state.myName,
          topic: state.selectedTopic,
          wordGoal: state.wordGoal,
          durationMin: state.durationMin
        });
      }
      break;

    case "room_sync":
      if (state.mode === "guest") {
        state.oppName = msg.hostName || "میزبان";
        state.oppConnected = true;
        state.selectedTopic = msg.topic || state.selectedTopic;
        state.wordGoal = msg.wordGoal || state.wordGoal;
        state.durationMin = msg.durationMin || state.durationMin;
        document.getElementById("setting-word-goal").value = String(state.wordGoal);
        document.getElementById("setting-duration").value = String(state.durationMin);
        renderTopics();
        updatePlayersUI();
      }
      break;

    case "start_match":
      state.selectedTopic = msg.topic || state.selectedTopic;
      state.wordGoal = msg.wordGoal || state.wordGoal;
      state.durationMin = msg.durationMin || state.durationMin;
      launchArena();
      break;

    case "status_update":
      state.oppWords = Number(msg.wordCount) || 0;
      state.oppTyping = Boolean(msg.isTyping);
      updateOpponentUI();
      break;

    case "finish_match":
      if (typeof msg.wordCount === "number") {
        state.oppWords = msg.wordCount;
      }
      state.oppTyping = false;
      updateOpponentUI();
      openResultModal("رقیب پایان مسابقه را اعلام کرد!");
      break;
  }
}

// Room UI
function enterRoomUI() {
  showView("room");
  document.getElementById("display-room-code").textContent = state.roomCode;
  renderTopics();
  updatePlayersUI();

  const isGuest = state.mode === "guest";
  document.getElementById("setting-word-goal").disabled = isGuest;
  document.getElementById("setting-duration").disabled = isGuest;
  document.getElementById("custom-topic-input").disabled = isGuest;
  document.getElementById("apply-custom-topic-btn").disabled = isGuest;
  document.getElementById("topic-sync-hint").textContent = isGuest
    ? "میزبان در حال انتخاب موضوع و تنظیمات مسابقه است..."
    : "انتخاب موضوع به‌صورت زنده برای هر دو نفر نمایش داده می‌شود";
}

function updatePlayersUI() {
  const hostNameEl = document.getElementById("room-host-name");
  const guestNameEl = document.getElementById("room-guest-name");
  const guestSubEl = document.getElementById("room-guest-sub");
  const guestCard = document.getElementById("player-guest-card");
  const guestDot = document.getElementById("guest-dot");
  const startBtn = document.getElementById("start-match-btn");

  if (state.mode === "host" || state.mode === "demo") {
    hostNameEl.textContent = state.myName;
    if (state.oppConnected) {
      guestNameEl.textContent = state.oppName;
      guestSubEl.textContent = "آماده برای شروع مسابقه";
      guestCard.classList.add("connected");
      guestDot.classList.add("online");
      startBtn.disabled = false;
      startBtn.textContent = "شروع مسابقه نوشتن!";
    } else {
      guestNameEl.textContent = "در انتظار پیوستن رقیب...";
      guestSubEl.textContent = "کد یا لینک اتاق را برای دوستت بفرست";
      guestCard.classList.remove("connected");
      guestDot.classList.remove("online");
      startBtn.disabled = true;
      startBtn.textContent = "در انتظار ورود رقیب...";
    }
  } else {
    hostNameEl.textContent = state.oppConnected ? state.oppName : "در حال اتصال به میزبان...";
    guestNameEl.textContent = state.myName;
    guestSubEl.textContent = state.oppConnected ? "متصل به اتاق" : "در حال برقراری ارتباط...";
    guestCard.classList.toggle("connected", state.oppConnected);
    guestDot.classList.toggle("online", state.oppConnected);
    startBtn.disabled = true;
    startBtn.textContent = "در انتظار شروع مسابقه توسط میزبان...";
  }
}

function renderTopics() {
  const grid = document.getElementById("topic-grid");
  grid.innerHTML = "";
  for (const topic of TOPICS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `topic-card ${state.selectedTopic === topic.title ? "selected" : ""}`;
    btn.disabled = state.mode === "guest";
    btn.innerHTML = `<strong>${topic.title}</strong><span>${topic.desc}</span>`;
    btn.addEventListener("click", () => {
      state.selectedTopic = topic.title;
      renderTopics();
      syncRoomSettings();
    });
    grid.appendChild(btn);
  }
}

function syncRoomSettings() {
  if (state.mode !== "host") return;
  sendPeerMessage({
    type: "room_sync",
    hostName: state.myName,
    topic: state.selectedTopic,
    wordGoal: state.wordGoal,
    durationMin: state.durationMin
  });
}

document.getElementById("apply-custom-topic-btn").addEventListener("click", () => {
  const input = document.getElementById("custom-topic-input");
  const val = input.value.trim();
  if (!val) return;
  state.selectedTopic = val;
  renderTopics();
  syncRoomSettings();
  showToast(`موضوع «${val}» انتخاب شد.`);
});

document.getElementById("setting-word-goal").addEventListener("change", (e) => {
  state.wordGoal = Number(e.target.value);
  syncRoomSettings();
});

document.getElementById("setting-duration").addEventListener("change", (e) => {
  state.durationMin = Number(e.target.value);
  syncRoomSettings();
});

document.getElementById("copy-code-btn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(state.roomCode);
    showToast("کد اتاق کپی شد!");
  } catch {
    showToast(`کد اتاق: ${state.roomCode}`);
  }
});

document.getElementById("copy-link-btn").addEventListener("click", async () => {
  const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(state.roomCode)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast("لینک دعوت کپی شد! برای دوستت بفرست.");
  } catch {
    showToast("لینک آماده است.");
  }
});

document.getElementById("leave-room-btn").addEventListener("click", () => {
  cleanupNetwork();
  setConnectionPill("", false);
  showView("lobby");
});

document.getElementById("start-match-btn").addEventListener("click", () => {
  if (state.mode === "host") {
    sendPeerMessage({
      type: "start_match",
      topic: state.selectedTopic,
      wordGoal: state.wordGoal,
      durationMin: state.durationMin
    });
  }
  launchArena();
});

// Launch Writing Arena
function launchArena() {
  state.matchStarted = true;
  state.remainingSec = state.durationMin * 60;
  state.myWords = 0;
  state.oppWords = 0;
  state.oppTyping = false;
  state.bookTitle = state.selectedTopic;
  state.chapters = [{ id: 1, title: "فصل اول", content: "" }];
  state.activeChapterId = 1;

  showView("arena");
  document.getElementById("arena-topic-title").textContent = state.selectedTopic;
  document.getElementById("opp-name-display").textContent = state.oppName || "رقیب";
  document.getElementById("stat-goal").textContent = String(state.wordGoal);
  document.getElementById("book-title-input").value = state.bookTitle;

  renderChapters();
  loadActiveChapter();
  updateEditorStats();
  updateOpponentUI();
  startCountdown();

  if (state.mode === "demo") {
    startDemoOpponent();
  }
}

function startCountdown() {
  clearInterval(state.timerId);
  renderTimer();
  state.timerId = setInterval(() => {
    state.remainingSec = Math.max(0, state.remainingSec - 1);
    renderTimer();
    if (state.remainingSec === 0) {
      clearInterval(state.timerId);
      openResultModal("زمان مسابقه به پایان رسید!");
    }
  }, 1000);
}

function renderTimer() {
  const total = state.remainingSec;
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");

  let text = `${mm}:${ss}`;
  if (days > 0) {
    text = `${days}d ${hh}:${mm}:${ss}`;
  } else if (hours > 0) {
    text = `${hh}:${mm}:${ss}`;
  }
  document.getElementById("arena-timer").textContent = text;
}

function startDemoOpponent() {
  clearInterval(state.demoInterval);
  let burst = true;
  state.demoInterval = setInterval(() => {
    if (!state.matchStarted) return;
    if (Math.random() < 0.28) burst = !burst;
    state.oppTyping = burst;
    if (burst && state.oppWords < state.wordGoal + 80) {
      state.oppWords += Math.floor(Math.random() * 4) + 1;
    }
    updateOpponentUI();
  }, 1400);
}

// Chapters
function getActiveChapter() {
  return state.chapters.find((c) => c.id === state.activeChapterId) || state.chapters[0];
}

function renderChapters() {
  const list = document.getElementById("chapter-list");
  list.innerHTML = "";
  for (const ch of state.chapters) {
    const li = document.createElement("li");
    li.className = `chapter-item ${ch.id === state.activeChapterId ? "active" : ""}`;
    li.innerHTML = `<span>${ch.title || "بدون عنوان"}</span><small>${countWords(ch.content)} کلمه</small>`;
    li.addEventListener("click", () => {
      state.activeChapterId = ch.id;
      renderChapters();
      loadActiveChapter();
    });
    list.appendChild(li);
  }
}

function loadActiveChapter() {
  const ch = getActiveChapter();
  document.getElementById("chapter-title-input").value = ch.title;
  document.getElementById("book-editor").value = ch.content;
}

document.getElementById("add-chapter-btn").addEventListener("click", () => {
  const nextNum = state.chapters.length + 1;
  const newChapter = { id: Date.now(), title: `فصل ${nextNum}`, content: "" };
  state.chapters.push(newChapter);
  state.activeChapterId = newChapter.id;
  renderChapters();
  loadActiveChapter();
  document.getElementById("book-editor").focus();
});

// Editor input & live typing broadcast
const editorEl = document.getElementById("book-editor");
const chapterTitleEl = document.getElementById("chapter-title-input");
const bookTitleEl = document.getElementById("book-title-input");

bookTitleEl.addEventListener("input", () => {
  state.bookTitle = bookTitleEl.value;
});

chapterTitleEl.addEventListener("input", () => {
  const ch = getActiveChapter();
  ch.title = chapterTitleEl.value;
  renderChapters();
});

editorEl.addEventListener("input", () => {
  const ch = getActiveChapter();
  ch.content = editorEl.value;
  updateEditorStats();
  renderChapters();
  saveDraftLocally();
  broadcastTypingStatus(true);

  clearTimeout(state.typingTimeout);
  state.typingTimeout = setTimeout(() => {
    broadcastTypingStatus(false);
  }, 1800);
});

function broadcastTypingStatus(isTyping) {
  state.isTyping = isTyping;
  if (state.mode === "host" || state.mode === "guest") {
    sendPeerMessage({
      type: "status_update",
      isTyping,
      wordCount: state.myWords
    });
  }
}

function updateEditorStats() {
  const text = editorEl.value;
  state.myWords = getTotalWords();
  const totalChars = state.chapters.reduce((s, c) => s + c.content.length, 0);
  const paras = text.split(/\n+/).filter((p) => p.trim().length > 0).length;
  const readMin = Math.max(1, Math.ceil(state.myWords / 200));

  document.getElementById("stat-words").textContent = String(state.myWords);
  document.getElementById("stat-chars").textContent = String(totalChars);
  document.getElementById("stat-paras").textContent = String(paras);
  document.getElementById("stat-readtime").textContent = state.myWords === 0 ? "0" : String(readMin);

  updateOpponentUI();
}

function updateOpponentUI() {
  const badge = document.getElementById("opp-typing-badge");
  const typingText = document.getElementById("opp-typing-text");
  badge.classList.toggle("active", state.oppTyping);
  badge.classList.toggle("idle", !state.oppTyping);
  typingText.textContent = state.oppTyping ? "در حال نوشتن..." : "متوقف / در حال فکر کردن";

  document.getElementById("opp-words-display").textContent = String(state.oppWords);
  document.getElementById("my-words-mini").textContent = String(state.myWords);

  const oppPct = Math.min(100, Math.round((state.oppWords / state.wordGoal) * 100));
  const myPct = Math.min(100, Math.round((state.myWords / state.wordGoal) * 100));

  document.getElementById("opp-percent-display").textContent = `${oppPct}%`;
  document.getElementById("my-percent-display").textContent = `${myPct}%`;
  document.getElementById("opp-progress-fill").style.width = `${oppPct}%`;
  document.getElementById("my-progress-fill").style.width = `${myPct}%`;

  const leadEl = document.getElementById("lead-indicator");
  const diff = state.myWords - state.oppWords;
  if (diff > 0) {
    leadEl.textContent = `آفرین! ${diff} کلمه از رقیب جلوتری`;
  } else if (diff < 0) {
    leadEl.textContent = `رقیب ${Math.abs(diff)} کلمه جلوتر است — سرعتت را بیشتر کن!`;
  } else {
    leadEl.textContent = state.myWords === 0 ? "مساوی هستید — شروع کن به نوشتن!" : "شانه به شانه مساوی هستید!";
  }
}

function saveDraftLocally() {
  try {
    localStorage.setItem(
      "hamketab_last_draft",
      JSON.stringify({
        title: state.bookTitle,
        topic: state.selectedTopic,
        chapters: state.chapters,
        updatedAt: Date.now()
      })
    );
    const status = document.getElementById("autosave-status");
    status.textContent = "ذخیره شد ✓";
    setTimeout(() => { status.textContent = "ذخیره خودکار فعال"; }, 1200);
  } catch {}
}

// Formatting Toolbar
document.querySelectorAll("[data-format]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const type = btn.dataset.format;
    const start = editorEl.selectionStart;
    const end = editorEl.selectionEnd;
    const selected = editorEl.value.slice(start, end);
    let replacement = "";

    switch (type) {
      case "heading": replacement = `\n## ${selected || "سرتیتر بخش"}\n`; break;
      case "bold": replacement = `**${selected || "متن پررنگ"}**`; break;
      case "italic": replacement = `*${selected || "متن کج"}*`; break;
      case "quote": replacement = `«${selected || "جمله نقل‌قول"}»`; break;
      case "dialogue": replacement = `\n— ${selected || "دیالوگ شخصیت..."}`; break;
      case "scene": replacement = `\n\n***\n\n`; break;
    }

    editorEl.setRangeText(replacement, start, end, "end");
    editorEl.focus();
    editorEl.dispatchEvent(new Event("input"));
  });
});

document.getElementById("font-inc-btn").addEventListener("click", () => {
  state.editorFontSize = Math.min(26, state.editorFontSize + 2);
  editorEl.style.fontSize = `${state.editorFontSize}px`;
});

document.getElementById("font-dec-btn").addEventListener("click", () => {
  state.editorFontSize = Math.max(13, state.editorFontSize - 2);
  editorEl.style.fontSize = `${state.editorFontSize}px`;
});

document.getElementById("focus-mode-btn").addEventListener("click", (e) => {
  const on = document.body.classList.toggle("focus-mode");
  e.target.textContent = on ? "خروج از حالت تمرکز" : "حالت تمرکز";
});

// Export book as Markdown
function exportBook() {
  const title = state.bookTitle.trim() || state.selectedTopic || "کتاب همکتاب";
  const body = state.chapters
    .map((ch) => `## ${ch.title}\n\n${ch.content.trim()}`)
    .join("\n\n---\n\n");
  const fullText = `# ${title}\n\nنویسنده: ${state.myName}\nموضوع مسابقه: ${state.selectedTopic}\nتعداد کلمات: ${state.myWords}\n\n${body}\n`;

  const blob = new Blob([fullText], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/\s+/g, "-")}.md`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("فایل کتاب دانلود شد!");
}

document.getElementById("export-book-btn").addEventListener("click", exportBook);
document.getElementById("modal-download-btn").addEventListener("click", exportBook);

// Finish Match Modal
const resultModal = document.getElementById("result-modal");

function openResultModal(customSubtitle) {
  state.matchStarted = false;
  clearInterval(state.timerId);
  clearInterval(state.demoInterval);

  document.getElementById("res-my-name").textContent = state.myName || "شما";
  document.getElementById("res-opp-name").textContent = state.oppName || "رقیب";
  document.getElementById("res-my-words").textContent = String(state.myWords);
  document.getElementById("res-opp-words").textContent = String(state.oppWords);

  let outcome = "مساوی شدید! هر دو عالی نوشتید.";
  if (state.myWords > state.oppWords) outcome = "تبریک! شما برنده این مسابقه نویسندگی شدید 🏆";
  else if (state.myWords < state.oppWords) outcome = `${state.oppName} در تعداد کلمات جلوتر بود — دور بعدی مال توست!`;

  document.getElementById("result-subtitle").textContent = customSubtitle ? `${customSubtitle} — ${outcome}` : outcome;
  if (!resultModal.open) resultModal.showModal();
}

document.getElementById("finish-match-btn").addEventListener("click", () => {
  sendPeerMessage({ type: "finish_match", wordCount: state.myWords });
  openResultModal();
});

document.getElementById("modal-continue-btn").addEventListener("click", () => {
  resultModal.close();
});

document.getElementById("modal-home-btn").addEventListener("click", () => {
  resultModal.close();
  document.body.classList.remove("focus-mode");
  cleanupNetwork();
  setConnectionPill("", false);
  showView("lobby");
});

document.getElementById("brand-home").addEventListener("click", (e) => {
  e.preventDefault();
  if (state.matchStarted && !confirm("از مسابقه خارج شوی؟")) return;
  document.body.classList.remove("focus-mode");
  cleanupNetwork();
  setConnectionPill("", false);
  showView("lobby");
});

// Auto-fill room code from URL (?room=HK-XXXX)
(function checkInviteLink() {
  const params = new URLSearchParams(window.location.search);
  const room = params.get("room");
  if (room) {
    document.getElementById("join-code").value = room;
    document.getElementById("guest-name").focus();
    showToast(`کد اتاق ${room} آماده است — نامت را بنویس و وارد شو!`);
  }
})();
