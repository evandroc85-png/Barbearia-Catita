# Barbearia Catita — App de Agendamentos

App de agendamentos para barbearia, com área de cliente e área de gestão na
mesma aplicação (login diferenciado por papel).

## Como correr

```
npm install
npm start
```

Abre `http://localhost:3000`.

Na primeira execução, o servidor semeia automaticamente `data/` com uma conta
de gestor e um catálogo de serviços de exemplo:

- **Gestor:** `gestor@barbearia.pt` / `barbearia123`
- Clientes registam-se livremente na página inicial.

## Funcionalidades

- **Cliente:** reservar serviço (escolhe serviço → dia → hora livre), ver o
  estado das marcações (pendente/confirmada/rejeitada/concluída/cancelada),
  cancelar marcações futuras, e acompanhar o progresso de fidelidade.
- **Gestor:** confirmar ou rejeitar pedidos (com deteção automática de
  sobreposições), ver a agenda por dia, marcar marcações como concluídas,
  gerir o catálogo de serviços e o horário de funcionamento semanal.
- **Fidelidade:** a cada N serviços concluídos (10 por omissão, configurável),
  o cliente ganha 1 serviço grátis à escolha, entre os serviços marcados como
  elegíveis para fidelidade.

## Dados

Persistência em ficheiros JSON dentro de `data/` (sem base de dados externa
por agora). `src/db.js` faz escrita atómica para evitar corrupção de ficheiro.
