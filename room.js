
const API = location.origin + '/api';

function $(s){ return document.querySelector(s); }
function el(tag, cls){ const e=document.createElement(tag); if(cls) e.className=cls; return e; }

async function jsonFetch(url, opts={}){
  const r = await fetch(url, { headers:{'Content-Type':'application/json'}, ...opts });
  if(!r.ok) throw new Error((await r.text())||r.statusText);
  try{ return await r.json(); }catch{ return {}; }
}

document.addEventListener('DOMContentLoaded', async ()=>{
  const params = new URLSearchParams(location.search);
  const aulaId = +(params.get('id')||0);
  if(!aulaId){ location.href='/dashboard.html'; return; }

  const aulas = await jsonFetch('/api/aulas');
  const aula = aulas.find(a=> a.id===aulaId);
  if(!aula){ $toast('Aula no encontrada','error'); location.href='/dashboard.html'; return; }
  $('#roomTitle').textContent = aula.nombre;

  // Show active reservation string
  try{
    const act = await jsonFetch(`/api/aulas/${aulaId}/reserva_activa`);
    const badge = $('#roomStatus');
    if(act.activa){
      const fin = new Date(act.fin);
      const hora = fin.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
      badge.innerHTML = `<span class="ocupada">Reservada por ${act.por||'Usuario'} hasta ${hora}</span>`;
    }else{
      badge.innerHTML = `<span class="libre">Libre</span>`;
    }
  }catch{ /* ignore */ }

  // Build order: Reservar, Préstamo, Daño, Lista
  setupReserva(aulaId);
  await loadRecursos(aulaId, aulas); // also sets selects used by préstamo y daño
  setupPrestamo(aulaId, aulas);
  setupDanio(aulaId);
});

function defaultDatePair(){
  const now = new Date();
  const start = new Date(now.getTime() + 5*60*1000);
  const end = new Date(start.getTime() + 60*60*1000);
  const iso = d => new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  return { start: iso(start), end: iso(end) };
}

function setupReserva(aulaId){
  const {start,end} = defaultDatePair();
  $('#inicio').value = start; $('#res_start').value = start;
  $('#fin').value = end; $('#res_end').value = end;
  $('#reservaForm').onsubmit = async (e)=>{
    e.preventDefault();
    const user = JSON.parse(localStorage.getItem('user')||'{}');
    const body = {
      Aula_id: aulaId,
      Usuario_id: user.id || 1,
      Fecha_inicio: ($('#inicio')?.value || $('#res_start').value),
      Fecha_fin: ($('#fin')?.value || $('#res_end').value)
    };
    const r = await jsonFetch('/api/reservas', { method:'POST', body: JSON.stringify(body) });
    if(r.error){ $toast(r.error,'error'); return; }
    $toast('Reserva creada','success');
    // recargar estado activo
    try{ const act = await jsonFetch(`/api/aulas/${aulaId}/reserva_activa`); if(act?.usuario){ $('#roomStatus').textContent = `Reservada por ${act.usuario} hasta ${new Date(act.Fecha_fin).toLocaleString()}`; } }catch{}
  };
}

async function loadRecursos(aulaId, aulas){
  const recursos = await jsonFetch(`/api/aulas/${aulaId}/recursos`);
  const colorMapa = {}; (aulas||[]).forEach(a=> colorMapa[a.id]=a.color||'#22c55e');

  // lista principal
  const list = $('#recursosList'); list.innerHTML='';
  recursos.forEach(rc=>{
    const row = el('div','flex items-center justify-between bg-slate-900/60 border border-slate-800 rounded-xl p-3');
    row.innerHTML = `<div class="flex items-center gap-2 text-sm">
      <span class="inline-block w-3 h-3 rounded-full" style="background:${colorMapa[aulaId]}"></span>
      <b>${rc.tipo}</b> <span class="text-slate-400">${rc.codigo||''}</span>
    </div>
    <div class="${(rc.estado==='Libre'?'libre':'ocupada')}">${ rc.estado && rc.estado.toLowerCase()==='dañado' ? '<span class="text-red-400 font-bold">DAÑADO</span>' : rc.estado }</div>`;
    list.appendChild(row);
  });

  // selects para préstamo y daño
  $('#loanResource').innerHTML = recursos.map(r=> `<option ${ (r.estado && r.estado.toLowerCase()==="dañado") ? "disabled" : "" } value="${r.codigo}">${r.tipo} · ${r.codigo}${ (r.estado && r.estado.toLowerCase()==="dañado") ? " [DAÑADO]" : "" }</option>`).join('');
  $('#damageResource').innerHTML = recursos.map(r=> `<option ${ (r.estado && r.estado.toLowerCase()==="dañado") ? "disabled" : "" } value="${r.codigo}">${r.tipo} · ${r.codigo}${ (r.estado && r.estado.toLowerCase()==="dañado") ? " [DAÑADO]" : "" }</option>`).join('');
}

function setupPrestamo(aulaId, aulas){
  // llenar desplegable de aulas origen/destino
  const selDestino = $('#loanToRoom');
  selDestino.innerHTML = (aulas||[]).map(r=> `<option value="${r.id}">${r.nombre}</option>`).join('');
  $('#loanForm').onsubmit = async (e)=>{
    e.preventDefault();
    const recurso_codigo = $('#loanResource').value;
    const aula_destino_id = +$('#loanToRoom').value;
    const body = { recurso_codigo, aula_origen_id: aulaId, aula_destino_id };
    const r = await jsonFetch('/api/prestamos', { method:'POST', body: JSON.stringify(body) });
    if(r.error){ $toast(r.error,'error'); return; }
    $toast('Préstamo registrado','success');
  };
}

function setupDanio(aulaId){
  $('#damageForm').onsubmit = async (e)=>{
    e.preventDefault();
    const recurso_id = $('#damageResource').value;
    const descripcion = $('#damageDesc').value.trim();
    const body = { recurso_id, descripcion };
    const r = await jsonFetch('/api/danios', { method:'POST', body: JSON.stringify(body) });
    if(r.error){ $toast(r.error,'error'); return; }
    $toast('Reporte de daño enviado','success');
    await loadRecursos(aulaId);
  };
}
