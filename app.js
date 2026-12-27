function scan(){
 const found=new Map()
 for(const link of document.querySelectorAll('main a[href*="/audiobook/"],main a[href*="/show/"]')){
  const match=link.pathname.match(/\/(audiobook|show)\/([a-zA-Z0-9]+)\/?$/)
  if(!match)continue
  const [,kind,id]=match
  const card=link.closest('[data-testid="card-container"],[data-encore-id="card"],article,li,[role="listitem"]')||link.parentElement.parentElement
  const lines=card.innerText.split('\n').map(x=>x.trim()).filter(Boolean)
  if(kind==='show'&&!lines.some(s=>/^Audiobook(\s|$|•)/i.test(s)))continue
  const title=link.innerText.trim().split('\n')[0]||lines[0]
  if(!title||found.has(id))continue
  const author=lines.filter(s=>s!==title).join(' ').replace(/^Audiobook\s*[•·-]?\s*/i,'').replace(/^by /i,'')
  found.set(id,{id,title,author,url:'https://open.spotify.com/'+kind+'/'+id})
 }
 return [...found.values()]
}
const el=id=>document.getElementById(id)
const norm=s=>s.toLowerCase().trim()
let books={}
async function persist(){
 await chrome.storage.local.set({books})
 render()
}
function render(){
 const term=norm(el('author').value),genre=norm(el('genre').value),mode=el('mode').value
 el('search').href='https://open.spotify.com/search/'+encodeURIComponent([term,genre].filter(Boolean).join(' ')||'audiobooks')+'/audiobooks'
 const all=Object.values(books)
 el('genres').replaceChildren(...[...new Set(all.flatMap(b=>b.tags))].map(t=>new Option(t,t)))
 const list=all.filter(b=>norm(b.title+' '+b.author).includes(term)&&(!genre||b.tags.some(t=>norm(t).includes(genre)))&&(!mode||Boolean(b.date)===(mode==='yes')))
 el('count').textContent=all.length?list.length+' of '+all.length+' saved · Access marked by you':'No books saved yet'
 const main=document.querySelector('main')
 main.replaceChildren()
 for(const b of list){
  const row=document.createElement('article')
  row.innerHTML='<div><a target="_blank"></a><small></small><br><b></b></div><button></button><button>Edit</button><button aria-label="Remove">×</button>'
  const [link,meta,state,toggle,edit,remove]=row.querySelectorAll('a,small,b,button')
  link.href=b.url
  link.textContent=b.title+' ↗'
  meta.textContent=[b.author,...b.tags].filter(Boolean).join(' · ')
  state.textContent=b.date?'Unlimited · '+b.date:'Unverified'
  toggle.textContent=b.date?'Unmark':'Mark unlimited'
  toggle.onclick=()=>{b.date=b.date?'':new Date().toLocaleDateString();persist()}
  edit.onclick=()=>{
   const author=prompt('Author',b.author)
   if(author===null)return
   const tags=prompt('Genres separated by commas',b.tags.join(', '))
   if(tags===null)return
   b.author=author;b.tags=tags.split(',').map(t=>t.trim()).filter(Boolean);persist()
  }
  remove.onclick=()=>{delete books[b.id];persist()}
  main.append(row)
 }
}
for(const id of ['author','genre','mode'])el(id).oninput=render
el('save').onclick=async()=>{
 const status=el('status')
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  if(!tab.url?.startsWith('https://open.spotify.com/'))throw Error()
  const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:scan})
  const tag=el('tag').value.trim()
  for(const item of result){
   const old=books[item.id]
   books[item.id]={...old||item,tags:[...new Set([...(old?.tags||[]),tag].filter(Boolean))],date:el('verified').checked?new Date().toLocaleDateString():old?.date}
  }
  await persist()
  status.textContent=result.length?'Saved or updated '+result.length+' books.':'No audiobook cards found. Try a Spotify audiobook results page.'
 }catch{status.textContent='Could not save. Open open.spotify.com in this tab and try again.'}
 el('verified').checked=false
}
chrome.storage.local.get('books').then(data=>{books=data.books||{};render()})
