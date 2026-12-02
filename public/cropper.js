async function cropImage(source,{aspect='original',circle=false,title='Обрезать изображение'}={}) {
 const {cropRect}=await import('/crop-geometry.js');
 const isFile=source instanceof Blob;const objectUrl=isFile?await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Не удалось прочитать файл'));reader.readAsDataURL(source);}):source;
 const image=new Image();image.src=objectUrl;
 try{await image.decode();}catch{throw new Error('Не удалось открыть изображение. Выбери другой файл.');}
 if(image.naturalWidth*image.naturalHeight>50000000){throw new Error('Изображение слишком большое. Максимум 50 мегапикселей.');}
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='crop-dialog';
  dialog.innerHTML=`<div class="crop-heading"><div><h2>${esc(title)}</h2><p>Перетаскивай изображение, чтобы выбрать любую его часть.</p></div><button class="crop-cancel close" type="button" aria-label="Отменить обрезку">×</button></div><div class="crop-stage ${circle?'crop-circle':''}" tabindex="0" role="img" aria-label="Область обрезки. Перемещайте изображение мышью, касанием или стрелками."><canvas></canvas><div class="crop-guides" aria-hidden="true"></div></div><div class="crop-controls"><label>Масштаб<input class="crop-zoom" type="range" min="1" max="5" step="0.01" value="1"></label>${circle?'':`<label>Формат<select class="crop-aspect"><option value="original">Оригинал</option><option value="1">Квадрат · 1:1</option><option value="${16/9}">Широкий · 16:9</option><option value="3">Баннер · 3:1</option><option value="${4/3}">Фото · 4:3</option></select></label>`}</div><div class="crop-actions"><button type="button" class="subtle crop-reset">Сбросить</button><div><button type="button" class="subtle crop-cancel">Отмена</button><button type="button" class="primary crop-apply">Применить</button></div></div><p class="crop-error form-error" role="alert"></p>`;
  document.body.append(dialog);
  const stage=dialog.querySelector('.crop-stage'),canvas=dialog.querySelector('canvas'),context=canvas.getContext('2d');
  const zoomInput=dialog.querySelector('.crop-zoom'),aspectInput=dialog.querySelector('.crop-aspect');
  const naturalAspect=image.naturalWidth/image.naturalHeight;
  let ratio=circle?1:(aspect==='original'?naturalAspect:Number(aspect)),zoom=1,offsetX=0,offsetY=0,rect,drag=null,finished=false;
  if(aspectInput)aspectInput.value=aspect==='original'?'original':String(aspect);
  function render(){
   const edge=circle?512:1280;canvas.width=ratio>=1?edge:Math.max(1,Math.round(edge*ratio));canvas.height=ratio>=1?Math.max(1,Math.round(edge/ratio)):edge;
   stage.style.aspectRatio=String(ratio);stage.style.maxWidth=Math.min(620,Math.min(440,window.innerHeight*.45)*ratio)+'px';
   rect=cropRect(image.naturalWidth,image.naturalHeight,ratio,zoom,offsetX,offsetY);
   offsetX=rect.x-(image.naturalWidth-rect.width)/2;offsetY=rect.y-(image.naturalHeight-rect.height)/2;
   context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(image,rect.x,rect.y,rect.width,rect.height,0,0,canvas.width,canvas.height);
  }
  function finish(value){if(finished)return;finished=true;dialog.close();dialog.remove();resolve(value);}
  dialog.querySelectorAll('.crop-cancel').forEach(b=>b.onclick=()=>finish(null));dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});
  zoomInput.oninput=()=>{zoom=Number(zoomInput.value);render();};
  if(aspectInput)aspectInput.onchange=()=>{ratio=aspectInput.value==='original'?naturalAspect:Number(aspectInput.value);zoom=1;zoomInput.value='1';offsetX=offsetY=0;render();};
  dialog.querySelector('.crop-reset').onclick=()=>{zoom=1;zoomInput.value='1';offsetX=offsetY=0;render();};
  stage.onpointerdown=e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY};stage.setPointerCapture(e.pointerId);stage.focus();};
  stage.onpointermove=e=>{if(!drag)return;const box=stage.getBoundingClientRect();offsetX-=(e.clientX-drag.x)*rect.width/box.width;offsetY-=(e.clientY-drag.y)*rect.height/box.height;drag={x:e.clientX,y:e.clientY};render();};
  stage.onpointerup=stage.onpointercancel=()=>drag=null;
  stage.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(1,Math.min(5,zoom-e.deltaY*.002));zoomInput.value=String(zoom);render();},{passive:false});
  stage.onkeydown=e=>{const move={ArrowLeft:[20,0],ArrowRight:[-20,0],ArrowUp:[0,20],ArrowDown:[0,-20]}[e.key];if(!move)return;e.preventDefault();offsetX+=move[0]*(e.shiftKey?4:1);offsetY+=move[1]*(e.shiftKey?4:1);render();};
  dialog.querySelector('.crop-apply').onclick=()=>{const button=dialog.querySelector('.crop-apply');button.disabled=true;canvas.toBlob(blob=>{if(!blob){dialog.querySelector('.crop-error').textContent='Не удалось сохранить изображение';button.disabled=false;return;}if(blob.size>5*1024*1024){dialog.querySelector('.crop-error').textContent='Результат больше 5 МБ. Уменьши выбранную область.';button.disabled=false;return;}finish(new File([blob],'cropped.'+(blob.type==='image/webp'?'webp':'png'),{type:blob.type}));},'image/webp',.92);};
  render();dialog.showModal();
 });
}
async function uploadImageFile(file,options={}){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Выбери PNG, JPEG или WebP');
 if(file.size>5*1024*1024)throw new Error('Изображение должно быть не больше 5 МБ');
 const cropped=await cropImage(file,options);if(!cropped)return null;
 return uploadPreparedImage(cropped);
}
async function uploadPreparedImage(file){
 const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Не удалось прочитать файл'));reader.readAsDataURL(file);});
 return (await api('/uploads',{method:'POST',body:{data}})).url;
}
