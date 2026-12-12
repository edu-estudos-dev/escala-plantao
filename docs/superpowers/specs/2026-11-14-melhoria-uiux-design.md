# Melhoria geral de UI/UX — Design

## Objetivo

Reduzir a carga visual do aplicativo e deixar as decisões diárias — serviço, finanças e banco de horas — mais evidentes em telas pequenas.

## Decisões

- Usuários comuns mantêm cinco abas; a aba Admin continua exclusiva do administrador.
- **Saldos** passa a iniciar com três indicadores: a receber, a pagar e banco de horas. A movimentação detalhada do banco fica somente em **Lançar > Banco**; Saldos terá atalho para ela e histórico curto.
- **Ajustes** será dividido em grupos recolhíveis: escala, avisos, DRSO, feriados e dados/privacidade. Conteúdo crítico de exclusão continua no fim.
- O cabeçalho usa um único texto de estado para evitar indicadores verdes sem significado em telas estreitas.
- **Admin** terá busca por e-mail, filtro de situação e contadores de teste, ativos, bloqueados e vencidos.

## Alternativas consideradas

- Manter formulários do banco em duas abas: rejeitada porque cria dúvida sobre o caminho correto.
- Criar uma nova aba financeira: rejeitada para não aumentar a navegação dos usuários além de cinco abas.
- Ocultar configurações avançadas em página separada: rejeitada; seções recolhíveis preservam acesso sem alongar a tela.

## Não objetivos

- Não mudar regras de escala, cálculos de DRSO, dados existentes ou permissões de acesso.
