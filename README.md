# HomePulse

A Home Assistant dashboard card for controlling lights and devices and checking sensor readings. Drag a slider to dim a light as you move.

<img src="assets/homepulse.png" width="916" alt="HomePulse greenhouse dashboard alongside its expandable group tree">

*A fictional greenhouse using simulated readings. See the [example configuration](demo/showcase.json).*

<!-- preview-digest: d725d5b2cf1393ee91e242319f79298ddca23c7830d04b24dd0af55cba6b41e1 -->

## Installation

Add `direhawks/homepulse` to HACS as a custom Dashboard repository, install HomePulse and refresh Home Assistant. For manual installation, copy [homepulse-card.js](https://github.com/direhawks/homepulse/releases/latest/download/homepulse-card.js) to `/config/www/` and register `/local/homepulse-card.js` as a JavaScript module.

Add **HomePulse** in the dashboard editor. Leave width and height on Auto to fit the Masonry column. The editor supports English and Danish.

## Edit the card

- **Card and defaults** sets the theme, size, margins, group headings, spacing and default button style.
- **Edit** beside a group opens its name, visibility, layout and style. Hidden groups remain accessible in the editor.
- Expand a group to add or edit a button, change its icon, show two extra readings or assign tap, hold, double-tap and icon actions.

Each button inherits settings from its group, then the card. Use ↺ to reset a single field.

**States and thresholds** lets you set display text (`label`), an icon (`icon_source`), icon tint (`icon`) and text colour (`text`) independently. Use `On · {value}` to keep a light's brightness visible. The underlying HA state stays unchanged. The highest matching numeric minimum wins for each field.

Pick an icon, enter an HA icon name or `/local/` path, or upload a PNG, JPEG or WebP up to 4 MB. Without a matching icon rule the button keeps its usual icon.

**Card background** uses the EcoPulse gradient. Buttons and light rows match its translucent statistics panels. Choose a colour directly or enter a HEX value, then adjust opacity (0–100%). **Reset to default** restores the background and leaves other settings alone. Under **Button background and opacity**, groups and individual buttons can return to their inherited settings.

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
