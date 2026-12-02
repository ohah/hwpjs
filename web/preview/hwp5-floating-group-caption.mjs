export function isHwp5FloatingGroupCaption(content, row) {
  const source = row.source;
  return (
    content.format === 'hwp5' &&
    source?.group_context === null &&
    source.geometry?.treat_as_character === false &&
    [0, 1, 3].includes(source.flow?.text_wrap) &&
    source.has_caption === true &&
    source.caption != null
  );
}
