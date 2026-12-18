/**
 * Antigravity In-App Language Settings UI
 * 1. Injects a native-looking "界面语言 / Language" card right below the page subtitle in Settings (General / Appearance / Application)
 * 2. Provides Ctrl+Alt+L (Cmd+Option+L) modal (avoiding Antigravity's native Ctrl+Shift+L shortcut) + optional floating badge
 * 3. Includes a 1-click "Copy untranslated UI strings (JSON)" helper for community dictionary contributions
 */

const STORAGE_KEY_FLOATING = 'antigravity_i18n_floating_btn';
const STORAGE_KEY_FLOATING_POS = 'antigravity_i18n_floating_pos';
const STORAGE_KEY_DEBUG = 'antigravity_i18n_debug';
const STYLE_ID = 'ag-i18n-styles';
const DRAG_THRESHOLD_PX = 5;
const FLOATING_EDGE_MARGIN = 8;

// Unique Settings -> General page subtitle (mounts Language settings in one clean place)
const SETTINGS_SUBTITLE_ANCHORS = new Set([
  'Configure agent execution, queued message delivery, and permissions.',
  '配置 Agent 执行方式、排队消息发送策略与权限规则。',
  '配置智能体执行、排队消息传递和权限。',
]);

// Fallback section headings inside General if Antigravity updates its subtitle in a future release
const SETTINGS_FALLBACK_ANCHORS = new Set([
  'Interface Layout',
  '界面布局',
]);

const UI_CSS = `
[data-ag-i18n-ui="settings-section"] {
  margin: 16px 0 20px 0;
  font-family: inherit;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-section-heading {
  font-size: 13px;
  font-weight: 600;
  margin: 0 0 8px 2px;
  opacity: 0.9;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-card {
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  border: 1px solid rgba(128, 128, 128, 0.2);
  background: rgba(128, 128, 128, 0.03);
  overflow: visible;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 13px 16px;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-row + .ag-i18n-row {
  border-top: 1px solid rgba(128, 128, 128, 0.14);
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-title,
[data-ag-i18n-ui="settings-section"] .ag-i18n-float-title {
  font-size: 13.5px;
  font-weight: 500;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-desc {
  font-size: 12px;
  opacity: 0.65;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-dropdown {
  position: relative;
  flex-shrink: 0;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 158px;
  height: 32px;
  padding: 0 12px 0 14px;
  border-radius: 999px;
  border: 1px solid rgba(128, 128, 128, 0.16);
  background: rgba(128, 128, 128, 0.1);
  color: inherit;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  outline: none;
  transition: background 0.15s ease, border-color 0.15s ease;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-trigger:hover,
[data-ag-i18n-ui="settings-section"] .ag-i18n-dropdown[data-open="true"] .ag-i18n-trigger {
  background: rgba(128, 128, 128, 0.16);
  border-color: rgba(128, 128, 128, 0.28);
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-chevron {
  font-size: 11px;
  opacity: 0.65;
  transition: transform 0.15s ease;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-dropdown[data-open="true"] .ag-i18n-chevron {
  transform: rotate(180deg);
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 2147483200;
  min-width: 186px;
  padding: 5px;
  border-radius: 12px;
  border: 1px solid rgba(128, 128, 128, 0.2);
  background: canvas;
  color: canvastext;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.06);
  display: none;
  flex-direction: column;
  gap: 2px;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-dropdown[data-open="true"] .ag-i18n-menu {
  display: flex;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 8px 11px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font-size: 13px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-option:hover {
  background: rgba(128, 128, 128, 0.12);
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-option[data-active="true"] {
  background: rgba(37, 99, 235, 0.1);
  color: #2563eb;
  font-weight: 500;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 40px;
  height: 22px;
  padding: 2px;
  border: none;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.3);
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.18s ease;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-switch[data-checked="true"] {
  background: #2563eb;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-switch-knob {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  transform: translateX(0);
  transition: transform 0.18s ease;
}
[data-ag-i18n-ui="settings-section"] .ag-i18n-switch[data-checked="true"] .ag-i18n-switch-knob {
  transform: translateX(18px);
}
[data-ag-i18n-ui="floating-badge"] {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 2147483000;
  width: 34px;
  height: 34px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  background: rgba(29, 78, 216, 0.88);
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: grab;
  user-select: none;
  touch-action: none;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(6px);
  transition: transform 0.15s ease, opacity 0.15s ease;
  opacity: 0.84;
}
[data-ag-i18n-ui="floating-badge"]:hover {
  transform: scale(1.06);
  opacity: 1;
}
[data-ag-i18n-ui="floating-badge"][data-dragging="true"] {
  cursor: grabbing;
  transition: none;
  transform: scale(1.06);
  opacity: 1;
}
[data-ag-i18n-ui="floating-tooltip"] {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 2147483100;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.92);
  color: #f8fafc;
  border: 1px solid rgba(148, 163, 184, 0.24);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.24);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.35;
  font-family: inherit;
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
  opacity: 0;
  transform: translateY(3px);
  transition: opacity 0.14s ease, transform 0.14s ease;
}
[data-ag-i18n-ui="floating-tooltip"][data-visible="true"] {
  opacity: 1;
  transform: translateY(0);
}
[data-ag-i18n-ui="modal-backdrop"] {
  position: fixed;
  inset: 0;
  z-index: 2147483500;
  background: rgba(0, 0, 0, 0.48);
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(3px);
}
[data-ag-i18n-ui="modal-card"] {
  width: min(440px, 92vw);
  border-radius: 14px;
  padding: 20px;
  background: canvas;
  color: canvastext;
  border: 1px solid rgba(128, 128, 128, 0.3);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
  font-family: inherit;
}
[data-ag-i18n-ui="modal-card"] h3 {
  margin: 0 0 6px 0;
  font-size: 16px;
  font-weight: 600;
}
[data-ag-i18n-ui="modal-card"] p {
  margin: 0 0 14px 0;
  font-size: 12px;
  opacity: 0.72;
}
[data-ag-i18n-ui="modal-card"] .ag-i18n-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}
[data-ag-i18n-ui="modal-card"] .ag-i18n-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid rgba(128, 128, 128, 0.28);
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font-size: 13px;
}
[data-ag-i18n-ui="modal-card"] .ag-i18n-item[data-active="true"] {
  border-color: #2563eb;
  background: rgba(37, 99, 235, 0.14);
  font-weight: 600;
}
[data-ag-i18n-ui="modal-card"] .ag-i18n-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
[data-ag-i18n-ui="modal-card"] .ag-i18n-scan-btn {
  padding: 6px 11px;
  border-radius: 7px;
  border: 1px dashed rgba(128, 128, 128, 0.45);
  background: transparent;
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
[data-ag-i18n-ui="modal-card"] .ag-i18n-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(128, 128, 128, 0.2);
  font-size: 12px;
}
[data-ag-i18n-ui="modal-card"] .ag-i18n-close {
  padding: 6px 14px;
  border-radius: 7px;
  border: 1px solid rgba(128, 128, 128, 0.32);
  background: transparent;
  color: inherit;
  cursor: pointer;
}
`;

const ANCHOR_FORBIDDEN_TAGS = new Set([
  'NAV',
  'ASIDE',
  'BUTTON',
  'A',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'VAR',
  'LI',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'SCRIPT',
  'STYLE',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'SVG',
  'IFRAME',
]);

const ANCHOR_FORBIDDEN_ROLES = new Set([
  'navigation',
  'tablist',
  'tab',
  'button',
  'tree',
  'treeitem',
  'textbox',
  'code',
]);

const ANCHOR_FORBIDDEN_TESTIDS = new Set([
  'user-message-content',
  'planner-response-text',
  'user-input-step',
  'conversation-row-sidebar',
  'customization-name',
  'customization-description',
]);

const ANCHOR_FORBIDDEN_CLASSES = [
  'user-message-content',
  'planner-response-text',
  'user-input-step',
  'markdown-body',
  'prose',
  'monaco-editor',
  'xterm',
  'cm-editor',
  'CodeMirror',
];

const FALLBACK_HEADING_TAGS = new Set(['DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'HEADER']);

const SETTINGS_CONTEXT_MARKERS = new Set([
  'General',
  '通用',
  '常规',
  'Software Engineering',
  '软件工程模式',
  'Configure agent execution, queued message delivery, and permissions.',
  '配置 Agent 执行方式、排队消息发送策略与权限规则。',
  '配置智能体执行、排队消息传递和权限。',
]);

function isForbiddenAnchorContainer(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = (el.tagName || '').toUpperCase();
  if (ANCHOR_FORBIDDEN_TAGS.has(tag)) return true;

  const getAttr = (name) =>
    typeof el.getAttribute === 'function'
      ? el.getAttribute(name)
      : el.attributes && Object.prototype.hasOwnProperty.call(el.attributes, name)
        ? el.attributes[name]
        : null;

  if (
    getAttr('data-ag-i18n-ui') !== null ||
    getAttr('data-ag-i18n-ignore') !== null ||
    getAttr('data-markdown-root') !== null ||
    getAttr('data-terminal') !== null
  ) {
    return true;
  }

  const ce = getAttr('contenteditable');
  if (ce === 'true' || ce === '') return true;

  const role = getAttr('role');
  if (role && ANCHOR_FORBIDDEN_ROLES.has(role)) return true;

  const testId = getAttr('data-testid');
  if (testId && ANCHOR_FORBIDDEN_TESTIDS.has(testId)) return true;

  const className = typeof el.className === 'string' ? el.className : getAttr('class') || '';
  if (className) {
    const tokens = className.split(/\s+/);
    for (let i = 0; i < ANCHOR_FORBIDDEN_CLASSES.length; i++) {
      if (tokens.includes(ANCHOR_FORBIDDEN_CLASSES[i])) return true;
    }
  }
  return false;
}

function isInsideForbiddenAnchorZone(el) {
  let cur = el;
  while (cur && cur.nodeType === 1) {
    if (isForbiddenAnchorContainer(cur)) return true;
    cur = cur.parentElement || cur.parentNode || null;
  }
  return false;
}

function looksLikeSettingsContext(el) {
  // Accept if inside a known settings modal/dialog container or alongside General settings peers
  // (never ascend into BODY/HTML or inspect forbidden user-content containers as peers)
  let cur = el;
  for (let depth = 0; cur && cur.nodeType === 1 && depth < 5; depth++) {
    const curTag = (cur.tagName || '').toUpperCase();
    if (curTag === 'BODY' || curTag === 'HTML') break;

    const className = typeof cur.className === 'string' ? cur.className : '';
    const testId = typeof cur.getAttribute === 'function' ? cur.getAttribute('data-testid') : null;
    if (
      className.includes('settings-modal') ||
      (testId && testId.includes('settings'))
    ) {
      return true;
    }
    const children = cur.childNodes || [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child !== el && child.nodeType === 1 && !isForbiddenAnchorContainer(child)) {
        const txt = (child.textContent || '').trim();
        if (SETTINGS_CONTEXT_MARKERS.has(txt)) return true;
        // Also inspect direct grandchildren for wrapped headers like <div><h2>General</h2><p>...</p></div>
        const grandChildren = child.childNodes || [];
        for (let g = 0; g < grandChildren.length; g++) {
          const gc = grandChildren[g];
          if (gc !== el && gc.nodeType === 1 && !isForbiddenAnchorContainer(gc)) {
            const gTxt = (gc.textContent || '').trim();
            if (SETTINGS_CONTEXT_MARKERS.has(gTxt)) return true;
          }
        }
      }
    }
    cur = cur.parentElement || null;
  }
  return false;
}

function isElementVisible(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return true;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function walkElementsDeep(root, visitor) {
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    if (node.nodeType === 1) {
      // Prune navigation, code blocks, chat messages, Markdown bodies, and our own UI upfront
      if (isForbiddenAnchorContainer(node)) {
        continue;
      }
      if (visitor(node) === true) return;
      if (node.shadowRoot) stack.push(node.shadowRoot);
    }
    const children = node.childNodes;
    if (children && children.length) {
      for (let i = children.length - 1; i >= 0; i--) {
        stack.push(children[i]);
      }
    }
  }
}

export function mountLanguageUI(translator, options = {}) {
  const win = options.window || (typeof window !== 'undefined' ? window : null);
  const doc = options.document || (typeof document !== 'undefined' ? document : null);
  const storage = options.storage || (win && win.localStorage ? win.localStorage : null);
  if (!doc) return null;

  function isFloatingEnabled() {
    try {
      if (storage && typeof storage.getItem === 'function') {
        const raw = storage.getItem(STORAGE_KEY_FLOATING);
        if (raw !== null) return raw !== 'false';
      }
    } catch {
      // Ignore storage restrictions
    }
    return options.floatingButton !== false;
  }

  function isDebugEnabled() {
    try {
      if (storage && typeof storage.getItem === 'function') {
        return storage.getItem(STORAGE_KEY_DEBUG) === 'true';
      }
    } catch {
      // Ignore storage restrictions
    }
    return false;
  }

  function setDebugEnabled(enabled) {
    try {
      if (storage && typeof storage.setItem === 'function') {
        storage.setItem(STORAGE_KEY_DEBUG, enabled ? 'true' : 'false');
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  function setFloatingEnabled(enabled) {
    try {
      if (storage && typeof storage.setItem === 'function') {
        storage.setItem(STORAGE_KEY_FLOATING, enabled ? 'true' : 'false');
      }
    } catch {
      // Ignore storage restrictions
    }
    syncFloatingBadge();
    const existing =
      typeof doc.querySelector === 'function'
        ? doc.querySelector('[data-ag-i18n-ui="settings-section"]')
        : null;
    if (existing) refreshSettingsSection(existing);
  }

  function ensureStyles() {
    if (!doc.head || typeof doc.getElementById !== 'function') return;
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = UI_CSS;
    doc.head.appendChild(style);
  }

  function populateDropdown(dropdownEl, force = false) {
    const locales = translator.getAvailableLocales();
    const active = translator.getLocale();
    const sig = `${active}|${locales.map((l) => `${l.code}:${l.nativeName}`).join(',')}`;
    if (!force && dropdownEl.getAttribute('data-sig') === sig) {
      return;
    }
    dropdownEl.setAttribute('data-sig', sig);

    const activeMeta = locales.find((l) => l.code === active) || locales[0];
    const labelEl = dropdownEl.querySelector && dropdownEl.querySelector('.ag-i18n-trigger-label');
    const menuEl = dropdownEl.querySelector && dropdownEl.querySelector('.ag-i18n-menu');
    if (labelEl && activeMeta) {
      labelEl.textContent = `${activeMeta.nativeName} (${activeMeta.code})`;
    }
    if (!menuEl) return;
    menuEl.innerHTML = '';
    for (const loc of locales) {
      const optBtn = doc.createElement('button');
      optBtn.type = 'button';
      optBtn.className = 'ag-i18n-option';
      optBtn.setAttribute('role', 'option');
      optBtn.setAttribute('data-locale', loc.code);
      optBtn.setAttribute('data-active', loc.code === active ? 'true' : 'false');
      optBtn.textContent = `${loc.nativeName} (${loc.code})${loc.code === active ? ' ✓' : ''}`;
      optBtn.addEventListener('click', (ev) => {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        dropdownEl.setAttribute('data-open', 'false');
        translator.setLocale(loc.code);
      });
      menuEl.appendChild(optBtn);
    }
  }

  function closeAllDropdowns() {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    const openOnes = doc.querySelectorAll('[data-ag-i18n-ui="settings-section"] .ag-i18n-dropdown');
    for (const el of openOnes) {
      el.setAttribute('data-open', 'false');
    }
  }

  function createSettingsSection() {
    const ui = translator.getLocaleMeta().ui;
    const wrapper = doc.createElement('div');
    wrapper.setAttribute('data-ag-i18n-ui', 'settings-section');

    const heading = doc.createElement('div');
    heading.className = 'ag-i18n-section-heading';
    heading.textContent = ui.sectionTitle || 'Language';

    const card = doc.createElement('div');
    card.className = 'ag-i18n-card';

    const langRow = doc.createElement('div');
    langRow.className = 'ag-i18n-row';

    const meta = doc.createElement('div');
    meta.className = 'ag-i18n-meta';

    const title = doc.createElement('div');
    title.className = 'ag-i18n-title';
    title.textContent = ui.settingLabel;

    const desc = doc.createElement('div');
    desc.className = 'ag-i18n-desc';
    desc.textContent = ui.settingDescription;

    meta.appendChild(title);
    meta.appendChild(desc);

    // Custom Antigravity-style pill dropdown
    const dropdown = doc.createElement('div');
    dropdown.className = 'ag-i18n-dropdown';
    dropdown.setAttribute('data-open', 'false');

    const trigger = doc.createElement('button');
    trigger.type = 'button';
    trigger.className = 'ag-i18n-trigger';
    trigger.setAttribute('aria-label', ui.settingLabel);
    trigger.setAttribute('aria-haspopup', 'listbox');

    const triggerLabel = doc.createElement('span');
    triggerLabel.className = 'ag-i18n-trigger-label';

    const chevron = doc.createElement('span');
    chevron.className = 'ag-i18n-chevron';
    chevron.textContent = '▾';

    trigger.appendChild(triggerLabel);
    trigger.appendChild(chevron);

    const menu = doc.createElement('div');
    menu.className = 'ag-i18n-menu';
    menu.setAttribute('role', 'listbox');

    trigger.addEventListener('click', (ev) => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      const nextOpen = dropdown.getAttribute('data-open') !== 'true';
      closeAllDropdowns();
      dropdown.setAttribute('data-open', nextOpen ? 'true' : 'false');
    });

    dropdown.appendChild(trigger);
    dropdown.appendChild(menu);
    populateDropdown(dropdown);

    langRow.appendChild(meta);
    langRow.appendChild(dropdown);

    const floatRow = doc.createElement('div');
    floatRow.className = 'ag-i18n-row';

    const floatMeta = doc.createElement('div');
    floatMeta.className = 'ag-i18n-meta';

    const floatTitle = doc.createElement('div');
    floatTitle.className = 'ag-i18n-float-title';
    floatTitle.textContent = ui.toggleFloatingLabel;

    const floatDesc = doc.createElement('div');
    floatDesc.className = 'ag-i18n-desc ag-i18n-float-desc';
    floatDesc.textContent =
      ui.floatingHint || 'Ctrl+Alt+L can also open the language picker anytime.';

    floatMeta.appendChild(floatTitle);
    floatMeta.appendChild(floatDesc);

    // Custom iOS / Antigravity-style pill toggle switch
    const switchBtn = doc.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'ag-i18n-switch';
    switchBtn.setAttribute('role', 'switch');
    const checked = isFloatingEnabled();
    switchBtn.setAttribute('data-checked', checked ? 'true' : 'false');
    switchBtn.setAttribute('aria-checked', checked ? 'true' : 'false');
    switchBtn.setAttribute('aria-label', ui.toggleFloatingLabel);

    const knob = doc.createElement('span');
    knob.className = 'ag-i18n-switch-knob';
    switchBtn.appendChild(knob);

    switchBtn.addEventListener('click', (ev) => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      setFloatingEnabled(!isFloatingEnabled());
    });

    floatRow.appendChild(floatMeta);
    floatRow.appendChild(switchBtn);

    card.appendChild(langRow);
    card.appendChild(floatRow);
    wrapper.appendChild(heading);
    wrapper.appendChild(card);
    return wrapper;
  }

  function findSettingsAnchor(root) {
    if (!root) return null;
    let subtitleMatch = null;
    let fallbackMatch = null;

    walkElementsDeep(root, (el) => {
      if (isInsideForbiddenAnchorZone(el)) return false;
      const hasElementChild = Array.from(el.childNodes || []).some((n) => n.nodeType === 1);
      if (hasElementChild) return false;
      const text = (el.textContent || '').trim();
      if (!text) return false;

      if (SETTINGS_SUBTITLE_ANCHORS.has(text) && isElementVisible(el)) {
        subtitleMatch = { el, mode: 'after' };
        return true;
      }
      const tag = (el.tagName || '').toUpperCase();
      if (
        !fallbackMatch &&
        FALLBACK_HEADING_TAGS.has(tag) &&
        SETTINGS_FALLBACK_ANCHORS.has(text) &&
        isElementVisible(el) &&
        looksLikeSettingsContext(el)
      ) {
        fallbackMatch = { el, mode: 'before' };
      }
      return false;
    });

    return subtitleMatch || fallbackMatch;
  }

  function refreshSettingsSection(section) {
    const ui = translator.getLocaleMeta().ui;
    const heading = section.querySelector && section.querySelector('.ag-i18n-section-heading');
    const title = section.querySelector && section.querySelector('.ag-i18n-title');
    const desc = section.querySelector && section.querySelector('.ag-i18n-desc');
    const dropdown = section.querySelector && section.querySelector('.ag-i18n-dropdown');
    const trigger = section.querySelector && section.querySelector('.ag-i18n-trigger');
    const floatTitle = section.querySelector && section.querySelector('.ag-i18n-float-title');
    const floatDesc = section.querySelector && section.querySelector('.ag-i18n-float-desc');
    const switchBtn = section.querySelector && section.querySelector('.ag-i18n-switch');
    if (heading) heading.textContent = ui.sectionTitle || 'Language';
    if (title) title.textContent = ui.settingLabel;
    if (desc) desc.textContent = ui.settingDescription;
    if (trigger) trigger.setAttribute('aria-label', ui.settingLabel);
    if (dropdown) populateDropdown(dropdown);
    if (floatTitle) floatTitle.textContent = ui.toggleFloatingLabel;
    if (floatDesc) {
      floatDesc.textContent =
        ui.floatingHint || 'Ctrl+Alt+L can also open the language picker anytime.';
    }
    if (switchBtn) {
      const checked = isFloatingEnabled();
      switchBtn.setAttribute('data-checked', checked ? 'true' : 'false');
      switchBtn.setAttribute('aria-checked', checked ? 'true' : 'false');
      switchBtn.setAttribute('aria-label', ui.toggleFloatingLabel);
    }
  }

  function injectIntoSettings() {
    if (!doc.body) return false;

    const match = findSettingsAnchor(doc.body);
    const existing =
      typeof doc.querySelector === 'function'
        ? doc.querySelector('[data-ag-i18n-ui="settings-section"]')
        : null;

    if (!match || !match.el || !match.el.parentNode) {
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      return false;
    }

    // If our section is already mounted inside the same container as the active anchor, just refresh
    if (existing && existing.parentNode === match.el.parentNode) {
      refreshSettingsSection(existing);
      return true;
    }

    // Remove any orphaned/hidden instance from a previous tab
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    const section = createSettingsSection();
    if (match.mode === 'after') {
      if (match.el.nextSibling) {
        match.el.parentNode.insertBefore(section, match.el.nextSibling);
      } else {
        match.el.parentNode.appendChild(section);
      }
    } else {
      match.el.parentNode.insertBefore(section, match.el);
    }
    return true;
  }

  let badgeEl = null;
  let badgeTooltipEl = null;
  let modalBackdropEl = null;
  let cleanupBadgeDrag = null;

  function hideBadgeTooltip() {
    if (!badgeTooltipEl) return;
    badgeTooltipEl.setAttribute('data-visible', 'false');
  }

  function positionBadgeTooltip() {
    if (!badgeEl || !badgeTooltipEl || !badgeTooltipEl.style) return;
    const vw = win && typeof win.innerWidth === 'number' && win.innerWidth > 0 ? win.innerWidth : 0;
    const vh = win && typeof win.innerHeight === 'number' && win.innerHeight > 0 ? win.innerHeight : 0;
    const rect = typeof badgeEl.getBoundingClientRect === 'function' ? badgeEl.getBoundingClientRect() : null;
    const tipRect =
      typeof badgeTooltipEl.getBoundingClientRect === 'function'
        ? badgeTooltipEl.getBoundingClientRect()
        : null;

    const badgeW = rect && rect.width > 0 ? rect.width : 34;
    const badgeH = rect && rect.height > 0 ? rect.height : 34;
    const badgeLeft =
      rect && (rect.width > 0 || rect.left !== 0)
        ? rect.left
        : vw > 0
          ? vw - badgeW - 16
          : 0;
    const badgeTop =
      rect && (rect.height > 0 || rect.top !== 0)
        ? rect.top
        : vh > 0
          ? vh - badgeH - 16
          : 0;

    const tipW = tipRect && tipRect.width > 0 ? tipRect.width : 220;
    const tipH = tipRect && tipRect.height > 0 ? tipRect.height : 28;
    const gap = 8;

    let left = badgeLeft + badgeW / 2 - tipW / 2;
    if (vw > 0) {
      const maxLeft = Math.max(FLOATING_EDGE_MARGIN, vw - tipW - FLOATING_EDGE_MARGIN);
      left = Math.min(Math.max(FLOATING_EDGE_MARGIN, left), maxLeft);
    }

    let top = badgeTop - tipH - gap;
    let placement = 'top';
    if (top < FLOATING_EDGE_MARGIN) {
      top = badgeTop + badgeH + gap;
      placement = 'bottom';
      if (vh > 0) {
        const maxTop = Math.max(FLOATING_EDGE_MARGIN, vh - tipH - FLOATING_EDGE_MARGIN);
        top = Math.min(top, maxTop);
      }
    }

    badgeTooltipEl.setAttribute('data-placement', placement);
    badgeTooltipEl.style.left = `${Math.round(left)}px`;
    badgeTooltipEl.style.top = `${Math.round(top)}px`;
  }

  function showBadgeTooltip() {
    if (!badgeEl || !badgeTooltipEl) return;
    if (badgeEl.getAttribute('data-dragging') === 'true') return;
    positionBadgeTooltip();
    badgeTooltipEl.setAttribute('data-visible', 'true');
  }

  function readFloatingPosition() {
    try {
      if (storage && typeof storage.getItem === 'function') {
        const raw = storage.getItem(STORAGE_KEY_FLOATING_POS);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          typeof parsed.left === 'number' &&
          Number.isFinite(parsed.left) &&
          typeof parsed.top === 'number' &&
          Number.isFinite(parsed.top)
        ) {
          return { left: parsed.left, top: parsed.top };
        }
      }
    } catch {
      // Ignore storage or JSON errors
    }
    return null;
  }

  function saveFloatingPosition(pos) {
    try {
      if (storage && typeof storage.setItem === 'function' && pos) {
        storage.setItem(STORAGE_KEY_FLOATING_POS, JSON.stringify({ left: pos.left, top: pos.top }));
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  function clampFloatingPosition(left, top) {
    const vw = win && typeof win.innerWidth === 'number' ? win.innerWidth : 0;
    const vh = win && typeof win.innerHeight === 'number' ? win.innerHeight : 0;
    if (vw <= 0 || vh <= 0) {
      return { left: Math.round(left), top: Math.round(top) };
    }
    const rect = badgeEl && typeof badgeEl.getBoundingClientRect === 'function' ? badgeEl.getBoundingClientRect() : null;
    const w = rect && rect.width > 0 ? rect.width : 34;
    const h = rect && rect.height > 0 ? rect.height : 34;
    const maxLeft = Math.max(FLOATING_EDGE_MARGIN, vw - w - FLOATING_EDGE_MARGIN);
    const maxTop = Math.max(FLOATING_EDGE_MARGIN, vh - h - FLOATING_EDGE_MARGIN);
    return {
      left: Math.round(Math.min(Math.max(FLOATING_EDGE_MARGIN, left), maxLeft)),
      top: Math.round(Math.min(Math.max(FLOATING_EDGE_MARGIN, top), maxTop)),
    };
  }

  function applyFloatingPosition(pos) {
    if (!badgeEl || !badgeEl.style || !pos) return;
    badgeEl.style.left = `${pos.left}px`;
    badgeEl.style.top = `${pos.top}px`;
    badgeEl.style.right = 'auto';
    badgeEl.style.bottom = 'auto';
  }

  function attachBadgeInteractions(el) {
    let dragging = false;
    let moved = false;
    let suppressNextClick = false;
    let activePointerId = null;
    let startX = 0;
    let startY = 0;
    let originLeft = 0;
    let originTop = 0;
    let lastPos = null;

    const detachMoveListeners = () => {
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('pointermove', onPointerMove);
        win.removeEventListener('pointerup', onPointerEnd);
        win.removeEventListener('pointercancel', onPointerEnd);
      }
    };

    const onPointerMove = (ev) => {
      if (!dragging || !ev) return;
      if (activePointerId !== null && ev.pointerId !== undefined && ev.pointerId !== activePointerId) {
        return;
      }
      const dx = (ev.clientX || 0) - startX;
      const dy = (ev.clientY || 0) - startY;
      if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
        return;
      }
      if (!moved) {
        moved = true;
        el.setAttribute('data-dragging', 'true');
      }
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      lastPos = clampFloatingPosition(originLeft + dx, originTop + dy);
      applyFloatingPosition(lastPos);
    };

    const onPointerEnd = (ev) => {
      if (!dragging) return;
      if (activePointerId !== null && ev && ev.pointerId !== undefined && ev.pointerId !== activePointerId) {
        return;
      }
      dragging = false;
      el.setAttribute('data-dragging', 'false');
      detachMoveListeners();
      if (
        activePointerId !== null &&
        typeof el.releasePointerCapture === 'function'
      ) {
        try {
          el.releasePointerCapture(activePointerId);
        } catch {
          // Ignore if capture was already released
        }
      }
      activePointerId = null;
      if (moved && lastPos) {
        saveFloatingPosition(lastPos);
        suppressNextClick = true;
        setTimeout(() => {
          suppressNextClick = false;
        }, 0);
      }
      moved = false;
    };

    const onPointerDown = (ev) => {
      if (!ev) return;
      if (typeof ev.button === 'number' && ev.button !== 0) return;
      hideBadgeTooltip();
      dragging = true;
      moved = false;
      lastPos = null;
      activePointerId = ev.pointerId !== undefined ? ev.pointerId : null;
      startX = ev.clientX || 0;
      startY = ev.clientY || 0;

      const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
      if (rect && (rect.width > 0 || rect.height > 0 || rect.left !== 0 || rect.top !== 0)) {
        originLeft = rect.left;
        originTop = rect.top;
      } else {
        const saved = readFloatingPosition();
        const vw = win && typeof win.innerWidth === 'number' && win.innerWidth > 0 ? win.innerWidth : 800;
        const vh = win && typeof win.innerHeight === 'number' && win.innerHeight > 0 ? win.innerHeight : 600;
        originLeft = saved ? saved.left : vw - 50;
        originTop = saved ? saved.top : vh - 50;
      }

      if (activePointerId !== null && typeof el.setPointerCapture === 'function') {
        try {
          el.setPointerCapture(activePointerId);
        } catch {
          // Ignore in synthetic/mock events
        }
      }
      if (win && typeof win.addEventListener === 'function') {
        win.addEventListener('pointermove', onPointerMove);
        win.addEventListener('pointerup', onPointerEnd);
        win.addEventListener('pointercancel', onPointerEnd);
      }
    };

    const onClick = () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      hideBadgeTooltip();
      openLanguageModal();
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('click', onClick);
    el.addEventListener('pointerenter', showBadgeTooltip);
    el.addEventListener('mouseenter', showBadgeTooltip);
    el.addEventListener('focus', showBadgeTooltip);
    el.addEventListener('pointerleave', hideBadgeTooltip);
    el.addEventListener('mouseleave', hideBadgeTooltip);
    el.addEventListener('blur', hideBadgeTooltip);

    return () => {
      detachMoveListeners();
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('click', onClick);
      el.removeEventListener('pointerenter', showBadgeTooltip);
      el.removeEventListener('mouseenter', showBadgeTooltip);
      el.removeEventListener('focus', showBadgeTooltip);
      el.removeEventListener('pointerleave', hideBadgeTooltip);
      el.removeEventListener('mouseleave', hideBadgeTooltip);
      el.removeEventListener('blur', hideBadgeTooltip);
    };
  }

  function handleResize() {
    if (!badgeEl) return;
    hideBadgeTooltip();
    const saved = readFloatingPosition();
    if (saved) {
      applyFloatingPosition(clampFloatingPosition(saved.left, saved.top));
    }
  }

  function syncFloatingBadge() {
    if (!doc.body) return;
    const enabled = isFloatingEnabled();
    if (!enabled) {
      if (cleanupBadgeDrag) {
        cleanupBadgeDrag();
        cleanupBadgeDrag = null;
      }
      if (badgeEl && badgeEl.parentNode) {
        badgeEl.parentNode.removeChild(badgeEl);
      }
      if (badgeTooltipEl && badgeTooltipEl.parentNode) {
        badgeTooltipEl.parentNode.removeChild(badgeTooltipEl);
      }
      badgeEl = null;
      badgeTooltipEl = null;
      return;
    }

    const ui = translator.getLocaleMeta().ui;
    if (!badgeEl) {
      badgeEl = doc.createElement('button');
      badgeEl.type = 'button';
      badgeEl.setAttribute('data-ag-i18n-ui', 'floating-badge');
      badgeEl.setAttribute('data-dragging', 'false');
      doc.body.appendChild(badgeEl);

      badgeTooltipEl = doc.createElement('div');
      badgeTooltipEl.setAttribute('data-ag-i18n-ui', 'floating-tooltip');
      badgeTooltipEl.setAttribute('data-visible', 'false');
      badgeTooltipEl.setAttribute('role', 'tooltip');
      doc.body.appendChild(badgeTooltipEl);

      const saved = readFloatingPosition();
      if (saved) {
        applyFloatingPosition(clampFloatingPosition(saved.left, saved.top));
      }
      cleanupBadgeDrag = attachBadgeInteractions(badgeEl);
    }
    badgeEl.textContent = ui.badgeLabel || translator.getLocale().slice(0, 2).toUpperCase();
    badgeEl.setAttribute('aria-label', ui.badgeTooltip);
    if (badgeTooltipEl) {
      badgeTooltipEl.textContent = ui.badgeTooltip;
      if (badgeTooltipEl.getAttribute('data-visible') === 'true') {
        positionBadgeTooltip();
      }
    }
  }

  function closeLanguageModal() {
    if (modalBackdropEl && modalBackdropEl.parentNode) {
      modalBackdropEl.parentNode.removeChild(modalBackdropEl);
    }
    modalBackdropEl = null;
  }

  function copyTextToClipboard(text) {
    if (win && win.navigator && win.navigator.clipboard && win.navigator.clipboard.writeText) {
      return win.navigator.clipboard.writeText(text).catch(() => {});
    }
    return Promise.resolve();
  }

  function openLanguageModal() {
    if (!doc.body) return;
    closeLanguageModal();

    const ui = translator.getLocaleMeta().ui;
    const active = translator.getLocale();
    const locales = translator.getAvailableLocales();

    const backdrop = doc.createElement('div');
    backdrop.setAttribute('data-ag-i18n-ui', 'modal-backdrop');
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) closeLanguageModal();
    });

    const card = doc.createElement('div');
    card.setAttribute('data-ag-i18n-ui', 'modal-card');

    const title = doc.createElement('h3');
    title.textContent = ui.modalTitle;

    const subtitle = doc.createElement('p');
    subtitle.textContent = ui.modalSubtitle;

    const list = doc.createElement('div');
    list.className = 'ag-i18n-list';

    for (const loc of locales) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-i18n-item';
      btn.setAttribute('data-locale', loc.code);
      btn.setAttribute('data-active', loc.code === active ? 'true' : 'false');
      btn.textContent = `${loc.nativeName} (${loc.code})${loc.code === active ? ' ✓' : ''}`;
      btn.addEventListener('click', () => {
        translator.setLocale(loc.code);
        openLanguageModal();
      });
      list.appendChild(btn);
    }

    card.appendChild(title);
    card.appendChild(subtitle);
    card.appendChild(list);

    // Only show contributor untranslated-string scanner when debug mode is explicitly enabled
    if (isDebugEnabled()) {
      const tools = doc.createElement('div');
      tools.className = 'ag-i18n-tools';
      const scanBtn = doc.createElement('button');
      scanBtn.type = 'button';
      scanBtn.className = 'ag-i18n-scan-btn';
      scanBtn.textContent = ui.scanUntranslatedLabel || 'Copy untranslated strings (JSON)';
      scanBtn.addEventListener('click', () => {
        const missing = translator.collectUntranslated ? translator.collectUntranslated(doc.body) : {};
        const count = Object.keys(missing).length;
        copyTextToClipboard(JSON.stringify(missing, null, 2));
        scanBtn.textContent =
          count > 0
            ? `${ui.scanCopiedPrefix || 'Copied'} (${count})`
            : ui.scanNoneLabel || 'All UI strings translated!';
      });
      tools.appendChild(scanBtn);
      card.appendChild(tools);
    }

    const footer = doc.createElement('div');
    footer.className = 'ag-i18n-footer';

    const toggleLabel = doc.createElement('label');
    const checkbox = doc.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = isFloatingEnabled();
    checkbox.addEventListener('change', () => setFloatingEnabled(checkbox.checked));
    toggleLabel.appendChild(checkbox);
    toggleLabel.appendChild(doc.createTextNode(` ${ui.toggleFloatingLabel}`));

    const closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ag-i18n-close';
    closeBtn.textContent = ui.closeButton;
    closeBtn.addEventListener('click', closeLanguageModal);

    footer.appendChild(toggleLabel);
    footer.appendChild(closeBtn);

    card.appendChild(footer);
    backdrop.appendChild(card);

    doc.body.appendChild(backdrop);
    modalBackdropEl = backdrop;
  }

  function handleKeydown(ev) {
    if (!ev) return;
    const isMod = ev.ctrlKey || ev.metaKey;
    // Use Ctrl+Alt+L (Cmd+Option+L on macOS) to avoid clashing with Antigravity's Ctrl+Shift+L
    if (isMod && ev.altKey && (ev.key === 'L' || ev.key === 'l')) {
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      if (modalBackdropEl) closeLanguageModal();
      else openLanguageModal();
    } else if (ev.key === 'Escape') {
      closeAllDropdowns();
      if (modalBackdropEl) closeLanguageModal();
    }
  }

  function handleClick(ev) {
    const target = ev && ev.target;
    const insideDropdown =
      target && typeof target.closest === 'function' && Boolean(target.closest('.ag-i18n-dropdown'));
    if (!insideDropdown) {
      closeAllDropdowns();
    }
    const insideOwnUI =
      target && typeof target.closest === 'function' && Boolean(target.closest('[data-ag-i18n-ui]'));
    if (insideOwnUI) return;
    setTimeout(() => injectIntoSettings(), 80);
    setTimeout(() => injectIntoSettings(), 280);
  }

  ensureStyles();
  syncFloatingBadge();
  injectIntoSettings();

  const unsubscribe = translator.subscribe(() => {
    syncFloatingBadge();
    injectIntoSettings();
  });

  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('keydown', handleKeydown);
    win.addEventListener('click', handleClick, false);
    win.addEventListener('resize', handleResize);
  }

  return {
    injectIntoSettings,
    openLanguageModal,
    closeLanguageModal,
    syncFloatingBadge,
    setDebugEnabled,
    destroy() {
      unsubscribe();
      closeLanguageModal();
      if (cleanupBadgeDrag) {
        cleanupBadgeDrag();
        cleanupBadgeDrag = null;
      }
      if (badgeEl && badgeEl.parentNode) badgeEl.parentNode.removeChild(badgeEl);
      if (badgeTooltipEl && badgeTooltipEl.parentNode) {
        badgeTooltipEl.parentNode.removeChild(badgeTooltipEl);
      }
      badgeEl = null;
      badgeTooltipEl = null;
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('keydown', handleKeydown);
        win.removeEventListener('click', handleClick, false);
        win.removeEventListener('resize', handleResize);
      }
    },
  };
}
