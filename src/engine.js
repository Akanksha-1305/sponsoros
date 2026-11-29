/* SponsorOS analytics engine — every number shown in the UI or given to the AI comes from here.
   Rules (from the source Read me): end-of-day IST cutoffs, latest full-state version per entity,
   identical source IDs are import retries, confirmed value is not cash. */
const STAGES = ['prospecting','contacted','proposal_sent','negotiating','partner_confirmed','lost','withdrawn'];
const OPEN_STAGES = ['prospecting','contacted','proposal_sent','negotiating'];
const PROPOSAL_PLUS = ['proposal_sent','negotiating','partner_confirmed'];
const CLOSED_STAGES = ['partner_confirmed','lost','withdrawn'];
const QUAL_STATES = ['unreviewed','engaged','qualified','unqualified','dormant'];
const STAGE_LABEL = {prospecting:'Prospecting',contacted:'Contacted',proposal_sent:'Proposal sent',negotiating:'Negotiating',partner_confirmed:'Confirmed',lost:'Lost',withdrawn:'Withdrawn'};
const FESTIVAL_EVE = '2025-04-11';

/* 2026 plan layer: the five bets from the strategy deck. These are assumptions, not source data. */
const DEFAULT_PLAN = {
  festival: 'CampusFest 2026, Mumbai (planning scenario)',
  plan_start: '2026-01-05', festival_date: '2026-03-14',
  collection_base: 0.75, collection_stretch: 0.85,
  bets: [
    {id:'P01', name:'Alumni & partner introductions', channel:'introduction', owner:'Riya Kapoor', budget:20000, confidence:0.7, effort:4,
     base:{prospects:40, conv:0.75, prop:0.60, sign:0.60, avg:110000}, stretch:{prospects:60, conv:0.75, prop:0.60, sign:0.60, avg:120000}},
    {id:'P02', name:'Creator-led sponsor referrals', channel:'introduction', owner:'Nisha Rao', budget:30000, confidence:0.6, effort:4,
     base:{prospects:40, conv:0.70, prop:0.55, sign:0.55, avg:100000}, stretch:{prospects:60, conv:0.70, prop:0.55, sign:0.55, avg:110000}},
    {id:'P03', name:'Sponsor-intent microsite (inbound)', channel:'web_inbound', owner:'Kabir Shah', budget:45000, confidence:0.5, effort:5,
     base:{prospects:35, conv:0.68, prop:0.55, sign:0.55, avg:95000}, stretch:{prospects:50, conv:0.68, prop:0.55, sign:0.55, avg:105000}},
    {id:'P04', name:'AI-scored targeted outbound (test)', channel:'email', owner:'Kabir Shah', budget:30000, confidence:0.3, effort:4,
     base:{prospects:150, conv:0.24, prop:0.60, sign:0.12, avg:100000}, stretch:{prospects:200, conv:0.24, prop:0.60, sign:0.12, avg:100000}},
    {id:'P05', name:'Category sponsor syndicates', channel:'introduction', owner:'Riya Kapoor', budget:25000, confidence:0.4, effort:5,
     base:{prospects:20, conv:0.60, prop:0.60, sign:0.45, avg:75000}, stretch:{prospects:30, conv:0.60, prop:0.60, sign:0.45, avg:85000}}
  ]
};

function nowIST(){ return new Date(Date.now()+330*60000).toISOString().slice(0,19).replace('T',' '); }
function todayIST(){ return nowIST().slice(0,10); }
function cutoffOf(asOf){ return (!asOf || asOf==='latest') ? '9999-12-31 23:59:59' : asOf+' 23:59:59'; }
function sum(a,f){ const g=typeof f==='string'?(x=>x[f]):(f||(x=>x)); let s=0; for(const x of a) s+=Number(g(x))||0; return s; }
function groupBy(a,k){ const m=new Map(); for(const x of a){ const key=typeof k==='function'?k(x):x[k]; if(!m.has(key)) m.set(key,[]); m.get(key).push(x);} return m; }
function pct(n,d){ return d? n/d : null; }
function round1(x){ return Math.round(x*10)/10; }
function lakh(v){ return v==null? null : Math.round(v/1000)/100; }

class Engine {
  constructor(src, local){ this.src=src; this.setLocal(local); }
  setLocal(local){ this.local=local; this.version=(this.version||0)+1; this._cache=new Map(); this._build(); }

  _dedupe(rows, idKey){
    const seen=new Map(), out=[], dupes=[], conflicts=[];
    for(const r of rows){
      const id=r[idKey];
      if(id==null){ out.push(r); continue; }
      if(seen.has(id)){
        const same = JSON.stringify(seen.get(id))===JSON.stringify(r);
        (same?dupes:conflicts).push(r);
        continue;
      }
      seen.set(id,r); out.push(r);
    }
    return {rows:out, dupes, conflicts};
  }
  _build(){
    const S=this.src, L=this.local;
    this.plan = L.plan || DEFAULT_PLAN;
    const planCamps = this.plan.bets.map(b=>({sponsor_campaign_id:b.id, campaign_name:b.name, channel:b.channel, owner_name:b.owner, objective:'2026 plan bet (assumption)',
      budget:b.budget, status:'planned', origin:'plan', planned_start_at:this.plan.plan_start+' 09:00:00', planned_end_at:this.plan.festival_date+' 09:00:00'}));
    const campaigns = S.campaigns.map(c=>({...c, origin:'source'})).concat(planCamps)
      .concat((L.campaigns||[]).map(c=>({...c, origin:c.origin||'app'})));
    const meta = L.campaignMeta||{};
    this.campaigns = campaigns.map(c=>({...c, ...(meta[c.sponsor_campaign_id]||{})}));
    this.campaignById = new Map(this.campaigns.map(c=>[c.sponsor_campaign_id,c]));
    this.brands = S.brands.concat(L.brands||[]);
    this.brandById = new Map(this.brands.map(b=>[b.brand_id,b]));
    this.contacts = S.contacts.concat(L.contacts||[]);
    const I=this._dedupe(S.interactions.concat(L.interactions||[]),'interaction_id');
    const Q=this._dedupe(S.qualification.concat(L.qualification||[]),'history_id');
    const H=this._dedupe(S.opportunity_history.concat(L.oppHistory||[]),'history_id');
    this.interactions=I.rows; this.qualification=Q.rows; this.oppHistory=H.rows;
    this.quality = {
      interactions:{raw:S.interactions.length+(L.interactions||[]).length, kept:I.rows.length, duplicates:I.dupes.length, conflicts:I.conflicts.length, duplicate_ids:[...new Set(I.dupes.map(r=>r.interaction_id))]},
      qualification:{raw:S.qualification.length+(L.qualification||[]).length, kept:Q.rows.length, duplicates:Q.dupes.length, duplicate_ids:[...new Set(Q.dupes.map(r=>r.history_id))]},
      opportunity_history:{raw:S.opportunity_history.length+(L.oppHistory||[]).length, kept:H.rows.length, duplicates:H.dupes.length, duplicate_ids:[...new Set(H.dupes.map(r=>r.history_id))]}
    };
    this.opportunities = S.opportunities.concat(L.opportunities||[]);
    this.oppById = new Map(this.opportunities.map(o=>[o.opportunity_id,o]));
    this.payments = (L.payments||[]).filter(p=>!p.deleted);
    this.tasks = L.tasks||[];
    this.targets = S.targets;
    this.event = S.event[0];
  }

  _latest(rows, key, tsKey, cut){
    const m=new Map();
    for(const r of rows){ if(r[tsKey]>cut) continue; const p=m.get(r[key]);
      if(!p || r[tsKey]>p[tsKey] || (r[tsKey]===p[tsKey] && String(r.history_id)>String(p.history_id))) m.set(r[key],r); }
    return m;
  }

  /* One consistent snapshot of the world as of end of a day (IST). */
  snapshot(asOf='latest'){
    const k='snap:'+asOf; if(this._cache.has(k)) return this._cache.get(k);
    const cut=cutoffOf(asOf);
    const inter=this.interactions.filter(i=>i.occurred_at<=cut);
    const qualLatest=this._latest(this.qualification,'brand_id','effective_at',cut);
    const hist=this.oppHistory.filter(h=>h.effective_at<=cut);
    const oppLatest=this._latest(hist,'opportunity_id','effective_at',cut);
    const histByOpp=groupBy(hist,'opportunity_id');
    const pays=this.payments.filter(p=>p.date+' 00:00:00'<=cut);
    const payByOpp=groupBy(pays,'opportunity_id');
    const opps=[];
    for(const o of this.opportunities){
      if(o.created_at>cut) continue;
      const v=oppLatest.get(o.opportunity_id); const hs=(histByOpp.get(o.opportunity_id)||[]).slice().sort((a,b)=>a.effective_at<b.effective_at?-1:1);
      const ever=new Set(hs.map(h=>h.stage));
      const p=payByOpp.get(o.opportunity_id)||[];
      const received=sum(p.filter(x=>x.type==='receipt'),'amount')-sum(p.filter(x=>x.type==='refund'),'amount');
      const invoiced=sum(p.filter(x=>x.type==='invoice'),'amount');
      const stage=v?v.stage:'prospecting';
      const camp=this.campaignById.get(o.sponsor_campaign_id)||{};
      const brand=this.brandById.get(o.brand_id)||{};
      const firstConfirm=hs.find(h=>h.stage==='partner_confirmed');
      opps.push({
        opportunity_id:o.opportunity_id, opportunity_name:o.opportunity_name, brand_id:o.brand_id, brand_name:o.brand_name||brand.brand_name,
        industry:brand.industry||null, campaign_id:o.sponsor_campaign_id, campaign_name:camp.campaign_name||o.originating_campaign_name,
        support_type:o.support_type, created_at:o.created_at, stage, owner_name:v?v.owner_name:null,
        proposed_value:v?Number(v.proposed_value_inr||0):0, confirmed_value:v?Number(v.confirmed_value_inr||0):0,
        last_update:v?v.effective_at:o.created_at, versions:hs.length,
        reached_proposal:[...ever].some(s=>PROPOSAL_PLUS.includes(s)),
        ever_confirmed:ever.has('partner_confirmed'), reversed: ever.has('partner_confirmed') && stage!=='partner_confirmed',
        first_confirmed_at:firstConfirm?firstConfirm.effective_at:null,
        days_to_confirm:firstConfirm? Math.round((new Date(firstConfirm.effective_at.replace(' ','T'))-new Date(o.created_at.replace(' ','T')))/864e5):null,
        invoiced, received
      });
    }
    const target=this.targets.filter(t=>t.effective_at<=cut).sort((a,b)=>a.effective_at<b.effective_at?-1:1).pop()||null;
    const snap={asOf, cut, inter, qualLatest, opps, pays, target};
    this._cache.set(k,snap); return snap;
  }

  _isConversation(i){ return i.outcome==='positive' || ['meeting_held','introduction_received','web_inbound'].includes(i.event_type); }

  /* Win rate = confirmed / opportunities that reached proposal (per campaign when >=3 reached proposal, else overall). */
  _campaignWinRates(snap){
    const reached=snap.opps.filter(o=>o.reached_proposal);
    const overall=pct(reached.filter(o=>o.stage==='partner_confirmed').length, reached.length);
    const m=new Map();
    for(const [cid,rows] of groupBy(reached,'campaign_id')){
      const won=rows.filter(o=>o.stage==='partner_confirmed').length;
      m.set(cid,{won,closed:rows.length,rate:rows.length>=3?won/rows.length:overall, basis:rows.length>=3?'this campaign: confirmed / reached proposal':'overall rate (fewer than 3 proposals in this campaign)'});
    }
    return {overall, byCampaign:m};
  }

  overview(asOf='latest'){
    const k='ov:'+asOf; if(this._cache.has(k)) return this._cache.get(k);
    const s=this.snapshot(asOf); const cut=s.cut;
    const brandsInScope=this.brands.filter(b=>b.created_at<=cut).length;
    const touched=new Set(s.inter.map(i=>i.brand_id));
    const conv=new Set(s.inter.filter(i=>this._isConversation(i)).map(i=>i.brand_id));
    const mtg=new Set(s.inter.filter(i=>i.event_type==='meeting_held').map(i=>i.brand_id));
    const qualCounts={}; for(const q of QUAL_STATES) qualCounts[q]=0;
    for(const v of s.qualLatest.values()) qualCounts[v.qualification_status]=(qualCounts[v.qualification_status]||0)+1;
    const conf=s.opps.filter(o=>o.stage==='partner_confirmed');
    const confCash=conf.filter(o=>o.support_type==='cash'); const confKind=conf.filter(o=>o.support_type!=='cash');
    const open=s.opps.filter(o=>OPEN_STAGES.includes(o.stage));
    const stageCounts={}; for(const st of STAGES) stageCounts[st]=0; for(const o of s.opps) stageCounts[o.stage]++;
    const received=sum(s.pays.filter(p=>p.type==='receipt'),'amount')-sum(s.pays.filter(p=>p.type==='refund'),'amount');
    const invoiced=sum(s.pays.filter(p=>p.type==='invoice'),'amount');
    const confirmedCashValue=sum(confCash,'confirmed_value');
    const outstanding=sum(confCash,o=>Math.max(0,o.confirmed_value-o.received));
    const wr=this._campaignWinRates(s);
    const coll=this.plan.collection_base;
    const openCash=open.filter(o=>o.support_type==='cash');
    const openWeighted=sum(openCash,o=>o.proposed_value*((wr.byCampaign.get(o.campaign_id)||{rate:wr.overall}).rate||0));
    const forecast=received + outstanding*coll + openWeighted*coll;
    const out={
      as_of: asOf==='latest'?'latest (all records incl. in-app edits)':asOf+' (end of day IST)',
      brands_in_scope:brandsInScope, brands_touched:touched.size, brands_with_conversation:conv.size, brands_with_meeting_held:mtg.size,
      qualification:qualCounts, qualified_brands:qualCounts.qualified,
      opportunities:s.opps.length, opportunities_reached_proposal:s.opps.filter(o=>o.reached_proposal).length,
      stage_counts:stageCounts,
      confirmed_partnerships:conf.length, confirmed_value:sum(conf,'confirmed_value'),
      confirmed_cash_deals:confCash.length, confirmed_cash_value:confirmedCashValue,
      confirmed_in_kind_deals:confKind.length, confirmed_in_kind_value:sum(confKind,'confirmed_value'),
      avg_confirmed_cash_deal: confCash.length? Math.round(confirmedCashValue/confCash.length):null,
      reversed_confirmations:s.opps.filter(o=>o.reversed).map(o=>({opportunity_id:o.opportunity_id,brand:o.brand_name,stage_now:o.stage})),
      open_opportunities:open.length, open_proposed_value:sum(open,'proposed_value'),
      lost_or_withdrawn:stageCounts.lost+stageCounts.withdrawn,
      cash_invoiced:invoiced, cash_received:received, payment_records:s.pays.length,
      confirmed_cash_not_yet_received:outstanding,
      forecast_cash:Math.round(forecast),
      forecast_method:`received + outstanding confirmed cash x ${Math.round(coll*100)}% collection assumption + open cash pipeline x campaign historical win rate x ${Math.round(coll*100)}%`,
      win_rate_after_proposal_overall:wr.overall,
      target: s.target? {version:s.target.target_version, effective_at:s.target.effective_at, qualified_brands_goal:s.target.qualified_brands_goal, confirmed_partnerships_goal:s.target.confirmed_partnerships_goal}:null
    };
    this._cache.set(k,out); return out;
  }

  funnel(asOf='latest', campaignId=null){
    const s=this.snapshot(asOf);
    const inter=campaignId? s.inter.filter(i=>i.sponsor_campaign_id===campaignId):s.inter;
    const opps=campaignId? s.opps.filter(o=>o.campaign_id===campaignId):s.opps;
    let qual=0; for(const v of s.qualLatest.values()) if(v.qualification_status==='qualified' && (!campaignId||v.sponsor_campaign_id===campaignId)) qual++;
    const conf=opps.filter(o=>o.stage==='partner_confirmed');
    const confCash=conf.filter(o=>o.support_type==='cash');
    const pays=s.pays.filter(p=>opps.some(o=>o.opportunity_id===p.opportunity_id));
    const invoicedOpps=new Set(pays.filter(p=>p.type==='invoice').map(p=>p.opportunity_id));
    const paidOpps=new Set(opps.filter(o=>o.received>0).map(o=>o.opportunity_id));
    const steps=[
      {stage:'Brands touched', count:new Set(inter.map(i=>i.brand_id)).size, unit:'brands'},
      {stage:'Real conversation', count:new Set(inter.filter(i=>this._isConversation(i)).map(i=>i.brand_id)).size, unit:'brands', note:'positive reply, meeting held, introduction or inbound form'},
      {stage:'Qualified', count:qual, unit:'brands', note:'latest qualification = qualified (by source campaign)'},
      {stage:'Opportunities', count:opps.length, unit:'opportunities'},
      {stage:'Proposal reached', count:opps.filter(o=>o.reached_proposal).length, unit:'opportunities'},
      {stage:'Confirmed', count:conf.length, unit:'opportunities', value:sum(conf,'confirmed_value')},
      {stage:'Confirmed (cash)', count:confCash.length, unit:'opportunities', value:sum(confCash,'confirmed_value')},
      {stage:'Invoiced', count:invoicedOpps.size, unit:'opportunities', value:sum(pays.filter(p=>p.type==='invoice'),'amount')},
      {stage:'Cash received', count:paidOpps.size, unit:'opportunities', value:sum(pays.filter(p=>p.type==='receipt'),'amount')-sum(pays.filter(p=>p.type==='refund'),'amount')}
    ];
    for(let i=1;i<steps.length;i++) steps[i].rate_from_previous = steps[i-1].count? round1(100*steps[i].count/steps[i-1].count)/100 : null;
    return {as_of:asOf, campaign:campaignId, steps, note:'Brand-level and opportunity-level populations differ; rates between them are indicative, not a matched cohort.'};
  }

  campaignPerformance(asOf='latest'){
    const k='cp:'+asOf; if(this._cache.has(k)) return this._cache.get(k);
    const s=this.snapshot(asOf); const wr=this._campaignWinRates(s); const coll=this.plan.collection_base;
    const interBy=groupBy(s.inter,'sponsor_campaign_id'); const oppBy=groupBy(s.opps,'campaign_id');
    const qualBy=new Map(); for(const v of s.qualLatest.values()) if(v.qualification_status==='qualified') qualBy.set(v.sponsor_campaign_id,(qualBy.get(v.sponsor_campaign_id)||0)+1);
    const rows=this.campaigns.map(c=>{
      const id=c.sponsor_campaign_id; const I=interBy.get(id)||[]; const O=oppBy.get(id)||[];
      const touched=new Set(I.map(i=>i.brand_id)).size;
      const attempts=new Set(I.map(i=>i.attempt_id)).size;
      const sent=I.filter(i=>i.event_type==='outreach_sent').length;
      const replies=I.filter(i=>i.event_type==='replied').length;
      const positive=I.filter(i=>i.outcome==='positive').length;
      const meetings=I.filter(i=>i.event_type==='meeting_held').length;
      const intros=I.filter(i=>['introduction_received','web_inbound'].includes(i.event_type)).length;
      const optouts=I.filter(i=>i.event_type==='opt_out').length;
      const conv=new Set(I.filter(i=>this._isConversation(i)).map(i=>i.brand_id)).size;
      const conf=O.filter(o=>o.stage==='partner_confirmed');
      const confCash=conf.filter(o=>o.support_type==='cash');
      const open=O.filter(o=>OPEN_STAGES.includes(o.stage));
      const w=wr.byCampaign.get(id)||{rate:wr.overall,closed:0,won:0,basis:'overall rate (no proposals yet)'};
      const received=sum(O,'received');
      const spend=c.spend!=null&&c.spend!==''?Number(c.spend):null;
      const budget=c.budget!=null&&c.budget!==''?Number(c.budget):null;
      const r={
        campaign_id:id, campaign_name:c.campaign_name, channel:c.channel, owner:c.owner_name, origin:c.origin, status:c.status||(c.origin==='source'?'completed (2025)':'planned'),
        budget, spend, brands_touched:touched, attempts, outreach_sent:sent, replies, positive_replies:positive, meetings_held:meetings,
        introductions_or_inbound:intros, opt_outs:optouts, brands_with_conversation:conv, qualified_brands:qualBy.get(id)||0,
        opportunities:O.length, reached_proposal:O.filter(o=>o.reached_proposal).length,
        confirmed:conf.length, confirmed_value:sum(conf,'confirmed_value'), confirmed_cash_value:sum(confCash,'confirmed_value'),
        reversed:O.filter(o=>o.reversed).length,
        lost_or_withdrawn:O.filter(o=>o.stage==='lost'||o.stage==='withdrawn').length,
        open_opportunities:open.length, open_proposed_value:sum(open,'proposed_value'),
        cash_received:received,
        win_rate_after_proposal:w.closed? w.won/w.closed : null, win_rate_basis:w.basis,
        forecast_cash:Math.round(received + sum(confCash,o=>Math.max(0,o.confirmed_value-o.received))*coll + sum(open.filter(o=>o.support_type==='cash'),o=>o.proposed_value)*(w.rate||0)*coll),
        positive_reply_rate: sent? positive/sent : null,
        conversation_rate: touched? conv/touched : null,
        brand_to_confirmed_rate: touched? conf.length/touched : null,
        confirmed_value_per_brand_touched: touched? Math.round(sum(conf,'confirmed_value')/touched):null,
        cost_per_confirmed: spend!=null && conf.length? Math.round(spend/conf.length): null,
        target_deals:c.target_deals!=null&&c.target_deals!==''?Number(c.target_deals):null,
        target_cash:c.target_cash!=null&&c.target_cash!==''?Number(c.target_cash):null
      };
      Object.assign(r, this._verdict(r));
      return r;
    });
    this._cache.set(k,rows); return rows;
  }

  /* Scale / change / stop rules. Same thresholds as Slide 3; they trigger review, not causal claims. */
  _verdict(r){
    const isIntro=['introduction','web_inbound'].includes(r.channel);
    if(r.brands_touched<10 && r.opportunities<3) return {verdict:'Too early', reason:`Only ${r.brands_touched} brands touched and ${r.opportunities} opportunities; keep testing.`};
    if(r.confirmed===0 && r.opportunities>=5) return {verdict:'Stop or rework', reason:`${r.opportunities} opportunities, 0 confirmed${r.reversed?` (${r.reversed} confirmation reversed)`:''}; ${r.brands_touched} brands touched.`};
    if(!isIntro && r.outreach_sent>=100 && r.positive_reply_rate!=null && r.positive_reply_rate<0.03) return {verdict:'Stop', reason:`Positive reply rate ${(r.positive_reply_rate*100).toFixed(1)}% after ${r.outreach_sent} sends (stop trigger <3%).`};
    if(r.brand_to_confirmed_rate!=null && r.brand_to_confirmed_rate>=0.25 && r.confirmed>=3) return {verdict:'Scale', reason:`${r.confirmed} confirmed from ${r.brands_touched} brands (${Math.round(r.brand_to_confirmed_rate*100)}% brand-to-deal); test whether the prospect pool can grow without diluting quality.`};
    return {verdict:'Change', reason:`${r.confirmed} confirmed from ${r.brands_touched} brands; diagnose the weakest stage before adding volume.`};
  }

  bottlenecks(asOf='latest'){
    const all=this.funnel(asOf).steps; const base={};
    const keyRates=f=>({ 'touched→conversation':pct(f[1].count,f[0].count), 'conversation→opportunity':pct(f[3].count,f[1].count), 'opportunity→proposal':pct(f[4].count,f[3].count), 'proposal→confirmed':pct(f[5].count,f[4].count) });
    const overall=keyRates(all);
    return this.campaigns.map(c=>{
      const f=this.funnel(asOf,c.sponsor_campaign_id).steps; if(!f[0].count && !f[3].count) return null;
      const r=keyRates(f); let worst=null;
      for(const [k,v] of Object.entries(r)){ if(v==null||overall[k]==null) continue; const gap=v-overall[k]; if(!worst||gap<worst.gap) worst={stage:k,rate:v,overall:overall[k],gap}; }
      return {campaign_id:c.sponsor_campaign_id, campaign_name:c.campaign_name, rates:r, weakest_stage_vs_overall:worst&&worst.gap<0?worst:null};
    }).filter(Boolean).concat([{campaign_id:'ALL', campaign_name:'All campaigns', rates:overall}]);
  }

  weekly(asOf='latest'){
    const s=this.snapshot(asOf); const wk=d=>{ const dt=new Date(d.slice(0,10)+'T00:00:00Z'); const day=(dt.getUTCDay()+6)%7; dt.setUTCDate(dt.getUTCDate()-day); return dt.toISOString().slice(0,10); };
    const m=new Map(); const get=w=>{ if(!m.has(w)) m.set(w,{week_start:w,outreach_sent:0,positive_replies:0,meetings_held:0,confirmations:0,confirmed_value:0}); return m.get(w); };
    for(const i of s.inter){ const r=get(wk(i.occurred_at)); if(i.event_type==='outreach_sent') r.outreach_sent++; if(i.outcome==='positive') r.positive_replies++; if(i.event_type==='meeting_held') r.meetings_held++; }
    for(const o of s.opps){ if(o.first_confirmed_at){ const r=get(wk(o.first_confirmed_at)); r.confirmations++; r.confirmed_value+= (this.oppHistory.find(h=>h.opportunity_id===o.opportunity_id&&h.stage==='partner_confirmed'&&h.effective_at===o.first_confirmed_at)||{}).confirmed_value_inr||0; } }
    return [...m.values()].sort((a,b)=>a.week_start<b.week_start?-1:1);
  }

  listOpportunities(asOf='latest', f={}){
    let rows=this.snapshot(asOf).opps;
    const like=(a,b)=>String(a||'').toLowerCase().includes(String(b).toLowerCase());
    if(f.stage) rows=rows.filter(o=>o.stage===f.stage || (f.stage==='open'&&OPEN_STAGES.includes(o.stage)) || (f.stage==='closed'&&CLOSED_STAGES.includes(o.stage)));
    if(f.campaign) rows=rows.filter(o=>o.campaign_id===f.campaign||like(o.campaign_name,f.campaign));
    if(f.brand) rows=rows.filter(o=>o.brand_id===f.brand||like(o.brand_name,f.brand));
    if(f.owner) rows=rows.filter(o=>like(o.owner_name,f.owner));
    if(f.industry) rows=rows.filter(o=>like(o.industry,f.industry));
    if(f.support_type) rows=rows.filter(o=>o.support_type===f.support_type);
    if(f.min_value) rows=rows.filter(o=>Math.max(o.proposed_value,o.confirmed_value)>=Number(f.min_value));
    if(f.reversed) rows=rows.filter(o=>o.reversed);
    return rows;
  }
  groupOpportunities(rows, by){
    const keyF={stage:o=>o.stage, campaign:o=>o.campaign_name, owner:o=>o.owner_name, industry:o=>o.industry, support_type:o=>o.support_type}[by];
    if(!keyF) return null;
    return [...groupBy(rows,keyF)].map(([k,v])=>({[by]:k, opportunities:v.length, confirmed:v.filter(o=>o.stage==='partner_confirmed').length,
      confirmed_value:sum(v.filter(o=>o.stage==='partner_confirmed'),'confirmed_value'), open:v.filter(o=>OPEN_STAGES.includes(o.stage)).length,
      open_proposed_value:sum(v.filter(o=>OPEN_STAGES.includes(o.stage)),'proposed_value'), cash_received:sum(v,'received')}))
      .sort((a,b)=>b.confirmed_value-a.confirmed_value||b.opportunities-a.opportunities);
  }

  findOpportunity(q){
    if(!q) return null; const s=String(q).toLowerCase();
    return this.opportunities.find(o=>o.opportunity_id.toLowerCase()===s) || this.opportunities.find(o=>(o.opportunity_name||'').toLowerCase().includes(s)||(o.brand_name||'').toLowerCase()===s) || this.opportunities.find(o=>(o.brand_name||'').toLowerCase().includes(s));
  }
  findBrand(q){
    if(!q) return null; const s=String(q).toLowerCase();
    return this.brands.find(b=>b.brand_id.toLowerCase()===s) || this.brands.find(b=>b.brand_name.toLowerCase()===s) || this.brands.find(b=>b.brand_name.toLowerCase().includes(s));
  }
  opportunityHistory(id){
    const o=this.findOpportunity(id); if(!o) return null;
    return {opportunity:o, versions:this.oppHistory.filter(h=>h.opportunity_id===o.opportunity_id).sort((a,b)=>a.effective_at<b.effective_at?-1:1)
      .map(h=>({effective_at:h.effective_at, stage:h.stage, proposed_value_inr:h.proposed_value_inr, confirmed_value_inr:h.confirmed_value_inr, owner:h.owner_name, history_id:h.history_id, source:h.app_note?'in-app edit':'source'})),
      payments:this.payments.filter(p=>p.opportunity_id===o.opportunity_id)};
  }
  brandProfile(q, asOf='latest'){
    const b=this.findBrand(q); if(!b) return null; const cut=cutoffOf(asOf);
    const inter=this.interactions.filter(i=>i.brand_id===b.brand_id&&i.occurred_at<=cut);
    const ev={}; for(const i of inter){ const k=i.event_type+(i.event_type==='replied'?':'+i.outcome:''); ev[k]=(ev[k]||0)+1; }
    return {brand:b, contacts:this.contacts.filter(c=>c.brand_id===b.brand_id).map(c=>({contact_id:c.contact_id,name:c.contact_name,title:c.job_title})),
      qualification_history:this.qualification.filter(q=>q.brand_id===b.brand_id&&q.effective_at<=cut).sort((a,c)=>a.effective_at<c.effective_at?-1:1).map(q=>({effective_at:q.effective_at,status:q.qualification_status,reason:q.reason,source_campaign:q.source_campaign_name})),
      interaction_counts:ev, campaigns_touching:[...new Set(inter.map(i=>i.campaign_name))], last_interaction:inter.map(i=>i.occurred_at).sort().pop()||null,
      opportunities:this.listOpportunities(asOf,{brand:b.brand_id}).map(o=>({id:o.opportunity_id,stage:o.stage,proposed_value:o.proposed_value,confirmed_value:o.confirmed_value,campaign:o.campaign_name,support_type:o.support_type}))};
  }

  queryInteractions(asOf='latest', f={}){
    const cut=cutoffOf(asOf); let rows=this.interactions.filter(i=>i.occurred_at<=cut);
    if(f.from) rows=rows.filter(i=>i.occurred_at>=f.from);
    if(f.campaign) rows=rows.filter(i=>i.sponsor_campaign_id===f.campaign||String(i.campaign_name).toLowerCase().includes(String(f.campaign).toLowerCase()));
    if(f.event_type) rows=rows.filter(i=>i.event_type===f.event_type);
    if(f.outcome) rows=rows.filter(i=>i.outcome===f.outcome);
    if(f.brand) rows=rows.filter(i=>i.brand_id===f.brand||String(i.brand_name).toLowerCase().includes(String(f.brand).toLowerCase()));
    const by=f.group_by||'event_type';
    const kf={event_type:i=>i.event_type, outcome:i=>i.outcome, campaign:i=>i.campaign_name, owner:i=>(this.campaignById.get(i.sponsor_campaign_id)||{}).owner_name||i.owner_id,
      week:i=>{const dt=new Date(i.occurred_at.slice(0,10)+'T00:00:00Z');const d=(dt.getUTCDay()+6)%7;dt.setUTCDate(dt.getUTCDate()-d);return dt.toISOString().slice(0,10);},
      month:i=>i.occurred_at.slice(0,7), industry:i=>(this.brandById.get(i.brand_id)||{}).industry, channel:i=>i.channel}[by]||(i=>i.event_type);
    const groups=[...groupBy(rows,kf)].map(([k,v])=>({[by]:k, events:v.length, distinct_brands:new Set(v.map(i=>i.brand_id)).size, distinct_attempts:new Set(v.map(i=>i.attempt_id)).size})).sort((a,b)=>String(a[by])<String(b[by])?-1:1);
    return {filters:f, total_events:rows.length, distinct_brands:new Set(rows.map(i=>i.brand_id)).size, groups};
  }

  collections(asOf='latest'){
    const s=this.snapshot(asOf);
    const conf=s.opps.filter(o=>o.stage==='partner_confirmed'&&o.support_type==='cash');
    const today=asOf==='latest'?todayIST():asOf;
    const rows=conf.map(o=>{
      const p=s.pays.filter(x=>x.opportunity_id===o.opportunity_id);
      const lastInv=p.filter(x=>x.type==='invoice').map(x=>x.due_date||x.date).sort().pop()||null;
      const outstanding=Math.max(0,o.confirmed_value-o.received);
      return {opportunity_id:o.opportunity_id, brand:o.brand_name, campaign:o.campaign_name, confirmed_value:o.confirmed_value, invoiced:o.invoiced, received:o.received, outstanding,
        invoice_due:lastInv, overdue: !!(lastInv && lastInv<today && outstanding>0 && o.invoiced>o.received), status: o.received>=o.confirmed_value&&o.confirmed_value>0?'paid':(o.received>0?'part paid':(o.invoiced>0?'invoiced':'not invoiced'))};
    });
    return {as_of:asOf, confirmed_cash_deals:rows.length, confirmed_cash_value:sum(rows,'confirmed_value'), invoiced:sum(rows,'invoiced'), received:sum(s.pays.filter(p=>p.type==='receipt'),'amount')-sum(s.pays.filter(p=>p.type==='refund'),'amount'),
      outstanding:sum(rows,'outstanding'), overdue:rows.filter(r=>r.overdue).length, not_invoiced:rows.filter(r=>r.status==='not invoiced').length,
      source_note:'The source dataset has no invoices or bank receipts. Only payments recorded in this app count as cash.', rows};
  }

  planModel(plan=this.plan){
    const calc=(sc,coll)=>{
      const prospects=sc.prospects, conv=Math.round(prospects*sc.conv), prop=Math.round(conv*sc.prop), deals=Math.round(prop*sc.sign), signed=deals*sc.avg, cash=signed*coll;
      return {prospects,conversations:conv,proposals:prop,deals,avg_deal:sc.avg,signed_value:signed,cash};
    };
    const bets=plan.bets.map(b=>{ const base=calc(b.base,plan.collection_base), stretch=calc(b.stretch,plan.collection_stretch);
      return {id:b.id,name:b.name,owner:b.owner,budget:b.budget,confidence:b.confidence,effort_team_weeks:b.effort,base,stretch,
        priority_score: Math.round(lakh(base.cash)*b.confidence/b.effort*100)/100, cash_per_rupee_budget: b.budget? Math.round(base.cash/b.budget):null}; });
    const tot=k=>{ const t={prospects:0,conversations:0,proposals:0,deals:0,signed_value:0,cash:0}; for(const b of bets) for(const f in t) t[f]+=b[k][f]; t.avg_deal=t.deals?Math.round(t.signed_value/t.deals):0; return t; };
    const ranked=[...bets].sort((a,b)=>b.priority_score-a.priority_score).map((b,i)=>({...b,rank:i+1}));
    return {assumption_note:'Planning scenario, not source data. Stage counts are rounded at each step.', collection_base:plan.collection_base, collection_stretch:plan.collection_stretch,
      budget_total:sum(plan.bets,'budget'), bets:ranked, base:tot('base'), stretch:tot('stretch')};
  }

  planTracking(){
    const pm=this.planModel(); const cp=this.campaignPerformance('latest');
    return pm.bets.map(b=>{ const c=cp.find(r=>r.campaign_id===b.id)||{};
      return {bet:b.name, campaign_id:b.id, target_deals:b.base.deals, target_cash:b.base.cash, opportunities:c.opportunities||0, confirmed:c.confirmed||0, confirmed_cash_value:c.confirmed_cash_value||0, cash_received:c.cash_received||0, spend:c.spend, budget:c.budget??b.budget}; });
  }

  coverage(){
    return {
      available:['brands (180) with industry and owner','contacts (270)','6 acquisition campaigns with channel, owner and planned dates','sponsor interactions: outreach, delivery, replies (positive/neutral/not interested/wrong contact), meetings booked/held, introductions, inbound forms, opt-outs','brand qualification history (full-state versions)','58 opportunities with originating campaign and support type (cash/in-kind)','opportunity stage history with proposed and confirmed value','3 sponsor-to-attendee-campaign activation links','dated targets: qualified brands and confirmed partnerships'],
      not_in_source:['bank receipts, invoices or any cash actually collected (record them in Collections)','campaign budgets or spend (enter them per campaign; flagged as user input)','team hours or cost per contact','sponsor ROI, footfall or attendee outcomes','causal uplift of any campaign or activation','reasons a deal was lost beyond stage','2026 results: the plan layer is an assumption'],
      rules:['dates are end of day IST; nothing after the cutoff leaks into a snapshot','latest full-state version per brand/opportunity, never summing history','identical source IDs are import retries and are ignored','confirmed value is not cash; in-kind is excluded from cash']
    };
  }
}
if(typeof module!=='undefined') module.exports={Engine,DEFAULT_PLAN,STAGES,OPEN_STAGES,QUAL_STATES,STAGE_LABEL,nowIST,todayIST,cutoffOf,lakh,FESTIVAL_EVE};
