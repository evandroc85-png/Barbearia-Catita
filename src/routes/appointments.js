const express = require('express');
const db = require('../db');
const { requireLogin, requireRole } = require('../auth');
const { calcularFidelidade } = require('../loyalty');

const router = express.Router();

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const PASSO_MIN = 15;

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function toHHMM(min) {
  const h = Math.floor(min / 60).toString().padStart(2, '0');
  const m = (min % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

function overlapa(aInicio, aFim, bInicio, bFim) {
  return aInicio < bFim && bInicio < aFim;
}

function diaDaSemana(dataStr) {
  // new Date('YYYY-MM-DD') é interpretado em UTC; usamos getUTCDay para
  // corresponder ao mesmo dia do calendário independentemente do fuso local.
  return DIAS[new Date(`${dataStr}T00:00:00Z`).getUTCDay()];
}

function readSettings() {
  const settings = db.read('settings');
  return Array.isArray(settings) ? {} : settings;
}

function marcacoesAtivasNaData(data, excluindoId) {
  return db
    .read('appointments')
    .filter(
      (a) =>
        a.data === data &&
        a.id !== excluindoId &&
        ['pendente', 'confirmada'].includes(a.estado)
    );
}

router.get('/slots', requireLogin, (req, res) => {
  const servicoId = parseInt(req.query.servicoId, 10);
  const data = req.query.data;

  if (!DATA_RE.test(data || '')) {
    return res.status(400).json({ erro: 'Data inválida.' });
  }

  const service = db.read('services').find((s) => s.id === servicoId && s.ativo);
  if (!service) return res.status(404).json({ erro: 'Serviço não encontrado.' });

  const settings = readSettings();
  const diaKey = diaDaSemana(data);
  const horario = settings.horarioFuncionamento && settings.horarioFuncionamento[diaKey];

  if (!horario || !horario.aberto) {
    return res.json({ slots: [] });
  }

  const abreMin = toMinutes(horario.inicio);
  const fechaMin = toMinutes(horario.fim);
  const ocupadas = marcacoesAtivasNaData(data);

  const slots = [];
  for (let inicio = abreMin; inicio + service.duracaoMin <= fechaMin; inicio += PASSO_MIN) {
    const fim = inicio + service.duracaoMin;
    const conflito = ocupadas.some((a) =>
      overlapa(inicio, fim, toMinutes(a.horaInicio), toMinutes(a.horaFim))
    );
    if (!conflito) slots.push(toHHMM(inicio));
  }

  res.json({ slots });
});

router.get('/', requireLogin, (req, res) => {
  let appointments = db.read('appointments');
  if (req.session.role === 'gestor') {
    if (req.query.estado) appointments = appointments.filter((a) => a.estado === req.query.estado);
    if (req.query.data) appointments = appointments.filter((a) => a.data === req.query.data);
  } else {
    appointments = appointments.filter((a) => a.clienteId === req.session.userId);
  }
  appointments = [...appointments].sort((a, b) =>
    `${a.data}${a.horaInicio}`.localeCompare(`${b.data}${b.horaInicio}`)
  );
  res.json(appointments);
});

router.post('/', requireRole('cliente'), (req, res) => {
  const servicoId = parseInt(req.body.servicoId, 10);
  const data = req.body.data;
  const horaInicio = req.body.horaInicio;
  const usarOferta = !!req.body.usarOferta;

  if (!DATA_RE.test(data || '')) return res.status(400).json({ erro: 'Data inválida.' });
  if (!HORA_RE.test(horaInicio || '')) return res.status(400).json({ erro: 'Hora inválida.' });

  const hojeStr = new Date().toISOString().slice(0, 10);
  if (data < hojeStr) return res.status(400).json({ erro: 'Não é possível marcar no passado.' });

  const service = db.read('services').find((s) => s.id === servicoId && s.ativo);
  if (!service) return res.status(404).json({ erro: 'Serviço não encontrado.' });

  if (usarOferta && !service.contaParaFidelidade) {
    return res.status(400).json({ erro: 'Este serviço não pode ser resgatado como oferta.' });
  }
  if (usarOferta) {
    const { ofertasDisponiveis } = calcularFidelidade(req.session.userId);
    if (ofertasDisponiveis < 1) {
      return res.status(400).json({ erro: 'Não tens ofertas disponíveis.' });
    }
  }

  const settings = readSettings();
  const diaKey = diaDaSemana(data);
  const horario = settings.horarioFuncionamento && settings.horarioFuncionamento[diaKey];
  if (!horario || !horario.aberto) {
    return res.status(400).json({ erro: 'A barbearia está fechada nesse dia.' });
  }

  const inicioMin = toMinutes(horaInicio);
  const fimMin = inicioMin + service.duracaoMin;
  if (inicioMin < toMinutes(horario.inicio) || fimMin > toMinutes(horario.fim)) {
    return res.status(400).json({ erro: 'Fora do horário de funcionamento.' });
  }

  const ocupadas = marcacoesAtivasNaData(data);
  const conflito = ocupadas.some((a) =>
    overlapa(inicioMin, fimMin, toMinutes(a.horaInicio), toMinutes(a.horaFim))
  );
  if (conflito) {
    return res.status(409).json({ erro: 'Esse horário acabou de ficar indisponível. Escolhe outro.' });
  }

  const appointments = db.read('appointments');
  const appointment = {
    id: db.nextId(appointments),
    clienteId: req.session.userId,
    servicoId: service.id,
    data,
    horaInicio,
    horaFim: toHHMM(fimMin),
    preco: usarOferta ? 0 : service.preco,
    ehOferta: usarOferta,
    estado: 'pendente',
    criadoEm: new Date().toISOString(),
  };
  appointments.push(appointment);
  db.write('appointments', appointments);
  res.status(201).json(appointment);
});

const TRANSICOES = {
  pendente: ['confirmada', 'rejeitada', 'cancelada'],
  confirmada: ['concluida', 'cancelada'],
};

router.patch('/:id/estado', requireRole('gestor'), (req, res) => {
  const appointments = db.read('appointments');
  const appointment = appointments.find((a) => a.id === parseInt(req.params.id, 10));
  if (!appointment) return res.status(404).json({ erro: 'Marcação não encontrada.' });

  const novoEstado = req.body.estado;
  const permitidos = TRANSICOES[appointment.estado] || [];
  if (!permitidos.includes(novoEstado)) {
    return res.status(400).json({ erro: `Não é possível passar de "${appointment.estado}" para "${novoEstado}".` });
  }

  if (novoEstado === 'confirmada') {
    const inicioMin = toMinutes(appointment.horaInicio);
    const fimMin = toMinutes(appointment.horaFim);
    const conflito = appointments.some(
      (a) =>
        a.id !== appointment.id &&
        a.data === appointment.data &&
        a.estado === 'confirmada' &&
        overlapa(inicioMin, fimMin, toMinutes(a.horaInicio), toMinutes(a.horaFim))
    );
    if (conflito) {
      return res.status(409).json({ erro: 'Já existe outra marcação confirmada que se sobrepõe a este horário.' });
    }
  }

  appointment.estado = novoEstado;

  let autoRejeitadas = [];
  if (novoEstado === 'confirmada') {
    const inicioMin = toMinutes(appointment.horaInicio);
    const fimMin = toMinutes(appointment.horaFim);
    autoRejeitadas = appointments.filter(
      (a) =>
        a.id !== appointment.id &&
        a.data === appointment.data &&
        a.estado === 'pendente' &&
        overlapa(inicioMin, fimMin, toMinutes(a.horaInicio), toMinutes(a.horaFim))
    );
    autoRejeitadas.forEach((a) => {
      a.estado = 'rejeitada';
    });
  }

  db.write('appointments', appointments);
  res.json({ appointment, autoRejeitadas: autoRejeitadas.map((a) => a.id) });
});

router.delete('/:id', requireLogin, (req, res) => {
  const appointments = db.read('appointments');
  const appointment = appointments.find((a) => a.id === parseInt(req.params.id, 10));
  if (!appointment) return res.status(404).json({ erro: 'Marcação não encontrada.' });

  const isDono = req.session.role === 'cliente' && appointment.clienteId === req.session.userId;
  const isGestor = req.session.role === 'gestor';
  if (!isDono && !isGestor) return res.status(403).json({ erro: 'Sem permissão.' });

  if (!['pendente', 'confirmada'].includes(appointment.estado)) {
    return res.status(400).json({ erro: 'Esta marcação já não pode ser cancelada.' });
  }

  appointment.estado = 'cancelada';
  db.write('appointments', appointments);
  res.json(appointment);
});

module.exports = router;
