const {app,BrowserWindow,dialog,Menu,net,protocol,shell,session}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

const scheme='raman-studio';
const appURL=scheme+'://workbench/raman/';
const site='https://lahirukavinda.com';
const types=new Map([
  ['.html','text/html; charset=utf-8'],['.js','text/javascript; charset=utf-8'],['.css','text/css; charset=utf-8'],
  ['.json','application/json'],['.txt','text/plain; charset=utf-8']
]);
protocol.registerSchemesAsPrivileged([{scheme,privileges:{standard:true,secure:true,supportFetchAPI:true}}]);

function openExternal(url){
  try{
    const target=new URL(url);
    if(target.protocol==='https:')void shell.openExternal(target.href);
    else if(target.protocol===scheme&&target.hostname==='workbench')void shell.openExternal(site+target.pathname+target.search+target.hash);
  }catch{}
}
function installMenu(window){
  // Only these fixed actions can be dispatched into the local workbench.
  const fileAction=(id,workspace=false)=>()=>{
    if(window.webContents.getURL()!==appURL)return;
    const action=workspace?
      `document.querySelector('[data-tool="workspace"]')?.click();document.getElementById('${id}')?.click();`:
      `document.getElementById('${id}')?.click();`;
    void window.webContents.executeJavaScript(action,true).catch(console.error);
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'&File',submenu:[
      {label:'Import Spectra…',accelerator:'Ctrl+I',click:fileAction('files')},
      {label:'Open Workspace…',accelerator:'Ctrl+O',click:fileAction('loadWorkspace',true)},
      {label:'Save Workspace…',accelerator:'Ctrl+S',click:fileAction('saveWorkspace',true)},
      {type:'separator'},
      {role:'quit',label:'Exit'}
    ]},
    {label:'&About',submenu:[
      {label:'About Raman Studio',click:()=>void dialog.showMessageBox(window,{
        type:'info',title:'About Raman Studio',message:'Raman Studio V 0.5',
        detail:'Windows build '+app.getVersion()+'\nDeveloped by J.M. Lahiru Kavinda\nSource code licensed under GNU AGPLv3.'
      })},
      {label:'Project Homepage',click:()=>openExternal(site+'/raman-studio/')},
      {label:'Source and License',click:()=>openExternal('https://github.com/jmlahiru/raman-studio')}
    ]}
  ]));
}
function createWindow(){
  const window=new BrowserWindow({
    width:1360,height:940,minWidth:375,minHeight:590,autoHideMenuBar:false,
    webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}
  });
  installMenu(window);
  window.webContents.setWindowOpenHandler(({url})=>{openExternal(url);return {action:'deny'};});
  window.webContents.on('will-navigate',(event,url)=>{
    if(url===appURL)return;
    event.preventDefault();
    openExternal(url);
  });
  void window.loadURL(appURL);
}
app.whenReady().then(()=>{
  const root=path.join(__dirname,'workbench');
  protocol.handle(scheme,async request=>{
    try{
      const url=new URL(request.url);
      if(url.hostname!=='workbench'||!url.pathname.startsWith('/raman/')||request.method!=='GET'){
        return new Response('Unavailable',{status:404});
      }
      const asset=decodeURIComponent(url.pathname.slice('/raman/'.length))||'index.html';
      const target=path.resolve(root,asset);
      const type=types.get(path.extname(target));
      if(!target.startsWith(root+path.sep)||!type||!fs.existsSync(target))return new Response('Unavailable',{status:404});
      const response=await net.fetch(pathToFileURL(target).href);
      return new Response(response.body,{status:response.status,headers:{
        'Content-Type':type,'X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'"
      }});
    }catch{return new Response('Unavailable',{status:404});}
  });
  session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  session.defaultSession.setPermissionCheckHandler(()=>false);
  createWindow();
});
app.on('window-all-closed',()=>app.quit());

