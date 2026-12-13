const path=require('node:path');
function executable(root,name,platform=process.platform){return path.join(root,name+(platform==='win32'?'.exe':''));}
module.exports={executable};
