"""Run with Python and Playwright. All player pages and chrome.* APIs are fixtures."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from shutil import which
from html import escape

ROOT = Path(__file__).resolve().parent.parent
DOC_ID = '2nTUN0Y7jIoKF4kjixGO7f'
DOC_TITLE = 'Doc Holliday: The Life and Legend'
DOC_AUTHOR = 'Gary L. Roberts'

def card(title, author, book_id, label=''):
    return f"""<div data-encore-id="card">
      <div><a href="/show/{book_id}"><p>{escape(title)}</p></a>
      <div>{escape(author)}</div></div><span>{label}</span></div>"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    page.set_default_timeout(8000)
    page.route('**/*', lambda route: route.fulfill(body='<html></html>',content_type='text/html'))
    page.goto('https://open.spotify.com/')
    page.set_content((ROOT/'index.html').read_text().split('<body>')[1])
    page.add_script_tag(path=str(ROOT/'reader.js'))
    page.evaluate("""fixtures => {
      window.requests = []
      window.tabs = new Map()
      window.openSearch = null
      window.chrome = {
        tabs: {
          query() {
            return openSearch ? [{id:0,url:openSearch,status:'complete'}] : []
          },
          create({url,active}) {
            if(active || !url.startsWith(location.origin+'/')) throw Error('Unexpected tab')
            const id = requests.push(new URL(url).pathname)
            tabs.set(id,url)
            return {id}
          },
          get(id){return {url:id ? tabs.get(id) : openSearch,status:'complete'}},
          remove(id){if(id===0) openSearch=null;tabs.delete(id);return Promise.resolve()}
        },
        scripting: {async executeScript({target,func,args}) {
          const path = new URL(target.tabId ? tabs.get(target.tabId) : openSearch).pathname
          if(!fixtures[path]) throw Error('Unexpected page '+path)
          if(path === '/search/Series/audiobooks' && args[2]) {
            fixtures[path] = fixtures[path].replace('</main>', '<article><a href="/show/15">Part 15</a><p>Series Author</p><span>Unlimited listening</span></article></main>')
          }
          const frame = document.createElement('iframe')
          document.body.append(frame)
          const win = frame.contentWindow
          win.document.write(fixtures[path])
          win.document.close()
          win.history.replaceState({},'',path)
          const result = await win.eval('('+func.toString()+')')(...args)
          frame.remove()
          return [{result}]
        }}
      }
    }""", {
        '/search/Roberts/audiobooks': '<button>Sign up</button><button>Log in</button><main>' +
            card(DOC_TITLE,DOC_AUTHOR,DOC_ID) + '</main>',
        '/search/Gary/audiobooks': '<main>' +
            card(DOC_TITLE,DOC_AUTHOR+' ∞ • Unlimited listening',DOC_ID) + '</main>',
        '/search/Gary%20L.%20Roberts/audiobooks': '<main>' +
            card("Don't Look Away",'Daniel Kenitz','other','∞ • Unlimited listening') +
            card(DOC_TITLE,DOC_AUTHOR,DOC_ID,'∞ • Unlimited listening') +
            card('Unlimited listening',DOC_AUTHOR,'3','∞ • Included in Premium') +
            '</main>',
        '/search/Biography/genres': '<main><a href="/genre/bios">Biography</a></main>',
        '/genre/bios': '<main><h1>Biography</h1>' +
            card(DOC_TITLE,DOC_AUTHOR,DOC_ID,
                 '<svg aria-hidden="true"></svg> • Unlimited&nbsp;<b>listening</b>') +
            card('Other edition',DOC_AUTHOR,'3','<span hidden>Unlimited listening</span>') +
            card('Interviews','Podcast • Studio','pod','∞ • Unlimited listening') + '</main>',
        '/search/Jane%20Austen/audiobooks': '<main>' +
            card('Emma','Jane Austen','1') + card('Emma','Jane Austen','1') +
            card('About Jane Austen','Someone Else','2','Unlimited Listening') +
            card('Other edition','Jane Austen','3','Included in Premium') +
            card('Persuasion','Jane Austen','4','Unlimited listening') + '</main>',
        '/search/Fantasy/genres': '<main><a href="/genre/books">Fantasy</a></main>',
        '/genre/books': '<main><h1>Fantasy Audiobooks</h1>' +
            card('Dragons','A. Writer','5','Unlimited listening') + '</main>',
        '/search/Series/audiobooks': '<main role="list">' +
            ''.join(card('Part '+str(i),'Series Author',str(i),'Unlimited Listening')
                    for i in range(14)) + '</main>',
        '/search/History/genres': '<main>No results found</main>',
        '/search/History/audiobooks': '<main>'+card('History','A. Writer','3')+'</main>',
    })
    page.add_script_tag(path=str(ROOT/'app.js'))
    def search(query):
        page.fill('#term',query)
        page.press('#term','Enter')
    def results():
        page.wait_for_selector('#stop',state='hidden')
        assert page.evaluate('tabs.size') == 0
        print(page.inner_text('#status'))
        return page.locator('article a').all_inner_texts()
    search('Jane Austen')
    assert results() == ['Persuasion ↗']
    assert page.evaluate('requests') == ['/search/Jane%20Austen/audiobooks']
    search(DOC_AUTHOR)
    assert results() == [DOC_TITLE+' ↗']
    assert page.inner_text('article p') == DOC_AUTHOR
    assert page.locator('article a').get_attribute('href') == 'https://open.spotify.com/show/'+DOC_ID
    page.evaluate("openSearch = 'https://open.spotify.com/search/Gary/audiobooks'")
    prior = page.evaluate('requests')
    search('Gary')
    assert results() == [DOC_TITLE+' ↗']
    assert page.inner_text('article p') == DOC_AUTHOR
    assert page.evaluate('requests') == prior
    assert page.evaluate('openSearch') == 'https://open.spotify.com/search/Gary/audiobooks'
    search('Roberts')
    assert results() == []
    assert 'signed out' in page.inner_text('#status')
    search('Series')
    assert len(results()) == 14
    page.click('#more')
    assert len(results()) == 15
    search('Series')
    assert len(results()) == 15
    page.locator('label').last.click()
    search('Biography')
    assert results() == [DOC_TITLE+' ↗']
    assert '/show/'+DOC_ID not in page.evaluate('requests')
    search('Fantasy')
    assert results() == ['Dragons ↗']
    search('History')
    assert results() == []
    assert 'No unlimited labels' in page.inner_text('#status')
    search('History')
    page.click('#stop')
    assert results() == []
    assert 'stopped' in page.inner_text('#status')
    assert all(path.startswith(('/search/','/genre/')) for path in page.evaluate('requests'))
    browser.close()
