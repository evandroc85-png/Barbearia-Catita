const express = require('express');
const db = require('../db');
const { requireLogin, requireRole } = require('../auth');
const { calcularFidelidade } = require('../loyalty');

const router = express.Router();

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const PASSO_MIN = 15;
const ESTADOS_ATIVOS = ['pendente', 'confirmada', 'sugerida'];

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

// Marcações que ocupam um horário nesse dia: pendentes, confirmadas e
// sugestões por responder (a sugestão só se aplica ao horário depois de
// aceite, por isso o horário "ocupado" de uma marcação em sugestão continua
// a ser o horário original, não o sugerido).
function marcacoesAtivasNaData(data, excluindoId) {
  return db
    .read('appointments')
    .filter((a) => a.data === data && a.id !== excluindoId && ESTADOS_ATIVOS.includes(a.estado));
}

// Lê e valida uma lista de IDs de serviço (ativos), devolvendo os serviços
// encontrados na mesma ordem dos IDs pedidos. `null` se algum for inválido.
function lerServicosAtivos(servicoIdsRaw) {
  if (!Array.isArray(servicoIdsRaw) || servicoIdsRaw.length === 0) return null;
  const ids = servicoIdsRaw.map((id) => parseInt(id, 10));
  if (ids.some((id) => !Number.isFinite(id))) return null;
  const catalogo = db.read('services');
  const servicos = ids.map((id) => catalogo.find((s) => s.id === id && s.ativo));
  if (servicos.some((s) => !s)) return null;
  return servicos;
}

// Aplica a confirmação de uma marcação num determinado data/hora: valida que
// não há outra CONFIRMADA sobreposta, e rejeita automaticamente outros
// PENDENTES sobrepostos. Devolve { erro } ou { autoRejeitadas }.
function confirmarNoHorario(appointments, appointment) {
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
    return { erro: 'Já existe outra marcação confirmada que se sobrepõe a este horário.' };
  }

  appointment.estado = 'confirmada';
  appointment.sugestao = null;

  const autoRejeitadas = appointments.filter(
    (a) =>
      a.id !== appointment.id &&
      a.data === appointment.data &&
      a.estado === 'pendente' &&
      overlapa(inicioMin, fimMin, toMinutes(a.horaInicio), toMinutes(a.horaFim))
  );
  autoRejeitadas.forEach((a) => {
    a.estado = 'rejeitada';
  });

  return { autoRejeitadas };
}

router.get('/slots', requireLogin, (req, res) => {
  const servicoIdsRaw = String(req.query.servicoIds || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const data = req.query.data;

  if (!DATA_RE.test(data || '')) {
    return res.status(400).json({ erro: 'Data inválida.' });
  }

  const servicos = lerServicosAtivos(servicoIdsRaw);
  if (!servicos) return res.status(404).json({ erro: 'Serviço não encontrado.' });
  const duracaoTotal = servicos.reduce((soma, s) => soma + s.duracaoMin, 0);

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
  for (let inicio = abreMin; inicio + duracaoTotal <= fechaMin; inicio += PASSO_MIN) {
    const fim = inicio + duracaoTotal;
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
  const data = req.body.data;
  const horaInicio = req.body.horaInicio;
  const ofertaServicoId = req.body.ofertaServicoId != null ? parseInt(req.body.ofertaServicoId, 10) : null;

  if (!DATA_RE.test(data || '')) return res.status(400).json({ erro: 'Data inválida.' });
  if (!HORA_RE.test(horaInicio || '')) return res.status(400).json({ erro: 'Hora inválida.' });

  const hojeStr = new Date().toISOString().slice(0, 10);
  if (data < hojeStr) return res.status(400).json({ erro: 'Não é possível marcar no passado.' });

  const servicos = lerServicosAtivos(req.body.servicoIds);
  if (!servicos) return res.status(400).json({ erro: 'Escolhe pelo menos um serviço válido.' });

  if (ofertaServicoId != null) {
    const servicoOferta = servicos.find((s) => s.id === ofertaServicoId);
    if (!servicoOferta) {
      return res.status(400).json({ erro: 'O serviço da oferta tem de estar entre os serviços escolhidos.' });
    }
    if (!servicoOferta.contaParaFidelidade) {
      return res.status(400).json({ erro: 'Este serviço não pode ser resgatado como oferta.' });
    }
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

  const duracaoTotal = servicos.reduce((soma, s) => soma + s.duracaoMin, 0);
  const inicioMin = toMinutes(horaInicio);
  const fimMin = inicioMin + duracaoTotal;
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

  const preco = servicos.reduce((soma, s) => soma + (s.id === ofertaServicoId ? 0 : s.preco), 0);

  const appointments = db.read('appointments');
  const appointment = {
    id: db.nextId(appointments),
    clienteId: req.session.userId,
    servicoIds: servicos.map((s) => s.id),
    data,
    horaInicio,
    horaFim: toHHMM(fimMin),
    preco,
    ofertaServicoId: ofertaServicoId,
    ehOferta: ofertaServicoId != null,
    estado: 'pendente',
    sugestao: null,
    criadoEm: new Date().toISOString(),
  };
  appointments.push(appointment);
  db.write('appointments', appointments);
  res.status(201).json(appointment);
});

const TRANSICOES = {
  pendente: ['confirmada', 'rejeitada', 'cancelada'],
  sugerida: ['cancelada'],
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

  let autoRejeitadas = [];
  if (novoEstado === 'confirmada') {
    const resultado = confirmarNoHorario(appointments, appointment);
    if (resultado.erro) return res.status(409).json({ erro: resultado.erro });
    autoRejeitadas = resultado.autoRejeitadas;
  } else {
    appointment.estado = novoEstado;
    if (novoEstado === 'cancelada') appointment.sugestao = null;
  }

  db.write('appointments', appointments);
  res.json({ appointment, autoRejeitadas: autoRejeitadas.map((a) => a.id) });
});

// Gestor sugere um horário alternativo para um pedido (normalmente porque já
// não pode receber marcações naquela hora). O pedido original mantém-se
// intacto até o cliente aceitar ou rejeitar a sugestão.
router.patch('/:id/sugerir', requireRole('gestor'), (req, res) => {
  const appointments = db.read('appointments');
  const appointment = appointments.find((a) => a.id === parseInt(req.params.id, 10));
  if (!appointment) return res.status(404).json({ erro: 'Marcação não encontrada.' });

  if (!['pendente', 'sugerida'].includes(appointment.estado)) {
    return res.status(400).json({ erro: 'Só é possível sugerir um novo horário para pedidos pendentes.' });
  }

  const data = req.body.data;
  const horaInicio = req.body.horaInicio;
  if (!DATA_RE.test(data || '')) return res.status(400).json({ erro: 'Data inválida.' });
  if (!HORA_RE.test(horaInicio || '')) return res.status(400).json({ erro: 'Hora inválida.' });

  const hojeStr = new Date().toISOString().slice(0, 10);
  if (data < hojeStr) return res.status(400).json({ erro: 'Não é possível sugerir uma data no passado.' });

  // A duração mantém-se igual à do pedido original.
  const duracaoTotal = toMinutes(appointment.horaFim) - toMinutes(appointment.horaInicio);

  const settings = readSettings();
  const diaKey = diaDaSemana(data);
  const horario = settings.horarioFuncionamento && settings.horarioFuncionamento[diaKey];
  if (!horario || !horario.aberto) {
    return res.status(400).json({ erro: 'A barbearia está fechada nesse dia.' });
  }

  const inicioMin = toMinutes(horaInicio);
  const fimMin = inicioMin + duracaoTotal;
  if (inicioMin < toMinutes(horario.inicio) || fimMin > toMinutes(horario.fim)) {
    return res.status(400).json({ erro: 'Fora do horário de funcionamento.' });
  }

  const conflito = marcacoesAtivasNaData(data, appointment.id).some((a) =>
    overlapa(inicioMin, fimMin, toMinutes(a.horaInicio), toMinutes(a.horaFim))
  );
  if (conflito) {
    return res.status(409).json({ erro: 'Esse horário já está ocupado. Escolhe outro.' });
  }

  appointment.estado = 'sugerida';
  appointment.sugestao = { data, horaInicio, horaFim: toHHMM(fimMin) };

  db.write('appointments', appointments);
  res.json(appointment);
});

// Cliente responde a uma sugestão de horário da barbearia.
router.patch('/:id/sugestao', requireRole('cliente'), (req, res) => {
  const appointments = db.read('appointments');
  const appointment = appointments.find((a) => a.id === parseInt(req.params.id, 10));
  if (!appointment) return res.status(404).json({ erro: 'Marcação não encontrada.' });
  if (appointment.clienteId !== req.session.userId) return res.status(403).json({ erro: 'Sem permissão.' });
  if (appointment.estado !== 'sugerida' || !appointment.sugestao) {
    return res.status(400).json({ erro: 'Não há nenhuma sugestão por responder nesta marcação.' });
  }

  if (!req.body.aceitar) {
    appointment.estado = 'rejeitada';
    appointment.sugestao = null;
    db.write('appointments', appointments);
    return res.json({ appointment, autoRejeitadas: [] });
  }

  appointment.data = appointment.sugestao.data;
  appointment.horaInicio = appointment.sugestao.horaInicio;
  appointment.horaFim = appointment.sugestao.horaFim;

  const resultado = confirmarNoHorario(appointments, appointment);
  if (resultado.erro) return res.status(409).json({ erro: resultado.erro });

  db.write('appointments', appointments);
  res.json({ appointment, autoRejeitadas: resultado.autoRejeitadas.map((a) => a.id) });
});

router.delete('/:id', requireLogin, (req, res) => {
  const appointments = db.read('appointments');
  const appointment = appointments.find((a) => a.id === parseInt(req.params.id, 10));
  if (!appointment) return res.status(404).json({ erro: 'Marcação não encontrada.' });

  const isDono = req.session.role === 'cliente' && appointment.clienteId === req.session.userId;
  const isGestor = req.session.role === 'gestor';
  if (!isDono && !isGestor) return res.status(403).json({ erro: 'Sem permissão.' });

  if (!['pendente', 'confirmada', 'sugerida'].includes(appointment.estado)) {
    return res.status(400).json({ erro: 'Esta marcação já não pode ser cancelada.' });
  }

  appointment.estado = 'cancelada';
  appointment.sugestao = null;
  db.write('appointments', appointments);
  res.json(appointment);
});

module.exports = router;
