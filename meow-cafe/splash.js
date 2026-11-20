// Rotate the tip while the game loads. A slow tip request never holds up Play.
if (!new URLSearchParams(location.search).has('level')) {
  const splash=document.querySelector('#splash');
  fetch('./data/loading-quotes.json').then(r=>r.json()).then(quotes=>{
    if(!splash?.isConnected||!quotes.length)return;
    const key='plush.splash-quote';
    let i=0;
    try{i=Math.max(0,parseInt(localStorage.getItem(key))||0)%quotes.length;localStorage.setItem(key,String((i+1)%quotes.length));}catch{}
    splash.querySelector('blockquote').textContent=quotes[i][0];
    splash.querySelector('figcaption').textContent='– '+quotes[i][1];
  }).catch(()=>{});
}
