# Escala de Plantão

Web app em Google Apps Script (gerenciado com `clasp`) para quem trabalha em regime de plantão (escala dia/noite).
Cada pessoa abre o app com a própria conta Google (`executeAs: USER_ACCESSING`, `access: ANYONE`), e os dados são só dela.

## O que o app faz

- **Ciclo da escala**: o usuário define uma sequência (ex.: dia, noite, folga, folga) e a data de início (`ciclos[]`, cada um com `desde` e `seq`). Os serviços de cada dia são calculados a partir disso, sem ficarem gravados.
- **Lançamentos** (`S.eventos[]`, campo `tipo`):
  - `extra`: DRSO (serviço extra, de 6 a 12h). O valor é calculado minuto a minuto, com +30% em sábado, domingo, feriado e na madrugada (00:00–05:00), sem somar adicionais. Pode ir para pagamento ou para o banco de horas.
  - `permuta_assumi` / `permuta_cedi`: troca de serviço com um colega, paga com outro serviço ou em dinheiro.
  - `dispensa` (inclui "Folga do banco"), `licenca` (férias/licença, de `data` até `fim`), `banco` (ajuste manual de horas).
- **Choques**: bloqueia horários que se sobrepõem e DRSO/permuta dentro de férias/licença. DRSO a menos de 8h de descanso de outro serviço só gera aviso (o lançamento é salvo com "Atenção: …"). A checagem roda no cliente e de novo no servidor.
- **Relatórios**: resumo do mês, fechamento financeiro, saldo de permutas por colega, banco de horas e exportação em CSV.
- **Google Agenda**: mantém uma agenda "Plantão" do usuário com os próximos 60 dias. Um gatilho diário (`sincronizarDiario`, às 3h) segue atualizando essa janela.

## Organização do código

- `appsscript.json`: manifesto (fuso America/Fortaleza, V8, serviço avançado Calendar v3, escopos `calendar.app.created`, `script.scriptapp` e `userinfo.email`, configuração do web app).
- `Código.js`: servidor.
  - Bloco **`//#UTIL-START` … `//#ENGINE-END`**: utilitários e motor de regras (`baseDoDia`, `turnosDoDia`, `calcDRSO`, `choques`, `resumo`, `relatorioMes`, `banco`, `ledger`…). Trabalha sobre o estado global `S`.
  - Armazenamento: `PropertiesService.getUserProperties()`. A config fica em `cfg`, e os eventos em blocos `ev0`, `ev1`… de até 6000 caracteres cada. Usa `rev` para controle otimista de concorrência.
  - API chamada pelo cliente: `api_carregar`, `api_salvar(estado, revBase)`, `api_sincronizar` e `api_apagarTudo` (apaga as propriedades, a agenda "Plantão" e o gatilho). As funções internas terminam em `_`.
  - Backup: Ajustes > Seus dados exporta e importa um JSON `{app:'escala-plantao', dados}`, validado por `lerCopia` no cliente.
  - Agenda: usa o serviço avançado `Calendar` (API v3) com o escopo `calendar.app.created`, então o app só enxerga a agenda que ele criou (id em `cal` nas propriedades do usuário; se sumir, `srvAgenda_` cria outra). `srvSincronizar_` compara o que existe com o que deveria existir pelas marcas `k` (chave) e `sig` (assinatura) em `extendedProperties.private`, gravadas na mesma chamada que cria o evento. Evento sem marca foi posto à mão e não é mexido. Faz no máximo 20 operações por rodada, com pausa de 500 ms entre elas.
- `Index.html`: o front inteiro (CSS, HTML e JS num só arquivo, sem framework). Usa uma **cópia idêntica** do bloco UTIL/ENGINE, além das views (`viewHoje`, `viewMes`, `viewLancar`, `viewSaldos`, `viewAjustes`), dos formulários e de `gs()`, um wrapper com Promise sobre `google.script.run`.

**Importante:** o bloco entre `//#UTIL-START` e `//#ENGINE-END` precisa ficar igual nos dois arquivos. Toda mudança no motor deve ser feita nos dois.

- `testes/previa.js`: prévia local sem Apps Script (`node testes/previa.js`, ou a configuração "previa" do `.claude/launch.json`). Serve o `Index.html` com um `google.script.run` falso e dados de exemplo em http://localhost:5173; `?vazio` abre a configuração inicial. Use para conferir o visual antes de publicar.
- Visual ("livro de serviço"): fontes Schibsted Grotesk (títulos, números e horários, com algarismos de largura igual) e Public Sans (texto); `/fontes` na prévia compara alternativas; dourado (`--ouro`) como marca; uma cor por tipo (dia âmbar, noite azul-aço, DRSO laranja, permuta verde-azulado); réguas em vez de caixas com borda. As cores ficam em variáveis no `:root`, com tema claro e escuro.
- `testes/testes.js`: confere se o motor está igual nos dois arquivos e testa feriados, cálculo de DRSO, armazenamento em blocos e os títulos de evento. Rode `node testes/testes.js` antes de qualquer `clasp push`. O `.claspignore` mantém a pasta fora do Apps Script.
- Feriados: `feriadosDoAno(ano)` gera as datas fixas mais a Sexta-feira Santa. `ferAnos` guarda os anos que já foram adicionados aos dados do usuário, para não trazer de volta um feriado que ele removeu.
- Armazenamento: `cfg.nev` diz quantos blocos `evN` valem. Ao ler, blocos acima disso são ignorados. Bloco ou `cfg` que não abre faz `srvLerEstado_` lançar erro (nada é gravado por cima). O valor gravado de uma DRSO nunca é recalculado; o servidor só calcula quando falta, com o `vh` do lançamento. As regras de saldo do banco e de cancelamentos só recusam o que a mudança piorou, para dados antigos não travarem o app. Há um limite de espaço em `LIMITE_BYTES`, abaixo dos ~500 KB que o Google permite.
- Acesso (teste aberto): `srvAcesso_` (chamado em `doGet` e nas APIs) deixa entrar qualquer e-mail (`Session.getActiveUser`, escopo `userinfo.email`) e o registra na propriedade do script `acessos`; e-mails em `livres` entram sem ir para a lista. Só quem tem assinatura `bloqueado` (Admin > Bloquear acesso) fica de fora; assinatura vencida volta ao acesso de teste. "Tirar da lista" no Admin só limpa o registro. Quando começar a cobrança, trocar para: só assinatura ativa ou `livres`.
- Registro de uso: `srvRegistrarUso_` (em `api_carregar` e no `api_salvar` que deu certo) grava na propriedade do script `uso:<e-mail>` o último acesso, as aberturas e quantos lançamentos a pessoa tem. Nunca o conteúdo.
- Privacidade: a seção em Ajustes explica o que é guardado e o que o autor vê. Se mudar o que é coletado (ex.: `srvRegistrarUso_`), atualize esse texto.

## Regras do projeto

- **Publicar sempre ao terminar um pedido do usuário** (autorização permanente dada em 12/12/2026): depois de concluir uma mudança pedida, com `node testes/testes.js` passando, commitar, `git push`, `clasp push` e atualizar a implantação de produção com uma nova versão (ver "Como publicar"). Fora disso (mudança que o usuário não pediu), não publicar sem perguntar.
- **Antes de começar mudanças grandes, rodar `clasp pull`** para trazer a versão atual do Apps Script (o código pode ter sido editado no editor online).
- **Só rodar `clasp pull` com o git limpo** (`git status` sem mudanças). O pull sobrescreve os arquivos locais sem perguntar e apaga o que não foi commitado. Se houver mudanças, commite antes.

## Como publicar

1. `clasp push` (ao concluir um pedido do usuário; ver Regras do projeto).
2. No editor do Apps Script: **Implantar > Gerenciar implantações**, editar a implantação existente e escolher **Nova versão**. Assim a URL do app continua a mesma.

   Equivalente pelo terminal (mesmo efeito, mesma URL):
   ```bash
   clasp list-deployments                     # a de produção é a que não é @HEAD
   clasp create-version "descrição"           # devolve o número N
   clasp update-deployment <deploymentId> -V N -d "descrição"
   ```
