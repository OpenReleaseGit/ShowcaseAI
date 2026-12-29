// How the studio and the machine it films in talk: every connection says in its first line what it is for, gets a line
// back, and is a plain stream after that.
import { connect } from 'node:net';

// Takes one line off a stream and leaves the rest where it was.
export const line = (s, most = 1e6) => new Promise((ok, no) => {
  let got = Buffer.alloc(0); const off = () => { s.off('data', data); s.off('close', gone); s.off('error', gone); s.pause(); }, gone = (e) => { off(); no(e instanceof Error ? e : new Error('The connection closed.')); };
  const data = (d) => { got = Buffer.concat([got, d]); const i = got.indexOf(10); if (i < 0) { if (got.length > most) { s.destroy(); gone(new Error('That line is too long.')); } return; } off(); if (i + 1 < got.length) s.unshift(got.subarray(i + 1)); ok(got.subarray(0, i).toString('utf8')); };
  s.on('data', data); s.once('close', gone); s.once('error', gone); s.resume();
});
export async function dial(host, port, hello, wait = 10e3) {
  const s = connect({ host, port }), t = setTimeout(() => s.destroy(new Error('The virtual machine does not answer.')), wait); s.setNoDelay(true);
  try { await new Promise((ok, no) => { s.once('connect', ok); s.once('error', no); s.once('close', () => no(new Error('The connection closed.'))); }); s.write(`${JSON.stringify(hello)}\n`); const a = JSON.parse(await line(s)); if (!a.ok) throw new Error(a.error || 'The virtual machine said no.'); s.on('error', () => {}); return s; } catch (e) { s.destroy(); throw e; } finally { clearTimeout(t); }
}
export const join2 = (a, b) => { a.pipe(b); b.pipe(a); for (const [x, y] of [[a, b], [b, a]]) { x.on('error', () => y.destroy()); x.on('close', () => y.destroy()); } };
