# Node-RED hardware test rig for Raspberry Pi 5

A Node-RED flow that tests a small sensor and I/O board on a Raspberry Pi 5, built to be
**read and learned from**. Almost everything is done with core Node-RED nodes
(inject, change, switch, filter, delay, link). Only two short, commented function nodes
are left, where there is no core node for the job.

What it exercises:

| Part | Interface | Address / pin |
|---|---|---|
| SSD1306 OLED 128×64 | I2C | `0x3C` |
| BME280 / BMP280 | I2C | `0x76` |
| ADS1115 ADC + analog joystick | I2C | `0x48` (X on A1, Y on A0) |
| 5-way D-pad buttons | GPIO in | 12, 25, 20, 16, 21 |
| Traffic light LEDs | GPIO out | 24, 23, 18 |
| 12× WS2812 ring | SPI | MOSI = GPIO10 |

![groups](docs/flow-overview.svg)

---

## 1. Wiring

All pin numbers are **BCM GPIO** numbers (not physical pin numbers).

| Function | Board label | GPIO | Header pin |
|---|---|---|---|
| I2C SDA (OLED, BME, ADS) | SDA | 2 | 3 |
| I2C SCL | SCL | 3 | 5 |
| Button UP | SW4 | 12 | 32 |
| Button RIGHT | SW5 | 25 | 22 |
| Button LEFT | SW2 | 20 | 38 |
| Button CENTER | SW3 | 16 | 36 |
| Button DOWN | SW1 | 21 | 40 |
| LED green | D2 | 24 | 18 |
| LED yellow | D3 | 23 | 16 |
| LED red | D4 | 18 | 12 |
| WS2812 data in | DIN | 10 (SPI0 MOSI) | 19 |
| Joystick X | ADS1115 A1 | – | – |
| Joystick Y | ADS1115 A0 | – | – |

Buttons are expected to connect the GPIO to **GND** when pressed (the flow enables the
internal pull-up). If yours switch to 3.3 V, set `btnPressedLevel` to `1` in the Settings node.

> **WS2812 power:** 12 LEDs at full white draw about 720 mA. The custom ring modes are
> limited by `ledBrightness` (default 50 %), but the built-in effects of the ws2812 node
> always run at full brightness. Use an external 5 V supply for the ring and connect its GND to the Pi.

---

## 2. Raspberry Pi setup

### Enable I2C and SPI

```bash
sudo raspi-config   # Interface Options → I2C → Yes, then SPI → Yes
```

or add to `/boot/firmware/config.txt`:

```
dtparam=i2c_arm=on
dtparam=i2c_arm_baudrate=400000   # faster OLED updates (optional)
dtparam=spi=on
```

Reboot, then check the I2C devices are visible:

```bash
sudo apt install -y i2c-tools
i2cdetect -y 1        # expect 3c, 48 and 76
ls -l /dev/spidev0.0
```

Give the Node-RED user access to the hardware:

```bash
sudo usermod -aG i2c,spi,gpio $USER
```

Log out and back in (or reboot).

### GPIO on the Pi 5

The standard `node-red-node-pi-gpio` nodes use the `RPi.GPIO` Python library, which does not
work on the Pi 5's RP1 chip. Install the drop-in replacement:

```bash
sudo apt install -y python3-rpi-lgpio
```

This replaces `python3-rpi.gpio`; the GPIO nodes then work unchanged.

### Node-RED nodes

Install from *Menu → Manage palette → Install*, or:

```bash
cd ~/.node-red
npm install node-red-node-pi-gpio \
            node-red-contrib-bme280 \
            node-red-contrib-oled \
            node-red-contrib-ads1x15_i2c \
            @tomsith/node-red-contrib-ws2812-pi5
node-red-restart
```

### Import the flow

*Menu → Import → select file* → [`flows/hw-test-rig.json`](flows/hw-test-rig.json) → **Deploy**.

The OLED config node uses address `3c` **without** `0x` – the oled node adds the prefix
itself. Typing `0x3c` gives the wrong address.

---

## 3. Using the rig

After deploy the OLED shows:

```
 HW TEST RIG  Pi 5
--------------------
T 22.4C  H 47.9%
P 1003.2hPa BME280
JOY X+000 Y+000
BTN UP released
LIGHT RED
RING temperature
```

| Button | Action |
|---|---|
| UP / DOWN | next / previous ring mode |
| LEFT | start / stop the traffic light |
| RIGHT | invert the OLED |
| CENTER | re-centre the joystick (hold it still) |

Ring modes: `temperature` (bar graph 15–30 °C), `compass` (follows the joystick),
`rainbow`, `lava`, `pulse`, `sparkle`, `blink`, `off`.

---

## 4. How the flow is built

The tab is split into numbered groups. Each group is one device and has a comment node
explaining it (double-click a comment to read it).

```mermaid
flowchart LR
  S[0 Settings] -->|startup| O[1 OLED]
  S -->|startup| T[5 Traffic light]
  S -->|startup| R[6 WS2812 ring]
  B[2 BME280] -->|rows 2-3| O
  B -->|temperature| R
  J[3 Joystick] -->|row 4| O
  J -->|compass| R
  D[4 Buttons] -->|row 5| O
  D -->|UP/DOWN| R
  D -->|LEFT| T
  D -->|RIGHT invert| O
  D -->|CENTER calibrate| J
  T -->|row 6| O
  R -->|row 7| O
```

Groups talk to each other only through **link out → link in** nodes, so every group can be
read on its own.

### Ideas worth looking at

| Technique | Where | Why |
|---|---|---|
| All settings in flow context | `0 · Settings` | One place to change behaviour; watch values live in *Context Data* sidebar |
| JSONata in change nodes | everywhere | Formatting text, picking values out of deep objects, maths – without code |
| `$lookup` table | `4 · Buttons` → *name the button* | One node turns five GPIO pins into names |
| Filter (rbe) node | `1 · OLED`, `3 · Joystick` | Only send something when it changed – keeps I2C traffic low |
| Switch on flow context | `3 · Joystick` → *calibrate?* | A flag in context decides which path a message takes |
| State machine from change + delay nodes | `5 · Traffic light` | Each change node is a state, each delay node is its duration |
| Run id to stop a loop | `5 · Traffic light` | Old messages carry an outdated `msg.run` and are dropped – no double loops |
| Small function nodes | `6 · WS2812 ring` | Building a 12-LED colour array is clearer in 15 lines of JS than in JSONata |
| Catch node | `7 · Errors` | Shows every error from the tab in the debug sidebar |

### Why the OLED doesn't flicker

The `node-red-contrib-oled` String node writes to the display immediately on every
message. Clearing the screen and redrawing would flicker. Instead each row is written at a
fixed position and padded to 20 characters: the 5×7 font draws the *off* pixels too, so the
new text simply overwrites the old.

### Rebuilding the flow JSON

`flows/hw-test-rig.json` is generated by [`tools/build-flow.js`](tools/build-flow.js), which
also documents every node. To change the layout or wiring in code:

```bash
node tools/build-flow.js
```

Changes made in the Node-RED editor can just be exported over the JSON file instead.

### Testing without hardware

`test/simulate.js` loads the flow into a real Node-RED runtime, replaces the hardware nodes
with fakes ([`test/stubs`](test/stubs/stubs.js)), presses buttons, moves the joystick and
prints what the OLED rows, traffic LEDs and ring would show:

```bash
npm install
npm test
```

```
--- after boot
y 1 | HW TEST RIG  Pi 5  |
y 9 |--------------------|
y17 |T 22.4C  H 47.9%    |
...
--- traffic sequence over 12 s
R18=0 Y23=0 G24=1
R18=0 Y23=1 G24=0
R18=1 Y23=0 G24=0
R18=1 Y23=1 G24=0
```

---

## 5. Serial console with an FTDI adapter

See [docs/serial-console.md](docs/serial-console.md) for logging in to the Pi 5 over
GPIO14/15 with a USB-serial (FTDI) adapter – including the 9600-baud trap on the Pi 5.

---

## Troubleshooting

| Symptom | Check |
|---|---|
| OLED stays black | `i2cdetect -y 1` shows `3c`? Config address is `3c` not `0x3c`? A 1.3" SH1106 is not supported by this node |
| OLED image shifted by 2 px | Display is an SH1106, not an SSD1306 |
| Temperature row stays empty | `i2cdetect` shows `76`? Some modules are on `77` – change it in the BME node |
| Joystick drifts | Press CENTER with the stick released. Raise `joyDeadzone` |
| Joystick axis reversed | `joyInvertX` / `joyInvertY` in Settings |
| Buttons do nothing / act reversed | Pi 5 needs `python3-rpi-lgpio`. Check `btnPressedLevel` |
| Ring dark | SPI enabled? User in `spi` group? Common GND with the LED supply? |
| Ring colours wrong | Change *Colour order* in the WS2812 node (GRB is standard) |

Errors from any node appear in the debug sidebar via the `7 · Errors` group.

## License

MIT
