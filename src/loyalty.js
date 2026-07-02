const db = require('./db');

function calcularFidelidade(clienteId) {
  const appointments = db.read('appointments');
  const services = db.read('services');
  const settings = db.read('settings');
  const meta = (settings && settings.servicosParaOferta) || 10;

  const doCliente = appointments.filter((a) => a.clienteId === clienteId);

  // Cada serviço concluído (que conte para fidelidade) soma 1, exceto o
  // serviço que tenha sido resgatado como oferta grátis nessa marcação.
  let concluidosPagos = 0;
  doCliente
    .filter((a) => a.estado === 'concluida')
    .forEach((a) => {
      (a.servicoIds || []).forEach((servicoId) => {
        if (servicoId === a.ofertaServicoId) return;
        const servico = services.find((s) => s.id === servicoId);
        if (servico && servico.contaParaFidelidade) concluidosPagos++;
      });
    });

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
