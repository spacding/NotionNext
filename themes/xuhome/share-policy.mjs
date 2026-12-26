// Keep native sharing user-initiated; use clipboard/manual copy on unsupported browsers.
export async function copyPageLink(browser, url) {
  try {
    if (typeof browser.clipboard?.writeText === 'function') {
      await browser.clipboard.writeText(url)
      return 'copied'
    }
  } catch {
    // Clipboard permission may be unavailable in some browsers.
  }
  return 'manual'
}

export async function sharePage(browser, { title, url }) {
  if (typeof browser.share === 'function') {
    try {
      await browser.share({ title, url })
      return 'shared'
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled'
    }
  }
  return copyPageLink(browser, url)
}
