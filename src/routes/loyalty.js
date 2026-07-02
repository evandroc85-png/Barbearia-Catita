const express = require('express');
const { requireRole } = require('../auth');
const { calcularFidelidade } = require('../loyalty');

const router = express.Router();

router.get('/', requireRole('cliente'), (req, res) => {
  res.json(calcularFidelidade(req.session.userId));
});

module.exports = router;
