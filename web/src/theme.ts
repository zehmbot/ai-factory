/** Light or dark. The script in index.html applies the choice before anything is drawn. */

const page = () => document.documentElement.classList;

export const isDark = () => page().contains('dark');

export function setDark(dark: boolean) {
  page().toggle('dark', dark);
  localStorage.setItem('theme', dark ? 'dark' : 'light');
}
