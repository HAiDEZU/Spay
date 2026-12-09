export type ColorTheme = 'light' | 'dark'

const THEME_STORAGE_KEY = 'spay-tracker:color-theme'

const systemTheme = (): ColorTheme => window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

export const currentTheme = (): ColorTheme => document.documentElement.classList.contains('dark') ? 'dark' : 'light'

export const applyTheme = (theme: ColorTheme, persist = false) => {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.style.colorScheme = theme
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121416' : '#f5f6f5')
  if (persist) localStorage.setItem(THEME_STORAGE_KEY, theme)
  window.dispatchEvent(new CustomEvent<ColorTheme>('spay-theme-change', { detail: theme }))
}

export const initializeTheme = () => {
  const saved = localStorage.getItem(THEME_STORAGE_KEY)
  applyTheme(saved === 'light' || saved === 'dark' ? saved : systemTheme())
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  media.addEventListener('change', (event) => {
    if (!localStorage.getItem(THEME_STORAGE_KEY)) applyTheme(event.matches ? 'dark' : 'light')
  })
}

export const toggleTheme = () => {
  const next: ColorTheme = currentTheme() === 'dark' ? 'light' : 'dark'
  applyTheme(next, true)
  return next
}
