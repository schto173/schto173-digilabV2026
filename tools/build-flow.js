// Generates ../flows/hw-test-rig.json
// Run:  node tools/build-flow.js
// Every node is declared here so the flow layout and wiring stay readable and reproducible.

const fs = require('fs');
const path = require('path');

let seq = 0;
const id = (tag) => tag.slice(0, 6).padEnd(6, 'x') + (++seq).toString(16).padStart(10, '0');

const TAB = 'hwtestrig_tab000';
const nodes = [];
const groups = [];

function add(o) {
    o.id = o.id || id(o.type.replace(/[^a-z]/gi, '').slice(0, 6).toLowerCase());
    o.z = TAB;
    if (o.wires === undefined && !['comment', 'link in', 'link out', 'oled-config'].includes(o.type)) o.wires = [];
    nodes.push(o);
    return o;
}
function wire(from, ...to) { from.wires = from.wires || []; if (!from.wires[0]) from.wires[0] = []; to.forEach(t => from.wires[0].push(t.id)); }
function wireOut(from, port, ...to) { while (from.wires.length <= port) from.wires.push([]); to.forEach(t => from.wires[port].push(t.id)); }

function group(name, color, members, info) {
    const g = { id: id('group'), type: 'group', z: TAB, name, info: info || '',
        style: { label: true, stroke: color, fill: color, 'fill-opacity': '0.12', color: '#000000' },
        nodes: members.map(m => m.id) };
    const xs = members.map(m => m.x), ys = members.map(m => m.y);
    g.x = Math.min(...xs) - 110; g.y = Math.min(...ys) - 50;
    g.w = Math.max(...xs) - Math.min(...xs) + 220; g.h = Math.max(...ys) - Math.min(...ys) + 90;
    members.forEach(m => m.g = g.id);
    groups.push(g);
    return g;
}

// ---------- link helpers (link out -> link in across groups) ----------
const linkIns = {};
function linkIn(name, x, y) { const n = add({ type: 'link in', name, links: [], x, y, wires: [[]] }); (linkIns[name] = linkIns[name] || []).push(n); return n; }
function linkOut(name, target, x, y) {
    const n = add({ type: 'link out', name, mode: 'link', links: [], x, y });
    n._target = target;
    return n;
}
function resolveLinks() {
    nodes.filter(n => n.type === 'link out').forEach(n => {
        const targets = linkIns[n._target];
        if (!targets) throw new Error('No link in called ' + n._target);
        n.links = targets.map(t => t.id);
        targets.forEach(t => t.links.push(n.id));
        delete n._target;
    });
}

// ---------- node factories ----------
const inject = (name, x, y, o = {}) => add(Object.assign({
    type: 'inject', name, props: [{ p: 'payload' }, { p: 'topic', vt: 'str' }],
    repeat: '', crontab: '', once: false, onceDelay: 0.1, topic: '', payload: '', payloadType: 'date', x, y
}, o));
// rules: [[t, p, pt, to, tot]] where t = set|change|delete|move
const change = (name, rules, x, y) => add({
    type: 'change', name, rules: rules.map(r => ({ t: r[0], p: r[1], pt: r[2] || 'msg', to: r[3], tot: r[4] })),
    action: '', property: '', from: '', to: '', reg: false, x, y
});
const set = (p, to, tot = 'str', pt = 'msg') => ['set', p, pt, to, tot];
const sw = (name, property, propertyType, rules, x, y, o = {}) => add(Object.assign({
    type: 'switch', name, property, propertyType, rules, checkall: 'false', repair: false, outputs: rules.length, x, y
}, o));
const fn = (name, func, x, y, outputs = 1) => add({ type: 'function', name, func, outputs, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x, y });
const delay = (name, seconds, x, y) => add({ type: 'delay', name, pauseType: 'delay', timeout: String(seconds), timeoutUnits: 'seconds', rate: '1', nbRateUnits: '1', rateUnits: 'second', randomFirst: '1', randomLast: '5', randomUnits: 'seconds', drop: false, allowrate: false, outputs: 1, x, y });
const filter = (name, property, x, y) => add({ type: 'rbe', name, func: 'rbe', gap: '', start: '', inout: 'out', septopics: true, property, topi: 'topic', x, y });
const debug = (name, x, y, active = false, complete = 'payload') => add({ type: 'debug', name, active, tosidebar: true, console: false, tostatus: false, complete, targetType: complete === 'true' ? 'full' : 'msg', statusVal: '', statusType: 'auto', x, y });
const comment = (name, info, x, y) => add({ type: 'comment', name, info, x, y });

// Small helper: change node that formats one OLED text row.
// row 0..7 -> y pixel = row*8 + 1  (5x7 font, 8 rows of 8 px on a 128x64 display)
const oledRow = (name, row, textExpr, x, y) => change(name, [
    set('topic', 'row' + row),
    set('payload', `{"x": 1, "y": ${row * 8 + 1}, "text": $pad(${textExpr}, 20)}`, 'jsonata')
], x, y);

// =====================================================================
// 0. SETTINGS  (all tunables live in flow context)
// =====================================================================
const settingsInject = inject('on deploy', 160, 80, { once: true, onceDelay: 0.1 });
const settings = change('⚙ settings → flow context', [
    set('ledBrightness', '0.5', 'num', 'flow'),
    set('ringModes', '["temperature","compass","rainbow","lava","pulse","sparkle","blink","off"]', 'json', 'flow'),
    set('ringIndex', '0', 'num', 'flow'),
    set('btnPressedLevel', '0', 'num', 'flow'),
    set('joyRange', '1.65', 'num', 'flow'),
    set('joyDeadzone', '8', 'num', 'flow'),
    set('joyInvertX', 'false', 'bool', 'flow'),
    set('joyInvertY', 'false', 'bool', 'flow'),
    set('calibrate', 'true', 'bool', 'flow'),
    set('trafficOn', 'false', 'bool', 'flow'),
    set('trafficRun', '0', 'num', 'flow'),
    set('oledInverted', 'false', 'bool', 'flow')
], 380, 80);
wire(settingsInject, settings);
const startupOut = linkOut('→ startup', 'startup', 590, 80);
wire(settings, startupOut);
const settingsNote = comment('Edit the settings node to tune the rig', `All tunable values are stored in **flow context** by one change node.
Every other node reads them with \`$flowContext('name')\` (JSONata) or \`flow.get('name')\` (function).

| setting | meaning |
|---|---|
| ledBrightness | 0..1, used by the custom ring modes (temperature, compass) |
| ringModes | order of the ring modes cycled with UP / DOWN |
| btnPressedLevel | GPIO level when a button is pressed (0 = buttons to GND with pull-up) |
| joyRange | volts from centre to end stop (1.65 for a 3.3 V joystick) |
| joyDeadzone | % around centre treated as 0 |
| joyInvertX / joyInvertY | flip an axis |
| calibrate | true = take the next joystick reading as centre |

Open the *Context Data* sidebar → Flow to watch these values live.`, 380, 130);
group('0 · Settings', '#3f93cf', [settingsInject, settings, startupOut, settingsNote]);

// =====================================================================
// 1. OLED  (one place that talks to the display)
// =====================================================================
const oledCfg = add({ type: 'oled-config', name: 'SSD1306 128x64 @0x3C', width: '128', height: '64', address: '3c' });
delete oledCfg.z;

const inOledRow = linkIn('oled row', 1240, 80);
const oledFilter = filter('only changed rows', 'payload.text', 1430, 80);
const oledString = add({ type: 'String', name: 'draw text row', display: oledCfg.id, x: 1620, y: 80 });
wire(inOledRow, oledFilter); wire(oledFilter, oledString);

const inStartupOled = linkIn('startup', 1240, 160);
const oledClear = add({ type: 'Clear', name: 'clear display', display: oledCfg.id, x: 1440, y: 140 });
const oledWait = delay('wait 0.3 s', 0.3, 1430, 200);
const titleRow0 = oledRow('title', 0, '" HW TEST RIG  Pi 5"', 1620, 180);
const titleRow1 = oledRow('separator', 1, '"--------------------"', 1620, 220);
const titleOut = linkOut('→ oled row', 'oled row', 1790, 200);
wire(inStartupOled, oledClear, oledWait); wire(oledWait, titleRow0, titleRow1); wire(titleRow0, titleOut); wire(titleRow1, titleOut);

const inInvert = linkIn('oled invert toggle', 1240, 300);
const invertToggle = change('toggle invert', [
    set('oledInverted', '$not($flowContext("oledInverted"))', 'jsonata', 'flow'),
    set('payload', 'oledInverted', 'flow')
], 1440, 300);
const oledInvert = add({ type: 'Invertion', name: 'invert display', display: oledCfg.id, x: 1630, y: 300 });
wire(inInvert, invertToggle); wire(invertToggle, oledInvert);
const oledNote = comment('How the OLED is driven', `Every group that wants to show something builds a message
\`{ x, y, text }\` and sends it here through a **link** node.

- **filter (rbe)** drops a row if its text did not change (per \`msg.topic\` = row number).
  This keeps the I2C bus quiet.
- **String** draws the text. The 5x7 font also draws the *off* pixels, so text padded
  to 20 characters overwrites the old row without clearing → no flicker.

Row map (y = row × 8 + 1):

| row | content |
|---|---|
| 0 | title |
| 1 | separator |
| 2 | temperature / humidity |
| 3 | pressure / sensor model |
| 4 | joystick X / Y |
| 5 | last button |
| 6 | traffic light |
| 7 | ring mode |`, 1440, 360);
group('1 · OLED SSD1306 (I2C 0x3C)', '#4fb6c4', [inOledRow, oledFilter, oledString, inStartupOled, oledClear, oledWait, titleRow0, titleRow1, titleOut, inInvert, invertToggle, oledInvert, oledNote]);

// =====================================================================
// 2. BME280 / BMP280
// =====================================================================
const bmeTick = inject('every 2 s', 160, 300, { repeat: '2', once: true, onceDelay: 1, topic: 'env' });
const bme = add({ type: 'Bme280', name: 'BME/BMP280 @0x76', bus: '1', address: '0x76', topic: 'env', extra: false, preasure: '1013.25', x: 360, y: 300 });
wire(bmeTick, bme);
const bmeOnlyValid = sw('valid reading?', 'payload.temperature_C', 'msg', [{ t: 'nnull' }], 570, 300);
// The bme node passes the trigger msg through untouched when the sensor is missing,
// so we only continue when there is a temperature in it.
const bmeDebug = debug('BME raw', 570, 250);
wire(bme, bmeOnlyValid, bmeDebug);
const rowTemp = oledRow('row 2: temp + humidity', 2,
    '"T " & $formatNumber(payload.temperature_C, "0.0") & "C  H " & ($exists(payload.humidity) ? $formatNumber(payload.humidity, "0.0") & "%" : "n/a")', 800, 280);
const rowPress = oledRow('row 3: pressure + model', 3,
    '"P " & $formatNumber(payload.pressure_hPa, "0.0") & "hPa " & payload.model', 800, 320);
const bmeOledOut = linkOut('→ oled row', 'oled row', 990, 300);
const bmeRingOut = linkOut('→ ring temperature', 'ring temperature', 800, 370);
wire(bmeOnlyValid, rowTemp, rowPress, bmeRingOut); wire(rowTemp, bmeOledOut); wire(rowPress, bmeOledOut);
const bmeNote = comment('BME280 vs BMP280', `The node detects the chip itself and adds \`payload.model\`.
A BMP280 has no humidity, so the row shows *n/a*.
Enable the debug node to see the raw object.`, 360, 420);
group('2 · BME/BMP280 (I2C 0x76)', '#e2574c', [bmeTick, bme, bmeOnlyValid, bmeDebug, rowTemp, rowPress, bmeOledOut, bmeRingOut, bmeNote]);

// =====================================================================
// 3. JOYSTICK via ADS1115
// =====================================================================
const joyTick = inject('every 100 ms', 160, 560, { repeat: '0.1', once: true, onceDelay: 1, topic: 'adc' });
const ads = add({ type: 'ads1x15_i2c', property: 'payload', name: 'ADS1115 @0x48 A0+A1', i2c_device_number: 1, chip: '0x01', i2c_address: '0x48', inputsForChannel: 'singleEnded', singleEndedChannel0: true, singleEndedChannel1: true, singleEndedChannel2: false, singleEndedChannel3: false, differentialChannel0_1: false, differentialChannel0_3: false, differentialChannel1_3: false, differentialChannel2_3: false, samplesPerSecond0: '920', samplesPerSecond1: '860', progGainAmp: '4096', x: 370, y: 560 });
wire(joyTick, ads);
const volts = change('pick volts (A1 = X, A0 = Y)', [
    set('vx', 'payload.*.*.*.singleEnded.channel_1.Volts', 'jsonata'),
    set('vy', 'payload.*.*.*.singleEnded.channel_0.Volts', 'jsonata')
], 640, 560);
wire(ads, volts);
const needCal = sw('calibrate?', 'calibrate', 'flow', [{ t: 'true' }, { t: 'else' }], 850, 560);
wire(volts, needCal);
const storeCentre = change('store centre', [
    set('joyCx', 'vx', 'msg', 'flow'), set('joyCy', 'vy', 'msg', 'flow'), set('calibrate', 'false', 'bool', 'flow')
], 1040, 520);
wireOut(needCal, 0, storeCentre);
const axisExpr = (v, c, inv) => `(
  $n := $round(($.${v} - $flowContext("${c}")) / $flowContext("joyRange") * 100);
  $n := $n > 100 ? 100 : ($n < -100 ? -100 : $n);
  $n := $abs($n) < $flowContext("joyDeadzone") ? 0 : $n;
  $flowContext("${inv}") ? -$n : $n
)`;
const normalise = change('volts → -100..+100', [
    set('payload', `{"x": ${axisExpr('vx', 'joyCx', 'joyInvertX')}, "y": ${axisExpr('vy', 'joyCy', 'joyInvertY')}}`, 'jsonata')
], 1060, 600);
wireOut(needCal, 1, normalise);
const joyFilter = filter('only on change', 'payload', 1250, 600);
wire(normalise, joyFilter);
const rowJoy = oledRow('row 4: joystick', 4, '"JOY X" & $formatNumber(payload.x, "+000;-000") & " Y" & $formatNumber(payload.y, "+000;-000")', 1440, 560);
const joyOledOut = linkOut('→ oled row', 'oled row', 1630, 560);
const joyRingOut = linkOut('→ ring compass', 'ring compass', 1440, 640);
const joyDebug = debug('joystick x/y', 1440, 600);
wire(joyFilter, rowJoy, joyRingOut, joyDebug); wire(rowJoy, joyOledOut);
const inCal = linkIn('joystick calibrate', 400, 720);
const askCal = change('flag: calibrate', [set('calibrate', 'true', 'bool', 'flow')], 600, 720);
wire(inCal, askCal);
const joyNote = comment('How the joystick is read', `1. **inject** polls the ADC 10× per second.
2. **ads1x15** returns a deep object; the **change** node pulls out the two voltages with a JSONata wildcard.
3. **switch** on \`flow.calibrate\`: the first reading after deploy (or after pressing CENTER) is stored as the centre.
4. A JSONata expression maps volts to -100..+100 with clamp, dead zone and optional inversion.
5. **filter** only lets new positions through.`, 400, 780);
group('3 · Joystick via ADS1115 (I2C 0x48)', '#f3b54a', [joyTick, ads, volts, needCal, storeCentre, normalise, joyFilter, rowJoy, joyOledOut, joyRingOut, joyDebug, inCal, askCal, joyNote]);

// =====================================================================
// 4. D-PAD BUTTONS
// =====================================================================
const pins = [['UP SW4', 12], ['RIGHT SW5', 25], ['LEFT SW2', 20], ['CENTER SW3', 16], ['DOWN SW1', 21]];
const gpioIns = pins.map((p, i) => add({ type: 'rpi-gpio in', name: `${p[0]} · GPIO${p[1]}`, pin: String(p[1]), intype: 'up', debounce: '25', read: false, bcm: true, x: 180, y: 900 + i * 45 }));
const nameBtn = change('name the button', [
    set('button', '$lookup({"12":"up","25":"right","20":"left","16":"center","21":"down"}, $substringAfter(topic, "/"))', 'jsonata'),
    set('pressed', 'payload = $flowContext("btnPressedLevel")', 'jsonata')
], 430, 990);
gpioIns.forEach(g => wire(g, nameBtn));
const rowBtn = oledRow('row 5: last button', 5, '"BTN " & $uppercase(button) & (pressed ? " pressed" : " released")', 660, 940);
const btnOledOut = linkOut('→ oled row', 'oled row', 850, 940);
wire(rowBtn, btnOledOut);
const onlyPress = sw('pressed?', 'pressed', 'msg', [{ t: 'true' }], 640, 1000);
const btnDebug = debug('buttons', 640, 1050, false, 'true');
wire(nameBtn, rowBtn, onlyPress, btnDebug);
const route = sw('which button?', 'button', 'msg', ['up', 'down', 'left', 'right', 'center'].map(v => ({ t: 'eq', v, vt: 'str' })), 830, 1020);
wire(onlyPress, route);
const routeOuts = [
    ['→ ring next', 'ring next'], ['→ ring previous', 'ring previous'], ['→ traffic toggle', 'traffic toggle'],
    ['→ oled invert', 'oled invert toggle'], ['→ joystick calibrate', 'joystick calibrate']
].map((r, i) => { const o = linkOut(r[0], r[1], 1020, 960 + i * 30); wireOut(route, i, o); return o; });
const btnNote = comment('What the buttons do', `| button | action |
|---|---|
| UP / DOWN | next / previous ring mode |
| LEFT | start / stop the traffic light |
| RIGHT | invert the OLED |
| CENTER | re-centre the joystick |

The GPIO nodes use the internal pull-up, so a pressed button reads **0**
(change \`btnPressedLevel\` in Settings if yours are wired to 3.3 V).
One change node names all five buttons with a JSONata \`$lookup\` on the pin number.`, 430, 1110);
group('4 · D-pad buttons (GPIO)', '#7fb356', [...gpioIns, nameBtn, rowBtn, btnOledOut, onlyPress, btnDebug, route, ...routeOuts, btnNote]);

// =====================================================================
// 5. TRAFFIC LIGHT  (state machine made of change + delay nodes)
// =====================================================================
const TY = 1320;
const inStartupTraffic = linkIn('startup', 160, TY - 40);
const inToggle = linkIn('traffic toggle', 160, TY);
const toggle = change('toggle + new run id', [
    set('trafficOn', '$not($flowContext("trafficOn"))', 'jsonata', 'flow'),
    set('trafficRun', '$flowContext("trafficRun") + 1', 'jsonata', 'flow'),
    set('run', 'trafficRun', 'flow')
], 370, TY);
wire(inStartupTraffic, toggle); wire(inToggle, toggle);
const onOff = sw('on or off?', 'trafficOn', 'flow', [{ t: 'true' }, { t: 'else' }], 570, TY);
wire(toggle, onOff);
const lamp = (name, r, y, g, x, yy) => change(name, [
    set('state', name, 'str'), set('r', String(r), 'num'), set('y', String(y), 'num'), set('g', String(g), 'num')
], x, yy);
const allOff = lamp('off', 0, 0, 0, 760, TY + 120);
wireOut(onOff, 1, allOff);

const sRed = lamp('red', 1, 0, 0, 760, TY - 40);
const dRed = delay('4 s', 4, 920, TY - 40);
const cRed = sw('still running?', 'run', 'msg', [{ t: 'eq', v: 'trafficRun', vt: 'flow' }], 1080, TY - 40);
const sRY = lamp('red + yellow', 1, 1, 0, 1260, TY - 40);
const dRY = delay('1 s', 1, 1420, TY - 40);
const cRY = sw('still running?', 'run', 'msg', [{ t: 'eq', v: 'trafficRun', vt: 'flow' }], 1580, TY - 40);
const sGreen = lamp('green', 0, 0, 1, 760, TY + 40);
const dGreen = delay('4 s', 4, 920, TY + 40);
const cGreen = sw('still running?', 'run', 'msg', [{ t: 'eq', v: 'trafficRun', vt: 'flow' }], 1080, TY + 40);
const sYellow = lamp('yellow', 0, 1, 0, 1260, TY + 40);
const dYellow = delay('1.5 s', 1.5, 1420, TY + 40);
const cYellow = sw('still running?', 'run', 'msg', [{ t: 'eq', v: 'trafficRun', vt: 'flow' }], 1580, TY + 40);
wireOut(onOff, 0, sRed);
wire(sRed, dRed); wire(dRed, cRed); wire(cRed, sRY);
wire(sRY, dRY); wire(dRY, cRY); wire(cRY, sGreen);
wire(sGreen, dGreen); wire(dGreen, cGreen); wire(cGreen, sYellow);
wire(sYellow, dYellow); wire(dYellow, cYellow); wire(cYellow, sRed);
const lampsOut = linkOut('→ traffic lamps', 'traffic lamps', 1760, TY);
[sRed, sRY, sGreen, sYellow, allOff].forEach(s => wire(s, lampsOut));

const inLamps = linkIn('traffic lamps', 1900, TY - 60);
const toG = change('green → payload', [['move', 'g', 'msg', 'payload', 'msg']], 2080, TY - 100);
const toY = change('yellow → payload', [['move', 'y', 'msg', 'payload', 'msg']], 2080, TY - 60);
const toR = change('red → payload', [['move', 'r', 'msg', 'payload', 'msg']], 2080, TY - 20);
const gpioOut = (name, pin, x, y) => add({ type: 'rpi-gpio out', name, pin: String(pin), set: true, level: '0', freq: '', out: 'out', bcm: true, x, y });
const outG = gpioOut('D2 green · GPIO24', 24, 2290, TY - 100);
const outY = gpioOut('D3 yellow · GPIO23', 23, 2290, TY - 60);
const outR = gpioOut('D4 red · GPIO18', 18, 2290, TY - 20);
wire(inLamps, toG, toY, toR); wire(toG, outG); wire(toY, outY); wire(toR, outR);
const rowLight = oledRow('row 6: light state', 6, '"LIGHT " & $uppercase(state)', 2080, TY + 30);
const lightOledOut = linkOut('→ oled row', 'oled row', 2270, TY + 30);
wire(inLamps, rowLight); wire(rowLight, lightOledOut);
const trafficNote = comment('A state machine without code', `Each **change** node is one state (sets \`msg.r / y / g\` and \`msg.state\`),
each **delay** node is how long that state lasts. The last one loops back to red.

European sequence: red → red + yellow → green → yellow → red.

**Stopping a loop:** every start creates a new \`flow.trafficRun\` id and the message carries it as \`msg.run\`.
After each delay a **switch** checks \`msg.run == flow.trafficRun\`. When you press LEFT the id changes,
so the old message is dropped at the next check — no double loops even if you press fast.`, 370, TY + 140);
group('5 · Traffic light (GPIO 24 / 23 / 18)', '#d6a93a', [inStartupTraffic, inToggle, toggle, onOff, allOff, sRed, dRed, cRed, sRY, dRY, cRY, sGreen, dGreen, cGreen, sYellow, dYellow, cYellow, lampsOut, inLamps, toG, toY, toR, outG, outY, outR, rowLight, lightOledOut, trafficNote]);

// =====================================================================
// 6. WS2812 RING
// =====================================================================
const RY = 1600;
const inNext = linkIn('ring next', 160, RY);
const inPrev = linkIn('ring previous', 160, RY + 50);
const inStartupRing = linkIn('startup', 160, RY + 100);
const next = change('index + 1', [set('ringIndex', '($flowContext("ringIndex") + 1) % $count($flowContext("ringModes"))', 'jsonata', 'flow')], 350, RY);
const prev = change('index - 1', [set('ringIndex', '($flowContext("ringIndex") + $count($flowContext("ringModes")) - 1) % $count($flowContext("ringModes"))', 'jsonata', 'flow')], 350, RY + 50);
wire(inNext, next); wire(inPrev, prev);
const applyMode = change('apply mode', [
    set('ringMode', '$flowContext("ringModes")[$flowContext("ringIndex")]', 'jsonata', 'flow'),
    set('payload', 'ringMode', 'flow')
], 560, RY + 50);
wire(next, applyMode); wire(prev, applyMode); wire(inStartupRing, applyMode);
const rowRing = oledRow('row 7: ring mode', 7, '"RING " & payload', 770, RY);
const ringOledOut = linkOut('→ oled row', 'oled row', 950, RY);
wire(rowRing, ringOledOut);
const modeKind = sw('built-in or custom?', 'payload', 'msg', [
    { t: 'regex', v: '^(rainbow|lava|pulse|sparkle|blink)$', vt: 'str', case: false },
    { t: 'eq', v: 'off', vt: 'str' }
], 770, RY + 70);
wire(applyMode, rowRing, modeKind);
const toBlack = change('off = "black"', [set('payload', 'black', 'str')], 970, RY + 90);
wireOut(modeKind, 1, toBlack);

const inTemp = linkIn('ring temperature', 160, RY + 190);
const isTemp = sw('mode = temperature?', 'ringMode', 'flow', [{ t: 'eq', v: 'temperature', vt: 'str' }], 360, RY + 190);
const tempGauge = fn('temperature gauge', `// Show the temperature as a bar of lit LEDs: 15 °C = 0 LEDs, 30 °C = all 12.
// Colour goes from blue (cold) to red (warm). Brightness comes from the Settings group.
const N = 12;
const MIN = 15, MAX = 30;
const bright = flow.get('ledBrightness');

const t = msg.payload.temperature_C;
const lit = Math.round((t - MIN) / (MAX - MIN) * N);   // how many LEDs to switch on

const leds = [];
for (let i = 0; i < N; i++) {
    if (i < lit) {
        const warm = i / (N - 1);                        // 0 = first LED, 1 = last LED
        leds.push([255 * warm, 0, 255 * (1 - warm)].map(v => Math.round(v * bright)));
    } else {
        leds.push([0, 0, 0]);
    }
}
msg.payload = leds;   // ws2812-pi5 wants an array of [r, g, b], one per LED
return msg;`, 580, RY + 190);
wire(inTemp, isTemp); wire(isTemp, tempGauge);

const inCompass = linkIn('ring compass', 160, RY + 250);
const isCompass = sw('mode = compass?', 'ringMode', 'flow', [{ t: 'eq', v: 'compass', vt: 'str' }], 360, RY + 250);
const compass = fn('joystick → compass', `// Light the LED the joystick points at, like a compass needle.
// LED 0 is at the top (12 o'clock), numbers go clockwise.
const N = 12;
const bright = flow.get('ledBrightness');
const { x, y } = msg.payload;                     // both -100..+100

const leds = Array.from({ length: N }, () => [0, 0, 0]);
const strength = Math.min(1, Math.hypot(x, y) / 100);

if (strength === 0) {
    // stick centred: show four dim marks at 12, 3, 6 and 9 o'clock
    for (let i = 0; i < N; i += 3) leds[i] = [20, 20, 20];
} else {
    const angle = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;   // 0° = up
    const i = Math.round(angle / 360 * N) % N;
    const colour = [255 * strength, 120 * (1 - strength), 255 * (1 - strength)];
    leds[i] = colour;
    leds[(i + 1) % N] = colour.map(v => v * 0.2);                   // soft neighbours
    leds[(i + N - 1) % N] = colour.map(v => v * 0.2);
}
msg.payload = leds.map(c => c.map(v => Math.round(v * bright)));
return msg;`, 580, RY + 250);
wire(inCompass, isCompass); wire(isCompass, compass);

const ws = add({ type: 'ws2812-pi5', name: '12× WS2812 (SPI · GPIO10)', numLeds: 12, colorOrder: 'GRB', x: 1210, y: RY + 150 });
wireOut(modeKind, 0, ws); wire(toBlack, ws); wire(tempGauge, ws); wire(compass, ws);
const ringNote = comment('Two ways to drive the ring', `- **Built-in effects** (rainbow, lava, pulse, sparkle, blink): send the effect name once,
  the ws2812-pi5 node animates it by itself. These always run at full brightness.
- **Custom modes** (temperature, compass): a small function node builds an array of
  12 \`[r, g, b]\` values every time new sensor data arrives. Brightness = \`flow.ledBrightness\`.

The *switch* nodes in front of the functions make sure only the active mode draws.
Mode list and order: \`flow.ringModes\` in Settings.`, 560, RY + 330);
group('6 · WS2812 ring (12 LEDs, SPI MOSI)', '#e07ad3', [inNext, inPrev, inStartupRing, next, prev, applyMode, rowRing, ringOledOut, modeKind, toBlack, inTemp, isTemp, tempGauge, inCompass, isCompass, compass, ws, ringNote]);

// =====================================================================
// 7. ERRORS
// =====================================================================
const catchAll = add({ type: 'catch', name: 'any error on this tab', scope: null, uncaught: false, x: 1960, y: 470 });
const errDebug = debug('errors', 2170, 470, true, 'true');
wire(catchAll, errDebug);
group('7 · Errors', '#999999', [catchAll, errDebug]);

// =====================================================================
resolveLinks();
const tab = { id: TAB, type: 'tab', label: 'HW Test Rig', disabled: false,
    info: 'Raspberry Pi 5 hardware test bench: OLED, BME280, ADS1115 joystick, D-pad, traffic light, WS2812 ring.\nSee README.md in the repo for wiring and setup.' };
const flow = [tab, ...groups, ...nodes];
const out = path.join(__dirname, '..', 'flows', 'hw-test-rig.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(flow, null, 2) + '\n');
console.log(`wrote ${out}: ${nodes.length} nodes in ${groups.length} groups`);
