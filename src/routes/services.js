const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');

const router = express.Router();

router.get('/', (req, res) => {
  const services = db.read('services');
  const incluirInativos = req.session.role === 'gestor' && req.query.all === '1';
  res.json(incluirInativos ? services : services.filter((s) => s.ativo));
});

router.post('/', requireRole('gestor'), (req, res) => {
  const nome = (req.body.nome || '').trim();
  const categoria = (req.body.categoria || '').trim();
  const duracaoMin = parseInt(req.body.duracaoMin, 10);
  const preco = parseFloat(req.body.preco);
  const contaParaFidelidade = !!req.body.contaParaFidelidade;

  if (!nome) return res.status(400).json({ erro: 'Indica o nome do serviço.' });
  if (!Number.isFinite(duracaoMin) || duracaoMin <= 0) {
    return res.status(400).json({ erro: 'Duração inválida.' });
  }
  if (!Number.isFinite(preco) || preco < 0) {
    return res.status(400).json({ erro: 'Preço inválido.' });
  }

  const services = db.read('services');
  const service = {
    id: db.nextId(services),
    nome,
    categoria,
    duracaoMin,
    preco,
    contaParaFidelidade,
    ativo: true,
  };
  services.push(service);
  db.write('services', services);
  res.status(201).json(service);
});

router.put('/:id', requireRole('gestor'), (req, res) => {
  const services = db.read('services');
  const service = services.find((s) => s.id === parseInt(req.params.id, 10));
  if (!service) return res.status(404).json({ erro: 'Serviço não encontrado.' });

  const { nome, categoria, duracaoMin, preco, contaParaFidelidade, ativo } = req.body;
  if (nome !== undefined) service.nome = String(nome).trim();
  if (categoria !== undefined) service.categoria = String(categoria).trim();
  if (duracaoMin !== undefined) {
    const d = parseInt(duracaoMin, 10);
    if (!Number.isFinite(d) || d <= 0) return res.status(400).json({ erro: 'Duração inválida.' });
    service.duracaoMin = d;
  }
  if (preco !== undefined) {
    const p = parseFloat(preco);
    if (!Number.isFinite(p) || p < 0) return res.status(400).json({ erro: 'Preço inválido.' });
    service.preco = p;
  }
  if (contaParaFidelidade !== undefined) service.contaParaFidelidade = !!contaParaFidelidade;
  if (ativo !== undefined) service.ativo = !!ativo;

  db.write('services', services);
  res.json(service);
});

// Soft delete: mantém o histórico de marcações intacto.
router.delete('/:id', requireRole('gestor'), (req, res) => {
  const services = db.read('services');
  const service = services.find((s) => s.id === parseInt(req.params.id, 10));
  if (!service) return res.status(404).json({ erro: 'Serviço não encontrado.' });
  service.ativo = false;
  db.write('services', services);
  res.json({ ok: true });
});

module.exports = router;
