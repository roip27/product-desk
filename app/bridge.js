// Talks to the desktop program's own connection to the store portal.
'use strict';
const Bridge = {
  available() { return !!window.desk; },
  async call(type, payload = {}) {
    if (!window.desk) throw new Error('NO_HELPER');
    const reply = await window.desk.call({ type, ...payload });
    if (!reply || reply.error) throw new Error(reply ? reply.error : 'NO_HELPER');
    return reply.data;
  }
};
