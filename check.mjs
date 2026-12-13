import {compile} from './droid.mjs'
import {proposed,replay} from './engine.mjs'
try{
 const out=await compile('Ship replacements before the original arrives.',proposed(30))
 console.log(out.source,out.rule,!!out.session,replay(out.rule).passed)
 process.exit(0)
}catch(e){
 console.log(e.name,String(e.message).replaceAll(process.env.FACTORY_API_KEY||'redacted','[private]').replace(/\b[a-zA-Z0-9_-]{34,}\b/g,'[private]').slice(0,270))
 process.exit(1)
}
