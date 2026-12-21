// Format the server's exact decimal string without conversion or rounding.
const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';
const isWord = (char: string | undefined) => isDigit(char) || (char !== undefined && /^\w$/.test(char));
// Linear-time equivalent of replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f'): a separator precedes a digit when
// the previous character is a word character and the digit run starting there has a length multiple of 3.
function groupThousands(text: string): string {
  const ahead: number[] = new Array<number>(text.length + 1).fill(0);
  for (let index = text.length - 1; index >= 0; index--) ahead[index] = isDigit(text[index]) ? ahead[index + 1]! + 1 : 0;
  let result = '';
  for (let index = 0; index < text.length; index++) {
    const run = ahead[index]!;
    if (index > 0 && run >= 3 && run % 3 === 0 && isWord(text[index - 1])) result += '\u202f';
    result += text[index];
  }
  return result;
}
export function formatMAD(value: string): string {
  const [whole, fraction = '00'] = value.split('.');
  return groupThousands(whole!) + ',' + fraction + ' MAD';
}
export function catalogueColumns(width: number, fontScale: number): number {
  if (fontScale >= 1.5 || width < 350) return 1;
  return width >= 700 ? 3 : 2;
}
