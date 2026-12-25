import { useGlobal } from '@/lib/global'

export default function DarkModeToggle() {
  const { appearancePreference, cycleAppearance } = useGlobal()
  const modes = {
    system: { label: '跟随系统', icon: 'fas fa-desktop', next: '亮色' },
    light: { label: '亮色', icon: 'fas fa-sun', next: '暗色' },
    dark: { label: '暗色', icon: 'fas fa-moon', next: '跟随系统' }
  }
  const mode = modes[appearancePreference] || modes.system
  const label = `当前：${mode.label}；点击切换至${mode.next}`

  return (
    <button
      type='button'
      onClick={cycleAppearance}
      className='w-8 h-8 flex items-center justify-center border-2 border-[#0284c7] rounded-sm font-black text-sm transition-all cursor-pointer select-none shadow-[2px_2px_0px_0px_#0284c7] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none bg-[#ffffff] dark:bg-slate-700 text-[#0284c7] hover:bg-[#fde68a]'
      title={label}
      aria-label={label}
    >
      <i className={mode.icon} aria-hidden='true' />
    </button>
  )
}
