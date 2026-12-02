(() => {
 const root=document.documentElement;
 let theme='dark';try{theme=localStorage.getItem('modspace-theme')||'dark';}catch{}
 root.dataset.theme=theme==='light'?'light':'dark';
 function update(){const button=document.querySelector('#theme-toggle');if(!button)return;const dark=root.dataset.theme==='dark';button.textContent=dark?'☀':'☾';button.setAttribute('aria-label',dark?'Включить светлую тему':'Включить тёмную тему');button.title=button.getAttribute('aria-label');document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#0d0c0c':'#f1ece2');}
 document.addEventListener('DOMContentLoaded',()=>{update();document.querySelector('#theme-toggle')?.addEventListener('click',()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem('modspace-theme',root.dataset.theme);}catch{}update();});});
})();
