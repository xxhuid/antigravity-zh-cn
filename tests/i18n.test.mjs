import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createTranslator, shouldSkipElement } from '../engine/translator.js';
import { mountLanguageUI } from '../engine/language-ui.js';
import { bootstrapAntigravityI18n } from '../engine/runtime-entry.js';
import {
  buildMainMenuHookSnippet,
  buildRendererPreloadSnippet,
  detectAsarPath,
  findAsarPatchTargets,
  injectIntoSource,
  MARKER_END,
  MARKER_START,
  resolveBackupAction,
  stripInjectedBlocks,
} from '../patcher/patch.mjs';
import { isInjectableCdpTarget } from '../launcher/launch.mjs';
import {
  buildAsarFromMap,
  getAsarEntry,
  readAsarFileBuffer,
  readAsarHeader,
  rewriteAsarArchive,
} from '../patcher/asar-codec.mjs';
import { buildBundle, loadAndValidateLocales, ROOT_DIR } from '../scripts/build-bundle.mjs';
import {
  checkForUpdates,
  compareSemver,
  inspectClientPatchStatus,
  parseSemver,
} from '../scripts/update.mjs';

/**
 * Minimal Mock DOM for unit-testing DOM isolation, round-trip switching, and Settings UI injection
 * with zero external dependencies.
 */
class MockNode {
  constructor(nodeType) {
    this.nodeType = nodeType;
    this.parentNode = null;
    this.childNodes = [];
  }
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get nextSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
  }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(newNode, refNode) {
    if (!refNode) return this.appendChild(newNode);
    if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
    const idx = this.childNodes.indexOf(refNode);
    if (idx === -1) return this.appendChild(newNode);
    newNode.parentNode = this;
    this.childNodes.splice(idx, 0, newNode);
    return newNode;
  }
  removeChild(child) {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }
}

class MockText extends MockNode {
  constructor(text) {
    super(3);
    this.nodeValue = String(text);
  }
  get textContent() {
    return this.nodeValue;
  }
  set textContent(v) {
    this.nodeValue = String(v);
  }
}

class MockElement extends MockNode {
  constructor(tagName) {
    super(1);
    this.tagName = tagName.toUpperCase();
    this.attributes = {};
    this.listeners = new Map();
    this.className = '';
    this.id = '';
    this.value = '';
    this.type = '';
    this.checked = false;
    this.selected = false;
    this.style = {};
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
    if (k === 'class') this.className = String(v);
    if (k === 'id') this.id = String(v);
  }
  getAttribute(k) {
    if (k === 'class' && this.className) return this.className;
    return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const list = this.listeners.get(type) || [];
    this.listeners.set(
      type,
      list.filter((item) => item !== fn),
    );
  }
  dispatchEvent(ev) {
    const list = this.listeners.get(ev.type) || [];
    for (const fn of list) fn(ev);
  }
  get textContent() {
    return this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(val) {
    this.childNodes = [];
    if (val !== '' && val !== null && val !== undefined) {
      this.appendChild(new MockText(String(val)));
    }
  }
  set innerHTML(val) {
    if (val === '') this.childNodes = [];
  }
  matchesSimple(sel) {
    const s = sel.trim();
    if (s.startsWith('.')) {
      return this.className.split(/\s+/).includes(s.slice(1));
    }
    const attrEq = s.match(/^\[([^=\]]+)="([^"]*)"\]$/);
    if (attrEq) {
      return this.getAttribute(attrEq[1]) === attrEq[2];
    }
    const attrHas = s.match(/^\[([^=\]]+)\]$/);
    if (attrHas) {
      return this.getAttribute(attrHas[1]) !== null;
    }
    if (s.includes('.')) {
      const [tagPart, clsPart] = s.split('.');
      return this.tagName === tagPart.toUpperCase() && this.className.split(/\s+/).includes(clsPart);
    }
    return this.tagName === s.toUpperCase();
  }
  closest(selector) {
    let cur = this;
    while (cur && cur.nodeType === 1) {
      if (cur.matchesSimple(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(selectorList) {
    const parts = selectorList.split(',').map((s) => s.trim());
    const results = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 1) {
          if (parts.some((p) => !p.includes('>') && child.matchesSimple(p))) {
            results.push(child);
          }
          walk(child);
        }
      }
    };
    walk(this);
    return results;
  }
  querySelector(selectorList) {
    return this.querySelectorAll(selectorList)[0] || null;
  }
}

function createMockEnv() {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const head = new MockElement('head');
  const body = new MockElement('body');
  const documentElement = new MockElement('html');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const doc = {
    documentElement,
    head,
    body,
    createElement: (tag) => new MockElement(tag),
    createTextNode: (txt) => new MockText(txt),
    getElementById: (id) => {
      const all = [head, body];
      while (all.length) {
        const cur = all.pop();
        if (cur.id === id) return cur;
        for (const c of cur.childNodes) if (c.nodeType === 1) all.push(c);
      }
      return null;
    },
    querySelector: (sel) => documentElement.querySelector(sel),
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
  };

  const winListeners = new Map();
  const win = {
    localStorage: storage,
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener: (t, fn) => {
      if (!winListeners.has(t)) winListeners.set(t, []);
      winListeners.get(t).push(fn);
    },
    removeEventListener: (t, fn) => {
      const list = winListeners.get(t) || [];
      winListeners.set(
        t,
        list.filter((x) => x !== fn),
      );
    },
    dispatchEvent: (ev) => {
      const list = winListeners.get(ev.type) || [];
      for (const fn of [...list]) fn(ev);
    },
  };
  return { win, doc, storage };
}

test('locales manifest and zh-CN dictionaries validate and compile to valid JS bundle', () => {
  const { bundle, menuLocales } = loadAndValidateLocales(ROOT_DIR);
  assert.ok(bundle.locales.some((l) => l.code === 'en'));
  assert.ok(bundle.locales.some((l) => l.code === 'zh-CN'));
  assert.equal(menuLocales['zh-CN'].File, '文件');

  const built = buildBundle(ROOT_DIR);
  assert.ok(fs.existsSync(built.runtimeOut));
  assert.ok(fs.existsSync(built.menuOut));

  const runtimeCode = fs.readFileSync(built.runtimeOut, 'utf8');
  // Validate compiled bundle has zero syntax errors
  assert.doesNotThrow(() => new Function(runtimeCode));
});

test('translator translates UI strings and regex patterns while strictly protecting code/terminal/paths', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();

  const btn = doc.createElement('button');
  btn.textContent = 'New Conversation';

  const statusSpan = doc.createElement('span');
  statusSpan.textContent = '3 files changed';

  const searchInput = doc.createElement('input');
  searchInput.setAttribute('placeholder', 'Search...');

  const codeEl = doc.createElement('code');
  codeEl.textContent = 'Settings';

  const monaco = doc.createElement('div');
  monaco.className = 'monaco-editor';
  const monacoSpan = doc.createElement('span');
  monacoSpan.textContent = 'Settings';
  monaco.appendChild(monacoSpan);

  const terminal = doc.createElement('div');
  terminal.className = 'xterm';
  const termSpan = doc.createElement('span');
  termSpan.textContent = 'Running';
  terminal.appendChild(termSpan);

  const pathSpan = doc.createElement('span');
  pathSpan.textContent = 'C:\\Users\\demo\\Settings';

  for (const el of [btn, statusSpan, searchInput, codeEl, monaco, terminal, pathSpan]) {
    doc.body.appendChild(el);
  }

  const translator = createTranslator(bundle, { window: win, document: doc, storage });
  translator.translateTree(doc.body);

  assert.equal(btn.textContent, '新建对话');
  assert.equal(statusSpan.textContent, '3 个文件已变更');
  assert.equal(searchInput.getAttribute('placeholder'), '搜索...');

  // Strictly isolated nodes remain untouched
  assert.equal(shouldSkipElement(codeEl), true);
  assert.equal(codeEl.textContent, 'Settings');
  assert.equal(monacoSpan.textContent, 'Settings');
  assert.equal(termSpan.textContent, 'Running');
  assert.equal(pathSpan.textContent, 'C:\\Users\\demo\\Settings');

  // Switch back to English restores original text & attributes cleanly
  translator.setLocale('en');
  assert.equal(btn.textContent, 'New Conversation');
  assert.equal(statusSpan.textContent, '3 files changed');
  assert.equal(searchInput.getAttribute('placeholder'), 'Search...');
  assert.equal(doc.documentElement.lang, 'en');

  // Register a future language pack dynamically (e.g., Japanese) and switch seamlessly
  translator.registerLocale({
    code: 'ja',
    name: 'Japanese',
    nativeName: '日本語',
    exact: {
      'New Conversation': '新しい会話',
      'Search...': '検索...',
    },
  });
  translator.setLocale('ja');
  assert.equal(btn.textContent, '新しい会話');
  assert.equal(searchInput.getAttribute('placeholder'), '検索...');
  assert.equal(storage.getItem('antigravity_i18n_locale'), 'ja');
});

test('mountLanguageUI injects Language selector into Settings panel and switches locales interactively', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();

  // Simulate Antigravity's real Settings modal layout: left <nav> + right <div> content pane
  const nav = doc.createElement('nav');
  const navBtn = doc.createElement('button');
  navBtn.textContent = 'General';
  nav.appendChild(navBtn);

  const settingsPane = doc.createElement('div');
  const titleDiv = doc.createElement('div');
  titleDiv.textContent = 'General';
  const descDiv = doc.createElement('div');
  descDiv.textContent = 'Configure agent execution, queued message delivery, and permissions.';
  const layoutHeading = doc.createElement('div');
  layoutHeading.textContent = 'Interface Layout';
  const modeCard = doc.createElement('div');
  modeCard.textContent = 'Software Engineering';

  settingsPane.appendChild(titleDiv);
  settingsPane.appendChild(descDiv);
  settingsPane.appendChild(layoutHeading);
  settingsPane.appendChild(modeCard);

  const timeSpan = doc.createElement('span');
  timeSpan.textContent = '2m ago';
  const menuSpan = doc.createElement('span');
  menuSpan.textContent = 'Workspace';
  const quotaSpan = doc.createElement('span');
  quotaSpan.textContent =
    'You have used some of your weekly limit, it will fully refresh in 6 days, 22 hours.';
  const planSpan = doc.createElement('span');
  planSpan.textContent = 'Your plan: Google AI Pro';

  doc.body.appendChild(nav);
  doc.body.appendChild(settingsPane);
  doc.body.appendChild(timeSpan);
  doc.body.appendChild(menuSpan);
  doc.body.appendChild(quotaSpan);
  doc.body.appendChild(planSpan);

  const translator = createTranslator(bundle, { window: win, document: doc, storage });
  translator.translateTree(doc.body);
  const ui = mountLanguageUI(translator, { window: win, document: doc, storage });

  assert.equal(titleDiv.textContent, '通用');
  assert.equal(descDiv.textContent, '配置 Agent 执行方式、排队消息发送策略与权限规则。');
  assert.equal(layoutHeading.textContent, '界面布局');
  assert.equal(modeCard.textContent, '软件工程模式');
  assert.equal(timeSpan.textContent, '2 分钟前');
  assert.equal(menuSpan.textContent, '工作区');
  assert.equal(quotaSpan.textContent, '已使用部分每周额度，将在 6 天 22 小时后完全重置。');
  assert.equal(planSpan.textContent, '当前方案：Google AI Pro');

  const section = doc.querySelector('[data-ag-i18n-ui="settings-section"]');
  assert.ok(section, 'Language settings section should be injected into Settings content pane');
  assert.equal(section.parentNode, settingsPane, 'Should inject inside right content pane, not left nav');

  const triggerLabel = section.querySelector('.ag-i18n-trigger-label');
  assert.ok(triggerLabel);
  assert.equal(triggerLabel.textContent, '简体中文 (zh-CN)');

  // Verify collectUntranslated detects untranslated English labels while ignoring Chinese/code
  const mystery = doc.createElement('span');
  mystery.textContent = 'Brand New Feature';
  doc.body.appendChild(mystery);
  const missing = translator.collectUntranslated(doc.body);
  assert.equal(missing['Brand New Feature'], '');
  assert.equal(Object.prototype.hasOwnProperty.call(missing, 'Workspace'), false);

  // Simulate user opening dropdown and verify redundant injectIntoSettings() does NOT destroy option nodes
  const enOptionBefore = section.querySelector('[data-locale="en"]');
  assert.ok(enOptionBefore, 'English option should exist in custom dropdown menu');
  ui.injectIntoSettings();
  const enOption = section.querySelector('[data-locale="en"]');
  assert.strictEqual(enOption, enOptionBefore, 'Dropdown options must not be recreated when unchanged');
  enOption.dispatchEvent({ type: 'click', target: enOption });

  assert.equal(translator.getLocale(), 'en');
  assert.equal(layoutHeading.textContent, 'Interface Layout');
  assert.equal(menuSpan.textContent, 'Workspace');

  // Verify custom toggle switch updates floating button preference
  const switchBtn = section.querySelector('.ag-i18n-switch');
  assert.ok(switchBtn);
  assert.equal(switchBtn.getAttribute('data-checked'), 'true');
  switchBtn.dispatchEvent({ type: 'click', target: switchBtn });
  assert.equal(switchBtn.getAttribute('data-checked'), 'false');

  // Verify React-split adjacent text nodes merge cleanly (e.g. ["No", " automations yet"])
  // and ambiguous short words ("No") never produce broken hybrid strings like "否 unknown items"
  const splitDiv = doc.createElement('div');
  splitDiv.appendChild(doc.createTextNode('No'));
  splitDiv.appendChild(doc.createTextNode(' automations yet'));
  doc.body.appendChild(splitDiv);

  const hybridDiv = doc.createElement('div');
  hybridDiv.appendChild(doc.createTextNode('No'));
  hybridDiv.appendChild(doc.createTextNode(' unknown widgets yet'));
  doc.body.appendChild(hybridDiv);

  translator.setLocale('zh-CN');
  assert.equal(splitDiv.textContent, '暂无自动化任务');
  assert.equal(hybridDiv.textContent, 'No unknown widgets yet');

  // Verify contextual "New": standalone button -> "新建", inline model badge -> "新"
  const createBtn = doc.createElement('button');
  createBtn.textContent = 'New';
  const modelRow = doc.createElement('button');
  const modelName = doc.createElement('span');
  modelName.textContent = 'Gemini 4 Neon';
  const newBadge = doc.createElement('span');
  newBadge.textContent = 'New';
  modelRow.appendChild(modelName);
  modelRow.appendChild(newBadge);
  doc.body.appendChild(createBtn);
  doc.body.appendChild(modelRow);

  translator.translateTree(doc.body);
  assert.equal(createBtn.textContent, '新建');
  assert.equal(newBadge.textContent, '新');

  translator.setLocale('en');
  assert.equal(splitDiv.textContent, 'No automations yet');
  assert.equal(hybridDiv.textContent, 'No unknown widgets yet');
  assert.equal(createBtn.textContent, 'New');
  assert.equal(newBadge.textContent, 'New');

  // Re-calling injectIntoSettings is idempotent (no duplicate settings sections)
  ui.injectIntoSettings();
  assert.equal(doc.querySelectorAll('[data-ag-i18n-ui="settings-section"]').length, 1);
  ui.destroy();
});

test('async MutationObserver self-writes never overwrite original English text on zh-CN -> en switch', async () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();

  const heading = doc.createElement('div');
  heading.textContent = 'General';
  const input = doc.createElement('input');
  input.setAttribute('placeholder', 'Ask anything, @ to mention, / for actions');
  doc.body.appendChild(heading);
  doc.body.appendChild(input);

  // Mock real browser MutationObserver that delivers records asynchronously on microtask
  let activeCallback = null;
  let queued = [];
  class AsyncMockMutationObserver {
    constructor(cb) {
      activeCallback = cb;
    }
    observe() {}
    disconnect() {}
    takeRecords() {
      const out = queued;
      queued = [];
      return out;
    }
  }

  const translator = createTranslator(bundle, {
    window: win,
    document: doc,
    storage,
    MutationObserver: AsyncMockMutationObserver,
  });

  translator.startObserver(doc.body);
  assert.equal(heading.textContent, '通用');
  assert.equal(input.getAttribute('placeholder'), '随便问点什么，输入 @ 引用上下文，输入 / 调用操作');

  // Even if an async observer delivers characterData/attributes records AFTER isApplying resets,
  // our lastAppliedTextMap / lastAppliedAttrMap guard must NOT overwrite the original English strings!
  activeCallback([
    { type: 'characterData', target: heading.childNodes[0] },
    { type: 'attributes', target: input, attributeName: 'placeholder' },
  ]);

  translator.setLocale('en');
  assert.equal(heading.textContent, 'General');
  assert.equal(input.getAttribute('placeholder'), 'Ask anything, @ to mention, / for actions');

  translator.setLocale('zh-CN');
  assert.equal(heading.textContent, '通用');
  assert.equal(input.getAttribute('placeholder'), '随便问点什么，输入 @ 引用上下文，输入 / 调用操作');
  translator.stopObserver();
});

test('static ASAR codec preserves unpacked entries and applies idempotent patches', () => {
  const original = "const x = 1;\nmodule.exports = x;\n";
  const snippet = buildRendererPreloadSnippet("console.log('i18n');");

  const once = injectIntoSource(original, snippet);
  assert.ok(once.includes(MARKER_START));
  assert.ok(once.includes(MARKER_END));

  const twice = injectIntoSource(once, snippet);
  assert.equal(twice.split(MARKER_START).length - 1, 1, 'Should not duplicate injected marker block');

  const stripped = stripInjectedBlocks(twice).trim();
  assert.equal(stripped, original.trim());

  const mainHook = buildMainMenuHookSnippet({ 'zh-CN': { File: '文件' } }, 'zh-CN');
  assert.ok(mainHook.includes('Menu.buildFromTemplate'));

  // Build a mock ASAR with packed files + an unpacked file (no .unpacked folder on disk!)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-i18n-asar-'));
  try {
    const srcAsar = path.join(tmp, 'app.asar.zh-cn.bak');
    const dstAsar = path.join(tmp, 'app.asar');
    buildAsarFromMap(srcAsar, {
      'package.json': JSON.stringify({ version: '2.35.1', main: 'dist/main.js' }),
      'dist/main.js': '// main entry\n',
      'dist/preload.js': '// preload entry\n',
      'dist/browserStream/capturePreload.js': '// browser capture preload\n',
      'dist/scriptJailPreload.js': '// script jail preload\n',
      'node_modules/native-pkg/addon.node': { unpacked: true, size: 4096 },
    });

    const targets = findAsarPatchTargets(srcAsar);
    assert.equal(targets.appVersion, '2.35.1');
    assert.equal(targets.isPatched, false);
    assert.equal(targets.mainEntry, 'dist/main.js');
    assert.deepEqual(targets.preloadFiles, ['dist/preload.js']);

    const replacements = new Map();
    replacements.set('dist/preload.js', injectIntoSource('// preload entry\n', snippet));
    replacements.set('dist/main.js', injectIntoSource('// main entry\n', mainHook));

    rewriteAsarArchive(srcAsar, dstAsar, replacements);

    // Same-version re-patch should reuse the clean 2.35.1 backup
    const sameVerPlan = resolveBackupAction(dstAsar, srcAsar);
    assert.equal(sameVerPlan.action, 'reuse-backup');
    assert.equal(sameVerPlan.current.isPatched, true);

    // Simulate official auto-update overwriting app.asar with a clean 2.36.0 build:
    // resolveBackupAction MUST refresh the backup instead of downgrading to 2.35.1!
    const upgradedAsar = path.join(tmp, 'app-upgraded.asar');
    buildAsarFromMap(upgradedAsar, {
      'package.json': JSON.stringify({ version: '2.36.0', main: 'dist/main.js' }),
      'dist/main.js': '// main 2.36.0\n',
      'dist/preload.js': '// preload 2.36.0\n',
    });
    const upgradePlan = resolveBackupAction(upgradedAsar, srcAsar);
    assert.equal(upgradePlan.action, 'refresh-backup');
    assert.equal(upgradePlan.upgradedFrom, '2.35.1');
    assert.equal(upgradePlan.current.appVersion, '2.36.0');

    const reparsed = readAsarHeader(dstAsar);
    // Unpacked entry preserved verbatim without needing *.bak.unpacked on disk
    const unpackedEntry = getAsarEntry(reparsed.header, 'node_modules/native-pkg/addon.node');
    assert.equal(unpackedEntry.unpacked, true);
    assert.equal(unpackedEntry.size, 4096);

    // Untouched file preserved verbatim
    const pkgText = readAsarFileBuffer(dstAsar, 'package.json', reparsed).toString('utf8');
    assert.equal(JSON.parse(pkgText).main, 'dist/main.js');

    // Patched preload & main contain injected markers
    const patchedPreload = readAsarFileBuffer(dstAsar, 'dist/preload.js', reparsed).toString('utf8');
    const patchedMain = readAsarFileBuffer(dstAsar, 'dist/main.js', reparsed).toString('utf8');
    assert.ok(patchedPreload.includes(MARKER_START));
    assert.ok(patchedMain.includes('Menu.buildFromTemplate'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('user content & customization boundaries protect user text while allowing mixed-row action buttons and restoring reparented nodes', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();

  // 1. Strict protected: Markdown / AI response body (even nested buttons stay untouched)
  const markdownRoot = doc.createElement('div');
  markdownRoot.setAttribute('data-markdown-root', 'true');
  const mdPara = doc.createElement('p');
  mdPara.textContent = 'Settings';
  const mdBtn = doc.createElement('button');
  mdBtn.textContent = 'Settings';
  markdownRoot.appendChild(mdPara);
  markdownRoot.appendChild(mdBtn);

  // 2. Mixed protected: file tree item (file name & data-uri button stay protected; Delete button translates)
  const treeItem = doc.createElement('div');
  treeItem.setAttribute('role', 'treeitem');
  const fileLabel = doc.createElement('span');
  fileLabel.textContent = 'Settings';
  const fileUriBtn = doc.createElement('button');
  fileUriBtn.setAttribute('data-uri', 'file:///workspace/Settings');
  fileUriBtn.textContent = 'Settings';
  const treeDeleteBtn = doc.createElement('button');
  treeDeleteBtn.setAttribute('aria-label', 'Delete');
  treeDeleteBtn.textContent = 'Delete';
  treeItem.appendChild(fileLabel);
  treeItem.appendChild(fileUriBtn);
  treeItem.appendChild(treeDeleteBtn);

  // 3. Mixed protected: sidebar conversation row (title link stays protected; action button translates)
  const convoRow = doc.createElement('div');
  convoRow.setAttribute('data-testid', 'conversation-row-sidebar');
  const convoLink = doc.createElement('a');
  convoLink.textContent = 'New Conversation';
  const convoAction = doc.createElement('button');
  convoAction.setAttribute('title', 'Delete');
  convoAction.textContent = 'Delete';
  convoRow.appendChild(convoLink);
  convoRow.appendChild(convoAction);

  // 4. Customization author name / description stays untouched
  const customName = doc.createElement('div');
  customName.setAttribute('data-testid', 'customization-name');
  customName.textContent = 'Automations';

  // 5. Normal UI node that will later be reparented into protected Markdown
  const movableSpan = doc.createElement('span');
  movableSpan.textContent = 'Settings';

  for (const el of [markdownRoot, treeItem, convoRow, customName, movableSpan]) {
    doc.body.appendChild(el);
  }

  const translator = createTranslator(bundle, { window: win, document: doc, storage });
  translator.translateTree(doc.body);

  assert.equal(mdPara.textContent, 'Settings');
  assert.equal(mdBtn.textContent, 'Settings');
  assert.equal(fileLabel.textContent, 'Settings');
  assert.equal(fileUriBtn.textContent, 'Settings');
  assert.equal(treeDeleteBtn.textContent, '删除');
  assert.equal(treeDeleteBtn.getAttribute('aria-label'), '删除');
  assert.equal(convoLink.textContent, 'New Conversation');
  assert.equal(convoAction.textContent, '删除');
  assert.equal(convoAction.getAttribute('title'), '删除');
  assert.equal(customName.textContent, 'Automations');
  assert.equal(movableSpan.textContent, '设置');

  // Reparent translated node into protected Markdown -> must restore original English text
  markdownRoot.appendChild(movableSpan);
  translator.translateTree(markdownRoot);
  assert.equal(movableSpan.textContent, 'Settings');
});

test('frame-budgeted async mutation flush translates 650 added sibling nodes across multiple frames without dropping tail nodes', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();

  const rafQueue = [];
  win.requestAnimationFrame = (cb) => {
    rafQueue.push(cb);
    return rafQueue.length;
  };
  win.cancelAnimationFrame = () => {};

  let observerCb = null;
  class ControlledMutationObserver {
    constructor(cb) {
      observerCb = cb;
    }
    observe() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }

  const translator = createTranslator(bundle, {
    window: win,
    document: doc,
    storage,
    MutationObserver: ControlledMutationObserver,
  });
  translator.startObserver(doc.body);

  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const nodes = [];
  for (let i = 0; i < 650; i++) {
    const span = doc.createElement('span');
    span.textContent = 'Settings';
    container.appendChild(span);
    nodes.push(span);
  }

  observerCb([{ type: 'childList', addedNodes: [container] }]);

  // Run first frame slice only, then move an unvisited tail node into a protected Markdown container
  // before resuming subsequent frames to verify cross-frame boundary re-evaluation!
  assert.ok(rafQueue.length > 0);
  let frameCount = 1;
  rafQueue.shift()();

  const mdShield = doc.createElement('div');
  mdShield.setAttribute('data-markdown-root', 'true');
  doc.body.appendChild(mdShield);
  const movedTailNode = nodes[640];
  mdShield.appendChild(movedTailNode);

  while (rafQueue.length > 0 && frameCount < 20) {
    const cb = rafQueue.shift();
    frameCount++;
    cb();
  }

  assert.ok(frameCount >= 3, `Expected 650 nodes to be time-sliced across >=3 frames, got ${frameCount}`);
  assert.equal(nodes[0].textContent, '设置');
  assert.equal(nodes[500].textContent, '设置');
  assert.equal(movedTailNode.textContent, 'Settings', 'Node moved into protected zone between frames must NOT be translated');
  assert.equal(nodes[649].textContent, '设置');
  translator.stopObserver();
});

test('scoped dictionaries, punctuation stripping, and hotkey suffix preservation work without global pollution', () => {
  const { win, doc, storage } = createMockEnv();
  const customBundle = {
    defaultLocale: 'zh-CN',
    locales: [
      { code: 'en', builtin: true, exact: {}, patterns: [], scoped: [] },
      {
        code: 'zh-CN',
        name: 'Simplified Chinese',
        nativeName: '简体中文',
        exact: {
          Settings: '设置',
          'Command Palette': '命令面板',
        },
        patterns: [],
        scoped: [
          {
            selector: '[data-testid="swarm-panel"]',
            exact: {
              Live: '实时',
            },
          },
        ],
      },
    ],
  };

  const globalLive = doc.createElement('span');
  globalLive.textContent = 'Live';
  const swarmPanel = doc.createElement('div');
  swarmPanel.setAttribute('data-testid', 'swarm-panel');
  const swarmLive = doc.createElement('span');
  swarmLive.textContent = 'Live';
  swarmPanel.appendChild(swarmLive);

  const puncEl = doc.createElement('span');
  puncEl.textContent = 'Settings:';
  const hotkeyEl = doc.createElement('span');
  hotkeyEl.textContent = 'Command Palette (Ctrl+Shift+P)';

  for (const el of [globalLive, swarmPanel, puncEl, hotkeyEl]) {
    doc.body.appendChild(el);
  }

  const translator = createTranslator(customBundle, { window: win, document: doc, storage });
  translator.translateTree(doc.body);

  assert.equal(globalLive.textContent, 'Live', 'Scoped word must NOT pollute outside its scope');
  assert.equal(swarmLive.textContent, '实时', 'Scoped word must translate inside matching container');
  assert.equal(puncEl.textContent, '设置：');
  assert.equal(hotkeyEl.textContent, '命令面板 (Ctrl+Shift+P)');

  // Verify real zh-CN sidebar context menu, tooltip hotkeys, and Updated/Worked/Thought patterns
  const { bundle: realBundle } = loadAndValidateLocales(ROOT_DIR);
  const realTranslator = createTranslator(realBundle, { window: win, document: doc, storage });
  assert.equal(realTranslator.translateString('Archive Conversation Ctrl+Alt+A'), '归档对话 Ctrl+Alt+A');
  assert.equal(realTranslator.translateString('Pin Alt+Shift+P'), '置顶 Alt+Shift+P');
  assert.equal(realTranslator.translateString('Pin ⌥⇧P'), '置顶 ⌥⇧P');
  assert.equal(realTranslator.translateString('Mark Unread'), '标为未读');
  assert.equal(realTranslator.translateString('Split'), '分屏');
  assert.equal(realTranslator.translateString('Archive'), '归档');
  assert.equal(realTranslator.translateString('Updated 1:46'), '更新于 1:46');
  assert.equal(realTranslator.translateString('Worked for 1m'), '已工作 1 分钟');
  assert.equal(realTranslator.translateString('Zoom'), '缩放');
  assert.equal(realTranslator.translateString('See more'), '查看更多');
  assert.equal(realTranslator.translateString('See 12 more'), '查看其余 12 项');
  assert.equal(realTranslator.translateString('Update Available'), '发现新版本');
  assert.equal(realTranslator.translateString('2 unread replies'), '2 条未读回复');
  assert.equal(realTranslator.translateString('Saved draft'), '已保存草稿');
  assert.equal(realTranslator.translateString('Plugins are disabled by your organization.'), '你的组织已禁用插件功能。');
  assert.equal(
    realTranslator.translateString("Your organization's prepaid balance is insufficient. Contact your administrator to add funds."),
    '你的组织预付余额不足，请联系管理员充值。',
  );
  assert.equal(realTranslator.translateString('Thought for 12s'), '已思考 12 秒');
  assert.equal(realTranslator.translateString('Connected'), '已连接');
  assert.equal(realTranslator.translateString('Local Windows environment'), '本地 Windows 环境');
  assert.equal(
    realTranslator.translateString(
      'The app is currently connected to a WSL distro. Reopening locally relaunches it directly on Windows.',
    ),
    '应用当前已连接到 WSL 发行版。在本地重新打开将直接在 Windows 上重启应用。',
  );
  assert.equal(realTranslator.translateString('Reopen Locally'), '在本地重新打开');
  assert.equal(realTranslator.translateString('Feedback Type'), '反馈类型');
  assert.equal(realTranslator.translateString('Bug Report'), 'Bug 报告');
  assert.equal(realTranslator.translateString('Feature Request'), '功能建议');
  assert.equal(realTranslator.translateString('Auth and Billing'), '账号与账单');
  assert.equal(realTranslator.translateString('Remote Control Issue'), '远程控制问题');
  assert.equal(realTranslator.translateString('General Feedback'), '常规反馈');
  assert.equal(realTranslator.translateString('Description'), '详细描述');
  assert.equal(
    realTranslator.translateString(
      'Please describe the issue in detail. The more actionable your feedback, the quicker our team can address your request. Some helpful information includes:',
    ),
    '请详细描述遇到的问题。你的反馈越具体，我们团队就越快定位并处理。可包含以下信息：',
  );
  assert.equal(realTranslator.translateString('Steps to reproduce the issue'), '复现问题的步骤');
  assert.equal(realTranslator.translateString('Expected behavior'), '预期表现');
  assert.equal(realTranslator.translateString('Actual behavior'), '实际表现');
  assert.equal(realTranslator.translateString('Any error messages'), '相关报错信息');
  assert.equal(realTranslator.translateString('Any relevant information'), '其他相关信息');
  assert.equal(realTranslator.translateString('Describe the bug you encountered...'), '请描述你遇到的 Bug...');
  assert.equal(realTranslator.translateString('Steps to Reproduce'), '复现步骤');
  assert.equal(realTranslator.translateString('Please list the steps to reproduce the issue'), '请列出复现该问题的步骤');
  assert.equal(realTranslator.translateString('Attach a screenshot (optional)'), '附加截图（可选）');
  assert.equal(realTranslator.translateString('Attach Antigravity server logs'), '附加 Antigravity 服务端日志');
  assert.equal(realTranslator.translateString('Send feedback as xxhuid@gmail.com'), '使用 xxhuid@gmail.com 提交反馈');
  assert.equal(realTranslator.translateString('Visit '), '访问 ');
  assert.equal(realTranslator.translateString('Legal Help'), '法律帮助');
  assert.equal(
    realTranslator.translateString(' to ask for content changes for legal reasons.'),
    ' 以因法律原因申请更改内容。',
  );

  // Archive toast notification (split around inline <svg> filter icon)
  const toastEnv = createMockEnv();
  const toastTranslator = createTranslator(realBundle, {
    window: toastEnv.win,
    document: toastEnv.doc,
    storage: toastEnv.storage,
  });
  const toast = toastEnv.doc.createElement('div');
  const toastTitle = toastEnv.doc.createElement('div');
  toastTitle.textContent = 'Conversation Archived';
  const toastBody = toastEnv.doc.createElement('div');
  const bodyBefore = toastEnv.doc.createTextNode('View archived in the sidebar (');
  const filterSvg = toastEnv.doc.createElement('svg');
  const bodyAfter = toastEnv.doc.createTextNode(' menu).');
  toastBody.appendChild(bodyBefore);
  toastBody.appendChild(filterSvg);
  toastBody.appendChild(bodyAfter);
  toast.appendChild(toastTitle);
  toast.appendChild(toastBody);
  toastEnv.doc.body.appendChild(toast);
  toastTranslator.translateTree(toastEnv.doc.body);
  assert.equal(toastTitle.textContent, '对话已归档');
  assert.equal(bodyBefore.nodeValue, '在侧边栏中查看已归档对话（');
  assert.equal(bodyAfter.nodeValue, ' 菜单）。');
  toastTranslator.setLocale('en');
  assert.equal(toastTitle.textContent, 'Conversation Archived');
  assert.equal(bodyBefore.nodeValue, 'View archived in the sidebar (');
  assert.equal(bodyAfter.nodeValue, ' menu).');

  translator.setLocale('en');
  assert.equal(swarmLive.textContent, 'Live');
  assert.equal(puncEl.textContent, 'Settings:');
  assert.equal(hotkeyEl.textContent, 'Command Palette (Ctrl+Shift+P)');
});

test('Linux portable ASAR detection requires a real file and CDP target filter blocks external/DevTools pages', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-i18n-linux-'));
  try {
    // Create a decoy directory named app.asar under ~/Applications/Portable/Antigravity/resources/app.asar
    const decoyDir = path.join(tmp, 'Applications', 'Portable', 'Antigravity', 'resources', 'app.asar');
    fs.mkdirSync(decoyDir, { recursive: true });

    // Create a real file under ~/Applications/Portable/Antigravity-x64/resources/app.asar
    const realFile = path.join(tmp, 'Applications', 'Portable', 'Antigravity-x64', 'resources', 'app.asar');
    fs.mkdirSync(path.dirname(realFile), { recursive: true });
    fs.writeFileSync(realFile, 'mock-asar');

    const detected = detectAsarPath('linux', { homeDir: tmp, rootDir: path.join(tmp, 'repo'), arch: 'x64' });
    assert.equal(detected, realFile);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // Verify CDP target filter
  assert.equal(
    isInjectableCdpTarget({ type: 'page', url: 'file:///app/index.html', webSocketDebuggerUrl: 'ws://1' }),
    true,
  );
  assert.equal(
    isInjectableCdpTarget({ type: 'page', url: 'http://127.0.0.1:41234/', webSocketDebuggerUrl: 'ws://1' }),
    true,
  );
  assert.equal(
    isInjectableCdpTarget({ type: 'page', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: 'ws://1' }),
    false,
  );
  assert.equal(
    isInjectableCdpTarget({ type: 'webview', url: 'https://github.com/login', webSocketDebuggerUrl: 'ws://1' }),
    false,
  );
});

test('mountLanguageUI NEVER injects Language card into chat messages, Markdown, or inline <code> containing anchor text', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();

  // Case 1: Inline <code>Interface Layout</code> inside a chat Markdown list item (exact live bug)
  const mdRoot = doc.createElement('div');
  mdRoot.setAttribute('data-markdown-root', 'true');
  const ul = doc.createElement('ul');
  const li = doc.createElement('li');
  const code = doc.createElement('code');
  code.textContent = 'Interface Layout';
  li.appendChild(code);
  ul.appendChild(li);

  // Case 2: Exact primary subtitle quoted inside AI response text
  const aiResp = doc.createElement('div');
  aiResp.setAttribute('data-testid', 'planner-response-text');
  const quotedSubtitle = doc.createElement('div');
  quotedSubtitle.textContent =
    'Configure agent execution, queued message delivery, and permissions.';
  aiResp.appendChild(quotedSubtitle);

  // Case 3: Stray <div>Interface Layout</div> outside any Settings context
  const strayDiv = doc.createElement('div');
  strayDiv.textContent = 'Interface Layout';

  mdRoot.appendChild(ul);
  doc.body.appendChild(mdRoot);
  doc.body.appendChild(aiResp);
  doc.body.appendChild(strayDiv);

  const translator = createTranslator(bundle, { window: win, document: doc, storage });
  translator.translateTree(doc.body);
  const ui = mountLanguageUI(translator, { window: win, document: doc, storage });

  assert.equal(
    doc.querySelector('[data-ag-i18n-ui="settings-section"]'),
    null,
    'Language settings card must NOT be injected into chat/Markdown/code or non-Settings containers',
  );

  // Now open a genuine Settings -> General pane (fallback-only, without subtitle) -> MUST inject there
  const settingsPane = doc.createElement('div');
  const generalTitle = doc.createElement('div');
  generalTitle.textContent = 'General';
  const layoutHeading = doc.createElement('div');
  layoutHeading.textContent = 'Interface Layout';
  settingsPane.appendChild(generalTitle);
  settingsPane.appendChild(layoutHeading);
  doc.body.appendChild(settingsPane);

  translator.translateTree(settingsPane);
  ui.injectIntoSettings();

  const injected = doc.querySelector('[data-ag-i18n-ui="settings-section"]');
  assert.ok(injected, 'Language settings card should still inject into a real Settings -> General pane');
  assert.equal(injected.parentNode, settingsPane);
  ui.destroy();
});

test('update checker compares SemVer accurately, detects new releases, and degrades gracefully offline', async () => {
  assert.deepEqual(parseSemver('v0.3.2'), { major: 0, minor: 3, patch: 2, prerelease: '' });
  assert.equal(compareSemver('0.3.2', '0.3.1'), 1);
  assert.equal(compareSemver('v0.10.0', '0.9.9'), 1);
  assert.equal(compareSemver('0.3.1', 'v0.3.1'), 0);
  assert.equal(compareSemver('0.3.1-beta.1', '0.3.1'), -1);

  const hasNew = await checkForUpdates({
    currentVersion: '0.3.1',
    fetchJson: async () => ({
      tag_name: 'v0.4.0',
      html_url: 'https://github.com/xxhuid/antigravity-zh-cn/releases/tag/v0.4.0',
      published_at: '2026-11-26T00:00:00Z',
      body: '新增一键工具与自动更新',
      assets: [
        { name: 'i18n-runtime.js', browser_download_url: 'https://example.com/i18n-runtime.js' },
        {
          name: 'antigravity-zh-cn-v0.4.0.zip',
          browser_download_url: 'https://example.com/antigravity-zh-cn-v0.4.0.zip',
        },
      ],
    }),
  });
  assert.equal(hasNew.ok, true);
  assert.equal(hasNew.hasUpdate, true);
  assert.equal(hasNew.latestVersion, '0.4.0');
  assert.equal(hasNew.zipAssetName, 'antigravity-zh-cn-v0.4.0.zip');
  assert.equal(hasNew.zipAssetUrl, 'https://example.com/antigravity-zh-cn-v0.4.0.zip');

  const upToDate = await checkForUpdates({
    currentVersion: '0.4.0',
    fetchJson: async () => ({
      tag_name: 'v0.4.0',
      html_url: 'https://github.com/xxhuid/antigravity-zh-cn/releases/tag/v0.4.0',
      assets: [],
    }),
  });
  assert.equal(upToDate.ok, true);
  assert.equal(upToDate.hasUpdate, false);

  const offline = await checkForUpdates({
    currentVersion: '0.3.1',
    fetchJson: async () => {
      throw new Error('请求超时 (3500ms)');
    },
  });
  assert.equal(offline.ok, false);
  assert.equal(offline.hasUpdate, false);
  assert.match(offline.error, /超时/);
});

test('inspectClientPatchStatus detects client upgrades that invalidated static patch and one-click scripts exist', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-i18n-status-'));
  try {
    const asarPath = path.join(tmp, 'app.asar');
    const backupPath = `${asarPath}.zh-cn.bak`;

    // Old backup v2.35.1 vs freshly upgraded pristine official app.asar v2.35.2
    buildAsarFromMap(backupPath, {
      'package.json': JSON.stringify({ name: 'antigravity', version: '2.35.1', main: 'dist/main.js' }),
      'dist/main.js': 'console.log("main");',
      'dist/preload.js': 'console.log("preload");',
    });
    buildAsarFromMap(asarPath, {
      'package.json': JSON.stringify({ name: 'antigravity', version: '2.35.2', main: 'dist/main.js' }),
      'dist/main.js': 'console.log("main");',
      'dist/preload.js': 'console.log("preload");',
    });

    const status = inspectClientPatchStatus(asarPath);
    assert.equal(status.found, true);
    assert.equal(status.appVersion, '2.35.2');
    assert.equal(status.backupVersion, '2.35.1');
    assert.equal(status.clientUpgradedSincePatch, true);
    assert.equal(status.state, 'client-upgraded');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // Verify root one-click scripts exist and point to scripts/cli.mjs
  const winBat = fs.readFileSync(path.join(ROOT_DIR, 'Windows-一键汉化工具.bat'), 'utf8');
  assert.match(winBat, /chcp 65001/);
  assert.match(winBat, /scripts\\cli\.mjs/);

  const macCmd = fs.readFileSync(path.join(ROOT_DIR, 'macOS-一键汉化工具.command'), 'utf8');
  assert.match(macCmd, /scripts\/cli\.mjs/);

  const linuxSh = fs.readFileSync(path.join(ROOT_DIR, 'Linux-一键汉化工具.sh'), 'utf8');
  assert.match(linuxSh, /scripts\/cli\.mjs/);
});

test('Swarm sidecar UI translates empty state & board chrome while protecting agent post bodies and syncing subframe locale', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);

  // 1. Swarm empty state (with inline <code>/swarm</code>) + board scoped chrome + protected worker messages
  const { win, doc, storage } = createMockEnv();
  const emptySec = doc.createElement('section');
  emptySec.setAttribute('data-testid', 'swarm-empty-state');
  const emptyTitle = doc.createElement('h2');
  emptyTitle.textContent = 'No swarm in this conversation';
  const emptyBody = doc.createElement('p');
  const emptyBefore = doc.createTextNode(
    'Open this pane from a conversation to see its swarm. Swarms started there appear here automatically; start one with ',
  );
  const swarmCode = doc.createElement('code');
  swarmCode.textContent = '/swarm';
  const emptyDot = doc.createTextNode('.');
  emptyBody.appendChild(emptyBefore);
  emptyBody.appendChild(swarmCode);
  emptyBody.appendChild(emptyDot);
  const emptyHint = doc.createElement('p');
  emptyHint.appendChild(doc.createElement('span'));
  const watchingText = doc.createTextNode('Watching for a swarm');
  emptyHint.appendChild(watchingText);
  emptySec.appendChild(emptyTitle);
  emptySec.appendChild(emptyBody);
  emptySec.appendChild(emptyHint);

  const board = doc.createElement('div');
  board.setAttribute('data-testid', 'swarm-board');
  const swarmTitle = doc.createElement('h1');
  swarmTitle.setAttribute('data-testid', 'swarm-title');
  swarmTitle.textContent = 'Board';
  const liveLabel = doc.createElement('span');
  liveLabel.textContent = 'Live';
  const boardTab = doc.createElement('button');
  boardTab.appendChild(doc.createTextNode('Board'));
  const tabCount = doc.createElement('span');
  tabCount.textContent = '12';
  boardTab.appendChild(tabCount);
  const msgBody = doc.createElement('div');
  msgBody.className = 'msg-body md';
  msgBody.textContent = 'Settings';
  board.appendChild(swarmTitle);
  board.appendChild(liveLabel);
  board.appendChild(boardTab);
  board.appendChild(msgBody);

  doc.body.appendChild(emptySec);
  doc.body.appendChild(board);

  const translator = createTranslator(bundle, { window: win, document: doc, storage });
  translator.translateTree(doc.body);

  assert.equal(emptyTitle.textContent, '当前对话尚无多代理协作');
  assert.equal(
    emptyBefore.nodeValue,
    '请从对话中打开此面板以查看其多代理协作。在该对话中启动的协作会自动显示于此；启动命令： ',
  );
  assert.equal(swarmCode.textContent, '/swarm');
  assert.equal(emptyDot.nodeValue, '.');
  assert.equal(watchingText.nodeValue, '正在等待多代理协作启动');
  assert.equal(liveLabel.textContent, '实时');
  assert.equal(boardTab.childNodes[0].nodeValue, '看板');
  assert.equal(tabCount.textContent, '12');
  // Protected Swarm user/agent content must stay untouched
  assert.equal(swarmTitle.textContent, 'Board');
  assert.equal(msgBody.textContent, 'Settings');

  // Round-trip back to English
  translator.setLocale('en');
  assert.equal(emptyTitle.textContent, 'No swarm in this conversation');
  assert.equal(watchingText.nodeValue, 'Watching for a swarm');
  assert.equal(liveLabel.textContent, 'Live');

  // 2. Subframe bootstrap skips floating UI and synchronizes locale via postMessage with top window
  const topEnv = createMockEnv();
  const childEnv = createMockEnv();
  const topMsgHandlers = [];
  const childMsgHandlers = [];
  topEnv.win.self = topEnv.win;
  topEnv.win.top = topEnv.win;
  topEnv.win.addEventListener = (t, fn) => {
    if (t === 'message') topMsgHandlers.push(fn);
  };
  topEnv.win.postMessage = (data) => {
    for (const fn of topMsgHandlers) fn({ data, source: childEnv.win });
  };
  childEnv.win.self = childEnv.win;
  childEnv.win.top = topEnv.win;
  childEnv.win.parent = topEnv.win;
  childEnv.win.addEventListener = (t, fn) => {
    if (t === 'message') childMsgHandlers.push(fn);
  };
  childEnv.win.postMessage = (data) => {
    for (const fn of childMsgHandlers) fn({ data, source: topEnv.win });
  };

  const iframeEl = topEnv.doc.createElement('iframe');
  iframeEl.contentWindow = childEnv.win;
  topEnv.doc.body.appendChild(iframeEl);

  const childHeading = childEnv.doc.createElement('h2');
  childHeading.textContent = 'No swarm in this conversation';
  childEnv.doc.body.appendChild(childHeading);

  // Start Hub in English, then mount Swarm subframe -> subframe should sync to English without floating button
  topEnv.storage.setItem('antigravity_i18n_locale', 'en');
  const topApi = bootstrapAntigravityI18n(bundle, createTranslator, mountLanguageUI, {
    window: topEnv.win,
    document: topEnv.doc,
    storage: topEnv.storage,
  });
  let uiMountedInChild = false;
  const childApi = bootstrapAntigravityI18n(
    bundle,
    createTranslator,
    () => {
      uiMountedInChild = true;
      return null;
    },
    { window: childEnv.win, document: childEnv.doc, storage: childEnv.storage },
  );

  assert.equal(topApi.isSubframe, false);
  assert.equal(childApi.isSubframe, true);
  assert.equal(uiMountedInChild, false, 'Subframe must not mount duplicate floating button or settings UI');
  assert.equal(childApi.getLocale(), 'en');
  assert.equal(childHeading.textContent, 'No swarm in this conversation');

  // Switch Hub to zh-CN -> broadcasts to iframe automatically
  topApi.setLocale('zh-CN');
  assert.equal(childApi.getLocale(), 'zh-CN');
  assert.equal(childHeading.textContent, '当前对话尚无多代理协作');

  // 3. Main-process hook injects into plugin:// subframes and CDP filter allows plugin:// iframes only
  const mainHookWithSubframe = buildMainMenuHookSnippet(
    { 'zh-CN': { File: '文件' } },
    'zh-CN',
    'window.__TEST_SUBFRAME__ = true;',
  );
  assert.doesNotThrow(() => new Function(mainHookWithSubframe));
  assert.ok(mainHookWithSubframe.includes('did-frame-finish-load'));
  assert.ok(mainHookWithSubframe.includes("startsWith('plugin://')"));

  assert.equal(
    isInjectableCdpTarget({
      type: 'iframe',
      url: 'plugin://abc123def456/?conversationId=1',
      webSocketDebuggerUrl: 'ws://1',
    }),
    true,
  );
  assert.equal(
    isInjectableCdpTarget({
      type: 'iframe',
      url: 'https://example.com/embed',
      webSocketDebuggerUrl: 'ws://1',
    }),
    false,
  );
});

test('baseline model quota banner translates cleanly and Windows shortcut uses Antigravity.exe icon', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });

  assert.equal(translator.translateString('Baseline model quota reached'), '基础模型配额已用尽');
  assert.equal(
    translator.translateString(
      "Your plan's baseline quota will refresh on 2026/12/4 21:02:12. To continue using this model now, enable AI Credit overages.",
    ),
    '当前方案的基础配额将于 2026/12/4 21:02:12 刷新。如需立即继续使用此模型，请启用 AI 积分超额抵扣。',
  );
  assert.equal(translator.translateString('See Plans'), '查看方案');
  assert.equal(translator.translateString('Enable Overages'), '启用超额抵扣');
  assert.equal(
    translator.translateString(
      'You have hit your weekly limit, it refreshes in 4 days, 11 hours. If on a supported paid plan, you can use AI credits in the interim or upgrade to a higher tier.',
    ),
    '已用尽本周额度，将在 4 天 11 小时后重置。如当前为支持的付费方案，期间可使用 AI 积分抵扣或升级至更高方案。',
  );
  assert.equal(
    translator.translateString(
      'You have hit your 5-hour limit, it refreshes in 2 hours, 35 minutes. If on a supported paid plan, you can use AI credits in the interim or upgrade to a higher tier.',
    ),
    '已用尽 5 小时额度，将在 2 小时 35 分钟后重置。如当前为支持的付费方案，期间可使用 AI 积分抵扣或升级至更高方案。',
  );

  // Verify React-split adjacent text nodes inside quota banner merge and round-trip cleanly
  const bannerBody = doc.createElement('p');
  bannerBody.appendChild(doc.createTextNode("Your plan's baseline quota will refresh on "));
  bannerBody.appendChild(doc.createTextNode('2026/12/4 21:02:12'));
  bannerBody.appendChild(doc.createTextNode('. To continue using this model now, enable AI Credit overages.'));
  doc.body.appendChild(bannerBody);
  translator.translateTree(doc.body);
  assert.equal(
    bannerBody.textContent,
    '当前方案的基础配额将于 2026/12/4 21:02:12 刷新。如需立即继续使用此模型，请启用 AI 积分超额抵扣。',
  );
  translator.setLocale('en');
  assert.equal(
    bannerBody.textContent,
    "Your plan's baseline quota will refresh on 2026/12/4 21:02:12. To continue using this model now, enable AI Credit overages.",
  );

  // Verify start-windows.ps1 preserves UTF-8 BOM (required by Windows PowerShell 5.1) and sets IconLocation
  const ps1Path = path.join(ROOT_DIR, 'launcher', 'start-windows.ps1');
  const ps1Buf = fs.readFileSync(ps1Path);
  assert.deepEqual([...ps1Buf.slice(0, 3)], [0xef, 0xbb, 0xbf], 'start-windows.ps1 must keep UTF-8 BOM');
  const ps1Text = ps1Buf.toString('utf8');
  assert.match(ps1Text, /\$Shortcut\.IconLocation\s*=\s*"\$IconExe,0"/);

  if (process.platform === 'win32') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-i18n-lnk-'));
    try {
      const mockExe = path.join(tmp, 'Antigravity.exe');
      const tmpLnk = path.join(tmp, 'Antigravity (中文版).lnk');
      fs.writeFileSync(mockExe, '');

      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          ps1Path,
          '-CreateShortcut',
          '-ShortcutPath',
          tmpLnk,
          '-AppPath',
          mockExe,
        ],
        { cwd: ROOT_DIR, stdio: 'pipe' },
      );

      assert.ok(fs.existsSync(tmpLnk), 'Shortcut .lnk file should be created');
      const iconLoc = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${tmpLnk.replace(/'/g, "''")}'); Write-Output $s.IconLocation`,
        ],
        { encoding: 'utf8' },
      ).trim();
      assert.equal(iconLoc.toLowerCase(), `${mockExe.toLowerCase()},0`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

test('global permissions custom preset controls translate cleanly', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });

  assert.equal(translator.translateString('Global Permissions'), '全局权限');
  assert.equal(translator.translateString('Security preset'), '安全预设');
  assert.equal(
    translator.translateString('Controls the actions the agent can take.'),
    '控制 Agent 可以执行的操作范围。',
  );
  assert.equal(
    translator.translateString('Outside of folders file access policy'),
    '文件夹外文件访问策略',
  );
  assert.equal(
    translator.translateString(
      'Configures how the agent tries to access files outside of its working folders.',
    ),
    '配置 Agent 访问工作文件夹之外文件时的策略。',
  );
  assert.equal(translator.translateString('Always Ask'), '始终询问');
  assert.equal(translator.translateString('Always Allow'), '始终允许');
  assert.equal(translator.translateString('Always Deny'), '始终拒绝');
  assert.equal(
    translator.translateString('Terminal command auto execution'),
    '终端命令自动执行',
  );
  assert.equal(
    translator.translateString(
      'Controls whether terminal commands require your approval before running.',
    ),
    '控制运行终端命令前是否需要你的批准。',
  );
  assert.equal(translator.translateString('Require Review'), '需要确认');
  assert.equal(translator.translateString('Agent Decides'), '由 Agent 决定');

  // Unaffiliated Conversations / Customizations token breakdown page
  assert.equal(
    translator.translateString('Settings for conversations outside of projects.'),
    '项目外对话的相关设置。',
  );
  assert.equal(
    translator.translateString(
      'The breakdown below shows token usage from customizations like rules, skills, and MCP. If a budget is exceeded, large rules are demoted to path pointers and large customizations are excluded automatically.',
    ),
    '下方明细展示了规则、技能和 MCP 等自定义配置的 Token 占用情况。超出预算时，较大的规则将自动降级为路径引用，较大的自定义配置将被自动排除。',
  );
  assert.equal(translator.translateString('Show 8 breakdowns'), '展开 8 项明细');
  assert.equal(translator.translateString('Hide 8 breakdowns'), '收起 8 项明细');
  assert.equal(translator.translateString('Global'), '全局');
  assert.equal(translator.translateString('Plugin: chrome-devtools-plugin'), '插件：chrome-devtools-plugin');

  // Project settings page
  assert.equal(translator.translateString('Manage project folders and settings.'), '管理项目文件夹与设置。');
  assert.equal(translator.translateString('Folders'), '文件夹');
  assert.equal(translator.translateString('Add Folder'), '添加文件夹');
  assert.equal(translator.translateString('+ Add Folder'), '+ 添加文件夹');

  // Enterprise / Business Models & Usage page (including inline <a>documentation</a> link)
  assert.equal(translator.translateString('Your plan: Gemini Enterprise Standard'), '当前方案：Gemini Enterprise Standard');
  assert.equal(translator.translateString('Managed by your organization.'), '由你的组织管理。');
  assert.equal(translator.translateString('Model Quota'), '模型配额');

  const quotaCard = doc.createElement('div');
  const beforeLink = doc.createTextNode('For Antigravity Business consumption options, see ');
  const docLink = doc.createElement('a');
  docLink.textContent = 'documentation';
  const afterLink = doc.createTextNode('.');
  quotaCard.appendChild(beforeLink);
  quotaCard.appendChild(docLink);
  quotaCard.appendChild(afterLink);
  doc.body.appendChild(quotaCard);

  translator.translateTree(quotaCard);
  assert.equal(beforeLink.nodeValue, '有关 Antigravity Business 的用量方案，请参阅 ');
  assert.equal(docLink.textContent, '文档');
  assert.equal(afterLink.nodeValue, '.');

  translator.setLocale('en');
  assert.equal(beforeLink.nodeValue, 'For Antigravity Business consumption options, see ');
  assert.equal(docLink.textContent, 'documentation');
  assert.equal(afterLink.nodeValue, '.');

  // Enterprise Browser subagent disabled notice & Unaffiliated Conversations local permissions page
  translator.setLocale('zh-CN');
  assert.equal(
    translator.translateString(
      'The browser subagent has been disabled by your administrator. Contact your administrator to enable browser use.',
    ),
    '浏览器子代理已被你的管理员禁用。请联系管理员以启用浏览器功能。',
  );
  assert.equal(
    translator.translateString('Agent settings and permissions for conversations outside of projects.'),
    '项目外对话的 Agent 设置与权限。',
  );
  assert.equal(translator.translateString('Inherit Global'), '继承全局');
  assert.equal(translator.translateString('File access rules'), '文件访问规则');
  assert.equal(
    translator.translateString('Configure allowed and denied paths for file reads and writes.'),
    '配置允许和拒绝读写文件的路径规则。',
  );
  assert.equal(translator.translateString('Terminal commands'), '终端命令');
  assert.equal(translator.translateString('Configure allowed terminal commands.'), '配置允许执行的终端命令。');
  assert.equal(translator.translateString('Commands outside sandbox'), '沙箱外命令');
  assert.equal(
    translator.translateString('Configure allowed commands outside the sandbox.'),
    '配置允许在沙箱外执行的命令。',
  );
  assert.equal(translator.translateString('MCP tools'), 'MCP 工具');
  assert.equal(
    translator.translateString('Configure external tools via Model Context Protocol.'),
    '通过 Model Context Protocol 配置外部工具。',
  );
  assert.equal(translator.translateString('Network Permissions'), '网络权限');
  assert.equal(translator.translateString('Terminal & Tooling Permissions'), '终端与工具权限');
  assert.equal(translator.translateString('There are no customizations enabled.'), '当前未启用任何自定义配置。');

  // Account page: multi-paragraph telemetry notice (single \n\n text node), Project ID, Manage button
  assert.equal(
    translator.translateString(
      'When toggled on, Antigravity collects usage data to help Google enhance performance and features.\n\nTelemetry is turned off for your account. This means Antigravity does not collect any of your prompts, content, or model responses, but will still collect general usage patterns (e.g., feature adoption, active user counts).',
    ),
    '开启后，Antigravity 会收集使用数据以帮助 Google 改进性能与功能。\n\n你的账号已关闭遥测数据收集。这意味着 Antigravity 不会收集你的提示词、内容或模型回复，但仍会收集常规使用情况（例如功能使用率、活跃用户数）。',
  );
  assert.equal(
    translator.translateString(
      'Telemetry is turned off for your account. This means Antigravity does not collect any of your prompts, content, or model responses, but will still collect general usage patterns (e.g., feature adoption, active user counts).',
    ),
    '你的账号已关闭遥测数据收集。这意味着 Antigravity 不会收集你的提示词、内容或模型回复，但仍会收集常规使用情况（例如功能使用率、活跃用户数）。',
  );
  assert.equal(translator.translateString('Project ID: unitecare-it'), '项目 ID：unitecare-it');
  assert.equal(translator.translateString('Project ID:'), '项目 ID：');
  assert.equal(translator.translateString('Organization ID: org-123'), '组织 ID：org-123');
  assert.equal(translator.translateString('Manage'), '管理');

  // Permission rule sub-modals & long untranslated description scanner (>140 chars)
  assert.equal(translator.translateString('Allowed URLs'), '允许的 URL');
  assert.equal(translator.translateString('Denied paths'), '拒绝的路径');
  assert.equal(translator.translateString('Add rule'), '添加规则');
  assert.equal(translator.translateString('Inherited from global'), '继承自全局设置');
  assert.equal(translator.translateString('Clear Browsing History'), '清除浏览历史');

  const longUntranslatedEl = doc.createElement('p');
  const longText =
    'This is a deliberately long multi-sentence settings description exceeding one hundred and forty characters so the built-in untranslated scanner can capture it cleanly for community dictionary updates.';
  longUntranslatedEl.textContent = longText;
  doc.body.appendChild(longUntranslatedEl);
  const scannedLong = translator.collectUntranslated(longUntranslatedEl);
  assert.equal(scannedLong[longText], '');

  // Local Permissions subtitle split around inline Global Permissions & Learn more links
  const localPermSub = doc.createElement('div');
  const permBefore = doc.createTextNode('Also includes ');
  const permGlobalLink = doc.createElement('a');
  permGlobalLink.textContent = 'Global Permissions';
  const permMid = doc.createTextNode(' when working in these conversations. ');
  const permLearnMore = doc.createElement('a');
  permLearnMore.textContent = 'Learn more';
  const permDot = doc.createTextNode('.');
  localPermSub.appendChild(permBefore);
  localPermSub.appendChild(permGlobalLink);
  localPermSub.appendChild(permMid);
  localPermSub.appendChild(permLearnMore);
  localPermSub.appendChild(permDot);
  doc.body.appendChild(localPermSub);

  translator.translateTree(localPermSub);
  assert.equal(permBefore.nodeValue, '同时包含 ');
  assert.equal(permGlobalLink.textContent, '全局权限');
  assert.equal(permMid.nodeValue, ' （在这些对话中生效）。 ');
  assert.equal(permLearnMore.textContent, '了解更多');
  assert.equal(permDot.nodeValue, '.');

  translator.setLocale('en');
  assert.equal(permBefore.nodeValue, 'Also includes ');
  assert.equal(permGlobalLink.textContent, 'Global Permissions');
  assert.equal(permMid.nodeValue, ' when working in these conversations. ');
  assert.equal(permLearnMore.textContent, 'Learn more');

  // Team/Enterprise customizations, org policy tooltips, sandbox host notice & path permission dialog
  translator.setLocale('zh-CN');
  assert.equal(translator.translateString('Search customizations...'), '搜索自定义配置...');
  assert.equal(translator.translateString('Built In'), '内置');
  assert.equal(translator.translateString('Unlock the power of agent swarms.'), '解锁多代理协作的强大能力。');
  assert.equal(translator.translateString('Skills & Rules'), '技能与规则');
  assert.equal(translator.translateString('Custom Agents'), '自定义 Agent');
  assert.equal(
    translator.translateString('Your administrator has disabled MCP servers for this workspace.'),
    '你的管理员已为此工作区禁用 MCP 服务器。',
  );
  assert.equal(translator.translateString('Disabled by organization policy'), '已被组织策略禁用');
  assert.equal(
    translator.translateString("Default needs the terminal sandbox, which isn't available on this host."),
    '「默认」模式需要终端沙箱，但当前主机不支持此功能。',
  );
  assert.equal(translator.translateString('Allow read access to this path?'), '是否允许读取此路径？');
  assert.equal(translator.translateString('Allow write access to this path?'), '是否允许写入此路径？');
  assert.equal(
    translator.translateString('Allow read access to C:/Users/ASUS/.gemini/config/mcp_config.json?'),
    '是否允许读取 C:/Users/ASUS/.gemini/config/mcp_config.json？',
  );
  assert.equal(
    translator.translateString('Yes, and always allow in this conversation'),
    '是，且当前对话始终允许',
  );
  assert.equal(
    translator.translateString("Yes, and always allow 'read_file' in this conversation"),
    "是，且当前对话始终允许 'read_file'",
  );
  assert.equal(translator.translateString('Yes, and always allow'), '是，且始终允许');

  // Model selector tooltip, Orchestrator effort suffix & plan upgrade button
  assert.equal(translator.translateString('Select Model'), '选择模型');
  assert.equal(translator.translateString('Select Model Ctrl+/'), '选择模型 Ctrl+/');
  assert.equal(
    translator.translateString('Applies to /btw and messages sent after this turn'),
    '适用于 /btw 及本轮之后发送的消息',
  );
  assert.equal(translator.translateString('Upgrade to AI Ultra'), '升级至 AI Ultra');
  assert.equal(translator.translateString('Upgrade to Team'), '升级至 Team');
  assert.equal(translator.translateString('Gemini 4 Neon High'), 'Gemini 4 Neon 高');
  assert.equal(translator.translateString('Gemini 4 Neon'), 'Gemini 4 Neon');
});

test('floating language badge supports dragging, viewport clamping, persistence, and click/drag separation', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });
  const ui = mountLanguageUI(translator, { window: win, document: doc, storage });

  const badge = doc.querySelector('[data-ag-i18n-ui="floating-badge"]');
  const tooltip = doc.querySelector('[data-ag-i18n-ui="floating-tooltip"]');
  assert.ok(badge, 'Floating badge should be mounted by default');
  assert.ok(tooltip, 'Custom hover tooltip should be mounted with floating badge');
  assert.equal(tooltip.getAttribute('data-visible'), 'false');
  assert.equal(tooltip.textContent, '点击切换语言 · 按住可拖动 (Ctrl+Alt+L)');
  badge.getBoundingClientRect = () => ({ left: 1150, top: 750, width: 34, height: 34 });
  tooltip.getBoundingClientRect = () => ({ left: 0, top: 0, width: 220, height: 28 });

  // 0. Hovering shows clamped custom tooltip; pointerdown/pointerleave hides it; top edge flips below
  badge.dispatchEvent({ type: 'pointerenter' });
  assert.equal(tooltip.getAttribute('data-visible'), 'true');
  assert.equal(tooltip.getAttribute('data-placement'), 'top');
  assert.equal(tooltip.style.left, '972px');
  assert.equal(tooltip.style.top, '714px');

  badge.dispatchEvent({ type: 'pointerleave' });
  assert.equal(tooltip.getAttribute('data-visible'), 'false');

  // Near top edge, tooltip automatically flips below the badge
  badge.getBoundingClientRect = () => ({ left: 10, top: 10, width: 34, height: 34 });
  badge.dispatchEvent({ type: 'mouseenter' });
  assert.equal(tooltip.getAttribute('data-visible'), 'true');
  assert.equal(tooltip.getAttribute('data-placement'), 'bottom');
  assert.equal(tooltip.style.left, '8px');
  assert.equal(tooltip.style.top, '52px');

  // Switching language updates tooltip copy immediately
  translator.setLocale('en');
  assert.equal(tooltip.textContent, 'Click to switch language · Hold to drag (Ctrl+Alt+L)');
  translator.setLocale('zh-CN');
  assert.equal(tooltip.textContent, '点击切换语言 · 按住可拖动 (Ctrl+Alt+L)');

  // Restore bottom-right rect for drag tests
  badge.getBoundingClientRect = () => ({ left: 1150, top: 750, width: 34, height: 34 });

  // 1. Plain click (< 5px movement) opens the language modal and hides tooltip
  badge.dispatchEvent({ type: 'pointerdown', button: 0, pointerId: 1, clientX: 1167, clientY: 767 });
  assert.equal(tooltip.getAttribute('data-visible'), 'false');
  win.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 1169, clientY: 768 });
  win.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 1169, clientY: 768 });
  badge.dispatchEvent({ type: 'click' });
  assert.ok(doc.querySelector('[data-ag-i18n-ui="modal-backdrop"]'), 'Click without drag should open modal');
  ui.closeLanguageModal();

  // 2. Dragging moves badge, persists clamped coordinates, and suppresses accidental click modal
  badge.dispatchEvent({ type: 'pointerdown', button: 0, pointerId: 2, clientX: 1167, clientY: 767 });
  win.dispatchEvent({ type: 'pointermove', pointerId: 2, clientX: 967, clientY: 567 });
  assert.equal(badge.getAttribute('data-dragging'), 'true');
  assert.equal(badge.style.left, '950px');
  assert.equal(badge.style.top, '550px');
  assert.equal(badge.style.right, 'auto');
  assert.equal(badge.style.bottom, 'auto');

  win.dispatchEvent({ type: 'pointerup', pointerId: 2, clientX: 967, clientY: 567 });
  assert.equal(badge.getAttribute('data-dragging'), 'false');
  badge.dispatchEvent({ type: 'click' });
  assert.equal(
    doc.querySelector('[data-ag-i18n-ui="modal-backdrop"]'),
    null,
    'Trailing click right after drag release must NOT open modal',
  );
  assert.deepEqual(JSON.parse(storage.getItem('antigravity_i18n_floating_pos')), { left: 950, top: 550 });

  // 3. Window shrink re-clamps saved badge inside visible viewport
  win.innerWidth = 600;
  win.innerHeight = 400;
  win.dispatchEvent({ type: 'resize' });
  assert.equal(badge.style.left, '558px');
  assert.equal(badge.style.top, '358px');

  // 4. Re-mounting restores persisted position clamped to current viewport
  ui.destroy();
  const ui2 = mountLanguageUI(translator, { window: win, document: doc, storage });
  const badge2 = doc.querySelector('[data-ag-i18n-ui="floating-badge"]');
  assert.equal(badge2.style.left, '558px');
  assert.equal(badge2.style.top, '358px');
  ui2.destroy();
  assert.equal(doc.querySelector('[data-ag-i18n-ui="floating-tooltip"]'), null);
});

test('Antigravity 2.37.0 model selector plan groups, View Usage quota panel, and long settings descriptions translate cleanly', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });

  // 1. Plan-locked model group + plan footer + View Usage panel with React-split "% left" text nodes
  const panel = doc.createElement('div');
  panel.setAttribute('data-testid', 'model-selector-panel');

  const lockedHeader = doc.createElement('div');
  lockedHeader.textContent = 'Not available on your plan';
  const upgradeAccess = doc.createElement('span');
  upgradeAccess.textContent = 'Upgrade for access';
  const planName = doc.createElement('span');
  planName.textContent = 'Starter Quota';
  const planSub = doc.createElement('span');
  planSub.textContent = 'Higher limits on AI Pro';

  // React renders `<span>{18}{"% left"}</span>` as two adjacent text nodes
  const pctSpan = doc.createElement('span');
  pctSpan.appendChild(doc.createTextNode('18'));
  pctSpan.appendChild(doc.createTextNode('% left'));

  const detailDaily = doc.createElement('span');
  detailDaily.textContent = 'Daily limit, resets in 3h 20m';
  const detailWeekly = doc.createElement('span');
  detailWeekly.textContent = 'Weekly limit, resets in 4d 12h';
  const detail5h = doc.createElement('span');
  detail5h.textContent = '5h limit, resets in <1m';

  panel.appendChild(lockedHeader);
  panel.appendChild(upgradeAccess);
  panel.appendChild(planName);
  panel.appendChild(planSub);
  panel.appendChild(pctSpan);
  panel.appendChild(detailDaily);
  panel.appendChild(detailWeekly);
  panel.appendChild(detail5h);
  doc.body.appendChild(panel);

  translator.translateTree(panel);

  assert.equal(lockedHeader.textContent, '当前订阅方案不可用');
  assert.equal(upgradeAccess.textContent, '升级以获取访问权限');
  assert.equal(planName.textContent, '入门配额');
  assert.equal(planSub.textContent, '升级 AI Pro 获得更高额度');
  assert.equal(pctSpan.textContent, '剩余 18%');
  assert.equal(detailDaily.textContent, '每日额度，3 小时 20 分钟后重置');
  assert.equal(detailWeekly.textContent, '每周额度，4 天 12 小时后重置');
  assert.equal(detail5h.textContent, '5 小时额度，1 分钟内重置');

  // Round-trip back to English preserves split text nodes and original text
  translator.setLocale('en');
  assert.equal(lockedHeader.textContent, 'Not available on your plan');
  assert.equal(pctSpan.textContent, '18% left');
  assert.equal(detailDaily.textContent, 'Daily limit, resets in 3h 20m');

  // 2. Long 2.37.0 settings descriptions (>260 chars) & new UI panels
  translator.setLocale('zh-CN');
  assert.equal(translator.translateString('View plans'), '查看方案');
  assert.equal(translator.translateString('No quota information available.'), '暂无配额信息。');
  assert.equal(translator.translateString('Start paid Pro for Argon & Neon'), '开通付费 Pro 使用 Argon 与 Neon');
  assert.equal(translator.translateString('Higher limits on AI Ultra'), '升级 AI Ultra 获得更高额度');
  assert.equal(translator.translateString('Upgrade for highest rate limits'), '升级以获得最高额度上限');
  assert.equal(translator.translateString('Terminal placement'), '终端显示位置');
  assert.equal(translator.translateString('Bottom Panel'), '底部面板');
  assert.equal(translator.translateString('Side Panel'), '侧边面板');
  assert.equal(translator.translateString('No active terminals'), '暂无活动终端');
  assert.equal(translator.translateString('Starting terminal…'), '正在启动终端…');
  assert.equal(translator.translateString('Browser JavaScript execution policy'), '浏览器 JavaScript 执行策略');
  assert.equal(translator.translateString('Context and quota indicator'), '上下文与配额指示器');
  assert.equal(translator.translateString('GitHub Permissions'), 'GitHub 权限');
  assert.equal(
    translator.translateString(
      'Let the agent open URLs, read web pages, and interact with browser content. This gives the agent access to important (and often critical) knowledge and methods of validation, but any browser integration does increase exposure to external malicious parties for security exploits.',
    ),
    '允许 Agent 打开网址、读取网页并与浏览器内容交互。这能让 Agent 获取关键信息并进行验证，但集成浏览器也会增加遭遇外部恶意攻击面与安全漏洞的风险。',
  );
  assert.equal(
    translator.translateString(
      'The agent never asks for confirmation before executing terminal commands (except those in the Deny list). This provides the agent with the maximum ability to operate over long periods without intervention, but also has the highest risk of the agent executing an unsafe terminal command.',
    ),
    'Agent 在执行终端命令前从不请求确认（拒绝列表中的命令除外）。这能让 Agent 长时间自主运行而无需人工干预，但执行不安全终端命令的风险也最高。',
  );

  // 3. Settings search input, Models group tooltip, AI credits row, and Danger Zone Delete Project split DOM
  const searchInput = doc.createElement('input');
  searchInput.setAttribute('placeholder', 'Search settings');
  searchInput.setAttribute('aria-label', 'Search settings');

  const deleteDesc = doc.createElement('span');
  const delPrefix = doc.createTextNode('Permanently delete');
  const delSpace = doc.createTextNode(' ');
  const delProjectName = doc.createElement('strong');
  delProjectName.textContent = 'antigravity chinese';
  const delIncluding = doc.createTextNode(' including ');
  const delCounts = doc.createElement('strong');
  delCounts.textContent = '17 active conversations and 1 archived conversation';
  const delDot = doc.createTextNode('.');
  deleteDesc.appendChild(delPrefix);
  deleteDesc.appendChild(delSpace);
  deleteDesc.appendChild(delProjectName);
  deleteDesc.appendChild(delIncluding);
  deleteDesc.appendChild(delCounts);
  deleteDesc.appendChild(delDot);

  const creditsRow = doc.createElement('div');
  const creditsLabel = doc.createElement('span');
  creditsLabel.textContent = 'Available AI credits: 0';
  const seeActivity = doc.createElement('a');
  seeActivity.textContent = 'See Activity';
  const getMoreCredits = doc.createElement('a');
  getMoreCredits.textContent = 'Get More AI Credits';
  creditsRow.appendChild(creditsLabel);
  creditsRow.appendChild(seeActivity);
  creditsRow.appendChild(getMoreCredits);

  const groupTooltip = doc.createElement('div');
  groupTooltip.textContent =
    'Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen, Orchestrator (Neon), Orchestrator (Carbon), Orchestrator (Argon)';

  const container = doc.createElement('div');
  container.appendChild(searchInput);
  container.appendChild(deleteDesc);
  container.appendChild(creditsRow);
  container.appendChild(groupTooltip);
  doc.body.appendChild(container);

  translator.translateTree(container);

  assert.equal(searchInput.getAttribute('placeholder'), '搜索设置');
  assert.equal(searchInput.getAttribute('aria-label'), '搜索设置');
  assert.equal(delPrefix.nodeValue, '永久删除');
  assert.equal(delProjectName.textContent, 'antigravity chinese');
  assert.equal(delIncluding.nodeValue, ' 包含 ');
  assert.equal(delCounts.textContent, '17 个活跃对话和 1 个已归档对话');
  assert.equal(creditsLabel.textContent, '可用 AI 积分：0');
  assert.equal(seeActivity.textContent, '查看使用记录');
  assert.equal(getMoreCredits.textContent, '获取更多 AI 积分');
  assert.equal(
    groupTooltip.textContent,
    '此分组包含的模型：Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen, Orchestrator (Neon), Orchestrator (Carbon), Orchestrator (Argon)',
  );

  // 4. Markdown-rendered system toast (`isMarkdown: true` inside `[data-testid="toast-notification"]`)
  //    MUST translate title & body while still protecting inline <code> and non-toast Markdown roots
  const toast = doc.createElement('div');
  toast.setAttribute('data-testid', 'toast-notification');
  const toastTitleMd = doc.createElement('div');
  toastTitleMd.setAttribute('data-markdown-root', 'true');
  toastTitleMd.textContent = 'Conversation Archived';
  const toastMsgMd = doc.createElement('div');
  toastMsgMd.setAttribute('data-markdown-root', 'true');
  const toastP = doc.createElement('p');
  const toastPrefix = doc.createTextNode('View archived in the sidebar (');
  const toastIcon = doc.createElement('svg');
  const toastSuffix = doc.createTextNode(' menu).');
  toastP.appendChild(toastPrefix);
  toastP.appendChild(toastIcon);
  toastP.appendChild(toastSuffix);
  const toastCode = doc.createElement('code');
  toastCode.textContent = 'Settings';
  toastMsgMd.appendChild(toastP);
  toastMsgMd.appendChild(toastCode);
  const toastUndo = doc.createElement('button');
  toastUndo.textContent = 'Undo';
  toast.appendChild(toastTitleMd);
  toast.appendChild(toastMsgMd);
  toast.appendChild(toastUndo);

  const chatMd = doc.createElement('div');
  chatMd.setAttribute('data-markdown-root', 'true');
  chatMd.textContent = 'Conversation Archived';

  doc.body.appendChild(toast);
  doc.body.appendChild(chatMd);

  translator.translateTree(toast);
  translator.translateTree(chatMd);

  assert.equal(toastTitleMd.textContent, '对话已归档');
  assert.equal(toastPrefix.nodeValue, '在侧边栏中查看已归档对话（');
  assert.equal(toastSuffix.nodeValue, ' 菜单）。');
  assert.equal(toastCode.textContent, 'Settings');
  assert.equal(toastUndo.textContent, '撤销');
  assert.equal(chatMd.textContent, 'Conversation Archived');

  translator.setLocale('en');
  assert.equal(toastTitleMd.textContent, 'Conversation Archived');
  assert.equal(toastPrefix.nodeValue, 'View archived in the sidebar (');
  assert.equal(toastSuffix.nodeValue, ' menu).');
});

test('project/branch selectors protect literal folder names like "Default" while translating built-in placeholders and 2.38.0 UI', () => {
  const { bundle, menuLocales } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });

  // 1. Project selector dropdown item named "Default" MUST NOT be translated to "默认",
  //    while its nested hover action button ("Project Settings") MUST still translate.
  const projectList = doc.createElement('div');
  projectList.setAttribute('data-testid', 'project-selector-list');

  const defaultProjectItem = doc.createElement('div');
  defaultProjectItem.setAttribute('data-testid', 'project-selector-item');
  defaultProjectItem.setAttribute('data-project-name', 'Default');
  const defaultProjectSpan = doc.createElement('span');
  defaultProjectSpan.setAttribute('title', 'Default');
  defaultProjectSpan.textContent = 'Default';
  const itemSettingsBtn = doc.createElement('button');
  itemSettingsBtn.setAttribute('data-testid', 'project-selector-item-settings');
  itemSettingsBtn.setAttribute('aria-label', 'Project Settings');
  itemSettingsBtn.textContent = 'Project Settings';
  defaultProjectItem.appendChild(defaultProjectSpan);
  defaultProjectItem.appendChild(itemSettingsBtn);

  const createProjectItem = doc.createElement('button');
  createProjectItem.textContent = 'Create Project';
  const noProjectItem = doc.createElement('button');
  noProjectItem.textContent = 'No Project';
  projectList.appendChild(defaultProjectItem);
  projectList.appendChild(createProjectItem);
  projectList.appendChild(noProjectItem);

  // 2. Composer project selector trigger pill:
  //    - When showing a real project named "Default", stays "Default" and is skipped by untranslated scanner
  //    - When showing built-in placeholders ("No Project", "Select Project", "New Workspace"), translates cleanly
  const triggerWithProject = doc.createElement('button');
  triggerWithProject.setAttribute('data-testid', 'project-selector-trigger');
  const triggerProjectSpan = doc.createElement('span');
  triggerProjectSpan.textContent = 'Default';
  triggerWithProject.appendChild(triggerProjectSpan);

  const triggerNoProject = doc.createElement('button');
  triggerNoProject.setAttribute('data-testid', 'project-selector-trigger');
  const triggerNoProjectSpan = doc.createElement('span');
  triggerNoProjectSpan.textContent = 'No Project';
  triggerNoProject.appendChild(triggerNoProjectSpan);

  // 3. Git branch pill/options, GitHub repo item, SSH host item, voice transcript & automation instructions stay protected
  const branchPill = doc.createElement('span');
  branchPill.setAttribute('data-testid', 'branch-pill-label');
  branchPill.textContent = 'Default';
  const branchOption = doc.createElement('div');
  branchOption.setAttribute('data-testid', 'branch-option');
  branchOption.textContent = 'Docs';
  const voiceUser = doc.createElement('div');
  voiceUser.setAttribute('data-testid', 'voice-user-message');
  voiceUser.textContent = 'Settings';
  const autoName = doc.createElement('div');
  autoName.setAttribute('data-testid', 'automation-name');
  autoName.textContent = 'Default';
  const compConfirmMsg = doc.createElement('div');
  compConfirmMsg.setAttribute('data-testid', 'computer-confirmation-message');
  compConfirmMsg.textContent = 'Settings';

  // 4. Scoped 2.38.0 Computer Use containers translate short words ONLY inside their scopes
  const compCard = doc.createElement('div');
  compCard.setAttribute('data-testid', 'computer-confirmation-card');
  const compActionLabel = doc.createElement('span');
  compActionLabel.textContent = 'Action';
  const compAppLabel = doc.createElement('span');
  compAppLabel.textContent = 'App';
  compCard.appendChild(compActionLabel);
  compCard.appendChild(compAppLabel);

  const compPolicies = doc.createElement('div');
  compPolicies.setAttribute('data-testid', 'computer-app-policies');
  const alwaysOpt = doc.createElement('span');
  alwaysOpt.textContent = 'Always';
  const neverOpt = doc.createElement('span');
  neverOpt.textContent = 'Never';
  compPolicies.appendChild(alwaysOpt);
  compPolicies.appendChild(neverOpt);

  const root = doc.createElement('div');
  for (const el of [
    projectList,
    triggerWithProject,
    triggerNoProject,
    branchPill,
    branchOption,
    voiceUser,
    autoName,
    compConfirmMsg,
    compCard,
    compPolicies,
  ]) {
    root.appendChild(el);
  }
  doc.body.appendChild(root);

  translator.translateTree(root);

  assert.equal(defaultProjectSpan.textContent, 'Default');
  assert.equal(defaultProjectSpan.getAttribute('title'), 'Default');
  assert.equal(itemSettingsBtn.textContent, '项目设置');
  assert.equal(itemSettingsBtn.getAttribute('aria-label'), '项目设置');
  assert.equal(createProjectItem.textContent, '创建项目');
  assert.equal(noProjectItem.textContent, '不选择项目');

  assert.equal(triggerProjectSpan.textContent, 'Default');
  assert.equal(triggerNoProjectSpan.textContent, '不选择项目');
  const scannedTrigger = translator.collectUntranslated(triggerWithProject);
  assert.deepEqual(scannedTrigger, {});

  assert.equal(branchPill.textContent, 'Default');
  assert.equal(branchOption.textContent, 'Docs');
  assert.equal(voiceUser.textContent, 'Settings');
  assert.equal(autoName.textContent, 'Default');
  assert.equal(compConfirmMsg.textContent, 'Settings');

  assert.equal(compActionLabel.textContent, '操作');
  assert.equal(compAppLabel.textContent, '应用');
  assert.equal(alwaysOpt.textContent, '始终允许');
  assert.equal(neverOpt.textContent, '永不允许');
  // Outside computer-app-policies / computer-confirmation-card, short scoped words remain untouched
  assert.equal(translator.translateString('Always'), 'Always');
  assert.equal(translator.translateString('Action'), 'Action');

  // 5. Key Antigravity 2.38.0 translations (seasonal touches, banked resets, browser/Chrome import, settings, voice, trust)
  assert.equal(translator.translateString('Hide snow'), '隐藏雪花');
  assert.equal(translator.translateString('Hide Seasonal Touches'), '隐藏节日装饰');
  assert.equal(translator.translateString('Seasonal touches'), '节日装饰');
  assert.equal(translator.translateString('Small holiday details through Jan 1'), '在 1 月 1 日前展示节日氛围细节');
  assert.equal(translator.translateString('Banked Resets'), '配额重置次数');
  assert.equal(translator.translateString('Use 1 banked reset?'), '使用 1 次配额重置？');
  assert.equal(translator.translateString('Gemini quota restored to 100%!'), 'Gemini 配额已恢复至 100%！');
  assert.equal(translator.translateString('3 left'), '剩余 3 次');
  assert.equal(
    translator.translateString('Gemini models · Expires Jan 15 (12d left)'),
    'Gemini models · Jan 15 过期（剩余 12 天）',
  );
  assert.equal(translator.translateString('Hide name and email'), '隐藏姓名和邮箱');
  assert.equal(translator.translateString('Browsing data'), '浏览数据');
  assert.equal(translator.translateString('Cookies by Site'), '按站点管理 Cookie');
  assert.equal(translator.translateString('Import cookies from Chrome (github.com)'), '从 Chrome 导入 Cookie (github.com)');
  assert.equal(
    translator.translateString('Imported 5 cookies from Default and reloaded github.com.'),
    '已从 Default 导入 5 条 Cookie 并重新加载 github.com。',
  );
  assert.equal(translator.translateString('Download location'), '下载位置');
  assert.equal(translator.translateString('Change…'), '更改…');
  assert.equal(translator.translateString('API Keys'), 'API 密钥');
  assert.equal(translator.translateString('Chime volume'), '提示音音量');
  assert.equal(translator.translateString('Dictation languages'), '听写语言');
  assert.equal(translator.translateString('Trust folders in my-repo?'), '信任 my-repo 中的文件夹？');
  assert.equal(translator.translateString('Narrator read up to #42 of 100'), '播报员已读至第 #42 条（共 100 条）');

  // 6. Electron menu hook preserves literal `&&` ampersand (e.g. "Deny && Stop") while stripping single `&` mnemonics
  const snippet = buildMainMenuHookSnippet(menuLocales, 'zh-CN');
  let capturedTemplate = null;
  const fakeElectron = {
    Menu: {
      buildFromTemplate(tpl) {
        capturedTemplate = tpl;
        return tpl;
      },
    },
  };
  const runHook = new Function('require', 'process', snippet);
  runHook(
    (id) => (id === 'electron' ? fakeElectron : null),
    { env: { ANTIGRAVITY_LOCALE: 'zh-CN' } },
  );
  fakeElectron.Menu.buildFromTemplate([
    {
      label: '&File',
      submenu: [
        { label: 'Review in Hub' },
        { label: 'Deny && Stop' },
        { label: 'Stop all agents' },
        { label: 'Connection info…' },
      ],
    },
  ]);
  assert.equal(capturedTemplate[0].label, '文件');
  assert.equal(capturedTemplate[0].submenu[0].label, '在 Hub 中查看');
  assert.equal(capturedTemplate[0].submenu[1].label, '拒绝并停止');
  assert.equal(capturedTemplate[0].submenu[2].label, '停止所有 Agent');
  assert.equal(capturedTemplate[0].submenu[3].label, '连接信息…');
});

test('covers Antigravity 2.38.0 follow-up localization gaps (API keys, Chrome cookies, banked resets, trust, voice, automations, swarm)', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });
  translator.setLocale('zh-CN');

  // 1. Scoped split-node containers for Banked Resets (avoiding global pollution of "available" and "You have")
  const countSpan = doc.createElement('span');
  countSpan.setAttribute('data-testid', 'banked-resets-count');
  const countNum = doc.createTextNode('3');
  const countAvail = doc.createTextNode(' available');
  countSpan.appendChild(countNum);
  countSpan.appendChild(countAvail);

  const countSplitSpan = doc.createElement('span');
  countSplitSpan.setAttribute('data-testid', 'banked-resets-count');
  const countBadge = doc.createElement('strong');
  countBadge.textContent = '3';
  const countSplitAvail = doc.createTextNode(' available');
  countSplitSpan.appendChild(countBadge);
  countSplitSpan.appendChild(countSplitAvail);

  const offerHint = doc.createElement('span');
  offerHint.setAttribute('data-testid', 'banked-reset-offer-hint');
  const youHaveNode = doc.createTextNode('You have');
  const spaceNode = doc.createTextNode(' ');
  const resetNameNode = doc.createElement('strong');
  resetNameNode.textContent = '1 banked reset';
  const suffixNode = doc.createTextNode(' — use it now to restore 100%.');
  offerHint.appendChild(youHaveNode);
  offerHint.appendChild(spaceNode);
  offerHint.appendChild(resetNameNode);
  offerHint.appendChild(suffixNode);

  // API Keys inline-link subtitle split nodes
  const apiSubtitle = doc.createElement('div');
  const apiAdd = doc.createTextNode('Add ');
  const apiLink = doc.createElement('a');
  apiLink.textContent = 'your Google AI Studio key';
  const apiTail = doc.createTextNode(' to use Gemini models at API pricing for chats on this computer.');
  apiSubtitle.appendChild(apiAdd);
  apiSubtitle.appendChild(apiLink);
  apiSubtitle.appendChild(apiTail);

  const root = doc.createElement('div');
  root.appendChild(countSpan);
  root.appendChild(countSplitSpan);
  root.appendChild(offerHint);
  root.appendChild(apiSubtitle);
  doc.body.appendChild(root);

  translator.translateTree(root);

  assert.equal(countSpan.textContent, '可用 3 次');
  assert.equal(countBadge.textContent, '3');
  assert.equal(countSplitAvail.nodeValue, ' 次可用');
  assert.equal(youHaveNode.nodeValue, '你拥有');
  assert.equal(resetNameNode.textContent, '1 次配额重置');
  assert.equal(suffixNode.nodeValue, ' —— 立即使用可恢复至 100%。');
  assert.equal(apiAdd.nodeValue, '添加 ');
  assert.equal(apiLink.textContent, '你的 Google AI Studio 密钥');
  assert.equal(apiTail.nodeValue, ' 以按 API 计费在本机对话中使用 Gemini 模型。');

  // Outside their scopes, short words stay untouched
  assert.equal(translator.translateString('available'), 'available');
  assert.equal(translator.translateString('You have'), 'You have');

  // 2. Banked Resets, Effort tiers, API Keys & Settings gaps
  assert.equal(translator.translateString('Use banked reset (2 left)'), '使用配额重置（剩余 2 次）');
  assert.equal(
    translator.translateString('Redeemed 1 banked reset! Gemini Pro limits are back to 100%.'),
    '已使用 1 banked reset！Gemini Pro limits 已恢复至 100%。',
  );
  assert.equal(translator.translateString('Gemini Pro + Flash limits'), 'Gemini Pro + Flash 配额');
  assert.equal(translator.translateString('Extra'), '极高');
  assert.equal(translator.translateString('Max'), '最高');
  assert.equal(translator.translateString('Changes take effect after restarting Antigravity.'), '重启 Antigravity 后生效。');
  assert.equal(translator.translateString('Saved Gemini API key ending in 1234'), '已保存尾号为 1234 的 Gemini API 密钥');
  assert.equal(translator.translateString('Send after the current tool call.'), '在当前工具调用完成后发送。');

  // 3. Built-in browser Cookies by Site, Chrome Cookie Import, Downloads & Approved Sites
  assert.equal(translator.translateString('Import from Chrome'), '从 Chrome 导入');
  assert.equal(translator.translateString('Import selected'), '导入所选');
  assert.equal(translator.translateString('Chrome: Default'), 'Chrome：Default');
  assert.equal(translator.translateString('Deleted cookies for github.com'), '已删除 github.com 的 Cookie');
  assert.equal(translator.translateString('5 cookies for github.com'), 'github.com 的 5 条 Cookie');
  assert.equal(translator.translateString('No sites match “github”.'), '没有匹配“github”的站点。');
  assert.equal(
    translator.translateString('Imported 4 cookies for github.com from Default.'),
    '已从 Default 为 github.com 导入 4 条 Cookie。',
  );
  assert.equal(translator.translateString('Downloads, 65% complete'), '下载进度 65%');
  assert.equal(translator.translateString('No recent downloads'), '暂无近期下载');
  assert.equal(translator.translateString('Approved Sites'), '已批准站点');
  assert.equal(translator.translateString('Organization Allowed Domains (Read-Only)'), '组织允许的域名（只读）');

  // 4. Computer Use, Workspace Trust, Voice, Automations & Swarm filters
  assert.equal(translator.translateString('Checking app identity…'), '正在验证应用身份…');
  assert.equal(translator.translateString('· verified by Google LLC'), '· 已由 Google LLC 验证');
  assert.equal(translator.translateString('Last used 2026-12-08'), '上次使用：2026-12-08');
  assert.equal(translator.translateString('Workspace Trust is off'), '工作区信任已关闭');
  assert.equal(translator.translateString('Trusted through /repo'), '已通过 /repo 继承信任');
  assert.equal(translator.translateString('Summarizing call…'), '正在总结通话…');
  assert.equal(translator.translateString('Started voice chat · 10:00 AM'), '已开始语音对话 · 10:00 AM');
  assert.equal(translator.translateString('New automation'), '新建自动化任务');
  assert.equal(translator.translateString('Step 2 of 4'), '第 2 / 4 步');
  assert.equal(translator.translateString('Paused. Resume it to schedule the next run.'), '已暂停。恢复后将自动排期下次运行。');
  assert.equal(translator.translateString('3 subagents/tasks running'), '3 个子代理/任务运行中');
  assert.equal(translator.translateString('Waiting for 2 timers'), '正在等待 2 个计时器');
  assert.equal(translator.translateString('From anyone'), '所有发送者');
  assert.equal(translator.translateString('Real-time gaps'), '按真实时间间隔');

  // 5. Environment (Credentials: Network secrets & Environment variables) page
  assert.equal(
    translator.translateString('Configure global network secrets and environment variables for your remote environments.'),
    '为你的远程环境配置全局网络密钥和环境变量。',
  );
  assert.equal(translator.translateString('Network secrets'), '网络密钥');
  assert.equal(translator.translateString('+ Add secret'), '+ 添加密钥');
  assert.equal(translator.translateString('No global network secrets saved yet.'), '尚未保存任何全局网络密钥。');
  assert.equal(translator.translateString('Environment variables'), '环境变量');
  assert.equal(translator.translateString('+ Add variable'), '+ 添加变量');
  assert.equal(translator.translateString('No global environment variables saved yet.'), '尚未保存任何全局环境变量。');
  assert.equal(translator.translateString('Delete Network Secret'), '删除网络密钥');

  // 6. User project name "Default" stays verbatim in Settings sidebar, Project Settings header, and Danger Zone
  const settingsSidebar = doc.createElement('div');
  settingsSidebar.setAttribute('data-testid', 'settings-sidebar');

  const settingsHeadingWrap = doc.createElement('div');
  const settingsHeading = doc.createElement('h1');
  settingsHeading.textContent = 'Settings';
  settingsHeadingWrap.appendChild(settingsHeading);

  const builtinList = doc.createElement('div');
  const generalNavWrap = doc.createElement('div');
  const generalNavBtn = doc.createElement('button');
  generalNavBtn.setAttribute('data-testid', 'settings-nav-item-General');
  const generalNavSpan = doc.createElement('span');
  generalNavSpan.textContent = 'General';
  generalNavBtn.appendChild(generalNavSpan);
  generalNavWrap.appendChild(generalNavBtn);
  builtinList.appendChild(generalNavWrap);

  const projectsHeadingWrap = doc.createElement('div');
  const projectsHeading = doc.createElement('h2');
  projectsHeading.textContent = 'Projects';
  projectsHeadingWrap.appendChild(projectsHeading);

  const projectsList = doc.createElement('div');
  const defaultProjWrap = doc.createElement('div');
  const defaultProjBtn = doc.createElement('button');
  defaultProjBtn.setAttribute('data-testid', 'settings-nav-item-Default');
  const defaultProjSpan = doc.createElement('span');
  defaultProjSpan.textContent = 'Default';
  defaultProjBtn.appendChild(defaultProjSpan);
  defaultProjWrap.appendChild(defaultProjBtn);

  const showAllProjBtn = doc.createElement('button');
  showAllProjBtn.textContent = 'Show All';
  projectsList.appendChild(defaultProjWrap);
  projectsList.appendChild(showAllProjBtn);

  const notInProjHeadingWrap = doc.createElement('div');
  const notInProjHeading = doc.createElement('h2');
  notInProjHeading.textContent = 'Not in Project';
  notInProjHeadingWrap.appendChild(notInProjHeading);

  const notInProjList = doc.createElement('div');
  const convNavWrap = doc.createElement('div');
  const convNavBtn = doc.createElement('button');
  convNavBtn.setAttribute('data-testid', 'settings-nav-item-Conversations');
  const convNavSpan = doc.createElement('span');
  convNavSpan.textContent = 'Conversations';
  convNavBtn.appendChild(convNavSpan);
  convNavWrap.appendChild(convNavBtn);
  notInProjList.appendChild(convNavWrap);

  for (const el of [
    settingsHeadingWrap,
    builtinList,
    projectsHeadingWrap,
    projectsList,
    notInProjHeadingWrap,
    notInProjList,
  ]) {
    settingsSidebar.appendChild(el);
  }

  // Project Settings header: <span>Default</span> + <button aria-label="Edit project name">
  const projHeaderRow = doc.createElement('div');
  const projHeaderTitle = doc.createElement('span');
  projHeaderTitle.textContent = 'Default';
  const projHeaderEditBtn = doc.createElement('button');
  projHeaderEditBtn.setAttribute('aria-label', 'Edit project name');
  projHeaderRow.appendChild(projHeaderTitle);
  projHeaderRow.appendChild(projHeaderEditBtn);

  // Danger zone description: Permanently delete <strong>Default</strong>.
  const dangerDesc = doc.createElement('span');
  const dangerPrefix = doc.createTextNode('Permanently delete ');
  const dangerProjStrong = doc.createElement('strong');
  dangerProjStrong.textContent = 'Default';
  const dangerDot = doc.createTextNode('.');
  dangerDesc.appendChild(dangerPrefix);
  dangerDesc.appendChild(dangerProjStrong);
  dangerDesc.appendChild(dangerDot);

  const settingsWrap = doc.createElement('div');
  settingsWrap.appendChild(settingsSidebar);
  settingsWrap.appendChild(projHeaderRow);
  settingsWrap.appendChild(dangerDesc);
  doc.body.appendChild(settingsWrap);

  translator.translateTree(settingsWrap);

  assert.equal(settingsHeading.textContent, '设置');
  assert.equal(generalNavSpan.textContent, '通用');
  assert.equal(projectsHeading.textContent, '项目');
  assert.equal(defaultProjSpan.textContent, 'Default');
  assert.equal(showAllProjBtn.textContent, '显示全部');
  assert.equal(notInProjHeading.textContent, '未归属项目');
  assert.equal(convNavSpan.textContent, '对话列表');

  assert.equal(projHeaderTitle.textContent, 'Default');
  assert.equal(projHeaderEditBtn.getAttribute('aria-label'), '编辑项目名称');
  assert.equal(dangerPrefix.nodeValue, '永久删除 ');
  assert.equal(dangerProjStrong.textContent, 'Default');
});

test('adapts Antigravity 2.39.0 UI (guided model selection, snooze, side questions, shortcuts, GitHub policies, swarm hive, download filename protection)', () => {
  const { bundle, menuLocales } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });

  // 1. Settings & 2.39.0 new controls
  assert.equal(translator.translateString('Guided model selection'), '引导式模型选择');
  assert.equal(
    translator.translateString(
      "Use each model's recommended thinking level. Turn off to choose thinking levels manually.",
    ),
    '使用每个模型推荐的思考强度；关闭后可手动选择思考强度。',
  );
  assert.equal(translator.translateString('Agent emotes'), 'Agent 表情动效');
  assert.equal(translator.translateString('Agent Access'), 'Agent 访问权限');
  assert.equal(translator.translateString('VS Code keyboard shortcuts'), 'VS Code 键盘快捷键');
  assert.equal(translator.translateString('Reset All to Defaults'), '全部恢复默认');
  assert.equal(translator.translateString('Computer Use'), '桌面操作');
  assert.equal(translator.translateString('App permissions were reset. Every app asks again.'), '应用权限已重置，之后使用每个应用时都会重新询问。');
  assert.equal(translator.translateString('Open in Remote Control'), '在远程控制中打开');
  assert.equal(translator.translateString('#1 Primary'), '#1 首选');
  assert.equal(translator.translateString('Choose Antigravity\'s Voice'), '选择 Antigravity 语音');
  assert.equal(translator.translateString('Tool Permissions'), '工具权限');
  assert.equal(translator.translateString('+ Add workflow run policy'), '+ 添加工作流运行策略');
  assert.equal(translator.translateString('Agent Hooks Configuration'), 'Agent 钩子配置');
  assert.equal(translator.translateString('Your MCP servers'), '你的 MCP 服务器');
  assert.equal(translator.translateString('Fix with Agent'), '使用 Agent 修复');
  assert.equal(translator.translateString('Context Providers'), '上下文提供程序');

  // 2. Sidebar, Inbox Mode, Snooze & Team Agents
  assert.equal(translator.translateString('Inbox Mode'), '收件箱模式');
  assert.equal(translator.translateString('Working Section'), '运行中分组');
  assert.equal(translator.translateString('Auto-Resolve'), '自动归结');
  assert.equal(translator.translateString('Auto Pin'), '自动置顶');
  assert.equal(translator.translateString('In 1 hour'), '1 小时后');
  assert.equal(translator.translateString('Waking in 3 hours.'), '将在 3 小时后唤醒。');
  assert.equal(translator.translateString('Until Tomorrow, 9:00 AM.'), '推迟至明天 9:00 AM。');
  assert.equal(translator.translateString('Until Mon 9:00 AM.'), '推迟至下周一 9:00 AM。');
  assert.equal(translator.translateString('Wake now'), '立即唤醒');
  assert.equal(translator.translateString('New Team Agent'), '新建团队 Agent');
  assert.equal(translator.translateString('Show Release Bot in sidebar'), '在侧边栏中显示 Release Bot');
  assert.equal(translator.translateString('Hide Release Bot from sidebar'), '从侧边栏隐藏 Release Bot');
  assert.equal(translator.translateString('Work in a New Worktree'), '在新的 Worktree 中工作');

  // 3. Chat, Side Question, Connectors, Cost Summary, Automations, Terminal & Dynamic Patterns
  assert.equal(translator.translateString('Side Question'), '支线提问');
  assert.equal(
    translator.translateString('Ask a side question without interrupting the main conversation'),
    '在不打断主对话的情况下提出支线问题',
  );
  assert.equal(translator.translateString('Connectors'), '连接器');
  assert.equal(translator.translateString('Browse Connectors'), '浏览连接器');
  assert.equal(translator.translateString('Context Window'), '上下文窗口');
  assert.equal(translator.translateString('Cost summary: $0.12'), '费用摘要：$0.12');
  assert.equal(translator.translateString('Plan, 3 of 5 steps done'), '计划：已完成 3 / 5 步');
  assert.equal(translator.translateString('Voice Speed, 1.5x'), '语音倍速，1.5x');
  assert.equal(translator.translateString('12 lines added, 4 lines removed'), '新增 12 行，删除 4 行');
  assert.equal(translator.translateString('Show 3 more (7 remaining)'), '再显示 3 项（剩余 7 项）');
  assert.equal(translator.translateString('Show 2 more subagents'), '再显示 2 个子代理');
  assert.equal(translator.translateString('Password Prompt Blocked'), '已拦截密码输入提示');
  assert.equal(translator.translateString('Match Condition (CEL)'), '匹配条件 (CEL)');
  assert.equal(translator.translateString('Set up or change a remote automation in chat'), '在对话中配置或修改远程自动化任务');
  assert.equal(
    translator.translateString('Move this conversation to "My Project"?'),
    '要将此对话移动到「My Project」吗？',
  );
  assert.equal(
    translator.translateString('Remove this conversation from its project?'),
    '要将此对话从当前项目中移除吗？',
  );
  assert.equal(
    translator.translateString(
      'You have 2 conversations in progress. Updating will interrupt them, and they will automatically resume once the update completes.',
    ),
    '当前有 2 个对话正在进行中。更新将会中断这些对话，并在更新完成后自动恢复。',
  );

  // 4. Native tray menu 2.39.0 update
  assert.equal(menuLocales['zh-CN']['Stop all desktop agents'], '停止所有桌面 Agent');

  // 5. Swarm Hive view scoped & global entries
  const swarmBoard = doc.createElement('div');
  swarmBoard.setAttribute('data-testid', 'swarm-board');
  const hiveThreads = doc.createElement('span');
  hiveThreads.textContent = 'Threads';
  const hiveRunsOn = doc.createElement('span');
  hiveRunsOn.textContent = 'Runs on Gemini 4';
  const hiveGoTo = doc.createElement('span');
  hiveGoTo.textContent = 'Go to #12 on the Board';
  const hiveLag = doc.createElement('span');
  hiveLag.textContent = '3 posts since the view was updated';
  swarmBoard.appendChild(hiveThreads);
  swarmBoard.appendChild(hiveRunsOn);
  swarmBoard.appendChild(hiveGoTo);
  swarmBoard.appendChild(hiveLag);

  // 6. Strict protection of downloaded filenames in built-in browser drawer
  const dlFilename = doc.createElement('span');
  dlFilename.setAttribute('data-testid', 'webview-download-filename');
  dlFilename.setAttribute('title', 'Default');
  dlFilename.textContent = 'Default';
  const dlRow = doc.createElement('div');
  dlRow.appendChild(dlFilename);

  doc.body.appendChild(swarmBoard);
  doc.body.appendChild(dlRow);

  translator.translateTree(doc.body);

  assert.equal(hiveThreads.textContent, '线程');
  assert.equal(hiveRunsOn.textContent, '运行于 Gemini 4');
  assert.equal(hiveGoTo.textContent, '跳转到看板中的 #12');
  assert.equal(hiveLag.textContent, '自视图更新以来新增 3 条消息');
  assert.equal(dlFilename.textContent, 'Default');
  assert.equal(dlFilename.getAttribute('title'), 'Default');
});

test('adapts Antigravity 2.40.0 UI (Git VCS, tabs, live browser, themes, caution modal, PDF viewer, tray status, new DOM protections)', () => {
  const { bundle, menuLocales } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });

  // 1. Git VCS commit / amend / push / stage / diff controls
  assert.equal(translator.translateString('Uncommitted'), '未提交更改');
  assert.equal(translator.translateString('Commit staged changes'), '提交已暂存更改');
  assert.equal(translator.translateString('Stage and commit all changes'), '暂存并提交全部更改');
  assert.equal(translator.translateString('Amend'), '修订提交');
  assert.equal(translator.translateString('Push'), '推送');
  assert.equal(translator.translateString('Discard unstaged changes'), '放弃未暂存的更改');
  assert.equal(translator.translateString('Pushed 3 commits to origin/main.'), '已将 3 个提交推送至 origin/main。');
  assert.equal(translator.translateString('Pushed to origin/main.'), '已推送至 origin/main。');
  assert.equal(translator.translateString('Published feat/i18n to origin.'), '已将 feat/i18n 发布至 origin。');

  // 2. Side panel tabs, new tab view, live browser & fork controls
  assert.equal(translator.translateString('Keep Open'), '保持打开');
  assert.equal(translator.translateString('Pin Tab'), '固定标签页');
  assert.equal(translator.translateString('Unpin Tab'), '取消固定标签页');
  assert.equal(translator.translateString('Mute Tab'), '静音标签页');
  assert.equal(translator.translateString('Close Tabs to the Right'), '关闭右侧标签页');
  assert.equal(translator.translateString('Search tabs, files and more'), '搜索标签页、文件及更多内容');
  assert.equal(translator.translateString('Search Google for "antigravity"'), '在 Google 中搜索“antigravity”');
  assert.equal(translator.translateString('Live browser'), '实时浏览器');
  assert.equal(translator.translateString('Browser is working'), '浏览器正在运行');
  assert.equal(translator.translateString('Fork in Current Folder'), '在当前文件夹中分支对话');
  assert.equal(translator.translateString('Fork in New Git Worktree'), '在新的 Git Worktree 中分支对话');

  // 3. Plugin themes, caution modal & marketplace
  assert.equal(translator.translateString('Themes'), '主题');
  assert.equal(translator.translateString('Add & apply'), '添加并应用');
  assert.equal(translator.translateString('Enable & apply'), '启用并应用');
  assert.equal(translator.translateString('Add & apply Dracula'), '添加并应用 Dracula');
  assert.equal(translator.translateString('Review plugin before installing'), '安装前审查插件');
  assert.equal(translator.translateString('Review skill before installing'), '安装前审查技能');
  assert.equal(
    translator.translateString('Install folder "/tmp/foo" is already in use'),
    '安装目录 “/tmp/foo” 已被占用',
  );
  assert.equal(
    translator.translateString('Installed plugins sync across your desktop and remote sessions.'),
    '已安装的插件会在你的桌面端和远程会话之间自动同步。',
  );
  assert.equal(translator.translateString('Search for "figma" in the Marketplace'), '在插件市场中搜索“figma”');

  // 4. PDF viewer, quota/auth/voice errors, inbox & browser security/cookie import
  assert.equal(translator.translateString('Fit to Width'), '适应宽度');
  assert.equal(translator.translateString('Comment on page 4'), '第 4 页的评论');
  assert.equal(translator.translateString('Out of quota · resets in 2h 15m'), '配额已用尽 · 将在 2h 15m 后重置');
  assert.equal(translator.translateString('5-hour usage limit reached'), '已达到 5 小时用量上限');
  assert.equal(translator.translateString('Authentication expired'), '登录认证已过期');
  assert.equal(translator.translateString('Retrying transcription (attempt 2)…'), '正在重试语音转写（第 2 次尝试）…');
  assert.equal(
    translator.translateString(
      '2 agents are working quietly in the background. Anything that needs your input will show up here.',
    ),
    '2 个 Agent 正在后台静默运行。需要你输入或确认的事项会显示在这里。',
  );
  assert.equal(
    translator.translateString('Imported 5 cookies from Chrome Default and reloaded github.com.'),
    '已从 Chrome Default 导入 5 条 Cookie 并重新加载 github.com。',
  );
  assert.equal(
    translator.translateString('Imported 5 cookies for github.com from Chrome Default.'),
    '已从 Chrome Default 为 github.com 导入 5 条 Cookie。',
  );
  assert.equal(
    translator.translateString('The browser blocked the download of installer.exe'),
    '浏览器已阻止下载 installer.exe',
  );

  // 5. Swarm Hive 2.40.0 scoped & global entries
  const swarmBoard = doc.createElement('div');
  swarmBoard.setAttribute('data-testid', 'swarm-board');
  const hiveCompare = doc.createElement('span');
  hiveCompare.textContent = 'Compare then and now';
  const hiveProgress = doc.createElement('span');
  hiveProgress.textContent = '4 of 6 tasks done';
  const hiveDone = doc.createElement('span');
  hiveDone.setAttribute('aria-label', 'done');
  const hiveQueued = doc.createElement('span');
  hiveQueued.setAttribute('aria-label', 'queued');
  const hiveItemDone = doc.createElement('span');
  hiveItemDone.textContent = 'Build done';
  swarmBoard.appendChild(hiveCompare);
  swarmBoard.appendChild(hiveProgress);
  swarmBoard.appendChild(hiveDone);
  swarmBoard.appendChild(hiveQueued);
  swarmBoard.appendChild(hiveItemDone);

  // 6. Strict DOM protection for user file names, media titles, side-question titles, and repo labels
  const fileTitle = doc.createElement('span');
  fileTitle.setAttribute('data-testid', 'file-title-name');
  fileTitle.textContent = 'Default';
  const mediaTitle = doc.createElement('div');
  mediaTitle.setAttribute('data-testid', 'media-modal-title');
  mediaTitle.textContent = 'Changes';
  const sideQuestionTitle = doc.createElement('span');
  sideQuestionTitle.setAttribute('data-testid', 'side-question-tab-header-name');
  sideQuestionTitle.textContent = 'Themes';
  const repoLabel = doc.createElement('div');
  repoLabel.setAttribute('data-testid', 'branch-repo-label');
  repoLabel.textContent = 'Default';

  doc.body.appendChild(swarmBoard);
  doc.body.appendChild(fileTitle);
  doc.body.appendChild(mediaTitle);
  doc.body.appendChild(sideQuestionTitle);
  doc.body.appendChild(repoLabel);

  translator.translateTree(doc.body);

  assert.equal(hiveCompare.textContent, '对比历史与当前状态');
  assert.equal(hiveProgress.textContent, '已完成 4 / 6 项任务');
  assert.equal(hiveDone.getAttribute('aria-label'), '已完成');
  assert.equal(hiveQueued.getAttribute('aria-label'), '排队中');
  assert.equal(hiveItemDone.textContent, 'Build 已完成');
  assert.equal(fileTitle.textContent, 'Default');
  assert.equal(mediaTitle.textContent, 'Changes');
  assert.equal(sideQuestionTitle.textContent, 'Themes');
  assert.equal(repoLabel.textContent, 'Default');

  // 7. Native desktop tray menu hook translates dynamic "Agent (App) · <status>" suffixes
  assert.equal(menuLocales['zh-CN']['Needs confirmation'], '需要确认');
  assert.equal(menuLocales['zh-CN']["You're in control"], '由你控制中');
  const hookCode = buildMainMenuHookSnippet(menuLocales, 'zh-CN');
  let capturedTemplate = null;
  const mockElectron = {
    Menu: {
      buildFromTemplate(tpl) {
        capturedTemplate = tpl;
        return tpl;
      },
    },
  };
  const runHook = new Function('require', 'process', hookCode);
  runHook((mod) => (mod === 'electron' ? mockElectron : {}), { env: {} });
  mockElectron.Menu.buildFromTemplate([
    { label: 'Stop all desktop agents' },
    {
      label: 'Browser Agent (Chrome) · Needs confirmation',
      submenu: [{ label: 'Review in Hub' }, { label: 'Deny && Stop' }],
    },
    { label: "Helper · You're in control" },
  ]);
  assert.equal(capturedTemplate[0].label, '停止所有桌面 Agent');
  assert.equal(capturedTemplate[1].label, 'Browser Agent (Chrome) · 需要确认');
  assert.equal(capturedTemplate[1].submenu[0].label, '在 Hub 中查看');
  assert.equal(capturedTemplate[1].submenu[1].label, '拒绝并停止');
  assert.equal(capturedTemplate[2].label, 'Helper · 由你控制中');
});

test('adapts Antigravity 2.40.1 UI (PDF comments/smart notice, site access, recordings, automations, Git conflicts, invitations, new DOM protections)', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage });

  // 1. Settings, Site Access, Recordings, Automations & Folder validation
  assert.equal(
    translator.translateString(
      'Websites allowed, asked, or blocked for the agent. Clicking "Always allow" on a prompt adds the site here.',
    ),
    '配置允许、询问或阻止 Agent 访问的网站。在提示中点击“始终允许”会将站点添加到此处。',
  );
  assert.equal(translator.translateString('Banked resets vault'), '已存重置次数保险库');
  assert.equal(translator.translateString('Deleted 3 recordings (12.4 MB)'), '已删除 3 条录音（12.4 MB）');
  assert.equal(translator.translateString('3 calls · 12.4 MB'), '3 次通话 · 12.4 MB');
  assert.equal(translator.translateString('Build with Google Plugins'), 'Build With Google 插件');
  assert.equal(translator.translateString('Build with Firebase Plugins'), '使用 Firebase 插件构建');
  assert.equal(
    translator.translateString('Make alice@example.com the default github account'),
    '将 alice@example.com 设为默认的 github 账号',
  );
  assert.equal(
    translator.translateString('Cannot add folder: "/bad/path" is not a valid folder location.'),
    '无法添加文件夹：“/bad/path”不是有效的文件夹位置。',
  );
  assert.equal(
    translator.translateString('The folder “foo” does not exist. Would you like to create it?'),
    '文件夹“foo”不存在，是否要创建？',
  );
  assert.equal(translator.translateString('“foo” isn’t a valid folder name.'), '“foo”不是有效的文件夹名称。');
  assert.equal(translator.translateString('Started "Daily Sync".'), '已启动“Daily Sync”。');
  assert.equal(translator.translateString('Failed to start "Daily Sync".'), '启动“Daily Sync”失败。');
  assert.equal(translator.translateString('Enabled "Daily Sync".'), '已启用“Daily Sync”。');
  assert.equal(translator.translateString('Failed to save "Daily Sync"'), '保存“Daily Sync”失败');
  assert.equal(translator.translateString('Automation credentials expired'), '自动化凭据已过期');
  assert.equal(translator.translateString('Automation credentials expiring soon'), '自动化凭据即将过期');
  assert.equal(translator.translateString('Keep: 0 9 * * 1'), '保持原计划：0 9 * * 1');
  assert.equal(translator.translateString('Back to modes, choose model for Fast'), '返回模式列表，为 Fast 选择模型');

  // 2. Chat, Side Question, Queued Messages, Live Chat, Git Conflicts, Invitations & PDF Viewer
  assert.equal(translator.translateString('Live chat'), '实时语音对话');
  assert.equal(translator.translateString('End Live chat'), '结束实时语音对话');
  assert.equal(translator.translateString('Stop side question'), '停止支线提问');
  assert.equal(translator.translateString('Question 2 of 5'), '第 2 / 5 个问题');
  assert.equal(translator.translateString('Collapse queued messages'), '收起排队消息');
  assert.equal(translator.translateString('Expand queued messages'), '展开排队消息');
  assert.equal(translator.translateString('Send command input?'), '是否发送命令输入？');
  assert.equal(translator.translateString('View Diff for app.ts'), '查看 app.ts 的差异');
  assert.equal(translator.translateString('Checked out in feature-branch'), '已在 feature-branch 中检出');
  assert.equal(translator.translateString('Unpin conversation'), '取消置顶对话');
  assert.equal(translator.translateString('Pin conversation'), '置顶对话');
  assert.equal(translator.translateString('Resolve conversation'), '归结对话');
  assert.equal(translator.translateString('Decline invitation to Team Alpha'), '拒绝加入 Team Alpha 的邀请');
  assert.equal(translator.translateString('Accept invitation to Team Alpha'), '接受加入 Team Alpha 的邀请');
  assert.equal(translator.translateString('2 invites, review project invitations'), '2 invites，查看项目邀请');
  assert.equal(translator.translateString('Show all (3 hidden)'), '显示全部（已隐藏 3 项）');
  assert.equal(translator.translateString('Hide Thumbnail Sidebar'), '隐藏缩略图侧边栏');
  assert.equal(translator.translateString('Show Thumbnail Sidebar'), '显示缩略图侧边栏');
  assert.equal(translator.translateString('Switch to Light Mode'), '切换为浅色模式');
  assert.equal(translator.translateString('Switch to Dark Mode'), '切换为深色模式');
  assert.equal(translator.translateString('No comments yet'), '暂无评论');
  assert.equal(
    translator.translateString('Select text in the PDF and click + Add to start commenting.'),
    '在 PDF 中选中文本，然后点击“+ 添加”即可开始评论。',
  );
  assert.equal(translator.translateString('Scroll to: Section 1 on page 2'), '滚动至第 2 页：Section 1');
  assert.equal(translator.translateString('Page 3 failed to load'), '第 3 页加载失败');
  assert.equal(translator.translateString('Go to page 4'), '跳转到第 4 页');

  // 3. React-split adjacent text nodes & scoped computer confirmation labels
  const conflictSpan = doc.createElement('span');
  conflictSpan.appendChild(doc.createTextNode('3'));
  conflictSpan.appendChild(doc.createTextNode(' Conflict'));
  conflictSpan.appendChild(doc.createTextNode('s'));

  const tokensSpan = doc.createElement('span');
  tokensSpan.appendChild(doc.createTextNode('1,234'));
  tokensSpan.appendChild(doc.createTextNode(' / '));
  tokensSpan.appendChild(doc.createTextNode('200,000'));
  tokensSpan.appendChild(doc.createTextNode(' tokens ('));
  tokensSpan.appendChild(doc.createTextNode('0.6'));
  tokensSpan.appendChild(doc.createTextNode('%)'));

  const pdfLoadDiv = doc.createElement('div');
  pdfLoadDiv.appendChild(doc.createTextNode('Loading page '));
  pdfLoadDiv.appendChild(doc.createTextNode('2'));
  pdfLoadDiv.appendChild(doc.createTextNode('...'));

  const pdfCommentsDiv = doc.createElement('div');
  pdfCommentsDiv.appendChild(doc.createTextNode('Comments ('));
  pdfCommentsDiv.appendChild(doc.createTextNode('4'));
  pdfCommentsDiv.appendChild(doc.createTextNode(')'));

  const collapsedReadP = doc.createElement('p');
  collapsedReadP.appendChild(doc.createTextNode('In this case, '));
  collapsedReadP.appendChild(doc.createTextNode('3'));
  collapsedReadP.appendChild(doc.createTextNode(' chunks were collapsed into one. Chunks included in this read:'));

  const compCard = doc.createElement('div');
  compCard.setAttribute('data-testid', 'computer-confirmation-card');
  const compMsg = doc.createElement('span');
  compMsg.textContent = 'Message';
  const compText = doc.createElement('span');
  compText.textContent = 'Text';
  compCard.appendChild(compMsg);
  compCard.appendChild(compText);

  // 4. New strict DOM anti-mis-translation protections (PDF text, CSV data grid vs toolbar, comments, webview prompts, titles)
  const pdfTextLayer = doc.createElement('div');
  pdfTextLayer.setAttribute('data-testid', 'pdf-text-layer');
  const pdfSpan = doc.createElement('span');
  pdfSpan.textContent = 'Settings';
  pdfTextLayer.appendChild(pdfSpan);

  const csvViewer = doc.createElement('div');
  csvViewer.setAttribute('data-testid', 'csv-file-viewer');
  const csvRowCount = doc.createElement('span');
  csvRowCount.setAttribute('data-testid', 'csv-row-count');
  csvRowCount.textContent = '10 rows';
  const csvViewport = doc.createElement('div');
  csvViewport.setAttribute('data-testid', 'csv-scroll-viewport');
  const csvCell = doc.createElement('div');
  csvCell.textContent = 'Settings';
  csvViewport.appendChild(csvCell);
  csvViewer.appendChild(csvRowCount);
  csvViewer.appendChild(csvViewport);

  const commentBody = doc.createElement('div');
  commentBody.setAttribute('data-testid', 'comment-card-text');
  commentBody.textContent = 'Cancel';

  const sideFollowup = doc.createElement('div');
  sideFollowup.setAttribute('data-testid', 'side-question-followup-user');
  sideFollowup.textContent = 'Settings';

  const transcriptLine = doc.createElement('p');
  transcriptLine.setAttribute('data-testid', 'transcript-line-text');
  transcriptLine.textContent = 'Overview';

  const webPromptMsg = doc.createElement('div');
  webPromptMsg.setAttribute('data-testid', 'webview-prompt-message');
  webPromptMsg.textContent = 'Confirm';

  const subagentTitle = doc.createElement('span');
  subagentTitle.setAttribute('data-testid', 'subagent-tab-header-title');
  subagentTitle.textContent = 'Default';

  const coordCardTitle = doc.createElement('span');
  coordCardTitle.setAttribute('data-testid', 'coordinator-card-title');
  coordCardTitle.textContent = 'Default';

  for (const el of [
    conflictSpan,
    tokensSpan,
    pdfLoadDiv,
    pdfCommentsDiv,
    collapsedReadP,
    compCard,
    pdfTextLayer,
    csvViewer,
    commentBody,
    sideFollowup,
    transcriptLine,
    webPromptMsg,
    subagentTitle,
    coordCardTitle,
  ]) {
    doc.body.appendChild(el);
  }

  translator.translateTree(doc.body);

  assert.equal(conflictSpan.textContent, '3 个冲突');
  assert.equal(tokensSpan.textContent, '1,234 / 200,000 tokens（0.6%）');
  assert.equal(pdfLoadDiv.textContent, '正在加载第 2 页...');
  assert.equal(pdfCommentsDiv.textContent, '评论 (4)');
  assert.equal(collapsedReadP.textContent, '本次读取中已将 3 个片段合并为一个，包含的片段如下：');
  assert.equal(compMsg.textContent, '消息');
  assert.equal(compText.textContent, '文本');

  assert.equal(pdfSpan.textContent, 'Settings');
  assert.equal(csvRowCount.textContent, '10 行');
  assert.equal(csvCell.textContent, 'Settings');
  assert.equal(commentBody.textContent, 'Cancel');
  assert.equal(sideFollowup.textContent, 'Settings');
  assert.equal(transcriptLine.textContent, 'Overview');
  assert.equal(webPromptMsg.textContent, 'Confirm');
  assert.equal(subagentTitle.textContent, 'Default');
  assert.equal(coordCardTitle.textContent, 'Default');
});

test('adapts Antigravity 2.41.3 UI (full i18n coverage, ICU plurals, official-untranslated strings, new DOM protections, official zh anchor)', () => {
  const { bundle } = loadAndValidateLocales(ROOT_DIR);
  const { win, doc, storage } = createMockEnv();
  const translator = createTranslator(bundle, { window: win, document: doc, storage, initialLocale: 'zh-CN' });

  // 1. Official-untranslated 2.41.3 static strings (table expand, floating input, context indicator, migration, Google Drive, MCP policy, element picker)
  assert.equal(translator.translateString('Expand table'), '展开表格');
  assert.equal(translator.translateString('Floating chat input'), '悬浮聊天输入框');
  assert.equal(
    translator.translateString('Show a floating input bar at the bottom when the side panel is maximized.'),
    '当侧边面板最大化时，在底部显示悬浮输入栏。',
  );
  assert.equal(translator.translateString('Context window indicator'), '上下文窗口指示器');
  assert.equal(translator.translateString('Migrate your stuff?'), '迁移你的配置？');
  assert.equal(
    translator.translateString('No local Claude Code, OpenAI Codex, or Cursor configurations were found on this machine.'),
    '未在此计算机上找到本地 Claude Code、OpenAI Codex 或 Cursor 配置。',
  );
  assert.equal(translator.translateString('Use Google Drive for large uploads'), '使用 Google Drive 上传大文件');
  assert.equal(translator.translateString('Blocked by Organization Policy'), '已被组织策略阻止');
  assert.equal(
    translator.translateString('Click an element to add it to the chat. Press Esc to cancel.'),
    '点击页面元素将其添加到对话，按 Esc 取消。',
  );
  assert.equal(translator.translateString('Final result screenshot'), '最终结果截图');
  assert.equal(translator.translateString('Exit split'), '退出分屏');

  // 2. ICU plural & 2.41.3 dynamic regex patterns
  assert.equal(translator.translateString('Show 5 more'), '展开其余 5 项');
  assert.equal(translator.translateString('Show 5 more (12 remaining)'), '再显示 5 项（剩余 12 项）');
  assert.equal(translator.translateString('3 items selected'), '已选择 3 项');
  assert.equal(translator.translateString('Commit 4 file changes to main'), '提交 4 个文件更改到 main');
  assert.equal(translator.translateString('2 archived conversations'), '2 个已归档对话');
  assert.equal(translator.translateString('Plan, 3 of 5 steps done'), '计划：已完成 3 / 5 步');
  assert.equal(translator.translateString('Question 2 of 4'), '第 2 / 4 个问题');
  assert.equal(translator.translateString('Unfold lines 12-48'), '展开第 12-48 行');
  assert.equal(translator.translateString('Fold lines 12-48'), '折叠第 12-48 行');
  assert.equal(
    translator.translateString('Moved queued message to position 2 of 5'),
    '已将排队消息移至第 2 / 5 位',
  );
  assert.equal(
    translator.translateString('Plugins environment: Local (Offline)'),
    '插件环境：Local（离线）',
  );
  assert.equal(
    translator.translateString(
      "When toggled on, Antigravity Insiders will use your AI credits to fulfill model requests once you're out of model quota. Antigravity Insiders will always use your model quota first before using AI credits.",
    ),
    '开启后，当你的模型配额用尽时，Antigravity Insiders 将使用你的 AI 积分来处理模型请求。Antigravity Insiders 始终优先使用模型配额，再使用 AI 积分。',
  );

  // 3. New strict DOM anti-mis-translation protections in 2.41.3
  const protectedSamples = [
    ['coordinator-hover-card-title', 'Default'],
    ['coordinator-hover-card-description', 'Settings'],
    ['lsp-hover-body', 'Cancel'],
    ['hover-card-title', 'Default'],
    ['hover-card-subtitle', 'General'],
    ['hover-card-description', 'Overview'],
    ['feed-details-plan-content', 'Confirm'],
    ['jj-worktree-selector-label', 'Default'],
    ['url-security-host', 'example.com'],
    ['builtin-browser-download-dir-value', 'Downloads'],
    ['browser-url-display', 'https://example.com/settings'],
    ['user-message-document-chip', 'Default'],
    ['chat-credential-card-hosts', 'api.example.com'],
    ['credential-host-chips', 'api.example.com'],
    ['ask-question-header-text', 'Confirm'],
    ['ask-question-option-text', 'Cancel'],
    ['thinking-collapsible-content', 'Settings'],
    ['voice-picker-name', 'Default'],
    ['voice-settings-name', 'Default'],
  ];

  const nodes = protectedSamples.map(([testId, text]) => {
    const el = doc.createElement('div');
    el.setAttribute('data-testid', testId);
    el.textContent = text;
    doc.body.appendChild(el);
    return { el, text };
  });

  translator.translateTree(doc.body);
  for (const { el, text } of nodes) {
    assert.equal(el.textContent, text);
  }

  // 4. Official enable-i18n zh-CN General settings subtitle anchor compatibility
  const env2 = createMockEnv();
  const settingsDoc = env2.doc;
  const settingsWin = env2.win;
  const settingsTranslator = createTranslator(bundle, {
    window: settingsWin,
    document: settingsDoc,
    storage: env2.storage,
    initialLocale: 'zh-CN',
  });
  const modal = settingsDoc.createElement('div');
  modal.setAttribute('data-testid', 'settings-modal');
  const h2 = settingsDoc.createElement('h2');
  h2.textContent = '常规';
  const subtitle = settingsDoc.createElement('p');
  subtitle.textContent = '配置智能体执行、排队消息传递和权限。';
  modal.appendChild(h2);
  modal.appendChild(subtitle);
  settingsDoc.body.appendChild(modal);

  const ui = mountLanguageUI(settingsTranslator, { window: settingsWin, document: settingsDoc, storage: env2.storage });
  const injected = modal.childNodes.find(
    (c) => c.getAttribute && c.getAttribute('data-ag-i18n-ui') === 'settings-section',
  );
  assert.ok(injected, 'Language settings card should mount below official zh-CN General subtitle');
  ui.destroy();
});
