/** 플랫폼 키 조합을 표시 이동 의도로 변환한다. 문서 위치는 소유하지 않는다. */
export function navigationIntent(event, platform = '') {
  const { key } = event;
  const horizontal = ['ArrowLeft', 'ArrowRight'].includes(key),
    vertical = ['ArrowUp', 'ArrowDown'].includes(key),
    paging = ['PageUp', 'PageDown'].includes(key);
  if (!horizontal && !vertical && !paging && !['Home', 'End'].includes(key)) return null;
  if (event.getModifierState?.('AltGraph') || (event.altKey && event.ctrlKey)) return null;
  const mac = /mac/i.test(platform);
  if (mac && event.ctrlKey) return null;
  if (event.altKey && !(mac && (horizontal || vertical) && !event.metaKey)) return null;
  const command = Boolean(event.ctrlKey || event.metaKey);
  const edge = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Home'].includes(key) ? 'Home' : 'End';
  const intent = { key, paragraphEdge: false, documentEdge: false, word: false };
  if (mac && command && horizontal) return { ...intent, key: edge };
  if (command && (mac || !vertical) && !horizontal)
    return { ...intent, key: edge, documentEdge: true };
  return {
    ...intent,
    paragraphEdge: vertical && Boolean(command || event.altKey),
    word: horizontal && Boolean(event.ctrlKey || event.altKey),
  };
}

/** 지우기 키가 지우는 단위. 맥은 Option이 단어, Command가 줄이고 그 밖은 Ctrl이 단어다. */
export function deletionUnit(event, platform = '') {
  if (!['Backspace', 'Delete'].includes(event.key) || event.getModifierState?.('AltGraph'))
    return null;
  const mac = /mac/i.test(platform);
  const held = ['ctrlKey', 'altKey', 'metaKey'].filter((name) => event[name]);
  if (!held.length) return 'character';
  if (held.length > 1) return null;
  if (held[0] === (mac ? 'altKey' : 'ctrlKey')) return 'word';
  return mac && held[0] === 'metaKey' ? 'line' : null;
}
