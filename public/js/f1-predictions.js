// P1 Prediction Championship — personal, manually maintained race predictions.
import { predictions2026 } from './f1-predictions-2026.js';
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
          detail='P'+pos(race.results,pick)+' · Abstand '+distance+(distance===other && distance>0?' · Gleichstand offen':'');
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
      if(typeof override==='number' && Number.isFinite(override) && override>=0) {points=override;detail=(detail?detail+' · ':'')+'Manuell korrigiert';}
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
function read() {try {const raw=localStorage.getItem(KEY);const data=raw?JSON.parse(raw):{};if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Ungültiger Speicher');return data;}catch(e){throw Error('Predictions konnten nicht gelesen werden: '+e.message);}}
function store(data) {localStorage.setItem(KEY,JSON.stringify(data));}
function seasonData(data,season) {return data[String(season.year)]||{};}
function action(label,fn) {const b=el('button',label,'f1-button');b.type='button';b.addEventListener('click',fn);return b;}
function select(options,value,label) {const s=el('select');s.setAttribute('aria-label',label);for(const [v,t] of options){const o=el('option',t);o.value=v;s.append(o);}if(value && !options.some(([v])=>String(v)===String(value))){const o=el('option',String(value)+' (gespeichert)');o.value=value;s.append(o);}s.value=value??'';return s;}
function wrapTable(table,extra='') {const w=el('div',undefined,'p1-table-viewport '+extra);w.tabIndex=0;w.setAttribute('role','region');w.setAttribute('aria-label',table.getAttribute('aria-label')||'Prediction-Tabelle');w.append(table);return w;}
function table(headers,kind,label) {const t=el('table',undefined,'p1-table '+kind);t.setAttribute('aria-label',label);const cols=el('colgroup');headers.forEach(()=>cols.append(el('col')));t.append(cols);const head=t.createTHead().insertRow();headers.forEach(h=>{const th=el('th',h);th.scope='col';head.append(th);});return [t,t.createTBody()];}
function cell(tr,value) {const td=tr.insertCell();if(value instanceof Node)td.append(value);else td.textContent=value;return td;}
function savedEntry(data,season,race) {const local=seasonData(data,season)[String(race.round)];return local ?? (Number(season.year)===2026?predictions2026[String(race.round)]:null) ?? {};}
function fmt(n) {return n.toLocaleString('de-DE',{maximumFractionDigits:2});}
function errorCard(card,e) {card.append(el('p',e.message,'f1-muted'));return card;}
function input(text,label) {const n=el('input');n.type='text';n.value=text||'';n.setAttribute('aria-label',label);n.style.width='100%';return n;}
function driverOptions(season,race) {const map=new Map();for(const d of [...(season.drivers||[]),...(race.results||[]),...(race.sprintResults||[]),...Object.values(race.qualifyingSessions||{}).flatMap(s=>s.results||[])])if(d.driverId)map.set(d.driverId,d.name||d.driverId);return [['','– auswählen –'],...Array.from(map).sort((a,b)=>a[1].localeCompare(b[1]))];}
function showScore(td,c) {td.dataset.status=c.status;td.classList.add('p1-score');td.textContent=c.status==='empty'?'–':c.status==='pending'?'Offen':fmt(c.points);td.title=c.detail||'';td.style.textAlign='center';td.style.color=c.status==='correct'?'#65d68a':c.status==='wrong'?'#ef7777':'';}
function setupStyle(card) {card.style.minWidth='0';card.style.gridColumn='1 / -1';}
export function predictionWeekend(season,race) {
  const card=makeCard('P1 Prediction Championship · '+race.name);setupStyle(card);card.classList.add('p1-weekend-card');
  let data,entry;
  try {data=read();entry=savedEntry(data,season,race);}catch(e){return errorCard(card,e);}
  // Use a copy so incomplete edits never change the persisted entry.
  const draft=JSON.parse(JSON.stringify(entry));
  draft.picks ||= {};draft.verdicts ||= {};draft.weights ||= {};draft.overrides ||= {};
  for(const p of PEOPLE){draft.picks[p]||={};draft.verdicts[p]||={};draft.weights[p]||={};draft.overrides[p]||={};}
  const note=el('p','Matt und Tommy · Tipps manuell erfassen und speichern. Platzierungen werden aus importierten Ergebnissen berechnet.','f1-muted');
  note.classList.add('p1-intro');card.append(note);
  if(entry.source){const p=el('p',undefined,'p1-intro f1-muted');p.append(document.createTextNode('Nachgetragene Tipps'));try{const url=new URL(entry.source);if(url.protocol==='https:'){const source=el('a','Quelle');source.href=url.href;source.target='_blank';source.rel='noopener noreferrer';p.append(document.createTextNode(' · '),source);}}catch{}card.append(p);if(entry.sourceNote)card.append(el('p',entry.sourceNote,'p1-intro f1-muted'));}
  const target=select([['','–'],...Array.from({length:19},(_,i)=>[String(i+4),'P'+(i+4)])],draft.target,'P-WAT Zielplatzierung');
  const targetLabel=el('label','P-WAT Zielplatzierung: ','p1-target');targetLabel.append(target);card.append(targetLabel);
  const [t,body]=table(['Kategorie','Matt · Tipp','Pkt.','Tommy · Tipp','Pkt.'],'p1-prediction-form','Vorhersagen von Matt und Tommy');
  const fields=scoreWeekend(race,draft).fields;
  const drivers=driverOptions(season,race);
  const pointCells={Matt:{},Tommy:{}};
  const totals={};
  function refresh(){const scored=scoreWeekend(race,draft);for(const p of PEOPLE){for(const [key] of fields)showScore(pointCells[p][key],scored.out[p].cells[key]);totals[p].textContent=fmt(scored.out[p].total)+(scored.out[p].pending?' · '+scored.out[p].pending+' offen':'');}}
  for(const [key,label,type] of fields) {
    const tr=body.insertRow();cell(tr,label);
    for(const p of PEOPLE) {
      const box=el('div',undefined,'p1-pick');
      let control;
      if(type==='manual'){
        control=input(draft.picks[p][key],p+' '+label);
        if(key==='crazy'||key==='patreon'){control=el('textarea');control.rows=2;control.value=draft.picks[p][key]||'';control.setAttribute('aria-label',p+' '+label);}
        control.placeholder='Vorhersage eingeben …';
        if(key==='surprise'||key==='flop'){
          const list=el('datalist');list.id='p1-'+p+'-'+key;for(const [,name] of drivers.slice(1)){const o=el('option');o.value=name;list.append(o);}for(const team of season.constructors||[]){const o=el('option');o.value=team.name;list.append(o);}control.setAttribute('list',list.id);box.append(list);
        }
        box.append(control);
        const manualControls=el('div',undefined,'p1-manual-controls');
        const verdict=select([['','Offen'],['true','Richtig'],['false','Falsch']],draft.verdicts[p][key]===true?'true':draft.verdicts[p][key]===false?'false':'',p+' '+label+' Entscheidung');
        verdict.addEventListener('change',()=>{draft.verdicts[p][key]=verdict.value===''?null:verdict.value==='true';refresh();});manualControls.append(verdict);
        const weight=select([['1','1 Punkt bei richtig'],['2','2 Punkte bei richtig']],String(draft.weights[p][key]||1),p+' '+label+' Punktwert');
        weight.addEventListener('change',()=>{draft.weights[p][key]=Number(weight.value);refresh();});manualControls.append(weight);box.append(manualControls);
      }else{control=select(drivers,draft.picks[p][key],p+' '+label);box.append(control);}
      control.style.maxWidth='100%';control.addEventListener(type==='manual'?'input':'change',()=>{draft.picks[p][key]=control.value.trim();refresh();});
      const extra=el('details',undefined,'p1-correction');extra.append(el('summary','Punkte korrigieren'));const override=el('input');override.type='number';override.min='0';override.step='any';override.placeholder='Automatisch';override.value=draft.overrides[p][key]??'';override.setAttribute('aria-label',p+' '+label+' Punkte korrigieren');override.style.width='100%';override.addEventListener('input',()=>{if(override.value==='')delete draft.overrides[p][key];else if(override.validity.valid)draft.overrides[p][key]=Number(override.value);refresh();});extra.append(override);box.append(extra);
      cell(tr,box);pointCells[p][key]=cell(tr,'–');
    }
  }
  const total=body.insertRow();total.classList.add('p1-total-row');cell(total,'Gesamt');for(const p of PEOPLE){cell(total,p);totals[p]=cell(total,'0');}
  card.append(wrapTable(t));
  target.addEventListener('change',()=>{draft.target=target.value;refresh();});
  const message=el('p',entry.savedAt?(seasonData(data,season)[String(race.round)]?'Gespeichert: '+new Date(entry.savedAt).toLocaleString('de-DE'):'Aus Archiv geladen · lokal bearbeitbar'):'Noch nicht gespeichert.','f1-muted');message.setAttribute('role','status');
  const save=action('Predictions speichern',()=>{
    for(const p of PEOPLE){const podium=['p1','p2','p3'].map(k=>draft.picks[p][k]).filter(Boolean);if(new Set(podium).size!==podium.length){message.textContent=p+': P1, P2 und P3 müssen unterschiedlich sein.';return;}}
    if(PEOPLE.some(p=>draft.picks[p].pwat)&&!draft.target){message.textContent='Bitte zuerst die P-WAT Zielplatzierung auswählen.';return;}
    try {const latest=read();latest[String(season.year)]||={};draft.savedAt=new Date().toISOString();latest[String(season.year)][String(race.round)]=draft;store(latest);message.textContent='Gespeichert: '+new Date(draft.savedAt).toLocaleString('de-DE');}catch(e){message.textContent='Speichern fehlgeschlagen: '+e.message;}
  });
  save.classList.add('p1-save-button');const actions=el('div',undefined,'p1-actions');actions.append(save,message);card.append(actions,el('p','P-WAT: 2 Punkte bei exaktem Treffer, 1 für den näheren Tipp. Gleichstand ohne exakten Treffer bleibt bis zur manuellen Korrektur offen. Keine Demo-Daten.','f1-card-note'));
  refresh();return card;
}
export function predictionSeason(season,onOpenRace) {
  const card=makeCard('P1 Prediction Championship');setupStyle(card);card.classList.add('p1-season-card');let data;
  try{data=read();}catch(e){return errorCard(card,e);}
  const rounds=season.races||[];
  const totals=Object.fromEntries(PEOPLE.map(p=>[p,{points:0,pending:0,rounds:0}]));
  const [t,body]=table(['Rennen','Matt','Tommy','Status'],'p1-weekends-table','Punkte je Rennwochenende'); 
  for(const r of rounds){const entry=savedEntry(data,season,r);const scored=scoreWeekend(r,entry).out;const tr=body.insertRow();const raceLink=action('R'+r.round+' · '+r.name,()=>onOpenRace(r));raceLink.classList.add('p1-race-link');cell(tr,raceLink);for(const p of PEOPLE){const x=scored[p];totals[p].points+=x.total;totals[p].pending+=x.pending;totals[p].rounds+=x.entered?1:0;cell(tr,x.entered?fmt(x.total):'–');}const pending=PEOPLE.reduce((a,p)=>a+scored[p].pending,0);const expected=scoreWeekend(r,entry).fields.length*PEOPLE.length;const entered=PEOPLE.reduce((a,p)=>a+scored[p].entered,0);cell(tr,!entered?'Nicht erfasst':entered<expected?'Teilweise · '+entered+'/'+expected:pending?pending+' offen':'Gespeichert');}
  const [st,sb]=table(['#','Teilnehmer','Punkte','Rückstand','Rennen erfasst','Offene Tipps'],'p1-championship-table','Prediction Championship Gesamtwertung');
  const ranked=[...PEOPLE].sort((a,b)=>totals[b].points-totals[a].points);
  ranked.forEach((p,i)=>{const tr=sb.insertRow();cell(tr,i===1&&totals[p].points===totals[ranked[0]].points?'1=':String(i+1));cell(tr,p);cell(tr,fmt(totals[p].points));cell(tr,totals[p].points===totals[ranked[0]].points?'–':'−'+fmt(totals[ranked[0]].points-totals[p].points));cell(tr,String(totals[p].rounds));cell(tr,String(totals[p].pending));});
  const layout=el('div',undefined,'p1-season-layout');const standings=el('div');standings.append(el('h3','Gesamtwertung'),wrapTable(st));const weekends=el('div');weekends.append(el('h3','Punkte je Rennwochenende'),wrapTable(t,'p1-weekends-viewport'));layout.append(standings,weekends);card.append(el('p','Manuelle Tipps und nachgetragene Podcast-Tipps · automatische Platzierungswertung · Zwischenstand bei fehlenden Tipps oder Entscheidungen.','f1-muted p1-intro'),layout);
  const tools=el('div',undefined,'p1-actions');
  const message=el('p','Speicherung nur in diesem Browser; für Gerätewechsel JSON exportieren/importieren.','f1-muted');message.setAttribute('role','status');
  const file=el('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
  tools.append(action('JSON exportieren',()=>{try{const blob=new Blob([JSON.stringify({...read(),2026:{...predictions2026,...(read()['2026']||{})}},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download='p1-predictions.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){message.textContent=e.message;}}),action('JSON importieren',()=>file.click()),file);
  file.addEventListener('change',async()=>{try{if(!file.files[0])return;const imported=JSON.parse(await file.files[0].text());if(!imported||typeof imported!=='object'||Array.isArray(imported))throw Error('Ungültige JSON-Datei');const latest=read();for(const [year,entries] of Object.entries(imported)){if(!/^\d{4}$/.test(year)||!entries||typeof entries!=='object'||Array.isArray(entries))throw Error('Ungültiges Saisonformat');for(const [round,entry] of Object.entries(entries)){if(!/^\d+$/.test(round)||!entry||typeof entry!=='object'||!entry.picks||typeof entry.picks!=='object')throw Error('Ungültiges Rennformat');}}if(!window.confirm('Importierte Rennwochenenden ersetzen vorhandene Einträge. Fortfahren?'))return;for(const [year,entries] of Object.entries(imported))latest[year]={...(latest[year]||{}),...entries};store(latest);card.replaceWith(predictionSeason(season,onOpenRace));}catch(e){message.textContent='Import fehlgeschlagen: '+e.message;}finally{file.value='';}});
  card.append(tools,message);return card;
}
