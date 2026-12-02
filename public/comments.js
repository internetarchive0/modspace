let activeDiscussion=null;
async function renderComments(modId,modAuthorId){
 const root=$('#mod-comments');if(!root)return;
 const view={modId,modAuthorId,page:0,total:0,totalComments:0,threads:[],loading:false};activeDiscussion=view;
 const compose=(parentId=null,name='',targetId='')=>`<form class="comment-compose ${parentId?'reply-composer':''}" data-parent="${parentId||''}" data-name="${esc(name)}" data-target="${targetId}"><label>${parentId?'Ответ для '+esc(name):'Твой комментарий'}<textarea name="body" maxlength="3000" rows="3" required placeholder="${parentId?'Напиши ответ…':'Поделись впечатлениями или задай вопрос автору…'}">${parentId?esc('@'+name+', '):''}</textarea></label><div class="comment-compose-bottom"><span class="form-error" role="alert"></span><div>${parentId?'<button type="button" class="subtle" data-cancel-reply>Отмена</button>':''}<button type="submit" class="primary">${parentId?'Отправить ответ':'Отправить'}</button></div></div></form>`;
 root.innerHTML=`<div class="discussion-heading"><h2>Комментарии <span id="comment-total"></span></h2><span>Обсуждай. Спрашивай. Делись.</span></div>${state.user?`<div class="comment-user">${avatar(state.user)}<span>${esc(state.user.name)}</span></div>${compose()}`:'<div class="comment-login"><p>Войди, чтобы оставить комментарий или ответить.</p><button type="button" class="subtle" data-comment-login>Войти</button></div>'}<div class="comment-status" role="status"></div><div class="comment-threads"></div><button class="subtle comments-more" type="button" hidden data-more-threads>Показать ещё комментарии</button>`;
 function current(){return activeDiscussion===view&&document.contains(root);}
 function commentMarkup(c,threadId){
  const author=c.author;const deleted=!!c.deletedAt;const canDelete=state.user&&(state.user.id===author.id||state.user.role==='admin');
  return `<article class="comment-item ${deleted?'comment-deleted':''}" data-comment="${c.id}"><div class="comment-avatar">${avatar(author)}</div><div class="comment-content"><div class="comment-meta"><strong>${esc(author.name)}</strong>${author.id===modAuthorId?'<span class="comment-author-badge">Автор мода</span>':''}<time datetime="${esc(c.createdAt)}">${new Date(c.createdAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</time></div><p class="comment-body">${deleted?'Комментарий удалён':esc(c.body)}</p><div class="comment-actions">${!deleted&&state.user?`<button type="button" data-reply="${threadId}" data-comment-id="${c.id}" data-reply-name="${esc(author.name)}">Ответить</button>`:''}${!deleted&&canDelete?`<button type="button" data-delete-comment="${c.id}">Удалить</button>`:''}</div><div data-reply-slot="${c.id}"></div></div></article>`;
 }
 function updateCount(){root.querySelector('#comment-total').textContent=view.totalComments?'('+view.totalComments+')':'';}
 function draw(){
  if(!current())return;
  const draftForm=root.querySelector('.reply-composer');const draft=draftForm?{parent:draftForm.dataset.parent,name:draftForm.dataset.name,target:draftForm.dataset.target,body:draftForm.elements.body.value}:null;
  root.querySelector('.comment-threads').innerHTML=view.threads.length?view.threads.map(thread=>`<div class="comment-thread" data-thread="${thread.id}">${commentMarkup(thread,thread.id)}<div class="comment-replies">${thread.replies.map(reply=>commentMarkup(reply,thread.id)).join('')}</div>${thread._count.replies>thread.replies.length?`<button type="button" class="more-replies" data-more-replies="${thread.id}">Показать ещё ответы (${thread._count.replies-thread.replies.length})</button>`:''}</div>`).join(''):'<p class="comments-empty">Здесь пока тихо. Начни обсуждение первым.</p>';
  if(draft){const slot=root.querySelector(`[data-reply-slot="${draft.target}"]`);if(slot){slot.innerHTML=compose(Number(draft.parent),draft.name,draft.target);slot.querySelector('textarea').value=draft.body;}}
  root.querySelector('[data-more-threads]').hidden=view.threads.length>=view.total;updateCount();
 }
 async function loadPage(){
  if(view.loading)return;view.loading=true;const more=root.querySelector('[data-more-threads]');more.disabled=true;
  try{const result=await api(`/mods/${modId}/comments?page=${view.page+1}&limit=10`);if(!current())return;view.page=result.page;view.total=result.total;view.totalComments=result.totalComments;view.threads.push(...result.items.filter(t=>!view.threads.some(known=>known.id===t.id)).map(t=>({...t,replyPage:1})));root.querySelector('.comment-status').textContent='';draw();}
  catch(error){if(current())root.querySelector('.comment-status').innerHTML=`<span>${esc(error.message)}</span> <button type="button" class="text-link" data-retry-comments>Повторить</button>`;}
  finally{view.loading=false;more.disabled=false;}
 }
 root.addEventListener('click',async e=>{
  const button=e.target.closest('button');if(!button||!root.contains(button))return;
  if(button.hasAttribute('data-comment-login')){authForm(false);return;}
  if(button.hasAttribute('data-more-threads')||button.hasAttribute('data-retry-comments')){await loadPage();return;}
  if(button.hasAttribute('data-cancel-reply')){button.closest('form').remove();return;}
  if(button.dataset.reply){
   root.querySelector('.reply-composer')?.remove();const slot=root.querySelector(`[data-reply-slot="${button.dataset.commentId}"]`);slot.innerHTML=compose(Number(button.dataset.reply),button.dataset.replyName,button.dataset.commentId);slot.querySelector('textarea').focus();return;
  }
  if(button.dataset.moreReplies){
   const thread=view.threads.find(t=>t.id===Number(button.dataset.moreReplies));button.disabled=true;
   try{const result=await api(`/mods/${modId}/comments/${thread.id}/replies?page=${thread.replyPage+1}&limit=5`);if(!current())return;thread.replyPage=result.page;thread._count.replies=result.total;const unique=new Map([...thread.replies,...result.items].map(c=>[c.id,c]));thread.replies=[...unique.values()].sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt)||a.id-b.id);draw();}catch(error){toast(error.message);button.disabled=false;}return;
  }
  if(button.dataset.deleteComment){
   const commentId=Number(button.dataset.deleteComment);
   form('Удалить комментарий?','Текст будет удалён. Ответы других пользователей останутся в обсуждении.','','Удалить',async()=>{await api('/comments/'+commentId,{method:'DELETE'});for(const t of view.threads){for(const c of [t,...t.replies])if(c.id===commentId){c.body='';c.deletedAt=new Date().toISOString();}}modal.close();draw();toast('Комментарий удалён');});
  }
 });
 root.addEventListener('submit',async e=>{
  const form=e.target.closest('.comment-compose');if(!form)return;e.preventDefault();const button=form.querySelector('[type=submit]');button.disabled=true;const errors=form.querySelector('.form-error');errors.textContent='';
  try{
   const parentId=Number(form.dataset.parent)||null;const body={body:form.elements.body.value,...(parentId?{parentId}:{})};
   const result=await api(`/mods/${modId}/comments`,{method:'POST',body});if(!current())return;
   view.totalComments++;
   if(parentId){const thread=view.threads.find(t=>t.id===parentId);if(thread){thread.replies.push(result);thread._count.replies++;}form.remove();}
   else{view.threads.unshift({...result,replies:[],_count:{replies:0},replyPage:1});view.total++;form.reset();}
   draw();toast(parentId?'Ответ опубликован':'Комментарий опубликован');
  }catch(error){errors.textContent=error.message;}finally{button.disabled=false;}
 });
 await loadPage();
}
