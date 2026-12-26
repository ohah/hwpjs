/** 날짜/시간 코드가 쓰는 기호로 적은 모양이다. 문자열로 넣을 때도 같은 모양을 쓴다. */
export const DATE_FORMATS = [
  'YYYY년 M월 D일 E요일',
  'YYYY년 M월 D일',
  'YYYY. M. D.',
  'YYYY-MM-DD',
  'YYYY/MM/DD',
  'M월 D일 (E)',
  'YYYY년 M월 D일 a k시 m분',
  'YYYY-MM-DD hh:mm:ss',
  'a k시 m분 s초',
  'a k:mm',
  'hh:mm:ss',
  'MMMM D, YYYY',
  'D MMM YYYY',
] as const;
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function dateText(format: string, date: Date): string {
  const digits = (value: number, length: number) => String(value).padStart(length, '0');
  const hour = date.getHours();
  return format.replace(/Y+|M+|D+|h+|k+|m+|s+|E|a/g, (sign) => {
    const { length } = sign;
    switch (sign[0]) {
      case 'Y':
        return digits(date.getFullYear(), 4).slice(length > 2 ? 0 : -2);
      case 'M':
        return length > 3
          ? months[date.getMonth()]!
          : length === 3
            ? months[date.getMonth()]!.slice(0, 3)
            : digits(date.getMonth() + 1, length);
      case 'D':
        return digits(date.getDate(), length);
      case 'h':
        return digits(hour, length);
      case 'k':
        return digits(hour % 12 || 12, length);
      case 'm':
        return digits(date.getMinutes(), length);
      case 's':
        return digits(date.getSeconds(), length);
      case 'E':
        return '일월화수목금토'[date.getDay()]!;
      default:
        return hour < 12 ? '오전' : '오후';
    }
  });
}
