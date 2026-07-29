const { invoke, convertFileSrc } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const { getCurrentWindow } = window.__TAURI__.window;


const appWindow = getCurrentWindow();

// State
let state = {
  markdown: "",
  currentFilePath: null,
  isReadOnly: false,
  isRawMode: false,
  isStealth: false,
  isPinned: false,
  isDirty: false,
  theme: "dark",
  stealthBgOpacity: "0.2",
};

let fileHistory = [];

// DOM References
const viewer = document.getElementById("viewer");
const editor = document.getElementById("editor");
const fileLabel = document.getElementById("file-label");
const badgeReadonly = document.getElementById("badge-readonly");
const ctxMenu = document.getElementById("context-menu");
const shortcutsModal = document.getElementById("shortcuts-modal");
const btnCloseShortcuts = document.getElementById("modal-btn-close-shortcuts");
const ctxHelp = document.getElementById("ctx-help");
const hljsTheme = document.getElementById("hljs-theme");


const btnBack = document.getElementById("btn-back");
const btnOpen = document.getElementById("btn-open");
const btnNew = document.getElementById("btn-new");
const btnSave = document.getElementById("btn-save");
const btnLock = document.getElementById("btn-readonly-toggle");
const btnEdit = document.getElementById("btn-raw-toggle");
const btnStealth = document.getElementById("btn-stealth");
const btnPin = document.getElementById("btn-pin");
const btnTheme = document.getElementById("btn-theme");
const btnClose = document.getElementById("btn-close");
const titlebar = document.querySelector(".titlebar");

// Image Path Resolver
function resolveImagePath(src) {
  // Web URLs and base64 strings pass through unchanged
  if (/^(https?:\/\/|data:|blob:)/i.test(src)) {
    return src;
  }

  let absolutePath = src;

  // If path is relative, append it to current markdown file's directory
  if (state.currentFilePath && !src.startsWith("/") && !/^[a-zA-Z]:[\\/]/.test(src)) {
    const lastIdx = Math.max(
      state.currentFilePath.lastIndexOf("/"),
      state.currentFilePath.lastIndexOf("\\")
    );
    const baseDir = state.currentFilePath.substring(0, lastIdx);
    absolutePath = `${baseDir}/${src.replace(/^\.\//, "")}`;
  }

  // Convert Windows backslashes to forward slashes before asset conversion
  absolutePath = absolutePath.replace(/\\/g, "/");

  return convertFileSrc(absolutePath);
}


function resolveLocalImagePath(relativeImgPath, currentFilePath) {
  // Ignore HTTP/HTTPS, Data URIs, or already converted asset URLs
  if (!relativeImgPath || /^(https?:\/\/|data:|asset:\/\/)/i.test(relativeImgPath)) {
    return relativeImgPath;
  }

  // If the file is unsaved, return as-is
  if (!currentFilePath) return relativeImgPath;

  const cleanDoc = currentFilePath.replace(/\\/g, "/");
  const cleanImg = relativeImgPath.replace(/\\/g, "/");

  // If the image path is already absolute (e.g. C:/... or /Users/...)
  if (/^[a-zA-Z]:/.test(cleanImg) || cleanImg.startsWith("/")) {
    return convertFileSrc(cleanImg);
  }

  // Extract base directory of the markdown file
  const docDir = cleanDoc.substring(0, cleanDoc.lastIndexOf("/"));
  const rawCombined = `${docDir}/${cleanImg}`;

  // Preserve Windows drive letters (e.g., C:)
  let drivePrefix = "";
  let pathWithoutDrive = rawCombined;
  const driveMatch = rawCombined.match(/^([a-zA-Z]:)/);
  if (driveMatch) {
    drivePrefix = driveMatch[1];
    pathWithoutDrive = rawCombined.substring(drivePrefix.length);
  }

  // Resolve '.' and '..' segments
  const parts = pathWithoutDrive.split("/");
  const stack = [];

  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(part);
    }
  }

  const isPosixAbsolute = rawCombined.startsWith("/") && !drivePrefix;
  const absolutePath = `${drivePrefix}${isPosixAbsolute ? "/" : "/"}${stack.join("/")}`;

  return convertFileSrc(absolutePath);
}


// Custom Marked Renderer
// const renderer = new marked.Renderer();
// renderer.image = ({ href, title, text }) => {
//   const resolvedSrc = resolveImagePath(href);
//   const titleAttr = title ? `title="${title}"` : "";
//   return `<img src="${resolvedSrc}" alt="${text || ''}" ${titleAttr} style="max-width: 100%; border-radius: 6px; margin: 8px 0;" />`;
// };
// marked.use({ renderer });


// Custom renderer override for image tokens
const imageResolverExtension = {
  renderer: {
    image(token) {
      // Handles both Marked v12+ token objects and legacy argument signatures
      const href = typeof token === "object" ? token.href : arguments[0];
      const title = typeof token === "object" ? token.title : arguments[1];
      const text = typeof token === "object" ? token.text : arguments[2];

      const resolvedSrc = resolveLocalImagePath(href, state.currentFilePath);

      return `<img src="${resolvedSrc}" alt="${text || ''}" ${title ? `title="${title}"` : ''} />`;
    }
  }
};

marked.use(imageResolverExtension);

// Show Custom Context Menu
document.addEventListener("contextmenu", (e) => {
  e.preventDefault();

  const { clientX: x, clientY: y } = e;
  
  // Prevent menu from overflowing screen edges
  const maxX = window.innerWidth - ctxMenu.offsetWidth - 10;
  const maxY = window.innerHeight - ctxMenu.offsetHeight - 10;

  ctxMenu.style.left = `${Math.min(x, maxX)}px`;
  ctxMenu.style.top = `${Math.min(y, maxY)}px`;
  ctxMenu.classList.remove("hidden");
});

// Hide Context Menu on click outside
document.addEventListener("click", (e) => {
  if (!ctxMenu.contains(e.target)) {
    ctxMenu.classList.add("hidden");
  }
});

// Context Menu Action Handlers
document.getElementById("ctx-cut").onclick = () => {
  document.execCommand("cut");
  ctxMenu.classList.add("hidden");
};

document.getElementById("ctx-copy").onclick = () => {
  document.execCommand("copy");
  ctxMenu.classList.add("hidden");
};

document.getElementById("ctx-paste").onclick = async () => {
  if (state.isRawMode && !state.isReadOnly) {
    const text = await navigator.clipboard.readText();
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.value = editor.value.substring(0, start) + text + editor.value.substring(end);
    state.markdown = editor.value;
    state.isDirty = true;
    updateUI();
  }
  ctxMenu.classList.add("hidden");
};

document.getElementById("ctx-selectall").onclick = () => {
  if (state.isRawMode) {
    editor.select();
  } else {
    const range = document.createRange();
    range.selectNodeContents(viewer);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
  ctxMenu.classList.add("hidden");
};

document.getElementById("ctx-edit").onclick = () => {
  state.isRawMode = !state.isRawMode;
  updateUI();
  ctxMenu.classList.add("hidden");
};

document.getElementById("ctx-save").onclick = async () => {
  await handleSave();
  ctxMenu.classList.add("hidden");
};

// Titlebar Mouse Controls
titlebar.addEventListener("mousedown", async (e) => {
  if (e.target.tagName !== "BUTTON" && e.button === 0) {
    try {
      await appWindow.startDragging();
    } catch (_) {}
  }
});

titlebar.addEventListener("dblclick", async (e) => {
  if (e.target.tagName !== "BUTTON") {
    try {
      await appWindow.toggleMaximize();
    } catch (_) {}
  }
});

// Markdown Renderer
function renderMarkdown(md) {
  let html = marked.parse(md);
  html = html.replace(/\[NOTE\]/g, '<span class="badge-note">NOTE</span>');
  html = html.replace(/\[ISSUE\]/g, '<span class="badge-issue">ISSUE</span>');
  html = html.replace(/\[PRAISE\]/g, '<span class="badge-praise">PRAISE</span>');
  html = html.replace(/\[SUGGESTION\]/g, '<span class="badge-suggestion">SUGGESTION</span>');
  return html;
}

function updateUI() {
  if (state.isRawMode) {
    viewer.classList.add("hidden");
    editor.classList.remove("hidden");
    editor.value = state.markdown;
    editor.readOnly = state.isReadOnly;
  } else {
    editor.classList.add("hidden");
    viewer.classList.remove("hidden");
    viewer.innerHTML = renderMarkdown(state.markdown);

    viewer.querySelectorAll("pre code").forEach((block) => {
      hljs.highlightElement(block);
    });
  }

  if (state.isReadOnly) {
    badgeReadonly.classList.remove("hidden");
    btnLock.classList.add("active");
  } else {
    badgeReadonly.classList.add("hidden");
    btnLock.classList.remove("active");
  }

  btnEdit.classList.toggle("active", state.isRawMode);
  btnStealth.classList.toggle("active", state.isStealth);
  btnPin.classList.toggle("active", state.isPinned);

  let filename = state.currentFilePath
    ? state.currentFilePath.split("/").pop().split("\\").pop()
    : "Untitled.md";

  if (state.isDirty) {
    filename += " *";
  }

  fileLabel.textContent = filename;
  btnBack.disabled = fileHistory.length === 0;
}

// Unsaved Changes Guard
function confirmDiscardUnsaved() {
  if (!state.isDirty) return true;
  return confirm("You have unsaved changes. Are you sure you want to discard them?");
}

function pushHistory() {
  if (state.currentFilePath || state.markdown) {
    fileHistory.push({
      path: state.currentFilePath,
      content: state.markdown,
      isReadOnly: state.isReadOnly
    });
  }
}

function insertFormatting(prefix, suffix = "") {
  if (state.isReadOnly) return;
  if (!state.isRawMode) {
    state.isRawMode = true;
  }

  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  const text = editor.value;
  const selectedText = text.substring(start, end);
  
  const replacement = prefix + selectedText + suffix;
  state.markdown = text.substring(0, start) + replacement + text.substring(end);
  editor.value = state.markdown;
  state.isDirty = true;
  updateUI();
}

// Handlers
// Custom Modal Promise Helper
function showConfirm(message = "You have unsaved changes. Are you sure you want to discard them?") {
  return new Promise((resolve) => {
    const modal = document.getElementById("confirm-modal");
    const textEl = document.getElementById("confirm-message");
    const btnConfirm = document.getElementById("modal-btn-confirm");
    const btnCancel = document.getElementById("modal-btn-cancel");

    textEl.textContent = message;
    modal.classList.remove("hidden");

    const cleanup = () => {
      modal.classList.add("hidden");
      btnConfirm.removeEventListener("click", onConfirm);
      btnCancel.removeEventListener("click", onCancel);
      document.removeEventListener("keydown", onKeyDown);
    };

    const onConfirm = () => {
      cleanup();
      resolve(true);
    };

    const onCancel = () => {
      cleanup();
      resolve(false);
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter") onConfirm();
    };

    btnConfirm.addEventListener("click", onConfirm);
    btnCancel.addEventListener("click", onCancel);
    document.addEventListener("keydown", onKeyDown);
  });
}

// Unsaved Changes Guard
async function confirmDiscardUnsaved() {
  if (!state.isDirty) return true;
  return await showConfirm();
}

// Updated Action Handlers (Async)
async function handleNew() {
  if (!(await confirmDiscardUnsaved())) return;
  state.markdown = "";
  state.currentFilePath = null;
  state.isReadOnly = false;
  state.isRawMode = true;
  state.isDirty = false;
  updateUI();
}

async function handleOpen() {
  if (!(await confirmDiscardUnsaved())) return;
  const result = await invoke("open_file");
  if (result) {
    pushHistory();
    state.currentFilePath = result.path;
    state.markdown = result.content;
    state.isReadOnly = true;
    state.isDirty = false;
    updateUI();
  }
}

async function handleSave() {
  if (!state.currentFilePath) {
    await handleSaveAs();
    return;
  }
  await invoke("save_file", { path: state.currentFilePath, content: state.markdown });
  state.isDirty = false;
  updateUI();
}

async function handleSaveAs() {
  const path = await invoke("save_file_as", { content: state.markdown });
  if (path) {
    state.currentFilePath = path;
    state.isDirty = false;
    updateUI();
  }
}

async function handleBack() {
  if (fileHistory.length === 0) return;
  if (!(await confirmDiscardUnsaved())) return;

  const prev = fileHistory.pop();
  state.currentFilePath = prev.path;
  state.markdown = prev.content;
  state.isReadOnly = prev.isReadOnly;
  state.isDirty = false;
  updateUI();
}

async function handleClose() {
  if (!(await confirmDiscardUnsaved())) return;
  await invoke("close_window");
}

// Intercept Local Markdown Links inside Viewer
viewer.addEventListener("click", async (e) => {
  const link = e.target.closest("a");
  if (!link) return;

  const href = link.getAttribute("href");
  if (!href || href.startsWith("http://") || href.startsWith("https://") || href.startsWith("#")) {
    return;
  }

  e.preventDefault();
  if (!(await confirmDiscardUnsaved())) return;

  let targetPath = href;
  if (state.currentFilePath && !href.startsWith("/") && !/^[a-zA-Z]:[\\/]/.test(href)) {
    const dirSeparator = state.currentFilePath.includes("/") ? "/" : "\\";
    const lastIdx = Math.max(
      state.currentFilePath.lastIndexOf("/"),
      state.currentFilePath.lastIndexOf("\\")
    );
    const baseDir = state.currentFilePath.substring(0, lastIdx);
    targetPath = `${baseDir}${dirSeparator}${href.replace(/^\.\//, "")}`;
  }

  try {
    const result = await invoke("read_file_from_path", { path: targetPath });
    if (result) {
      pushHistory();
      state.currentFilePath = result.path;
      state.markdown = result.content;
      state.isReadOnly = true;
      state.isDirty = false;
      updateUI();
    }
  } catch (err) {
    console.error("Could not load linked file:", err);
  }
});

// Show Shortcuts Modal
function openShortcutsModal() {
  shortcutsModal.classList.remove("hidden");
}

// Hide Shortcuts Modal
function closeShortcutsModal() {
  shortcutsModal.classList.add("hidden");
}

// Context Menu Click Handler
ctxHelp.addEventListener("click", () => {
  ctxMenu.classList.add("hidden");
  openShortcutsModal();
});

// Close button click
btnCloseShortcuts.addEventListener("click", closeShortcutsModal);

// Close on backdrop click
shortcutsModal.addEventListener("click", (e) => {
  if (e.target === shortcutsModal) {
    closeShortcutsModal();
  }
});

// Tab Key & Input Listener for Textarea
editor.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    e.preventDefault();
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const indent = "  "; // 2 spaces for tab

    editor.value = editor.value.substring(0, start) + indent + editor.value.substring(end);
    editor.selectionStart = editor.selectionEnd = start + indent.length;
    state.markdown = editor.value;
    state.isDirty = true;
    updateUI();
  }
});

editor.addEventListener("input", (e) => {
  state.markdown = e.target.value;
  state.isDirty = true;
  if (!state.isRawMode) {
    viewer.innerHTML = renderMarkdown(state.markdown);
  }
  fileLabel.textContent = (state.currentFilePath
    ? state.currentFilePath.split("/").pop().split("\\").pop()
    : "Untitled.md") + " *";
});

// Keyboard Shortcuts
document.addEventListener("keydown", async (e) => {
  const isCmdOrCtrl = e.metaKey || e.ctrlKey;

  if (e.key === "F1") {
    e.preventDefault();
    openShortcutsModal();
  } else if (e.key === "Escape" && !shortcutsModal.classList.contains("hidden")) {
    closeShortcutsModal();
  } else if (isCmdOrCtrl && e.key.toLowerCase() === "e") {
    e.preventDefault();
    state.isRawMode = !state.isRawMode;
    updateUI();
  } else if (isCmdOrCtrl && e.key.toLowerCase() === "n") {
    e.preventDefault();
    await handleNew();
  } else if (isCmdOrCtrl && e.key.toLowerCase() === "o") {
    e.preventDefault();
    await handleOpen();
  } else if (isCmdOrCtrl && e.shiftKey && e.key.toLowerCase() === "s") {
    e.preventDefault();
    await handleSaveAs();
  } else if (isCmdOrCtrl && e.key.toLowerCase() === "s") {
    e.preventDefault();
    await handleSave();
  } else if (isCmdOrCtrl && e.key.toLowerCase() === "w") {
    e.preventDefault();
    await handleClose();
  }
});

// Control Bindings
btnBack.onclick = handleBack;
btnOpen.onclick = handleOpen;
btnNew.onclick = handleNew;
btnSave.onclick = handleSave;

btnLock.onclick = () => {
  state.isReadOnly = !state.isReadOnly;
  updateUI();
};

btnEdit.onclick = () => {
  state.isRawMode = !state.isRawMode;
  updateUI();
};

btnStealth.onclick = async () => {
  state.isStealth = !state.isStealth;
  state.isPinned = state.isStealth;
  // document.body.style.opacity = state.isStealth ? "0.5" : "1.0";
  // document.body.style.backgroundColor = "rgba(33, 33, 33, 0.10)";
  document.documentElement.style.setProperty(
      "--bg-opacity",
      state.isStealth ? state.stealthBgOpacity : "0.73"
  );

  await invoke("set_stealth_mode", { enable: state.isStealth });
  updateUI();
};

btnPin.onclick = async () => {
  state.isPinned = !state.isPinned;
  await invoke("set_always_on_top", { alwaysOnTop: state.isPinned });
  updateUI();
};

btnTheme.onclick = () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);

  if (hljsTheme) {
    hljsTheme.href = state.theme === "dark"
      ? "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css"
      : "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css";
  }
};

btnClose.onclick = handleClose;

// Formatting Bar Buttons
document.getElementById("btn-h").onclick = () => insertFormatting("## ");
document.getElementById("btn-b").onclick = () => insertFormatting("**", "**");
document.getElementById("btn-i").onclick = () => insertFormatting("*", "*");
document.getElementById("btn-s").onclick = () => insertFormatting("~~", "~~");
document.getElementById("btn-u").onclick = () => insertFormatting("<u>", "</u>");
document.getElementById("btn-code").onclick = () => insertFormatting("`", "`");
document.getElementById("btn-link").onclick = () => insertFormatting("[", "](https://)");
document.getElementById("btn-list").onclick = () => insertFormatting("1. ");

listen("init-config", (event) => {
  const data = event.payload;
  state.markdown = data.content || "# Welcome to Glass MD\n\nType or open a file with Ctrl+O.";
  state.currentFilePath = data.file_path || null;
  state.isReadOnly = data.start_readonly;
  state.isDirty = false;

  if (data.start_stealth) {
    state.isStealth = true;
    state.isPinned = true;
    // document.body.style.opacity = "0.45";
    // document.body.style.backgroundColor = "rgba(33, 33, 33, 0.10)";
    document.documentElement.style.setProperty(
        "--bg-opacity",
        state.stealthBgOpacity
    );
    invoke("set_stealth_mode", { enable: true });
  }

  updateUI();
});

window.addEventListener("DOMContentLoaded", () => {
  window.__TAURI__.event.emit("app-ready");
});