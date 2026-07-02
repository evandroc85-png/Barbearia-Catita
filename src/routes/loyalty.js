const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');
const { calcularFidelidade } = require('../loyalty');

const router = express.Router();

router.get('/', requireRole('cliente'), (req, res) => {
  res.json(calcularFidelidade(req.session.userId));
});

// Visão do gestor sobre a fidelidade de todos os clientes, para identificar
// quem já tem oferta grátis disponível.
router.get('/clientes', requireRole('gestor'), (req, res) => {
  const clientes = db.read('users').filter((u) => u.role === 'cliente');
  const resultado = clientes
    .map((c) => ({
      clienteId: c.id,
      nome: c.nome,
      telefone: c.telefone,
      ...calcularFidelidade(c.id),
    }))
    .sort((a, b) => b.ofertasDisponiveis - a.ofertasDisponiveis || b.progressoCicloAtual - a.progressoCicloAtual);
  res.json(resultado);
});

module.exports = router;
