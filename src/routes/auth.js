const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireRole } = require('../auth');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publicUser(u) {
  const { passwordHash, ...rest } = u;
  return rest;
}

router.post('/registo', async (req, res) => {
  const nome = (req.body.nome || '').trim();
  const email = (req.body.email || '').trim().toLowerCase();
  const telefone = (req.body.telefone || '').trim();
  const password = req.body.password || '';

  if (!nome || nome.length < 2) {
    return res.status(400).json({ erro: 'Indica o teu nome.' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ erro: 'Email inválido.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ erro: 'A password deve ter pelo menos 6 caracteres.' });
  }

  const users = db.read('users');
  if (users.some((u) => u.email === email)) {
    return res.status(409).json({ erro: 'Já existe uma conta com este email.' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = {
    id: db.nextId(users),
    nome,
    email,
    telefone,
    passwordHash,
    role: 'cliente',
    criadoEm: new Date().toISOString(),
  };
  users.push(user);
  db.write('users', users);

  req.session.userId = user.id;
  req.session.role = user.role;
  res.status(201).json(publicUser(user));
});

router.post('/login', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';

  const users = db.read('users');
  const user = users.find((u) => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ erro: 'Email ou password incorretos.' });
  }

  req.session.userId = user.id;
  req.session.role = user.role;
  res.json(publicUser(user));
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/eu', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ erro: 'Sessão não iniciada.' });
  const users = db.read('users');
  const user = users.find((u) => u.id === req.session.userId);
  if (!user) return res.status(401).json({ erro: 'Sessão não iniciada.' });
  res.json(publicUser(user));
});

// Lista mínima de clientes (id + nome + telefone), para o gestor associar
// nomes aos pedidos de marcação sem expor password ou email de todos.
router.get('/clientes', requireRole('gestor'), (req, res) => {
  const clientes = db
    .read('users')
    .filter((u) => u.role === 'cliente')
    .map((u) => ({ id: u.id, nome: u.nome, telefone: u.telefone }));
  res.json(clientes);
});

module.exports = router;
