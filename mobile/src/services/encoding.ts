export function utf8Size(value: string) {
  let result = 0;
  for (const character of value) { const point = character.codePointAt(0)!; result += point <= 127 ? 1 : point <= 2047 ? 2 : point <= 65535 ? 3 : 4; }
  return result;
}
