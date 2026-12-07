module.exports = function (RED) {
  global.LOG = global.LOG || [];
  const sink = (type) => function (n) { RED.nodes.createNode(this, n); this.on('input', m => global.LOG.push({ type, name: n.name, pin: n.pin, payload: m.payload, t: Date.now() })); };
  ['String', 'Clear', 'Invertion', 'ws2812-pi5', 'rpi-gpio out'].forEach(t => RED.nodes.registerType(t, sink(t)));
  RED.nodes.registerType('oled-config', function (n) { RED.nodes.createNode(this, n); });
  RED.nodes.registerType('rpi-gpio in', function (n) { RED.nodes.createNode(this, n); this.pin = n.pin; });
  RED.nodes.registerType('Bme280', function (n) { RED.nodes.createNode(this, n); this.on('input', m => { m.payload = { temperature_C: global.TEMP || 22.37, humidity: 47.9, pressure_hPa: 1003.21, model: 'BME280' }; m.topic = 'env'; this.send(m); }); });
  RED.nodes.registerType('ads1x15_i2c', function (n) { RED.nodes.createNode(this, n); this.on('input', m => { const j = global.JOY || [1.65, 1.65]; m.payload = { '/dev/i2c-1': { ads1115: { '0x48': { singleEnded: { channel_0: { Volts: j[1] }, channel_1: { Volts: j[0] } } } } } }; this.send(m); }); });
};
