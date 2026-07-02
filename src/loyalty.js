const db = require('./db');

function calcularFidelidade(clienteId) {
  const appointments = db.read('appointments');
  const settings = db.read('settings');
  const meta = (settings && settings.servicosParaOferta) || 10;

  const doCliente = appointments.filter((a) => a.clienteId === clienteId);

  const concluidosPagos = doCliente.filter(
    (a) => a.estado === 'concluida' && !a.ehOferta
  ).length;

  const ofertasUsadas = doCliente.filter(
    (a) => a.ehOferta && ['pendente', 'confirmada', 'concluida'].includes(a.estado)
  ).length;

  const ofertasGanhas = Math.floor(concluidosPagos / meta);
  const ofertasDisponiveis = Math.max(0, ofertasGanhas - ofertasUsadas);
  const progressoCicloAtual = concluidosPagos % meta;

  return {
    concluidosPagos,
    meta,
    progressoCicloAtual,
    ofertasDisponiveis,
  };
}

module.exports = { calcularFidelidade };
