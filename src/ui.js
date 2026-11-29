/* SponsorOS UI. State lives in localStorage (key sponsoros.v1) as an append-only layer on top of the
   untouched source dataset, so "Reset" always returns to the original data for testing. */
const SRC = JSON.parse(document.getElementById('source-data').textContent);
const LS_KEY = 'sponsoros.v1';
let STORAGE_OK = true;
function loadLocal(){ try{ return JSON.parse(localStorage.getItem(LS_KEY)||'{}')||{}; }catch(e){ STORAGE_OK=false; return {}; } }
let LOCAL = loadLocal();
function saveLocal(){ try{ localStorage.setItem(LS_KEY, JSON.stringify(LOCAL)); }catch(e){ STORAGE_OK=false; } pushRemote(); }
/* Optional Supabase persistence through the /api/state serverless proxy (keys stay on the server). If the proxy is
   absent (file://, claude.ai, GitHub Pages) or not configured, everything keeps working from localStorage alone. */
let REMOTE = 'unknown', _pushT = null, _pushing = false;
function setSync(mode){ REMOTE = mode; const el = document.getElementById('syncStatus'); if(!el) return;
  el.classList.toggle('on', mode==='on'); el.textContent = mode==='on' ? 'Synced to Supabase' : (mode==='error' ? 'Sync failed, saved in this browser' : 'Saved in this browser'); }
function pushRemote(){ if(REMOTE!=='on' && REMOTE!=='error') return; clearTimeout(_pushT);
  _pushT = setTimeout(async()=>{ try{ const r = await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:LOCAL})}); setSync(r.ok?'on':'error'); }catch(e){ setSync('error'); } }, 400); }
async function pullRemote(){ if(!/^https?:/.test(location.protocol)) return;
  try{ const r = await fetch('/api/state',{headers:{Accept:'application/json'}}); if(!r.ok) return;
    const j = await r.json(); if(!j || j.configured!==true) return; setSync('on');
    if(j.state && typeof j.state==='object' && Object.keys(j.state).length){ LOCAL = j.state; try{ localStorage.setItem(LS_KEY, JSON.stringify(LOCAL)); }catch(e){} E.setLocal(LOCAL); render(); toast('Loaded your saved workspace from Supabase'); }
    else if(Object.keys(LOCAL).length){ pushRemote(); }
  }catch(e){} }
const E = new Engine(SRC, LOCAL);
let VIEW = 'overview', ASOF = 'latest';
const $ = s => document.querySelector(s);
const esc = v => String(v==null?'':v).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = p => p + '-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2,5).toUpperCase();
function inr(v){ if(v==null||isNaN(v)) return '–'; const n=Number(v); const a=Math.abs(n);
  if(a>=1e5) return (n<0?'−':'')+'₹'+(a/1e5).toFixed(a>=1e7?0:(a>=1e6?1:2)).replace(/\.0+$/,'').replace(/(\.\d)0$/,'$1')+'L';
  return (n<0?'−':'')+'₹'+a.toLocaleString('en-IN'); }
function inrFull(v){ return v==null?'–':'₹'+Number(v).toLocaleString('en-IN'); }
const pctf = (x,d=0) => x==null?'–':(x*100).toFixed(d)+'%';
const dshort = s => { if(!s) return '–'; const d=new Date(s.slice(0,10)+'T00:00:00'); return d.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}); };
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.remove('show'),2600); }
function log(msg){ (LOCAL.log=LOCAL.log||[]).push({at:nowIST(), msg}); if(LOCAL.log.length>300) LOCAL.log.shift(); }
function commit(msg, {switchToLatest=true}={}){
  if(msg) log(msg); saveLocal(); E.setLocal(LOCAL);
  if(switchToLatest && ASOF!=='latest'){ ASOF='latest'; $('#asofSel').value='latest'; $('#asofDate').hidden=true; msg = (msg||'Saved')+'. Showing latest data so the change is visible'; }
  render(); if(msg) toast(msg);
}
function owners(){ const s=new Set(); E.campaigns.forEach(c=>c.owner_name&&s.add(c.owner_name)); E.oppHistory.forEach(h=>h.owner_name&&s.add(h.owner_name)); E.brands.forEach(b=>b.owner_name&&s.add(b.owner_name)); (LOCAL.tasks||[]).forEach(t=>t.owner&&s.add(t.owner)); return [...s].sort(); }
const verdictChip = v => `<span class="chip ${({'Scale':'scale','Change':'change','Stop':'stop','Stop or rework':'stop','Too early':'early'})[v]||'neutral'}">${esc(v)}</span>`;
const stageChip = s => `<span class="chip ${s==='partner_confirmed'?'scale':(s==='lost'||s==='withdrawn'?'stop':(s==='negotiating'||s==='proposal_sent'?'change':'neutral'))}">${esc(STAGE_LABEL[s]||s)}</span>`;
const originChip = o => o==='source'?'<span class="chip src">2025 source</span>':(o==='plan'?'<span class="chip ai">2026 plan</span>':'<span class="chip src">Added in app</span>');
function hbars(rows, {valKey='value', labelKey='label', fmt=inr, cls=''}={}){
  const max=Math.max(1,...rows.map(r=>r[valKey]||0));
  return `<div class="hbars">${rows.map(r=>`<div class="row"><span>${esc(r[labelKey])}</span><span class="bar"><i class="${r.cls||cls}" style="width:${(100*(r[valKey]||0)/max).toFixed(1)}%"></i></span><span class="v">${fmt(r[valKey])}</span></div>`).join('')}</div>`;
}
function cols(rows, key, fmtLabel){
  const max=Math.max(1,...rows.map(r=>r[key]||0));
  return `<div class="cols">${rows.map(r=>`<div class="c" title="${esc(r.week_start)}: ${r[key]}"><span>${r[key]?fmtLabel(r[key]):''}</span><i style="height:${(100*(r[key]||0)/max).toFixed(1)}%"></i></div>`).join('')}</div>
  <div class="cols-x">${rows.map(r=>`<span>${esc(r.week_start.slice(5).replace('-','/'))}</span>`).join('')}</div>`;
}

/* ---------- insights: deterministic, every claim carries its evidence ---------- */
function insights(asOf){
  const o=E.overview(asOf), cp=E.campaignPerformance(asOf).filter(r=>r.origin!=='plan'||r.opportunities>0), out=[];
  const winners=cp.filter(r=>r.confirmed>0).sort((a,b)=>b.confirmed_value-a.confirmed_value);
  const zero=cp.filter(r=>r.confirmed===0 && r.brands_touched>=10);
  if(winners.length && o.confirmed_partnerships){
    out.push({text:`All ${o.confirmed_partnerships} confirmed partnerships came from ${winners.map(w=>`${w.campaign_name} (${w.confirmed})`).join(', ')}.`+(zero.length?` ${zero.map(z=>z.campaign_name).join(', ')} touched ${zero.reduce((s,z)=>s+z.brands_touched,0)} brand-campaign pairs and produced none.`:''),
      ev:'Latest stage per opportunity, attributed to its originating campaign. Observational, not causal.'});
  }
  if(o.open_opportunities){
    const open=E.listOpportunities(asOf,{stage:'open'}); const by=E.groupOpportunities(open,'campaign').sort((a,b)=>b.open_proposed_value-a.open_proposed_value);
    out.push({text:`${o.open_opportunities} open opportunities worth ${inr(o.open_proposed_value)} proposed. Largest: ${by.slice(0,3).map(b=>`${b.campaign} ${inr(b.open_proposed_value)}`).join(', ')}.`,
      ev:`Forecast weights each by its campaign's confirmed-after-proposal rate (overall ${pctf(o.win_rate_after_proposal_overall)}).`});
  }
  if(o.target){
    const gq=o.qualified_brands-o.target.qualified_brands_goal, gc=o.confirmed_partnerships-o.target.confirmed_partnerships_goal;
    out.push({text:`Against the ${o.target.version}: qualified brands ${o.qualified_brands}/${o.target.qualified_brands_goal} (${gq>=0?'+':''}${gq}), confirmed partnerships ${o.confirmed_partnerships}/${o.target.confirmed_partnerships_goal} (${gc>=0?'+':''}${gc}).`, ev:`Target version effective ${dshort(o.target.effective_at)}.`});
  }
  if(o.reversed_confirmations.length) out.push({text:`${o.reversed_confirmations.length} confirmation later reversed: ${o.reversed_confirmations.map(r=>`${r.brand} (now ${STAGE_LABEL[r.stage_now]})`).join(', ')}. Signed is not cash.`, ev:'Opportunity stage history.'});
  out.push(o.cash_received>0 ? {text:`${inr(o.cash_received)} received so far; ${inr(o.confirmed_cash_not_yet_received)} of confirmed cash still outstanding.`, ev:'Collections ledger in this app.'}
    : {text:`No cash receipts recorded. ${inr(o.confirmed_cash_value)} of confirmed cash value (plus ${inr(o.confirmed_in_kind_value)} in-kind) is not yet evidence of money received.`, ev:'The source dataset has no invoice or bank fields.'});
  const overdueTasks=(LOCAL.tasks||[]).filter(t=>t.status!=='done'&&t.due&&t.due<todayIST());
  if(overdueTasks.length) out.push({text:`${overdueTasks.length} open task${overdueTasks.length>1?'s are':' is'} past due.`, ev:'Task center.'});
  return out;
}

/* ---------- views ---------- */
const VIEWS = {
overview(){
  const o=E.overview(ASOF), f=E.funnel(ASOF).steps, cp=E.campaignPerformance(ASOF), wk=E.weekly(ASOF);
  const maxRail=Math.max(1,o.confirmed_value,o.forecast_cash,o.cash_invoiced);
  const rail=(label,v,cls,title='')=>`<div class="rail-row" title="${esc(title)}"><span>${label}</span><span class="rail-bar"><i class="${cls}" style="width:${(100*v/maxRail).toFixed(1)}%"></i></span><span class="rail-val">${inr(v)}</span></div>`;
  const t=o.target;
  const kpi=(label,val,sub,meter)=>`<div class="panel kpi"><div class="label">${label}</div><div class="val">${val}</div><div class="sub">${sub}</div>${meter!=null?`<div class="meter"><i style="width:${Math.min(100,meter*100).toFixed(0)}%"></i></div>`:''}</div>`;
  const camp=cp.filter(r=>r.opportunities>0).sort((a,b)=>b.confirmed_value-a.confirmed_value||b.open_proposed_value-a.open_proposed_value);
  return `
  <section class="panel ledger">
    <div class="ledger-top">
      <div><div class="hint">Cash collected (net receipts)</div>
        <div class="ledger-big ${o.cash_received?'':'zero'}">${inr(o.cash_received)}</div>
        <div class="ledger-cap">${o.cash_received?`${o.payment_records} payment records. ${inr(o.confirmed_cash_not_yet_received)} of confirmed cash still to collect.`:'No receipts recorded yet. The source data has no invoice or bank fields, so confirmed value is never counted as cash. Record payments in Collections.'}</div></div>
      <div class="hint" style="text-align:right">${esc(o.as_of)}</div>
    </div>
    <div class="rail">
      ${rail('Confirmed value',o.confirmed_value,'signed',`${o.confirmed_partnerships} partnerships incl. in-kind`)}
      ${rail('of which cash',o.confirmed_cash_value,'signed',`${o.confirmed_cash_deals} cash deals`)}
      ${rail('Invoiced',o.cash_invoiced,'inv')}
      ${rail('Received',o.cash_received,'cash')}
      ${rail('Forecast cash',o.forecast_cash,'fc',o.forecast_method)}
    </div>
    <div class="hint" style="margin-top:6px">Forecast = ${esc(o.forecast_method)}. The collection rate is a plan assumption you can change on the 2026 plan page.</div>
  </section>
  <div class="grid g4" style="margin-top:14px">
    ${kpi('Qualified brands', o.qualified_brands, t?`Goal ${t.qualified_brands_goal} (${esc(t.version)})`:'No target in effect', t?o.qualified_brands/t.qualified_brands_goal:null)}
    ${kpi('Confirmed partnerships', o.confirmed_partnerships, t?`Goal ${t.confirmed_partnerships_goal}. ${o.confirmed_cash_deals} cash, ${o.confirmed_in_kind_deals} in-kind`:`${o.confirmed_cash_deals} cash, ${o.confirmed_in_kind_deals} in-kind`, t?o.confirmed_partnerships/t.confirmed_partnerships_goal:null)}
    ${kpi('Open pipeline', inr(o.open_proposed_value), `${o.open_opportunities} open opportunities, proposed value`)}
    ${kpi('Win rate after proposal', pctf(o.win_rate_after_proposal_overall), `${o.confirmed_partnerships} of ${o.opportunities_reached_proposal} that reached proposal`)}
  </div>
  <div class="grid g2" style="margin-top:14px">
    <section class="panel"><h2>Sponsor funnel</h2>
      ${hbars(f.map(s=>({label:s.stage, value:s.count, cls:s.stage==='Cash received'?'cash':(s.stage.startsWith('Brands')||s.stage==='Real conversation'||s.stage==='Qualified'?'muted':'')})),{fmt:v=>String(v)})}
      <div class="hint">Brand-level (grey) and opportunity-level (black) populations differ, so read stage rates as indicative. Rates: ${f.slice(1).map(s=>`${esc(s.stage)} ${s.rate_from_previous==null?'–':pctf(s.rate_from_previous)}`).join(', ')}.</div>
    </section>
    <section class="panel"><h2>Confirmed value by originating campaign</h2>
      ${camp.length?hbars(camp.map(r=>({label:r.campaign_name,value:r.confirmed_value}))):'<div class="empty">No opportunities yet.</div>'}
      <h3>Open pipeline (proposed) by campaign</h3>
      ${camp.filter(r=>r.open_proposed_value).length?hbars(camp.filter(r=>r.open_proposed_value).map(r=>({label:r.campaign_name,value:r.open_proposed_value,cls:'muted'}))):'<div class="empty">Nothing open.</div>'}
    </section>
  </div>
  <div class="grid g2" style="margin-top:14px">
    <section class="panel"><h2>What the data says</h2><ul class="insights">${insights(ASOF).map(i=>`<li>${esc(i.text)}<div class="ev">${esc(i.ev)}</div></li>`).join('')}</ul>
      <div style="margin-top:10px"><button class="btn small" data-ask="Diagnose our sponsorship performance: what is working, what is not, and what should we do next?">Ask the analyst to diagnose this</button></div></section>
    <section class="panel"><h2>Weekly activity</h2>
      <div class="hint">Confirmed value by week of first confirmation</div>${cols(wk,'confirmed_value',v=>inr(v))}
      <div class="hint" style="margin-top:12px">Outreach sent per week</div>${cols(wk,'outreach_sent',v=>v)}
    </section>
  </div>`;
},

campaigns(){
  const cp=E.campaignPerformance(ASOF), bn=E.bottlenecks(ASOF);
  const row=r=>`<tr class="click" data-camp="${esc(r.campaign_id)}"><td class="camp"><strong>${esc(r.campaign_name)}</strong><br>${originChip(r.origin)} <span class="hint">${esc(r.channel||'')}, ${esc(r.status)}</span></td>
    <td>${verdictChip(r.verdict)}</td><td>${esc(r.owner||'–')}</td><td class="num">${r.brands_touched}</td><td class="num">${r.brands_with_conversation}</td><td class="num">${r.qualified_brands}</td>
    <td class="num">${r.opportunities}</td><td class="num">${r.confirmed}${r.reversed?` <span class="hint">(${r.reversed} rev.)</span>`:''}</td><td class="num">${inr(r.confirmed_value)}</td><td class="num">${inr(r.open_proposed_value)}</td>
    <td class="num">${r.win_rate_after_proposal==null?'–':pctf(r.win_rate_after_proposal)}</td><td class="num">${r.budget==null?'–':inr(r.budget)}${r.spend!=null?`<br><span class="hint">spent ${inr(r.spend)}</span>`:''}</td></tr>`;
  return `<div class="filters"><button class="btn primary" id="newCamp">New campaign</button><span class="hint" style="align-self:center">Click a campaign to see its funnel, edit budget, spend, status and targets, or create a task.</span></div>
  <section class="panel"><div class="tablewrap"><table><thead><tr><th>Campaign</th><th>Verdict</th><th>Owner</th><th class="num">Brands</th><th class="num">Convers.</th><th class="num">Qualified</th><th class="num">Opps</th><th class="num">Confirmed</th><th class="num">Value</th><th class="num">Open</th><th class="num">Win after proposal</th><th class="num">Budget</th></tr></thead>
  <tbody>${cp.map(row).join('')}</tbody></table></div>
  <div class="hint" style="margin-top:8px">Verdict rules: Scale when brand-to-deal is at least 25% with 3+ confirmed. Stop or rework when 5+ opportunities have produced 0 confirmed. Stop outbound when positive replies are under 3% after 100 sends. Too early under 10 brands and 3 opportunities. Budgets and spend are not in the source data; plan budgets are assumptions.</div></section>
  <section class="panel" style="margin-top:14px"><h2>Where each campaign leaks (vs all campaigns)</h2><div class="tablewrap"><table><thead><tr><th>Campaign</th><th class="num">Touched to conversation</th><th class="num">Conversation to opp</th><th class="num">Opp to proposal</th><th class="num">Proposal to confirmed</th><th>Weakest stage vs overall</th></tr></thead><tbody>
  ${bn.map(b=>`<tr><td>${esc(b.campaign_name)}</td>${Object.values(b.rates).map(v=>`<td class="num">${pctf(v)}</td>`).join('')}<td>${b.weakest_stage_vs_overall?esc(b.weakest_stage_vs_overall.stage.replace('→',' to '))+` <span class="hint">(${pctf(b.weakest_stage_vs_overall.rate)} vs ${pctf(b.weakest_stage_vs_overall.overall)})</span>`:(b.campaign_id==='ALL'?'–':'No stage below the overall rate')}</td></tr>`).join('')}
  </tbody></table></div><div class="hint" style="margin-top:6px">Conversation to opportunity can exceed 100% because one brand can have several opportunities.</div></section>`;
},

pipeline(){
  const F=VIEWS._pf||(VIEWS._pf={stage:'',campaign:'',owner:'',q:''});
  let rows=E.listOpportunities(ASOF,{stage:F.stage||undefined, campaign:F.campaign||undefined, owner:F.owner||undefined});
  if(F.q){ const q=F.q.toLowerCase(); rows=rows.filter(o=>(o.brand_name+' '+o.opportunity_name+' '+o.opportunity_id).toLowerCase().includes(q)); }
  rows=rows.slice().sort((a,b)=>b.last_update<a.last_update?-1:1);
  return `<div class="filters">
    <button class="btn primary" id="newOpp">New opportunity</button>
    <select id="pfStage" aria-label="Stage"><option value="">All stages</option><option value="open">Open</option>${STAGES.map(s=>`<option value="${s}">${STAGE_LABEL[s]}</option>`).join('')}</select>
    <select id="pfCamp" aria-label="Campaign"><option value="">All campaigns</option>${E.campaigns.map(c=>`<option value="${esc(c.sponsor_campaign_id)}">${esc(c.campaign_name)}</option>`).join('')}</select>
    <select id="pfOwner" aria-label="Owner"><option value="">All owners</option>${owners().map(o=>`<option>${esc(o)}</option>`).join('')}</select>
    <input id="pfQ" placeholder="Search brand or ID" value="${esc(F.q)}" aria-label="Search">
  </div>
  <section class="panel"><div class="hint" style="margin-bottom:6px">${rows.length} opportunities. Total proposed ${inr(rows.reduce((s,o)=>s+o.proposed_value,0))}, confirmed ${inr(rows.reduce((s,o)=>s+o.confirmed_value,0))}. Click a row to update its stage, value, payments or brand qualification.</div>
  <div class="tablewrap"><table><thead><tr><th>Opportunity</th><th>Campaign</th><th>Stage</th><th>Type</th><th class="num">Proposed</th><th class="num">Confirmed</th><th class="num">Received</th><th>Owner</th><th>Updated</th></tr></thead><tbody>
  ${rows.map(o=>`<tr class="click" data-opp="${esc(o.opportunity_id)}"><td><strong>${esc(o.brand_name)}</strong> <span class="hint">${esc(o.opportunity_id)}</span>${o.reversed?' <span class="chip stop">reversed</span>':''}</td><td>${esc(o.campaign_name)}</td><td>${stageChip(o.stage)}</td><td>${esc(o.support_type)}</td><td class="num">${inr(o.proposed_value)}</td><td class="num">${o.confirmed_value?inr(o.confirmed_value):'–'}</td><td class="num">${o.received?inr(o.received):'–'}</td><td>${esc(o.owner_name||'–')}</td><td>${dshort(o.last_update)}</td></tr>`).join('')||'<tr><td colspan="9" class="empty">No opportunities match these filters.</td></tr>'}
  </tbody></table></div></section>`;
},

collections(){
  const c=E.collections(ASOF); const pays=(LOCAL.payments||[]).filter(p=>!p.deleted).slice().sort((a,b)=>a.date<b.date?1:-1);
  return `<div class="grid g4">
    <div class="panel kpi"><div class="label">Confirmed cash value</div><div class="val">${inr(c.confirmed_cash_value)}</div><div class="sub">${c.confirmed_cash_deals} cash deals (in-kind excluded)</div></div>
    <div class="panel kpi"><div class="label">Invoiced</div><div class="val">${inr(c.invoiced)}</div><div class="sub">${c.not_invoiced} confirmed deals not invoiced</div></div>
    <div class="panel kpi"><div class="label">Cash received</div><div class="val" style="color:var(--cash)">${inr(c.received)}</div><div class="sub">net of refunds</div></div>
    <div class="panel kpi"><div class="label">Outstanding</div><div class="val">${inr(c.outstanding)}</div><div class="sub">${c.overdue} overdue invoices</div></div>
  </div>
  <section class="panel" style="margin-top:14px"><div class="filters" style="justify-content:space-between"><h2 style="margin:0">Confirmed cash deals</h2><button class="btn cash" id="newPay">Record invoice or receipt</button></div>
  <div class="hint" style="margin-bottom:8px">${esc(c.source_note)}</div>
  <div class="tablewrap"><table><thead><tr><th>Sponsor</th><th>Campaign</th><th class="num">Confirmed</th><th class="num">Invoiced</th><th class="num">Received</th><th class="num">Outstanding</th><th>Status</th><th></th></tr></thead><tbody>
  ${c.rows.sort((a,b)=>b.outstanding-a.outstanding).map(r=>`<tr><td><strong>${esc(r.brand)}</strong> <span class="hint">${esc(r.opportunity_id)}</span></td><td>${esc(r.campaign)}</td><td class="num">${inr(r.confirmed_value)}</td><td class="num">${r.invoiced?inr(r.invoiced):'–'}</td><td class="num">${r.received?inr(r.received):'–'}</td><td class="num">${inr(r.outstanding)}</td>
    <td><span class="chip ${r.status==='paid'?'scale':(r.overdue?'stop':(r.status==='not invoiced'?'neutral':'change'))}">${r.overdue?'overdue':esc(r.status)}</span></td>
    <td><button class="btn small" data-pay="${esc(r.opportunity_id)}" data-type="${r.invoiced>r.received||r.status==='not invoiced'?(r.status==='not invoiced'?'invoice':'receipt'):'receipt'}">${r.status==='not invoiced'?'Invoice':'Receipt'}</button></td></tr>`).join('')||'<tr><td colspan="8" class="empty">No confirmed cash deals at this date.</td></tr>'}
  </tbody></table></div></section>
  <section class="panel" style="margin-top:14px"><h2>Payment ledger</h2>
  ${pays.length?`<div class="tablewrap"><table><thead><tr><th>Date</th><th>Type</th><th>Sponsor</th><th class="num">Amount</th><th>Due</th><th>Reference</th><th></th></tr></thead><tbody>
  ${pays.map(p=>{const o=E.oppById.get(p.opportunity_id)||{};return `<tr><td>${dshort(p.date)}</td><td>${esc(p.type)}</td><td>${esc(o.brand_name||p.opportunity_id)}</td><td class="num">${inrFull(p.amount)}</td><td>${p.due_date?dshort(p.due_date):'–'}</td><td>${esc(p.reference||'')}</td><td><button class="btn small ghost" data-delpay="${esc(p.id)}">Void</button></td></tr>`}).join('')}</tbody></table></div>`
  :'<div class="empty">No invoices or receipts yet. Record the first one to start measuring the north-star metric.</div>'}</section>`;
},

tasks(){
  const F=VIEWS._tf||(VIEWS._tf={owner:'',source:''});
  let ts=(LOCAL.tasks||[]).filter(t=>!t.deleted);
  if(F.owner) ts=ts.filter(t=>t.owner===F.owner); if(F.source) ts=ts.filter(t=>t.source===F.source);
  const today=todayIST();
  const card=t=>{ const c=t.campaign_id&&E.campaignById.get(t.campaign_id), o=t.opportunity_id&&E.oppById.get(t.opportunity_id);
    return `<div class="card"><div class="t">${esc(t.title)}</div><div class="m"><span>${esc(t.owner||'Unassigned')}</span><span style="${t.due&&t.due<today&&t.status!=='done'?'color:var(--stop);font-weight:600':''}">Due ${t.due?dshort(t.due):'–'}</span><span>${esc(t.priority||'medium')} priority</span>${t.source==='AI analyst'?'<span class="chip ai">AI suggested</span>':''}</div>
    ${c||o?`<div class="m" style="margin-top:3px">${c?esc(c.campaign_name):''}${c&&o?', ':''}${o?esc(o.brand_name):''}</div>`:''}${t.notes?`<div class="hint" style="margin-top:4px">${esc(t.notes)}</div>`:''}
    <div class="a">${t.status!=='todo'?`<button class="btn small" data-tmove="${t.id}" data-to="todo">To do</button>`:''}${t.status!=='doing'?`<button class="btn small" data-tmove="${t.id}" data-to="doing">In progress</button>`:''}${t.status!=='done'?`<button class="btn small cash" data-tmove="${t.id}" data-to="done">Complete</button>`:''}<button class="btn small ghost" data-tedit="${t.id}">Edit</button></div></div>`; };
  const col=(st,label)=>{ const items=ts.filter(t=>t.status===st).sort((a,b)=>(a.due||'9')<(b.due||'9')?-1:1); return `<div class="kcol"><h3>${label} <span class="hint">${items.length}</span></h3>${items.map(card).join('')||'<div class="empty">Nothing here.</div>'}</div>`; };
  return `<div class="filters"><button class="btn primary" id="newTask">New task</button>
    <select id="tfOwner" aria-label="Owner"><option value="">All owners</option>${owners().map(o=>`<option ${F.owner===o?'selected':''}>${esc(o)}</option>`).join('')}</select>
    <select id="tfSource" aria-label="Source"><option value="">All sources</option><option ${F.source==='manual'?'selected':''} value="manual">Created manually</option><option ${F.source==='AI analyst'?'selected':''} value="AI analyst">Suggested by AI</option></select></div>
  <div class="kanban">${col('todo','To do')}${col('doing','In progress')}${col('done','Done')}</div>`;
},

plan(){
  const P=E.plan, pm=E.planModel(), tr=E.planTracking();
  const inp=(bid,sc,k,v,step)=>`<input type="number" step="${step}" min="0" value="${v}" data-plan="${bid}|${sc}|${k}" style="width:${k==='avg'||k==='budget'?'92px':'64px'}" aria-label="${k}">`;
  return `<section class="panel"><h2>2026 target model: base ${inr(pm.base.cash)} cash, stretch ${inr(pm.stretch.cash)}</h2>
  <div class="hint">Planning scenario for a Mumbai festival, not source data. Edit any input; the totals, priority ranking, deck numbers and the analyst all read this same model. Stage counts round at each step. Rates are conversion from the previous stage.</div>
  <div class="tablewrap" style="margin-top:10px"><table><thead><tr><th>Bet (base case)</th><th class="num">Prospects</th><th class="num">To conversation</th><th class="num">To proposal</th><th class="num">To signed</th><th class="num">Avg deal ₹</th><th class="num">Deals</th><th class="num">Signed</th><th class="num">Cash</th><th class="num">Budget</th></tr></thead><tbody>
  ${P.bets.map(b=>{const m=pm.bets.find(x=>x.id===b.id);return `<tr><td><strong>${esc(b.name)}</strong><br><span class="hint">${esc(b.owner)}</span></td>
    <td class="num">${inp(b.id,'base','prospects',b.base.prospects,1)}</td><td class="num">${inp(b.id,'base','conv',b.base.conv,0.01)}</td><td class="num">${inp(b.id,'base','prop',b.base.prop,0.01)}</td><td class="num">${inp(b.id,'base','sign',b.base.sign,0.01)}</td><td class="num">${inp(b.id,'base','avg',b.base.avg,5000)}</td>
    <td class="num">${m.base.deals}</td><td class="num">${inr(m.base.signed_value)}</td><td class="num"><strong>${inr(m.base.cash)}</strong></td><td class="num">${inp(b.id,'meta','budget',b.budget,1000)}</td></tr>`}).join('')}
  <tr><td><strong>Total</strong></td><td class="num">${pm.base.prospects}</td><td class="num">${pm.base.conversations}</td><td class="num">${pm.base.proposals}</td><td class="num">–</td><td class="num">avg ${inr(pm.base.avg_deal)}</td><td class="num">${pm.base.deals}</td><td class="num">${inr(pm.base.signed_value)}</td><td class="num"><strong>${inr(pm.base.cash)}</strong></td><td class="num">${inr(pm.budget_total)}</td></tr>
  </tbody></table></div>
  <div class="filters" style="margin-top:12px; align-items:center"><label class="hint">Collection rate, base <input type="number" step="0.01" min="0" max="1" value="${P.collection_base}" data-plan="x|x|collection_base" style="width:70px"></label>
  <label class="hint">Collection rate, stretch <input type="number" step="0.01" min="0" max="1" value="${P.collection_stretch}" data-plan="x|x|collection_stretch" style="width:70px"></label>
  <button class="btn small" id="resetPlan">Reset plan to deck defaults</button></div>
  <div class="hint">Stretch: ${pm.stretch.prospects} prospects, ${pm.stretch.conversations} conversations, ${pm.stretch.proposals} proposals, ${pm.stretch.deals} deals at avg ${inr(pm.stretch.avg_deal)} = ${inr(pm.stretch.signed_value)} signed x ${pctf(P.collection_stretch)} = ${inr(pm.stretch.cash)}.</div></section>
  <div class="grid g2" style="margin-top:14px">
  <section class="panel"><h2>Priority ranking</h2><div class="hint">Score = base cash (₹ lakh) x confidence / effort (team-weeks).</div>
  <div class="tablewrap"><table><thead><tr><th>#</th><th>Bet</th><th class="num">Base cash</th><th class="num">Confidence</th><th class="num">Effort</th><th class="num">Score</th></tr></thead><tbody>
  ${pm.bets.map(b=>`<tr><td>${b.rank}</td><td>${esc(b.name)}</td><td class="num">${inr(b.base.cash)}</td><td class="num">${b.confidence}</td><td class="num">${b.effort_team_weeks}</td><td class="num">${b.priority_score}</td></tr>`).join('')}</tbody></table></div></section>
  <section class="panel"><h2>Plan tracking (2026 campaigns)</h2><div class="hint">Create opportunities under the 2026 plan campaigns and record payments to see actuals against each bet.</div>
  <div class="tablewrap"><table><thead><tr><th>Bet</th><th class="num">Target deals</th><th class="num">Confirmed</th><th class="num">Target cash</th><th class="num">Received</th></tr></thead><tbody>
  ${tr.map(t=>`<tr><td>${esc(t.bet)}</td><td class="num">${t.target_deals}</td><td class="num">${t.confirmed}</td><td class="num">${inr(t.target_cash)}</td><td class="num">${inr(t.cash_received)}</td></tr>`).join('')}</tbody></table></div></section></div>`;
},

data(){
  const q=E.quality, cv=E.coverage(), lg=(LOCAL.log||[]).slice(-25).reverse();
  const n=k=>(LOCAL[k]||[]).filter(x=>!x.deleted).length;
  return `<div class="grid g2">
  <section class="panel"><h2>Data quality checks</h2><table><tbody>
    <tr><td>Interactions</td><td class="num">${q.interactions.raw} rows, ${q.interactions.kept} kept</td><td>${q.interactions.duplicates} duplicate import rows ignored (${esc(q.interactions.duplicate_ids.join(', '))})${q.interactions.conflicts?`, ${q.interactions.conflicts} conflicting rows`:''}</td></tr>
    <tr><td>Qualification history</td><td class="num">${q.qualification.raw} rows, ${q.qualification.kept} kept</td><td>${q.qualification.duplicates} duplicate (${esc(q.qualification.duplicate_ids.join(', '))})</td></tr>
    <tr><td>Opportunity history</td><td class="num">${q.opportunity_history.raw} rows, ${q.opportunity_history.kept} kept</td><td>${q.opportunity_history.duplicates} duplicate (${esc(q.opportunity_history.duplicate_ids.join(', '))})</td></tr>
  </tbody></table>
  <h3>Calculation rules</h3><ul class="insights">${cv.rules.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></section>
  <section class="panel"><h2>What the source can and cannot answer</h2><h3>Available</h3><ul class="insights">${cv.available.map(r=>`<li>${esc(r)}</li>`).join('')}</ul><h3>Not in the source</h3><ul class="insights">${cv.not_in_source.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></section></div>
  <div class="grid g2" style="margin-top:14px">
  <section class="panel"><h2>Log an interaction</h2><div class="hint">Reusing an existing interaction ID with an identical payload is treated as an import retry and ignored; check the counts above.</div>
  <form class="form" id="interForm" style="margin-top:10px">
    <label>Interaction ID (optional)<input name="interaction_id" placeholder="auto"></label>
    <label>Brand<input name="brand" list="brandList" required></label>
    <label>Campaign<select name="campaign">${E.campaigns.map(c=>`<option value="${esc(c.sponsor_campaign_id)}">${esc(c.campaign_name)}</option>`).join('')}</select></label>
    <label>Event<select name="event_type">${['outreach_sent','delivered','replied','meeting_booked','meeting_held','introduction_received','web_inbound','opt_out'].map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label>Outcome<select name="outcome">${['sent','delivered','positive','neutral','not_interested','wrong_contact','scheduled','attended','introduced','interest_submitted','do_not_contact'].map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label>When<input name="occurred_at" type="datetime-local" value="${nowIST().slice(0,16).replace(' ','T')}"></label>
    <div class="actions"><button class="btn primary">Save interaction</button></div></form>
  <datalist id="brandList">${E.brands.map(b=>`<option value="${esc(b.brand_name)}">`).join('')}</datalist></section>
  <section class="panel"><h2>Your changes</h2><p class="hint">Saved in this browser${STORAGE_OK?'':' (storage unavailable: changes last until reload)'}: ${n('oppHistory')} stage updates, ${n('opportunities')} new opportunities, ${n('payments')} payments, ${n('tasks')} tasks, ${n('interactions')} interactions, ${n('qualification')} qualification updates, ${n('campaigns')} new campaigns.</p>
  <div class="filters"><button class="btn" id="copyChanges">Copy changes as JSON</button><button class="btn" id="importChanges">Import changes</button><button class="btn" id="resetAll" style="color:var(--stop)">Reset to original dataset</button></div>
  <h3>Activity log</h3>${lg.length?`<ul class="timeline">${lg.map(l=>`<li><span class="hint">${esc(l.at)}</span><span>${esc(l.msg)}</span></li>`).join('')}</ul>`:'<div class="empty">No changes yet.</div>'}</section></div>`;
}
};

/* ---------- dialogs & forms ---------- */
const dlg=$('#dlg');
function openDlg(title, html, bind){ $('#dlgTitle').textContent=title; $('#dlgBody').innerHTML=html; dlg.showModal(); bind&&bind($('#dlgBody')); }
$('#dlgClose').onclick=()=>dlg.close();
dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close(); });
const formData = f => Object.fromEntries(new FormData(f).entries());
const ownerOpts = sel => owners().map(o=>`<option ${o===sel?'selected':''}>${esc(o)}</option>`).join('');

function taskForm(t={}, onSave){
  const camps=E.campaigns, opps=E.opportunities;
  return `<form class="form" id="tf">
    <label class="full">Task<input name="title" required value="${esc(t.title||'')}"></label>
    <label>Owner<input name="owner" list="ownerList" value="${esc(t.owner||'')}"><datalist id="ownerList">${owners().map(o=>`<option value="${esc(o)}">`).join('')}</datalist></label>
    <label>Due date<input type="date" name="due" value="${esc(t.due||'')}"></label>
    <label>Priority<select name="priority">${['high','medium','low'].map(p=>`<option ${p===(t.priority||'medium')?'selected':''}>${p}</option>`).join('')}</select></label>
    <label>Status<select name="status">${[['todo','To do'],['doing','In progress'],['done','Done']].map(([v,l])=>`<option value="${v}" ${v===(t.status||'todo')?'selected':''}>${l}</option>`).join('')}</select></label>
    <label>Campaign<select name="campaign_id"><option value="">None</option>${camps.map(c=>`<option value="${esc(c.sponsor_campaign_id)}" ${c.sponsor_campaign_id===t.campaign_id?'selected':''}>${esc(c.campaign_name)}</option>`).join('')}</select></label>
    <label>Opportunity<select name="opportunity_id"><option value="">None</option>${opps.map(o=>`<option value="${esc(o.opportunity_id)}" ${o.opportunity_id===t.opportunity_id?'selected':''}>${esc(o.brand_name)} (${esc(o.opportunity_id)})</option>`).join('')}</select></label>
    <label class="full">Notes<textarea name="notes" rows="3">${esc(t.notes||'')}</textarea></label>
    <div class="actions">${t.id?'<button type="button" class="btn ghost" id="tDel" style="color:var(--stop);margin-right:auto">Delete task</button>':''}<button class="btn primary">${t.id?'Save task':'Create task'}</button></div></form>`;
}
function editTask(t={}){
  openDlg(t.id?'Edit task':'New task', taskForm(t), body=>{
    body.querySelector('#tf').onsubmit=e=>{ e.preventDefault(); const d=formData(e.target);
      LOCAL.tasks=LOCAL.tasks||[];
      if(t.id){ Object.assign(LOCAL.tasks.find(x=>x.id===t.id), d, {updated_at:nowIST(), completed_at:d.status==='done'?(t.completed_at||nowIST()):null}); dlg.close(); commit(`Task updated: ${d.title}`,{switchToLatest:false}); }
      else { LOCAL.tasks.push({...d, id:uid('T'), source:t.source||'manual', created_at:nowIST(), updated_at:nowIST(), completed_at:d.status==='done'?nowIST():null}); dlg.close(); commit(`Task created: ${d.title}`,{switchToLatest:false}); }
    };
    const del=body.querySelector('#tDel'); if(del) del.onclick=()=>{ LOCAL.tasks.find(x=>x.id===t.id).deleted=true; dlg.close(); commit(`Task deleted: ${t.title}`,{switchToLatest:false}); };
  });
}

function campaignDialog(id){
  const c=E.campaignById.get(id), r=E.campaignPerformance(ASOF).find(x=>x.campaign_id===id), f=E.funnel(ASOF,id).steps, meta=(LOCAL.campaignMeta||{})[id]||{};
  openDlg(c.campaign_name, `<p>${verdictChip(r.verdict)} ${esc(r.reason)}</p>
    <p class="hint">${esc(c.objective||'')}${c.audience?` Audience: ${esc(c.audience)}.`:''} Owner ${esc(c.owner_name||'–')}.</p>
    ${hbars(f.map(s=>({label:s.stage,value:s.count,cls:s.stage==='Cash received'?'cash':''})),{fmt:v=>String(v)})}
    <p class="hint">Sent ${r.outreach_sent}, replies ${r.replies} (${r.positive_replies} positive), meetings held ${r.meetings_held}, intros/inbound ${r.introductions_or_inbound}, opt-outs ${r.opt_outs}. Win rate after proposal: ${r.win_rate_after_proposal==null?'–':pctf(r.win_rate_after_proposal)} (${esc(r.win_rate_basis)}). Forecast cash ${inr(r.forecast_cash)}.</p>
    <h3>Manage campaign</h3>
    <form class="form" id="cf">
      <label>Status<select name="status">${['planned','active','paused','stopped','completed (2025)'].map(s=>`<option ${s===r.status?'selected':''}>${s}</option>`).join('')}</select></label>
      <label>Owner<input name="owner_name" list="ownerList2" value="${esc(c.owner_name||'')}"><datalist id="ownerList2">${owners().map(o=>`<option value="${esc(o)}">`).join('')}</datalist></label>
      <label>Budget ₹ (user input)<input type="number" name="budget" min="0" value="${esc(meta.budget??c.budget??'')}"></label>
      <label>Spend to date ₹ (user input)<input type="number" name="spend" min="0" value="${esc(meta.spend??'')}"></label>
      <label>Target deals<input type="number" name="target_deals" min="0" value="${esc(meta.target_deals??'')}"></label>
      <label>Target cash ₹<input type="number" name="target_cash" min="0" value="${esc(meta.target_cash??'')}"></label>
      <label class="full">Decision notes<textarea name="notes" rows="2">${esc(meta.notes||'')}</textarea></label>
      <div class="actions"><button type="button" class="btn" id="cTask">Create task for this campaign</button><button class="btn primary">Save campaign</button></div></form>`, body=>{
    body.querySelector('#cf').onsubmit=e=>{ e.preventDefault(); const d=formData(e.target); LOCAL.campaignMeta=LOCAL.campaignMeta||{};
      for(const k of ['budget','spend','target_deals','target_cash']) d[k]=d[k]===''?null:Number(d[k]);
      LOCAL.campaignMeta[id]={...(LOCAL.campaignMeta[id]||{}), ...d}; dlg.close(); commit(`Campaign updated: ${c.campaign_name}`,{switchToLatest:false}); };
    body.querySelector('#cTask').onclick=()=>{ dlg.close(); editTask({campaign_id:id, owner:c.owner_name, title:`${r.verdict}: ${c.campaign_name}`}); };
  });
}
function newCampaign(){
  openDlg('New campaign', `<form class="form" id="nc">
    <label class="full">Campaign name<input name="campaign_name" required></label>
    <label>Channel<select name="channel">${['introduction','web_inbound','email','linkedin','event','other'].map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label>Owner<input name="owner_name" list="ownerList3" required><datalist id="ownerList3">${owners().map(o=>`<option value="${esc(o)}">`).join('')}</datalist></label>
    <label>Budget ₹<input type="number" name="budget" min="0"></label><label>Target deals<input type="number" name="target_deals" min="0"></label>
    <label class="full">Objective<input name="objective"></label>
    <div class="actions"><button class="btn primary">Create campaign</button></div></form>`, body=>{
    body.querySelector('#nc').onsubmit=e=>{ e.preventDefault(); const d=formData(e.target); LOCAL.campaigns=LOCAL.campaigns||[];
      LOCAL.campaigns.push({...d, sponsor_campaign_id:uid('SCX'), budget:d.budget?Number(d.budget):null, target_deals:d.target_deals?Number(d.target_deals):null, status:'active', created_at:nowIST(), origin:'app'});
      dlg.close(); commit(`Campaign created: ${d.campaign_name}`,{switchToLatest:false}); };
  });
}

function oppDialog(id){
  const h=E.opportunityHistory(id), o=E.snapshot('latest').opps.find(x=>x.opportunity_id===id), b=E.brandProfile(o.brand_id);
  const lastQ=b.qualification_history.slice(-1)[0];
  openDlg(`${o.brand_name} (${o.opportunity_id})`, `<p>${stageChip(o.stage)} ${esc(o.campaign_name)}, ${esc(o.support_type)}, ${esc(o.industry||'')}. Proposed ${inrFull(o.proposed_value)}${o.confirmed_value?`, confirmed ${inrFull(o.confirmed_value)}`:''}. Received ${inrFull(o.received)}.</p>
    <h3>Update stage or value</h3>
    <form class="form" id="of">
      <label>Stage<select name="stage">${STAGES.map(s=>`<option value="${s}" ${s===o.stage?'selected':''}>${STAGE_LABEL[s]}</option>`).join('')}</select></label>
      <label>Owner<input name="owner_name" list="ownerList4" value="${esc(o.owner_name||'')}"><datalist id="ownerList4">${owners().map(x=>`<option value="${esc(x)}">`).join('')}</datalist></label>
      <label>Proposed value ₹<input type="number" min="0" name="proposed_value_inr" value="${o.proposed_value}"></label>
      <label>Confirmed value ₹ (only when confirmed)<input type="number" min="0" name="confirmed_value_inr" value="${o.confirmed_value||''}" placeholder="defaults to proposed"></label>
      <label class="full">Note<input name="note" placeholder="Why it changed"></label>
      <div class="actions"><button type="button" class="btn" id="oTask">Create task</button><button type="button" class="btn" id="oPay">Record payment</button><button class="btn primary">Save new version</button></div></form>
    <h3>Brand qualification</h3><p class="hint">Currently ${lastQ?`<strong>${esc(lastQ.status)}</strong> since ${dshort(lastQ.effective_at)}: ${esc(lastQ.reason)}`:'no qualification record'}.</p>
    <form class="form" id="qf"><label>New status<select name="status">${QUAL_STATES.map(s=>`<option ${lastQ&&lastQ.status===s?'selected':''}>${s}</option>`).join('')}</select></label><label>Reason<input name="reason" required></label><div class="actions"><button class="btn">Save qualification</button></div></form>
    <h3>Stage history</h3><ul class="timeline">${h.versions.map(v=>`<li><span class="hint">${esc(v.effective_at)}</span><span>${stageChip(v.stage)} proposed ${inr(v.proposed_value_inr)}${v.confirmed_value_inr?`, confirmed ${inr(v.confirmed_value_inr)}`:''}, ${esc(v.owner||'')}${v.source==='in-app edit'?' <span class="chip ai">in-app</span>':''}</span></li>`).join('')}</ul>
    ${h.payments.length?`<h3>Payments</h3><ul class="timeline">${h.payments.map(p=>`<li><span class="hint">${esc(p.date)}</span><span>${esc(p.type)} ${inrFull(p.amount)}</span></li>`).join('')}</ul>`:''}`, body=>{
    body.querySelector('#of').onsubmit=e=>{ e.preventDefault(); const d=formData(e.target);
      const pv=Number(d.proposed_value_inr||0); let cv=d.stage==='partner_confirmed'?Number(d.confirmed_value_inr||pv):0;
      if(pv<0||cv<0) return toast('Values cannot be negative');
      LOCAL.oppHistory=LOCAL.oppHistory||[];
      LOCAL.oppHistory.push({history_id:uid('APPOH'), opportunity_id:o.opportunity_id, opportunity_name:o.opportunity_name, brand_name:o.brand_name, brand_id:o.brand_id, stage:d.stage, proposed_value_inr:pv, confirmed_value_inr:cv, owner_name:d.owner_name||o.owner_name, owner_id:null, effective_at:nowIST(), app_note:d.note||'in-app edit'});
      dlg.close(); commit(`${o.brand_name}: ${STAGE_LABEL[o.stage]} to ${STAGE_LABEL[d.stage]}${cv?` at ${inr(cv)}`:''}`); };
    body.querySelector('#qf').onsubmit=e=>{ e.preventDefault(); const d=formData(e.target); LOCAL.qualification=LOCAL.qualification||[];
      LOCAL.qualification.push({brand_name:o.brand_name, qualification_status:d.status, reason:d.reason, source_campaign_name:o.campaign_name, effective_at:nowIST(), history_id:uid('APPBQ'), brand_id:o.brand_id, sponsor_campaign_id:o.campaign_id});
      dlg.close(); commit(`${o.brand_name} qualification set to ${d.status}`); };
    body.querySelector('#oTask').onclick=()=>{ dlg.close(); editTask({opportunity_id:o.opportunity_id, campaign_id:o.campaign_id, owner:o.owner_name, title:`Follow up ${o.brand_name}`}); };
    body.querySelector('#oPay').onclick=()=>{ dlg.close(); paymentDialog(o.opportunity_id); };
  });
}
function newOpportunity(){
  openDlg('New opportunity', `<form class="form" id="no">
    <label>Brand (existing or new)<input name="brand" list="brandList2" required><datalist id="brandList2">${E.brands.map(b=>`<option value="${esc(b.brand_name)}">`).join('')}</datalist></label>
    <label>Industry (for new brands)<select name="industry">${['Food and beverage','Consumer products','Mobility','Education','Media','Personal care','Fintech','Other'].map(x=>`<option>${x}</option>`).join('')}</select></label>
    <label>Originating campaign<select name="campaign">${E.campaigns.map(c=>`<option value="${esc(c.sponsor_campaign_id)}">${esc(c.campaign_name)}</option>`).join('')}</select></label>
    <label>Support type<select name="support_type"><option>cash</option><option>in_kind</option></select></label>
    <label>Stage<select name="stage">${OPEN_STAGES.concat(['partner_confirmed']).map(s=>`<option value="${s}">${STAGE_LABEL[s]}</option>`).join('')}</select></label>
    <label>Proposed value ₹<input type="number" min="0" name="value" required></label>
    <label>Owner<input name="owner" list="ownerList5" required><datalist id="ownerList5">${owners().map(x=>`<option value="${esc(x)}">`).join('')}</datalist></label>
    <div class="actions"><button class="btn primary">Create opportunity</button></div></form>`, body=>{
    body.querySelector('#no').onsubmit=e=>{ e.preventDefault(); const d=formData(e.target); const now=nowIST();
      let b=E.brands.find(x=>x.brand_name.toLowerCase()===d.brand.trim().toLowerCase());
      if(!b){ b={brand_name:d.brand.trim(), industry:d.industry, owner_name:d.owner, created_at:now, brand_id:uid('AX'), owner_id:null}; (LOCAL.brands=LOCAL.brands||[]).push(b); }
      const c=E.campaignById.get(d.campaign); const id=uid('OX'); const v=Number(d.value||0);
      (LOCAL.opportunities=LOCAL.opportunities||[]).push({opportunity_name:`${b.brand_name} festival partnership`, brand_name:b.brand_name, primary_contact_name:null, originating_campaign_name:c.campaign_name, support_type:d.support_type, created_at:now, opportunity_id:id, brand_id:b.brand_id, primary_contact_id:null, sponsor_campaign_id:d.campaign});
      (LOCAL.oppHistory=LOCAL.oppHistory||[]).push({history_id:uid('APPOH'), opportunity_id:id, opportunity_name:`${b.brand_name} festival partnership`, brand_name:b.brand_name, brand_id:b.brand_id, stage:d.stage, proposed_value_inr:v, confirmed_value_inr:d.stage==='partner_confirmed'?v:0, owner_name:d.owner, owner_id:null, effective_at:now, app_note:'created in app'});
      dlg.close(); commit(`Opportunity created: ${b.brand_name} (${inr(v)})`); };
  });
}
function paymentDialog(oppId, type){
  const conf=E.snapshot('latest').opps.filter(o=>o.support_type==='cash');
  openDlg('Record invoice or receipt', `<form class="form" id="pf">
    <label class="full">Opportunity<select name="opportunity_id">${conf.sort((a,b)=>a.stage==='partner_confirmed'?-1:1).map(o=>`<option value="${esc(o.opportunity_id)}" ${o.opportunity_id===oppId?'selected':''}>${esc(o.brand_name)} (${esc(STAGE_LABEL[o.stage])}, confirmed ${inr(o.confirmed_value)}, received ${inr(o.received)})</option>`).join('')}</select></label>
    <label>Type<select name="type">${['invoice','receipt','refund'].map(t=>`<option ${t===type?'selected':''}>${t}</option>`).join('')}</select></label>
    <label>Amount ₹<input type="number" name="amount" min="1" required></label>
    <label>Date<input type="date" name="date" value="${todayIST()}" required></label>
    <label>Due date (invoices)<input type="date" name="due_date"></label>
    <label class="full">Reference (UTR, invoice no.)<input name="reference"></label>
    <div class="actions"><button class="btn cash">Save to ledger</button></div></form><p class="hint">Receipts on deals that are not confirmed, or above the confirmed value, are blocked so the north-star metric stays reconcilable.</p>`, body=>{
    const f=body.querySelector('#pf');
    const fill=()=>{ const o=conf.find(x=>x.opportunity_id===f.opportunity_id.value); if(o&&!f.amount.value) f.amount.value=Math.max(0,(o.confirmed_value||o.proposed_value)-o.received)||''; };
    f.opportunity_id.onchange=()=>{f.amount.value='';fill();}; fill();
    f.onsubmit=e=>{ e.preventDefault(); const d=formData(f); d.amount=Number(d.amount); const o=conf.find(x=>x.opportunity_id===d.opportunity_id);
      if(!(d.amount>0)) return toast('Enter an amount above zero');
      if(d.type==='receipt'){ if(o.stage!=='partner_confirmed') return toast('Confirm the deal before recording cash received');
        if(o.received+d.amount>o.confirmed_value) return toast(`Receipt exceeds confirmed value; outstanding is ${inrFull(o.confirmed_value-o.received)}`); }
      if(d.type==='refund' && d.amount>o.received) return toast('Refund exceeds cash received');
      (LOCAL.payments=LOCAL.payments||[]).push({...d, id:uid('PAY'), created_at:nowIST()});
      dlg.close(); commit(`${d.type} of ${inrFull(d.amount)} recorded for ${o.brand_name}`); };
  });
}

/* ---------- render & events ---------- */
const TITLES={overview:'Overview',campaigns:'Campaigns',pipeline:'Pipeline',collections:'Collections',tasks:'Tasks',plan:'2026 plan',data:'Data and rules'};
function render(){
  document.querySelectorAll('nav.side button[data-view]').forEach(b=>{ if(b.dataset.view===VIEW) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
  $('#title').textContent=TITLES[VIEW]||'';
  $('#view').innerHTML=VIEWS[VIEW]();
  bindView();
}
function bindView(){
  const v=$('#view');
  v.querySelectorAll('[data-camp]').forEach(r=>r.onclick=()=>campaignDialog(r.dataset.camp));
  v.querySelectorAll('[data-opp]').forEach(r=>r.onclick=()=>oppDialog(r.dataset.opp));
  v.querySelectorAll('[data-ask]').forEach(b=>b.onclick=()=>{ openChat(); window.askAnalyst&&window.askAnalyst(b.dataset.ask); });
  const on=(id,fn)=>{ const el=v.querySelector('#'+id); if(el) el.onclick=fn; };
  on('newCamp',newCampaign); on('newOpp',newOpportunity); on('newPay',()=>paymentDialog()); on('newTask',()=>editTask());
  v.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>paymentDialog(b.dataset.pay,b.dataset.type));
  v.querySelectorAll('[data-delpay]').forEach(b=>b.onclick=()=>{ const p=LOCAL.payments.find(x=>x.id===b.dataset.delpay); p.deleted=true; commit(`Payment voided: ${p.type} ${inrFull(p.amount)}`,{switchToLatest:false}); });
  v.querySelectorAll('[data-tmove]').forEach(b=>b.onclick=()=>{ const t=LOCAL.tasks.find(x=>x.id===b.dataset.tmove); t.status=b.dataset.to; t.updated_at=nowIST(); t.completed_at=t.status==='done'?nowIST():null; commit(`Task moved to ${({todo:'To do',doing:'In progress',done:'Done'})[t.status]}: ${t.title}`,{switchToLatest:false}); });
  v.querySelectorAll('[data-tedit]').forEach(b=>b.onclick=()=>editTask(LOCAL.tasks.find(x=>x.id===b.dataset.tedit)));
  if(VIEW==='pipeline'){ const F=VIEWS._pf; const s=v.querySelector('#pfStage'),c=v.querySelector('#pfCamp'),o=v.querySelector('#pfOwner'),q=v.querySelector('#pfQ');
    s.value=F.stage; c.value=F.campaign; o.value=F.owner;
    s.onchange=()=>{F.stage=s.value;render();}; c.onchange=()=>{F.campaign=c.value;render();}; o.onchange=()=>{F.owner=o.value;render();};
    q.oninput=()=>{F.q=q.value; clearTimeout(q._t); q._t=setTimeout(()=>{render(); const n=$('#pfQ'); n.focus(); n.setSelectionRange(n.value.length,n.value.length);},250);}; }
  if(VIEW==='tasks'){ const F=VIEWS._tf; v.querySelector('#tfOwner').onchange=e=>{F.owner=e.target.value;render();}; v.querySelector('#tfSource').onchange=e=>{F.source=e.target.value;render();}; }
  if(VIEW==='plan'){
    v.querySelectorAll('[data-plan]').forEach(inp=>inp.onchange=()=>{ const [bid,sc,k]=inp.dataset.plan.split('|'); const val=Number(inp.value);
      if(isNaN(val)||val<0) return toast('Enter a number of zero or more');
      const P=LOCAL.plan||JSON.parse(JSON.stringify(DEFAULT_PLAN)); LOCAL.plan=P;
      if(bid==='x') P[k]=Math.min(1,val); else { const b=P.bets.find(x=>x.id===bid); if(sc==='meta') b[k]=val; else b[sc][k]=val; }
      commit(`Plan input changed: ${k}`,{switchToLatest:false}); });
    on('resetPlan',()=>{ delete LOCAL.plan; commit('Plan reset to deck defaults',{switchToLatest:false}); });
  }
  if(VIEW==='data'){
    v.querySelector('#interForm').onsubmit=e=>{ e.preventDefault(); const d=formData(e.target);
      const b=E.brands.find(x=>x.brand_name.toLowerCase()===d.brand.trim().toLowerCase()); if(!b) return toast('Pick an existing brand');
      const c=E.campaignById.get(d.campaign); const id=(d.interaction_id||'').trim();
      const existing=id&&E.interactions.find(i=>i.interaction_id===id);
      const row=existing? {...existing} : {brand_name:b.brand_name, contact_name:null, campaign_name:c.campaign_name, channel:c.channel, event_type:d.event_type, outcome:d.outcome, summary:'Logged in SponsorOS.', occurred_at:d.occurred_at.replace('T',' ')+':00', interaction_id:id||uid('SIX'), attempt_id:uid('SAX'), origin_interaction_id:null, brand_id:b.brand_id, contact_id:null, sponsor_campaign_id:c.sponsor_campaign_id, owner_id:null};
      (LOCAL.interactions=LOCAL.interactions||[]).push(row);
      commit(existing?`Interaction ${id} already exists; the identical copy was stored and is ignored as an import retry`:`Interaction logged for ${b.brand_name}`,{switchToLatest:!existing}); };
    on('copyChanges',async()=>{ try{ await navigator.clipboard.writeText(JSON.stringify(LOCAL,null,1)); toast('Changes copied as JSON'); }catch(e){ openDlg('Your changes (JSON)',`<textarea style="width:100%;height:50vh">${esc(JSON.stringify(LOCAL,null,1))}</textarea>`); } });
    on('importChanges',()=>openDlg('Import changes',`<p class="hint">Paste JSON copied from SponsorOS. This replaces your current changes; the source dataset is untouched.</p><textarea id="imp" style="width:100%;height:40vh"></textarea><div class="filters" style="margin-top:8px"><button class="btn primary" id="impGo">Import</button></div>`,body=>{
      body.querySelector('#impGo').onclick=()=>{ try{ const d=JSON.parse(body.querySelector('#imp').value); if(typeof d!=='object'||Array.isArray(d)) throw 0; LOCAL=d; dlg.close(); commit('Changes imported'); }catch(e){ toast('That is not valid SponsorOS JSON'); } }; }));
    on('resetAll',()=>{ if(!confirm('Remove all your changes (tasks, payments, edits) and return to the original dataset?')) return; LOCAL={}; commit('Reset to original dataset'); });
  }
}
document.querySelectorAll('nav.side button[data-view]').forEach(b=>b.onclick=()=>{ if(b.dataset.view==='chat'){ openChat(); return; } go(b.dataset.view); });
function go(v){ VIEW=v; if(location.hash!=='#'+v) history.replaceState(null,'','#'+v); render(); window.scrollTo(0,0); }
window.addEventListener('hashchange',()=>{ const h=location.hash.slice(1); if(VIEWS[h]&&h!==VIEW){ VIEW=h; render(); } });
$('#asofSel').onchange=e=>{ const v=e.target.value; if(v==='custom'){ $('#asofDate').hidden=false; $('#asofDate').value=ASOF!=='latest'?ASOF:'2025-03-15'; ASOF=$('#asofDate').value; } else { $('#asofDate').hidden=true; ASOF=v; } render(); };
$('#asofDate').onchange=e=>{ if(e.target.value){ ASOF=e.target.value; render(); } };
function openChat(){ $('#app').classList.add('chat-open'); setTimeout(()=>$('#chatInput').focus(),50); }
$('#openChat').onclick=openChat; $('#closeChat').onclick=()=>$('#app').classList.remove('chat-open');
window.SponsorOS={E, get ASOF(){return ASOF;}, get VIEW(){return VIEW;}, get LOCAL(){return LOCAL;}, commit, inr, inrFull, esc, uid, go, editTask};
(function init(){ const h=location.hash.slice(1); if(VIEWS[h]) VIEW=h; render(); pullRemote(); })();
