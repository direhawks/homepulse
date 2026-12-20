# HomePulse

A Home Assistant dashboard card for controlling lights and devices and checking sensor readings. Drag a slider to dim a light as you move.

<img src="assets/homepulse.png" width="492" alt="HomePulse showing greenhouse climate sensors, grow lights, watering and ventilation">

*A fictional greenhouse using simulated readings. See the [example configuration](demo/showcase.json).*

<!-- preview-digest: 3b071a1dec27b51bc87937cef5e069d5b337117bb18c69c4c7e9ec4ebe15ae4c -->

## Installation

Add `direhawks/homepulse` to HACS as a custom Dashboard repository, install HomePulse and refresh Home Assistant. For manual installation, copy [homepulse-card.js](https://github.com/direhawks/homepulse/releases/latest/download/homepulse-card.js) to `/config/www/` and register `/local/homepulse-card.js` as a JavaScript module.

Add **HomePulse** in the dashboard editor. Leave width and height on Auto to fit the Masonry column. The editor supports English and Danish.

- **Group** lets you rename a group, show or hide its name and adjust the gap to the next group. A hidden name remains available in the editor.
- **Style** sets fonts, colours, icon sizes and spacing. **Selected button** takes priority over **Selected group**, then **All buttons**. Use ↺ to reset just one field.
- **Card** controls margins, group names and the default gap between groups. The gap follows the layout when groups move from side by side to stacked.
- **Button** supports two extra readings and a local image or MDI icon. **Actions** controls taps, icon taps, holds and double taps.

## Example

```yaml
type: custom:homepulse-card
language: en
group_gap: 12
style:
  name_size: 14
  icon_size: 22
groups:
  - title: Grow lights
    gap_after: 20
    layout: lights
    style:
      icon_size: 26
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
```

Replace the example IDs with your own. The basil button uses a 16 px label and a 26 px icon. The pump follows the card defaults.

## Development

Use Node.js 24. Run `npm ci`, `npm run build` and open `dist/homepulse-demo.html` locally. Run `npm test` and `npx playwright install chromium` followed by `npm run test:browser`. Refresh the screenshot with `npm run screenshot` after visual changes.
