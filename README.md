# HomePulse

A Home Assistant dashboard card for controlling lights and devices and checking sensor readings. Drag a slider to dim a light as you move.

<img src="assets/homepulse.png" width="492" alt="HomePulse showing room lights, device status and camera privacy controls">

*Screenshot of the card with simulated readings and example entities.*

<!-- preview-digest: 36c483b2a47f1d3d13a5f3c94f9dcce1d960662215df4e6d450f9e62cfaf6a49 -->

## Installation

Add `direhawks/homepulse` to HACS as a custom Dashboard repository, install HomePulse and refresh Home Assistant. For manual installation, copy [homepulse-card.js](https://github.com/direhawks/homepulse/releases/latest/download/homepulse-card.js) to `/config/www/` and register `/local/homepulse-card.js` as a JavaScript module.

Add **HomePulse** in the dashboard editor. Leave width and height on Auto to fit the Masonry column. The editor supports English and Danish.

- **Style → All buttons** sets fonts, colours, icons and spacing. **Selected button** overrides only the fields you change. Use ↺ beside a field to restore inheritance.
- **Card** sets the four edge margins (zero by default) and group name visibility. Each group can follow the global setting or always show or hide its name. The old Home and Hjem headings stay hidden unless you enable the card heading.
- **Button** supports two extra readings and a local image or MDI icon. **Actions** controls taps, icon taps, holds and double taps.

## Example

```yaml
type: custom:homepulse-card
language: en
width: auto
height: auto
style:
  name_size: 15
  icon_size: 22
card_margin:
  top: 0
  right: 0
  bottom: 0
  left: 0
show_group_titles: true
groups:
  - title: Living room
    show_title: false
    layout: lights
    items:
      - kind: light
        entity: light.sofa
        name: Sofa
        icon: mdi:sofa
        secondary_entity: sensor.room_temperature
        secondary_name: Room
        style:
          icon_size: 20
```

Replace the example IDs with your own. See [the demo configuration](demo/fixture.json) for other button types.

## Development

Use Node.js 24. Run `npm ci`, `npm run build` and open `dist/homepulse-demo.html` locally. Run `npm test` and `npx playwright install chromium` followed by `npm run test:browser`. Refresh the screenshot with `npm run screenshot` after visual changes.
