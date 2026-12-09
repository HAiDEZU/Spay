import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { currentTheme, toggleTheme, type ColorTheme } from '../lib/theme'

export function ThemeToggle() {
  const [theme, setTheme] = useState<ColorTheme>(() => currentTheme())

  useEffect(() => {
    const handleThemeChange = (event: Event) => setTheme((event as CustomEvent<ColorTheme>).detail)
    window.addEventListener('spay-theme-change', handleThemeChange)
    return () => window.removeEventListener('spay-theme-change', handleThemeChange)
  }, [])

  const nextTheme = theme === 'dark' ? 'light' : 'dark'

  return (
    <button
      className="icon-button border border-slate-200 bg-white shadow-sm dark:border-[#343a40] dark:bg-[#202428]"
      onClick={() => setTheme(toggleTheme())}
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
    >
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}
