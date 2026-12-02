const $ = s => document.querySelector(s);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state = { token: sessionStorage.getItem('modspace-token'), user: null, games: [], page: 1, gameId: '', search: '', mine: false, total: 0 };
const modal = $('#modal'); let toastTimer;
function toast(message) { $('#toast').textContent = message; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').hidden = true, 4000); }
async function api(path, {method='GET', body} = {}) {
 const response = await fetch('/api'+path, {method, headers:{...(body ? {'Content-Type':'application/json'} : {}), ...(state.token ? {Authorization:'Bearer '+state.token} : {})}, ...(body ? {body:JSON.stringify(body)} : {})});
 const data = await response.json();
 if(!response.ok) { if(response.status===401 && state.user) { logout(); } throw new Error(data.error?.details?.map(d=>d.field+': '+d.message).join('\n') || data.error?.message || 'Не удалось выполнить запрос'); }
 return data;
}
function show(content) { $('#modal-content').innerHTML = content; if(!modal.open) modal.showModal(); }
$('.close').onclick = () => { if(!modal.dataset.fileUploading)modal.close(); };
modal.addEventListener('cancel', e=>{if(modal.dataset.fileUploading)e.preventDefault();});
modal.addEventListener('click', e => { if(e.target===modal&&!modal.dataset.fileUploading) { const r=modal.getBoundingClientRect(); if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) modal.close(); } });
function avatar(user, className='') {
 return `<span class="avatar ${className}">${user?.avatarUrl?`<img src="${esc(user.avatarUrl)}" alt="">`:esc(user?.name?.slice(0,1).toUpperCase()||'M')}</span>`;
}
function account() {
 $('#account').innerHTML = state.user ? `<a class="profile-link" href="/profile/" aria-label="Мой профиль">${avatar(state.user)}<span class="user-name">${esc(state.user.name)}</span></a>${state.user.role==='admin'?'<a href="/admin/" class="admin-nav">Управление</a>':''}<button id="logout" class="subtle">Выйти</button>` : '<button id="login">Войти</button><button id="register" class="outline">Регистрация ↗</button>';
 if(state.user) $('#logout').onclick=logout; else { $('#login').onclick=()=>authForm(false); $('#register').onclick=()=>authForm(true); }
}
function logout() { state.token=null;state.user=null;sessionStorage.removeItem('modspace-token');state.mine=false;account();renderGames();refreshPage();loadMods().catch(e=>toast(e.message)); }

function form(title, intro, fields, submit, action) {
 show(`<div class="eyebrow">MODSPACE / СООБЩЕСТВО</div><h2>${title}</h2><p class="intro">${intro}</p><form id="editor">${fields}<div class="form-error" role="alert"></div><button class="primary" type="submit">${submit} ↗</button></form>`);
 $('#editor').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type=submit]');const errors=e.currentTarget.querySelector('.form-error');button.disabled=true;errors.textContent='';try{await action(new FormData(e.currentTarget));}catch(error){errors.textContent=error.message;}finally{button.disabled=false;}};
}
const input=(label,name,type='text',value='',attrs='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs} required></label>`;
const area=(label,name,value='',attrs='')=>`<label>${label}<textarea name="${name}" ${attrs} required>${esc(value)}</textarea></label>`;
function authForm(register) {
 form(register?'Добро пожаловать.':'С возвращением.',register?'Создай аккаунт и поделись своей первой модификацией.':'Войди, чтобы управлять своими публикациями.',(register?input('Имя','name','text','','minlength="2" maxlength="80" autocomplete="name"'):'')+input('Email','email','email','','maxlength="254" autocomplete="email"')+input('Пароль','password','password','','minlength="10" maxlength="128" autocomplete="'+(register?'new-password':'current-password')+'"'),register?'Создать аккаунт':'Войти',async data=>{
 const body=Object.fromEntries(data);if(register) await api('/auth/register',{method:'POST',body});
 const login=await api('/auth/login',{method:'POST',body:{email:body.email,password:body.password}});state.token=login.accessToken;sessionStorage.setItem('modspace-token',state.token);state.user=await api('/auth/me');account();renderGames();modal.close();await refreshPage();toast(register?'Аккаунт создан. Теперь ты часть сообщества!':'Ты вошёл в аккаунт');await loadMods();
 });
 $('#modal-content').insertAdjacentHTML('beforeend',`<p class="form-switch">${register?'Уже есть аккаунт?':'Ещё нет аккаунта?'} <button class="text-link" id="switch-auth">${register?'Войти':'Зарегистрироваться'}</button></p>`);$('#switch-auth').onclick=()=>authForm(!register);
}
function filters() {
 if(!$('#game-filters'))return;
 $('#total-badge').hidden=!!(state.gameId||state.mine||state.search);
 $('#game-filters').innerHTML=state.games.map(g=>`<button class="filter ${String(g.id)===String(state.gameId)?'active':''}" data-game="${g.id}"><span class="game-icon">${esc(g.title.slice(0,2).toUpperCase())}</span>${esc(g.title)}</button>`).join('');
 document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>{state.gameId=b.dataset.game;state.mine=false;state.page=1;history.replaceState(null,'','/catalog/?gameId='+state.gameId);loadMods().catch(e=>toast(e.message));});
 $('#all-mods').classList.toggle('active',!state.gameId&&!state.mine);$('#my-mods').classList.toggle('active',state.mine);
}
const artworks=['alpine','dune','violet','forest','ember','ocean'];
const cover=(mod,extra='')=>`<div class="cover ${extra}"><img class="cover-art" src="${esc(mod.coverUrl||mod.images?.[0]||'/art/'+artworks[mod.id%artworks.length]+'.svg')}" alt="" loading="lazy"><span>${esc(mod.game.title)}</span></div>`;
let requestNumber=0;
async function loadMods() {
 if(!$('#catalog')) { if($('#hero-mod-count')) {try { const data=await api('/mods?limit=1');$('#hero-mod-count').textContent=data.total;}catch {$('#hero-mod-count').textContent='—';}} return; }
 const current=++requestNumber;filters();$('#section-title').innerHTML=(state.mine?'Твои публикации':state.gameId?esc(state.games.find(g=>g.id===Number(state.gameId))?.title||'Модификации'):'Открой что-то новое')+'<span>.</span>';
 const q=new URLSearchParams({page:state.page,limit:12});if(state.gameId)q.set('gameId',state.gameId);if(state.search)q.set('search',state.search);
 if(state.mine)q.set('authorId',state.user.id);
 try {const result=await api('/mods?'+q);if(current!==requestNumber)return;state.total=result.total;
 $('#result-count').textContent=`Найдено модификаций: ${result.total}`;if(!state.gameId&&!state.mine&&!state.search)$('#total-badge').textContent=result.total;
 $('#cards').innerHTML=result.items.length?result.items.map(m=>`<article class="card" tabindex="0" role="button" data-mod="${m.id}" aria-label="Открыть ${esc(m.title)}">${cover(m)}<div class="card-body"><h3>${esc(m.title)}</h3><div class="author">от <strong>${esc(m.author.name)}</strong></div><p>${esc(m.description)}</p><div class="card-meta"><span class="tag">◈ ${m.releases.length} версий</span><span>${new Date(m.updatedAt).toLocaleDateString('ru-RU')}</span></div></div></article>`).join(''):`<div class="empty"><h3>${state.search?'Ничего не нашлось':'Здесь начинается новый мир'}</h3><p>${state.search?'Попробуй другое название или выбери другую игру.':'Опубликуй модификацию — она появится в каталоге.'}</p><button class="primary" id="empty-publish">Опубликовать мод ↗</button></div>`;
 document.querySelectorAll('[data-mod]').forEach(b=>{b.onclick=()=>detail(b.dataset.mod).catch(e=>toast(e.message));b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();b.click();}};});if($('#empty-publish'))$('#empty-publish').onclick=()=>editMod();
 $('#page-label').textContent=`${state.page} / ${Math.max(1,Math.ceil(result.total/12))}`;$('#previous').disabled=state.page===1;$('#next').disabled=state.page*12>=result.total;
 }catch(error){if(current!==requestNumber)return;$('#result-count').textContent='Не удалось загрузить каталог';$('#cards').innerHTML=`<div class="empty"><h3>Нет соединения с сервером</h3><p>${esc(error.message)}</p><button id="retry" class="primary">Повторить</button></div>`;$('#retry').onclick=loadMods;}
}
async function detail(id) {
 if($('#mod-root') && location.pathname === '/mods/'+id) return renderModPage();
 location.href='/mods/'+id;
}

function editMod(mod) {
 if(!$('#catalog')&&!mod){location.href='/catalog/?create=1';return;}
 if(!state.user)return authForm(false);
 if(!state.games.length){toast('Сначала администратор должен добавить игру');return;}
 form(mod?'Обновить модификацию.':'Дай игре новую жизнь.',mod?'Измени описание или название своей публикации.':'Расскажи сообществу о своём моде. Версию со ссылкой можно добавить после публикации.',input('Название','title','text',mod?.title||'','minlength="2" maxlength="120"')+`<label>Игра<select name="gameId">${state.games.map(g=>`<option value="${g.id}" ${mod?.gameId===g.id?'selected':''}>${esc(g.title)}</option>`).join('')}</select></label>`+area('Описание','description',mod?.description||'','minlength="10" maxlength="10000"')+imagePickerMarkup('Обложка','Выбери новое изображение, чтобы заменить обложку карточки мода.','cover')+imagePickerMarkup('Баннер страницы','Добавь или замени изображение над заголовком. Чтобы убрать баннер, удали его из списка.','banner')+`<label>Высота баннера<select name="bannerHeight">${[320,480,640,760].map(height=>`<option value="${height}" ${(mod?.bannerHeight??480)===height?'selected':''}>${height===320?'Компактный':height===480?'Крупный':height===640?'Высокий':'Максимальный'} · ${height} px</option>`).join('')}</select></label>`+imagePickerMarkup('Галерея','До 8 изображений, PNG, JPEG или WebP до 5 МБ.'),mod?'Сохранить изменения':'Опубликовать',async data=>{const body=Object.fromEntries(data);body.gameId=Number(body.gameId);body.bannerHeight=Number(body.bannerHeight);body.images=media.images();body.coverUrl=coverMedia.images()[0]||null;body.bannerUrl=bannerMedia.images()[0]||null;const result=await api('/mods'+(mod?'/'+mod.id:''),{method:mod?'PATCH':'POST',body});toast(mod?'Изменения сохранены':'Модификация опубликована');await loadMods();modal.close();await detail(result.id);});
 const coverMedia=bindImagePicker(mod?.coverUrl?[mod.coverUrl]:[],1,{key:'cover',aspect:16/9,title:'Обрезать обложку'});
 const bannerMedia=bindImagePicker(mod?.bannerUrl?[mod.bannerUrl]:[],1,{key:'banner',aspect:3,title:'Обрезать баннер'});
 const media=bindImagePicker(mod?.images||[],8);
}
function releaseForm(mod, defaultCategory='main') {
 form('Новая версия.',esc(mod.title),`<label>Тип файла<select name="category"><option value="main" ${defaultCategory==='main'?'selected':''}>Основной файл</option><option value="optional" ${defaultCategory==='optional'?'selected':''}>Опциональный файл</option></select></label><label>Название файла (необязательно)<input name="title" maxlength="120" placeholder="Например: BloodCrave"></label>`+input('Номер версии','version','text','','maxlength="40" pattern="[a-zA-Z0-9.+_\\-]+" placeholder="1.0.3.1"')+`<label>Файл версии<select id="release-source" name="source"><option value="file">Загрузить с компьютера</option><option value="link">Указать ссылку</option></select></label><label id="release-file-field">Архив модификации<input type="file" name="file" id="release-file" accept=".zip,.7z,.rar" required><span class="field-help">ZIP, 7z или RAR · до 50 МБ</span></label><label id="release-link-field" hidden>HTTPS-ссылка на архив<input type="url" name="downloadUrl" maxlength="2048" placeholder="https://example.com/mod.zip" disabled></label>`+area('Что изменилось','changelog','','maxlength="5000"')+`<div id="release-progress" hidden role="status" aria-live="polite"><progress max="100" value="0" style="width:100%"></progress><p class="field-help"></p></div>`,'Опубликовать версию',async data=>{
  const version=String(data.get('version')||'').trim(),changelog=String(data.get('changelog')||'').trim(),category=String(data.get('category')),title=String(data.get('title')||'').trim();
  if(!/^[a-zA-Z0-9.+_-]{1,40}$/.test(version))throw new Error('Номер версии — без пробелов. Например: 1.0.3.1 или 1.0.3.1-bloodlust');
  if(!changelog||changelog.length>5000)throw new Error('Описание изменений должно содержать от 1 до 5000 символов');
  if(data.get('source')==='link') await api(`/mods/${mod.id}/releases`,{method:'POST',body:{version,changelog,category,title,downloadUrl:data.get('downloadUrl')}});
  else {
   const file=data.get('file');if(!file?.size)throw new Error('Выбери архив модификации');if(file.size>50*1024*1024)throw new Error('Архив должен быть не больше 50 МБ');
   if(!/\.(zip|7z|rar)$/i.test(file.name))throw new Error('Поддерживаются архивы ZIP, 7z и RAR');
   const body=new FormData();body.append('version',version);body.append('changelog',changelog);body.append('category',category);body.append('title',title);body.append('file',file);
   const progress=$('#release-progress');progress.hidden=false;progress.querySelector('p').textContent='Загружаем архив…';modal.dataset.fileUploading='1';$('.close').disabled=true;
   try {await new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST',`/api/mods/${mod.id}/releases/file`);xhr.setRequestHeader('Authorization','Bearer '+state.token);xhr.upload.onprogress=e=>{if(e.lengthComputable){const value=Math.round(e.loaded/e.total*100);progress.querySelector('progress').value=value;progress.querySelector('p').textContent=value===100?'Сохраняем файл и публикуем версию…':`Загружено ${value}%`;}};xhr.timeout=5*60*1000;xhr.onerror=()=>reject(new Error('Нет соединения. Не удалось загрузить архив'));xhr.ontimeout=()=>reject(new Error('Загрузка заняла слишком много времени. Проверь список версий перед повтором'));xhr.onload=()=>{let result;try{result=JSON.parse(xhr.responseText);}catch{return reject(new Error('Сервер не смог обработать загрузку'));}if(xhr.status>=200&&xhr.status<300)resolve(result);else reject(new Error(result.error?.message||'Не удалось загрузить архив'));};xhr.send(body);});}
   catch(error){progress.hidden=true;throw error;}
   finally {delete modal.dataset.fileUploading;$('.close').disabled=false;}
  }
  toast('Файл опубликован');modal.close();await loadMods();await detail(mod.id);const tab=$('#tab-'+(category==='optional'?'optional':'versions'));if(tab)tab.click();
 });
 const versionInput=$('#editor input[name="version"]');
 versionInput.oninput=()=>{versionInput.setCustomValidity(versionInput.value&&!/^[a-zA-Z0-9.+_-]+$/.test(versionInput.value)?'Введи версию без пробелов, например 1.0.3.1 или 1.0.3.1-bloodlust':'');};
 $('#release-source').onchange=e=>{const fromFile=e.target.value==='file';$('#release-file-field').hidden=!fromFile;$('#release-link-field').hidden=fromFile;$('#release-file').disabled=!fromFile;$('#release-file').required=fromFile;const link=$('#release-link-field input');link.disabled=fromFile;link.required=!fromFile;};
}
function gamesView(){location.href='/games/';}
function createGameForm(game) {
 form(game?'Редактировать игру':'Новая игра','Игра появится на странице игр и в форме публикации модов.',input('Название','title','text',game?.title||'','minlength="2" maxlength="120"')+area('Описание','description',game?.description||'','maxlength="3000"')+imagePickerMarkup('Обложка игры','Необязательно. PNG, JPEG или WebP до 5 МБ.'),game?'Сохранить':'Добавить игру',async data=>{const body=Object.fromEntries(data);body.coverUrl=media.images()[0]||null;await api('/games'+(game?'/'+game.id:''),{method:game?'PATCH':'POST',body});state.games=await api('/games');renderGames();await renderAdmin();modal.close();toast(game?'Игра обновлена':'Игра добавлена');});
 const media=bindImagePicker(game?.coverUrl?[game.coverUrl]:[],1,{aspect:16/9,title:'Обложка игры'});
}

function renderGames(){
 if(!$('#games-grid'))return;
 $('#games-count').textContent=`Игровых миров: ${state.games.length}`;
 $('#add-game-page').hidden=state.user?.role!=='admin';
 $('#games-grid').innerHTML=state.games.length?state.games.map((g,i)=>`<a class="game-card" href="/catalog/?gameId=${g.id}"><div class="game-card-art"><img src="${esc(g.coverUrl||'/art/'+artworks[i%artworks.length]+'.svg')}" alt=""><span>МИР / ${String(i+1).padStart(2,'0')}</span></div><div class="game-card-copy"><h2>${esc(g.title)}</h2><p>${esc(g.description)}</p><span>Модификации для игры ↗</span></div></a>`).join(''):'<div class="empty"><h3>Миры ещё впереди</h3><p>Администратор пока не добавил игры.</p></div>';
}
function bind(selector,event,fn){const element=$(selector);if(element)element.addEventListener(event,fn);}
bind('#publish','click',()=>editMod());bind('#community-publish','click',()=>editMod());bind('#home-create','click',()=>editMod());bind('#add-game-page','click',()=>createGameForm());
bind('#all-mods','click',()=>{state.gameId='';state.mine=false;state.page=1;history.replaceState(null,'','/catalog/');loadMods();});
bind('#my-mods','click',()=>{if(!state.user)return authForm(false);state.mine=true;state.gameId='';state.page=1;loadMods();});
let debounce;bind('#search','input',e=>{clearTimeout(debounce);debounce=setTimeout(()=>{state.search=e.target.value.trim();state.page=1;loadMods();},250);});
bind('#previous','click',()=>{if(state.page>1){state.page--;loadMods();}});bind('#next','click',()=>{if(state.page*12<state.total){state.page++;loadMods();}});
document.addEventListener('keydown',e=>{if(e.key==='/'&&$('#search')&&!modal.open&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();$('#search').focus();}});
async function init(){
 account();if(state.token){try{state.user=await api('/auth/me');}catch{state.token=null;sessionStorage.removeItem('modspace-token');}account();}
 try{state.games=await api('/games');if($('#hero-game-count'))$('#hero-game-count').textContent=state.games.length;renderGames();}catch(e){toast(e.message);if($('#games-grid')){$('#games-count').textContent='Не удалось загрузить игры';$('#games-grid').innerHTML='<div class="empty"><p>Проверь подключение и обнови страницу.</p></div>';}}
 const params=new URLSearchParams(location.search);if(/^[1-9]\d*$/.test(params.get('gameId')||''))state.gameId=params.get('gameId');
 if(params.get('mine')==='1'&&state.user)state.mine=true;
 await refreshPage();await loadMods();if(params.get('create')==='1'&&$('#catalog')){history.replaceState(null,'','/catalog/');editMod();}
}
window.addEventListener('DOMContentLoaded',init);

