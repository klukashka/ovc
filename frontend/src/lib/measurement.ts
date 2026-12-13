export function validMeasurement(raw: string, index: number): boolean {
  const value = raw.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
  if (value.length > 64 || !/^[+-]?[0-9]+([.,][0-9]+)?$/.test(value)) return false;
  return index === 0 || !value.startsWith('-') || !/[1-9]/.test(value);
}
