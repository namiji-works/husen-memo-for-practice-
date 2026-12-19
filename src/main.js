const { open, save } = window.__TAURI__.dialog;
const { readTextFile, writeTextFile } = window.__TAURI__.fs;
const STORAGE_KEY = "tauri-sticky-memos";
const SETTINGS_KEY = "tauri-sticky-settings";
const searchInput = document.getElementById("search-input");
const fontFamilySelect = document.getElementById("font-family-select");
const fontSizeSelect = document.getElementById("font-size-select");
const fmtBold = document.getElementById("fmt-bold");
const fmtItalic = document.getElementById("fmt-italic");
const fmtUnderline = document.getElementById("fmt-underline");
let searchQuery = "";
let activeTextarea = null;

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      fontFamily: ["sans", "serif", "mono"].includes(parsed.fontFamily)
        ? parsed.fontFamily
        : "sans",
      fontSize: ["sm", "md", "lg"].includes(parsed.fontSize)
        ? parsed.fontSize
        : "md",
    };
  } catch {
    return { fontFamily: "sans", fontSize: "md" };
  }
}

let settings = loadSettings();

function applySettings() {
  document.body.dataset.fontFamily = settings.fontFamily;
  document.body.dataset.fontSize = settings.fontSize;
  if (fontFamilySelect) fontFamilySelect.value = settings.fontFamily;
  if (fontSizeSelect) fontSizeSelect.value = settings.fontSize;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ストレージ書き込み不可時は無視
  }
}

if (fontFamilySelect) {
  fontFamilySelect.addEventListener("change", (e) => {
    settings.fontFamily = e.target.value;
    applySettings();
  });
}

if (fontSizeSelect) {
  fontSizeSelect.addEventListener("change", (e) => {
    settings.fontSize = e.target.value;
    applySettings();
  });
}

if (searchInput) {
  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    render();
  });
}

function wrapSelection(textarea, openTag, closeTag) {
  if (!textarea) return;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;
  const current = textarea.value;
  const selected = current.slice(start, end);
  const replacement = `${openTag}${selected}${closeTag}`;

  textarea.value = current.slice(0, start) + replacement + current.slice(end);
  textarea.focus();

  if (selected.length > 0) {
    textarea.setSelectionRange(start, start + replacement.length);
  } else {
    const cursorPos = start + openTag.length;
    textarea.setSelectionRange(cursorPos, cursorPos);
  }
}

function bindFormatButton(btn, openTag, closeTag) {
  if (!btn) return;
  btn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const target =
      activeTextarea ||
      document.querySelector(".memo-edit-input") ||
      input;
    if (target) {
      activeTextarea = target;
      wrapSelection(target, openTag, closeTag);
    }
  });
}

bindFormatButton(fmtBold, "<b>", "</b>");
bindFormatButton(fmtItalic, "<i>", "</i>");
bindFormatButton(fmtUnderline, "<u>", "</u>");

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatMemoHtml(rawText) {
  let safe = escapeHtml(rawText);
  safe = safe
    .replaceAll("&lt;b&gt;", "<b>")
    .replaceAll("&lt;/b&gt;", "</b>")
    .replaceAll("&lt;i&gt;", "<i>")
    .replaceAll("&lt;/i&gt;", "</i>")
    .replaceAll("&lt;u&gt;", "<u>")
    .replaceAll("&lt;/u&gt;", "</u>");
  return safe.replaceAll("\n", "<br>");
}

function getPlainText(rawText) {
  return String(rawText).replace(/<\/?(b|i|u)>/gi, "");
}

const COLORS = [
  { id: "yellow", label: "黄色" },
  { id: "pink", label: "ピンク" },
  { id: "blue", label: "ブルー" },
  { id: "green", label: "グリーン" },
];
const VALID_COLORS = new Set(COLORS.map((c) => c.id));

const form = document.getElementById("memo-form");
const input = document.getElementById("memo-input");
const reminderDateInput = document.getElementById("memo-reminder-date");
const reminderTimeInput = document.getElementById("memo-reminder-time");
const list = document.getElementById("memo-list");
const colorPicker = document.getElementById("color-picker");
const pickerButtons = Array.from(colorPicker.querySelectorAll(".color-swatch"));

function combineReminderDateTime(dateValue, timeValue) {
  if (!dateValue) return "";
  const time = timeValue || "09:00";
  return normalizeReminderAt(`${dateValue}T${time}`);
}

function splitReminderDateTime(reminderAt) {
  const normalized = normalizeReminderAt(reminderAt);
  if (!normalized) return { date: "", time: "" };
  const [date, time] = normalized.split("T");
  return { date, time };
}

if (input) {
  input.addEventListener("focus", () => {
    activeTextarea = input;
  });
}

let selectedColor = "yellow";
let editingId = null;

// 色が未設定（前回作成したメモなど）や不正な値なら黄色にする
function normalizeColor(color) {
  return VALID_COLORS.has(color) ? color : "yellow";
}

function normalizeReminderAt(value) {
  if (typeof value !== "string") return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return "";

  const [, yearPart, monthPart, dayPart, hourPart, minutePart] = match;
  const year = Number(yearPart);
  const month = Number(monthPart);
  const day = Number(dayPart);
  const hour = Number(hourPart);
  const minute = Number(minutePart);
  const date = new Date(year, month - 1, day, hour, minute);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return "";
  }
  return value;
}

// 保存済みメモを読み込む
function loadMemos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((memo, idx) => {
      const item = memo && typeof memo === "object" ? memo : {};
      return {
        id: typeof item.id === "number" ? item.id : Date.now() + idx,
        text: typeof item.text === "string" ? item.text : "",
        color: normalizeColor(item.color),
        reminderAt: normalizeReminderAt(item.reminderAt),
        notified: item.notified === true,
      };
    });
  } catch {
    return [];
  }
}

// メモを保存する
function saveMemos(memos) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(memos));
}

function getCurrentLocalDateTime() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

async function notifyReminder(memo) {
  const plainText = getPlainText(memo.text).trim() || "設定した時刻になりました。";
  const notifApi = window.__TAURI__?.notification;

  if (
    notifApi &&
    typeof notifApi.isPermissionGranted === "function" &&
    typeof notifApi.requestPermission === "function" &&
    typeof notifApi.sendNotification === "function"
  ) {
    let granted = await notifApi.isPermissionGranted();
    if (!granted) {
      granted = (await notifApi.requestPermission()) === "granted";
    }
    if (granted) {
      await notifApi.sendNotification({
        title: "付箋リマインダー",
        body: plainText,
      });
      return;
    }
  }

  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("付箋リマインダー", { body: plainText });
  }
}

function checkReminders() {
  const currentLocal = getCurrentLocalDateTime();
  const dueReminders = [];

  memos.forEach((memo) => {
    if (memo.reminderAt && !memo.notified && memo.reminderAt <= currentLocal) {
      memo.notified = true;
      dueReminders.push(memo);
    }
  });

  if (dueReminders.length > 0) {
    saveMemos(memos);
    render();
    dueReminders.forEach((memo) => {
      notifyReminder(memo).catch((error) => {
        console.error("リマインダー通知に失敗しました。", error);
      });
    });
  }
}

let memos = loadMemos();

// フォーム側の色ボタンの選択状態を更新する
function updatePickerUI() {
  pickerButtons.forEach((btn) => {
    const active = btn.dataset.color === selectedColor;
    btn.classList.toggle("is-selected", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

// フォームの色ボタンを押したとき
pickerButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedColor = normalizeColor(btn.dataset.color);
    updatePickerUI();
  });
});

// 画面に一覧を描画する
function render() {
  applySettings();
  list.innerHTML = "";

  const filteredMemos = memos.filter((memo) => {
    if (!searchQuery) return true;
    const plain = getPlainText(memo.text).toLowerCase();
    return plain.includes(searchQuery);
  });

  filteredMemos.forEach((memo) => {
    const memoColor = normalizeColor(memo.color);

    const card = document.createElement("div");
    card.className = `memo-card color-${memoColor}`;

    let bodyEl;
    let finishEditing = null;

    if (editingId === memo.id) {
      const editArea = document.createElement("textarea");
      editArea.className = "memo-edit-input";
      editArea.value = memo.text;
      editArea.rows = 3;

      editArea.addEventListener("focus", () => {
        activeTextarea = editArea;
      });

      let isFinished = false;

      const commitEdit = () => {
        if (isFinished) return;
        isFinished = true;
        if (activeTextarea === editArea) {
          activeTextarea = null;
        }
        const trimmed = editArea.value.trim();
        if (trimmed) {
          memo.text = trimmed;
          saveMemos(memos);
        }
        editingId = null;
        render();
      };
      finishEditing = commitEdit;

      const cancelEdit = () => {
        if (isFinished) return;
        isFinished = true;
        if (activeTextarea === editArea) {
          activeTextarea = null;
        }
        editingId = null;
        render();
      };

      editArea.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          cancelEdit();
        } else if (e.ctrlKey && e.key === "Enter") {
          e.preventDefault();
          commitEdit();
        }
      });

      editArea.addEventListener("blur", (e) => {
        const nextTarget = e.relatedTarget;
        if (
          nextTarget &&
          nextTarget.closest &&
          nextTarget.closest(".format-buttons, .memo-reminder-controls")
        ) {
          return;
        }
        commitEdit();
      });

      bodyEl = editArea;

      requestAnimationFrame(() => {
        activeTextarea = editArea;
        editArea.focus();
        const len = editArea.value.length;
        editArea.setSelectionRange(len, len);
      });
    } else {
      const text = document.createElement("div");
      text.className = "memo-text";
      text.innerHTML = formatMemoHtml(memo.text);
      text.title = "クリックして編集";
      text.addEventListener("click", () => {
        editingId = memo.id;
        render();
      });

      bodyEl = text;
    }

    const reminderRow = document.createElement("div");
    reminderRow.className = "memo-reminder";
    const reminderStatus = document.createElement("span");
    reminderStatus.textContent = memo.reminderAt
      ? `通知: ${memo.reminderAt.replace("T", " ")}${memo.notified ? "（通知済）" : ""}`
      : "通知なし";

    const reminderControls = document.createElement("div");
    reminderControls.className = "memo-reminder-controls";
    const { date: currentDate, time: currentTime } = splitReminderDateTime(memo.reminderAt);

    const reminderDateEditor = document.createElement("input");
    reminderDateEditor.type = "date";
    reminderDateEditor.className = "memo-reminder-input";
    reminderDateEditor.value = currentDate;
    reminderDateEditor.setAttribute("aria-label", "この付箋の通知日");

    const reminderTimeEditor = document.createElement("input");
    reminderTimeEditor.type = "time";
    reminderTimeEditor.className = "memo-reminder-input";
    reminderTimeEditor.value = currentTime;
    reminderTimeEditor.setAttribute("aria-label", "この付箋の通知時刻");

    const updateCardReminder = () => {
      memo.reminderAt = combineReminderDateTime(
        reminderDateEditor.value,
        reminderTimeEditor.value,
      );
      memo.notified = false;
      saveMemos(memos);
      if (finishEditing) {
        finishEditing();
      } else {
        render();
      }
    };

    const handleReminderBlur = (e) => {
      const nextTarget = e.relatedTarget;
      if (
        nextTarget &&
        nextTarget.closest &&
        nextTarget.closest(".memo-reminder-controls")
      ) {
        return;
      }
      if (finishEditing) finishEditing();
    };

    reminderDateEditor.addEventListener("change", updateCardReminder);
    reminderTimeEditor.addEventListener("change", updateCardReminder);
    reminderDateEditor.addEventListener("blur", handleReminderBlur);
    reminderTimeEditor.addEventListener("blur", handleReminderBlur);

    reminderControls.appendChild(reminderDateEditor);
    reminderControls.appendChild(reminderTimeEditor);

    if (memo.reminderAt) {
      const clearReminderButton = document.createElement("button");
      clearReminderButton.type = "button";
      clearReminderButton.textContent = "解除";
      clearReminderButton.setAttribute("aria-label", "通知を解除");
      clearReminderButton.addEventListener("click", () => {
        memo.reminderAt = "";
        memo.notified = false;
        saveMemos(memos);
        if (finishEditing) {
          finishEditing();
        } else {
          render();
        }
      });
      reminderControls.appendChild(clearReminderButton);
    }

    reminderRow.appendChild(reminderStatus);
    reminderRow.appendChild(reminderControls);

    const footer = document.createElement("div");
    footer.className = "memo-footer";

    const cardColors = document.createElement("div");
    cardColors.className = "card-colors";
    COLORS.forEach((color) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      const active = color.id === memoColor;
      swatch.className = `color-swatch color-${color.id}${active ? " is-selected" : ""}`;
      swatch.setAttribute("aria-label", `色を${color.label}に変更`);
      swatch.setAttribute("aria-pressed", String(active));
      swatch.addEventListener("click", () => {
        memo.color = color.id;
        saveMemos(memos);
        render();
      });
      cardColors.appendChild(swatch);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "delete-btn";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
      memos = memos.filter((m) => m.id !== memo.id);
      saveMemos(memos);
      render();
    });

    footer.appendChild(cardColors);
    footer.appendChild(delBtn);

    card.appendChild(bodyEl);
    card.appendChild(reminderRow);
    card.appendChild(footer);
    list.appendChild(card);
  });
}
// フォーム送信でメモを追加する
function addMemo() {
  const value = input.value.trim();
  if (!value) return;

  memos.unshift({
    id: Date.now(),
    text: value,
    color: selectedColor,
    reminderAt: combineReminderDateTime(
      reminderDateInput?.value || "",
      reminderTimeInput?.value || "",
    ),
    notified: false,
  });
  saveMemos(memos);
  input.value = "";
  if (reminderDateInput) reminderDateInput.value = "";
  if (reminderTimeInput) reminderTimeInput.value = "";
  render();
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  addMemo();
});

// Ctrl + Enter でも追加できるようにする
input.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key === "Enter") {
    addMemo();
  }
});

// 初回表示
applySettings();
updatePickerUI();
render();
checkReminders();
setInterval(checkReminders, 15000);

const exportBtn = document.getElementById("export-btn");
const importBtn = document.getElementById("import-btn");
const exportFormatSelect = document.getElementById("export-format-select");

function resolveExportFormat(filePath) {
  const lower = String(filePath).toLowerCase();
  if (lower.endsWith(".md")) return "md";
  if (lower.endsWith(".txt")) return "txt";
  if (lower.endsWith(".json")) return "json";
  const selected = exportFormatSelect?.value;
  return ["json", "md", "txt"].includes(selected) ? selected : "json";
}

function buildExportContent(filePath, items) {
  const format = resolveExportFormat(filePath);

  if (format === "md") {
    return items
      .map((memo, idx) => {
        const color = normalizeColor(memo.color);
        const header = `## メモ ${idx + 1} (${color})`;
        const body = String(memo.text)
          .replace(/\*\*([\s\S]*?)\*\*/g, "**$1**")
          .replace(/<b>([\s\S]*?)<\/b>/gi, "**$1**")
          .replace(/(?<!\*)\*(?!\*)([\s\S]*?)(?<!\*)\*(?!\*)/g, "*$1*")
          .replace(/<i>([\s\S]*?)<\/i>/gi, "*$1*");
        return `${header}\n\n${body}`;
      })
      .join("\n\n---\n\n");
  }

  if (format === "txt") {
    return items
      .map((memo, idx) => {
        const color = normalizeColor(memo.color);
        const plain = getPlainText(memo.text);
        return `[${idx + 1}] (${color})\n${plain}`;
      })
      .join("\n\n--------------------\n\n");
  }

  return JSON.stringify(items, null, 2);
}

function parseMarkdownMemos(content) {
  const blocks = content
    .split(/\n\s*---\s*\n/g)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks.map((block, idx) => {
    const lines = block.split(/\r?\n/);
    let color = "yellow";
    let bodyLines = lines;

    const headerMatch = lines[0]?.match(/^##\s+.*?\(([a-zA-Z]+)\)\s*$/);
    if (headerMatch) {
      color = normalizeColor(headerMatch[1].toLowerCase());
      bodyLines = lines.slice(1);
      if (bodyLines[0]?.trim() === "") {
        bodyLines = bodyLines.slice(1);
      }
    }

    const rawBody = bodyLines
      .join("\n")
      .replace(/\*\*([\s\S]*?)\*\*/g, "<b>$1</b>")
      .replace(/(?<!\*)\*(?!\*)([\s\S]*?)(?<!\*)\*(?!\*)/g, "<i>$1</i>")
      .trim();

    return {
      id: Date.now() + idx,
      text: rawBody,
      color,
    };
  });
}

function parseTextMemos(content) {
  const hasSeparator = /\n-{5,}\n/.test(content);
  const firstLine = content.split(/\r?\n/, 1)[0].trim();
  const hasMemoHeader = /^\[\d+\]\s*(?:\([a-zA-Z]+\))?\s*$/.test(firstLine);
  const blocks = (hasSeparator
    ? content.split(/\n-{5,}\n/g)
    : hasMemoHeader
      ? [content]
      : content.split(/\r?\n\r?\n/g)
  )
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks.map((block, idx) => {
    const lines = block.split(/\r?\n/);
    let color = "yellow";
    let bodyLines = lines;

    const headerMatch = lines[0]?.match(/^\[\d+\]\s*(?:\(([a-zA-Z]+)\))?\s*$/);
    if (headerMatch) {
      if (headerMatch[1]) {
        color = normalizeColor(headerMatch[1].toLowerCase());
      }
      bodyLines = lines.slice(1);
    }

    return {
      id: Date.now() + idx,
      text: bodyLines.join("\n").trim(),
      color,
    };
  });
}

function parseImportedMemos(filePath, content) {
  const lower = String(filePath).toLowerCase();

  if (lower.endsWith(".md")) {
    return parseMarkdownMemos(content);
  }
  if (lower.endsWith(".txt")) {
    return parseTextMemos(content);
  }

  const parsed = JSON.parse(content);
  if (!Array.isArray(parsed)) {
    throw new Error("JSON は配列である必要があります");
  }
  return parsed.map((item, idx) => ({
    id: typeof item?.id === "number" ? item.id : Date.now() + idx,
    text: typeof item?.text === "string" ? item.text : "",
    color: normalizeColor(item?.color),
    reminderAt: normalizeReminderAt(item?.reminderAt),
    notified: item?.notified === true,
  }));
}

// プルダウンで選んだ形式に合わせて付箋一覧を保存する
exportBtn.addEventListener("click", async () => {
  const selectedFormat = ["json", "md", "txt"].includes(exportFormatSelect?.value)
    ? exportFormatSelect.value
    : "json";

  const filePath = await save({
    defaultPath: `memos.${selectedFormat}`,
    filters: [
      { name: "JSON ファイル", extensions: ["json"] },
      { name: "Markdown ファイル", extensions: ["md"] },
      { name: "テキストファイル", extensions: ["txt"] },
    ],
  });
  if (typeof filePath !== "string") return;

  const content = buildExportContent(filePath, memos);
  await writeTextFile(filePath, content);
});

// JSON / Markdown / テキスト ファイルから付箋一覧を読み込む
importBtn.addEventListener("click", async () => {
  const selected = await open({
    multiple: false,
    filters: [
      { name: "対応ファイル (JSON / Markdown / テキスト)", extensions: ["json", "md", "txt"] },
      { name: "JSON ファイル", extensions: ["json"] },
      { name: "Markdown ファイル", extensions: ["md"] },
      { name: "テキストファイル", extensions: ["txt"] },
    ],
  });
  if (typeof selected !== "string") return;

  try {
    const content = await readTextFile(selected);
    const imported = parseImportedMemos(selected, content).filter((memo) => memo.text.length > 0);
    if (imported.length === 0) return;

    memos = imported;
    saveMemos(memos);
    render();
  } catch {
    // JSON として解釈できないファイルの場合は何もしない
  }
});