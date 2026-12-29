// HWP5 extended controls occupy eight source units, one display unit and
// either two (EQEDIT) or three (GSO) records. Reconcile all three orders.
// No untyped marker, duplicate slot or partially observed LIST is usable.
const positive = (n) => Number.isSafeInteger(n) && n > 0 && n <= 0xffffffff;

function add(line, at, object, node, span, box) {
  if (
    !Number.isSafeInteger(at) ||
    line.row.text[at] !== '\ufffc' ||
    line.slots.has(at) ||
    !positive(node) ||
    !positive(box?.width) ||
    !positive(box.height)
  )
    return false;
  line.slots.set(at, { object, node, span, box });
  return true;
}

function collect(content, host, members) {
  const rows = new Map();
  for (const row of members) {
    if (
      row.section !== host.section ||
      typeof row.text !== 'string' ||
      rows.has(row.paragraph) ||
      row.clipped ||
      row.currentReference?.kind !== 'original' ||
      row.tableCell?.listNode !== host.tableCell.listNode ||
      row.tableCell.tableNode !== host.tableCell.tableNode
    )
      return null;
    const line = { row, slots: new Map(), roots: new Map() };
    rows.set(row.paragraph, line);
    const proofs = row.cellPrintEquations ?? [];
    if (proofs.length !== (row.equations?.length ?? 0)) return null;
    for (const [i, proof] of proofs.entries()) {
      const eq = row.equations[i];
      if (
        proof.tableNode !== row.tableCell.tableNode ||
        proof.listNode !== row.tableCell.listNode ||
        String(proof.paragraphNode) !== row.currentReference.id ||
        proof.node !== eq.node ||
        proof.unit !== eq.unit ||
        !add(line, proof.unit, proof, proof.node - 1, 2, proof)
      )
        return null;
    }
  }
  for (const root of content.hwp5Drawings ?? []) {
    const line = root.section === host.section && rows.get(root.hostParagraph);
    if (!line) continue;
    if (line.roots.has(root.anchorUnit)) return null;
    line.roots.set(root.anchorUnit, root);
  }
  for (const pic of content.pictures ?? []) {
    const line = pic.section === host.section && rows.get(pic.paragraph);
    if (!line) continue;
    if (
      pic.state !== 'located' ||
      pic.geometry?.treatAsCharacter !== true ||
      pic.flow?.textWrap !== 0 ||
      pic.recordNode !== pic.pictureNode + 1 ||
      line.roots.get(pic.anchorUnit)?.source?.kind_id !== 0x24706963 ||
      !add(line, pic.anchorUnit, pic, pic.pictureNode - 1, 3, pic.geometry)
    )
      return null;
  }
  for (const chart of content.hwp5ChartTargets ?? []) {
    const line = chart.section === host.section && rows.get(chart.paragraph);
    if (!line) continue;
    const owner = chart.owner;
    if (
      chart.error_name ||
      chart.frame?.geometry?.treat_as_character !== true ||
      !['spec24', 'observed26'].includes(owner?.ole_layout) ||
      owner.attributes !== 1 ||
      owner.opaque_tail_bytes !== 0 ||
      owner.control_node !== chart.controlNode ||
      owner.component_node !== chart.controlNode + 1 ||
      owner.ole_node !== chart.controlNode + 2 ||
      owner.component_node !== chart.componentNode ||
      owner.ole_node !== chart.oleNode ||
      owner.paragraph !== chart.paragraph ||
      owner.paragraph_node !== chart.physicalParagraphNode ||
      line.roots.get(chart.anchorUnit)?.source?.kind_id !== 0x246f6c65 ||
      !add(line, chart.anchorUnit, chart, chart.controlNode, 3, chart.frame.geometry)
    )
      return null;
  }
  return rows;
}

export function hwp5InlineCellRun(content, host, members, unit = 0) {
  if (
    content?.format !== 'hwp5' ||
    content.hwp5InlineCellFramesAvailable !== true ||
    !host?.tableCell ||
    !members.includes(host) ||
    !Number.isSafeInteger(unit) ||
    unit < 0 ||
    unit > host.text.length
  )
    return null;
  const rows = collect(content, host, members);
  if (!rows) return null;
  const units = new Map(),
    records = new Map();
  let width = 0,
    siblingHeight = 0,
    maxWidth = 0,
    totalHeight = 0;
  let next = host.tableCell.listNode + 1;
  for (const { row, slots, roots } of rows.values()) {
    const offsets = row.sourceOffsets;
    const start = Number(row.currentReference.id);
    if (!positive(start) || String(start) !== row.currentReference.id || start !== next)
      return null;
    let control = start + 3,
      count = 0,
      left = 0,
      w = 0,
      h = 0;
    for (let at = 0; at <= row.text.length; at++) {
      if (at === row.text.length || row.text[at] === '\n') {
        if (row === host && left <= unit && unit <= at) width = w;
        else siblingHeight += h;
        maxWidth = Math.max(maxWidth, w);
        totalHeight += h;
        left = at + 1;
        w = 0;
        h = 0;
        continue;
      }
      if (row.text[at] !== '\ufffc') continue;
      const slot = slots.get(at);
      const source = at + 7 * count;
      const offset = offsets?.[++count];
      if (!slot || slot.node !== control || offset?.at !== at + 1 || offset.source !== source + 8)
        return null;
      const { object, span, box } = slot;
      if (span === 3) {
        const root = roots.get(at);
        const anchor = root?.anchor,
          raw = root?.source;
        if (
          root?.controlNode !== control ||
          root.componentNode !== control + 1 ||
          anchor?.control_node !== control ||
          anchor.component_node !== control + 1 ||
          anchor.paragraph !== row.paragraph ||
          anchor.source_unit !== source ||
          anchor.current_unit !== source ||
          raw?.paragraph_node !== start ||
          raw.control_node !== control ||
          raw.component_node !== control + 1 ||
          raw.width !== box.width ||
          raw.height !== box.height ||
          (object.kind === 'hwp5-chart' &&
            (object.owner.current_unit !== source ||
              object.owner.source_unit !== source ||
              object.physicalParagraphNode !== start))
        )
          return null;
        roots.delete(at);
      }
      control += span;
      units.set(object, source);
      w += box.width;
      if (!Number.isSafeInteger(w)) return null;
      h = Math.max(h, box.height);
    }
    if (
      count !== slots.size ||
      roots.size ||
      (count &&
        (!Array.isArray(offsets) ||
          offsets.length !== count + 1 ||
          offsets[0]?.at !== 0 ||
          offsets[0]?.source !== 0))
    )
      return null;
    records.set(row, control - start - 3);
    next = control;
  }
  if (!units.size || !Number.isSafeInteger(totalHeight)) return null;
  return { units, records, width, siblingHeight, maxWidth, totalHeight };
}
