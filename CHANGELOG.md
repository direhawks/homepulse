# HomePulse

## 1.16.0

- Add Compact TRIO with three responsive columns, a separate row for readings and shared DUO appearance controls.

## 1.15.1

- Keep light dimmers following the finger through direction changes and vertical drift on touchscreens. Start scrolling outside the brightness slider. Mouse, keyboard and volume controls retain their existing behaviour.

## 1.15.0

- Adjust the WakePulse alarm icon size, position and colour separately for each clock. Existing clocks keep the responsive yellow icon.

## 1.14.0

- Show a small yellow alarm icon to the right of each clock while WakePulse has an active alarm. Disable it per clock.

## 1.13.0

- Add Open WakePulse to the action picker. Existing navigation paths and hold actions still work.

## 1.12.0

- Add Compact DUO groups with the icon beside the name and status, automatic or fixed columns, and compact button height.
- Centre the entire icon-and-text block in each box, or choose left/right and top/bottom at group or button level. Set a maximum box width, gap, shared background, opacity, radius and optional dividers.
- Keep existing tiles, light rows, sliders, clocks, actions, and state-specific colours and icons unchanged.

## 1.11.1

- Fit automatically sized icon-only tiles to their visible artwork instead of reserving an 80px minimum or a square for wide images. Keep explicit minimum heights, labelled tiles, sliders and touch targets intact.
- Show inherited automatic minimum heights accurately in the editor. Zero group spacing remains zero.

## 1.11.0

- Copy a group or one button between HomePulse cards in the same browser tab. Paste a group intact or append its buttons to an existing group in order.
- Keep the original appearance or follow the destination's style. Both options preserve entities, icons, labels, actions and device settings.
- Review the destination before pasting. Cancel without changing either card, reuse a copy or clear it from the group tree.

## 1.10.0

- Choose a vertical volume slider with the speaker above the track and the percentage below. Slide up to increase volume. The existing limit, colours and thresholds apply in both directions.
- Show Home Assistant’s media control and playlist buttons next to a full-height slider in one Masonry card. Narrow shortcut buttons can use icons alone. Existing horizontal sliders keep their layout.
- Set direction, width and icon visibility across a card, a group or a single speaker in the Danish and English editors.

## 1.9.2

- Check for private files and generated output in CI.

## 1.9.1

- Choose a separate icon or image for an active theme and Original in the Theme selector’s States panel. Custom indicators stay visible with theme icon packs and hidden status text. Each state can be reset independently.

## 1.9.0

- Set a background colour and opacity for individual states and numeric thresholds. Apply the rule to the entire card's buttons, one group or a single button.
- Highlight active buttons while preserving multicolour images and animation. State backgrounds can appear on otherwise transparent buttons. The previous background returns automatically when the state changes.

## 1.8.0

- Show On/Off (Til/Fra) under the Theme selector, independently of any HACS update entity. Original is Off. Other profiles are On.
- Toggle the status in the editor. Keep tap for the selector and hold for calibration.
- Update ThemePulse to 1.3.0 and reload the dashboard to restore the active profile on startup.

## 1.7.0

- Add a **Theme selector** button to an existing group. Tap to open ThemePulse or hold for calibration. No entity or separate floating control is required.
- Assign **Open ThemePulse** and **Calibrate dashboard** to custom gestures on other buttons.
- Install ThemePulse 1.2.0 or newer in HACS to use these optional actions. Reload the dashboard after updating both cards.

## 1.6.0

- Add a **Clock** without a sensor. Pick a primary time zone and up to three extra locations, six clock faces, 12 or 24 hours, optional seconds, and a Danish or English date. Set colours and sizes separately for each line type.
- Adjust each inner card margin from 0 to 64 px with a slider, number input and reset. Existing inner spacing and outer margins are preserved.
- Turn off **Show border** for all buttons, a group or a single item, including lights, speakers and clocks. The card outline and shadow have a separate switch under **Card background**. Keyboard focus stays visible.

## 1.5.1

- Set the top, right, bottom and left margins around the card with sliders, number fields and individual resets. Each side defaults to 0 px and supports up to 64 px. Masonry accounts for the extra space.
- Adjust button margins with sliders for the whole card, a group or an individual button. Existing button margins and inner card spacing are preserved.

## 1.5.0

- Choose **Open in popup** for a tap, hold, double tap or icon tap. Open a local Home Assistant page above the current dashboard on the device you use. Set the title, width and height in the editor. No extra card or integration is required.
- Hide button names for the whole card, a group or a single button. Names remain available in the editor and to screen readers.

## 1.4.0

- Add a **Volume** button for media players. Drag to adjust the volume live, including down to zero. The slider follows external changes and restores the last confirmed level if a command fails.
- Choose the maximum volume, width, thickness, corners, colours and status details for the card, group or button. Use **States and thresholds** to change the fill or icon based on playback state or volume percentage.
- Set card width as a percentage of the available column. Auto and pixel widths still work.

## 1.3.7

- The editor opens with all groups collapsed, including groups with hidden headings. The folder you select stays open while you edit. Dashboard groups and saved settings are unchanged.

## 1.3.6

- Choose **Secondary 1** or **Secondary 2** in **States and thresholds** to colour each reading by its own Home Assistant state or numeric value. The highest matching minimum includes the boundary.
- Set rules for the card, a group or a single button. Use ↺ to restore the inherited colour. Existing base colours apply when no rule matches.
- The colours also follow power readings, printer stages and inline player counts. Primary labels, icons and actions stay independent.

## 1.3.5

- Set **Status visibility** for the whole card, a group or a single button. Control the primary status and each secondary reading independently. Existing button choices take priority. Use ↺ to follow the parent setting again.
- Pick a separate colour for each secondary entity in **Base colours**. The colours follow their readings when another value is hidden, including power, player counts and printer countdowns.
- In YAML, set `show_primary`, `show_secondary` and `show_secondary2` on the card, group or button. Use `secondary_entity_color` and `secondary2_entity_color` under `style`.

## 1.3.4

- Hide a button's primary status in **Name and entity**. Keep the name and icon visible while hiding text such as Active on a camera or Off on a 3D printer.
- Show or hide each secondary reading separately in **Secondary entities**, including power, player count, printer stage and time remaining. Existing dashboards keep their current layout.
- Use `show_primary: false`, `show_secondary: false` or `show_secondary2: false` on individual items in YAML. Hidden values still control icons, colours, actions and sliders.

## 1.3.3

- Use AffaldDK icons directly on buttons, light rows, states and thresholds. With AffaldDK installed in Home Assistant, enter a path such as `/affalddk/img/restaffaldmadaffald.svg` in the editor or YAML. Previously saved paths work after updating.
- Paste file paths such as `/config/www/icons/fan.gif` or `www/icons/fan.gif` directly. HomePulse loads the image from `/local/icons/fan.gif` and preserves the path you entered.

## 1.3.2

- Changing the card colour or opacity now leaves buttons and light rows unchanged by default. Both themes use opaque button backgrounds. Explicit button opacity below 100% still lets the card show through.
- Set button names and secondary text up to 160 px and icons up to 512 px across card defaults, groups and individual buttons. Icons scale down when space is limited.
- Use animated GIFs and self-contained SVGs for button icons, states and thresholds. PNG, JPEG and WebP uploads now retain more detail when a larger icon size is set before upload.
- Keep the selected number of columns across Masonry widths, including camera buttons, light rows and half-width groups. Changing text size, icons or margins preserves the grid.
- Enter more than eight columns in the editor or YAML. Numeric `columns` settings now specify a fixed count. Select **Auto** or clear the field for a responsive layout.
- Keep partially filled rows aligned. On very narrow cards, a dense group can scroll horizontally if its text cannot fit.
- Remove a button or group directly from the bottom of its menu. Both the new shortcut and the original move and copy panel ask for confirmation by name.
- Find **+ Group** and **Add button** more easily in the group tree with matching blue buttons in both themes.

## 1.3.1

- Set custom display text for each state and threshold without changing the Home Assistant state or actions. Include `{value}` to show the original reading alongside your text.
- Choose a different icon for each state or numeric threshold. Use the icon palette, enter a Home Assistant icon name or a local path, or upload a PNG, JPEG or WebP image.
- Override icons, text colours and icon tints independently for all buttons, a group or a single button. Icons follow live brightness changes and revert to the regular button icon when no rule applies.
- Match EcoPulse's translucent statistics panels, borders and secondary text on buttons and light rows in both themes.
- Choose a background colour directly with the picker or a HEX value. Adjust opacity separately and reset just the background on the card, all buttons, a group or a single button.
- Remove the blue ring on clicks, taps and light slider drags. Keyboard navigation keeps a visible focus indicator.

## 1.3.0

- Browse buttons in the new group tree. Edit groups separately, with card-wide defaults at the top. Existing YAML remains compatible.
- Keep the EcoPulse gradient or choose a solid card background. Adjust opacity independently of buttons and labels.
- Set background colour and opacity for every button type and light row. Each field inherits separately across the card, group and button.
- Choose independent colours for status text and icons using suggested states, custom values and numeric thresholds. Apply them to one button, a group or the whole card.
- Match the combined alarm state and game server phases regardless of language or player count.
- Adjust light slider thickness, fill, track and thumb without changing the touch target.
- Request a 100 ms fade between brightness updates on lights that report transition support. Choose 0–500 ms in the visual editor. The existing update rate and final brightness handling are preserved.

## 1.2.0

- Rename existing groups and show or hide their names in the Group tab. Group headings now show only the name and collapse arrow.
- Choose Selected group under Style to set defaults for its buttons. A button can still override any individual field.
- Set the gap between groups on the Card tab or override the distance to the next group on the Group tab. The same setting works side by side and when stacked.
- Refresh the README with a fictional greenhouse and simulated sensors.

## 1.1.0

- Set typography, colours, icon size, margins and spacing for all buttons. Override individual fields on a button and reset each one independently.
- Show or hide group names globally or for a single group. Hiding a collapsed group name reveals its buttons.
- Set independent top, right, bottom and left margins inside the card. All four default to zero.
- Hide the previous Home and Hjem starter headings on existing dashboards. Custom headings are preserved.
- Send brightness changes while dragging. Rapid movements are combined and the final value takes priority on release.

## 1.0.0

- Organise lights, devices and status buttons into collapsible groups in Home Assistant.
- Edit the name, up to two secondary readings, icon, typography, colours and spacing of individual controls.
- Set tap, icon tap, hold and double-tap actions, including confirmation prompts.
- Use automatic Masonry width or choose a width and height in pixels.
- Switch between Danish and English, dark, light and automatic themes.

Install the attached homepulse-card.js as a dashboard resource or use HACS.
