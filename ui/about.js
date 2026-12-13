'use strict';
{
  const dialog=document.createElement('dialog');dialog.id='about-dialog';dialog.setAttribute('aria-labelledby','about-title');
  dialog.innerHTML='<header class="about-header"><h2 id="about-title">About SoulMate</h2><button id="about-close" class="dialog-close" aria-label="Cerrar About">×</button></header><div class="about-console" role="img" aria-label="Animated green console: created by GRIFFIX" data-no-translate><div class="console-bar"><span class="console-dots">● ● ●</span><span>SOULMATE://ABOUT</span><span>1.0</span></div><canvas id="about-matrix" aria-hidden="true"></canvas><div class="console-content"><p class="console-boot">[ SYSTEM ONLINE / CREATOR TERMINAL ]</p><pre class="console-logo" aria-hidden="true">  ____ ____  ___ _____ _____ ___ __  __\n / ___|  _ \\|_ _|  ___|  ___|_ _|\\ \\/ /\n| |  _| |_) || || |_  | |_   | |  \\  / \n| |_| |  _ &lt; | ||  _| |  _|  | |  /  \\ \n \\____|_| \\_\\___|_|   |_|   |___|/_/\\_\\</pre><p class="console-signature"><span>created by <strong>GRIFFIX</strong><b class="console-cursor">_</b></span></p><p class="console-bottom">[ MUSIC: OPTIONAL ] <span>● LIVE</span></p></div></div><p class="about-version">SoulMate · 1.0.0 · '+(window.soul.platform==='darwin'?'macOS':'Windows')+'</p><p id="about-music-status" role="status">Música keygen · Preparando reproducción…</p><p class="about-credit">Cliente independiente · Motor slskd · AGPLv3<br>No afiliado a Soulseek ni a los autores de slskd.</p><audio id="about-audio" loop preload="none"></audio>';
  document.body.append(dialog);
  const audio=$('about-audio');audio.volume=0.35;let sequence=0,previous=null;
  const canvas=$('about-matrix'),context=canvas.getContext('2d');let animation=0,lastFrame=0,drops=[];
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  function draw(time){
    if(!dialog.open)return;
    if(time-lastFrame>=65){
      lastFrame=time;const width=canvas.clientWidth,height=canvas.clientHeight;
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;drops=Array.from({length:Math.ceil(width/15)},()=>Math.random()*-30);}
      context.fillStyle='rgba(0,8,3,0.16)';context.fillRect(0,0,width,height);
      context.font='12px monospace';context.fillStyle='#167137';
      drops.forEach((drop,index)=>{context.fillText(Math.random()>.5?'1':'0',index*15,drop*15);drops[index]+=0.55;if(drop*15>height&&Math.random()>.97)drops[index]=-Math.random()*20;});
      // Original keygen-style wireframe cube, with a slow rotation.
      const angle=reducedMotion.matches ? 0.4 : time/2000,points=[];
      for(let x=-1;x<=1;x+=2)for(let y=-1;y<=1;y+=2)for(let z=-1;z<=1;z+=2){const rx=x*Math.cos(angle)-z*Math.sin(angle),rz=x*Math.sin(angle)+z*Math.cos(angle);const ry=y*Math.cos(angle*.7)-rz*Math.sin(angle*.7),depth=y*Math.sin(angle*.7)+rz*Math.cos(angle*.7);const scale=45/(1+depth*.14);points.push([width/2+rx*scale,110+ry*scale]);}
      context.strokeStyle='#47ec86';context.lineWidth=1;context.shadowColor='#16ff69';context.shadowBlur=6;
      for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)if([1,2,4].includes(i^j)){context.beginPath();context.moveTo(...points[i]);context.lineTo(...points[j]);context.stroke();}
      context.shadowBlur=0;
    }
    if(!reducedMotion.matches)animation=requestAnimationFrame(draw);
  }
  function startAnimation(){cancelAnimationFrame(animation);lastFrame=0;canvas.width=0;draw(performance.now());}
  function stopAnimation(){cancelAnimationFrame(animation);animation=0;}
  function stop(){stopAnimation();sequence++;audio.pause();audio.removeAttribute('src');audio.load();if(previous){const saved=previous;previous=null;if(saved.audio.src===saved.src&&saved.audio.paused)saved.audio.play().catch(()=>{});}}
  async function music(action='aboutMusic'){
    const request=++sequence;
    try{const result=await api(action);if(request!==sequence||!dialog.open)return;if(!result){$('about-music-status').textContent='Música opcional no incluida';return;}
      audio.src=result.url;audio.load();await audio.play();if(request!==sequence||!dialog.open){audio.pause();return;}
      $('about-music-status').textContent='Música de About · MP3';
    }catch(error){if(request===sequence&&dialog.open)$('about-music-status').textContent=error.message;}
  }
  $('open-about').addEventListener('click',()=>{
    if(dialog.open)return;const main=$('mini-audio');if(main&&!main.paused){previous={audio:main,src:main.src};main.pause();}
    $('about-music-status').textContent='Música keygen · Preparando reproducción…';dialog.showModal();startAnimation();music();
  });
  $('about-close').addEventListener('click',()=>{stop();dialog.close();});dialog.addEventListener('close',stop);dialog.addEventListener('cancel',stop);
  dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
}
