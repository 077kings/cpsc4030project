const el = id => document.getElementById(id);
const models = ['LAP', 'LineageMapper', 'Trackastra'];
const definitions = {
  recall: 'Share of observed links recovered.',
  precision: 'Share of predicted links that match ground truth.',
  f1: 'Harmonic mean of link precision and recall.'
};
let field = '103', model = 'Trackastra';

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
  el('definition').textContent = definitions[metric] + ' Includes all movement distances for ordinary one-to-one GT transitions. Select a score to explore the field.';
  el('maps').replaceChildren();
  const card = document.createElement('article');
  const grid = table(['Field', ...models]);
  for (const [id, record] of Object.entries(fields)) {
    const row = grid.tBodies[0].insertRow();
    row.insertCell().textContent = id;
    for (const name of models) {
      const group = record.models[name];
      const value = score(group, metric);
      const button = document.createElement('button');
      button.textContent = value === null ? '—' : (100 * value).toFixed(1) + '%';
      button.title = id + ' · ' + name + ' · ' + group.total + ' observed links';
      button.setAttribute('aria-label', button.title + ' · ' + button.textContent);
      button.setAttribute('aria-pressed', field === id && model === name);
      if (value !== null) {
        button.style.background = 'hsl(169 42% ' + (96 - value * 68) + '%)';
        button.style.color = value > .66 ? 'white' : '#102e29';
      }
      button.onclick = () => {
        if (field !== id) resetViewport();
        field = id; model = name;
        render();
        el('detail').scrollIntoView({block:'nearest'});
        el('selection').focus({preventScroll:true});
      };
      row.insertCell().append(button);
    }
  }
  card.append(grid);
  el('maps').append(card);
  const splits = table(['Field', 'GT', ...models]);
  for (const [id, record] of Object.entries(fields)) {
    const row = splits.tBodies[0].insertRow();
    for (const value of [id, record.divisions, ...models.map(name => record.models[name].splits)]) row.insertCell().textContent = value;
  }
  el('division').replaceChildren(splits);
  const group = fields[field].models[model];
  el('selection').textContent = 'Observed vs. predicted displacement · Field ' + field;
  el('counts').textContent = model + ' recovered ' + group.correct.toLocaleString() + ' of ' +
    group.total.toLocaleString() + ' observed links in this field.';
  draw();
}

const hues = [214, 25, 156];
const enabled = new Set(models);

const canvas = el('displacement');
const left = 68, topEdge = 20;
function plotBounds(rect) {
  return {right: rect.width - 26, bottom: rect.height - 102};
}
// Viewport bounds are fractions of the original square-root axes.
let viewX = 0, viewY = 0, span = 1;
let drag = null, frameRequest = 0;
const clamp = (value, max) => Math.max(0, Math.min(max, value));

function resetViewport() {
  viewX = viewY = 0;
  span = 1;
}

function redrawViewport() {
  if (frameRequest) return;
  frameRequest = requestAnimationFrame(() => {
    frameRequest = 0;
    draw();
  });
}

function zoom(factor, anchorX = 0.5, anchorY = 0.5) {
  const next = Math.max(1/32, Math.min(1, span/factor));
  viewX = clamp(viewX + anchorX*(span-next), 1-next);
  viewY = clamp(viewY + anchorY*(span-next), 1-next);
  span = next;
  redrawViewport();
}

function plotPosition(event) {
  const rect = canvas.getBoundingClientRect();
  const {right, bottom} = plotBounds(rect);
  const px = event.clientX - rect.left;
  const py = event.clientY - rect.top;
  return [(px-left)/(right-left), (bottom-py)/(bottom-topEdge)];
}

el('zoom-in').onclick = () => zoom(2);
el('zoom-out').onclick = () => zoom(0.5);
el('zoom-reset').onclick = () => { resetViewport(); redrawViewport(); };

canvas.addEventListener('wheel', event => {
  const [x,y] = plotPosition(event);
  if (x<0 || x>1 || y<0 || y>1 || !event.deltaY) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 430 : 1;
  zoom(Math.exp(-event.deltaY*unit*0.002), x, y);
}, {passive:false});

canvas.onpointerdown = event => {
  if (span === 1 || event.button !== 0 || drag) return;
  const [x,y] = plotPosition(event);
  if (x<0 || x>1 || y<0 || y>1) return;
  drag = {x, y, viewX, viewY, id:event.pointerId};
  canvas.setPointerCapture(event.pointerId);
};
canvas.onpointermove = event => {
  if (!drag || event.pointerId !== drag.id) return;
  const [x,y] = plotPosition(event);
  viewX = clamp(drag.viewX + (drag.x-x)*span, 1-span);
  viewY = clamp(drag.viewY + (drag.y-y)*span, 1-span);
  redrawViewport();
};
canvas.onlostpointercapture = () => { drag = null; };
canvas.onkeydown = event => {
  const offsets = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,1], ArrowDown:[0,-1]};
  if (!Object.hasOwn(offsets, event.key) || span === 1) return;
  event.preventDefault();
  const [dx,dy] = offsets[event.key];
  viewX = clamp(viewX + dx*span/5, 1-span);
  viewY = clamp(viewY + dy*span/5, 1-span);
  redrawViewport();
};

function symbol(ctx, kind, x, y, radius) {
  ctx.beginPath();
  if (kind === 'missing') {
    ctx.moveTo(x-radius, y-radius);
    ctx.lineTo(x+radius, y+radius);
    ctx.moveTo(x+radius, y-radius);
    ctx.lineTo(x-radius, y+radius);
  } else if (kind === 'match') {
    ctx.arc(x, y, radius, 0, Math.PI*2);
  } else {
    const sides = kind === 'wrong' ? 3 : 4;
    for (let n = 0; n < sides; n++) {
      const angle = n * 2*Math.PI/sides - Math.PI/2;
      const px = x + radius*Math.cos(angle), py = y + radius*Math.sin(angle);
      if (n === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  ctx.stroke();
}

function draw() {
  const rows = benchmark[el('line').value][field].observations;
  el('zoom-level').textContent = Number((1/span).toFixed(2)) + '×';
  el('zoom-in').disabled = span <= 1/32;
  el('zoom-reset').disabled = el('zoom-out').disabled = span === 1;
  canvas.classList.toggle('zoomed', span < 1);
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(rect.width * ratio);
  const height = Math.round(rect.height * ratio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(width / rect.width, 0, 0, height / rect.height, 0, 0);
  const {right, bottom} = plotBounds(rect);
  // A shared square-root scale keeps short movements legible alongside outliers.
  let limit = 1;
  for (const [observed, ...outputs] of rows) {
    limit = Math.max(limit, observed);
    for (const links of outputs) for (const [distance] of links) {
      if (distance !== null) limit = Math.max(limit, distance);
    }
  }
  limit = Math.ceil(limit/10)*10;
  const top = topEdge;
  const fraction = distance => Math.sqrt(distance/limit);
  const x = distance => left + (fraction(distance)-viewX)/span*(right-left);
  const y = distance => bottom - (fraction(distance)-viewY)/span*(bottom-top);
  ctx.clearRect(0, 0, rect.width, rect.height);
  ctx.font = '13px system-ui';
  ctx.fillStyle = '#38545c';
  for (let i=0; i<=4; i++) {
    const px = left + i/4*(right-left), py = bottom - i/4*(bottom-top);
    const tick = origin => Number((limit*(origin + span*i/4)**2).toPrecision(4));
    ctx.strokeStyle = '#dce6e4';
    ctx.beginPath();
    ctx.moveTo(px, top); ctx.lineTo(px, bottom);
    ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(tick(viewY), left-8, py+4);
    ctx.textAlign = 'center'; ctx.fillText(tick(viewX), px, bottom+18);
  }
  ctx.strokeStyle = '#748782';
  ctx.setLineDash([5,4]);
  ctx.save();
  ctx.beginPath(); ctx.rect(left,top,right-left,bottom-top); ctx.clip();
  ctx.beginPath(); ctx.moveTo(x(0),y(0)); ctx.lineTo(x(limit),y(limit)); ctx.stroke();
  ctx.restore();
  ctx.setLineDash([]);
  ctx.fillStyle = '#edf2f1'; ctx.fillRect(left,bottom+26,right-left,36);
  ctx.fillStyle = '#38545c';
  ctx.textAlign = 'right'; ctx.fillText('No link', left-8, bottom+49);
  ctx.textAlign = 'center'; ctx.fillText('Observed displacement (px, square-root scale)', (left+right)/2, bottom+86);
  ctx.save(); ctx.translate(18, (top+bottom)/2); ctx.rotate(-Math.PI/2);
  ctx.fillText('Predicted displacement (px)', 0, 0); ctx.restore();

  let shown = 0, missing = 0, unknown = 0;
  // Draw errors last so the many correct links cannot cover them.
  const passes = el('connections').value === 'errors' ? ['other'] : ['match','other'];
  for (const pass of passes) {
    for (const [i,name] of models.entries()) {
      if (!enabled.has(name)) continue;
      const radius = 4.8-i*1.4;
      for (const row of rows) {
        const links = row[i+1], px = x(row[0]);
        if (px < left || px > right) continue;
        if (!links.length && pass === 'other') {
          ctx.strokeStyle = 'hsl('+hues[i]+' 55% 40%)';
          symbol(ctx,'missing',px,bottom+33+11*i,3);
          missing++;
        }
        for (const [distance,error,kind] of links) {
          if ((kind === 'match') !== (pass === 'match')) continue;
          if (distance === null) { unknown++; continue; }
          const py = y(distance);
          if (py < top || py > bottom) continue;
          const saturation = 22 + 78*Math.min(error/30, 1);
          ctx.strokeStyle = 'hsl('+hues[i]+' '+saturation+'% 40%)';
          symbol(ctx,kind,px,py,radius);
          shown++;
        }
      }
    }
  }
  el('coverage').textContent = shown.toLocaleString()+' predicted links plotted · '+
    missing.toLocaleString()+' missing links · '+unknown+' predictions without coordinates. Coincident marks overlap.';
}

for (const [i,name] of models.entries()) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = true;
  input.style.accentColor = 'hsl('+hues[i]+' 76% 38%)';
  input.onchange = () => {
    if (input.checked) enabled.add(name);
    else enabled.delete(name);
    draw();
  };
  label.append(input, name);
  el('layers').append(label);
}
el('connections').onchange = draw;
el('line').replaceChildren(...Object.keys(benchmark).map(name => new Option(name, name)));
el('line').value = 'MCF10A';
el('line').onchange = () => {
  resetViewport();

  field = Object.keys(benchmark[el('line').value])[0];
  render();
};
el('metric').onchange = render;
new ResizeObserver(redrawViewport).observe(canvas);

// Moving the window between displays can change pixel density without resizing it.
function watchPixelDensity() {
  const media = window.matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)');
  media.addEventListener('change', () => {
    watchPixelDensity();
    redrawViewport();
  }, {once: true});
}
watchPixelDensity();
render();
