// P1 Prediction Championship — personal, manually maintained race predictions.
import { predictions2026, legacyPredictionTranslations } from './f1-predictions-2026.js';
export function scoreWeekend(race, entry) {
  const people = ['Matt','Tommy'];
  const sprint = Boolean(race.sprintDate);
  const fields = [['surprise','Good Surprise','manual'],['flop','Big Flop','manual'], ...(sprint ? [['sprintPole','Sprint Pole','qual','Sprint-Qualifying',1],['sprintWinner','Sprint Winner','sprint',null,1]] : []),['pole','Pole Position','qual','Qualifying',1],['p3','P3','race',null,3],['p2','P2','race',null,2],['p1','P1','race',null,1],['pwat','P-WAT','pwat'],['crazy','Crazy Prediction','manual'],['patreon','Patreon Prediction','manual']];
  const pos = (items, id) => {
    const row = items?.find(x=>x.driverId===id);
    const n = Number(row?.position);
    return Number.isInteger(n) && n>0 ? n : null;
  };
  const out = {};
  const target = Number(entry.target);
  const validTarget = Number.isInteger(target) && target>=4 && target<=22;
  const distances = people.map(p=>{const pick=entry.picks?.[p]?.pwat; const actual=pos(race.results,pick);return validTarget && pick && actual!==null ? Math.abs(actual-target):null;});
  for (const [i,p] of people.entries()) {
    const picks = entry.picks?.[p] || {};
    const cells = {};
    for (const [key,label,type,session,expected] of fields) {
      const pick = picks[key];
      if (!pick) {cells[key]={status:'empty',points:null};continue;}
      let points=null, detail='';
      if(type==='manual') {
        const verdict=entry.verdicts?.[p]?.[key];
        if(verdict===true || verdict===false) points=verdict ? (entry.weights?.[p]?.[key]===2 ? 2 : 1):0;
      } else if(type==='pwat') {
        const distance=distances[i], other=distances[1-i];
        if(distance===0 || (distance!==null && other!==null)) {
          points=distance===0 ? 2 : distance<other ? 1 : distance>other ? 0 : null;
          detail='P'+pos(race.results,pick)+' · Gap '+distance+(distance===other && distance>0?' · Tie unresolved':'');
        }
      } else {
        const results=type==='race'?race.results:type==='sprint'?race.sprintResults:race.qualifyingSessions?.[session]?.results;
        const actual=results?.find(x=>Number(x.position)===expected);
        if(actual?.driverId) {
          points=actual.driverId===pick?1:0;
          detail=actual.name||actual.driverId;
        }
      }
      const override=entry.overrides?.[p]?.[key];
      if(typeof override==='number' && Number.isFinite(override) && override>=0) {points=override;detail=(detail?detail+' · ':'')+'Manually adjusted';}
      cells[key]={status:points===null?'pending':points>0?'correct':'wrong',points,detail};
    }
    out[p]={cells,total:Object.values(cells).reduce((a,c)=>a+(c.points??0),0),entered:Object.values(cells).filter(c=>c.status!=='empty').length,pending:Object.values(cells).filter(c=>c.status==='pending').length};
  }
  return {fields,out};
}

const KEY='personalSportTracker.p1Predictions.v1';
const PEOPLE=['Matt','Tommy'];
function el(tag, text, cls) { const n=document.createElement(tag); if(text!==undefined)n.textContent=text; if(cls)n.className=cls; return n; }
function makeCard(title) {const n=el('section',undefined,'detail-card f1-detail-card f1-wide p1-predictions');n.append(el('h2',title));return n;}
function read() {try {const raw=localStorage.getItem(KEY);const data=raw?JSON.parse(raw):{};if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid saved data');return data;}catch(e){throw Error('Could not read predictions: '+e.message);}}
function store(data) {localStorage.setItem(KEY,JSON.stringify(data));}
function seasonData(data,season) {return data[String(season.year)]||{};}
function action(label,fn) {const b=el('button',label,'f1-button');b.type='button';b.addEventListener('click',fn);return b;}
function select(options,value,label) {const s=el('select');s.setAttribute('aria-label',label);for(const [v,t] of options){const o=el('option',t);o.value=v;s.append(o);}if(value && !options.some(([v])=>String(v)===String(value))){const o=el('option',String(value)+' (saved)');o.value=value;s.append(o);}s.value=value??'';return s;}
function wrapTable(table,extra='') {const w=el('div',undefined,'p1-table-viewport '+extra);w.tabIndex=0;w.setAttribute('role','region');w.setAttribute('aria-label',table.getAttribute('aria-label')||'Prediction table');w.append(table);return w;}
function table(headers,kind,label) {const t=el('table',undefined,'p1-table '+kind);t.setAttribute('aria-label',label);const cols=el('colgroup');headers.forEach(()=>cols.append(el('col')));t.append(cols);const head=t.createTHead().insertRow();headers.forEach(h=>{const th=el('th',h);th.scope='col';head.append(th);});return [t,t.createTBody()];}
function cell(tr,value) {const td=tr.insertCell();if(value instanceof Node)td.append(value);else td.textContent=value;return td;}
function savedEntry(data,season,race) {const local=seasonData(data,season)[String(race.round)];const entry=local ?? (Number(season.year)===2026?predictions2026[String(race.round)]:null) ?? {};if(!local||Number(season.year)!==2026)return entry;const translated=JSON.parse(JSON.stringify(entry));for(const p of PEOPLE)for(const key of ['crazy','patreon']){const old=translated.picks?.[p]?.[key];if(typeof old==='string'&&Object.hasOwn(legacyPredictionTranslations,old))translated.picks[p][key]=legacyPredictionTranslations[old];}return translated;}
function fmt(n) {return n.toLocaleString('en-GB',{maximumFractionDigits:2});}
function errorCard(card,e) {card.append(el('p',e.message,'f1-muted'));return card;}
function input(text,label) {const n=el('input');n.type='text';n.value=text||'';n.setAttribute('aria-label',label);n.style.width='100%';return n;}
function driverOptions(season,race) {const map=new Map();for(const d of [...(season.drivers||[]),...(race.results||[]),...(race.sprintResults||[]),...Object.values(race.qualifyingSessions||{}).flatMap(s=>s.results||[])])if(d.driverId)map.set(d.driverId,d.name||d.driverId);return [['','– Select –'],...Array.from(map).sort((a,b)=>a[1].localeCompare(b[1]))];}
function showScore(td,c) {td.dataset.status=c.status;td.classList.add('p1-score');td.textContent=c.status==='empty'?'–':c.status==='pending'?'Pending':fmt(c.points);td.title=c.detail||'';td.style.textAlign='center';td.style.color=c.status==='correct'?'#65d68a':c.status==='wrong'?'#ef7777':'';}
function setupStyle(card) {card.style.minWidth='0';card.style.gridColumn='1 / -1';}
export function predictionWeekend(season,race) {
  const card=makeCard('P1 Prediction Championship · '+race.name);setupStyle(card);card.classList.add('p1-weekend-card');
  let data,entry;
  try {data=read();entry=savedEntry(data,season,race);}catch(e){return errorCard(card,e);}
  // Use a copy so incomplete edits never change the persisted entry.
  const draft=JSON.parse(JSON.stringify(entry));
  draft.picks ||= {};draft.verdicts ||= {};draft.weights ||= {};draft.overrides ||= {};
  for(const p of PEOPLE){draft.picks[p]||={};draft.verdicts[p]||={};draft.weights[p]||={};draft.overrides[p]||={};}
  const note=el('p','Matt and Tommy · Enter and save predictions manually. Positions are scored using imported results.','f1-muted');
  note.classList.add('p1-intro');card.append(note);
  const target=select([['','–'],...Array.from({length:19},(_,i)=>[String(i+4),'P'+(i+4)])],draft.target,'P-WAT target position');
  const targetLabel=el('label','P-WAT target position: ','p1-target');targetLabel.append(target);card.append(targetLabel);
  const [t,body]=table(['Category','Matt · Pick','Pts','Tommy · Pick','Pts'],'p1-prediction-form','Predictions by Matt and Tommy');
  const fields=scoreWeekend(race,draft).fields;
  const drivers=driverOptions(season,race);
  const pointCells={Matt:{},Tommy:{}};
  const totals={};
  function refresh(){const scored=scoreWeekend(race,draft);for(const p of PEOPLE){for(const [key] of fields)showScore(pointCells[p][key],scored.out[p].cells[key]);totals[p].textContent=fmt(scored.out[p].total)+(scored.out[p].pending?' · '+scored.out[p].pending+' pending':'');}}
  for(const [key,label,type] of fields) {
    const tr=body.insertRow();cell(tr,label);
    for(const p of PEOPLE) {
      const box=el('div',undefined,'p1-pick');
      let control;
      if(type==='manual'){
        control=input(draft.picks[p][key],p+' '+label);
        if(key==='crazy'||key==='patreon'){control=el('textarea');control.rows=2;control.value=draft.picks[p][key]||'';control.setAttribute('aria-label',p+' '+label);}
        control.placeholder='Enter prediction …';
        if(key==='surprise'||key==='flop'){
          const list=el('datalist');list.id='p1-'+p+'-'+key;for(const [,name] of drivers.slice(1)){const o=el('option');o.value=name;list.append(o);}for(const team of season.constructors||[]){const o=el('option');o.value=team.name;list.append(o);}control.setAttribute('list',list.id);box.append(list);
        }
        box.append(control);
        const manualControls=el('div',undefined,'p1-manual-controls');
        const verdict=select([['','Pending'],['true','Correct'],['false','Incorrect']],draft.verdicts[p][key]===true?'true':draft.verdicts[p][key]===false?'false':'',p+' '+label+' verdict');
        verdict.addEventListener('change',()=>{draft.verdicts[p][key]=verdict.value===''?null:verdict.value==='true';refresh();});manualControls.append(verdict);
        const weight=select([['1','1 point if correct'],['2','2 points if correct']],String(draft.weights[p][key]||1),p+' '+label+' point value');
        weight.addEventListener('change',()=>{draft.weights[p][key]=Number(weight.value);refresh();});manualControls.append(weight);box.append(manualControls);
      }else{control=select(drivers,draft.picks[p][key],p+' '+label);box.append(control);}
      control.style.maxWidth='100%';control.addEventListener(type==='manual'?'input':'change',()=>{draft.picks[p][key]=control.value.trim();refresh();});
      const extra=el('details',undefined,'p1-correction');extra.append(el('summary','Adjust points'));const override=el('input');override.type='number';override.min='0';override.step='any';override.placeholder='Automatic';override.value=draft.overrides[p][key]??'';override.setAttribute('aria-label',p+' '+label+' adjust points');override.style.width='100%';override.addEventListener('input',()=>{if(override.value==='')delete draft.overrides[p][key];else if(override.validity.valid)draft.overrides[p][key]=Number(override.value);refresh();});extra.append(override);box.append(extra);
      cell(tr,box);pointCells[p][key]=cell(tr,'–');
    }
  }
  const total=body.insertRow();total.classList.add('p1-total-row');cell(total,'Total');for(const p of PEOPLE){cell(total,p);totals[p]=cell(total,'0');}
  card.append(wrapTable(t));
  target.addEventListener('change',()=>{draft.target=target.value;refresh();});
  const message=el('p',entry.savedAt?(seasonData(data,season)[String(race.round)]?'Saved: '+new Date(entry.savedAt).toLocaleString('en-GB'):'Loaded from archive · editable locally'):'Not saved yet.','f1-muted');message.setAttribute('role','status');
  const save=action('Save predictions',()=>{
    for(const p of PEOPLE){const podium=['p1','p2','p3'].map(k=>draft.picks[p][k]).filter(Boolean);if(new Set(podium).size!==podium.length){message.textContent=p+': P1, P2 and P3 must be different.';return;}}
    if(PEOPLE.some(p=>draft.picks[p].pwat)&&!draft.target){message.textContent='Please select the P-WAT target position first.';return;}
    try {const latest=read();latest[String(season.year)]||={};draft.savedAt=new Date().toISOString();latest[String(season.year)][String(race.round)]=draft;store(latest);message.textContent='Saved: '+new Date(draft.savedAt).toLocaleString('en-GB');}catch(e){message.textContent='Save failed: '+e.message;}
  });
  save.classList.add('p1-save-button');const actions=el('div',undefined,'p1-actions');actions.append(save,message);card.append(actions,el('p','P-WAT: 2 points for an exact match, 1 for the closest pick. A tie without an exact match remains pending until manually resolved. No demo data.','f1-card-note'));
  refresh();return card;
}
export function predictionSeason(season,onOpenRace) {
  const card=makeCard('P1 Prediction Championship');setupStyle(card);card.classList.add('p1-season-card');let data;
  try{data=read();}catch(e){return errorCard(card,e);}
  const rounds=season.races||[];
  const totals=Object.fromEntries(PEOPLE.map(p=>[p,{points:0,pending:0,rounds:0}]));
  const [t,body]=table(['Race','Matt','Tommy','Status'],'p1-weekends-table','Points per race weekend'); 
  for(const r of rounds){const entry=savedEntry(data,season,r);const scored=scoreWeekend(r,entry).out;const tr=body.insertRow();const raceLink=action('R'+r.round+' · '+r.name,()=>onOpenRace(r));raceLink.classList.add('p1-race-link');cell(tr,raceLink);for(const p of PEOPLE){const x=scored[p];totals[p].points+=x.total;totals[p].pending+=x.pending;totals[p].rounds+=x.entered?1:0;cell(tr,x.entered?fmt(x.total):'–');}const pending=PEOPLE.reduce((a,p)=>a+scored[p].pending,0);const expected=scoreWeekend(r,entry).fields.length*PEOPLE.length;const entered=PEOPLE.reduce((a,p)=>a+scored[p].entered,0);cell(tr,!entered?'Not entered':entered<expected?'Partial · '+entered+'/'+expected:pending?pending+' pending':'Saved');}
  const [st,sb]=table(['#','Participant','Points','Gap','Races entered','Pending picks'],'p1-championship-table','Prediction Championship standings');
  const ranked=[...PEOPLE].sort((a,b)=>totals[b].points-totals[a].points);
  ranked.forEach((p,i)=>{const tr=sb.insertRow();cell(tr,i===1&&totals[p].points===totals[ranked[0]].points?'1=':String(i+1));cell(tr,p);cell(tr,fmt(totals[p].points));cell(tr,totals[p].points===totals[ranked[0]].points?'–':'−'+fmt(totals[ranked[0]].points-totals[p].points));cell(tr,String(totals[p].rounds));cell(tr,String(totals[p].pending));});
  const layout=el('div',undefined,'p1-season-layout');const standings=el('div');standings.append(el('h3','Overall standings'),wrapTable(st));const weekends=el('div');weekends.append(el('h3','Points per race weekend'),wrapTable(t,'p1-weekends-viewport'));layout.append(standings,weekends);card.append(el('p','Manual and archived predictions · Automatic scoring of positions · Provisional standings when picks or verdicts are missing.','f1-muted p1-intro'),layout);
  const tools=el('div',undefined,'p1-actions');
  const message=el('p','Saved in this browser only. Export or import JSON to transfer data between devices.','f1-muted');message.setAttribute('role','status');
  const file=el('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
  tools.append(action('Export JSON',()=>{try{const blob=new Blob([JSON.stringify({...read(),2026:{...predictions2026,...(read()['2026']||{})}},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download='p1-predictions.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){message.textContent=e.message;}}),action('Import JSON',()=>file.click()),file);
  file.addEventListener('change',async()=>{try{if(!file.files[0])return;const imported=JSON.parse(await file.files[0].text());if(!imported||typeof imported!=='object'||Array.isArray(imported))throw Error('Invalid JSON file');const latest=read();for(const [year,entries] of Object.entries(imported)){if(!/^\d{4}$/.test(year)||!entries||typeof entries!=='object'||Array.isArray(entries))throw Error('Invalid season format');for(const [round,entry] of Object.entries(entries)){if(!/^\d+$/.test(round)||!entry||typeof entry!=='object'||!entry.picks||typeof entry.picks!=='object')throw Error('Invalid race format');}}if(!window.confirm('Imported race weekends will replace existing entries. Continue?'))return;for(const [year,entries] of Object.entries(imported))latest[year]={...(latest[year]||{}),...entries};store(latest);card.replaceWith(predictionSeason(season,onOpenRace));}catch(e){message.textContent='Import failed: '+e.message;}finally{file.value='';}});
  card.append(tools,message);return card;
}
