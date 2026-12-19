const { open, save } = window.__TAURI__.dialog;
const { readTextFile, writeTextFile } = window.__TAURI__.fs;
const STORAGE_KEY = "tauri-sticky-memos";

const COLORS = [
  { id: "yellow", label: "黄色" },
  { id: "pink", label: "ピンク" },
  { id: "blue", label: "ブルー" },
  { id: "green", label: "グリーン" },
];
const VALID_COLORS = new Set(COLORS.map((c) => c.id));

const form = document.getElementById("memo-form");
const input = document.getElementById("memo-input");
const list = document.getElementById("memo-list");
const colorPicker = document.getElementById("color-picker");
const pickerButtons = Array.from(colorPicker.querySelectorAll(".color-swatch"));

let selectedColor = "yellow";

// 色が未設定（前回作成したメモなど）や不正な値なら黄色にする
function normalizeColor(color) {
  return VALID_COLORS.has(color) ? color : "yellow";
}

// 保存済みメモを読み込む
function loadMemos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// メモを保存する
function saveMemos(memos) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(memos));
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
  list.innerHTML = "";

  memos.forEach((memo) => {
    const memoColor = normalizeColor(memo.color);

    const card = document.createElement("div");
    card.className = `memo-card color-${memoColor}`;

    const text = document.createElement("div");
    text.textContent = memo.text;

    const footer = document.createElement("div");
    footer.className = "memo-footer";

    // 作成済みの付箋の色を変更するボタン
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
    card.appendChild(text);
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
  });
  saveMemos(memos);
  input.value = "";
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
updatePickerUI();
render();

const exportBtn = document.getElementById("export-btn");
const importBtn = document.getElementById("import-btn");

// 現在の付箋一覧を JSON ファイルとして保存する
exportBtn.addEventListener("click", async () => {
  const filePath = await save({
    defaultPath: "memos.json",
    filters: [{ name: "JSON ファイル", extensions: ["json"] }],
  });
  if (typeof filePath !== "string") return;

  await writeTextFile(filePath, JSON.stringify(memos, null, 2));
});

// JSON ファイルから付箋一覧を読み込む
importBtn.addEventListener("click", async () => {
  const selected = await open({
    multiple: false,
    filters: [{ name: "JSON ファイル", extensions: ["json"] }],
  });
  if (typeof selected !== "string") return;

  try {
    const content = await readTextFile(selected);
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed)) return;

    memos = parsed.map((item, idx) => ({
      id: typeof item?.id === "number" ? item.id : Date.now() + idx,
      text: typeof item?.text === "string" ? item.text : "",
      color: normalizeColor(item?.color),
    }));
    saveMemos(memos);
    render();
  } catch {
    // JSON として解釈できないファイルの場合は何もしない
  }
});