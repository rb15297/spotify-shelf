const $ = selector => document.querySelector(selector)
const form = $('form')
const term = $('#term')
const statusLine = $('#status')
const player = 'https://open.spotify.com'
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/['’\.]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const matches = (value,query) => (' ' + normalize(value) + ' ').includes(' ' + normalize(query) + ' ')
let current

form.addEventListener('change', event => {
  if (event.target.name !== 'mode') return
  const genre = form.elements.mode.value === 'genre'
  term.placeholder = genre ? 'Try Fantasy' : 'Try Jane Austen'
  term.setAttribute('aria-label', genre ? 'Genre' : 'Author')
  $('#tip').textContent = genre
    ? 'Shelf looks for a Spotify genre collection, then falls back to an audiobook keyword search.'
    : 'Shelf matches the author and the Unlimited listening tag on the same Spotify card.'
  term.select()
  term.focus()
})

function stop(search) {
  if (!search) return
  search.controller.abort()
  $('#more').hidden = $('#stop').hidden = true
  statusLine.textContent = 'Search stopped.'
}
$('#stop').onclick = () => stop(current)
window.addEventListener('pagehide', () => stop(current))

// Read an already-open author search without scrolling or closing it.
// Only result lists may be loaded automatically, never a book URL.
async function lookup(search, url, kind, offset = 0) {
  const {signal} = search.controller
  signal.throwIfAborted()
  const target = new URL(url)
  if (target.origin !== player || !/^\/(search\/[^/]+\/(audiobooks|genres)|genre\/[a-zA-Z0-9]+)$/.test(target.pathname)) {
    throw new Error('Expected a Spotify results page')
  }
  let existing
  if (kind === 'authors' && !offset) {
    const tabs = await chrome.tabs.query({url:player+'/search/*/audiobooks*',currentWindow:true})
    existing = tabs.find(tab => tab.status === 'complete' && tab.url?.split(/[?#]/)[0] === url)
    signal.throwIfAborted()
  }
  const {id} = existing || await chrome.tabs.create({url,active:false})
  let closed = false
  const close = () => {
    if (existing || closed) return
    closed = true
    chrome.tabs.remove(id).catch(()=>{})
  }
  signal.addEventListener('abort',close,{once:true})
  try {
    signal.throwIfAborted()
    const deadline = Date.now() + 22000
    while (Date.now() < deadline) {
      const tab = await chrome.tabs.get(id)
      if (tab.status === 'complete' && tab.url?.startsWith(player+'/')) {
        signal.throwIfAborted()
        const [{result}] = await chrome.scripting.executeScript({
          target:{tabId:id},func:readSpotify,args:[kind,target.pathname,offset]
        })
        return result || {error:'unavailable'}
      }
      await new Promise(resolve => setTimeout(resolve,250))
      signal.throwIfAborted()
    }
    return {error:'timeout'}
  } finally {
    signal.removeEventListener('abort',close)
    close()
  }
}

function show(book) {
  const row = document.createElement('article')
  const content = document.createElement('div')
  const link = document.createElement('a')
  link.textContent = book.title + ' ↗'
  link.href = book.url
  link.target = '_blank'
  link.rel = 'noopener'
  const author = document.createElement('p')
  author.textContent = book.author
  const access = document.createElement('small')
  access.textContent = '✓ Unlimited listening'
  content.append(link,author,access)
  row.append(content)
  $('#results').append(row)
}

async function findSource(s) {
  const base = player + '/search/' + encodeURIComponent(s.query)
  if (s.mode === 'author') return {url:base+'/audiobooks',kind:'authors'}
  statusLine.textContent = 'Looking for a Spotify genre collection…'
  const genres = await lookup(s,base+'/genres','genres')
  const genre = genres.items?.find(item => normalize(item.title.replace(/\baudiobooks?\b/ig,'')) === normalize(s.query))
  if (genre) {
    const result = await lookup(s,genre.url,'collection')
    if (result.error === 'signed-out') throw new Error(result.error)
    if (result.items?.length) return {url:genre.url,kind:'collection',result}
  }
  return {url:base+'/audiobooks',kind:'keywords'}
}

async function batch(s) {
  const {signal} = s.controller
  $('#more').hidden = true
  $('#stop').hidden = false
  try {
    if (!s.source) s.source = await findSource(s)
    signal.throwIfAborted()
    const source = s.source
    const prefix = source.kind === 'keywords' ? 'Using Spotify keyword results. ' : ''
    statusLine.textContent = prefix + 'Reading Spotify’s result cards…'
    const result = source.result || await lookup(s,source.url,source.kind,s.seen.size)
    signal.throwIfAborted()
    delete source.result
    if (result.error) throw new Error(result.error)
    const before = s.seen.size
    for (const book of result.items) {
      s.seen.add(book.url)
      if (s.mode === 'author' && !matches(book.author,s.query)) continue
      s.matched.add(book.url)
      if (!book.confirmed || s.shown.has(book.url)) continue
      s.shown.add(book.url)
      show(book)
    }
    $('#more').hidden = before === s.seen.size
    let summary = s.shown.size + ' unlimited · ' + s.matched.size + ' matching cards checked.'
    if (!s.seen.size) summary = 'Spotify returned no results.'
    else if (!s.matched.size) summary = 'No matching author credits in the results Spotify loaded.'
    else if (!s.shown.size) summary += ' No unlimited labels detected on these cards. Books without a visible tag are skipped.'
    if (before && before === s.seen.size) summary += ' No more results loaded.'
    statusLine.textContent = prefix + summary
  } catch (error) {
    if (!signal.aborted) {
      if (error.message === 'signed-out') {
        statusLine.textContent = 'Spotify is signed out. Open Spotify Web Player above, sign in with your listening account, then search again to see unlimited labels.'
        return
      }
      console.warn('Spotify check failed',error)
      statusLine.textContent = 'Couldn’t read Spotify. Open the Web Player, check your sign-in and extension site access, then search again.'
    }
  } finally {
    if (!signal.aborted) $('#stop').hidden = true
  }
}

form.onsubmit = event => {
  event.preventDefault()
  const query = term.value.trim()
  if (!normalize(query)) return
  stop(current)
  const mode = form.elements.mode.value
  current = {query,mode,controller:new AbortController(),seen:new Set(),matched:new Set(),shown:new Set()}
  $('#results').replaceChildren()
  $('section').hidden = false
  $('h2').textContent = (mode === 'author' ? 'By ' : 'Genre · ') + query
  statusLine.textContent = 'Searching Spotify…'
  batch(current)
}
$('#more').onclick = () => batch(current)
