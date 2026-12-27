// Runs in an isolated world on the Spotify page opened for this search.
// Keep helpers local because Chrome serializes this function for injection.
async function readSpotify(kind, expectedPath, offset = 0) {
  const clean = s => (s || '').replace(/\s+/g, ' ').trim()
  const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'
  const cards = '[data-encore-id="card"],[data-testid^="search-category-card-"],[data-testid="card-container"],article,li'
  // Spotify may render the infinity icon as text or an SVG, and the dot
  // and words may be separate inline elements. Never accept an icon alone.
  const unlimited = /^(?:[∞♾•·]\uFE0F?\s*)*(?:included (?:in|with) (?:the )?)?unlimited listening(?: library)?(?: with premium)?[.!]?$/i
  const inlineBadge = /\s*(?:∞|♾\uFE0F?)?\s*[•·]\s*unlimited listening\s*$/i
  function badge(root, detail = false) {
    const excluded = 'h1,h2,h3,a,nav,[data-testid*="description"],[data-testid*="synopsis"]'
    const related = cards + ',[role="list"],[role="group"],[role="region"],section[aria-label]'
    const heading = root.querySelector('h1')
    // Avoid matching the book title, description, chapter list or recommendations.
    for (const el of root.querySelectorAll('span,div,p,button,small,strong,[aria-label],[title],svg title')) {
      const labels = [el.getAttribute('aria-label'),el.getAttribute('title')]
      // innerText retains visible text across nested markup but excludes
      // hidden variants. Don't read large sections as one badge.
      if (el.childElementCount <= 6 && !el.querySelector('a,h1,h2,h3')) {
        labels.push(el.innerText)
      }
      if (!labels.some(l => unlimited.test(clean(l))) &&
          (detail || !inlineBadge.test(clean(el.innerText)) || el.querySelector('a,h1,h2,h3'))) continue
      if (el.closest(excluded)) continue
      const area = el.closest(related)
      if (detail && area && root.contains(area) && !area.contains(heading)) continue
      if (visible(el.tagName === 'title' ? el.parentElement : el)) return true
    }
    return false
  }
  function collect(root) {
    const entries = new Map()
    for (const link of root.querySelectorAll('a[href]')) {
      const match = link.pathname.match(/^\/(?:intl-[^/]+\/)?(genre|audiobook|show)\/([a-zA-Z0-9]+)\/?$/)
      if (!match || link.origin !== location.origin || !visible(link)) continue
      const [,type,id] = match
      if ((kind === 'genres') !== (type === 'genre')) continue
      const title = clean(link.innerText || link.getAttribute('aria-label'))
      if (!title || entries.has(id)) continue
      const url = location.origin + '/' + type + '/' + id
      if (kind === 'genres') {
        entries.set(id, {title,url})
        continue
      }
      const card = link.closest(cards) || link.parentElement
      if (card.querySelector('a[href*="/show/"],a[href*="/audiobook/"]')?.pathname !== link.pathname) continue
      const lines = card.innerText.split('\n').map(clean).filter(Boolean)
      if (lines.some(l => /^(?:podcast|episode|show)(?:$|\s*[•·])/i.test(l))) continue
      const byline = lines.filter(l => l !== title && !unlimited.test(l) && !/^(?:included|premium|unlocked|\$)/i.test(l))
        .map(l => l.replace(inlineBadge,'').replace(/^[∞♾•·\s\uFE0F]+$/u,''))
        .map(l => l.replace(/^audiobook(?:\s*[•·-]\s*|$)/i,'').replace(/^by /i,'')).find(Boolean)
      // Genre cards also use /show/ and can omit the word "Audiobook".
      entries.set(id, {title,author:byline || '',url,confirmed:badge(card)})
    }
    return [...entries.values()]
  }
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
  const start = Date.now()
  let firstContent = 0
  const seen = new Map()
  let scrolls = 0
  while (Date.now() - start < 14000) {
    if (location.pathname.replace(/^\/intl-[^/]+/,'').replace(/\/$/,'') !== expectedPath) return {error:'redirect'}
    const root = document.querySelector('main,[role=main]')
    if (root) {
      if (kind === 'detail') {
        const heading = root.querySelector('h1')
        const book = /\baudiobook\b/i.test(root.getAttribute('aria-label') || '') ||
          /\baudiobook\b/i.test(root.innerText.slice(0,140)) || root.querySelector('[aria-label*="audiobook cover" i]')
        if (heading && book) {
          firstContent ||= Date.now()
          if (badge(root,true)) return {confirmed:true}
          if (Date.now()-firstContent >= 1800) return {confirmed:false}
        } else if (heading && /\bpodcast\b/i.test(root.innerText.slice(0,120))) return {confirmed:false}
      } else {
        const items = collect(root)
        for (const item of items) seen.set(item.url,item)
        if (items.length) {
          firstContent ||= Date.now()
          if (Date.now()-firstContent >= 1200) {
            if (kind !== 'genres' && offset && seen.size <= offset && scrolls++ < 5) {
              const last = [...root.querySelectorAll('a[href*="/show/"],a[href*="/audiobook/"]')].pop()
              last?.scrollIntoView({block:'end'})
              await wait(1000)
              continue
            }
            const items = [...seen.values()]
            if (kind !== 'genres' && !items.some(book => book.confirmed)) {
              const buttons = [...document.querySelectorAll('button,a')].filter(el =>
                !root.contains(el) && visible(el)).map(el => clean(el.innerText).toLowerCase())
              if (buttons.includes('log in') && buttons.includes('sign up')) return {error:'signed-out'}
            }
            return {items}
          }
        }
        if (/no results found|couldn.t find any results/i.test(root.innerText)) return {items:[]}
      }
      if (/something went wrong|too many requests/i.test(root.innerText.slice(0,120))) return {error:'unavailable'}
    }
    await wait(250)
  }
  return {error:'timeout'}
}
