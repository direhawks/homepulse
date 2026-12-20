# HomePulse

A Home Assistant dashboard card for dimming lights, controlling devices and checking sensor readings. Choose a button in the visual editor to customise its icon, text, spacing and actions.

<img src="assets/homepulse.png" width="492" alt="HomePulse showing room lights, device status and camera privacy controls">

*Screenshot of the card with simulated readings and example entities.*

<!-- preview-digest: f128a6c84eceb883dd3d1954faca5da74b4687eb80d21efb3b07805958c6f654 -->

## Installation

Add `direhawks/homepulse` to HACS as a custom Dashboard repository, install HomePulse and refresh Home Assistant. For manual installation, copy [homepulse-card.js](https://github.com/direhawks/homepulse/releases/latest/download/homepulse-card.js) to `/config/www/` and register `/local/homepulse-card.js` as a JavaScript module.

Add **HomePulse** in the dashboard editor. Leave width and height on Auto to fit the Masonry column. Configure up to two extra readings per button, choose a local image or MDI icon, then set the tap, icon tap, hold and double-tap actions. The editor supports English and Danish.

## Example

```yaml
type: custom:homepulse-card
title: Home
language: en
width: auto
height: auto
groups:
  - title: Living room
    layout: lights
    items:
      - kind: light
        entity: light.sofa
        name: Sofa
        icon: mdi:sofa
        secondary_entity: sensor.room_temperature
        secondary_name: Room
        style:
          name_size: 15
          icon_size: 20
```

Replace the example IDs with your own. See [the demo configuration](demo/fixture.json) for other button types.

## Development

Use Node.js 24. Run `npm ci`, `npm run build` and open `dist/homepulse-demo.html` locally. Run `npm test` and `npx playwright install chromium` followed by `npm run test:browser`. Refresh the screenshot with `npm run screenshot` after visual changes.
