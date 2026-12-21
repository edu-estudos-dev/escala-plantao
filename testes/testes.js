// Checagens rápidas do motor e do armazenamento. Rodar da raiz do projeto: node testes/testes.js
// Fica fora do Apps Script (.claspignore).
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const raiz = path.join(__dirname, '..');
const srv = fs.readFileSync(path.join(raiz, 'Código.js'), 'utf8');
const cli = fs.readFileSync(path.join(raiz, 'Index.html'), 'utf8');
const bloco = t => {
  const i = t.indexOf('//#UTIL-START'), f = t.indexOf('//#ENGINE-END');
  assert.ok(i >= 0 && f > i, 'marcadores //#UTIL-START e //#ENGINE-END não encontrados');
  return t.slice(i, f);
};

// 0. o JS do Index.html compila (erro de sintaxe deixa o app preso em "carregando")
for (const m of cli.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(m[1]);

// 1. o motor é igual no servidor e no cliente
assert.strictEqual(bloco(srv), bloco(cli), 'bloco UTIL/ENGINE diferente entre Código.js e Index.html');

const pad2 = n => String(n).padStart(2, '0'), iso = (y, m, d) => y + '-' + pad2(m) + '-' + pad2(d);

// serviço avançado Calendar (API v3) falso: agendas e eventos em memória
function agendaFalsa(apagadas) {
  const cals = {}, evs = {};
  let n = 0;
  const naoAchou = () => { throw new Error('Not Found'); };
  return {
    cals, evs,
    Calendars: {
      get: id => cals[id] || naoAchou(),
      insert: r => (cals['cal' + (++n)] = Object.assign({ id: 'cal' + n }, r)),
      remove: id => { if (!cals[id]) naoAchou(); delete cals[id]; apagadas.push(id); },
    },
    Events: {
      list: id => ({ items: Object.values(evs).filter(e => e.cal === id) }),
      insert: (r, id) => (evs['e' + (++n)] = Object.assign(JSON.parse(JSON.stringify(r)), { id: 'e' + n, cal: id })),
      update: (r, id, eid) => { evs[eid] = Object.assign(JSON.parse(JSON.stringify(r)), { id: eid, cal: id }); },
      remove: (id, eid) => { delete evs[eid]; },
    },
  };
}

// carrega Código.js com PropertiesService e Utilities falsos, numa data fixa
function carregar(ano) {
  const agendaApagada = [], agenda = agendaFalsa(agendaApagada), props = {}, sprops = {}, quem = { email: 'eu@x.com' }, gatilhos = [{ getHandlerFunction: () => 'sincronizarDiario' }], travas = { usuario: 0, script: 0 };
  const RealDate = Date;
  class D extends RealDate { constructor(...a) { a.length ? super(...a) : super(ano, 5, 1); } }
  D.UTC = RealDate.UTC; D.now = () => new D().getTime();
  const ctx = {
    Date: D, JSON, Math, Number, String, Object, Array, Set, Map, Error,
    PropertiesService: { getUserProperties: () => ({
      getProperties: () => Object.assign({}, props),
      getProperty: k => (k in props ? props[k] : null),
      setProperties: (o) => Object.assign(props, o),
      setProperty: (k, v) => { props[k] = v; },
      deleteProperty: k => { delete props[k]; },
      deleteAllProperties: () => { Object.keys(props).forEach(k => delete props[k]); },
    }), getScriptProperties: () => ({
      getProperties: () => Object.assign({}, sprops),
      getProperty: k => (k in sprops ? sprops[k] : null),
      setProperty: (k, v) => { sprops[k] = v; },
    }) },
    Logger: { log() {} },
    Session: { getActiveUser: () => ({ getEmail: () => quem.email }), getScriptTimeZone: () => 'America/Fortaleza' },
    Utilities: { newBlob: s => ({ getBytes: () => Buffer.from(s, 'utf8') }), formatDate: (d, tz, f) => (f === 'yyyy-MM-dd' ? iso(d.getFullYear(), d.getMonth() + 1, d.getDate()) : '01/06 10:00'),
      parseDate: s => new D(s.replace(' ', 'T') + ':00'), sleep() {} },
    LockService: { getUserLock: () => ({ waitLock() { travas.usuario++; }, releaseLock() {} }), getScriptLock: () => ({ waitLock() { travas.script++; }, releaseLock() {} }) },
    Calendar: agenda,
    ScriptApp: { getProjectTriggers: () => gatilhos.slice(), deleteTrigger: g => gatilhos.splice(gatilhos.indexOf(g), 1),
      newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create: () => gatilhos.push({ getHandlerFunction: () => 'sincronizarDiario' }) }) }) }) }) },
  };
  vm.createContext(ctx);
  vm.runInContext(srv + ';this.E={pascoa,feriadosDoAno,PADRAO,normalizar,configInicial,mudarModalidade,limparEscala,configurarEscala,previsaoPagamento,drsoPaga,atualizarHorariosDoCicloAtivo,horasMinutosBanco,podeUsarBanco,srvLerEstado_,srvGravarEstado_,api_salvar,api_apagarTudo,api_sincronizar,sincronizarDiario,srvAcesso_,srvAdmin_,apiAdminResumo,apiAdminSalvar,api_carregar,srvSincronizar_,calcDRSO,mkTurno,resumo,turnosDoDia,banco,setS:x=>{S=x}};', ctx);
  return { E: ctx.E, props, sprops, quem, gatilhos, agendaApagada, agenda, travas };
}

// 2. feriados: Páscoa e regra igual à lista fixa antiga de 2026–2027
const { E } = carregar(2026);
assert.strictEqual(E.pascoa(2026), '2026-04-05'); assert.strictEqual(E.pascoa(2027), '2027-03-28');
assert.strictEqual(E.pascoa(2028), '2028-04-16'); assert.strictEqual(E.pascoa(2038), '2038-04-25');
const ANTIGA = ['2026-01-01','2026-03-25','2026-04-03','2026-04-13','2026-04-21','2026-05-01','2026-08-15','2026-09-07','2026-10-12','2026-11-02','2026-11-15','2026-11-20','2026-12-25','2027-01-01','2027-03-25','2027-03-26','2027-04-13','2027-04-21','2027-05-01','2027-08-15','2027-09-07','2027-10-12','2027-11-02','2027-11-15','2027-11-20','2027-12-25'];
assert.deepStrictEqual(E.PADRAO().feriados, ANTIGA);

// 2a. Férias/licença prevalecem na faixa de próximos dias, inclusive quando o ciclo teria folga
{
  const ctx = { Date, JSON, Math, Number, String, Object, Array, Set, Map, Error };
  vm.createContext(ctx);
  const ini = cli.indexOf('function celulaTipo'), fim = cli.indexOf('function toast');
  assert.ok(ini >= 0 && fim > ini, 'classificação visual de dias não encontrada');
  vm.runInContext(bloco(cli) + cli.slice(ini, fim) + ';this.C={PADRAO,configInicial,celulaTipo,setS:x=>{S=x}};', ctx);
  const estado = ctx.C.configInicial('12x24-12x48', '2026-11-24', '06:00', null, 'dia');
  estado.eventos = [{ id: 'ferias', tipo: 'licenca', data: '2026-11-25', fim: '2026-12-03', motivo: 'Férias' }];
  ctx.C.setS(estado);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.C.celulaTipo('2026-11-27'))), { k: 'k-canc', txt: 'FÉR' });
}

// 2b. Férias vendidas usam o intervalo completo de 10 dias e preservam o padrão 3-1-3-1-2.
{
  const ctx = { Date, JSON, Math, Number, String, Object, Array, Set, Map, Error };
  vm.createContext(ctx);
  vm.runInContext(bloco(cli) + ';this.C={PADRAO,feriasVendidasDoDia,turnosDoDia,setS:x=>{S=x}};', ctx);
  const estado = ctx.C.PADRAO();
  estado.eventos = [{ id: 'fv-teste', tipo: 'ferias_vendidas', data: '2030-06-01', inicio: '2030-06-01', fim: '2030-06-10', ini: '07:00', dur: 8 }];
  ctx.C.setS(estado);
  const servicos = new Set([0, 1, 2, 4, 5, 6, 8, 9]);
  for (let i = 0; i < 10; i++) {
    const data = '2030-06-' + pad2(i + 1), fv = ctx.C.feriasVendidasDoDia(data);
    assert.ok(fv && fv.idx === i, 'dia ' + i + ' deve pertencer às férias vendidas');
    assert.strictEqual(fv.servico, servicos.has(i), 'padrão incorreto no índice ' + i);
    assert.strictEqual(ctx.C.turnosDoDia(data).some(t => t.origem === 'ferias_vendidas'), servicos.has(i), 'turno incorreto no índice ' + i);
  }
  assert.strictEqual(ctx.C.feriasVendidasDoDia('2030-06-11'), null, 'dia fora do período não pode entrar nas férias vendidas');
}

// usuário antigo (sem ferAnos) que removeu 20/11/2026 abre em 2028: ganha 2028–2029, não recupera o removido
{
  const { E } = carregar(2028);
  const o = E.normalizar({ ciclos: [], eventos: [], feriados: ANTIGA.filter(d => d !== '2026-11-20') });
  assert.ok(!o.feriados.includes('2026-11-20'));
  assert.ok(o.feriados.includes('2028-04-14') && o.feriados.includes('2029-03-30'));
  assert.deepStrictEqual(Array.from(o.ferAnos), [2026, 2027, 2028, 2029]);
  const o2 = E.normalizar(Object.assign({}, o, { feriados: o.feriados.filter(d => d !== '2028-04-14') }));
  assert.ok(!o2.feriados.includes('2028-04-14'), 'feriado removido voltou');
}

// 3. DRSO: sábado inteiro é majorado; quarta 08–14 não
{
  E.setS(Object.assign(E.PADRAO(), { valorHora: 10 }));
  const sab = E.calcDRSO(E.mkTurno('2026-06-06', 'custom', 'extra', { ini: '08:00', fim: '14:00' }));
  assert.strictEqual(sab.maj, 6); assert.strictEqual(sab.valor, 78);
  const qua = E.calcDRSO(E.mkTurno('2026-06-03', 'custom', 'extra', { ini: '08:00', fim: '14:00' }));
  assert.strictEqual(qua.maj, 0); assert.strictEqual(qua.valor, 60);
}

// 4. armazenamento: grava/lê em blocos, ignora bloco velho que sobrou, e barra estouro de espaço
{
  const { E, props } = carregar(2026);
  const ev = i => ({ id: 'e' + i, tipo: 'banco', data: '2026-06-01', horas: 1, obs: 'x'.repeat(150) });
  const estado = Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-01-01', seq: ['dia', 'folga'] }], eventos: Array.from({ length: 200 }, (_, i) => ev(i)) });
  assert.ok(E.api_salvar(estado, 0).ok);
  const nev = JSON.parse(props.cfg).nev;
  assert.ok(nev > 1, 'deveria ter usado vários blocos');
  props['ev' + nev] = JSON.stringify([ev('fantasma')]); // simula limpeza que falhou
  const lido = E.srvLerEstado_();
  assert.strictEqual(lido.eventos.length, 200);
  assert.ok(!('nev' in lido));
  const grande = Object.assign({}, estado, { eventos: Array.from({ length: 2400 }, (_, i) => ev(i)) });
  const r = E.api_salvar(grande, 1);
  assert.ok(r.limite && /Espaço de armazenamento cheio/.test(r.msg), 'deveria devolver limite');
  assert.strictEqual(r.estado.eventos.length, 200, 'deveria devolver o estado salvo');
  assert.strictEqual(E.srvLerEstado_().rev, 1, 'nada deveria ter sido gravado');
}

// 4a. DRSO destinada ao banco soma horas, mas não entra no valor financeiro do resumo mensal
{
  const { E } = carregar(2026);
  E.setS(Object.assign(E.PADRAO(), { eventos: [
    { id: 'paga', tipo: 'extra', data: '2026-06-03', turno: 'custom', ini: '08:00', fim: '14:00', valor: 60, destino: 'pagamento' },
    { id: 'banco', tipo: 'extra', data: '2026-06-04', turno: 'custom', ini: '08:00', fim: '14:00', valor: 60, destino: 'banco' },
  ] }));
  const r = E.resumo(2026, 6);
  assert.strictEqual(r.extras, 2);
  assert.strictEqual(r.valorExtras, 60);
}

// 4a1. Banco aceita horas e minutos, e impede uso acima do saldo disponível
{
  const { E } = carregar(2026);
  assert.strictEqual(E.horasMinutosBanco(2, 30), 2.5);
  assert.strictEqual(E.horasMinutosBanco(0, 5), 5 / 60);
  assert.strictEqual(E.horasMinutosBanco(-1, 0), null);
  E.setS(Object.assign(E.PADRAO(), { eventos: [{ id: 'credito', tipo: 'banco', data: '2026-06-01', horas: 2.5 }] }));
  assert.ok(E.podeUsarBanco(2.5));
  assert.ok(!E.podeUsarBanco(2.51));
  assert.strictEqual(E.banco(), 2.5);
}

// 4a2. O banco usa um único formulário ativo; o caminho antigo não pode voltar a competir com ele
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes('data-act="ir-banco"'), 'deve direcionar para o formulário Banco ativo');
  assert.ok(!tela.includes('data-act="banco-adicionar"'), 'formulário antigo de banco não deve permanecer no código');
}

// 4a3. Aba Banco separa horas de minutos e permite escolher crédito ou uso
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes("fld('Horas',inp('horas','number'"), 'aba Banco deve ter campo de horas inteiras');
  assert.ok(tela.includes("sel('minutos'"), 'aba Banco deve ter campo separado de minutos');
  assert.ok(tela.includes("sel('operacao'"), 'aba Banco deve permitir escolher adicionar ou usar');
}

// 4a4. Aba Banco destaca o saldo disponível antes do formulário de lançamento
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes('class="banco-saldo"'), 'deve exibir o cartão de saldo na aba Banco');
  assert.ok(tela.includes('Saldo disponível'), 'o cartão deve informar claramente o saldo disponível');
}

// 4a5. Painel de saldos resume finanças e direciona o banco para um único formulário
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes('class="resumo financeiro"'), 'Saldos deve começar com resumo financeiro');
  assert.ok(tela.includes('data-act="ir-banco"'), 'Saldos deve direcionar movimento ao formulário Banco');
  assert.ok(tela.includes("case'ir-banco'"), 'atalho do banco deve navegar para Lançar');
}

// 4a6. Ajustes, status e Admin têm controles para reduzir densidade e filtrar informação
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes('class="aj-grupo"'), 'Ajustes deve usar seções recolhíveis');
  assert.ok(tela.includes('statusResumo'), 'cabeçalho deve consolidar o estado de salvamento e agenda');
  assert.ok(tela.includes('data-act="admin-filtrar"'), 'Admin deve oferecer filtro de usuários');
  assert.ok(tela.includes('.admin-filtros{display:grid;grid-template-columns:minmax(0,1fr) 140px;gap:10px;align-items:end;padding:12px;margin-bottom:16px;'), 'Filtro do Admin precisa ter área separada antes da lista');
  assert.ok(tela.includes('.admin-filtros .btn{grid-column:1/-1;width:100%;margin-top:2px}'), 'Botão Filtrar precisa ficar em linha própria');
}

// 4a7. Dispensa oferece atestado médico como motivo comum
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes("['Atestado médico','Atestado médico']"), 'Dispensa deve oferecer atestado médico');
}

// 4a8. Atestado médico tem classe visual própria no calendário
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes('.k-atestado'), 'atestado deve ter cor própria');
  assert.ok(tela.includes("ehAtestado(ev)?'k-atestado'"), 'calendário deve reconhecer atestado médico');
}

// 4a9. Atestados antigos com grafia diferente também recebem destaque
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes('function ehAtestado'), 'deve centralizar o reconhecimento de atestado');
  assert.ok(tela.includes('/atestado/i'), 'deve aceitar grafias antigas de atestado');
}

// 4a10. Férias e licença recebem siglas diferentes no calendário
{
  const tela = fs.readFileSync(path.join(__dirname, '..', 'Index.html'), 'utf8');
  assert.ok(tela.includes("motivo==='Férias'?'FÉR':'LIC'"), 'férias devem aparecer como FÉR');
}

// 4b. Expediente gera jornada fixa só em dias úteis que não sejam feriados
{
  const { E } = carregar(2026);
  E.setS(Object.assign(E.PADRAO(), { modalidade: 'expediente', horarios: { dia: ['08:00', '16:30'], noite: ['18:00', '06:00'] } }));
  const segunda = E.turnosDoDia('2026-06-01');
  assert.strictEqual(segunda.length, 1);
  assert.strictEqual(segunda[0].tipo, 'dia');
  assert.strictEqual(segunda[0].ini, '08:00');
  assert.strictEqual(segunda[0].fim, '16:30');
  assert.strictEqual(E.turnosDoDia('2026-06-06').length, 0, 'sábado é folga no expediente');
  assert.strictEqual(E.turnosDoDia('2026-04-03').length, 0, 'feriado é folga no expediente');
  const alterado = E.normalizar(Object.assign(E.PADRAO(), { modalidade: 'expediente', horarios: { dia: ['07:00', '15:00'], noite: ['18:00', '06:00'] } }));
  assert.deepStrictEqual(Array.from(alterado.horarios.dia), ['08:00', '16:30'], 'expediente mantém o horário fixo');
}

// 4c. Cada modalidade cria o ciclo e o horário de turno corretos
{
  const { E } = carregar(2026);
  const oito = E.configInicial('2x2-8', '2026-06-01', '07:30', null);
  assert.deepStrictEqual(Array.from(oito.ciclos[0].seq), ['dia', 'dia', 'folga', 'folga']);
  assert.deepStrictEqual(Array.from(oito.horarios.dia), ['07:30', '15:30']);
  assert.deepStrictEqual(Array.from(oito.horarios.noite), ['07:30', '15:30'], 'os dois dias do 2×2 devem usar o mesmo horário');
  const dez = E.configInicial('2x2-10', '2026-06-01', '07:30', null);
  assert.deepStrictEqual(Array.from(dez.horarios.dia), ['07:30', '17:30']);
  assert.deepStrictEqual(Array.from(dez.horarios.noite), ['07:30', '17:30'], '2×2 de 10h não deve inverter o turno no segundo dia');
  const vinteQuatro = E.configInicial('24x72', '2026-06-01', '08:00', null);
  assert.deepStrictEqual(Array.from(vinteQuatro.ciclos[0].seq), ['dia', 'folga', 'folga', 'folga']);
  assert.deepStrictEqual(Array.from(vinteQuatro.horarios.dia), ['08:00', '08:00']);
  const noite = E.configInicial('12x24-12x48', '2026-06-02', '18:00', null, 'noite');
  assert.strictEqual(noite.ciclos[0].desde, '2026-06-02');
  assert.deepStrictEqual(Array.from(noite.ciclos[0].seq), ['noite', 'folga', 'folga', 'dia']);
  assert.deepStrictEqual(Array.from(noite.horarios.dia), ['06:00', '18:00']);
  assert.deepStrictEqual(Array.from(noite.horarios.noite), ['18:00', '06:00']);
  const expediente = E.configInicial('expediente', '2026-06-01', '', 42);
  assert.strictEqual(expediente.modalidade, 'expediente');
  assert.deepStrictEqual(Array.from(expediente.horarios.dia), ['08:00', '16:30']);
  assert.strictEqual(expediente.valorHora, 42);
}

// 4d. Trocar a modalidade mantém os lançamentos e os ajustes financeiros existentes
{
  const { E } = carregar(2026);
  const atual = E.configInicial('12x24-12x48', '2026-06-01', '06:00', 42, 'dia');
  atual.eventos = [{ id: 'mantem', tipo: 'banco', data: '2026-06-03', horas: 3 }];
  atual.feriadosSem = ['2026-06-20'];
  const novo = E.mudarModalidade(atual, '2x2-10', '2026-06-10', '07:00', 'dia');
  assert.strictEqual(novo.modalidade, '2x2-10');
  assert.strictEqual(novo.ciclos.at(-1).desde, '2026-06-10');
  assert.deepStrictEqual(Array.from(novo.ciclos.at(-1).seq), ['dia', 'dia', 'folga', 'folga']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(novo.eventos)), atual.eventos);
  assert.deepStrictEqual(Array.from(novo.feriadosSem), ['2026-06-20']);
  assert.strictEqual(novo.valorHora, 42);
}

// 4d0. Reiniciar a escala descarta apenas o que depende da escala antiga e permite configurá-la de novo
{
  const { E } = carregar(2026);
  const atual = E.configInicial('12x24-12x48', '2026-06-01', '06:00', 42, 'dia');
  atual.feriadosSem = ['2026-06-20'];
  atual.eventos = [
    { id: 'drso', tipo: 'extra', data: '2026-06-02', turno: 'custom', ini: '08:00', fim: '14:00', destino: 'banco' },
    { id: 'assumi', tipo: 'permuta_assumi', data: '2026-06-03', turno: 'dia', pessoa: 'Colega' },
    { id: 'banco', tipo: 'banco', data: '2026-06-04', horas: 2 },
    { id: 'cedi', tipo: 'permuta_cedi', data: '2026-06-05', pessoa: 'Colega' },
    { id: 'dispensa', tipo: 'dispensa', data: '2026-06-06', motivo: 'Dispensa' },
    { id: 'ferias', tipo: 'licenca', data: '2026-06-07', fim: '2026-06-10', motivo: 'Férias' },
  ];
  const limpo = E.limparEscala(atual);
  assert.deepStrictEqual(Array.from(limpo.ciclos), []);
  assert.deepStrictEqual(limpo.eventos.map(e => e.id), ['drso', 'assumi', 'banco']);
  assert.strictEqual(limpo.valorHora, 42);
  assert.deepStrictEqual(Array.from(limpo.feriadosSem), ['2026-06-20']);
  const novo = E.configurarEscala(limpo, '2x2-8', '2026-06-11', '07:00', 'dia');
  assert.deepStrictEqual(Array.from(novo.ciclos[0].seq), ['dia', 'dia', 'folga', 'folga']);
  assert.deepStrictEqual(novo.eventos.map(e => e.id), ['drso', 'assumi', 'banco']);
}

// 4d1. Horários editados valem para o ciclo atualmente em vigor, inclusive em escalas antigas
{
  const { E } = carregar(2026);
  const estado = E.configInicial('12x24-12x48', '2026-06-01', '06:00', null, 'dia');
  estado.horarios = { dia: ['05:00', '17:00'], noite: ['17:00', '05:00'] };
  assert.ok(E.atualizarHorariosDoCicloAtivo(estado, '2026-06-09'));
  E.setS(estado);
  const turno = E.turnosDoDia('2026-06-09')[0];
  assert.strictEqual(turno.ini, '05:00');
  assert.strictEqual(turno.fim, '17:00');
}

// 4e. Nova modalidade só vale da data da transferência em diante; o histórico mantém horários e ciclo antigos
{
  const { E } = carregar(2026);
  const antiga = E.configInicial('2x2-8', '2026-06-01', '07:00', null, 'dia');
  const nova = E.mudarModalidade(antiga, 'expediente', '2026-06-10', '', 'dia');
  E.setS(nova);
  const antes = E.turnosDoDia('2026-06-01')[0], depois = E.turnosDoDia('2026-06-10')[0];
  assert.strictEqual(antes.ini, '07:00');
  assert.strictEqual(antes.fim, '15:00');
  assert.strictEqual(E.turnosDoDia('2026-06-03').length, 0, 'folga antiga continua folga');
  assert.strictEqual(depois.ini, '08:00');
  assert.strictEqual(depois.fim, '16:30');
}

// 4e1. Antes do primeiro ciclo registrado, não existe escala calculada retroativamente
{
  const { E } = carregar(2026);
  const estado = E.configInicial('2x2-8', '2026-06-10', '07:00', null, 'dia');
  E.setS(estado);
  assert.strictEqual(E.turnosDoDia('2026-06-08').length, 0, 'não deve inventar serviço antes da data inicial');
  assert.strictEqual(E.turnosDoDia('2026-06-10').length, 1, 'o ciclo deve começar na data informada');
}

// 4e2. Folga do banco usa as horas registradas no lançamento, não a escala que vier depois
{
  const { E } = carregar(2026);
  const estado = E.configInicial('12x24-12x48', '2026-06-01', '06:00', null, 'dia');
  estado.eventos = [
    { id: 'credito', tipo: 'banco', data: '2026-06-01', horas: 10 },
    { id: 'folga-antiga', tipo: 'dispensa', data: '2026-06-01', motivo: 'Folga do banco', bancoHoras: 8 },
  ];
  E.setS(estado);
  assert.strictEqual(E.banco(), 2, 'o débito histórico precisa permanecer em 8h');
}

// 4e3. Ao abrir dados antigos, folgas do banco ganham um débito fixo para não variar no futuro
{
  const { E } = carregar(2026);
  const estado = E.configInicial('12x24-12x48', '2026-06-01', '06:00', null, 'dia');
  // crédito antes da folga: a API recusa folga do banco sem saldo
  estado.eventos = [{ id: 'credito', tipo: 'banco', data: '2026-05-01', horas: 12 }, { id: 'folga-legada', tipo: 'dispensa', data: '2026-06-01', motivo: 'Folga do banco' }];
  assert.ok(E.api_salvar(estado, 0).ok);
  const r = E.api_carregar();
  assert.strictEqual(r.estado.eventos.find(e => e.id === 'folga-legada').bancoHoras, 12, 'lançamento antigo precisa registrar o débito calculado uma única vez');
}

// 4e3a. A API não pode aceitar débito de banco que deixa o saldo negativo, mesmo sem passar pela tela
{
  const { E } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), {
    ciclos: [{ desde: '2026-06-01', seq: ['folga'] }],
    eventos: [{ id: 'debito-forjado', tipo: 'banco', data: '2026-06-02', horas: -1 }],
  });
  const r = E.api_salvar(estado, 0);
  assert.ok(r.invalido, 'a API deve recusar saldo negativo no banco de horas');
  assert.ok(/saldo/i.test(r.msg));
}

// 4e4. Migrações feitas ao carregar também usam a trava do usuário, evitando sobrescrever outro aparelho
{
  const { E, travas } = carregar(2026);
  const antes = travas.usuario;
  E.api_carregar();
  assert.ok(travas.usuario > antes, 'carregamento que pode gravar migrações precisa usar trava do usuário');
}

// 4f. Descanso inferior a 8h é salvo como aviso; sobreposição continua bloqueada
{
  const { E } = carregar(2026);
  const base = Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-06-01', seq: ['dia', 'folga'] }] });
  assert.ok(E.api_salvar(base, 0).ok);
  const curto = E.srvLerEstado_();
  curto.eventos.push({ id: 'aviso', tipo: 'extra', data: '2026-06-02', turno: 'custom', ini: '00:00', fim: '06:00', destino: 'pagamento', valor: 60 });
  assert.ok(E.api_salvar(curto, curto.rev).ok, 'descanso curto deve apenas avisar');
  const sobreposto = E.srvLerEstado_();
  sobreposto.eventos.push({ id: 'bloqueio', tipo: 'extra', data: '2026-06-01', turno: 'custom', ini: '12:00', fim: '18:00', destino: 'pagamento', valor: 60 });
  assert.ok(E.api_salvar(sobreposto, sobreposto.rev).choque, 'sobreposição deve continuar bloqueada');
}

// 4f0. A API não pode registrar que um colega assumiu um serviço inexistente
{
  const { E } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), {
    ciclos: [{ desde: '2026-06-01', seq: ['folga'] }],
    eventos: [{ id: 'cedi-sem-servico', tipo: 'permuta_cedi', data: '2026-06-02', pessoa: 'Colega', pg: 'servico' }],
  });
  const r = E.api_salvar(estado, 0);
  assert.ok(r.invalido, 'a API deve recusar permuta cedida sem serviço da escala');
  assert.ok(/serviço/i.test(r.msg));
}

// 4f0a. Um único serviço não pode ser cedido ou dispensado mais de uma vez
{
  const { E } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), {
    ciclos: [{ desde: '2026-06-01', seq: ['dia'] }],
    eventos: [
      { id: 'cedi-1', tipo: 'permuta_cedi', data: '2026-06-02', pessoa: 'Colega A', pg: 'servico' },
      { id: 'cedi-2', tipo: 'permuta_cedi', data: '2026-06-02', pessoa: 'Colega B', pg: 'servico' },
    ],
  });
  const r = E.api_salvar(estado, 0);
  assert.ok(r.invalido, 'a API deve recusar dois cancelamentos para o mesmo serviço');
  assert.ok(/outro cancelamento/i.test(r.msg) && /02\/06/.test(r.msg), 'mensagem precisa dizer a data');
}

// 4f0b. Não há serviço a ceder durante férias ou licença
{
  const { E } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), {
    ciclos: [{ desde: '2026-06-01', seq: ['dia'] }],
    eventos: [
      { id: 'licenca', tipo: 'licenca', data: '2026-06-02', fim: '2026-06-03', motivo: 'Férias' },
      { id: 'cedi-na-licenca', tipo: 'permuta_cedi', data: '2026-06-02', pessoa: 'Colega', pg: 'servico' },
    ],
  });
  const r = E.api_salvar(estado, 0);
  assert.ok(r.invalido, 'a API deve recusar permuta cedida durante licença');
  assert.ok(/licença|férias/i.test(r.msg));
}

// 4f0c. Dispensa ou atestado pode registrar afastamento também em dia de folga
{
  const { E } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), {
    ciclos: [{ desde: '2026-06-01', seq: ['folga'] }],
    eventos: [{ id: 'dispensa-sem-servico', tipo: 'dispensa', data: '2026-06-02', motivo: 'Dispensa' }],
  });
  const r = E.api_salvar(estado, 0);
  assert.ok(r.ok, 'a API deve aceitar dispensa em dia de folga');
}

// 4f0d. Dados antigos que já quebram uma regra não travam o app: só o que a mudança piora é recusado
{
  const { E } = carregar(2026);
  const legado = Object.assign(E.PADRAO(), {
    ciclos: [{ desde: '2026-06-01', seq: ['dia'] }],
    eventos: [
      { id: 'atestado', tipo: 'dispensa', data: '2026-06-10', motivo: 'Atestado médico' },
      { id: 'ferias', tipo: 'licenca', data: '2026-06-05', fim: '2026-06-20', motivo: 'Férias' },
      { id: 'folga-sem-saldo', tipo: 'dispensa', data: '2026-06-25', motivo: 'Folga do banco', bancoHoras: 12 },
    ],
  });
  assert.strictEqual(E.srvGravarEstado_(legado, 1), null); // gravado direto, como dados de antes das regras
  const novo = JSON.parse(JSON.stringify(E.srvLerEstado_()));
  novo.eventos.push({ id: 'drso', tipo: 'extra', data: '2026-06-28', turno: 'custom', ini: '20:00', fim: '02:00', destino: 'pagamento', valor: 250 });
  assert.ok(E.api_salvar(novo, 1).ok, 'lançamento sem relação com o dado antigo precisa salvar');
  const pior = JSON.parse(JSON.stringify(E.srvLerEstado_()));
  pior.eventos.push({ id: 'folga-2', tipo: 'dispensa', data: '2026-06-26', motivo: 'Folga do banco', bancoHoras: 12 });
  assert.ok(/Saldo insuficiente/.test(E.api_salvar(pior, 2).msg), 'mudança que piora o saldo negativo continua recusada');
}

// 4f0e. Valor gravado da DRSO não é recalculado (mudar o valor da hora não altera o passado; valor digitado fica)
{
  const { E } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), { valorHora: 40, ciclos: [{ desde: '2026-06-01', seq: ['folga'] }], eventos: [
    { id: 'digitado', tipo: 'extra', data: '2026-06-03', turno: 'custom', ini: '08:00', fim: '14:00', destino: 'pagamento', valor: 300 },
    { id: 'sem-valor', tipo: 'extra', data: '2026-06-04', turno: 'custom', ini: '08:00', fim: '14:00', destino: 'pagamento', vh: 10 },
  ] });
  assert.ok(E.api_salvar(estado, 0).ok);
  let ev = E.srvLerEstado_().eventos;
  assert.strictEqual(ev.find(e => e.id === 'digitado').valor, 300);
  assert.strictEqual(ev.find(e => e.id === 'sem-valor').valor, 60, 'sem valor, calcula com o valor da hora do lançamento (vh)');
  const promovido = JSON.parse(JSON.stringify(E.srvLerEstado_())); promovido.valorHora = 50;
  assert.ok(E.api_salvar(promovido, 1).ok);
  ev = E.srvLerEstado_().eventos;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ev.map(e => e.valor))), [300, 60], 'valores antigos não mudam com o novo valor da hora');
}

// 4f0f. Bloco danificado não some em silêncio (gravar por cima apagaria de vez)
{
  const { E, props } = carregar(2026);
  assert.strictEqual(E.srvGravarEstado_(Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-06-01', seq: ['dia'] }], eventos: [{ id: 'a', tipo: 'banco', data: '2026-06-01', horas: 1 }] }), 1), null);
  props.ev0 = '[{"id":"a",';
  assert.throws(() => E.srvLerEstado_(), /não pôde ser lida/);
  assert.throws(() => E.api_salvar(Object.assign(E.PADRAO(), { ciclos: [], eventos: [] }), 1), /não pôde ser lida/);
  assert.strictEqual(props.ev0, '[{"id":"a",', 'bloco danificado não pode ser sobrescrito');
}

// 4f1. O servidor recusa estados com datas inválidas antes de gravar
{
  const { E, props } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), {
    ciclos: [{ desde: '2026-06-01', seq: ['dia'] }],
    eventos: [{ id: 'data-invalida', tipo: 'banco', data: '2026-02-31', horas: 2 }],
  });
  const r = E.api_salvar(estado, 0);
  assert.ok(r.invalido, 'data impossível deve ser recusada');
  assert.ok(/data/i.test(r.msg));
  assert.ok(!props.cfg, 'estado inválido não pode ser persistido');
}

// 4f2. Chamadas diretas não podem criar DRSO de 24h nem turnos desconhecidos
{
  const { E } = carregar(2026);
  const base = Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-06-01', seq: ['folga'] }] });
  const drso24h = Object.assign({}, base, { eventos: [{ id: 'extra-24h', tipo: 'extra', data: '2026-06-02', turno: 'custom', ini: '08:00', fim: '08:00' }] });
  assert.ok(E.api_salvar(drso24h, 0).invalido, 'DRSO acima de 12h precisa ser recusada pelo servidor');
  const turnoInvalido = Object.assign({}, base, { eventos: [{ id: 'perm-invalida', tipo: 'permuta_assumi', data: '2026-06-02', turno: 'inexistente', pessoa: 'Colega' }] });
  assert.ok(E.api_salvar(turnoInvalido, 0).invalido, 'turno inexistente precisa ser recusado pelo servidor');
}

// 4f3. DRSO paga precisa ter destino e valor válidos também na API
{
  const { E } = carregar(2026);
  const base = Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-06-01', seq: ['folga'] }] });
  const drsoInvalida = Object.assign({}, base, { eventos: [{ id: 'extra-sem-valor', tipo: 'extra', data: '2026-06-02', turno: 'custom', ini: '08:00', fim: '14:00', destino: 'pagamento' }] });
  const r = E.api_salvar(drsoInvalida, 0);
  assert.ok(r.invalido, 'a API deve recusar DRSO paga sem valor');
  assert.ok(/valor/i.test(r.msg));
}

// 4g. DRSO é prevista para o contracheque de dois meses depois, inclusive na virada do ano
assert.strictEqual(E.previsaoPagamento('2026-11-08'), 'janeiro/2027');
assert.ok(!E.drsoPaga({ data: '2026-11-03', pago: true }, '2026-11-08'), 'não pode marcar como paga antes do contracheque previsto');
assert.ok(E.drsoPaga({ data: '2026-11-03', pago: true }, '2027-01-01'));
assert.ok(E.drsoPaga({ data: '2026-11-03' }, '2027-01-01'), 'DRSO conta como paga sozinha no mês do pagamento');
assert.ok(!E.drsoPaga({ data: '2026-11-03' }, '2026-12-31'));

// 5. sincronização da agenda: cria a agenda e os eventos marcados, ajusta o que mudou e não mexe em evento posto à mão
{
  const { E, props, agenda } = carregar(2026);
  E.api_salvar(Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-06-01', seq: ['dia', 'noite', 'folga', 'folga'] }] }), 0);
  // roda até não sobrar pendência (cada rodada faz no máximo LOTE_OPS operações) e soma os contadores
  const sinc = () => { const t = { criados: 0, removidos: 0, atualizados: 0 }; let x; do { x = E.srvSincronizar_(); for (const k in t) t[k] += x[k]; } while (x.pendente); return t; };
  let r = sinc();
  const calId = props.cal;
  assert.ok(agenda.cals[calId], 'agenda Plantão criada');
  const doApp = () => Object.values(agenda.evs).filter(e => e.extendedProperties && e.extendedProperties.private.k);
  assert.ok(r.criados > 0 && doApp().length === r.criados);
  const dia = doApp().find(e => e.summary === 'Plantão — DIA');
  assert.deepStrictEqual(dia.reminders.overrides, [{ method: 'popup', minutes: 600 }]);
  assert.strictEqual(dia.start.dateTime.slice(10), 'T06:00:00');
  agenda.Events.insert({ summary: 'meu compromisso', start: { dateTime: '2026-06-02T10:00:00' } }, calId);
  r = sinc();
  assert.strictEqual(r.criados + r.removidos + r.atualizados, 0, 'segunda rodada sem mudanças');
  assert.ok(Object.values(agenda.evs).some(e => e.summary === 'meu compromisso'), 'evento posto à mão continua');
  // muda o alerta do turno de dia: os eventos de dia são atualizados, nada é recriado
  const est = E.srvLerEstado_(); est.alertas.dia = [480];
  E.api_salvar(est, est.rev);
  r = sinc();
  assert.ok(r.atualizados > 0 && r.criados === 0 && r.removidos === 0);
  assert.ok(doApp().filter(e => e.summary === 'Plantão — DIA').every(e => e.reminders.overrides[0].minutes === 480));
  // evento da versão antiga (marca em "shared") duplicando um atual: o app reconhece e remove a duplicata
  const velho = doApp().find(e => e.summary === 'Plantão — DIA');
  agenda.Events.insert({ summary: velho.summary, start: velho.start, extendedProperties: { shared: { k: velho.extendedProperties.private.k, sig: 'antiga' } } }, calId);
  r = sinc();
  assert.strictEqual(r.removidos + r.atualizados, 1);
  assert.strictEqual(Object.values(agenda.evs).filter(e => e.summary === 'Plantão — DIA' && e.start.dateTime === velho.start.dateTime).length, 1, 'sobra um só');
  // agenda apagada pela pessoa: o app cria outra
  delete agenda.cals[calId];
  E.srvSincronizar_();
  assert.ok(props.cal !== calId && agenda.cals[props.cal]);
}

// 5a. Expediente só sincroniza dias úteis não feriados e recebe título próprio na Agenda
{
  const { E, agenda } = carregar(2026);
  const estado = E.configInicial('expediente', '2026-06-01', '', null);
  estado.feriados.push('2026-06-03');
  assert.ok(E.api_salvar(estado, 0).ok);
  let r;
  do { r = E.srvSincronizar_(); } while (r.pendente);
  const evs = Object.values(agenda.evs);
  assert.ok(evs.length > 0);
  assert.ok(evs.every(e => e.summary === 'Expediente'));
  assert.ok(evs.every(e => {
    const d = e.start.dateTime.slice(0, 10);
    return !['2026-06-06', '2026-06-07'].includes(d) && d !== '2026-06-03';
  }));
}

// 6. gatilho diário se remove quando não há escala configurada
{
  const { E, gatilhos } = carregar(2026);
  E.sincronizarDiario();
  assert.strictEqual(gatilhos.length, 0);
}

// 7. apagar tudo: limpa propriedades, apaga a agenda e o gatilho
{
  const { E, props, gatilhos, agendaApagada, agenda } = carregar(2026);
  assert.ok(E.api_salvar(Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-01-01', seq: ['dia'] }] }), 0).ok);
  props.cal = 'cal1'; agenda.cals.cal1 = { id: 'cal1' };
  assert.ok(E.api_apagarTudo().ok);
  assert.deepStrictEqual(Object.keys(props), []);
  assert.deepStrictEqual(agendaApagada, ['cal1']);
  assert.strictEqual(gatilhos.length, 0);
  assert.strictEqual(E.srvLerEstado_(), null);
}

// 7a. Usuário bloqueado não pode salvar, sincronizar nem apagar por chamadas diretas ao servidor
{
  const { E, props, sprops, quem } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-01-01', seq: ['dia'] }] });
  assert.ok(E.api_salvar(estado, 0).ok);
  sprops.assinaturas = JSON.stringify({ 'bloqueado@x.com': { plano: 'Mensal', status: 'bloqueado', vence: '2026-12-31' } });
  quem.email = 'bloqueado@x.com';
  assert.throws(() => E.api_salvar(estado, 1), /Acesso restrito/);
  assert.throws(() => E.api_sincronizar(), /Acesso restrito/);
  assert.throws(() => E.api_apagarTudo(), /Acesso restrito/);
  assert.ok(props.cfg, 'dados não podem ser apagados por usuário bloqueado');
}

// 8. importação: lerCopia (cliente) aceita a cópia exportada e recusa arquivo inválido
{
  const ini = cli.indexOf('const TIPOS_EV'), fim = cli.indexOf('function exportar(');
  assert.ok(ini >= 0 && fim > ini, 'lerCopia não encontrada no Index.html');
  const lerCopia = new Function(cli.slice(ini, fim) + ';return lerCopia;')();
  const dados = { ciclos: [{ desde: '2026-01-01', seq: ['dia', 'folga'] }], eventos: [{ id: 'a', tipo: 'banco', data: '2026-06-01', horas: 2 }] };
  assert.ok(lerCopia(JSON.stringify({ app: 'escala-plantao', dados })));
  assert.ok(lerCopia(JSON.stringify(dados)));
  assert.strictEqual(lerCopia('não é json'), null);
  assert.strictEqual(lerCopia(JSON.stringify({ ciclos: [], eventos: [] })), null);
  assert.strictEqual(lerCopia(JSON.stringify(Object.assign({}, dados, { eventos: [{ id: 'b', tipo: 'x', data: '2026-06-01' }] }))), null);
  assert.strictEqual(lerCopia(JSON.stringify(Object.assign({}, dados, { eventos: [{ id: 'b', tipo: 'banco', data: '01/06/2026' }] }))), null);
  assert.strictEqual(lerCopia(JSON.stringify(Object.assign({}, dados, { eventos: [{ id: 'x\" onmouseover=\"alert(1)', tipo: 'banco', data: '2026-06-01', horas: 2 }] }))), null, 'backup com identificador perigoso deve ser recusado');
}

// 8aa. A API também recusa identificador perigoso, mesmo se o pedido não vier da tela.
{
  const { E } = carregar(2026);
  const estado = Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-06-01', seq: ['dia'] }], eventos: [{ id: 'x\" onclick=\"alert(1)', tipo: 'banco', data: '2026-06-01', horas: 2 }] });
  const r = E.api_salvar(estado, 0);
  assert.ok(r.invalido && /identificador/i.test(r.msg), 'API deve recusar identificador perigoso');
}

// 8ab. Férias vendidas precisam constar no detalhe de cada dia do período.
assert.ok(cli.includes("e.tipo==='ferias_vendidas'&&e.inicio<=s&&s<=e.fim"), 'folha diária deve listar férias vendidas durante os 10 dias');

// 8a. CSV protege células que planilhas interpretariam como fórmula
{
  const ini = cli.indexOf('function csvSeguro('), fim = cli.indexOf('function csvMes(');
  assert.ok(ini >= 0 && fim > ini, 'proteção de CSV não encontrada');
  const csvSeguro = new Function(cli.slice(ini, fim) + ';return csvSeguro;')();
  assert.strictEqual(csvSeguro('=1+1'), "'=1+1");
  assert.strictEqual(csvSeguro(' @SOMA(A1)'), "' @SOMA(A1)");
  assert.strictEqual(csvSeguro('Plantão normal'), 'Plantão normal');
}

// 8b. O lembrete de backup local aparece sem cópia registrada ou após 30 dias
{
  const ini = cli.indexOf('const CHAVE_ULTIMO_BACKUP'), fim = cli.indexOf('function exportar(');
  assert.ok(ini >= 0 && fim > ini, 'controle de lembrete de backup não encontrado');
  const backupVencido = new Function(cli.slice(ini, fim) + ';return backupVencido;')();
  const agora = '2026-11-23T12:00:00.000Z';
  assert.ok(backupVencido('', agora));
  assert.ok(!backupVencido('2026-10-25T12:00:00.000Z', agora));
  assert.ok(backupVencido('2026-10-24T12:00:00.000Z', agora));
  assert.ok(backupVencido('data inválida', agora));
}

// 9. DRSO paga sem valor da hora é bloqueada no formulário (o valor depende da graduação)
assert.ok(cli.includes("if(valor===null)return erroForm('Informe o valor da hora"), 'bloqueio de DRSO sem valor da hora sumiu do Index.html');
assert.ok(!cli.includes('ex.: 45,00'), 'Ajustes não deve sugerir um valor da hora');

// 10. gravação que falha (sem conexão / trava ocupada pela sincronização) é repetida sozinha, e fechar o app avisa
assert.ok(cli.includes("tRetry=setTimeout(gravar,"), "nova tentativa automática de gravar sumiu");
assert.ok(cli.includes("addEventListener('beforeunload'"), "aviso ao fechar com alteração pendente sumiu");

// 10a. navegação: botão voltar do navegador e [hidden] vencendo o display do CSS (senão "← Voltar" aparece sempre)
assert.ok(cli.includes('[hidden]{display:none!important}'), '[hidden] precisa esconder de verdade');
assert.ok(cli.includes("addEventListener('popstate'"), 'navegação precisa responder ao botão voltar do navegador');
assert.ok(cli.includes('data-act="voltar-app"'), 'navegação precisa oferecer um botão Voltar visível');
assert.ok(cli.includes('if(s<desde)'), 'prévia do ciclo deve respeitar a data inicial da escala');

// 10a1. Navegação não pode deixar a tela antiga quando Mês falhar, nem recriar as abas sem necessidade.
assert.ok(cli.includes("let html;try{html="), 'render precisa calcular a tela antes de substituir o conteúdo atual');
assert.ok(cli.includes('Não consegui mostrar esta tela:'), 'erro ao abrir Mês precisa aparecer em cartão visível');
assert.ok(cli.includes("const caixaAbas=$('#abas'),botoes=caixaAbas.querySelectorAll('button[data-act=\"aba\"]')"), 'render precisa reutilizar os botões de aba');
assert.ok(cli.includes("else if(mesmaLista){abas.forEach"), 'troca de aba precisa atualizar aria-current sem reconstruir botões');
assert.ok(cli.includes("const abas=ui.admin?ABAS.concat([ABA_ADMIN]):ABAS"), 'entrada ou saída de Admin precisa recalcular a lista de abas');

// 10a2. Clique de aba e de mês tem proteção contra duplicação, sem bloquear outra ação.
assert.ok(cli.includes("if(act==='aba'||act==='mes-prev'||act==='mes-next')"), 'proteção precisa cobrir abas e setas de mês');
assert.ok(cli.includes("const chave=act+'|'+(arg||''),agora=Date.now()"), 'proteção precisa distinguir ações diferentes');
assert.ok(cli.includes("agora-ultimoNav.t<300"), 'proteção contra clique duplicado precisa ter janela curta');
assert.ok(cli.includes("case'mes-prev':ui.mes--;"), 'seta anterior precisa diminuir um mês');
assert.ok(cli.includes("case'mes-next':ui.mes++;"), 'seta seguinte precisa aumentar um mês');

// 10a3. Mês com férias vendidas e folha diária têm caminho seguro de renderização e atalhos de edição/exclusão.
assert.ok(cli.includes("const fv=feriasVendidasDoDia(s);if(fv)"), 'grade mensal precisa consultar férias vendidas sem chamar função inexistente');
assert.ok(cli.includes("e.tipo==='ferias_vendidas'&&e.inicio<=s&&s<=e.fim"), 'folha diária precisa listar férias vendidas do início ao fim');
assert.ok(cli.includes("data-act=\"editar\" data-arg=\"'+esc(e.id)+'\""), 'folha diária precisa manter o atalho Editar seguro');
assert.ok(cli.includes("data-act=\"del\" data-arg=\"'+esc(e.id)+'\""), 'folha diária precisa manter o atalho Excluir seguro');

// 10a4. Exclusão usa uma caixa separada, com cancelar e confirmar distintos do botão Excluir original.
{
  const ctx = { Date, JSON, Math, Number, String, Object, Array, Set, Map, Error, Intl };
  vm.createContext(ctx);
  const ini = cli.indexOf('function descEv'), fim = cli.indexOf('function itemEv');
  assert.ok(ini >= 0 && fim > ini, 'caixa de exclusão não encontrada');
  vm.runInContext(bloco(cli) + cli.slice(ini, fim) + ';this.C={caixaExcluir};', ctx);
  const html = ctx.C.caixaExcluir({ id: 'seguro_1', tipo: 'banco', data: '2030-06-01', horas: 2 });
  assert.ok(html.includes('class="confirm-del"') && html.includes('Excluir este lançamento?'), 'caixa de confirmação precisa explicar a exclusão');
  assert.ok(html.includes('data-act="del-cancelar"') && html.includes('>Cancelar</button>'), 'caixa precisa permitir cancelar');
  assert.ok(html.includes('data-act="del"') && html.includes('>Confirmar exclusão</button>'), 'caixa precisa exigir confirmação separada');
  assert.ok(!html.includes('>Excluir</button>'), 'caixa confirmada não pode reutilizar o botão Excluir original');
}
assert.ok(cli.includes("const del=ui.confirmDel===e.id?'':'<button class=\"btn mini sec\" data-act=\"del\""), 'histórico precisa esconder o Excluir original quando a caixa aparece');
assert.ok(cli.includes("+(cd?' style=\"display:none\"':'')+'>Excluir</button>"), 'folha diária precisa esconder o Excluir original quando a caixa aparece');
assert.ok(cli.includes("if(act!=='del'&&act!=='del-cancelar'&&ui.confirmDel)"), 'Cancelar não pode ser engolido pela limpeza automática da confirmação');
assert.ok(cli.includes("case'del-cancelar':ui.confirmDel=null;render();break;"), 'Cancelar precisa restaurar o estado sem excluir');
assert.ok(cli.includes("ui.ultimoDel={ev:removido,i:i}"), 'Desfazer após exclusão confirmada precisa permanecer disponível');

// 10a4a. Na folha do dia, informações do lançamento usam toda a largura e ações ficam abaixo, sem espremer o texto.
assert.ok(cli.includes('.sheet .ev-lin{display:grid;grid-template-columns:auto minmax(0,1fr);'), 'folha diária precisa separar etiqueta e conteúdo em uma grade');
assert.ok(cli.includes('.sheet .ev-acoes{grid-column:1/-1;'), 'ações da folha diária precisam ocupar uma linha própria');
assert.ok(cli.includes("class=\"ev-corpo\">'+d.corpo+'</span><span class=\"ev-acoes\""), 'conteúdo da folha diária precisa ter classe própria antes das ações');

// 10a5. Ajustes e Saldos explicam as funcionalidades novas em linguagem direta.
assert.ok(cli.includes('<summary>Novidades</summary>'), 'Ajustes precisa ter a seção Novidades fechada por padrão');
['Férias vendidas:', 'LTS:', 'Operação de reforço:', 'Atestado ou dispensa de vários dias:', 'DRSO:'].forEach(txt => assert.ok(cli.includes(txt), 'Novidades precisa citar ' + txt));
assert.ok(cli.includes('Lançamentos para depois desses 60 dias continuam salvos aqui no app'), 'Saldos precisa explicar que lançamentos futuros continuam salvos');

// 10b. Permuta aceita turno de colega em outra modalidade, sem forçar a duração da própria escala
assert.ok(cli.includes("['custom','Outra escala (informe o horário)']"), 'Permuta precisa oferecer turno de outra escala');
assert.ok(cli.includes("sel('turno',turnosOp,true)"), 'Escolher turno de outra escala precisa mostrar seus campos');

// 10b1. O usuário encontra um reset confirmado e um atalho para ajustar o ciclo no detalhe do dia
assert.ok(cli.includes('data-act="resetar-escala"'), 'Ajustes deve oferecer reinício da escala');
assert.ok(cli.includes('data-act="ajustar-escala"'), 'Detalhe do dia deve levar ao ajuste da escala');
assert.ok(cli.includes("(ui.confirmReset||ui.confirmApagar)?' open':''"), 'A confirmação de reset deve manter seu card aberto após renderizar');

// 10c. Administração é uma área própria na navegação e não fica dentro de Ajustes
assert.ok(cli.includes("['admin','Admin'"), 'Admin precisa ter uma aba própria');
assert.ok(cli.includes('ui.admin?ABAS.concat([ABA_ADMIN]):ABAS'), 'A aba Admin deve aparecer somente para administradores');
assert.ok(!cli.includes('data-act="abrir-admin"'), 'Ajustes não deve conter atalho para o painel administrativo');
assert.ok(cli.includes("gs('apiAdminResumo')"), 'Painel precisa chamar a rota pública de resumo');
assert.ok(cli.includes("gs('apiAdminSalvar',dados)"), 'Painel precisa chamar a rota pública de alteração');
assert.ok(srv.includes('function apiAdminResumo()'), 'Resumo administrativo precisa ser público para o navegador');
assert.ok(srv.includes('function apiAdminSalvar(usuario)'), 'Alteração administrativa precisa ser pública para o navegador');
assert.ok(cli.includes('class="admin-usuarios"'), 'Usuários precisam aparecer em cartões de gestão');
assert.ok(cli.includes('class="admin-user"'), 'Cada usuário precisa ter um cartão próprio');
assert.ok(cli.includes('admin-status'), 'Cartões precisam destacar a situação de acesso');
assert.ok(cli.includes('.admin-usuarios{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:10px}'), 'Admin precisa adaptar a quantidade de colunas à largura real dos cartões');
assert.ok(cli.includes('white-space:nowrap'), 'E-mail não deve quebrar linha no cartão');
assert.ok(srv.includes('sincronizarHorarios: corrigiu'), 'Migração de horários precisa pedir sincronização automática');

// 11. normalizar aceita lixo
assert.ok(E.normalizar(null).feriados.length > 0);
assert.ok(E.normalizar('x').ciclos.length === 0);


// 11. sem limite de vagas (v89): todo e-mail entra e fica registrado em "acessos"; "livres" não entra na lista; sem e-mail, não entra
{
  const { E, sprops, quem } = carregar(2026);
  for (let i = 1; i <= 11; i++) { quem.email = 'p' + i + '@x.com'; assert.ok(E.srvAcesso_()); }
  quem.email = 'P3@x.com'; assert.ok(E.srvAcesso_());
  assert.strictEqual(sprops.acessos.split(', ').length, 11);
  sprops.livres = 'dono@x.com'; quem.email = 'dono@x.com'; assert.ok(E.srvAcesso_());
  assert.ok(!sprops.acessos.includes('dono@x.com'));
  quem.email = ''; assert.ok(!E.srvAcesso_());
}

// 11a. histórico por período: soma mês a mês e respeita o intervalo
{
  const ctx = { Date, JSON, Math, Number, String, Object, Array, Set, Map, Error, Intl };
  vm.createContext(ctx);
  const ini = cli.indexOf('/* ---------- histórico por período'), fim = cli.indexOf('function viewMes');
  assert.ok(ini >= 0 && fim > ini, 'histórico não encontrado');
  vm.runInContext(bloco(cli) + cli.slice(ini, fim) + ';this.C={configInicial,historico,mesesEntre,setS:x=>{S=x}};', ctx);
  const estado = ctx.C.configInicial('12x24-12x48', '2026-01-01', '06:00', null, 'dia');
  estado.eventos = [
    { id: 'x1', tipo: 'extra', data: '2026-02-10', turno: 'custom', ini: '08:00', fim: '14:00', valor: 300 },
    { id: 'x2', tipo: 'extra', data: '2026-03-10', turno: 'custom', ini: '08:00', fim: '14:00', valor: 200, pago: true },
  ];
  ctx.C.setS(estado);
  const dias = d => ctx.C.historico('2026-0' + d, '2026-0' + d).tot.servicos;
  const antes = dias(3);
  const H = ctx.C.historico('2026-01', '2026-03');
  assert.strictEqual(H.meses.length, 3);
  assert.strictEqual(H.tot.drso, 2);
  assert.strictEqual(H.tot.drsoValor, 500);
  assert.strictEqual(H.tot.servicos, H.meses.reduce((a, x) => a + x.servicos, 0));
  assert.ok(antes > 0);
  assert.strictEqual(ctx.C.mesesEntre('2025-11', '2026-02').length, 4);
  assert.strictEqual(ctx.C.mesesEntre('2020-01', '2026-12').length, 36, 'limite de meses');
}

// 12. registro de uso: conta aberturas e lançamentos, sem guardar conteúdo
{
  const { E, sprops, quem } = carregar(2026);
  quem.email = 'p1@x.com';
  E.api_carregar(); E.api_carregar();
  assert.strictEqual(sprops['uso:p1@x.com'], 'último 01/06 10:00 · 2 aberturas · 0 lançamentos · sem escala');
  E.api_salvar(Object.assign(E.PADRAO(), { ciclos: [{ desde: '2026-01-01', seq: ['dia'] }], eventos: [{ id: 'a', tipo: 'banco', data: '2026-06-01', horas: 2 }] }), 0);
  assert.strictEqual(sprops['uso:p1@x.com'], 'último 01/06 10:00 · 2 aberturas · 1 lançamento · escala ok');
}

// 13. painel administrativo libera assinante, bloqueia acesso e não expõe a administração para usuário comum
{
  const { E, sprops, quem } = carregar(2026);
  sprops.admins = 'admin@x.com'; quem.email = 'admin@x.com';
  assert.ok(E.srvAdmin_(), 'e-mail configurado como admin deve ser reconhecido');
  sprops.assinaturas = JSON.stringify({ 'admin@x.com': { plano: 'Mensal', status: 'bloqueado', vence: '2026-12-31' } });
  assert.ok(E.srvAcesso_(), 'admin não pode perder acesso por bloqueio de assinatura');
  E.apiAdminSalvar({ email: 'pagante@x.com', plano: 'Mensal', status: 'ativo', vence: '2026-12-31' });
  const painel = E.apiAdminResumo();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(painel.usuarios)), [{ email: 'pagante@x.com', plano: 'Mensal', status: 'ativo', vence: '2026-12-31', uso: '' }]);
  quem.email = 'pagante@x.com'; assert.ok(E.srvAcesso_(), 'assinante ativo deve entrar mesmo sem vaga de teste');
  quem.email = 'admin@x.com'; E.apiAdminSalvar({ email: 'pagante@x.com', plano: 'Mensal', status: 'bloqueado', vence: '2026-12-31' });
  quem.email = 'pagante@x.com'; assert.ok(!E.srvAcesso_(), 'bloqueio administrativo deve prevalecer sobre qualquer acesso anterior');
  assert.throws(() => E.apiAdminResumo(), /Administração restrita/);
}

// 13a. Vencimento precisa ser uma data real, e assinatura expirada não é exibida como teste
{
  const { E, sprops, quem } = carregar(2026);
  sprops.admins = 'admin@x.com'; quem.email = 'admin@x.com';
  assert.throws(() => E.apiAdminSalvar({ email: 'x@x.com', plano: 'Mensal', status: 'ativo', vence: '2026-02-31' }), /vencimento/);
  E.apiAdminSalvar({ email: 'vencido@x.com', plano: 'Mensal', status: 'ativo', vence: '2026-05-31' });
  assert.strictEqual(E.apiAdminResumo().usuarios[0].status, 'vencido');
  quem.email = 'vencido@x.com'; assert.ok(E.srvAcesso_(), 'teste aberto: assinatura vencida volta ao acesso de teste');
  quem.email = 'admin@x.com'; E.apiAdminSalvar({ email: 'vencido@x.com', plano: 'Mensal', status: 'bloqueado', vence: '' });
  quem.email = 'vencido@x.com'; assert.ok(!E.srvAcesso_(), 'bloqueado não entra');
}

// 13b. O cliente só repete automaticamente falhas transitórias de gravação
assert.ok(cli.includes('function erroTemporario'), 'cliente precisa distinguir falha temporária de erro definitivo');

// 13c. Novas assinaturas são guardadas individualmente, sem crescer uma única propriedade global
{
  const { E, sprops, quem } = carregar(2026);
  sprops.admins = 'admin@x.com'; quem.email = 'admin@x.com';
  E.apiAdminSalvar({ email: 'individual@x.com', plano: 'Mensal', status: 'ativo', vence: '2026-12-31' });
  assert.ok(sprops['assinatura:individual@x.com'], 'assinatura precisa ter propriedade própria');
}

// 14. Agenda: ao abrir, sincroniza se nunca sincronizou, deu erro ou a janela de 60 dias ficou para trás (gatilho das 3h parado)
{
  const ini = cli.indexOf('function agendaPrecisaSync'), fim = cli.indexOf('async function iniciar');
  const ctx = { Date, JSON, Math, Number, String, Object, Array, Set, Map, Error };
  vm.createContext(ctx);
  vm.runInContext(bloco(cli) + cli.slice(ini, fim) + ';this.f=agendaPrecisaSync;', ctx);
  const f = ctx.f, hoje = '2026-12-12';
  assert.ok(f(null, false, hoje));
  assert.ok(f({ erro: 'x' }, false, hoje));
  assert.ok(f({ ate: '2027-02-10' }, true, hoje), 'horários mudaram');
  assert.ok(f({ ate: '2026-12-30' }, false, hoje), 'janela atrasada: gatilho parou');
  assert.ok(!f({ ate: '2027-02-10' }, false, hoje), 'em dia: não sincroniza à toa');
}

console.log('ok');
