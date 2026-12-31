// Talks to the helper extension, the only part that can reach the store portal.
'use strict';
const HELPER_ID = 'pgflfdkcdfcpmemchdjicdiimdcogalp';
const Bridge = {
  available() { return !!(window.chrome && chrome.runtime && chrome.runtime.sendMessage); },
  call(type, payload = {}) {
    return new Promise((res, rej) => {
      if (!Bridge.available()) { rej(new Error('NO_HELPER')); return; }
      try {
        chrome.runtime.sendMessage(HELPER_ID, { type, ...payload }, reply => {
          if (chrome.runtime.lastError || !reply) { rej(new Error('NO_HELPER')); return; }
          if (reply.error) rej(new Error(reply.error)); else res(reply.data);
        });
      } catch { rej(new Error('NO_HELPER')); }
    });
  }
};
