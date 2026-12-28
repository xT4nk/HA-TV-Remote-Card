# Glass TV Remote Card

A full-screen TV remote for your phone, as a [Home Assistant](https://www.home-assistant.io/) Lovelace card.
"Liquid glass" look, one-tap app shortcuts that wake the TV first, number pad on demand.

Pick your TV in the visual editor: **Samsung, LG (webOS), Android TV / Google TV, Roku or Apple TV**. Every key and
shortcut can be remapped from YAML, for any other TV too (see [Other TVs](#other-tvs)). Built and tested on a **Samsung
QLED 2024** (QE55QE1DAUXZT).

![Screenshot](docs/screenshot.png)

## Features
- **Remote**: VOL and CH rockers, Mute, Channel list, round d-pad with OK, Back / Home / Exit / Power.
  Hold volume, channels or arrows to repeat them. Buttons your TV does not have are not shown.
- **Number pad** ("123"): replaces only the d-pad, so the rest of the remote stays where your thumb expects it.
- **Shortcuts** (Netflix, Prime Video, Disney+, Live TV, anything): if the TV is off, the card turns it on,
  waits until it is really on, then opens the app. Status pill on the icon: *waking… / opening… / failed*.
  An amber ring marks what is on now, when the TV tells it (Samsung: with a [small sensor](#samsung-qled-2024-setup)).
- **Visual editor** for the TV, its entities and the shortcuts.
- **Header** with the TV state (on / standby).
- Vanilla Web Component: no build step, no dependencies, no token, no polling (only the `hass` object).
- Haptic tick on Android (Vibration API).

## Installation
**HACS** (recommended): open HACS (on Home Assistant 2026.11 and later, the *Marketplace*), search for
*Glass TV Remote Card*, install it, then reload the browser. Or open it in HACS directly:

[![Open in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=xT4nk&repository=HA-TV-Remote-Card&category=plugin)

**HACS, custom repository** (if the search does not find it): HACS → ⋮ → *Custom repositories* →
`https://github.com/xT4nk/HA-TV-Remote-Card`, type *Dashboard* → install *Glass TV Remote Card* → reload the browser.

**Manual**: copy `glass-tv-remote-card.js` to `/config/www/`, then *Settings → Dashboards → ⋮ →
Resources → Add*: URL `/local/glass-tv-remote-card.js`, type *JavaScript module*.

Tip: put the card alone in a view of type **Panel** and open it from your phone.

## Samsung QLED 2024 setup
Full example: [`examples/samsung-qled-2024.yaml`](examples/samsung-qled-2024.yaml).

You need the **Samsung Smart TV** integration (`samsungtv`), which creates a `remote.*` and a
`media_player.*` entity. Keys are sent with `remote.send_command` and Samsung `KEY_*` codes, which are
the card's defaults.

Three things did **not** work on this model and shaped the design:

| What the docs suggest | What happens on the QLED 2024 | What the card does |
|---|---|---|
| `media_player.turn_on` (Wake-on-LAN) to wake the TV | the TV stays in standby | sends `KEY_POWER`, then waits for the `media_player` to be `on` (~10 s) |
| `media_player.play_media` with `media_content_type: app` | the service answers OK, nothing opens | calls the TV's **local REST API** through a `rest_command` |
| `KEY_TV` / `KEY_DTV` or source `TV` for live TV | ignored | `media_player.select_source` `digital_tv` on the **SmartThings** entity of the same TV |

**1. App launching — add this to `configuration.yaml`** (use your TV's IP, ideally a fixed DHCP lease):
```yaml
rest_command:
  samsung_tv_launch_app:
    url: "http://192.0.2.10:8001/api/v2/applications/{{ app }}"
    method: post
    timeout: 8
```
**2. Live TV (optional)**: add the **SmartThings** integration. It will bring in your other SmartThings
devices too; you can disable the duplicates and keep only the TV.

**3. The amber ring (optional)**: the integration does not tell which app is open, but the TV does, one app at a time. This sensor asks
every 15 seconds, only while the TV is on. List your shortcuts in it, with the same names, and set `app_entity: sensor.samsung_tv_app` in the card:
```yaml
rest_command:
  samsung_tv_app:
    url: "http://192.0.2.10:8001/api/v2/applications/{{ app }}"
    timeout: 4

template:
  - triggers:
      - trigger: time_pattern
        seconds: "/15"
      - trigger: state
        entity_id: media_player.samsung_tv
        to: ~
    actions:
      - variables:
          open_app: ""
      - repeat:
          for_each: >
            {{ [{'name': 'Netflix', 'id': '3201907018807'},
                {'name': 'Prime Video', 'id': '3201910019365'},
                {'name': 'Disney+', 'id': '3201901017640'}]
               if is_state('media_player.samsung_tv', 'on') else [] }}
          sequence:
            - if: "{{ open_app == '' }}"
              then:
                - action: rest_command.samsung_tv_app
                  data:
                    app: "{{ repeat.item.id }}"
                  response_variable: answer
                  continue_on_error: true
                - variables:
                    open_app: >
                      {% set c = answer.content if answer is defined and answer else {} %}
                      {% set c = c if c is mapping else c | from_json(default={}) %}
                      {{ repeat.item.name if c.get('visible') else '' }}
    sensor:
      - name: Samsung TV app
        unique_id: samsung_tv_app
        icon: mdi:television-play
        state: "{{ open_app or 'none' }}"
```

**Finding app IDs.** Samsung apps have numeric IDs. Ask the TV whether one is installed:
```bash
curl http://192.0.2.10:8001/api/v2/applications/3201907018807
# installed → JSON with "name", "running", "visible";  not installed → 404
```
IDs verified on our TV (October 2026): Netflix `3201907018807` · Prime Video `3201910019365` ·
Disney+ `3201901017640`. IDs of other apps can be found online (search for "Samsung Tizen app ID");
check them with the command above.

## Configuration
Add the card and pick the TV in the visual editor, or in YAML:
```yaml
type: custom:glass-tv-remote-card
tv: samsung
remote: remote.samsung_tv
media_player: media_player.samsung_tv
shortcuts:
  - {name: Netflix, brand: netflix, app: "3201907018807"}
```

| Option | Default | Description |
|---|---|---|
| `tv` | `samsung` | `samsung`, `lg_webos`, `android_tv`, `roku` or `apple_tv`: the keys, how they are sent, how the TV is woken and how apps open. See [Other TVs](#other-tvs) |
| `remote` | — (required, except for LG or with `send.target`) | Entity that receives the keys |
| `media_player` | none | Shows on/standby in the header; shortcuts wake the TV and wait until it is on (any state but `off`, `standby`, `unavailable`, `unknown`). Without it, shortcuts run immediately |
| `wake_states` | `[off, standby]` | States of `media_player` from which a shortcut wakes the TV. In any other "not on" state (`unavailable`, `unknown`) the shortcut shows *unavailable* and sends nothing: add `unavailable` here if your TV reports it when it is off |
| `app_entity` | none | A sensor whose state is the open app: the shortcut with the same `name`, `app` or `source` gets the amber ring. For TVs whose `media_player` does not tell it (Samsung, see above) |
| `name` | `TV` | Header title |
| `keys` | the keys of `tv` | Remap buttons, see below. `null` hides a button; `{service: script.my_action, data: {…}}` calls a service |
| `numpad` | `true` | `false` hides the "123" button |
| `send.service` | `remote.send_command` (LG: `webostv.button`) | Service used to send a key |
| `send.field` | `command` (LG: `button`) | Service field that carries the key |
| `send.target` | `remote` | `entity_id` passed to that service |
| `send.data` | `{}` | Extra fields added to every key call |
| `shortcuts` | none | Icons on top, see below |
| `app_service` | depends on `tv` | Your own service for `app:` shortcuts, called as `{app: <id>}` |
| `power_on` | depends on `tv` | How shortcuts wake the TV: `{key: <button or code>}` or `{service: media_player.turn_on, data: {...}}` (the `media_player` is passed as `entity_id`) |

### Buttons and default keys
| Button | Name in `keys:` | Default (Samsung) |
|---|---|---|
| Power | `power` | `KEY_POWER` |
| Volume + / − | `vol_up` / `vol_down` | `KEY_VOLUP` / `KEY_VOLDOWN` |
| Channel + / − | `ch_up` / `ch_down` | `KEY_CHUP` / `KEY_CHDOWN` |
| Mute | `mute` | `KEY_MUTE` |
| Channels | `ch_list` | `KEY_CH_LIST` |
| D-pad | `up` `down` `left` `right` | `KEY_UP` `KEY_DOWN` `KEY_LEFT` `KEY_RIGHT` |
| OK | `ok` | `KEY_ENTER` |
| Back / Home / Exit | `back` / `home` / `exit` | `KEY_RETURN` / `KEY_HOME` / `KEY_EXIT` |
| Digits | `num_0` … `num_9` | `KEY_0` … `KEY_9` |

A rocker disappears when both its keys are `null`.

### Shortcuts
Each shortcut is one icon. It does **one** of these (first match wins):

| Field | Does |
|---|---|
| `service` + `data` | Calls any Home Assistant service |
| `key` | Sends a key (a button name from the table above, or a raw code like `KEY_SOURCE`) |
| `source` (+ `entity`) | `media_player.select_source` on `entity` (default: `media_player`) |
| `app` | Opens an app. Samsung: the app number (REST API, see above). Android TV: the package or a link (`com.netflix.ninja`). Roku: the app number. LG and Apple TV: the app name |

**How they look.** The button *is* the app icon: a rounded square in the brand colour with a monochrome
logo, and a glass highlight on top.
- `brand: netflix | prime | disney` uses the built-in logos.
- `icon: mdi:...` draws a Material Design icon on glass instead.
- Your own logo: pass an object to `brand` with a background, a fill colour, the SVG `viewBox` and one or
  more paths (for example from [Simple Icons](https://simpleicons.org/)):
  ```yaml
  - name: YouTube
    app: "111299001912"
    brand:
      bg: "#ff0000"
      fg: "#fff"
      vb: "0 0 24 24"
      pad: 14            # inner padding in px
      d: "M23.498 6.186a3.016 ..."   # the SVG path (string or list)
  ```
Up to 4 icons per row; more wrap to a new row.

## Other TVs
Set `tv:` (or pick it in the visual editor) and the card uses the key names, the power and the app launching of that brand.

> ⚠️ Only the Samsung one is tested on a real TV by the author. The others follow the code of the Home Assistant integrations and their
> libraries: if a button does nothing on yours, please [open an issue](https://github.com/xT4nk/HA-TV-Remote-Card/issues) with the model.

| `tv` | Integration | Needs | Notes |
|---|---|---|---|
| `samsung` | Samsung Smart TV | `remote`, `media_player` | Apps need a `rest_command`, see above |
| `lg_webos` | [LG webOS TV](https://www.home-assistant.io/integrations/webostv/) | `media_player` | Switching on needs the "turn on" automation of the integration (Wake-on-LAN) |
| `android_tv` | [Android TV Remote](https://www.home-assistant.io/integrations/androidtv_remote/) | `remote`, `media_player` | Also Google TV: Sony, Philips, TCL, Chromecast… |
| `roku` | [Roku](https://www.home-assistant.io/integrations/roku/) | `remote`, `media_player` | No number pad |
| `apple_tv` | [Apple TV](https://www.home-assistant.io/integrations/apple_tv/) | `remote`, `media_player` | Volume only where the Apple TV controls it. No channels, no number pad |

```yaml
type: custom:glass-tv-remote-card
tv: lg_webos
media_player: media_player.lg_tv
shortcuts:
  - {name: Netflix, brand: netflix, source: Netflix}
```
```yaml
type: custom:glass-tv-remote-card
tv: android_tv
remote: remote.living_room_tv
media_player: media_player.living_room_tv
shortcuts:
  - {name: Netflix, brand: netflix, app: com.netflix.ninja}
keys: {exit: ESCAPE}          # `keys:` still wins over the brand
```
Cards written for 1.0 with their own `send:` and `keys:` work as before.

**Any other TV**: look in *Developer tools → Actions* for the service your integration uses to send
remote keys, and in its docs for the key names. If the TV has no remote entity at all, `send.service`
can be a script that receives the key as a field.


## Troubleshooting
- **Shortcut says "TV off"**: the TV did not reach `on` within 25 s. Check that the power key works from
  the remote, and that `media_player` is the entity that really follows the TV (some setups have a stale
  duplicate that is always `unavailable`).
- **Shortcut says "failed"**: the service call was rejected; the browser console shows the error.
  For `app:` shortcuts, check that the `rest_command` exists and the TV IP is right.
- **App opens nothing**: the app ID is wrong or the app is not installed (`curl` above → 404).

## License
Copyright © 2026 xT4nk. Licensed under the **GNU General Public License v3.0 or later** — see
[LICENSE](LICENSE). You can use, study, change and share the card freely; if you distribute it or a modified
version, you must do so under the same license, with the source code. Code published before 1.0.0 was under
the MIT license.

Service logos embedded in the card (Netflix, Prime Video, Disney+) are trademarks of their
respective owners, are used only to identify the service, and are not covered by the license.
This project is not affiliated with or endorsed by Netflix, Amazon, Disney or Samsung.
Glyph sources: Netflix from [Simple Icons](https://simpleicons.org/); Prime Video from an earlier
Simple Icons release (no longer included there); Disney+ from Wikimedia Commons. To use your own
artwork instead, pass a `brand:` object (see above).
