# Serial console on the Raspberry Pi 5 with an FTDI adapter

Log in to the Pi over the GPIO header UART (GPIO14/15) from a PC with a USB-serial adapter
(FTDI FT232, CH340, CP2102 …). Useful when the network is down or for watching the boot.

## What is different on the Pi 5

- The Pi 5 has a separate 3-pin **debug UART** connector between the HDMI ports.
  By default the console and `/dev/serial0` point **there** (`/dev/ttyAMA10`),
  not to the GPIO pins.
- The header UART on GPIO14/15 is **UART0**, `/dev/ttyAMA0`, and is off by default.
- So an FTDI on pins 8/10 shows nothing until you enable UART0 and put a login on it.

Check which device `serial0` points to:

```bash
ls -l /dev/serial0      # → ttyAMA10 = debug connector, ttyAMA0 = GPIO header
```

## 1. Wiring

| FTDI | Pi 5 header |
|---|---|
| TX | GPIO15 / RXD – pin 10 |
| RX | GPIO14 / TXD – pin 8 |
| GND | GND – pin 6 |

- TX and RX are **crossed**.
- Set the adapter to **3.3 V logic**. 5 V logic can damage the Pi.
- Leave the adapter's VCC unconnected; the Pi has its own supply.

## 2. Enable UART0 and the console

Add to `/boot/firmware/config.txt` (under `[all]`):

```
dtparam=uart0=on          # switch on the UART on GPIO14/15 → /dev/ttyAMA0
dtparam=uart0_console     # move the kernel console + serial0 to it
```

`uart0=on` alone gives you a working port but **no login prompt**. `uart0_console` also
routes kernel boot messages there and makes `serial0` point to `ttyAMA0`.

Reboot.

Instead of `uart0_console` you can start just a login on the port, without a reboot:

```bash
sudo systemctl enable --now serial-getty@ttyAMA0.service
```

## 3. The 9600-baud trap

If the PC shows garbage at 115200 but text at 9600, check the speed of the port:

```bash
stty -F /dev/ttyAMA0      # first line: speed … baud
```

**Why:** the stock `serial-getty@.service` starts the login with `--keep-baud`, which keeps
whatever speed the port already has. If nothing set `ttyAMA0` at boot (no `uart0_console`),
it is still at the Linux default of **9600**, and the login keeps that. The
`115200,57600,38400` list on the same line is only a fallback agetty cycles through when it
receives a *break*.

**Fix:** override the service so it always uses 115200:

```bash
sudo systemctl edit serial-getty@ttyAMA0.service
```

The editor shows an empty override section at the top and the original file below as
comments (those comments are for reference only and are never used). Write into the top
section:

```ini
[Service]
ExecStart=
ExecStart=-/sbin/agetty -o '-- \\u' --noreset --noclear 115200 %I $TERM
```

The empty `ExecStart=` clears the original command; the second line replaces it without
`--keep-baud`. Saving reloads systemd automatically. Then, **from SSH or a local terminal**
(the restart logs out the serial session):

```bash
sudo systemctl restart serial-getty@ttyAMA0.service
stty -F /dev/ttyAMA0      # should now say 115200
```

The override is stored in
`/etc/systemd/system/serial-getty@ttyAMA0.service.d/override.conf`. Delete that file (and run
`sudo systemctl daemon-reload`) to go back to the default. See the combined result with:

```bash
systemctl cat serial-getty@ttyAMA0.service
```

## 4. Connect from the PC

Settings: **115200 baud, 8 data bits, no parity, 1 stop bit (8N1), no flow control**.

**Windows** – find the COM port in Device Manager → *Ports (COM & LPT)*, then in PuTTY:
Connection type *Serial*, line `COM5` (yours), speed `115200`.

**Linux / macOS**

```bash
screen /dev/ttyUSB0 115200          # quit: Ctrl-A then K
# or
minicom -D /dev/ttyUSB0 -b 115200
```

(macOS: `/dev/tty.usbserial-*`.) Press **Enter** to get the login prompt.

## Changing the speed

There is no global UART speed; every program that opens the port sets its own.

| Who uses the port | Where the speed is set |
|---|---|
| Login (getty) | the `agetty` line in the override above |
| Kernel boot messages | `console=serial0,115200` in `/boot/firmware/cmdline.txt` |
| Your script, Node-RED serial node, minicom … | that program's own settings |
| Quick manual change | `stty -F /dev/ttyAMA0 57600` (lasts until the next program opens it) |

The PC must always use the same speed as the Pi.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Nothing at all | TX/RX not crossed, GND missing, or UART0 not enabled |
| Garbage characters | Wrong baud rate → see *The 9600-baud trap* |
| Boot messages but no login | `serial-getty@ttyAMA0` not running: `systemctl status serial-getty@ttyAMA0` |
| Login prompt but typing does nothing | PC TX not reaching Pi RX (pin 10) |

The test rig in this repo does not use GPIO14 or 15, so serial and the rig work together.

## Alternative

The official **Raspberry Pi Debug Probe** plugs straight into the 3-pin debug connector,
which is the default console, so no configuration is needed at all.
