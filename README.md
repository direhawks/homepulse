# HomePulse

A Home Assistant dashboard card for controlling lights and devices and checking sensor readings. Drag a slider to dim a light as you move.

<img src="assets/homepulse.png" width="916" alt="HomePulse greenhouse dashboard alongside its expandable group tree">

*A fictional greenhouse using simulated readings. The grow lights hide the percentage but keep their sliders. See the [example configuration](demo/showcase.json).*

<!-- preview-digest: 780c8a0c9e9402435e802c47f21d505abecd8ead050ea3151b1b78e5f8f9bebd -->

## Installation

Add `direhawks/homepulse` to HACS as a custom Dashboard repository, install HomePulse and refresh Home Assistant. For manual installation, copy [homepulse-card.js](https://github.com/direhawks/homepulse/releases/latest/download/homepulse-card.js) to `/config/www/` and register `/local/homepulse-card.js` as a JavaScript module.

Add **HomePulse** in the dashboard editor. Leave width and height on Auto to fit the Masonry column. The editor supports English and Danish.

## Edit the card

- **Card and defaults** sets the theme, size, margins, group headings, spacing and default button style.
- **Edit** beside a group opens its name, visibility, layout and style. Hidden groups remain accessible in the editor.
- Under **Layout and spacing**, set **Columns** to a fixed number for tiles or light rows, including half-width groups. Existing YAML such as `columns: 6` now keeps six columns at every width. Select **Auto** or omit `columns` for a responsive layout.
- Expand a group to add or edit a button, change its icon, show two extra readings or assign tap, hold, double-tap and icon actions.
- In **Name and entity**, turn off **Show primary status** (`show_primary: false`) to hide a camera's status or a printer's Off text. In **Secondary entities**, control each reading separately (`show_secondary`, `show_secondary2`), including printer stage and time remaining. All three default to on. Icons, rules and actions still use the live values.
- Use **Remove button** or **Remove group** at the bottom of its menu. Check the name before confirming. Removing a group also removes its buttons from the card.

Each button inherits settings from its group, then the card. Use ↺ to reset a single field. Names and secondary text support 9–160 px. Icons support 12–512 px and scale down to fit the button.

**States and thresholds** lets you set display text (`label`), an icon (`icon_source`), icon tint (`icon`) and text colour (`text`) independently. Use `On · {value}` to keep a light's brightness visible. The underlying HA state stays unchanged. The highest matching numeric minimum wins for each field.

Pick an icon, enter an HA icon name or upload a PNG, JPEG, GIF, SVG or WebP up to 4 MB. GIFs and self-contained, script-free SVGs retain animation. For a fan that only spins when on, set a still button icon and an animated `icon_source` for `on`.

Paste a path into **Icon or local path** or use it in YAML for a button's `icon` or a rule's `icon_source`. The offline demo uses placeholders for files hosted by HA.

- **Local files** · `/config/www/icons/fan.gif`, `www/icons/fan.gif` and `/local/icons/fan.gif` load the same file. Home Assistant [serves files in www publicly](https://www.home-assistant.io/integrations/http/#hosting-files).
- **[AffaldDK](https://github.com/briis/affalddk)** · With the integration installed, use its image paths directly, e.g. `/affalddk/img/restaffaldmadaffald.svg`.

**Card background** controls the area around the buttons and defaults to the EcoPulse gradient. Buttons and light rows have their own opaque fill in each theme. Under **Button background and opacity**, use 100% to keep the colour independent or lower it to let the card show through. Resetting the card background leaves button settings alone.

**Light slider and fade** controls thickness, fill, track and thumb. HomePulse requests a 100 ms fade on lights with [transition support](https://developers.home-assistant.io/docs/core/entity/light/). Set the fade to 0 to leave timing to the integration.

## Example

```yaml
type: custom:homepulse-card
language: en
group_gap: 12
style:
  name_size: 14
  icon_size: 22
  background_color: "#18242e"
  background_opacity: 85
groups:
  - title: Grow lights
    gap_after: 20
    layout: lights
    style:
      icon_size: 26
      slider_height: 8
      slider_color: "#8fdaac"
      transition_ms: 100
    items:
      - kind: light
        entity: light.basil
        name: Basil
        icon: mdi:leaf
        style:
          name_size: 16
  - title: Watering
    show_title: false
    items:
      - kind: button
        entity: switch.pump
        name: Pump
        icon: mdi:water
        tap_action:
          action: toggle
        style:
          state_colors:
            - {state: "on", label: "Watering", icon_source: "mdi:water", text: "#99dfb5"}
            - {state: "off", label: "Idle", icon_source: "mdi:water-off", text: "#f39591"}
```

Replace the example IDs with your own.

## Development

Use Node.js 24. Run `npm ci`, `npm run build` and open `dist/homepulse-demo.html` locally. Run `npm test` and `npx playwright install chromium` followed by `npm run test:browser`. Refresh the screenshot with `npm run screenshot` after visual changes.
