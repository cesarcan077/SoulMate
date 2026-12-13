'use strict';
{
  const cta=document.createElement('div');
  cta.className='new-account-cta';
  cta.innerHTML='<span>¿Todavía no tienes cuenta?</span><button type="button" id="create-account" class="text-button">Crear cuenta nueva '+icon('arrow')+'</button>';
  document.querySelector('#settings-form .form-note').after(cta);
  const modal=document.createElement('dialog');
  modal.id='new-account-dialog';
  modal.setAttribute('aria-labelledby','new-account-title');
  modal.innerHTML=`<form id="new-account-form"><div class="account-dialog-heading"><img src="mascot.png" width="46" height="46" alt=""><button type="button" id="cancel-account-top" class="dialog-close" aria-label="Cerrar">×</button></div><p class="eyebrow accent">ÚNETE A LA COMUNIDAD</p><h2 id="new-account-title">Crea tu cuenta de Soulseek.</h2><p class="account-explanation">Elige un nombre libre y una contraseña. Soulseek registra la cuenta en la primera conexión; no necesitas correo electrónico.</p><div class="form-grid"><label class="full-width">Nuevo nombre de usuario<input id="new-username" maxlength="30" autocomplete="username" required placeholder="Elige un nombre único" aria-describedby="new-username-hint"><small id="new-username-hint">De 1 a 30 caracteres, sin acentos ni espacios al principio o al final.</small></label><label>Contraseña<input id="new-password" type="password" minlength="8" maxlength="1024" autocomplete="new-password" required placeholder="Mínimo 8 caracteres"></label><label>Repite la contraseña<input id="confirm-password" type="password" minlength="8" maxlength="1024" autocomplete="new-password" required placeholder="La misma contraseña"></label></div><label class="check-line"><input id="new-remember" type="checkbox">Recordar contraseña cifrada en este Windows</label><p class="form-note">Guarda tu contraseña en un lugar seguro: la red Soulseek no ofrece recuperación por correo. Cambiar de cuenta interrumpe las transferencias en curso.</p><label class="check-line register-consent"><input id="register-consent" type="checkbox" required><span>Quiero enviar este usuario y contraseña a Soulseek para registrar la cuenta y conectar.</span></label><p id="register-error" class="register-error" role="alert" hidden></p><p id="register-progress" class="register-progress" role="status" hidden>Conectando con Soulseek… Puede tardar unos 30 segundos.</p><div class="dialog-actions"><button type="button" id="cancel-account" class="button secondary">Cancelar</button><button id="register-account" type="submit" class="button primary">Crear cuenta y conectar ${icon('arrow')}</button></div></form>`;
  document.body.append(modal);
  let busy=false;
  function open(){
    if(busy)return;
    $('new-account-form').reset();$('register-error').hidden=true;$('register-progress').hidden=true;
    modal.showModal();$('new-username').focus();
  }
  function close(){if(!busy)modal.close();}
  $('create-account').addEventListener('click',open);
  $('cancel-account').addEventListener('click',close);
  $('cancel-account-top').addEventListener('click',close);
  modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  $('confirm-password').addEventListener('input',()=>{$('confirm-password').setCustomValidity('');});
  $('new-password').addEventListener('input',()=>{$('confirm-password').setCustomValidity('');});
  $('new-account-form').addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const newPassword=$('new-password').value;
    if(newPassword!==$('confirm-password').value){$('confirm-password').setCustomValidity('Las contraseñas no coinciden.');$('confirm-password').reportValidity();return;}
    $('register-error').hidden=true;
    if(state.settings?.preview){$('register-error').textContent='Esta es una vista de demostración. No se envían datos ni se crean cuentas.';$('register-error').hidden=false;return;}
    const input={username:$('new-username').value,password:newPassword,confirmPassword:$('confirm-password').value,remember:$('new-remember').checked,accepted:$('register-consent').checked};
    busy=true;
    const controls=[...$('new-account-form').querySelectorAll('input,button')];
    controls.forEach(x=>x.disabled=true);$('register-progress').hidden=false;
    try {
      const result=await api('register',input);
      state.settings=result.settings;state.historyLoaded=false;
      $('new-account-form').reset();modal.close();
      renderSettings();await refreshStatus();
      toast('Cuenta conectada a Soulseek. Ya puedes buscar música.');
      showView('search');$('query').focus();
    }catch(error){
      $('register-error').textContent=error.message;$('register-error').hidden=false;
      await refreshStatus();
    }finally{
      busy=false;controls.forEach(x=>x.disabled=false);$('register-progress').hidden=true;
      input.password='';input.confirmPassword='';
    }
  });
}
