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

def detail(badge):
    return f"""<main aria-label="Listen to the Audiobook"><div>Audiobook</div><h1>A book</h1>
       {badge}<p data-testid="description">Unlimited listening</p>
       <section aria-label="More like this">{card('Other title','Other author','other','Unlimited Listening')}</section></main>"""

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
      window.chrome = {
        tabs: {
          create({url,active}) {
            if(active || !url.startsWith(location.origin+'/')) throw Error('Unexpected tab')
            const id = requests.push(new URL(url).pathname)
            tabs.set(id,url)
            return {id}
          },
          get(id){return {url:tabs.get(id),status:'complete'}},
          remove(id){tabs.delete(id);return Promise.resolve()}
        },
        scripting: {async executeScript({target,func,args}) {
          const path = new URL(tabs.get(target.tabId)).pathname
          if(!fixtures[path]) throw Error('Unexpected page '+path)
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
        '/show/1': detail('<button aria-label="Unlimited listening">Access</button>'),
        '/show/3': detail('<div>15 hours per month</div>'),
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
    assert results() == ['Persuasion ↗','Emma ↗']
    assert page.evaluate('requests') == ['/search/Jane%20Austen/audiobooks','/show/1','/show/3']
    search(DOC_AUTHOR)
    assert results() == [DOC_TITLE+' ↗']
    assert page.inner_text('article p') == DOC_AUTHOR
    assert page.locator('article a').get_attribute('href') == 'https://open.spotify.com/show/'+DOC_ID
    search('Gary')
    assert results() == [DOC_TITLE+' ↗']
    assert page.inner_text('article p') == DOC_AUTHOR
    search('Roberts')
    assert results() == []
    assert 'signed out' in page.inner_text('#status')
    search('Series')
    assert len(results()) == 12
    page.click('#more')
    assert len(results()) == 14
    search('Series')
    assert len(results()) == 12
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
    browser.close()
