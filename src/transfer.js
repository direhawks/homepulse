// Saved parents contain only button defaults. Keeping the two layers separate
// preserves the precedence of state rules, thresholds and ordinary colours.
function hpStyleOwners(config, group, item) {
  if (!group) return [config];
  const parents = item?.style_parents;
  if (Array.isArray(parents) && parents.length === 2 && parents.every(hpTransferObject)) {
    return [parents[0], parents[1], item];
  }
  const saved = group.style_parents;
  const card = Array.isArray(saved) && saved.length === 1 && hpTransferObject(saved[0]) ? saved[0] : config;
  return item ? [card, group, item] : [card, group];
}

function hpTransferObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hpButtonDefaults(owner) {
  const defaults = hpVisibility(owner);
  if (hpTransferObject(owner.style) && Object.keys(owner.style).length) defaults.style = owner.style;
  return defaults;
}

function hpCopySelection(config, groupIndex, itemIndex = null) {
  const group = config?.groups?.[groupIndex];
  if (!Number.isInteger(groupIndex) || !Array.isArray(group?.items)) return null;
  const single = itemIndex !== null;
  if (single && !Number.isInteger(itemIndex)) return null;
  const items = single ? [group.items[itemIndex]] : group.items;
  if (!items.every(hpTransferObject)) return null;
  const card = hpButtonDefaults(config);
  if (!single) {
    if (config.show_group_titles === false) card.show_group_titles = false;
    if (hpNumber(config.group_gap) !== null) card.group_gap = config.group_gap;
  }
  // Never retain other groups, sibling buttons or a reference to the editor.
  return structuredClone({kind:single ? 'item' : 'group', card, group:{...group,items}});
}

function hpKeepParents(target, source, destination) {
  const parents = source.map(hpButtonDefaults);
  // A normal same-card duplicate should still follow shared settings.
  if (JSON.stringify(parents) === JSON.stringify(destination.map(hpButtonDefaults))) {
    delete target.style_parents;
  } else target.style_parents = structuredClone(parents);
}

// Labels and image choices describe what a button means. Only the colours
// should change when choosing the destination's appearance.
function hpContentRules(owners, style) {
  for (const [list, key] of [['state_colors','state'], ['thresholds','min']]) {
    const numeric = key === 'min';
    const keys = new Map();
    for (const owner of owners) {
      const rules = owner.style?.[list];
      if (!Array.isArray(rules)) continue;
      for (const rule of rules) {
        if (!rule?.label && !rule?.icon_source) continue;
        const id = numeric ? hpNumber(rule.min) : hpStateKey(rule.state) || null;
        if (id !== null) keys.set(id, rule[key]);
      }
    }
    let previous = {};
    for (const id of numeric ? [...keys.keys()].sort((a,b)=>a-b) : keys.keys()) {
      const resolved = {};
      for (const owner of owners) {
        if (owner.style) hpApplyRules(resolved, owner.style, numeric ? '' : id, numeric ? id : null);
      }
      const rule = {[key]:keys.get(id)};
      for (const channel of ['label','icon_source']) {
        if (resolved[channel] && (!numeric || resolved[channel] !== previous[channel])) rule[channel] = resolved[channel];
      }
      if (rule.label || rule.icon_source) (style[list] ??= []).push(rule);
      previous = resolved;
    }
  }
}

function hpInheritAppearance(target, owners) {
  const style = {};
  const items = Array.isArray(target.items) ? target.items : [target];
  if (items.some(item=>item.kind !== 'clock')) hpContentRules(owners, style);
  for (const [kind,key] of [['volume','volume_max'], ['light','transition_ms']]) {
    if (!items.some(item=>item.kind === kind)) continue;
    for (const owner of owners) {
      if (hpNumber(owner.style?.[key]) !== null) style[key] = owner.style[key];
    }
  }
  delete target.style_parents;
  for (const field of hpVisibilityKeys) delete target[field];
  if (Object.keys(style).length) target.style = style;
  else delete target.style;
  if (target.kind === 'clock' && hpTransferObject(target.clock)) {
    for (const field of hpClockStyleKeys) delete target.clock[field];
    if (!Object.keys(target.clock).length) delete target.clock;
  }
}

function hpPasteSelection(config, clip, groupIndex = null, keepStyle = true) {
  if (!Array.isArray(config?.groups) || !hpTransferObject(clip?.card) ||
      !['group','item'].includes(clip.kind) || !Array.isArray(clip.group?.items) ||
      !clip.group.items.every(hpTransferObject)) return false;
  const newGroup = groupIndex === null;
  const destination = config.groups[groupIndex];
  if (newGroup && clip.kind !== 'group') return false;
  if (clip.kind === 'item' && clip.group.items.length !== 1) return false;
  if (!newGroup && (!Number.isInteger(groupIndex) || !Array.isArray(destination?.items) || !clip.group.items.length)) return false;

  const {card,group} = structuredClone(clip);
  const source = hpStyleOwners(card, group);
  if (keepStyle && newGroup) {
    hpKeepParents(group, [source[0]], [config]);
    if (group.show_title == null && (card.show_group_titles !== false) !== (config.show_group_titles !== false)) {
      group.show_title = card.show_group_titles !== false;
    }
    if (group.gap_after == null && card.group_gap != null && card.group_gap !== config.group_gap) {
      group.gap_after = card.group_gap;
    }
  } else {
    for (const item of group.items) {
      const owners = hpStyleOwners(card, group, item);
      if (keepStyle) {
        hpKeepParents(item, owners.slice(0,-1), hpStyleOwners(config,destination));
      } else {
        const player = item.kind === 'volume' && item.show_media_player === true &&
          owners.findLast(owner => owner.style?.volume_orientation)?.style.volume_orientation === 'vertical';
        hpInheritAppearance(item, newGroup && !item.style_parents ? [item] : owners);
        if (player) (item.style ??= {}).volume_orientation = 'vertical';
      }
    }
    if (newGroup) hpInheritAppearance(group, source);
  }
  // Only the destination list changes, and only after preparing the entire copy.
  if (newGroup) config.groups.push(group);
  else destination.items.push(...group.items);
  return true;
}
