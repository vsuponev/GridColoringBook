import { useTheme } from '~/hooks/useTheme';
import './ThemeToggle.css';

export function ThemeToggle() {
  const [theme, setTheme] = useTheme();
  // Always cycle between explicit light and dark (skip "system" as the
  // user-facing third state to keep the toggle binary). System default
  // applies when neither has ever been touched.
  const next = theme === 'dark' ? 'light' : 'dark';
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => setTheme(next)}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light' : 'Dark'}
    >
      <span className="theme-icon" aria-hidden>
        {isDark ? '☀' : '☾'}
      </span>
    </button>
  );
}
