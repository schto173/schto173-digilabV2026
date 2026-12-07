// Runs the flow in a real Node-RED runtime with fake hardware (see stubs/) and prints
// what the OLED, LEDs and ring would show while it presses buttons and moves the joystick.
// Usage: npm install && npm test
const http = require('http'), RED = require('node-red'), path = require('path'), fs = require('fs');
const S = __dirname; const flowFile = process.argv[2] || path.join(__dirname, '..', 'flows', 'hw-test-rig.json');
fs.rmSync(S + '/ud', { recursive: true, force: true }); fs.mkdirSync(S + '/ud', { recursive: true }); fs.copyFileSync(flowFile, S + '/ud/flows.json');
const server = http.createServer();
RED.init(server, { userDir: S + '/ud', flowFile: 'flows.json', nodesDir: [S + '/stubs'], httpAdminRoot: false, httpNodeRoot: false, logging: { console: { level: 'warn' } }, editorTheme: { projects: { enabled: false } } });
const wait = ms => new Promise(r => setTimeout(r, ms));
const ids = JSON.parse(fs.readFileSync(flowFile));
const byName = n => ids.find(x => x.name === n);
const btn = async (pin, ms = 100) => { const n = RED.nodes.getNode(ids.find(x => x.type === 'rpi-gpio in' && x.pin === String(pin)).id); n.send({ topic: 'gpio/' + pin, payload: 0 }); await wait(ms); n.send({ topic: 'gpio/' + pin, payload: 1 }); await wait(200); };
const rows = () => { const r = {}; LOG.filter(l => l.type === 'String').forEach(l => r[l.payload.y] = l.payload.text); return Object.keys(r).sort((a, b) => a - b).map(k => `y${String(k).padStart(2)} |${r[k]}|`).join('\n'); };
const lamps = () => { const s = {}; LOG.filter(l => l.type === 'rpi-gpio out').forEach(l => s[l.pin] = l.payload); return `R18=${s[18]} Y23=${s[23]} G24=${s[24]}`; };
const lastWs = () => { const w = LOG.filter(l => l.type === 'ws2812-pi5'); return w.length ? JSON.stringify(w[w.length - 1].payload) : '-'; };
(async () => {
  await RED.start(); await wait(2500);
  console.log('--- after boot\n' + rows() + '\n' + lamps() + '\nws ' + lastWs());
  global.JOY = [2.9, 1.65]; await wait(400); console.log('--- stick right\n' + rows() + '\nws (mode temperature, expect temp bar) ' + lastWs());
  await btn(12); global.JOY = [1.65, 3.2]; await wait(500); console.log('--- UP -> compass, stick up\n' + rows() + '\nws ' + lastWs());
  global.JOY = [0.2, 1.65]; await wait(400); console.log('--- stick left ws ' + lastWs());
  await btn(12); await wait(200); console.log('--- UP -> rainbow ws ' + lastWs());
  await btn(21); await btn(21); await btn(21); await wait(200); console.log('--- DOWN x3 -> off? ws ' + lastWs() + '\n' + rows());
  const t0 = Date.now(); let seq = [];
  for (let i = 0; i < 24; i++) { await wait(500); const l = lamps(); if (seq[seq.length - 1] !== l) seq.push(l); }
  console.log('--- traffic sequence over 12 s\n' + seq.join('\n'));
  await btn(20); await wait(300); console.log('--- LEFT stop: ' + lamps());
  await btn(20); await btn(20); await btn(20); await wait(300); // on,off,on fast
  seq = []; for (let i = 0; i < 24; i++) { await wait(500); const l = lamps(); if (seq[seq.length - 1] !== l) seq.push(l); }
  console.log('--- after fast restart (no double loop expected)\n' + seq.join('\n'));
  await btn(25); console.log('--- RIGHT invert: ' + JSON.stringify(LOG.filter(l => l.type === 'Invertion').map(l => l.payload)));
  global.JOY = [1.9, 1.9]; await btn(16); await wait(400); console.log('--- CENTER recal at 1.9V\n' + rows().split('\n').filter(l => l.includes('JOY')).join(''));
  await RED.stop(); process.exit(0);
})();
