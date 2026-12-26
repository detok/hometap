# HomeTap

A small, self-hosted home dashboard for Windows. HomeTap runs separately from EarTap. The dashboard is available only on the PC running the hub.

## Run on Windows

1. Download **HomeTap.exe** from the newest [Windows preview](https://github.com/detok/hometap/releases). This is an unsigned x64 preview. A SHA-256 checksum is included with the release.
2. Run the executable and leave the console open. Open [HomeTap](http://127.0.0.1:8765) on that PC if the browser does not open automatically. Use Ctrl+C in the console to stop it.
3. Select **Explore demo** for simulated controls, or connect a device. **Connections** shows refresh time, errors, token replacement and removal options. The first cloud connection must be added before physical devices appear for that account.

For source builds, install Python 3.12 and run Start.cmd. To run the tests after setup, run `.venv\Scripts\python.exe -m unittest discover -s tests -v`. Each push to main builds a Windows prerelease after tests. Replace the executable manually while stopped to update it.

## Connect your devices

| Connection | Setup and features |
| --- | --- |
| Yamaha AV | Enter the private IP. Turn Network Standby on to wake a supported receiver. Main and optional Zone 2 provide independent power, mute, 1 dB volume steps and source selection for compatible Yamaha XML receivers. Upward adjustments stop at -20 dB. |
| Philips Hue | Enter the LAN IP of a Bridge supporting API v2 and press its link button just before connecting. Individual lights expose power, dimming and color presets when available. Bluetooth-only bulbs need a bridge. |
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
