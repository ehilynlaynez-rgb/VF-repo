document.addEventListener('DOMContentLoaded', async () => {
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const role = user.role || user.rol || '';
  const name = user.name || user.nombre || 'Usuario';

  if (!user || !role) {
    location.href = '/';
    return;
  }

  const who = document.getElementById('who');
  if (who) who.textContent = `${name} · ${role}`;

  const adminLink = document.getElementById('adminLink');
  if (adminLink && role === 'admin') adminLink.classList.remove('hidden');

  const logout = document.getElementById('logout');
  if (logout) logout.onclick = () => { localStorage.clear(); location.href = '/'; };

  async function loadAulas() {
    const res = await fetch('/api/aulas/resumen');
    const aulas = await res.json();

    const container =
      document.getElementById('aulasContainer') ||
      document.getElementById('croquisAulas') ||
      document.querySelector('.aulas-container') ||
      document.querySelector('.croquis-container');

    if (!container) return;

    container.innerHTML = aulas.map(a => `
      <div class="aula-card cursor-pointer border border-slate-700 rounded-xl p-4 hover:bg-slate-800/50 transition" data-id="${a.id}">
        <div class="flex items-center gap-2">
          <span class="inline-block w-3 h-3 rounded-full" style="background:${a.color || '#22c55e'}"></span>
          <h3 class="font-semibold">${a.nombre}</h3>
        </div>
        <p class="text-sm text-slate-400">${a.modulo}</p>
        <p class="${a.estado === 'Libre' ? 'text-emerald-400' : 'text-rose-400'} mt-1">${a.estado}</p>
      </div>
    `).join('');

    container.querySelectorAll('.aula-card').forEach(el => {
      el.addEventListener('click', () => {
        location.href = '/room.html?id=' + el.dataset.id;
      });
    });
  }

  const bell = document.getElementById('notifBell');
  const panel = document.getElementById('notifPanel');
  const dot = document.getElementById('notifDot');
  const list = document.getElementById('notifList');
  const closeBtn = document.getElementById('notifClose');

  function togglePanel(forceClose) {
    if (!panel) return;
    if (forceClose) panel.classList.add('hidden');
    else panel.classList.toggle('hidden');
  }

  if (bell) bell.addEventListener('click', () => togglePanel());
  if (closeBtn) closeBtn.addEventListener('click', () => togglePanel(true));

  async function loadNotifs() {
    const r = await fetch('/api/notificaciones?role=' + encodeURIComponent(role));
    const data = await r.json();

    if (Array.isArray(data) && data.length > 0) dot?.classList.remove('hidden');

    if (list) {
      list.innerHTML = data.map(n => {
        let p = {};
        try { p = JSON.parse(n.payload || '{}'); } catch {}

        const when = new Date(n.created_at || Date.now()).toLocaleString();

        let text = '';
        if (n.type === 'reserva') {
          text = `Reserva registrada`;
        } else if (n.type === 'danio') {
          text = `Reporte de daño enviado`;
        } else {
          text = n.type;
        }

        return `
          <div class="rounded-xl border border-slate-700 bg-slate-800/50 p-2">
            <div>${text}</div>
            <div class="text-xs text-slate-400">${when}</div>
          </div>
        `;
      }).join('');
    }
  }

  loadAulas();
  loadNotifs();
  setInterval(loadAulas, 10000);
  setInterval(loadNotifs, 10000);
});
