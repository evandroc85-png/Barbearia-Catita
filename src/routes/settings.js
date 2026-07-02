const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');

const router = express.Router();

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

function readSettings() {
  const settings = db.read('settings');
  return Array.isArray(settings) ? {} : settings;
}

router.get('/', (req, res) => {
  res.json(readSettings());
});

router.put('/', requireRole('gestor'), (req, res) => {
  const settings = readSettings();
  const { horarioFuncionamento, servicosParaOferta } = req.body;

  if (horarioFuncionamento) {
    for (const dia of Object.keys(horarioFuncionamento)) {
      if (!DIAS.includes(dia)) {
        return res.status(400).json({ erro: `Dia inválido: ${dia}` });
      }
    }
    settings.horarioFuncionamento = horarioFuncionamento;
  }
  if (servicosParaOferta !== undefined) {
    const n = parseInt(servicosParaOferta, 10);
    if (!Number.isFinite(n) || n <= 0) {
      return res.status(400).json({ erro: 'Número de serviços para oferta inválido.' });
    }
    settings.servicosParaOferta = n;
  }

  db.write('settings', settings);
  res.json(settings);
});

module.exports = router;
