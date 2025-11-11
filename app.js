
const API = location.origin + '/api';

async function jpost(path, body){
  const res = await fetch(API + path, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify(body || {})
  });
  return res.json();
}

function storeUser(u){
  // Normalize keys for both old/new dashboards
  const user = {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role
  };
  // Back-compat for Spanish keys expected by dashboard.js
  user.nombre = user.name;
  user.correo = user.email;
  user.rol = user.role;
  localStorage.setItem('user', JSON.stringify(user));
}

document.addEventListener('DOMContentLoaded', () => {
  const loginBtn = document.getElementById('loginBtn');
  const registerBtn = document.getElementById('registerBtn');
  const scrollReg = document.getElementById('scrollReg');

  if(loginBtn){
    loginBtn.addEventListener('click', async () => {
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      if(!email || !password){ $toast('Completa tu correo y contraseña','warning'); return; }
      try{
        const res = await jpost('/login', {email,password});
        if(res.ok && res.user){
          storeUser(res.user);
          location.href = '/dashboard.html';
        }else{
          $toast(res.error || 'No se pudo iniciar sesión','error');
        }
      }catch(e){
        $toast('Error de conexión','error');
      }
    });
  }

  if(registerBtn){
    registerBtn.addEventListener('click', async () => {
      const name = document.getElementById('r_name').value.trim();
      const email = document.getElementById('r_email').value.trim();
      const password = document.getElementById('r_password').value;
      const role = document.getElementById('r_role').value;
      if(!name || !email || !password){ $toast('Completa los campos','warning'); return; }
      try{
        const res = await jpost('/register', {name,email,password,role});
        if(res.ok && res.user){
          storeUser(res.user);
          location.href = '/dashboard.html';
        }else{
          $toast(res.error || 'No se pudo registrar','error');
        }
      }catch(e){
        $toast('Error de conexión','error');
      }
    });
  }

  if(scrollReg){
    scrollReg.addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById('regBox')?.scrollIntoView({behavior:'smooth'});
    });
  }
});


document.addEventListener('DOMContentLoaded', () => {
  const logout = document.getElementById('logout');
  if (logout) {
    logout.addEventListener('click', () => {
      localStorage.clear();
      window.location.href = '/';
    });
  }
});
