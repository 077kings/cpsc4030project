const fields = {HEK293T:[2,5,8], 'MDA-MB-231':[1,2,3], MCF10A:[102,103,104], U87:[1,2,4]};
const models = ['LAP','LineageMapper','Trackastra'];
const $ = id => document.getElementById(id);
let data, request = 0;
function options(select, values) { select.replaceChildren(...values.map(v => new Option(v, v))); }
options($('line'), Object.keys(fields));
function setFields(){ options($('field'), fields[$('line').value].map(n => `FLD_${n}`)); load(); }
$('line').addEventListener('change', setFields);
$('field').addEventListener('change', load);
$('movement').addEventListener('change', render);
$('metric').addEventListener('change', render);
async function load(){
 const token = ++request, line = $('line').value, field = $('field').value;
 $('status').textContent = 'Loading data…'; data = null; $('chart').replaceChildren(); $('results').replaceChildren(); $('sample').textContent = '';
 const paths = [`data/GT/${line}/GT_${field}.csv`, `data/LAP/${line}/${field}/lap_assignments_${field}.csv`, `data/LineageMapper/${line}/${field}/lineagemapper_links.csv`, `data/Trackastra/${line}/${field}/trackastra_links_ilp.csv`];
 try { const files = await Promise.all(paths.map(p => d3.csv(p))); if(token !== request) return; data = files; render(); }
 catch(e){ if(token === request) $('status').textContent = 'Could not load the data. Start a local web server and check that the CSV files are available.'; }
}
function key(a,b,c,d){ return [a,b,c,d].map(x => String(x).trim().replace(/\.0+$/, '')).join('|'); }
function render(){
 if(!data) return;
 const movement = $('movement').value, metric = $('metric').value;
 const gt = new Set(), sources = new Set();
 for(const r of data[0]){
  const distance = Number(r.DISPLACEMENT);
  if(r.cell_lifecycle !== 'normal' || !r.target_spot_id || !r.DISPLACEMENT || !Number.isFinite(distance)) continue;
  if(movement === 'slow' && distance >= 10 || movement === 'medium' && (distance < 10 || distance >= 30) || movement === 'fast' && distance < 30) continue;
  sources.add(key(r.frame_t,r.frame_t_plus_1,r.cell_id,''));
  gt.add(key(r.frame_t,r.frame_t_plus_1,r.cell_id,r.target_spot_id));
 }
 const scores = models.map((name,i) => {
  const predicted = new Set();
  for(const r of data[i+1]) if(sources.has(key(r.frame_start,r.frame_end,r.source_cell_id,''))) predicted.add(key(r.frame_start,r.frame_end,r.source_cell_id,r.target_spot_id));
  let correct = 0; for(const k of predicted) if(gt.has(k)) correct++;
  const recall = gt.size ? correct/gt.size : null, precision = predicted.size ? correct/predicted.size : null;
  const f1 = recall === null || precision === null ? null : (recall+precision ? 2*recall*precision/(recall+precision) : 0);
  return {name,correct,missed:gt.size-correct,incorrect:predicted.size-correct,recall,precision,f1};
 });
 const percent = x => x === null ? '—' : `${(100*x).toFixed(1)}%`;
 const labels = {recall:['Link recall','Share of observed links recovered by each model.'],precision:['Link precision','Share of scored predicted links that match ground truth.'],f1:['Link F1 score','Balance between precision and recall.']};
 $('chart-title').textContent = labels[metric][0]; $('description').textContent = labels[metric][1];
 $('sample').innerHTML = `<strong>${gt.size.toLocaleString()}</strong>observed links`;
 $('chart').replaceChildren(...scores.map(s => { const row = document.createElement('div'); row.className='bar-row'; const label=document.createElement('span'); label.textContent=s.name; const track=document.createElement('div'); track.className='track'; const bar=document.createElement('div'); bar.className='bar'; bar.style.width=`${(s[metric] || 0)*100}%`; track.append(bar); const value=document.createElement('span'); value.textContent=percent(s[metric]); row.append(label,track,value); return row; }));
 $('results').replaceChildren(...scores.map(s => { const row=document.createElement('tr'); [s.name,s.correct.toLocaleString(),s.missed.toLocaleString(),s.incorrect.toLocaleString(),percent(s.recall),percent(s.precision),percent(s.f1)].forEach(v => {const td=document.createElement('td');td.textContent=v;row.append(td)});return row; }));
 $('status').textContent = gt.size ? 'Bars use a fixed 0–100% scale. Higher is better.' : 'No eligible ground-truth links match this selection.';
}
setFields();
