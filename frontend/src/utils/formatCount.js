export function formatCount(value, language) {
  return Number(value || 0).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')
}
