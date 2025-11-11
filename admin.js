
const API = location.origin + '/api';

function $(s){ return document.querySelector(s); }
function el(tag, cls){ const e=document.createElement(tag); if(cls) e.className=cls; return e; }

async function jsonFetch(url, opts={}){
  const r = await fetch(url, { headers:{'Content-Type':'application/json'}, ...opts });
  if(!r.ok) throw new Error((await r.text())||r.statusText);
  try{ return await r.json(); }catch{ return {}; }
}

function setupTabs(){
  const a=$('#tabAulas'), r=$('#tabRecursos'), pa=$('#panelAulas'), pr=$('#panelRecursos');
  a.onclick = ()=>{ a.classList.add('bg-cyan-700'); r.classList.remove('bg-cyan-700'); r.classList.add('bg-slate-800'); pa.classList.remove('hidden'); pr.classList.add('hidden'); };
  r.onclick = ()=>{ r.classList.add('bg-cyan-700'); a.classList.remove('bg-cyan-700'); a.classList.add('bg-slate-800'); pr.classList.remove('hidden'); pa.classList.add('hidden'); };
}

async function loadRooms(){
  const rooms = await jsonFetch('/api/aulas');
  const list = $('#roomList'); list.innerHTML='';
  rooms.forEach(x=>{
    const row = el('div','flex items-center justify-between bg-slate-900/60 border border-slate-800 rounded-xl p-3');
    row.innerHTML = `<div class="flex items-center gap-2 text-sm">
      <span class="inline-block w-3 h-3 rounded-full" style="background:${x.color||'#22c55e'}"></span>
      <b>${x.nombre}</b> · ${x.modulo} · <span class="${(x.estado==='Libre'?'libre':'ocupada')}">${x.estado}</span>
    </div>
    <div class="flex gap-2">
      <button data-id="${x.id}" class="px-3 py-1 bg-rose-700 rounded">Eliminar</button>
    </div>`;
    list.appendChild(row);
  });
  list.querySelectorAll('button[data-id]').forEach(btn=> btn.onclick = async ()=>{
    if(!confirm('¿Eliminar aula?')) return;
    const r = await jsonFetch('/api/aulas/'+btn.dataset.id, { method:'DELETE' });
    if(r.error){ $toast(r.error,'error'); return; }
    $toast('Aula eliminada','success'); loadRooms(); loadRoomsIntoSelect();
  });
}

async function loadRoomsIntoSelect(){
  const rooms = await jsonFetch('/api/aulas');
  const sel = $('#resRoom'); if(!sel) return;
  sel.innerHTML = rooms.map(r=>`<option value="${r.id}">${r.nombre}</option>`).join('');
}

function setupRoomForm(){
  $('#roomForm').onsubmit = async (e)=>{
    e.preventDefault();
    const nombre = $('#roomName').value.trim();
    const modulo = $('#roomModule').value.trim();
    const color = $('#roomColor').value || '#22c55e';
    if(!nombre || !modulo){ $toast('Completa nombre y módulo','warning'); return; }
    const r = await jsonFetch('/api/aulas', { method:'POST', body: JSON.stringify({ nombre, modulo, color }) });
    if(r.error){ $toast(r.error,'error'); return; }
    $toast('Aula creada','success'); e.target.reset(); $('#roomColor').value=color; loadRooms(); loadRoomsIntoSelect();
  };
}

function setupResForm(){
  $('#resForm').onsubmit = async (e)=>{
    e.preventDefault();
    const tipo = $('#resType').value.trim();
    const codigo = $('#resCode').value.trim();
    const aula_id = +$('#resRoom').value;
    if(!tipo || !codigo){ $toast('Completa tipo y código','warning'); return; }
    const r = await jsonFetch('/api/recursos', { method:'POST', body: JSON.stringify({ tipo, codigo, aula_id }) });
    if(r.error){ $toast(r.error,'error'); return; }
    $toast('Recurso agregado','success'); e.target.reset(); loadResources();
  };
}

async function loadResources(){
  const out = $('#resList'); out.innerHTML='';
  const rooms = await jsonFetch('/api/aulas');
  // Build a map of colors
  const colorById = {}; rooms.forEach(r=> colorById[r.id]=r.color||'#22c55e');
  // There is no GET /api/recursos; we'll assemble from aulas/:id/recursos
  for(const room of rooms){
    const recursos = await jsonFetch('/api/aulas/'+room.id+'/recursos');
    recursos.forEach(rc=>{
      const row = el('div','grid grid-cols-4 gap-2 items-center bg-slate-900/60 border border-slate-800 rounded-xl p-3 text-sm');
      row.innerHTML = `<div class="col-span-2 flex items-center gap-2">
        <span class="inline-block w-3 h-3 rounded-full" style="background:${colorById[room.id]}"></span>
        <b>${rc.tipo||'Recurso'}</b> <span class="text-slate-400">${rc.codigo||''}</span>
      </div>
      <div>${room.nombre}</div>
      <div class="${rc.estado==='Libre' ? 'libre':'ocupada'}">${rc.estado||''}</div>`;
      out.appendChild(row);
    });
  }
}

setupTabs();
setupRoomForm();
setupResForm();
loadRooms();
loadRoomsIntoSelect();
loadResources();
