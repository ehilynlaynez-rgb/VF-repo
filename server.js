
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import sqlite3 from 'sqlite3';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';

dotenv.config();
function notify(type, payloadObj){
  const payload = JSON.stringify(payloadObj||{});
  return run(`INSERT INTO notifications (type,payload) VALUES (?,?)`, [type, payload]);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const ORIGIN = process.env.ORIGIN || `http://localhost:${PORT}`;

// ---- App setup
const app = express();
app.use(cors({ origin: ORIGIN, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.static(__dirname));

// ---- DB helpers
const dbPath = path.join(__dirname, 'db.sqlite');
const sqlite = sqlite3.verbose();
const db = new sqlite.Database(dbPath);

function run(sql, params=[]) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err){
      if(err) reject(err); else resolve(this);
    });
  });
}
function all(sql, params=[]) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, function(err, rows){
      if(err) reject(err); else resolve(rows);
    });
  });
}
function get(sql, params=[]) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, function(err, row){
      if(err) reject(err); else resolve(row);
    });
  });
}

// ---- Init schema (idempotent)
async function init(){
  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin','tecnico','instructor'))
  );`);

  await run(`CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    module TEXT NOT NULL,
    color TEXT DEFAULT '#22c55e',
    is_occupied INTEGER DEFAULT 0,
    occupied_by_user_id INTEGER
  );`);

  await run(`CREATE TABLE IF NOT EXISTS resources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    code TEXT,
    status TEXT DEFAULT 'activo',
    origin_room_id INTEGER
  );`);

  await run(`CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    Aula_id INTEGER NOT NULL,
    Usuario_id INTEGER NOT NULL,
    Fecha_inicio TEXT NOT NULL,
    Fecha_fin TEXT NOT NULL,
    estado TEXT DEFAULT 'Reservado'
  );`);

  await run(`CREATE TABLE IF NOT EXISTS damages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resource_id INTEGER NOT NULL,
    description TEXT NOT NULL,
    photo TEXT,
    status TEXT DEFAULT 'reportado'
  );`);

  // seed default admin if not exists
  const admin = await get(`SELECT * FROM users WHERE email=?`, ['admin@intecap.gt']);
  if(!admin){
    const hash = await bcrypt.hash('Admin123!', 10);
    await run(`INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)`, ['Administrador','admin@intecap.gt',hash,'admin']);
  }
}
await init();

// ---- Auth: Option A (name,email,password,role)
// NOTE: We support plain-text legacy rows too (will be upgraded on successful login).
app.post('/api/register', async (req,res) => {
  try{
    const { name, email, password, role='instructor' } = req.body || {};
    if(!name || !email || !password){
      return res.status(400).json({ ok:false, error:'Faltan datos' });
    }
    const exists = await get(`SELECT id FROM users WHERE email=?`, [email]);
    if(exists) return res.status(400).json({ ok:false, error:'Este correo ya está registrado' });
    const hash = await bcrypt.hash(password, 10);
    const r = await run(`INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)`, [name, email, hash, role]);
    const user = { id: r.lastID, name, email, role };
    res.json({ ok:true, user });
  }catch(e){
    res.status(500).json({ ok:false, error: e.message });
  }
});

app.post('/api/login', async (req,res) => {
  try{
    const { email, password } = req.body || {};
    if(!email || !password) return res.status(400).json({ ok:false, error:'Faltan datos' });
    const u = await get(`SELECT * FROM users WHERE email=?`, [email]);
    if(!u) return res.status(400).json({ ok:false, error:'Usuario no encontrado' });

    let ok = false;
    if(String(u.password || '').startsWith('$2')){
      ok = await bcrypt.compare(password, u.password);
    }else{
      // legacy plain text
      ok = password === u.password;
      if(ok){
        // upgrade to hashed
        const hash = await bcrypt.hash(password, 10);
        await run(`UPDATE users SET password=? WHERE id=?`, [hash, u.id]);
      }
    }
    if(!ok) return res.status(400).json({ ok:false, error:'Contraseña incorrecta' });

    const user = { id: u.id, name: u.name, email: u.email, role: u.role };
    res.json({ ok:true, user });
  }catch(e){
    res.status(500).json({ ok:false, error:e.message });
  }
});

// ---- Spanish-compatible endpoints for dashboard/room
app.get('/api/aulas', async (req,res) => {
  try{
    const rows = await all(`SELECT id, name, module, color, is_occupied FROM rooms ORDER BY id`);
    const aulas = rows.map(r => ({ id: r.id, nombre: r.name, modulo: r.module, color: r.color, color: r.color,
      estado: r.is_occupied ? 'Ocupada' : 'Libre'
    }));
    res.json(aulas);
  }catch(e){
    res.status(500).json({error:e.message});
  }
});

app.get('/api/aulas/:id/recursos', async (req,res) => {
  try{
    const id = Number(req.params.id);
    const rows = await all(`SELECT type, code, status FROM resources WHERE room_id=?`, [id]);
    // Expand rows that have multiple codes separated by newlines
    const out = [];
    for(const r of rows){
      if(r.code && r.code.includes('\n')){
        r.code.split(/\r?\n/).map(s => s.trim()).filter(Boolean).forEach(code => {
          out.push({ tipo: r.type, codigo: code, estado: r.status });
        });
      }else{
        out.push({ tipo: r.type, codigo: r.code || '', estado: r.status });
      }
    }
    res.json(out);
  }catch(e){
    res.status(500).json({error:e.message});
  }
});

// ---- Damage report (compatible)
app.post('/api/danios', async (req,res)=>{
  try{
    const { recurso_id, descripcion } = req.body || {};
    if(!recurso_id) return res.status(400).json({error:'Falta recurso_id'});
    await run(`INSERT INTO damages (resource_code, description) VALUES (?,?)`, [recurso_id, descripcion||'']);
    await run(`UPDATE resources SET status='dañado' WHERE code=?`, [recurso_id]);
    res.json({ ok:true });
  }catch(e){ res.status(500).json({error:e.message}); }
});
    await run(`INSERT INTO damages (resource_id, description, photo) VALUES (?,?,?)`, [recurso_id, descripcion, foto || null]);
    try{ await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);}catch{}
    await notify('danio', { recurso_id, descripcion });

    res.json({ ok:true });
  }catch(e){
    res.status(500).json({error:e.message});
  }
});



// ---- Admin: crear/eliminar aulas
app.post('/api/aulas', async (req,res)=>{
  try{
    const { nombre, modulo, color = '#22c55e' } = req.body || {};
    if(!nombre || !modulo) return res.status(400).json({error:'Faltan datos'});
    const r = await run(`INSERT INTO rooms (name,module,color) VALUES (?,?,?)`, [nombre, modulo, color]);
    res.json({ ok:true, id: r.lastID });
    try{ await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);}catch{}
    await notify('crear_aula', { id: r.lastID, name: nombre, module: modulo, color });

  }catch(e){ res.status(500).json({error:e.message}); }
});
app.delete('/api/aulas/:id', async (req,res)=>{
  try{
    const id = Number(req.params.id);
    await run(`DELETE FROM resources WHERE room_id=?`, [id]);
    await run(`DELETE FROM rooms WHERE id=?`, [id]);
    res.json({ok:true});
  }catch(e){ res.status(500).json({error:e.message}); }
});

// ---- Admin: agregar recursos
app.post('/api/recursos', async (req,res)=>{
  try{
    const { aula_id, tipo, codigo } = req.body || {};
    if(!aula_id || !tipo || !codigo) return res.status(400).json({error:'Faltan datos'});
    const r = await run(`INSERT INTO resources (room_id, type, code, status) VALUES (?,?,?,?)`, [aula_id, tipo, codigo, 'Libre']);
    res.json({ ok:true, id: r.lastID });
    try{ await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);}catch{}
    await notify('crear_recurso', { id: r.lastID, room_id: aula_id, type: tipo, code: codigo });

  }catch(e){ res.status(500).json({error:e.message}); }
});

// ---- Reservas + notificaciones

app.post('/api/reservas', async (req,res)=>{
  try{
    const b = req.body || {};
    // accept both old and new payloads
    const Aula_id = b.Aula_id || b.room_id;
    const Usuario_id = b.Usuario_id || b.user_id;
    const Fecha_inicio = b.Fecha_inicio || b.start;
    const Fecha_fin = b.Fecha_fin || b.end;
    if(!Aula_id || !Usuario_id || !Fecha_inicio || !Fecha_fin){
      return res.status(400).json({error:'Faltan datos'});
    }
    // Anti overlap (Modo A): no permitir cruces
    const overlap = await get(`SELECT id FROM reservations WHERE Aula_id=? AND Fecha_fin > ? AND Fecha_inicio < ? AND estado='Reservado'`, [Aula_id, Fecha_inicio, Fecha_fin]);
    if(overlap){ return res.status(409).json({error:'El aula ya está reservada en ese horario'}); }
    const r = await run(`INSERT INTO reservations (Aula_id,Usuario_id,Fecha_inicio,Fecha_fin,estado) VALUES (?,?,?,?,?)`, [Aula_id,Usuario_id,Fecha_inicio,Fecha_fin,'Reservado']);
    // opcional: marcar room ocupado
    await run(`UPDATE rooms SET is_occupied=1, occupied_by_user_id=? WHERE id=?`, [Usuario_id, Aula_id]);
    res.json({ ok:true, id: r.lastID });
  }catch(e){
    res.status(500).json({error:e.message});
  }
});
    const r = await run(`INSERT INTO reservations (room_id,user_id,start,end,status) VALUES (?,?,?,?,?)`, [room_id,user_id,start,end,'activa']);
    // Insert notification for admins & instructors
    const room = await all(`SELECT name FROM rooms WHERE id=?`, [room_id]);
    const user = await all(`SELECT name FROM users WHERE id=?`, [user_id]);
    const payload = JSON.stringify({ room_id, room_name: room?.[0]?.name || '', user_id, user_name: user?.[0]?.name || '', start, end });
    await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    await run(`INSERT INTO notifications (type,payload) VALUES (?,?)`, ['reserva', payload]);
    res.json({ ok:true, id: r.lastID });
  }catch(e){ res.status(500).json({error:e.message}); }
});

// ---- Préstamos (marca color de origen mediante origin_room_id)
app.post('/api/prestamos', async (req,res)=>{

  try{
    const { from_room_id, to_room_id, resource_code } = req.body || {};
    if(!from_room_id || !to_room_id || !resource_code) return res.status(400).json({error:'Faltan datos'});
    // Move resource by updating its room_id but keep origin via origin_room_id if empty
    const resRow = await all(`SELECT id, room_id, origin_room_id FROM resources WHERE code=?`, [resource_code]);
    if(!resRow.length) return res.status(404).json({error:'Recurso no encontrado'});
    const r0 = resRow[0];
    const origin = r0.origin_room_id || r0.room_id;
    await run(`UPDATE resources SET room_id=?, origin_room_id=? WHERE id=?`, [to_room_id, origin, r0.id]);
    res.json({ ok:true });
  }catch(e){ res.status(500).json({error:e.message}); }
});

// ---- Notificaciones (filtradas por rol)
app.get('/api/notificaciones', async (req,res)=>{
  try{
    const role = (req.query.role||'').toLowerCase();
    await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    const rows = await all(`SELECT id,type,payload,created_at FROM notifications ORDER BY id DESC LIMIT 50`);
    const filt = rows.filter(n => {
      if(role==='admin') return true; // admin sees all
      if(role==='tecnico') return n.type==='danio' || n.type==='reserva';
      // instructor
      return n.type==='reserva';
    });
    res.json(filt);
  }catch(e){ res.status(500).json({error:e.message}); }
});



// ---- Reserva activa por aula
app.get('/api/aulas/:id/reserva_activa', async (req,res)=>{
  try{
    const id = +req.params.id;
    const nowIso = new Date().toISOString();
    const r = await get(`SELECT r.id, r.Aula_id, r.Usuario_id, r.Fecha_inicio, r.Fecha_fin, u.name as usuario
                          FROM reservations r JOIN users u ON u.id=r.Usuario_id
                          WHERE r.Aula_id=? AND r.estado='Reservado' AND r.Fecha_fin > ?
                          ORDER BY r.Fecha_inicio DESC LIMIT 1`, [id, nowIso]);
    res.json(r||{});
  }catch(e){ res.status(500).json({error:e.message}); }
});
    }else{
      res.json({ activa:false });
    }
  }catch(e){ res.status(500).json({error:e.message}); }
});


// ---- Fallback to index
app.get('/', (req,res)=>{
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('*', (req,res)=>{
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, ()=> console.log(`Servidor corriendo en ${PORT}`));


// Resumen de aulas con 'Reservado por' y estado
app.get('/api/aulas/resumen', async (req,res)=>{
  try{
    const aulas = await all(`SELECT id, name, module, color, is_occupied FROM rooms`);
    const nowIso = new Date().toISOString();
    const rows = await all(`SELECT r.Aula_id, r.Usuario_id, r.Fecha_inicio, r.Fecha_fin, u.name as usuario
                            FROM reservations r JOIN users u ON u.id=r.Usuario_id
                            WHERE r.estado='Reservado' AND r.Fecha_fin > ?`, [nowIso]);
    const mapa = {};
    rows.forEach(x=> { mapa[x.Aula_id]=x; });
    const out = aulas.map(a=>{
      const r = mapa[a.id];
      return { id:a.id, name:a.name, module:a.module, color:a.color, ocupado: !!r || a.is_occupied, reservado_por: r?.usuario||null, hasta: r?.Fecha_fin||null };
    });
    res.json(out);
  }catch(e){ res.status(500).json({error:e.message}); }
});
