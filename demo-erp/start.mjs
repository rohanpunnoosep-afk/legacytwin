import { startDemo } from './server.mjs'
const demo = await startDemo(4160)
console.log('Northline demo ERP running at ' + demo.url.href + ' — Ctrl+C to stop.')
