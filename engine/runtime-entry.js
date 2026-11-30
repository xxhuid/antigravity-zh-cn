/**
 * Runtime Bootstrapper (compiled with bundled locales into dist/i18n-runtime.js)
 */

const MSG_SYNC_LOCALE = 'antigravity-i18n:sync-locale';
const MSG_REQUEST_LOCALE = 'antigravity-i18n:request-locale';

function detectSubframe(win) {
  try {
    if (!win || !win.top || !win.self) return false;
    return win.self !== win.top;
  } catch {
    return true;
  }
}

export function bootstrapAntigravityI18n(bundle, createTranslatorFn, mountLanguageUIFn, env = null) {
  const win = (env && env.window) || (typeof window !== 'undefined' ? window : null);
  const doc = (env && env.document) || (typeof document !== 'undefined' ? document : null);
  if (!win || !doc) {
    return null;
  }
  if (win.__ANTIGRAVITY_I18N__ && win.__ANTIGRAVITY_I18N__.__initialized) {
    return win.__ANTIGRAVITY_I18N__;
  }

  const translator = createTranslatorFn(bundle, {
    window: win,
    document: doc,
    storage: env && env.storage ? env.storage : undefined,
  });
  let uiController = null;
  const isSubframe = detectSubframe(win);

  const broadcastLocaleToSubframes = (code) => {
    if (isSubframe || typeof doc.querySelectorAll !== 'function') return;
    try {
      const frames = doc.querySelectorAll('iframe');
      for (let i = 0; i < frames.length; i++) {
        const frameWin = frames[i] && frames[i].contentWindow;
        if (frameWin && typeof frameWin.postMessage === 'function') {
          try {
            frameWin.postMessage({ type: MSG_SYNC_LOCALE, locale: code }, '*');
          } catch {
            // Ignore detached or restricted subframes
          }
        }
      }
    } catch {
      // Ignore query restrictions
    }
  };

  if (typeof win.addEventListener === 'function') {
    if (isSubframe) {
      win.addEventListener('message', (ev) => {
        const data = ev && ev.data;
        if (!data || data.type !== MSG_SYNC_LOCALE || typeof data.locale !== 'string') return;
        if (ev.source && win.top && ev.source !== win.top && ev.source !== win.parent) return;
        if (data.locale !== translator.getLocale()) {
          try {
            translator.setLocale(data.locale);
          } catch {
            // Ignore unknown locale code
          }
        }
      });
    } else {
      win.addEventListener('message', (ev) => {
        const data = ev && ev.data;
        if (!data || data.type !== MSG_REQUEST_LOCALE) return;
        if (ev.source && typeof ev.source.postMessage === 'function') {
          try {
            ev.source.postMessage({ type: MSG_SYNC_LOCALE, locale: translator.getLocale() }, '*');
          } catch {
            // Ignore unreachable frame
          }
        }
      });
      translator.subscribe((code) => broadcastLocaleToSubframes(code));
    }
  }

  const start = () => {
    if (!isSubframe && typeof mountLanguageUIFn === 'function') {
      uiController = mountLanguageUIFn(translator, { window: win, document: doc });
    }
    if (doc.body) {
      translator.startObserver(doc.body, () => {
        if (uiController) uiController.injectIntoSettings();
      });
    }
    if (isSubframe && win.top && typeof win.top.postMessage === 'function') {
      try {
        win.top.postMessage({ type: MSG_REQUEST_LOCALE }, '*');
      } catch {
        // Ignore cross-origin postMessage restrictions
      }
    }
  };

  if (doc.readyState === 'loading' && typeof doc.addEventListener === 'function') {
    doc.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }

  const api = {
    __initialized: true,
    isSubframe,
    version: bundle.version || '0.2.0',
    getLocale: () => translator.getLocale(),
    setLocale: (code) => translator.setLocale(code),
    getAvailableLocales: () => translator.getAvailableLocales(),
    registerLocale: (pack) => {
      const registered = translator.registerLocale(pack);
      if (uiController) {
        uiController.injectIntoSettings();
        uiController.syncFloatingBadge();
      }
      return registered;
    },
    collectUntranslated: () => translator.collectUntranslated(doc.body),
    setDebugMode: (enabled) => uiController && uiController.setDebugEnabled(Boolean(enabled)),
    openLanguageModal: () => uiController && uiController.openLanguageModal(),
  };

  win.__ANTIGRAVITY_I18N__ = api;
  return api;
}
