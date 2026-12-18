// App theme: 'auto' follows the phone/computer setting; 'light' or 'dark' overrides it.
// The choice is applied as <html data-theme="…">; styles.css reads it. index.html applies
// the saved choice before the app loads so the page does not flash the wrong theme.

export type ThemeChoice = 'auto' | 'light' | 'dark';

const KEY = 'et.theme';

export function getTheme(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'auto';
}

export function setTheme(choice: ThemeChoice): void {
  if (choice === 'auto') {
    localStorage.removeItem(KEY);
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem(KEY, choice);
    document.documentElement.dataset.theme = choice;
  }
}
