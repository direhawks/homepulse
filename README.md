# HomePulse

A Home Assistant dashboard card for controlling lights and devices and checking sensor readings. Drag a slider to dim a light as you move.

<img src="assets/homepulse.png" width="916" alt="HomePulse greenhouse dashboard alongside its expandable group tree">

*A fictional greenhouse using simulated readings. Each grow light shows the measured light level and soil moisture. The two colours change independently. See the [example configuration](demo/showcase.json).*

<!-- preview-digest: c6390578f83bf1f139bf0df280f3af39fcebb50832a34eaff5e5e39667cad155 -->

## Installation

Add `direhawks/homepulse` to HACS as a custom Dashboard repository, install HomePulse and refresh Home Assistant. For manual installation, copy [homepulse-card.js](https://github.com/direhawks/homepulse/releases/latest/download/homepulse-card.js) to `/config/www/` and register `/local/homepulse-card.js` as a JavaScript module.

Add **HomePulse** in the dashboard editor. Leave width and height on Auto to fit the Masonry column. The editor supports English and Danish.

## Edit the card

- **Card and defaults** sets the theme, size, margins, group headings, spacing and default button style.
- The editor opens with all groups collapsed. Select a group name to see its buttons or **Edit** to change the group's settings. The dashboard layout stays unchanged.
- Under **Layout and spacing**, set **Columns** to a fixed number for tiles or light rows, including half-width groups. Existing YAML such as `columns: 6` now keeps six columns at every width. Select **Auto** or omit `columns` for a responsive layout.
- Expand a group to add or edit a button, change its icon, show two extra readings or assign tap, hold, double-tap and icon actions.
- **Status visibility** controls the primary status and two secondary readings separately on the card, group or button. Set `show_primary`, `show_secondary` or `show_secondary2` directly on that level. All default to on. Hidden readings still drive icons, rules and actions.
- **Base colours** sets a separate colour for each secondary entity via `style.secondary_entity_color` and `style.secondary2_entity_color`. Both fall back to the existing status text colour.
- Use **Remove button** or **Remove group** at the bottom of its menu. Check the name before confirming. Removing a group also removes its buttons from the card.

Each button inherits settings from its group, then the card. Use ↺ to reset a single field. Names and secondary text support 9–160 px. Icons support 12–512 px and scale down to fit the button.

In **States and thresholds**, choose **Secondary 1** or **Secondary 2** to colour each reading by its own HA state or number. In YAML, use `secondary_state_colors` and `secondary_thresholds` under `style`, or `secondary2_state_colors` and `secondary2_thresholds` for the second reading. The highest matching minimum wins at each level.

**Primary** lets you set display text (`label`), an icon (`icon_source`), icon tint (`icon`) and text colour (`text`) independently. Use `On · {value}` to keep a light's brightness visible. The underlying HA state stays unchanged.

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
    show_primary: false
    style:
      icon_size: 26
      secondary_entity_color: "#ffc374"
      secondary_thresholds:
        - {min: 6000, text: "#99dfb5"}
      secondary2_entity_color: "#f39591"
      secondary2_thresholds:
        - {min: 35, text: "#81caff"}
      secondary2_state_colors:
        - {state: "unavailable", text: "#9ca6b2"}
      slider_height: 8
      slider_color: "#8fdaac"
      transition_ms: 100
    items:
      - kind: light
        entity: light.basil
        secondary_entity: sensor.basil_lux
        secondary2_entity: sensor.basil_soil_moisture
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
