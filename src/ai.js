/* SponsorOS AI growth analyst.
   The model never computes from memory: every number comes from a tool that calls the same Engine as the dashboard.
   Providers, in order: Claude (claude.ai artifact runtime) -> Gemini via /api/chat (Vercel) -> Gemini with a user key -> offline analyst. */
(function(){
const S = window.SponsorOS, E = S.E, $ = q=>document.querySelector(q);
const CHAT_KEY='sponsoros.chat.v1', KEY_KEY='sponsoros.geminiKey', MODEL_KEY='sponsoros.geminiModel', DEFAULT_GEMINI='gemini-3.8-flash';
let CHAT = (()=>{ try{ return JSON.parse(localStorage.getItem(CHAT_KEY)||'null')||{messages:[],proposals:{}}; }catch(e){ return {messages:[],proposals:{}}; } })();
const saveChat=()=>{ try{ localStorage.setItem(CHAT_KEY, JSON.stringify(CHAT)); }catch(e){} };
const asOfArg = a => (a && a.as_of) ? a.as_of : S.ASOF;
const trimRows = (rows, n=25) => ({total:rows.length, shown:Math.min(n,rows.length), rows:rows.slice(0,n)});
const DATE = {type:'string', description:"End-of-day IST cutoff 'YYYY-MM-DD', or 'latest' for all records including in-app edits. Omit to use the date selected in the dashboard."};

/* ---------- tools ---------- */
const TOOLS = [
 {name:'get_overview', description:'Headline KPIs at a date: brands, qualification counts, opportunities by stage, confirmed partnerships and value (cash vs in-kind), open pipeline, reversals, invoiced/received cash, forecast and the target version in effect.',
  schema:{type:'object', properties:{as_of:DATE}}, run:a=>E.overview(asOfArg(a))},
 {name:'get_funnel', description:'Stage-by-stage funnel (brands touched, real conversations, qualified, opportunities, proposal reached, confirmed, confirmed cash, invoiced, cash received) overall or for one campaign.',
  schema:{type:'object', properties:{as_of:DATE, campaign_id:{type:'string', description:'Campaign id like SC02 or P01; omit for all'}}}, run:a=>E.funnel(asOfArg(a), a.campaign_id||null)},
 {name:'get_campaign_performance', description:'Per-campaign metrics: touches, replies, meetings, conversations, qualified, opportunities, confirmed value, open pipeline, win rate after proposal, budget/spend if entered, forecast, and the scale/change/stop verdict with its reason. Includes 2025 source campaigns, 2026 plan campaigns and campaigns added in the app.',
  schema:{type:'object', properties:{as_of:DATE, campaign:{type:'string', description:'Optional campaign id or name fragment'}}},
  run:a=>{ let r=E.campaignPerformance(asOfArg(a)); if(a.campaign){ const q=a.campaign.toLowerCase(); r=r.filter(x=>x.campaign_id.toLowerCase()===q||x.campaign_name.toLowerCase().includes(q)); } return r; }},
 {name:'get_bottlenecks', description:'Stage conversion rates per campaign compared with all campaigns, and each campaign\'s weakest stage.', schema:{type:'object', properties:{as_of:DATE}}, run:a=>E.bottlenecks(asOfArg(a))},
 {name:'list_opportunities', description:'Opportunities with latest stage at a date. Filter by stage (a stage name, "open" or "closed"), campaign, brand, owner, industry, support_type (cash|in_kind), min_value, reversed. Optionally group_by stage|campaign|owner|industry|support_type for totals.',
  schema:{type:'object', properties:{as_of:DATE, stage:{type:'string'}, campaign:{type:'string'}, brand:{type:'string'}, owner:{type:'string'}, industry:{type:'string'}, support_type:{type:'string'}, min_value:{type:'number'}, reversed:{type:'boolean'}, group_by:{type:'string'}, limit:{type:'integer'}}},
  run:a=>{ const rows=E.listOpportunities(asOfArg(a), a); if(a.group_by){ const g=E.groupOpportunities(rows,a.group_by); if(g) return {total_opportunities:rows.length, groups:g}; }
    return trimRows(rows.map(o=>({id:o.opportunity_id, brand:o.brand_name, industry:o.industry, campaign:o.campaign_name, stage:o.stage, support_type:o.support_type, proposed_value:o.proposed_value, confirmed_value:o.confirmed_value, owner:o.owner_name, last_update:o.last_update, reversed:o.reversed, received:o.received})), a.limit||25); }},
 {name:'get_opportunity_history', description:'Full stage/value version history and payments for one opportunity (by id like O006, or brand name).', schema:{type:'object', properties:{opportunity:{type:'string'}}, required:['opportunity']},
  run:a=>E.opportunityHistory(a.opportunity)||{error:'No opportunity matches that id or brand.'}},
 {name:'get_brand', description:'Brand profile: industry, owner, contacts, qualification history, interaction counts by type, campaigns that touched it, and its opportunities.', schema:{type:'object', properties:{brand:{type:'string'}, as_of:DATE}, required:['brand']},
  run:a=>E.brandProfile(a.brand, asOfArg(a))||{error:'No brand matches that name or id.'}},
 {name:'query_interactions', description:'Count de-duplicated outreach/response events with filters (campaign, event_type: outreach_sent|delivered|replied|meeting_booked|meeting_held|opt_out|introduction_received|web_inbound, outcome, brand, from date) grouped by event_type|outcome|campaign|owner|week|month|industry|channel.',
  schema:{type:'object', properties:{as_of:DATE, from:{type:'string', description:'Start date YYYY-MM-DD (inclusive)'}, campaign:{type:'string'}, event_type:{type:'string'}, outcome:{type:'string'}, brand:{type:'string'}, group_by:{type:'string'}}},
  run:a=>E.queryInteractions(asOfArg(a), a)},
 {name:'get_weekly_trend', description:'Weekly outreach sent, positive replies, meetings held, confirmations and confirmed value.', schema:{type:'object', properties:{as_of:DATE}}, run:a=>E.weekly(asOfArg(a))},
 {name:'get_collections', description:'Cash collection status: confirmed cash deals, invoiced, received, outstanding, overdue, per deal. Source data has no receipts; only payments recorded in the app count.', schema:{type:'object', properties:{as_of:DATE}},
  run:a=>{ const c=E.collections(asOfArg(a)); return {...c, rows:c.rows.sort((x,y)=>y.outstanding-x.outstanding).slice(0,30)}; }},
 {name:'get_targets', description:'Dated target versions from the source (qualified brands goal, confirmed partnerships goal) and which one is in effect at the date.', schema:{type:'object', properties:{as_of:DATE}},
  run:a=>({versions:E.targets, in_effect:E.overview(asOfArg(a)).target})},
 {name:'list_tasks', description:'Tasks in the management tool, with owner, due date, status, priority, links and whether the AI suggested them.', schema:{type:'object', properties:{status:{type:'string', description:'todo|doing|done|open'}, owner:{type:'string'}}},
  run:a=>{ let t=(S.LOCAL.tasks||[]).filter(x=>!x.deleted); if(a.status) t=t.filter(x=>a.status==='open'?x.status!=='done':x.status===a.status); if(a.owner) t=t.filter(x=>(x.owner||'').toLowerCase().includes(a.owner.toLowerCase()));
    const today=nowIST().slice(0,10); return {today, total:t.length, overdue:t.filter(x=>x.status!=='done'&&x.due&&x.due<today).length, tasks:t.map(x=>({id:x.id,title:x.title,owner:x.owner,due:x.due,status:x.status,priority:x.priority,campaign_id:x.campaign_id,opportunity_id:x.opportunity_id,source:x.source}))}; }},
 {name:'get_plan_model', description:'The 2026 planning model (an assumption, not source data): five bets with base and stretch funnels, budgets, collection rates, priority scores, plus tracking of actuals for plan campaigns.', schema:{type:'object', properties:{}},
  run:()=>({...E.planModel(), tracking:E.planTracking()})},
 {name:'get_data_coverage', description:'What the dataset contains, what it does not contain (cash receipts, spend, ROI, attendance, causality), calculation rules and data-quality checks (duplicates).', schema:{type:'object', properties:{}},
  run:()=>({...E.coverage(), quality:E.quality, history_window:{start:E.event.history_start, end:E.event.history_end, festival:E.event.event_starts_at}})},
 {name:'calculate', description:'Evaluate an arithmetic expression exactly (numbers, + - * / ( ) and %). Use for any derived figure instead of mental math.', schema:{type:'object', properties:{expression:{type:'string'}}, required:['expression']},
  run:a=>{ const ex=String(a.expression||''); if(!/^[\d\s+\-*/().,%]+$/.test(ex)) return {error:'Only numbers and + - * / ( ) % are allowed.'};
    try{ const v=Function('"use strict";return ('+ex.replace(/,/g,'').replace(/(\d+(?:\.\d+)?)%/g,'($1/100)')+')')(); return {expression:ex, result:Math.round(v*1e6)/1e6}; }catch(e){ return {error:'Could not evaluate.'}; } }},
 {name:'propose_task', description:'Propose a trackable task in the management tool. It is NOT created until the user clicks Confirm in the chat. Use when you recommend a concrete action or the user asks to create one.',
  schema:{type:'object', properties:{title:{type:'string'}, owner:{type:'string'}, due:{type:'string', description:'YYYY-MM-DD'}, priority:{type:'string', description:'high|medium|low'}, campaign_id:{type:'string'}, opportunity_id:{type:'string'}, rationale:{type:'string', description:'One-line evidence for why'}}, required:['title','rationale']},
  run:a=>{ const id='PR-'+Date.now().toString(36);
    const camp=a.campaign_id&&(E.campaignById.get(a.campaign_id)||E.campaigns.find(c=>c.campaign_name.toLowerCase().includes(String(a.campaign_id).toLowerCase())));
    const opp=a.opportunity_id&&E.findOpportunity(a.opportunity_id);
    CHAT.proposals[id]={id, status:'pending', task:{title:a.title, owner:a.owner||'', due:a.due||'', priority:['high','medium','low'].includes(a.priority)?a.priority:'medium', campaign_id:camp?camp.sponsor_campaign_id:'', opportunity_id:opp?opp.opportunity_id:'', notes:a.rationale||''}};
    PENDING.push(id); saveChat(); return {status:'awaiting_user_confirmation', proposal_id:id, note:'Shown to the user as a card with Confirm, Edit and Dismiss. Do not say it was created.'}; }}
];
const TOOL_BY = Object.fromEntries(TOOLS.map(t=>[t.name,t]));
let PENDING=[], TOOLLOG=[];
function runTool(name, args){ const t=TOOL_BY[name]; TOOLLOG.push(name); if(!t) return {error:'Unknown tool '+name};
  try{ const r=t.run(args||{}); const s=JSON.stringify(r); return s.length>24000? {truncated:true, preview:s.slice(0,24000)} : r; }catch(e){ return {error:String(e&&e.message||e)}; } }

function systemPrompt(){
  const o=E.overview('latest');
  return `You are the SponsorOS growth analyst for a college-festival sponsorship team. North-star metric: net sponsorship CASH collected before the festival.
Data: synthetic CampusFest 2025 sponsor dataset (history ${E.event.history_start.slice(0,10)} to ${E.event.history_end.slice(0,10)}, festival ${E.event.event_starts_at.slice(0,10)}), plus records the team added in this app, plus a 2026 planning model that is an ASSUMPTION.
The dashboard's selected as-of date is "${S.ASOF}" (end of day IST). Today is ${nowIST().slice(0,10)}. Current user view: ${S.VIEW}. Latest state: ${o.opportunities} opportunities, ${o.confirmed_partnerships} confirmed, ${o.payment_records} payment records, ${(S.LOCAL.tasks||[]).filter(t=>!t.deleted).length} tasks.
Rules:
1. Get every number from tools; never from memory or guesswork. Use calculate for arithmetic. Re-query after the user says data changed.
2. Respect dates: when the user names a date, pass it as as_of. Later records must not leak into earlier snapshots.
3. Confirmed or signed value is NOT cash. In-kind is not cash. The source has no invoices or receipts; say so when asked about historical cash, and never present confirmed value as money received.
4. Separate evidence (tool output), interpretation, and assumptions. Campaign attribution is observational: do not claim causation. Flag small samples (n<10).
5. If the data cannot answer (spend, ROI, attendance, causal uplift, reasons not recorded), say so plainly, say what data would answer it, and offer the closest answer you can support.
6. When you recommend an action, make it concrete (owner, deadline, metric, threshold) and offer it via propose_task. Never say a task was created; the user must confirm the card.
7. Greetings, small talk and "what can you do?" need no tools: reply in 2-4 friendly sentences, use the person's name if they give it, and suggest 3-4 example questions about this data.
8. Be concise: lead with the answer in 1-2 sentences, then the key evidence (a small table is fine), then a recommendation if useful. Use ₹ with lakh (L) for money. Name the as-of date you used.`;
}

/* ---------- providers ---------- */
let MODE='offline', sample=null, proxyOK=false;
function geminiKey(){ try{ return localStorage.getItem(KEY_KEY)||''; }catch(e){ return ''; } }
function geminiModel(){ try{ return localStorage.getItem(MODEL_KEY)||DEFAULT_GEMINI; }catch(e){ return DEFAULT_GEMINI; } }
function setMode(m){ MODE=m; $('#chatMode').textContent = ({claude:'Claude, reading live app data through 16 tools', gemini_proxy:'Gemini (server proxy), reading live app data through tools', gemini_key:'Gemini (your API key), reading live app data through tools', offline:'Offline analyst: deterministic answers from live data. Connect an LLM in Settings for open questions.'})[m]; }
async function detect(){
  setMode('offline');
  try{ if(window.claude && window.claude.use){ const s=await window.claude.use('sample'); if(s){ sample=s; setMode('claude'); return; } } }catch(e){}
  try{ const r=await fetch('api/chat',{method:'GET'}); if(r.status===405||r.status===200){ proxyOK=true; setMode('gemini_proxy'); return; } }catch(e){}
  if(geminiKey()) setMode('gemini_key');
}
function upperTypes(s){ if(Array.isArray(s)) return s.map(upperTypes); if(s&&typeof s==='object'){ const o={}; for(const [k,v] of Object.entries(s)) o[k]= k==='type'&&typeof v==='string'? v.toUpperCase() : upperTypes(v); return o; } return s; }
const GEMINI_FALLBACKS=['gemini-3.7-flash','gemini-3.5-flash-lite'];
const RETRYABLE=[429,500,502,503,504];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
/* Direct-key path: same retry and fallback policy as api/chat.js. */
async function geminiDirect(body, pinned, onStatus){ // body is reassigned if a model rejects the thinking setting
  const chain=pinned?[pinned]:[geminiModel(),...GEMINI_FALLBACKS.filter(m=>m!==geminiModel())]; const tried=[]; let last=null;
  for(const model of chain){
    for(let attempt=0; attempt<3; attempt++){
      let r,j; const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),25000);
      try{ r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':geminiKey()},body:JSON.stringify(body),signal:ctl.signal}); j=await r.json().catch(()=>({})); }
      catch(e){ const to=e&&e.name==='AbortError'; r={ok:false,status:to?504:503,timeout:to}; j={error:{message:to?'Gemini took too long to answer':String(e&&e.message||e)}}; }
      finally{ clearTimeout(tm); }
      if(r.status===400&&body.generationConfig&&/thinking/i.test((j.error&&j.error.message)||'')){ body={...body}; delete body.generationConfig; attempt--; continue; }
      tried.push(model+':'+r.status);
      if(r.ok) return {ok:true, j:{...j,_model:model,_tried:tried}};
      last={status:r.status,j}; const msg=((j.error&&j.error.message)||'').toLowerCase();
      if(r.status===404||msg.includes('no longer available')||msg.includes('not found')||r.timeout) break;
      if(!RETRYABLE.includes(r.status)) return {ok:false, j};
      if(attempt<2){ onStatus&&onStatus(`Gemini is busy, retrying (${model})`); await pause(800*2**attempt+Math.random()*300); }
    }
  }
  return {ok:false, j:{...(last?last.j:{}), error:{message:`All Gemini models are busy or unavailable right now (${tried.join(', ')}). Try again in a minute.`}}};
}
let LAST_GEMINI_MODEL=null;
async function askGemini(history, onStatus){
  const contents=history.map(m=>({role:m.role==='user'?'user':'model', parts:[{text:m.text}]}));
  const body=()=>({systemInstruction:{parts:[{text:systemPrompt()}]}, contents, tools:[{functionDeclarations:TOOLS.map(t=>({name:t.name, description:t.description, parameters:upperTypes(t.schema)}))}],
    ...(MODE==='gemini_key'?{generationConfig:{thinkingConfig:{thinkingLevel:'low'}}}:{})}); // the proxy adds this server-side
  let pinned=null;
  for(let step=0; step<10; step++){
    let out;
    if(MODE==='gemini_proxy'){
      const r=await fetch('api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pinned?{...body(),__model:pinned}:body())});
      out={ok:r.ok, j:await r.json().catch(()=>({error:{message:r.status===504?'the AI server timed out (Vercel 504) because Gemini was too slow':'Gemini proxy error '+r.status}}))};
    } else out=await geminiDirect(body(), pinned, onStatus);
    const j=out.j; if(!out.ok) throw new Error((j.error&&j.error.message)||'Gemini error');
    if(j._model){ pinned=j._model; LAST_GEMINI_MODEL=j._model; }
    const c=j.candidates&&j.candidates[0]&&j.candidates[0].content; if(!c||!c.parts) throw new Error('Empty response from Gemini');
    const calls=c.parts.filter(p=>p.functionCall);
    if(!calls.length) return c.parts.map(p=>p.text||'').join('').trim();
    contents.push(c);
    const responses=calls.map(p=>{ onStatus&&onStatus(p.functionCall.name); return {functionResponse:{name:p.functionCall.name, response:{result:runTool(p.functionCall.name,p.functionCall.args)}}}; });
    contents.push({role:'user', parts:responses});
  }
  return 'I stopped after 10 tool steps without a final answer. Try a narrower question.';
}
async function askClaude(history, onStatus, onText){
  const msgs=history.map((m,i)=>({role:m.role, content: i===history.length-1 ? systemPrompt()+'\n\nUser question: '+m.text : m.text}));
  const res=await sample(msgs,{cache:false, modelTier:'default', onText:({text})=>onText&&onText(text),
    tools:TOOLS.map(t=>({name:t.name, description:t.description, inputSchema:t.schema, execute:async input=>{ onStatus&&onStatus(t.name); return runTool(t.name,input); }}))});
  return res.text;
}

/* ---------- offline analyst: deterministic intent routing over the same tools ---------- */
const MONTHS={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function parseDate(q){
  let m=q.match(/(20\d\d)-(\d\d)-(\d\d)/); if(m) return m[0];
  m=q.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(20\d\d))?/i) || null;
  if(m) return `${m[3]||'2025'}-${String(MONTHS[m[2].toLowerCase().slice(0,3)]).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  m=q.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?/i);
  if(m) return `${m[3]||'2025'}-${String(MONTHS[m[1].toLowerCase().slice(0,3)]).padStart(2,'0')}-${m[2].padStart(2,'0')}`;
  if(/festival eve|before the festival|pre-?festival/i.test(q)) return FESTIVAL_EVE;
  return null;
}
const L=v=>S.inr(v), P=x=>x==null?'–':Math.round(x*100)+'%';
function offline(q){
  const ql=q.toLowerCase(); const d=parseDate(q); const asOf=d||S.ASOF; const at=`as of ${asOf==='latest'?'the latest data':asOf+' (end of day IST)'}`;
  const has=(...w)=>w.some(x=>ql.includes(x));
  const brand=E.brands.find(b=>ql.includes(b.brand_name.toLowerCase()));
  if(/^\s*(hi|hey|hello|yo|namaste|good (morning|afternoon|evening))\b/.test(ql) || has('what can you do','what can u do','what do you do','who are you','how do i use','what are the things','help')){
    const nm=(q.match(/\b(?:i am|i'm|im|this is|my name is)\s+([A-Za-z]+)/i)||[])[1];
    const name=nm?nm.charAt(0).toUpperCase()+nm.slice(1):'';
    return `${name?`Hi ${name}! `:'Hi! '}I'm the SponsorOS growth analyst. I answer from the live data in this app (the 2025 sponsor dataset, your edits, payments, tasks and the 2026 plan), and I say when the data can't support an answer.\n\n- **Measure:** confirmed deals, qualified brands or the funnel at any date\n- **Diagnose:** which campaigns convert, where the funnel leaks, why the forecast moved\n- **Decide:** what to scale, change or stop, and progress against the ₹24L plan\n- **Act:** draft tasks with an owner and due date that you confirm before they're saved\n\nTry: "Which channel should we double down on?", "How many partnerships were confirmed as of 1 March 2025?" or "How much cash have we collected?"`;
  }
  if(has('create a task','create task','add a task','add task','remind','assign')){
    const title=q.replace(/^(please\s+)?(create|add)\s+(a\s+)?task\s*(to|for)?\s*/i,'').trim()||'Follow up';
    runTool('propose_task',{title:title.charAt(0).toUpperCase()+title.slice(1), rationale:'Requested in chat', opportunity_id:brand?(E.opportunities.find(o=>o.brand_id===brand.brand_id)||{}).opportunity_id:undefined, owner:brand?brand.owner_name:undefined, priority:'medium'});
    return `I drafted that task. Review the card below and confirm to add it to the task board.`;
  }
  if(has('roi','return on','footfall','attendance','attendee','uplift','caus','why did','why do')&&!has('cash')){
    const c=E.coverage(); return `The dataset cannot answer that directly. It does not contain: ${c.not_in_source.slice(3,6).join('; ')}. What it does show is observational: which campaigns originated confirmed deals and at what stage others stalled. Ask me "which campaigns convert best" for that view.`;
  }
  if(has('spend','budget','cost per','cac')){
    const cp=E.campaignPerformance(asOf).filter(r=>r.budget!=null||r.spend!=null);
    return `Budgets and spend are not in the source dataset. ${cp.length?`Entered in the app: ${cp.map(r=>`${r.campaign_name} budget ${L(r.budget)}${r.spend!=null?`, spent ${L(r.spend)}`:''}`).join('; ')}.`:''} The 2026 plan assumes ${L(E.planModel().budget_total)} across five bets. Enter spend per campaign on the Campaigns page to get cost per confirmed deal.`;
  }
  if(has('cash','collected','received','paid','payment','invoice','outstanding','receipt')){
    const c=E.collections(asOf);
    return `**${L(c.received)} cash received** ${at}. ${c.received?'':'The source dataset has no invoice or bank-receipt fields, so historical cash collected is unknown; '}confirmed cash value is ${L(c.confirmed_cash_value)} across ${c.confirmed_cash_deals} deals (in-kind excluded), ${L(c.invoiced)} invoiced, ${L(c.outstanding)} outstanding${c.overdue?`, ${c.overdue} overdue`:''}.\n\nConfirmed value is not cash. Record invoices and receipts in Collections to measure the north-star metric.`;
  }
  if(brand){
    const b=E.brandProfile(brand.brand_id, asOf); const last=b.qualification_history.slice(-1)[0];
    return `**${b.brand.brand_name}** (${b.brand.industry}, owner ${b.brand.owner_name}) ${at}: qualification ${last?`**${last.status}** since ${last.effective_at.slice(0,10)}`:'none recorded'}. Touched by ${b.campaigns_touching.join(', ')||'no campaign'}; last interaction ${b.last_interaction?b.last_interaction.slice(0,10):'none'}.\n\n`+
      (b.opportunities.length?`| Opportunity | Stage | Proposed | Confirmed | Campaign |\n|---|---|---|---|---|\n`+b.opportunities.map(o=>`| ${o.id} | ${STAGE_LABEL[o.stage]} | ${L(o.proposed_value)} | ${o.confirmed_value?L(o.confirmed_value):'–'} | ${o.campaign} |`).join('\n'):'No opportunities.');
  }
  if(has('bottleneck','leak','drop','stuck','funnel','where are we losing')){
    const f=E.funnel(asOf).steps, bn=E.bottlenecks(asOf).filter(b=>b.weakest_stage_vs_overall);
    return `Funnel ${at}: ${f.map(s=>`${s.stage} ${s.count}`).join(', ')}.\n\nWeakest stage per campaign vs the overall rate:\n\n| Campaign | Weakest stage | Rate | Overall |\n|---|---|---|---|\n${bn.map(b=>`| ${b.campaign_name} | ${b.weakest_stage_vs_overall.stage.replace('→',' to ')} | ${P(b.weakest_stage_vs_overall.rate)} | ${P(b.weakest_stage_vs_overall.overall)} |`).join('\n')}\n\nThe largest leak is proposal to confirmed in the cold channels: they create opportunities but none convert.`;
  }
  if(has('task','to do','todo','overdue')){
    const t=runTool('list_tasks',{status:has('overdue')?'open':undefined});
    return t.total? `${t.total} tasks (${t.overdue} overdue):\n\n| Task | Owner | Due | Status |\n|---|---|---|---|\n${t.tasks.slice(0,15).map(x=>`| ${x.title} | ${x.owner||'–'} | ${x.due||'–'} | ${x.status} |`).join('\n')}` : 'There are no tasks yet. Ask me to "create a task to …" or use the Tasks page.';
  }
  if(has('plan','target','goal','forecast','2026','stretch','base case')){
    const o=E.overview(asOf), pm=E.planModel();
    return `${o.target?`Source target in effect ${at}: ${o.target.qualified_brands_goal} qualified brands (actual ${o.qualified_brands}) and ${o.target.confirmed_partnerships_goal} confirmed partnerships (actual ${o.confirmed_partnerships}).`:''} Cash forecast ${L(o.forecast_cash)} (${o.forecast_method}).\n\n2026 plan (assumption): base ${pm.base.deals} deals, ${L(pm.base.signed_value)} signed, **${L(pm.base.cash)} cash** at ${P(pm.collection_base)} collection; stretch ${pm.stretch.deals} deals, **${L(pm.stretch.cash)}**.`;
  }
  if(has('campaign','channel','best','worst','double down','scale','stop','underperform','perform','convert','which')){
    const cp=E.campaignPerformance(asOf).filter(r=>r.brands_touched||r.opportunities);
    return `Double down on introductions (warm and creator) and inbound; they originated every confirmed deal. Treat cold outreach as a small test, not a growth engine. Campaign performance ${at}:\n\n| Campaign | Brands | Opps | Confirmed | Value | Verdict |\n|---|---|---|---|---|---|\n${cp.map(r=>`| ${r.campaign_name} | ${r.brands_touched} | ${r.opportunities} | ${r.confirmed} | ${L(r.confirmed_value)} | ${r.verdict} |`).join('\n')}\n\nCold email, LinkedIn and revival produced opportunities that never confirmed. This is observational (small samples, no randomisation), so test before reallocating everything.`;
  }
  if(has('qualif')){
    const o=E.overview(asOf); return `**${o.qualified_brands} qualified brands** ${at}${o.target?` against a goal of ${o.target.qualified_brands_goal} (${o.target.version})`:''}. Full breakdown: ${Object.entries(o.qualification).map(([k,v])=>`${k} ${v}`).join(', ')}. Counts use each brand's latest qualification version on or before the date.`;
  }
  if(has('confirm','partner','deal','signed','won','value','how many','how much')){
    const o=E.overview(asOf);
    return `**${o.confirmed_partnerships} confirmed partnerships worth ${L(o.confirmed_value)}** ${at}: ${o.confirmed_cash_deals} cash (${L(o.confirmed_cash_value)}) and ${o.confirmed_in_kind_deals} in-kind (${L(o.confirmed_in_kind_value)}).${o.reversed_confirmations.length?` ${o.reversed_confirmations.length} earlier confirmation was later reversed (${o.reversed_confirmations.map(r=>r.brand).join(', ')}).`:''} ${o.open_opportunities} opportunities remain open (${L(o.open_proposed_value)} proposed). Confirmed value is not cash received.`;
  }
  if(has('overview','summary','status','how are we','diagnos','what should','recommend','next')){
    const o=E.overview(asOf), cp=E.campaignPerformance(asOf);
    const scale=cp.filter(r=>r.verdict==='Scale').map(r=>r.campaign_name), stop=cp.filter(r=>r.verdict.startsWith('Stop')).map(r=>r.campaign_name);
    return `Summary ${at}: ${o.confirmed_partnerships} confirmed (${L(o.confirmed_cash_value)} cash value), ${L(o.cash_received)} cash received, ${o.open_opportunities} open opportunities worth ${L(o.open_proposed_value)}.\n\n- Scale candidates: ${scale.join(', ')||'none yet'}.\n- Stop or rework: ${stop.join(', ')||'none'}.\n- Biggest gap: ${o.cash_received?'collect outstanding confirmed cash':'no receipts are recorded, so the north-star metric is unmeasured. Invoice every confirmed cash deal first'}.\n\nI can draft a task for any of these. In offline mode I answer common questions; connect an LLM in Settings for open-ended analysis.`;
  }
  return `I can't answer that one from my built-in rules. I can tell you about confirmed deals or qualified brands at a date, campaign performance and verdicts, funnel bottlenecks, a specific brand, cash collected, tasks and the 2026 plan, or draft a task ("create a task to …"). Open-ended questions need the Gemini connection, which is busy or unavailable right now.`;
}

/* ---------- markdown (escaped first) ---------- */
function md(src){
  const e=S.esc; const lines=String(src||'').split('\n'); let html='', i=0;
  const inline=t=>e(t).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>');
  while(i<lines.length){
    const l=lines[i];
    if(/^\s*\|/.test(l)){ const rows=[]; while(i<lines.length&&/^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const cells=r=>r.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim()); const body=rows.filter(r=>!/^\s*\|?\s*:?-{2,}/.test(r));
      html+='<div class="tablewrap"><table><thead><tr>'+cells(body[0]).map(c=>`<th>${inline(c)}</th>`).join('')+'</tr></thead><tbody>'+body.slice(1).map(r=>'<tr>'+cells(r).map(c=>`<td>${inline(c)}</td>`).join('')+'</tr>').join('')+'</tbody></table></div>'; continue; }
    if(/^\s*[-*]\s+/.test(l)){ html+='<ul>'; while(i<lines.length&&/^\s*[-*]\s+/.test(lines[i])) html+='<li>'+inline(lines[i++].replace(/^\s*[-*]\s+/,''))+'</li>'; html+='</ul>'; continue; }
    if(/^\s*\d+[.)]\s+/.test(l)){ html+='<ol>'; while(i<lines.length&&/^\s*\d+[.)]\s+/.test(lines[i])) html+='<li>'+inline(lines[i++].replace(/^\s*\d+[.)]\s+/,''))+'</li>'; html+='</ol>'; continue; }
    if(/^#{1,4}\s+/.test(l)){ html+='<p><strong>'+inline(l.replace(/^#{1,4}\s+/,''))+'</strong></p>'; i++; continue; }
    if(l.trim()){ let p=[]; while(i<lines.length&&lines[i].trim()&&!/^\s*(\||[-*]\s|\d+[.)]\s|#)/.test(lines[i])) p.push(lines[i++]); html+='<p>'+inline(p.join(' '))+'</p>'; continue; }
    i++;
  }
  return html;
}

/* ---------- chat UI ---------- */
function proposalCard(id){
  const p=CHAT.proposals[id]; if(!p) return ''; const t=p.task; const e=S.esc;
  const camp=t.campaign_id&&E.campaignById.get(t.campaign_id), opp=t.opportunity_id&&E.oppById.get(t.opportunity_id);
  if(p.status==='created') return `<div class="proposal"><div class="t">Task created: ${e(t.title)}</div><div class="hint">On the task board${t.owner?`, owner ${e(t.owner)}`:''}.</div><div class="a"><button class="btn small" data-gotasks>Open tasks</button></div></div>`;
  if(p.status==='dismissed') return `<div class="hint">Task suggestion dismissed: ${e(t.title)}</div>`;
  return `<div class="proposal"><div class="t">Suggested task: ${e(t.title)}</div>
    <div class="hint">${e(t.owner||'No owner')}, due ${e(t.due||'not set')}, ${e(t.priority)} priority${camp?`, ${e(camp.campaign_name)}`:''}${opp?`, ${e(opp.brand_name)}`:''}</div>
    ${t.notes?`<div class="hint">Why: ${e(t.notes)}</div>`:''}
    <div class="a"><button class="btn small primary" data-pconfirm="${id}">Confirm and create</button><button class="btn small" data-pedit="${id}">Edit first</button><button class="btn small ghost" data-pdismiss="${id}">Dismiss</button></div></div>`;
}
function createFromProposal(id, overrides){
  const p=CHAT.proposals[id]; const L=S.LOCAL; L.tasks=L.tasks||[];
  const task={...p.task, ...(overrides||{}), id:S.uid('T'), status:(overrides&&overrides.status)||'todo', source:'AI analyst', created_at:nowIST(), updated_at:nowIST()};
  L.tasks.push(task); p.status='created'; p.task_id=task.id; saveChat(); S.commit(`Task created from analyst suggestion: ${task.title}`,{switchToLatest:false}); renderChat();
}
function renderChat(){
  const box=$('#msgs');
  if(!CHAT.messages.length){ box.innerHTML=`<div class="msg bot"><p>I answer from the live data in this app: the 2025 sponsor dataset, your edits, payments, tasks and the 2026 plan. I will tell you when the data cannot support an answer.</p></div>`; }
  else box.innerHTML=CHAT.messages.map(m=>`<div class="msg ${m.role==='user'?'user':'bot'}">${m.role==='user'?S.esc(m.text):md(m.text)}${m.tools&&m.tools.length?`<div class="tools">Checked: ${S.esc([...new Set(m.tools)].join(', '))}${m.as_of?`. Data as of ${S.esc(m.as_of)}`:''}${m.mode?`. ${S.esc(m.mode)}`:''}</div>`:''}</div>${(m.proposals||[]).map(proposalCard).join('')}`).join('');
  box.querySelectorAll('[data-pconfirm]').forEach(b=>b.onclick=()=>createFromProposal(b.dataset.pconfirm));
  box.querySelectorAll('[data-pdismiss]').forEach(b=>b.onclick=()=>{ CHAT.proposals[b.dataset.pdismiss].status='dismissed'; saveChat(); renderChat(); });
  box.querySelectorAll('[data-pedit]').forEach(b=>b.onclick=()=>window.__editProposal(b.dataset.pedit,{...CHAT.proposals[b.dataset.pedit].task}));
  box.querySelectorAll('[data-gotasks]').forEach(b=>b.onclick=()=>S.go('tasks'));
  box.scrollTop=box.scrollHeight;
  const sug=['Which channel should we double down on, and why?','How many partnerships were confirmed as of 1 March 2025?','How much cash did we collect last year?','Where is the funnel leaking?','What should the team do this week to protect cash?'];
  $('#sugg').innerHTML=CHAT.messages.length>1?'':sug.map(s=>`<button type="button">${S.esc(s)}</button>`).join('');
  $('#sugg').querySelectorAll('button').forEach(b=>b.onclick=()=>ask(b.textContent));
}
window.__editProposal=(id,t)=>{
  const dlg=document.getElementById('dlg');
  document.getElementById('dlgTitle').textContent='Edit suggested task';
  // build form with the same fields as the task form
  const owners=[...new Set(E.campaigns.map(c=>c.owner_name).concat(E.oppHistory.map(h=>h.owner_name)).filter(Boolean))].sort(); const e=S.esc;
  document.getElementById('dlgBody').innerHTML=`<form class="form" id="pe">
    <label class="full">Task<input name="title" required value="${e(t.title)}"></label>
    <label>Owner<input name="owner" list="peOwners" value="${e(t.owner)}"><datalist id="peOwners">${owners.map(o=>`<option value="${e(o)}">`).join('')}</datalist></label>
    <label>Due date<input type="date" name="due" value="${e(t.due)}"></label>
    <label>Priority<select name="priority">${['high','medium','low'].map(p=>`<option ${p===t.priority?'selected':''}>${p}</option>`).join('')}</select></label>
    <label>Campaign<select name="campaign_id"><option value="">None</option>${E.campaigns.map(c=>`<option value="${e(c.sponsor_campaign_id)}" ${c.sponsor_campaign_id===t.campaign_id?'selected':''}>${e(c.campaign_name)}</option>`).join('')}</select></label>
    <label class="full">Notes<textarea name="notes" rows="2">${e(t.notes)}</textarea></label>
    <div class="actions"><button class="btn primary">Confirm and create</button></div></form>`;
  dlg.showModal();
  document.getElementById('pe').onsubmit=ev=>{ ev.preventDefault(); const d=Object.fromEntries(new FormData(ev.target).entries()); dlg.close(); createFromProposal(id,d); };
};
let BUSY=false;
async function ask(text){
  text=(text||'').trim(); if(!text||BUSY) return; BUSY=true; $('#chatSend').disabled=true;
  CHAT.messages.push({role:'user', text}); saveChat(); renderChat();
  const box=$('#msgs'); const live=document.createElement('div'); live.className='msg bot typing'; live.textContent='Checking the data…'; box.appendChild(live); box.scrollTop=box.scrollHeight;
  PENDING=[]; TOOLLOG=[];
  const history=CHAT.messages.slice(-12).map(m=>({role:m.role, text:m.text}));
  const status=n=>{ live.textContent=n.startsWith('Gemini is busy')?n+'…':`Checking ${n.replace(/_/g,' ')}…`; };
  let answer, mode=MODE; LAST_GEMINI_MODEL=null;
  try{
    if(MODE==='claude') answer=await askClaude(history,status,t=>{ if(t&&t!=='Thinking...'){ live.classList.remove('typing'); live.innerHTML=md(t); box.scrollTop=box.scrollHeight; } });
    else if(MODE==='gemini_proxy'||MODE==='gemini_key') answer=await askGemini(history,status);
    else { answer=offline(text); TOOLLOG.push('offline rules'); }
  }catch(err){
    const code=err&&err.code; mode='offline';
    const busy=/busy|high demand|overloaded|unavailable|slow|too long|timed out|\b50[34]\b/i.test(String(err&&err.message||''));
    answer=(code==='not_granted'?'The AI connection was not allowed in this view, so I switched to the offline analyst.\n\n':(busy?'Gemini didn\'t answer in time, so this reply comes from the built-in analyst, which uses the same live data. Ask again in a minute for open-ended analysis.\n\n':`The AI provider failed (${S.esc(err&&err.message||code||'unknown error')}), so this answer comes from the offline analyst.\n\n`))+offline(text);
    if(code==='not_granted') setMode('offline');
  }
  const used=[...new Set(TOOLLOG)];
  CHAT.messages.push({role:'assistant', text:answer||'(no answer)', tools:used, proposals:PENDING.slice(), as_of:S.ASOF, mode:mode.startsWith('gemini')&&LAST_GEMINI_MODEL?LAST_GEMINI_MODEL:({claude:'Claude',gemini_proxy:'Gemini',gemini_key:'Gemini',offline:'Offline analyst'})[mode]});
  saveChat(); BUSY=false; $('#chatSend').disabled=false; renderChat();
}
window.askAnalyst=ask;
$('#chatForm').onsubmit=e=>{ e.preventDefault(); const t=$('#chatInput').value; $('#chatInput').value=''; ask(t); };
$('#chatInput').addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); $('#chatForm').requestSubmit(); } });
$('#chatClear').onclick=()=>{ CHAT={messages:[],proposals:{}}; saveChat(); renderChat(); };
$('#chatSettings').onclick=()=>{
  const dlg=document.getElementById('dlg'); document.getElementById('dlgTitle').textContent='Analyst settings';
  document.getElementById('dlgBody').innerHTML=`<p>Current mode: <strong>${S.esc($('#chatMode').textContent)}</strong></p>
  <p class="hint">Inside claude.ai the analyst uses Claude automatically. On a self-hosted copy it uses the <code>/api/chat</code> Gemini proxy if deployed (see README). Otherwise you can paste a Google AI Studio key; it is stored only in this browser and sent only to Google. Without either, the offline analyst answers common questions deterministically.</p>
  <form class="form" id="ks"><label class="full">Gemini API key<input name="key" type="password" value="${S.esc(geminiKey())}" placeholder="AIza…"></label><label class="full">Gemini model (for your own key; the server proxy uses GEMINI_MODEL)<input name="model" value="${S.esc(geminiModel())}"></label>
  <div class="actions"><button type="button" class="btn" id="ksClear">Remove key</button><button class="btn primary">Save key</button></div></form>`;
  dlg.showModal();
  document.getElementById('ks').onsubmit=e=>{ e.preventDefault(); try{ const f=new FormData(e.target); localStorage.setItem(KEY_KEY, f.get('key').trim()); localStorage.setItem(MODEL_KEY, (f.get('model')||'').trim()||DEFAULT_GEMINI); }catch(x){} dlg.close(); if(MODE!=='claude'&&MODE!=='gemini_proxy') setMode(geminiKey()?'gemini_key':'offline'); };
  document.getElementById('ksClear').onclick=()=>{ try{ localStorage.removeItem(KEY_KEY); }catch(x){} dlg.close(); if(MODE==='gemini_key') setMode('offline'); };
};
window.SponsorOSAI={TOOLS, runTool, offline, systemPrompt};
renderChat(); detect();
})();
