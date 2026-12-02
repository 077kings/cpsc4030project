const el = id => document.getElementById(id);
const models = ['LAP', 'LineageMapper', 'Trackastra'];
const ranges = ['All movements', 'Under 10 px', '10 to <30 px', '30 px and above'];
const definitions = {
  recall: 'Share of observed links recovered.',
  precision: 'Share of predicted links that match ground truth.',
  f1: 'Harmonic mean of link precision and recall.'
};
let field = '103', model = 'Trackastra', bin = 3;

function score(group, metric) {
  const denominator = {recall: group.total, precision: group.predicted, f1: group.total + group.predicted}[metric];
  return denominator ? group.correct * (metric === 'f1' ? 2 : 1) / denominator : null;
}

function table(headings) {
  const node = document.createElement('table');
  const row = node.createTHead().insertRow();
  for (const heading of headings) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = heading;
    row.append(th);
  }
  node.createTBody();
  return node;
}

function render() {
  const fields = benchmark[el('line').value];
  const metric = el('metric').value;
  el('definition').textContent = definitions[metric] + ' Scored on ordinary one-to-one GT transitions. Select a score to inspect its links.';
  el('maps').replaceChildren();
  ranges.forEach((range, index) => {
    const card = document.createElement('article');
    const title = document.createElement('h3');
    title.textContent = range;
    const grid = table(['Field', ...models]);
    for (const [id, record] of Object.entries(fields)) {
      const row = grid.tBodies[0].insertRow();
      row.insertCell().textContent = id;
      for (const name of models) {
        const group = record.models[name].bins[index];
        const value = score(group, metric);
        const button = document.createElement('button');
        button.textContent = value === null ? '—' : (100 * value).toFixed(1) + '%';
        button.title = id + ' · ' + name + ' · ' + range + ' · ' + group.total + ' observed links';
        button.setAttribute('aria-label', button.title + ' · ' + button.textContent);
        button.setAttribute('aria-pressed', field === id && model === name && bin === index);
        if (value !== null) {
          button.style.background = 'hsl(169 42% ' + (96 - value * 68) + '%)';
          button.style.color = value > .66 ? 'white' : '#102e29';
        }
        button.onclick = () => {
          field = id; model = name; bin = index;
          render();
          el('detail').scrollIntoView({block:'nearest'});
          el('example').focus({preventScroll:true});
        };
        row.insertCell().append(button);
      }
    }
    card.append(title, grid);
    el('maps').append(card);
  });
  const splits = table(['Field', 'GT', ...models]);
  for (const [id, record] of Object.entries(fields)) {
    const row = splits.tBodies[0].insertRow();
    for (const value of [id, record.divisions, ...models.map(name => record.models[name].splits)]) row.insertCell().textContent = value;
  }
  el('division').replaceChildren(splits);
  const group = fields[field].models[model].bins[bin];
  el('selection').textContent = model + ' · Field ' + field + ' · ' + ranges[bin];
  el('counts').textContent = group.correct + ' of ' + group.total + ' GT links recovered. ' +
    (group.predicted - group.correct) + ' incorrect predicted links. ' + group.missing + ' sources with no prediction.';
  const outcomes = ['Different target', 'No prediction', 'Match + extra link', 'Exact match'].filter(key => group.examples[key]);
  el('example').replaceChildren(...outcomes.map(key => new Option(key, key)));
  draw();
}

function draw() {
  const group = benchmark[el('line').value][field].models[model].bins[bin];
  const ex = group.examples[el('example').value];
  if (!ex) {
    el('drawing').replaceChildren();
    el('caption').textContent = 'No observed transitions in this range.';
    return;
  }
  const points = [ex.source, ex.target, ...ex.predictions.filter(p => p[1] !== null)];
  const xs = points.map(p => p[1]), ys = points.map(p => p[2]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
  const scale = Math.min(330 / Math.max(1, xmax-xmin), 110 / Math.max(1, ymax-ymin));
  const x = p => 200 + (p[1] - (xmin+xmax)/2) * scale;
  const y = p => 80 + (p[2] - (ymin+ymax)/2) * scale;
  const path = (p, stroke, dash) => '<line x1="'+x(ex.source)+'" y1="'+y(ex.source)+'" x2="'+x(p)+'" y2="'+y(p)+'" stroke="'+stroke+'" stroke-width="3" stroke-dasharray="'+dash+'"/>';
  const circle = (p, radius, fill, stroke) => '<circle cx="'+x(p)+'" cy="'+y(p)+'" r="'+radius+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="3"/>';
  let marks = path(ex.target, '#148078', 'none') + circle(ex.target, 7, 'white', '#148078');
  for (const p of ex.predictions.filter(p => p[1] !== null)) marks += path(p, '#a34916', '5 5') + circle(p, 3, '#a34916', '#a34916');
  marks += circle(ex.source, 4, '#162f39', '#162f39');
  el('drawing').innerHTML = '<svg role="img" aria-label="Local cell transition in image coordinates" viewBox="0 0 400 160">'+marks+'</svg>';
  const predicted = ex.predictions.map(p => p[0] + (p[1] === null ? ' (position unavailable)' : '')).join(', ') || 'none';
  const distance = Math.hypot(ex.target[1]-ex.source[1], ex.target[2]-ex.source[2]);
  el('caption').textContent = 'Frames '+ex.frame+' → '+(ex.frame+1)+'. Source '+ex.source[0]+' (black) moved '+distance.toFixed(1)+' px to GT '+ex.target[0]+' (teal ring). Predicted target(s) '+predicted+' (orange when present).';
}

el('line').replaceChildren(...Object.keys(benchmark).map(name => new Option(name, name)));
el('line').value = 'MCF10A';
el('line').onchange = () => {
  field = Object.keys(benchmark[el('line').value])[0];
  render();
};
el('metric').onchange = render;
el('example').onchange = draw;
render();
