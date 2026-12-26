// Presentation only: keep the stored X text and its original permalink intact.
const URL = /(?:https?:\/\/|www\.)[^\s<>"'，。！？；：、（）【】《》\p{Script=Han}]+/giu

export function noteDisplayText(text) {
  if (typeof text !== 'string') return ''
  let found = false
  const cleaned = text.replace(URL, match => {
    found = true
    // Preserve ordinary sentence punctuation outside the URL.
    return match.match(/[.,!?;:]+$/)?.[0] || ''
  })
  if (!found) return text
  return cleaned.split('\n').map(line => line.replace(/[ \t]+$/g, '').replace(/[ \t]+(?=[，。！？；：、])/g, '')).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim()
}
