// Race weekend metadata and forecast card; no demo weather or inferred session dates.
export function weatherSummary(hourly,start,duration) {
  const epoch=Date.parse(start)/1000;
  if(!Number.isFinite(epoch)||!Array.isArray(hourly?.time))return null;
  const times=hourly.time;
  if(!times.length||epoch<times[0]||epoch>times.at(-1))return null;
  const index=times.reduce((best,t,i)=>Math.abs(t-epoch)<Math.abs(times[best]-epoch)?i:best,0);
  const end=epoch+duration*3600;
  const rainIndices=times.flatMap((t,i)=>t>epoch&&t-3600<end?[i]:[]);
  const values=rainIndices.map(i=>hourly.precipitation_probability?.[i]).filter(Number.isFinite);
  const complete=rainIndices.length>0&&values.length===rainIndices.length&&times.at(-1)>=end;
  return {temperature:hourly.temperature_2m?.[index]??null,wind:hourly.wind_speed_10m?.[index]??null,humidity:hourly.relative_humidity_2m?.[index]??null,code:hourly.weather_code?.[index]??null,rain:complete?Math.max(...values):null};
}
export function raceStatistics(race) {
  const results=race.results||[],qual=race.qualifyingSessions?.Qualifying?.results||[];
  const winner=results.find(r=>Number(r.position)===1);
  const pole=qual.find(r=>Number(r.position)===1);
  const second=qual.find(r=>Number(r.position)===2);
  const validTime=t=>Number.isFinite(t)&&t>0;
  const poleGap=validTime(pole?.q3)&&validTime(second?.q3)&&second.q3>=pole.q3?second.q3-pole.q3:null;
  const classified=results.filter(r=>/^\d+$/.test(String(r.positionText??'')));
  const gains=classified.flatMap(r=>{
    const q=qual.find(x=>x.driverId&&x.driverId===r.driverId);
    return Number(q?.position)>0&&Number(r.position)>0?[{name:r.name,gain:Number(q.position)-Number(r.position)}]:[];
  });
  const maxGain=Math.max(0,...gains.map(r=>r.gain));
  const movers=gains.filter(r=>r.gain===maxGain&&maxGain>0);
  const practice=Object.entries(race.practiceSessions||{}).flatMap(([name,s])=>(s.results||[]).filter(r=>validTime(r.time)).map(r=>({name:r.name,time:r.time,session:name}))).sort((a,b)=>a.time-b.time)[0];
  return {winner,pole,poleGap,classified:results.length?classified.length:null,entries:results.length||null,movers,practice};
}

const HOUR=3600000, DAY=24*HOUR;
const calendarCache=new Map(), weatherCache=new Map(), previousCache=new Map();
const el=(tag,cls='',text=null)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==null)n.textContent=String(text);return n;};
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const validCoords=m=>finite(m.latitude)&&finite(m.longitude)&&Math.abs(m.latitude)<=90&&Math.abs(m.longitude)<=180;
function cached(cache,key,loader,ttl=15*60*1000){
  const old=cache.get(key);if(old&&old.until>Date.now())return old.promise;
  const promise=Promise.resolve().then(loader).catch(e=>{if(cache.get(key)?.promise===promise)cache.delete(key);throw e;});
  cache.set(key,{promise,until:Date.now()+ttl});return promise;
}
async function json(url){
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);
  try{const response=await fetch(url,{signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);return await response.json();}finally{clearTimeout(timeout);}
}
function start(session){return session?.date&&session?.time?session.date+'T'+session.time:null;}
function coord(value){return value==null||value===''||!Number.isFinite(Number(value))?null:Number(value);}
function fromCalendar(r){
  return {circuitId:r.Circuit?.circuitId,latitude:coord(r.Circuit?.Location?.lat),longitude:coord(r.Circuit?.Location?.long),raceStartKnown:Boolean(r.time),
    sessionSchedule:{FP1:start(r.FirstPractice),FP2:start(r.SecondPractice),FP3:start(r.ThirdPractice),'Sprint Qualifying':start(r.SprintQualifying??r.SprintShootout),Sprint:start(r.Sprint),Qualifying:start(r.Qualifying),Race:start(r)}};
}
function scheduleFor(race,metadata={}){
  const s={...race.sessionSchedule,...metadata.sessionSchedule};
  const real=race.practiceSessions||{},q=race.qualifyingSessions||{};
  return {FP1:s.FP1||real.FP1?.date,FP2:s.FP2||real.FP2?.date,FP3:s.FP3||real.FP3?.date,
    'Sprint Qualifying':s['Sprint Qualifying']||q['Sprint-Qualifying']?.date,Sprint:s.Sprint||race.sprintDate,
    Qualifying:s.Qualifying||q.Qualifying?.date,Race:s.Race||(metadata.raceStartKnown===false||race.raceStartKnown===false?null:race.date)};
}
function displayDate(value,zone){
  if(!validDate(value))return 'TBC';
  return new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',...(zone?{timeZone:zone,timeZoneName:'short'}:{})}).format(new Date(value));
}
function condition(code){
  if(code===0)return 'Clear sky';if(code===1)return 'Mostly clear';if(code===2)return 'Partly cloudy';if(code===3)return 'Overcast';
  if([45,48].includes(code))return 'Fog';if([51,53,55,56,57].includes(code))return 'Drizzle';
  if([61,63,65,66,67].includes(code))return 'Rain';if([71,73,75,77,85,86].includes(code))return 'Snow';
  if([80,81,82].includes(code))return 'Rain showers';if([95,96,99].includes(code))return 'Thunderstorms';return 'Conditions unavailable';
}
function displayMetric(value,unit){return finite(value)?Math.round(value)+unit:'–';}
function section(title){const n=el('section','f1-weekend-section');n.append(el('h3','',title));return n;}
function list(rows){const n=el('dl','f1-weekend-list');for(const [label,value] of rows){n.append(el('dt','',label),el('dd','',value??'–'));}return n;}
function person(item){return item?.name||item?.shortName||'–';}
function lap(seconds){if(!finite(seconds)||seconds<=0)return '–';const ms=Math.round(seconds*1000);return Math.floor(ms/60000)+':'+((ms%60000)/1000).toFixed(3).padStart(6,'0');}
function previousRace(season,race,previous){
  const norm=s=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
  return previous?.races?.find(r=>r.results?.length&&((race.circuitId&&r.circuitId&&race.circuitId===r.circuitId)||(norm(race.circuit)&&norm(r.circuit)===norm(race.circuit))));
}
export function weekendInfo(season,race){
  const card=el('section','detail-card f1-detail-card f1-weekend-card');
  card.append(el('h2','','Race weekend'),el('p','f1-muted f1-session-meta','Round '+race.round+' of '+season.races.length+' · '+(race.sprintDate?'Sprint weekend':'Standard weekend')));
  const facts=section('Circuit');
  facts.append(list([['Circuit',race.circuit||'–'],['Location',[race.locality,race.country].filter(Boolean).join(', ')||'–'],['Race date',validDate(race.date)?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(race.date)):'TBC']]));
  const schedule=section('Session schedule');
  const weather=section('Weather forecast');
  const stats=section('Weekend statistics');
  const history=section('Previous season at this circuit');
  card.append(facts,schedule,weather,stats,history);
  const s=raceStatistics(race);
  const statsRows=[];
  if(s.winner)statsRows.push(['Race winner',person(s.winner)],['Winning team',s.winner.constructorName||'–']);
  if(s.pole)statsRows.push(['Pole position',person(s.pole)],['Pole lap',lap(s.pole.q3)],['Pole margin',s.poleGap===null?'–':'+'+s.poleGap.toFixed(3)+' s']);
  if(s.classified!==null)statsRows.push(['Classified finishers',s.classified+' / '+s.entries]);
  if(s.movers.length)statsRows.push(['Biggest gain vs. qualifying',s.movers.map(x=>x.name).join(', ')+' (+'+s.movers[0].gain+')']);
  if(s.practice)statsRows.push(['Fastest practice lap',person(s.practice)+' · '+lap(s.practice.time)+' ('+s.practice.session+')']);
  stats.append(statsRows.length?list(statsRows):el('p','f1-muted','Statistics appear as session results are imported.'));
  const earlier=season.races.filter(r=>Number(r.round)<Number(race.round)&&r.results?.length);
  if(earlier.length){
    const wins=new Map();for(const r of earlier){const w=r.results.find(x=>Number(x.position)===1);if(w?.driverId){const v=wins.get(w.driverId)||{name:person(w),count:0};v.count++;wins.set(w.driverId,v);}}
    const max=Math.max(0,...Array.from(wins.values(),x=>x.count));if(max>0)stats.append(list([['Most wins before this weekend',Array.from(wins.values()).filter(v=>v.count===max).map(v=>v.name).join(', ')+' ('+max+')']]));
  }
  function drawSchedule(m={},zone){
    const sessions=scheduleFor(race,m);
    const order=race.sprintDate?['FP1','Sprint Qualifying','Sprint','Qualifying','Race']:['FP1','FP2','FP3','Qualifying','Race'];
    schedule.replaceChildren(el('h3','','Session schedule'),el('p','f1-muted f1-weekend-small',zone?'Circuit local time · '+zone:'Times in your local time zone'));
    schedule.append(list(order.map(k=>[k,displayDate(sessions[k],zone)])));
    return sessions;
  }
  drawSchedule();
  const now=Date.now();
  function weatherMessage(message){weather.replaceChildren(el('h3','','Weather forecast'),el('p','f1-muted',message));}
  if(race.results?.length||(validDate(race.date)&&Date.parse(race.date)<=now)){weatherMessage('Forecasts are only available for upcoming sessions.');}
  else if(validDate(race.date)&&Date.parse(race.date)>now+17*DAY){weatherMessage('Forecasts become available within the next 16 days.');}
  else{
    weatherMessage('Loading session forecasts …');
    (async()=>{
      let m=race;
      if(!validCoords(race)||!validDate(scheduleFor(race).Qualifying)){
        try{
          const cal=await cached(calendarCache,String(season.year),()=>json('https://api.jolpi.ca/ergast/f1/'+Number(season.year)+'/races/?limit=100'),60*60*1000);
          const r=cal?.MRData?.RaceTable?.Races?.find(x=>Number(x.round)===Number(race.round));
          // Guard against a different calendar/circuit at the same round.
          if(r&&String(r.Circuit?.circuitName||'').toLowerCase()===String(race.circuit||'').toLowerCase())m={...race,...fromCalendar(r)};
        }catch{/* Existing archive data remains usable. */}
      }
      const sessions=drawSchedule(m);
      if(!validCoords(m)){weatherMessage('Circuit coordinates unavailable. The forecast cannot be loaded yet.');return;}
      const upcoming=['Qualifying','Race'].filter(k=>validDate(sessions[k])&&Date.parse(sessions[k])>Date.now()&&Date.parse(sessions[k])<Date.now()+16*DAY);
      if(!upcoming.length){weatherMessage('No future qualifying or race start time within the forecast range.');return;}
      const params=new URLSearchParams({latitude:String(m.latitude),longitude:String(m.longitude),hourly:'temperature_2m,precipitation_probability,weather_code,wind_speed_10m,relative_humidity_2m',forecast_days:'16',timezone:'auto',timeformat:'unixtime',wind_speed_unit:'kmh'});
      const data=await cached(weatherCache,m.latitude+','+m.longitude,()=>json('https://api.open-meteo.com/v1/forecast?'+params));
      let zone;try{if(data.timezone){new Intl.DateTimeFormat('en-GB',{timeZone:data.timezone});zone=data.timezone;}}catch{}
      drawSchedule(m,zone);
      weather.replaceChildren(el('h3','','Weather forecast'));
      const cards=el('div','f1-weather-grid');
      for(const key of ['Qualifying','Race']){
        const box=el('div','f1-weather-session');
        box.append(el('h4','',key),el('p','f1-muted f1-weekend-small',displayDate(sessions[key],zone)));
        const start=sessions[key],value=upcoming.includes(key)?weatherSummary(data.hourly,start,key==='Race'?2:1):null;
        if(!value){box.append(el('p','f1-muted','Forecast unavailable'));cards.append(box);continue;}
        box.append(el('div','f1-weather-temperature',displayMetric(value.temperature,' °C')),el('p','',condition(value.code)),list([['Rain chance',displayMetric(value.rain,'%')],['Wind',displayMetric(value.wind,' km/h')],['Humidity',displayMetric(value.humidity,'%')]]));
        cards.append(box);
      }
      weather.append(cards);
      const note=el('p','f1-muted f1-weekend-small','Air temperature and wind near session start; rain chance is the maximum hourly precipitation probability during a 1 h qualifying / 2 h race window. Estimates may change. ');
      const link=el('a','','Weather data by Open-Meteo');link.href='https://open-meteo.com/';link.target='_blank';link.rel='noopener noreferrer';note.append(link);weather.append(note);
    })().catch(()=>weatherMessage('Weather service unavailable. Please try again later.'));
  }
  history.append(el('p','f1-muted','Loading previous season …'));
  const prevYear=Number(season.year)-1;
  if(prevYear<1950){history.replaceChildren(el('h3','','Previous season at this circuit'),el('p','f1-muted','No earlier championship season.'));}
  else cached(previousCache,String(prevYear),()=>json('./data/f1/'+prevYear+'.json'),60*60*1000).then(prev=>{
    const match=previousRace(season,race,prev);
    history.replaceChildren(el('h3','','Previous season at this circuit'));
    if(!match){history.append(el('p','f1-muted','No recorded race at this circuit in '+prevYear+'.'));return;}
    const podium=match.results.filter(x=>Number(x.position)>=1&&Number(x.position)<=3).sort((a,b)=>a.position-b.position);
    history.append(list(podium.map(x=>['P'+x.position+' · '+prevYear,person(x)+' · '+(x.constructorName||'–')])));
  }).catch(()=>history.replaceChildren(el('h3','','Previous season at this circuit'),el('p','f1-muted','Previous season data unavailable.')));
  return card;
}
