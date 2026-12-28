# Changelog

## 1.2.0
- **`app_entity`**: a sensor with the name of the open app, for TVs whose media player does not tell it (Samsung). The amber ring then marks
  the shortcut of what is on now. The README has a ready sensor for Samsung.

## 1.1.0
- **`tv:` picks the brand**: Samsung (default), LG webOS, Android TV / Google TV, Roku, Apple TV. Keys, power, wake-up and app launching are
  set for each one; before, other brands needed about 30 lines of YAML. Only Samsung is tested on a real TV: reports are welcome.
- **Visual editor** for the TV, its entities and the shortcuts. A new card starts with the TV it finds in your home.
- **Hold to repeat** volume, channels and arrows.
- An amber ring marks the shortcut of what is on now, when the media player tells it.
- `keys:` accepts a service: `{service: script.my_action, data: {...}}`.
- Buttons the TV does not have leave no holes.
- README: LG TVs do have a power key; the card now uses the media player to switch them on and off.
- Automatic tests.

Cards written for 1.0 work as before.

## 1.0.3
- Embedded mode: flat remote inside the popup of another card.

## 1.0.2
- Cleaner screenshot, preview without the log, source of the logos, minimum Home Assistant version.

## 1.0.1
- Shortcuts: one rule for "on", one power key for more shortcuts, configuration checked, no duplicate card.
