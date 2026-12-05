import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {onRequestGet,normalizePuckGames} from '../functions/api/puckapi-games.js';import {ACCESS_IDENTITY} from '../lib/access.js';
const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE security_usage(bucket TEXT PRIMARY KEY,used INTEGER NOT NULL)');const DB={prepare(q){let a=[];return {bind(...v){a=v;return this},first:async()=>sql.prepare(q).get(...a),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...a).changes)}})}}};
const cutoff = Date.parse('2026-12-05T13:00:00Z');
let now = cutoff - 1000;
const originalNow = Date.now;
const data={[ACCESS_IDENTITY]:{expires:now/1000+3600}},secret='test-only-not-a-real-key',env={PUCKAPI_API_KEY:secret,SECURITY_DB:DB};let calls=0;
const old=globalThis.fetch;try{
 Date.now = () => now;
 globalThis.fetch=async(u,o)=>{calls++;assert.equal(u,'https://mcp.puckapi.com/v1/get_games');assert.equal(o.headers['x-api-key'],secret);assert.equal(o.redirect,'manual');const p=JSON.parse(o.body);return Response.json({games:[{id:'2026020232',season:'20262027',gameDate:p.date_to,gameType:'regular',gameState:'OFF',homeTeam:'BOS',awayTeam:'VGK',homeScore:3,awayScore:2,startTime:'19:00:00'}]});};
 const call=v=>onRequestGet({request:new Request('https://edgeboard-8fl.pages.dev/api/puckapi-games?view='+v),env,data});
 let r=await call('status');assert.equal(r.status,200);assert.equal(calls,0);r=await call('recent');assert.equal(r.status,200);let d=await r.json();assert(d.persisted&&d.readBack);assert.equal(d.creditsReserved,5);assert.equal(calls,1);assert.equal(d.snapshot.games[0].finalPeriodType,null);assert.equal(d.snapshot.games[0].startTimezoneVerified,false);assert(!JSON.stringify(d).includes(secret));
 r=await call('recent');d=await r.json();assert(d.cached);assert.equal(d.providerRequests,0);assert.equal(calls,1);assert.equal((await call('invalid')).status,400);assert.equal(calls,1);assert.throws(()=>sql.exec('DELETE FROM puckapi_evidence'),/append-only/);assert.throws(()=>sql.exec("UPDATE puckapi_evidence SET payload='{}'"),/append-only/);
 now = cutoff;
 const expired = await call('recent');
 assert.equal(expired.status, 503);
 assert.match((await expired.json()).message, /collection window expired/);
 assert.equal(calls, 1);
 assert.equal((await (await call('status')).json()).creditsReserved, 5);
 const sample={season:'20262027',gameDate:'2026-11-14',gameType:'regular',homeTeam:'BOS',awayTeam:'VGK'};
 const states=normalizePuckGames({games:[{...sample,id:'2026020301',gameState:'FUT'},{...sample,id:'2026020302',gameState:'PPD'},
  {...sample,id:'2026020303',gameState:'FUT',gameScheduleState:'CNCL'}]}).map(g=>g.gameState);
 assert.deepEqual(states,['FUT','PPD','CNCL']);
 assert.throws(()=>normalizePuckGames({games:[{...sample,id:'2026020301',gameState:'unexpected'}]}));
 assert.deepEqual(normalizePuckGames({data:{games:[]}}),[]);assert.deepEqual(normalizePuckGames({data:[]}),[]);assert.throws(()=>normalizePuckGames({data:'bad'}));
 console.log('PuckAPI source: fixed authenticated endpoint, zero-cost status/cache reads, atomic reservations, private readback, append-only receipts, key redaction and unknown period/timezone preservation passed.');
}finally{Date.now = originalNow;globalThis.fetch=old;sql.close()}
