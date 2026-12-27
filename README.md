# HomeTap

A small, self-hosted home dashboard for Windows. HomeTap runs separately from EarTap. The dashboard is available only on the PC running the hub.

![HomeTap dashboard showing sample devices](docs/dashboard.png)

## Run on Windows

1. If upgrading from the 0.1 console, press **Ctrl+C** in that window first. Your saved connections stay in place under the same Windows account.
2. Download **HomeTapSetup.exe** from the newest [Windows preview](https://github.com/detok/hometap/releases). Run it once for your Windows account. This x64 preview is unsigned.
3. Click the house icon near the clock to open [HomeTap](http://127.0.0.1:8765). Look under the hidden icons arrow if needed. The icon changes color when a connection needs attention.
4. Choose **Explore demo** to try simulated controls, or use **Connections** to link hardware. Select a device name for its full controls. Star devices like Yamaha Zone 2 for quick access in **Favorites** in this browser.

Closing the browser leaves the hub running. Right-click the house for **Connections and settings**, **Restart HomeTap** or **Exit HomeTap**. Launch HomeTap from Start to bring it back. **Start with Windows** is optional and off by default.

**Automatic updates** is on by default. HomeTap checks GitHub after startup and every six hours for newer builds including previews. It verifies the installer against the SHA-256 checksum from the same release and restarts the hub to install. Turn it off in the tray menu to update manually with **Check for updates**. Uninstall through Windows Settings → Apps → Installed apps. Saved connections remain available for reinstallation. Remove them in Connections before uninstalling to clear them.

For source builds, install Python 3.12 and run Start.cmd. The development server uses a console. Stop it with Ctrl+C. To run the tests after setup, run `.venv\Scripts\python.exe -m unittest discover -s tests -v`. Each push to main builds a Windows prerelease after tests.

## Connect your devices

| Connection | Setup and features |
| --- | --- |
| Yamaha AV | Enter the private IP. Turn Network Standby on to wake a supported receiver. Main and optional Zone 2 provide independent power, mute, 1 dB volume steps and source selection for compatible Yamaha XML receivers. Upward adjustments stop at -20 dB. |
| Philips Hue | Enter the LAN IP of a Bridge supporting API v2 and press its link button just before connecting. Lighting groups bulbs by their Hue rooms. Choose a room to filter, or All rooms to see everything. Unassigned includes lights without room information. Individual lights expose power, dimming and color presets when available. Bluetooth-only bulbs need a bridge. |
| LG webOS | Enter the powered-on TV's IP and approve the prompt on the TV. Use the directional remote, input picker, apps, volume, power off and test notification. Turn the TV on separately. |
| LG ThinQ | Register laundry devices in ThinQ. Use the account country and a token from [LG](https://connect-pat.lgthinq.com/). Allow list, profile and state access plus control if desired. Start and pause require a matching writable profile and Remote Start enabled at the machine. Not all profiles expose these fields. |
| Samsung SmartThings | Add devices in SmartThings. Create a [personal token](https://account.smartthings.com/tokens) with device read and execute permissions. Renew it in Connections after 24 hours. The first page of devices is checked for standard TV power, volume and inputs, lights, switches and read-only laundry status. Vendor-specific commands and persistent OAuth access are not included. |
| Denon / Marantz | Compatible AVRs with network IP control on TCP 23. Main-zone power, current source, volume and mute. Close other apps using the receiver's control socket. |

## Laundry alerts

On the Connections page opt in for each LG TV. HomeTap can notify an already-connected TV when a supported cycle changes from an active phase to an explicit finish state. It does not wake a TV. SmartThings is polled about once per minute and ThinQ about every 90 seconds. A missed transition, an unsupported phase name or an appliance that goes straight to idle can prevent a message.

## Privacy and limitations

No ports need to be opened. Keep the service on loopback and use it on a trusted PC and home network. Local software running as your user can control linked devices. Some receiver protocols are unencrypted and local bridges and TVs may use self-signed certificates. There is no internet-facing authentication or phone access in this preview. ThinQ and SmartThings require internet access. No home addresses or credentials are included in the project.

On Windows, connection details are protected with DPAPI for the current user in `%LOCALAPPDATA%\HomeTap\devices.dat`. Non-Windows development runs use a private plaintext file at `~/.local/share/HomeTap/devices.dat`. Remove connections to clear saved tokens. Revoke them at the provider to invalidate them.

The Yamaha adapter derives from [EarTap](https://github.com/detok/eartap) under its [MIT license](EARTAP-LICENSE). Hardware behavior depends on firmware, region, network and model. Tests simulate devices and cannot establish physical compatibility.

## Yamaha Classic appearance

Choose Yamaha Classic in the dashboard's Appearance selector. HomeTap requests the original RX-V677 JPEG artwork from your connected Yamaha receiver (HTTP port 80, `/Images/img0.jpg` through `/Images/img10.jpg`), validates the expected sprite dimensions, and stores it in `%LOCALAPPDATA%\\HomeTap\\Themes\\YamahaClassic`. The graphics are not shipped in the installer or stored in Git. If the receiver is offline after caching, the artwork still works. Use Refresh receiver artwork to recache; a failed download leaves the previous cache intact. Other receiver models may have incompatible artwork; the classic theme has a CSS fallback until compatible files are available. The UI uses HomeTap's device actions, not the receiver's HTML or scripts. Modern remains available and your selection is remembered in this browser.

**Yamaha Original** is a separate fixed 800×600 receiver-layout theme. It shares the Classic artwork cache, uses the original sprite positions for the top menu and zone pages, and paginates up to four devices per panel. Click a zone to open its control page; Controls opens the full HomeTap device dialog. System Power operates Yamaha zones only, with confirmation. Unsupported receiver firmware functions (scene presets, party mode, etc.) are not implemented. The external HomeTap navigation and appearance controls remain available. Modern and Classic are unchanged.

**Command Center** is a fourth, independent LCARS-inspired scalable console. It does not use receiver graphics. Home, Lighting, TV/Audio, Laundry, Switches, Favorites and Settings have dedicated control surfaces. Lighting groups by bridge and room, provides individual faders and room-wide power, dimming and available color presets using existing per-device commands, and confirms whole-house power actions. Batch commands run sequentially, with success/failure totals. Brightness averages include dimmable lights that are off. Actual Hue scenes and programmable multi-device macros are not yet implemented. No unsupported TV, appliance or receiver controls are exposed. All other themes remain selectable.

Lighting room operations use the Hue V2 grouped-light resource when the bridge reports a complete matching room with compatible capabilities. Otherwise HomeTap falls back to per-light commands, with one refresh per room. The browser buffers lighting commands and coalesces adjacent pending brightness/color changes for the same device or room. Writes to different targets and power commands retain order. The sliders remain available while lighting commands are outstanding; polling and rendering are deferred during a drag or queued write. Room-wide color/brightness follows Hue's existing turn-on behavior.

### Separate interface updates
HomeTap checks every five minutes. Changes only to supported web assets (and frontend smoke tests/README) publish a checksum-verified UI ZIP on the latest compatible core release; no Windows build. All other changes, including device drivers, API, installer, or updater, trigger a full core build. Classification compares with the last published core commit so an interrupted core build cannot be accidentally skipped. UI assets are installed atomically under the per-user Interface directory, versioned by exact engine version, validated on startup, and the bundled UI is the fallback. Existing browser documents pin their primary assets; refresh to load a new UI. The tray shows engine and interface versions. Manual update checks prompt before installing. Interface packages are trusted application code from this repository, not third-party themes.

### LCARS operations stations
Command Center now includes Computer and Network modes. CPU/core load, memory, mounted volumes, interface throughput, uptime and optional NVIDIA GPU sensors are sampled locally. Network discovery is an explicit, bounded private IPv4 ICMP sweep of a directly connected subnet (at most /24); it also shows the Windows neighbor cache and configured device endpoints. Cache presence is not a live status guarantee, and nonresponding hosts may not be discovered. No port scans or cloud telemetry. Installed HomeTap defaults to starting silently at Windows user sign-in once; use the existing tray option to opt out. Earlier disabled startup settings cannot be distinguished from never-configured installs before this migration. Computer telemetry requires the new core build, not only a UI package.
