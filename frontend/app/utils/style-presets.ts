/**
 * Helper untuk lokalisasi nama dan deskripsi preset gaya visual aset
 */

export function localizedStyleName(presetOrValue: any, t: (key: string, ...args: any[]) => string): string {
  const val = typeof presetOrValue === 'string' ? presetOrValue : presetOrValue?.value
  if (!val) return typeof presetOrValue === 'object' ? presetOrValue?.name || '' : ''
  const key = `settings.styles.items.${val}.name`
  const localized = t(key)
  if (localized && localized !== key) return localized
  return typeof presetOrValue === 'object' ? presetOrValue?.name || val : val
}

export function localizedStyleDesc(presetOrValue: any, t: (key: string, ...args: any[]) => string): string {
  const val = typeof presetOrValue === 'string' ? presetOrValue : presetOrValue?.value
  if (!val) return typeof presetOrValue === 'object' ? presetOrValue?.description || '' : ''
  const key = `settings.styles.items.${val}.description`
  const localized = t(key)
  if (localized && localized !== key) return localized
  return typeof presetOrValue === 'object' ? presetOrValue?.description || '' : ''
}
