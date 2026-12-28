# HomePulse

Choose **Open WakePulse** in Tap actions to open the installed WakePulse integration on this screen. Existing /wakepulse shortcuts still work.
With WakePulse 1.1+, the yellow alarm icon follows `binary_sensor.wakepulse_alarm`. Under Clock, choose the side, vertical alignment, size and colour or hide the icon. Reset the size for automatic scaling.

A Home Assistant dashboard card for lights, speakers, clocks, switches and sensors. Drag a slider to dim the lights or adjust the volume as you move.

<img src="assets/homepulse.png" width="916" alt="HomePulse greenhouse dashboard and the group tree with copied controls ready to paste">

*A fictional greenhouse with a world clock, grow lights, sensor readings and three vertical volume sliders. See the [example configuration](demo/showcase.json).*

<!-- preview-digest: 7316c2793eaca79fdfc011abda6cf94df3f4ed652a3149f8c6d78dd9fec83729 -->

## Installation

Add `direhawks/homepulse` to HACS as a custom Dashboard repository, install HomePulse and refresh Home Assistant. For manual installation, copy [homepulse-card.js](https://github.com/direhawks/homepulse/releases/latest/download/homepulse-card.js) to `/config/www/` and register `/local/homepulse-card.js` as a JavaScript module.

Add **HomePulse** in the dashboard editor. Leave width and height on Auto to fit the Masonry column or set a width in pixels or percent, e.g. `width: "75%"`. The editor supports English and Danish.

## Compact TRIO

Choose **Compact TRIO** (`layout: trio`) for three status buttons. The icon sits beside the name and status. Readings use the full width below. Auto fits up to three columns. Set `columns: 3` to keep three on narrow screens. The DUO spacing and alignment options below also apply.

## Compact DUO

Choose **Layout and spacing → Compact DUO** for a group of status buttons. The icon is placed beside the name and status, centred as one block inside each box. The group's **Shape, spacing and margins** settings control horizontal and vertical alignment and optional maximum box width; individual buttons can override them. Use the group layout settings to choose a shared background, divider and gap. The existing per-state icon and colour rules work as before. Lights, volume and clocks keep their specialized controls.

```yaml
type: custom:homepulse-card
groups:
  - layout: duo
    columns: 2
    show_title: false
    duo_shared: true
    duo_divider: true
    duo_gap: 0
    duo_background_color: '#19292f'
    duo_radius: 8
    style:
      duo_align: center
      duo_vertical_align: center
      min_height: 50
      icon_size: 36
      padding: 4
    items:
      - {kind: button, entity: sensor.greenhouse_temperature, name: Temperature, icon: 'mdi:thermometer'}
      - {kind: button, entity: sensor.greenhouse_humidity, name: Humidity, icon: 'mdi:water-percent'}
```

## Copy groups and buttons

1. Edit a group or a button and choose **Copy group** or **Copy button**. Open the destination card in the same browser tab.
2. Select **Paste as new group** in the group tree, or open a group and choose **Paste buttons into group** or **Paste button**. Existing buttons stay in place. New buttons go at the end in their original order.
3. Choose **Keep appearance** to carry over inherited colours, sizes and visibility, or **Use group style** (or **Use card style** for a new group) to follow the destination. Both options keep entity bindings, icons, labels and actions. Save the destination card.

The copy is private to the current user and tab. You can paste it again until you clear it, copy something else or reload. When defaults differ, **Keep appearance** saves the original defaults under `style_parents`. Use **Copy or reset style** to follow the new parent again.

## Theme selector

Install [ThemePulse](https://github.com/direhawks/themepulse) 1.3.0 or newer through HACS and reload the dashboard. Edit a button or add one to a group, then set **Type** to **Theme selector**. No entity is needed. If you have a standalone ThemePulse card, remove that card to hide its floating button. Keep the ThemePulse resource installed.

Tap to open the theme list. With profile support in ThemePulse the primary status shows Off for Original and On for any other selection. This is local button status, independent of HACS. Hold for half a second and release to calibrate a three-column Masonry view. On a keyboard use Enter or Shift+Enter. Save the reference on the tablet and retrieve it on a computer using the same HA account.

In **States**, choose separate icons for **On** (an active theme) and **Off** (Original). Both work even with the status text hidden. Each choice takes priority over the theme’s icon pack. Reset either field to restore the usual icon for that state.

For YAML, add `- kind: theme` under the group's `items`. Set `theme_icon_on` and `theme_icon_off` on that item to an icon name or a local image path. For custom gestures on any button, use `action: themepulse_menu` or `action: themepulse_calibrate`.

## World clocks

Add a button, choose **Clock** and open **Clock and time zones**. No entity is required. Leave the primary zone blank to follow Home Assistant. Choose one of six faces, 12 or 24 hours, optional seconds, a Danish or English date and up to three named locations. The time, date and locations have separate sizes and colours.

```yaml
type: custom:homepulse-card
language: en
groups:
  - items:
      - kind: clock
        clock:
          font: rounded
          locations:
            - time_zone: Asia/Tokyo
            - time_zone: America/New_York
              name: Studio
```

## Open a local page

Under **Tap actions**, select **Open in popup** and paste the path after your Home Assistant domain. The page must allow embedding. The popup opens only on the current screen and closes with the close button, Escape or a tap outside it. No extra card or Browser Mod setup is needed.

This button uses its name as the window title. Width and height are percentages of the screen (20–100, default 80 × 90).

```yaml
type: custom:homepulse-card
groups:
  - items:
      - kind: button
        name: Garden
        icon: mdi:flower
        show_name: false
        tap_action:
          action: popup
          url: /lovelace/garden
          width: 80
          height: 90
```

## Speaker volume

Choose **Volume** as the button type and select a `media_player` that supports setting the volume. The slider follows changes from the player. Tapping the name or icon does nothing by default. When the player is off, unavailable or lacks a usable volume level, the slider is disabled.

In **Volume**, choose horizontal (default) or vertical at card, group or button level. Set the width, track thickness, corner radius, colours and limit. The limit applies only to this slider. The icon, playback state and percentage can be hidden separately.

For a combined player, put one vertical volume control in its own full-width group and enable **Show media player on the left** on the button. HomePulse places the other groups above Home Assistant’s media control and stretches the slider alongside both. No extra layout card is needed. Buttons with hidden status automatically use icons alone at 60 px or less. Set `show_name: true` to keep their names visible.

```yaml
type: custom:homepulse-card
groups:
  - columns: 2
    show_primary: false
    items:
      - {kind: button, name: Jazz, entity: input_boolean.jazz, tap_action: {action: toggle}}
      - {kind: button, name: Folk, entity: input_boolean.folk, tap_action: {action: toggle}}
  - items:
      - kind: volume
        entity: media_player.lounge
        show_media_player: true
        show_name: false
        show_volume_state: false
        style:
          volume_orientation: vertical
          volume_vertical_width: 56
          volume_height: 30
          volume_radius: 12
          volume_max: 80
          thresholds:
            - {min: 60, fill: "#ffc374", icon_source: "mdi:volume-high"}
```

## Edit the card

- **Card and defaults** sets the theme, size, margins, group headings, spacing and default button style.
- Under **Card settings** or **Shape, spacing and margins**, adjust the four **Outer card margins** independently from 0 to 64 px. **Bottom** adds to the dashboard gap before the next card. All default to 0. The four **Inner card margins** (`card_margin`) have separate 0–64 px sliders and resets. Button margins have their own sliders for the whole card, a group or a button.
- The editor opens with all groups collapsed. Select a group name to see its buttons or **Edit** to change the group's settings. The dashboard layout stays unchanged.
- Under **Layout and spacing**, set **Columns** to a fixed number for tiles or light rows, including half-width groups. Existing YAML such as `columns: 6` now keeps six columns at every width. Select **Auto** or omit `columns` for a responsive layout.
- Expand a group to add or edit a button, change its icon, show two extra readings or assign tap, hold, double-tap and icon actions.
- **Name and status visibility** controls the button name and readings separately on the card, group or button. Set `show_name`, `show_primary`, `show_secondary` or `show_secondary2` directly on that level. All default to on. Hidden readings still drive icons, rules and actions.
- **Base colours** sets a separate colour for each secondary entity via `style.secondary_entity_color` and `style.secondary2_entity_color`. Both fall back to the existing status text colour.
- Use **Remove button** or **Remove group** at the bottom of its menu. Check the name before confirming. Removing a group also removes its buttons from the card.

Each button inherits settings from its group, then the card. Use ↺ to reset a single field. Names and secondary text support 9–160 px. Icons support 12–512 px and scale down to fit the button.

In **States and thresholds**, choose **Secondary 1** or **Secondary 2** to colour each reading by its own HA state or number. In YAML, use `secondary_state_colors` and `secondary_thresholds` under `style`, or `secondary2_state_colors` and `secondary2_thresholds` for the second reading. The highest matching minimum wins at each level.

**Primary** lets you set display text (`label`), an icon (`icon_source`), icon tint (`icon`) and text colour (`text`) independently. Use `On · {value}` to keep a light's brightness visible. The underlying HA state stays unchanged.

Use **Primary → States → Background** to highlight an active button. Clear **Icon colour** where it was set to preserve the original artwork. The following group rule gives active buttons an amber background even when their usual fill is transparent. The same fields work in `thresholds`. A matching colour defaults to 100% opacity, and the normal fill returns when the rule stops matching.

```yaml
style:
  state_colors:
    - state: 'on'
      background: "#FF9800"
      background_opacity: 40
```

Pick an icon, enter an HA icon name or upload a PNG, JPEG, GIF, SVG or WebP up to 4 MB. GIFs and self-contained, script-free SVGs retain animation. For a fan that only spins when on, set a still button icon and an animated `icon_source` for `on`.

Paste a path into **Icon or local path** or use it in YAML for a button's `icon` or a rule's `icon_source`. The offline demo uses placeholders for files hosted by HA.

- **Local files** · `/config/www/icons/fan.gif`, `www/icons/fan.gif` and `/local/icons/fan.gif` load the same file. Home Assistant [serves files in www publicly](https://www.home-assistant.io/integrations/http/#hosting-files).
- **[AffaldDK](https://github.com/briis/affalddk)** · With the integration installed, use its image paths directly, e.g. `/affalddk/img/restaffaldmadaffald.svg`.

**Card background** controls the area around the buttons and defaults to the EcoPulse gradient. Buttons and light rows have their own opaque fill in each theme. Under **Button background and opacity**, use 100% to keep the colour independent or lower it to let the card show through. Turn off **Show border** (`show_border: false`) for all buttons, a group or a single button. An individual setting takes precedence over its group. The card outline and shadow have their own switch under **Card background** (`show_card_border: false`).

**Light slider and fade** controls thickness, fill, track and thumb. HomePulse requests a 100 ms fade on lights with [transition support](https://developers.home-assistant.io/docs/core/entity/light/). Set the fade to 0 to leave timing to the integration.

## Example

```yaml
type: custom:homepulse-card
language: en
appearance:
  margin_bottom: 16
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
