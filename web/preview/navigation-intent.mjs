/** 플랫폼 키 조합을 표시 이동 의도로 변환한다. 문서 위치는 소유하지 않는다. */
export function navigationIntent(event, platform = '') {
  const { key } = event;
  const horizontal = ['ArrowLeft', 'ArrowRight'].includes(key),
    vertical = ['ArrowUp', 'ArrowDown'].includes(key),
    paging = ['PageUp', 'PageDown'].includes(key);
  if (!horizontal && !vertical && !paging && !['Home', 'End'].includes(key)) return null;
  if (event.getModifierState?.('AltGraph') || (event.altKey && event.ctrlKey)) return null;
  const mac = /mac/i.test(platform);
  if (mac && event.ctrlKey && event.metaKey) return null;
  // Option and Page Up or Down move the caret on a Mac, as the plain keys do here.
  if (event.altKey && (!mac || event.metaKey || ['Home', 'End'].includes(key))) return null;
  const command = Boolean(event.ctrlKey || event.metaKey);
  const edge = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Home'].includes(key) ? 'Home' : 'End';
  const intent = { key, paragraphEdge: false, documentEdge: false, word: false };
  // Hangul's own keys: Control works on a Mac as it does elsewhere.
  if (mac && command && horizontal && !event.ctrlKey) return { ...intent, key: edge };
  if (command && ((mac && !event.ctrlKey) || !vertical) && !horizontal)
    return { ...intent, key: edge, documentEdge: true };
  return {
    ...intent,
    paragraphEdge: vertical && Boolean(command || event.altKey),
    word: horizontal && Boolean(event.ctrlKey || event.altKey),
  };
}

/** 지우기 키가 지우는 단위. Ctrl은 단어고, 맥에서는 Option도 단어, Command는 줄이다. */
export function deletionUnit(event, platform = '') {
  if (!['Backspace', 'Delete'].includes(event.key) || event.getModifierState?.('AltGraph'))
    return null;
  const mac = /mac/i.test(platform);
  const held = ['ctrlKey', 'altKey', 'metaKey'].filter((name) => event[name]);
  if (!held.length) return 'character';
  if (held.length > 1) return null;
  if (held[0] === 'ctrlKey' || (mac && held[0] === 'altKey')) return 'word';
  return mac && held[0] === 'metaKey' ? 'line' : null;
}
