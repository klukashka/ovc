export const searchDelayMilliseconds = 300;

export function groupNameMatches(name: string, search: string): boolean {
  return name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
}
