function validateRegistration(input) {
  if(!input || typeof input.username!=='string' || !/^[\x21-\x7e](?:[\x20-\x7e]{0,28}[\x21-\x7e])?$/.test(input.username)) {
    throw Error('Elige un usuario de 1 a 30 caracteres, sin acentos ni espacios al principio o al final.');
  }
  if(typeof input.password!=='string'||input.password.length<8||input.password.length>1024)throw Error('Utiliza una contraseña de entre 8 y 1024 caracteres.');
  if(input.password!==input.confirmPassword)throw Error('Las contraseñas no coinciden.');
  if(input.accepted!==true)throw Error('Confirma que quieres enviar estas credenciales a Soulseek.');
  return {username:input.username,password:input.password,remember:!!input.remember};
}
// The server registers unused names as part of login. Success means authenticated,
// not proof that the username had never been used before.
async function registerAccount(input,io) {
  const credentials=validateRegistration(input);
  let staged=false;
  try {
    staged=true;
    await io.stage(credentials);
    await io.connect();
    for(let i=0;i<25;i++) {
      const status=await io.status();
      if(status.isLoggedIn) {
        await io.commit(credentials);
        return {username:credentials.username,connected:true};
      }
      await io.wait(1000);
    }
    throw Error('Soulseek no confirmó la conexión. El nombre puede estar ocupado o el servidor no estar disponible. Prueba otro nombre o inténtalo más tarde.');
  }catch(error){
    if(staged)await io.rollback();
    throw error;
  }
}
module.exports={validateRegistration,registerAccount};
