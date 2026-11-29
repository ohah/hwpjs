export function checkedHyperlinkUrl(value) {
  const match = /^https?:\/\/([^/?#]+)(.*)$/.exec(value);
  if (!match || value.length > 4096) throw Error('InvalidHyperlinkUrl');
  const [, authority, suffix] = match;
  const parts = authority.split(':');
  if (parts.length > 2) throw Error('InvalidHyperlinkUrl');
  const [host, port] = parts;
  const name = host.endsWith('.') ? host.slice(0, -1) : host;
  if (
    name.length > 253 ||
    !name.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
    (port !== undefined && (!/^[0-9]{1,5}$/.test(port) || Number(port) > 65535)) ||
    !/^(?:[A-Za-z0-9._~!$&'()*+,=:@/?#\[\]-]|%[0-9A-Fa-f]{2})*$/.test(suffix) ||
    /[^\x21-\x7e]/.test(value)
  )
    throw Error('InvalidHyperlinkUrl');
  return value;
}
