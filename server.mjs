import {createServer} from 'node:http'
import {readFileSync,existsSync} from 'node:fs'
import {createLab} from './board.mjs'
if(existsSync('.env'))process.loadEnvFile('.env')
const lab=createLab(),port=4152
const host='127.0.0.1:'+port
const origins=['http://'+host,'http://127.0.0.1:4147']
const configured=!!process.env.FACTORY_API_KEY?.trim()
const server=createServer(async(req,res)=>{
 const send=(s,o)=>{res.statusCode=s;res.end(JSON.stringify(o))}
 if(req.headers.host!==host||req.headers.origin&&!origins.includes(req.headers.origin))return send(403,{})
 if(req.headers.origin)res.setHeader('Access-Control-Allow-Origin',req.headers.origin)
 res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Relay')
 res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
 res.setHeader('Cache-Control','no-store')
 if(req.method==='OPTIONS')return send(200,{})
 if(['/', '/Relay.html','/Studio-Six.html'].includes(req.url)&&req.method==='GET'){
  const page=req.url==='/Studio-Six.html'?'Studio-Six.html':'Relay.html'
  if(!existsSync('public/'+page))return send(404,{})
  res.setHeader('Content-Type','text/html;charset=UTF-8')
  return res.end(readFileSync('public/'+page))
 }
 res.setHeader('Content-Type','application/json')
 if(req.url==='/api/health')return send(200,{board:'Vercel Board · SQLite',factory:configured})
 if(req.method!=='POST'||req.headers['x-relay']!=='lab'||!origins.includes(req.headers.origin)||req.url!=='/api/relay')return send(403,{})
 try{
  let text='';req.setEncoding('utf8')
  for await(const part of req){text+=part;if(text.length>2000)throw Error()}
  const {op,id,request,days,limit}=JSON.parse(text)
  if(op==='intake'&&typeof request==='string'&&request.length<401)return send(200,await lab.intake(request))
  if(op==='inspect')return send(200,await lab.inspect(id))
  if(op==='build'&&!configured)return send(409,{error:'Factory key missing'})
  send(200,await lab.change(id,op,{days,limit}))
 }catch{send(400,{error:'Could not complete this step. Check the change and retry.'})}
})
server.listen(port,'127.0.0.1',()=>console.log('Relay on http://'+host+' · Board local · Factory '+(configured?'configured':'unavailable')))

