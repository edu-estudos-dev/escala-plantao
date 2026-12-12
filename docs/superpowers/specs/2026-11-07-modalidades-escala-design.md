# Modalidades de escala

## Objetivo

Ampliar o assistente inicial para que cada policial configure a modalidade de trabalho antes de usar os lançamentos, relatórios e sincronização com a Agenda.

## Modalidades

- **12×24/12×48:** ciclo `dia, noite, folga, folga`; cada turno dura 12 horas e o noturno começa 12 horas após o início do diurno.
- **2×2 de 8 horas:** ciclo `dia, dia, folga, folga`; cada turno dura 8 horas.
- **2×2 de 10 horas:** ciclo `dia, dia, folga, folga`; cada turno dura 10 horas.
- **24×72:** ciclo `dia, folga, folga, folga`; cada turno dura 24 horas.
- **Expediente:** jornada fixa das 08:00 às 16:30 em segunda a sexta; sábado, domingo e feriados cadastrados são folga.

Nos quatro modelos de plantão, o assistente pede a data do próximo serviço e a hora de início. No Expediente, pede apenas a data de referência, porque o horário é fixo.

## Compatibilidade e regras

Estados já existentes não mudam de modalidade nem de ciclo. A modalidade é uma nova propriedade opcional, persistida junto da configuração e usada somente para identificar modelos configurados daqui em diante. DRSO, férias, licenças, dispensas, banco de horas, permutas, checagem de choques, relatórios e sincronização mantêm suas regras atuais; o motor apenas passa a gerar turnos de expediente nos dias úteis permitidos.

## Interface e Agenda

O primeiro acesso exibe um seletor de modalidade. A configuração de horários posteriores continua disponível em Ajustes. Serviços de Expediente exibem o rótulo “Expediente” na interface e nos eventos sincronizados; serviços de plantão, DRSO e permutas preservam seus rótulos atuais.
