      
                  /**
 * Esc
 * ala de Plantão — servidor (Google Apps Script)
 * Cada pessoa usa o app com a própria conta Google ("executar como o usuário que acessa").
 * Os dados ficam em PropertiesService (propriedades do usuário) e os serviços viram
 * eventos na agenda "Plantão" do próprio usuário.
 */
const HORIZONTE_DIAS = 60;       // quantos dias à frente a agenda é mantida
const NOME_AGENDA = 'Plantão';
const TAM_BLOCO = 6000;          // limite de caracteres por propriedade (o Google aceita ~9 KB)
const MAX_EVENTOS = 2500;
const LIMITE_BYTES = 450000;     // margem abaixo do limite de ~500 KB das propriedades do usuário
const LOTE_OPS = 20;             // máximo de criações/alterações/exclusões por rodada (o Google limita o ritmo)

const PAUSA_OP_MS = 500;         // pausa entre operações na agenda, para não estourar o limite de ritmo

//#UTIL-START
const MESES=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const DSEM=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
const DABR=['dom','seg','ter','qua','qui','sex','sáb'];
const pad=n=>String(n).padStart(2,'0');
const iso=(y,m,d)=>y+'-'+pad(m)+'-'+pad(d);
const parse=s=>{const p=s.split('-').map(Number);return{y:p[0],m:p[1],d:p[2]};};
const dnum=s=>{const p=parse(s);return Math.floor(Date.UTC(p.y,p.m-1,p.d)/864e5);};
const fromNum=n=>{const t=new Date(n*864e5);return iso(t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate());};
const addDias=(s,n)=>fromNum(dnum(s)+n);
const dow=s=>new Date(dnum(s)*864e5).getUTCDay();
const hojeISO=()=>{const n=new Date();return iso(n.getFullYear(),n.getMonth()+1,n.getDate());};
const dtLocal=(s,hhmm)=>{const p=parse(s);const h=hhmm.split(':').map(Number);return new Date(p.y,p.m-1,p.d,h[0],h[1]);};
const fmtBR=s=>{const p=parse(s);return pad(p.d)+'/'+pad(p.m);};const fmtBRAno=s=>{const p=parse(s);return pad(p.d)+'/'+pad(p.m)+'/'+p.y;};
const brl=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function previsaoPagamento(s){const p=parse(s),n=p.m+2;return MESES[(n-1)%12]+'/'+(p.y+Math.floor((n-1)/12));}
function drsoPaga(e,referencia){const p=parse(e.data),r=parse(referencia||hojeISO()),n=p.m+2;return(r.y*12+r.m>=((p.y+Math.floor((n-1)/12))*12+((n-1)%12+1)));}
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const clone=o=>JSON.parse(JSON.stringify(o));
function fmtH(h){const a=Math.abs(h);let hh=Math.floor(a+1e-9);let mm=Math.round((a-hh)*60);if(mm===60){hh++;mm=0;}return(h<0?'-':'')+hh+'h'+(mm?pad(mm):'');}
function diffTxt(ms){const min=Math.max(0,Math.round(ms/60000));const d=Math.floor(min/1440),h=Math.floor((min%1440)/60),m=min%60;if(d>0)return d+'d '+h+'h';if(h>0)return h+'h '+pad(m)+'min';return m+'min';}

/** Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
function pascoa(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;return iso(y,Math.floor(n/31),(n%31)+1);}
// nacionais, Data Magna do Ceará (25/03), aniversário de Fortaleza (13/04) e N. Sra. da Assunção (15/08); a Sexta-feira Santa é calculada
const FERIADOS_FIXOS=['01-01','03-25','04-13','04-21','05-01','08-15','09-07','10-12','11-02','11-15','11-20','12-25'];
const feriadosDoAno=y=>FERIADOS_FIXOS.map(md=>y+'-'+md).concat([addDias(pascoa(y),-2)]).sort();
/** Acrescenta os feriados padrão do ano atual e do próximo, uma vez por ano (ferAnos), sem trazer de volta os que o usuário removeu. */
function semearFeriados(o){
  const y=Number(hojeISO().slice(0,4));
  for(const a of [y,y+1]){if(o.ferAnos.indexOf(a)<0){o.feriados=Array.from(new Set(o.feriados.concat(feriadosDoAno(a)))).sort();o.ferAnos.push(a);}}
  return o;
}
/** Normaliza feriados de dados salvos (d) já mesclados em o. */
function normFeriados(o,d){
  if(!Array.isArray(o.feriados)){o.feriados=[];o.ferAnos=[];}
  else if(!Array.isArray((d||{}).ferAnos))o.ferAnos=[2026,2027]; // dados anteriores ao ferAnos já vinham com os feriados de 2026 e 2027
  return semearFeriados(o);
}
const PADRAO=()=>semearFeriados({v:1,modalidade:'',horarios:{dia:['06:00','18:00'],noite:['18:00','06:00']},ciclos:[],alertas:{dia:[600],noite:[1440,180]},valorHora:null,feriados:[],ferAnos:[],feriadosSem:[],eventos:[],rev:0});
const copiaHorarios=h=>({dia:(h.dia||[]).slice(),noite:(h.noite||[]).slice()});
let S=PADRAO();
/** Completa e corrige o estado salvo (d), igual no servidor e no cliente. */
function normalizar(d){
  const b=PADRAO();if(!d||typeof d!=='object')return b;
  const o=Object.assign(b,d);
  if(!Array.isArray(o.eventos))o.eventos=[];
  if(!Array.isArray(o.ciclos))o.ciclos=[];
  if(!o.horarios||!o.horarios.dia||!o.horarios.noite)o.horarios=PADRAO().horarios;
  if(!o.alertas||!o.alertas.dia||!o.alertas.noite)o.alertas=PADRAO().alertas;
  normFeriados(o,d);
  if(!Array.isArray(o.feriadosSem))o.feriadosSem=[];
  if(['12x24-12x48','2x2-8','2x2-10','24x72','expediente'].indexOf(o.modalidade)<0)o.modalidade='';
  if(o.modalidade==='expediente')o.horarios.dia=['08:00','16:30'];
  if(o.modalidade==='2x2-8'||o.modalidade==='2x2-10')o.horarios.noite=o.horarios.dia.slice();
  o.ciclos=o.ciclos.map(c=>{const nc=Object.assign({},c,{modalidade:['12x24-12x48','2x2-8','2x2-10','24x72','expediente','legado'].indexOf(c.modalidade)>=0?c.modalidade:(o.modalidade||'legado'),horarios:c.horarios?copiaHorarios(c.horarios):copiaHorarios(o.horarios)});if(nc.modalidade==='2x2-8'||nc.modalidade==='2x2-10')nc.horarios.noite=nc.horarios.dia.slice();return nc;});
  if(o.valorHora===undefined)o.valorHora=null;
  return o;
}

function fimPorDuracao(ini,horas){const p=ini.split(':').map(Number),m=(p[0]*60+p[1]+horas*60)%1440;return pad(Math.floor(m/60))+':'+pad(m%60);}
/** Estado inicial das modalidades oferecidas no assistente de configuração. */
function configInicial(modalidade,data,ini,valorHora,tipo){
  const o=PADRAO(),m=['12x24-12x48','2x2-8','2x2-10','24x72','expediente'].indexOf(modalidade)>=0?modalidade:'12x24-12x48';
  o.modalidade=m;o.valorHora=valorHora===undefined?null:valorHora;
  if(m==='expediente'){o.horarios.dia=['08:00','16:30'];o.ciclos=[{desde:data,seq:['dia'],modalidade:m,horarios:copiaHorarios(o.horarios)}];return o;}
  const horas=m==='2x2-8'?8:m==='2x2-10'?10:m==='24x72'?24:12;
  const inicioDia=m==='12x24-12x48'&&tipo==='noite'?fimPorDuracao(ini,12):ini;
  const fim=fimPorDuracao(inicioDia,horas);
  o.horarios.dia=[inicioDia,fim];o.horarios.noite=(m==='2x2-8'||m==='2x2-10')?[inicioDia,fim]:[fim,inicioDia];
  if(m==='12x24-12x48')o.ciclos=[{desde:data,seq:tipo==='noite'?['noite','folga','folga','dia']:['dia','noite','folga','folga'],modalidade:m,horarios:copiaHorarios(o.horarios)}];
  else if(m==='24x72')o.ciclos=[{desde:data,seq:['dia','folga','folga','folga'],modalidade:m,horarios:copiaHorarios(o.horarios)}];
  else o.ciclos=[{desde:data,seq:['dia','dia','folga','folga'],modalidade:m,horarios:copiaHorarios(o.horarios)}];
  return o;
}
/** Troca somente a escala, preservando lançamentos, feriados, avisos e valor da hora. */
function mudarModalidade(atual,modalidade,data,ini,tipo){
  const o=configInicial(modalidade,data,ini,atual.valorHora,tipo);
  o.ciclos=(atual.ciclos||[]).filter(c=>c.desde<data).concat(o.ciclos).sort((a,b)=>a.desde<b.desde?-1:a.desde>b.desde?1:0);
  o.eventos=atual.eventos||[];o.feriados=atual.feriados||[];o.ferAnos=atual.ferAnos||[];
  o.feriadosSem=atual.feriadosSem||[];o.alertas=atual.alertas||o.alertas;o.rev=atual.rev||0;
  return o;
}
/** Conserva dados pessoais que não dependem do ciclo ao configurar ou reiniciar a escala. */
function preservarDados(atual,o){
  o.eventos=atual.eventos||[];o.feriados=atual.feriados||[];o.ferAnos=atual.ferAnos||[];
  o.feriadosSem=atual.feriadosSem||[];o.alertas=atual.alertas||o.alertas;o.valorHora=atual.valorHora;o.rev=atual.rev||0;
  return o;
}
/** Recomeça a escala sem apagar os lançamentos financeiros que independem dela. */
function limparEscala(atual){
  const o=PADRAO();
  o.eventos=(atual.eventos||[]).filter(e=>e.tipo==='extra'||e.tipo==='permuta_assumi'||e.tipo==='banco');
  return preservarDados(Object.assign({},atual,{eventos:o.eventos}),o);
}
/** Cria o primeiro ciclo após um reset, preservando os dados que restaram. */
function configurarEscala(atual,modalidade,data,ini,tipo){
  return preservarDados(atual,configInicial(modalidade,data,ini,atual.valorHora,tipo));
}
/** Mantém o ciclo atual no mesmo horário exibido nos Ajustes. */
function atualizarHorariosDoCicloAtivo(estado,referencia){
  const cs=(estado.ciclos||[]).slice().sort((a,b)=>a.desde<b.desde?-1:a.desde>b.desde?1:0),ref=referencia||hojeISO();
  let ciclo=null;for(const c of cs){if(c.desde<=ref)ciclo=c;}
  if(!ciclo||ciclo.modalidade==='expediente')return false;
  const novo=copiaHorarios(estado.horarios),anterior=ciclo.horarios||{};
  if((anterior.dia||[]).join('|')===novo.dia.join('|')&&(anterior.noite||[]).join('|')===novo.noite.join('|'))return false;
  ciclo.horarios=novo;return true;
}

/* Operação: período que suspende a escala normal (parêntese); fora dele o ciclo segue como estava. */ function operacaoDoDia(s){return (S.eventos||[]).find(e=>e&&e.tipo==='operacao'&&e.data<=s&&s<=(e.fim||e.data))||null;} function padraoOperacao(ev){const p=ev&&ev.padrao;if(p==='1x1')return[1,1];if(p==='2x2')return[2,2];if(p==='2x1')return[2,1];if(p==='personalizado')return[Math.max(1,parseInt(ev.serv,10)||1),Math.max(0,parseInt(ev.folga,10)||0)];return[1,0];} function operacaoServico(ev,s){if(!ev||s<ev.data||s>(ev.fim||ev.data))return false;if(ev.padrao==='expediente'){const d=dow(s);return d>=1&&d<=5;}const pf=padraoOperacao(ev);if(!pf[1])return true;return (dnum(s)-dnum(ev.data))%(pf[0]+pf[1])<pf[0];} function contagemOperacao(ev){let serv=0,folga=0;if(ev&&ev.data&&ev.fim&&ev.fim>=ev.data){for(let s=ev.data;s<=ev.fim;s=addDias(s,1)){if(operacaoServico(ev,s))serv++;else folga++;}}return{serv:serv,folga:folga,total:serv+folga};} function baseOperacao(ev,s){const ini=(ev&&ev.ini)||'07:00';const dur=Number(ev&&ev.dur)>0?Number(ev.dur):8;const fim=fimDe(ini,dur);const horarios={dia:[ini,fim],noite:[ini,fim]};if(!operacaoServico(ev,s))return{tipo:'folga',modalidade:'operacao',horarios:horarios,op:ev,pos:0,n:0};const p=ini.split(':').map(Number);const iniMin=(p[0]||0)*60+(p[1]||0);return{tipo:(iniMin>=1080||iniMin<360)?'noite':'dia',modalidade:'operacao',horarios:horarios,op:ev,pos:0,n:0};} const parseHM=s=>{const p=String(s||'07:00').split(':').map(Number);return (p[0]||0)*60+(p[1]||0);};const fmtHM=m=>pad(Math.floor(m/60)%24)+':'+pad(m%60);const diffDias=(a,b)=>crum(b)-crum(a);function feriasVendidasDoDia(s){const ev=(S.eventos||[]).find(e=>e.tipo==='ferias_vendidas'&&s>=e.inicio&&s<=e.fim);if(!ev)return null;const idx=diffDias(ev.inicio,s);return{ev:ev,idx:idx,servico:idx!==3&&idx!==7};}function baseFeriasVendidas(fv){if(!fv.servico)return{tipo:'folga',modalidade:'ferias_vendidas_descanso',horarios:null,fv:fv.ev,pos:fv.idx,n:10};const ini=fv.ev.ini||'07:00',iniMin=parseHM(ini),fim=fmtHM(iniMin+480);return{tipo:(iniMin>=1080||iniMin<360)?'noite':'dia',modalidade:'ferias_vendidas',horarios:{dia:[ini,fim],noite:[ini,fim]},fv:fv.ev,pos:fv.idx,n:10};}function baseDoDia(s){const fvEv=feriasVendidasDoDia(s);if(fvEv)return baseFeriasVendidas(fvEv);const opEv=operacaoDoDia(s);if(opEv)return baseOperacao(opEv,s);
  const cs=S.ciclos.slice().sort((a,b)=>a.desde<b.desde?-1:a.desde>b.desde?1:0);
  if(!cs.length){if(S.modalidade==='expediente')return{tipo:(dow(s)===0||dow(s)===6||(S.feriados||[]).indexOf(s)>=0)?'folga':'dia',pos:0,n:1,modalidade:'expediente',horarios:S.horarios};return null;}
  let c=null;
  for(const x of cs){if(x.desde<=s)c=x;}
  if(!c)return null;
  const modalidade=c.modalidade||'legado',horarios=c.horarios||S.horarios;
  if(modalidade==='expediente')return{tipo:(dow(s)===0||dow(s)===6||(S.feriados||[]).indexOf(s)>=0)?'folga':'dia',pos:0,n:1,modalidade,horarios};
  const n=(c.seq||[]).length;if(!n)return null;
  const p=(((dnum(s)-dnum(c.desde))%n)+n)%n;
  return{tipo:c.seq[p],pos:p,n,modalidade,horarios};
}
function mkTurno(data,tipo,origem,ev){
  let ini,fim;const base=baseDoDia(data),horarios=(base&&base.horarios)||S.horarios;
  if(tipo==='custom'){ini=ev.ini;fim=ev.fim;}else if(horarios&&horarios[tipo]&&horarios[tipo].length>=2){ini=horarios[tipo][0];fim=horarios[tipo][1];}else{throw new Error('Turno inválido ou horários incompletos: '+tipo);}
  const cruza=fim<=ini;
  const dataFim=cruza?addDias(data,1):data;
  const a=dtLocal(data,ini),b=dtLocal(dataFim,fim);
  return{data,tipo,origem,ini,fim,dataFim,a,b,horas:(b-a)/36e5,ev:ev||null,cancelado:null,modalidade:base&&base.modalidade};
}
/** Horário de término de uma DRSO que começa em ini e dura dur horas (6 a 12). */
function fimDe(ini,dur){
  const p=ini.split(':').map(Number),tot=(p[0]*60+p[1]+Math.round(dur*60))%1440;
  return pad(Math.floor(tot/60))+':'+pad(tot%60);
}
/**
 * Valor de uma DRSO, minuto a minuto pelo relógio: cada hora tem o valor normal, e recebe +30%
 * se cair em sábado, domingo, feriado ou na madrugada (00:00 às 05:00). Os adicionais não se somam.
 */
function calcDRSO(t){
  const fer=new Set(S.feriados||[]),sem=new Set(S.feriadosSem||[]),ov=t.ev&&t.ev.fer;
  // feriado conta como majorado se a DRSO forçar 'sim', ou se não forçar 'nao' e o feriado não estiver marcado como sem adicional
  const ehFer=d=>fer.has(d)&&(ov==='sim'||(ov!=='nao'&&!sem.has(d)));
  let pegaFer=false;
  const p=t.ini.split(':').map(Number),start=p[0]*60+p[1];
  const total=Math.round(t.horas*60);let maj=0;
  for(let k=0;k<total;k++){
    const tm=start+k,c=tm%1440,d=addDias(t.data,Math.floor(tm/1440)),w=dow(d);
    if(fer.has(d))pegaFer=true;
    if(c<300||w===0||w===6||ehFer(d))maj++;
  }
  const vh=Number(S.valorHora)||0;
  return{pegaFer,horas:total/60,maj:maj/60,norm:(total-maj)/60,valor:Math.round(vh*((total-maj)/60+(maj/60)*1.3)*100)/100};
}
function removidoNoDia(s,ignorarLicenca){
  for(const e of S.eventos){
    if((e.tipo==='dispensa'||e.tipo==='permuta_cedi')&&e.data===s)return e;
    if(!ignorarLicenca&&e.tipo==='licenca'&&e.data<=s&&s<=e.fim)return e;
  }
  return null;
}
function turnosDoDia(s){
  const out=[];
  const b=baseDoDia(s);
  if(b&&(b.tipo==='dia'||b.tipo==='noite')){
    const t=mkTurno(s,b.tipo,b.modalidade==='ferias_vendidas'?'ferias_vendidas':b.modalidade==='operacao'?'operacao':'escala',b.fv||b.op||null);
    t.cancelado=removidoNoDia(s,b.modalidade==='ferias_vendidas');
    out.push(t);
  }
  for(const e of S.eventos){
    if(e.data!==s)continue;
    if(e.tipo==='extra')out.push(mkTurno(s,e.turno,'extra',e));
    else if(e.tipo==='permuta_assumi')out.push(mkTurno(s,e.turno,'permuta',e));
  }
  return out;
}
const ativosDoDia=s=>turnosDoDia(s).filter(t=>!t.cancelado);
function linhaTurnos(de,ate){
  const out=[];
  for(let n=dnum(de);n<=dnum(ate);n++){for(const t of ativosDoDia(fromNum(n)))out.push(t);}
  return out.sort((x,y)=>x.a-y.a);
}
function conflito(novo){
  for(let k=-1;k<=1;k++){
    for(const t of ativosDoDia(addDias(novo.data,k))){if(novo.a<t.b&&t.a<novo.b)return t;}
  }
  return null;
}
/** Todos os choques de horário entre serviços ativos (escala, DRSO, permuta) e DRSO/permuta dentro de férias/licença. */
const DESCANSO_H=8,DESC_MS=DESCANSO_H*36e5;
function choques(){
  const out=new Map();
  for(const e of S.eventos){
    if(e.tipo!=='extra'&&e.tipo!=='permuta_assumi')continue;
    const t=mkTurno(e.data,e.turno,e.tipo==='extra'?'extra':'permuta',e);
    const lic=S.eventos.find(l=>l.tipo==='licenca'&&l.data<=e.data&&e.data<=l.fim);if(e.tipo==='extra'&&feriasVendidasDoDia(e.data)){out.set('fv:'+e.id,{a:e,b:e,lic:lic,fv:true});continue;}
    if(lic)out.set('l|'+lic.id+'|'+e.id,{a:t,lic:lic});
    for(let k=-1;k<=1;k++){
      for(const x of ativosDoDia(addDias(e.data,k))){
        if(x.ev===e)continue;
        const ia=x.origem==='operacao'?'op:'+x.data:(x.ev?x.ev.id:'esc:'+x.data+x.tipo);
        if(t.a<x.b&&x.a<t.b){
          out.set([e.id,ia].sort().join('|'),{a:t,b:x});
        }else if(e.tipo==='extra'&&t.a-DESC_MS<x.b&&x.a<t.b-0+DESC_MS){
          out.set([e.id,ia].sort().join('|'),{a:t,b:x,desc:true});
        }
      }
    }
  }
  return out;
}
const chavesChoque=()=>new Set(choques().keys());
function novosChoques(antes){const o=[];for(const p of choques()){if(!antes.has(p[0]))o.push(p[1]);}return o;}
const novosBloqueios=antes=>novosChoques(antes).filter(c=>!c.desc);
function msgChoque(c){
  const f=s=>{const p=parse(s);return pad(p.d)+'/'+pad(p.m);};
  const nm=t=>t.origem==='escala'?'serviço da escala':t.origem==='ferias_vendidas'?'serviço de férias vendidas':t.origem==='operacao'?'serviço da operação':t.origem==='extra'?'DRSO':'permuta';
  if(c.fv)return 'Dentro da venda de férias não pode tirar DRSO. Exclua o DRSO de '+f(c.a.data)+' antes de lançar a venda de férias.';if(c.lic)return 'A '+nm(c.a)+' de '+f(c.a.data)+' cai em '+String(c.lic.motivo||'férias/licença').toLowerCase()+' ('+f(c.lic.data)+' a '+f(c.lic.fim)+').';
  if(c.desc)return 'A DRSO de '+f(c.a.data)+' ('+c.a.ini+'–'+c.a.fim+') fica a menos de '+DESCANSO_H+'h de descanso do '+(c.b.origem==='escala'?'serviço da escala':c.b.origem==='operacao'?'serviço da operação':c.b.origem==='extra'?'outra DRSO':'permuta')+' de '+f(c.b.data)+' ('+c.b.ini+'–'+c.b.fim+'). O mínimo é '+DESCANSO_H+'h.';
  return 'A '+nm(c.a)+' de '+f(c.a.data)+' ('+c.a.ini+'–'+c.a.fim+') bate com '+(c.b.origem==='escala'?'o serviço da escala':c.b.origem==='operacao'?'o serviço da operação':c.b.origem==='extra'?'uma DRSO':'uma permuta')+' de '+f(c.b.data)+' ('+c.b.ini+'–'+c.b.fim+').';
}
/** Faz uma mudança e a desfaz sozinha se ela criar um choque de horário novo. Devolve a mensagem do choque, ou null. */
function tentarMudar(mut,desfaz){
  const antes=chavesChoque();
  mut();
  const nc=novosBloqueios(antes);
  if(nc.length){desfaz();return msgChoque(nc[0]);}
  return null;
}
function klass(t){if(t.origem==='ferias_vendidas')return 'feriasvendidas';if(t.origem==='operacao')return 'operacao';if(t.origem==='escala')return t.tipo;if(t.origem==='extra')return 'extra';return 'perm';}
/** Também reconhece lançamentos antigos, que podiam ter outra grafia ou anotação. */
function ehAtestado(ev){return /atestado/i.test(String((ev&&ev.motivo)||'')+' '+String((ev&&ev.obs)||''));} function ehLTS(ev){return !!ev&&ev.tipo==='licenca'&&/^LTS\b/i.test(String(ev.motivo||''));}
function fimDeSemanaLivre(sab){return ativosDoDia(sab).length===0&&ativosDoDia(addDias(sab,1)).length===0;}
function proximoFds(h){
  let s=h;
  for(let i=0;i<120;i++){const d=addDias(s,i);if(dow(d)===6&&d>=h&&fimDeSemanaLivre(d))return d;}
  return null;
}
function resumo(ano,mes){
  const nd=new Date(ano,mes,0).getDate();
  const rows=[],canc=[],dias=new Set();
  for(let d=1;d<=nd;d++){
    const s=iso(ano,mes,d);
    for(const t of turnosDoDia(s)){if(t.cancelado)canc.push(t);else{rows.push(t);dias.add(s);}}
  }
  let fds=0;
  for(let d=1;d<=nd;d++){const s=iso(ano,mes,d);if(dow(s)===6&&fimDeSemanaLivre(s))fds++;}
  const ex=rows.filter(t=>t.origem==='extra');
  const pref=ano+'-'+pad(mes);
  const valorExtras=S.eventos.filter(e=>e.tipo==='extra'&&e.destino!=='banco'&&e.data.slice(0,7)===pref&&e.valor&&!S.eventos.some(c=>(c.tipo==='dispensa'&&c.data===e.data)||(c.tipo==='licenca'&&c.data<=e.data&&e.data<=c.fim))).reduce((a,e)=>a+e.valor,0);const dispFolga=S.eventos.filter(e=>e.tipo==='dispensa'&&e.data.slice(0,7)===pref&&!canc.some(t=>t.cancelado.id===e.id));/* dispensa em folga não conta como dia trabalhado */
  let lts=0;for(let d=1;d<=nd;d++){const s=iso(ano,mes,d);if(S.eventos.some(e=>ehLTS(e)&&e.data<=s&&s<=(e.fim||e.data)))lts++;}return{lts,rows,canc,total:rows.length,horas:rows.reduce((a,t)=>a+t.horas,0),
    dia:rows.filter(t=>t.tipo==='dia').length,noite:rows.filter(t=>t.tipo==='noite').length,
    extras:ex.length,extrasHoras:ex.reduce((a,t)=>a+t.horas,0),
    assumidos:rows.filter(t=>t.origem==='permuta').length,
    cedidos:canc.filter(t=>t.cancelado.tipo==='permuta_cedi').length,
    dispensas:canc.filter(t=>t.cancelado.tipo==='dispensa').length+dispFolga.length,dispFolga,
    licenca:canc.filter(t=>t.cancelado.tipo==='licenca').length,
    folgas:nd-dias.size,fds,valorExtras,operacao:rows.filter(t=>t.origem==='operacao').length,operacaoHoras:rows.filter(t=>t.origem==='operacao').reduce((a,t)=>a+t.horas,0),feriasVendidas:rows.filter(t=>t.origem==='ferias_vendidas').length,feriasVendidasHoras:rows.filter(t=>t.origem==='ferias_vendidas').reduce((a,t)=>a+t.horas,0),feriasVendidasValor:S.eventos.filter(e=>e.tipo==='ferias_vendidas'&&e.inicio&&e.inicio.slice(0,7)===pref).reduce((a,e)=>a+(Number(e.valor)||0),0)};
}
/** Relatório do mês: DRSO, permutas e fechamento financeiro (por data do serviço). */
function relatorioMes(ano,mes){
  const pref=ano+'-'+pad(mes);
  const no=e=>e.data.slice(0,7)===pref;
  const soma=l=>l.reduce((a,x)=>a+x,0);
  const drso=S.eventos.filter(e=>e.tipo==='extra'&&no(e)).sort((a,b)=>a.data<b.data?-1:a.data>b.data?1:0).map(e=>{
    const t=mkTurno(e.data,e.turno,'extra',e);
    return{e:e,ini:t.ini,fim:t.fim,horas:t.horas,maj:e.maj||0,valor:e.valor||0,pago:drsoPaga(e),banco:e.destino==='banco'};
  });
  const dp=drso.filter(x=>!x.banco);
  const drsoTotal=soma(dp.map(x=>x.valor)),drsoRecebido=soma(dp.filter(x=>x.pago).map(x=>x.valor));
  const pm=S.eventos.filter(e=>(e.tipo==='permuta_assumi'||e.tipo==='permuta_cedi')&&no(e));
  const din=pm.filter(e=>e.pg==='dinheiro');
  const rec=din.filter(e=>e.tipo==='permuta_assumi'),pag=din.filter(e=>e.tipo==='permuta_cedi');
  const permRecTotal=soma(rec.map(e=>e.valor||0)),permRecebido=soma(rec.filter(e=>e.quitada).map(e=>e.valor||0));
  const permPagTotal=soma(pag.map(e=>e.valor||0)),permPago=soma(pag.filter(e=>e.quitada).map(e=>e.valor||0));
  const sv=pm.filter(e=>e.pg!=='dinheiro');
  return{drso:drso,drsoHoras:soma(dp.map(x=>x.horas)),drsoMaj:soma(dp.map(x=>x.maj)),drsoBancoHoras:soma(drso.filter(x=>x.banco).map(x=>x.horas)),
    drsoTotal:drsoTotal,drsoRecebido:drsoRecebido,drsoPendente:drsoTotal-drsoRecebido,
    permRecTotal:permRecTotal,permRecebido:permRecebido,permPagTotal:permPagTotal,permPago:permPago,
    permServicoAssumi:sv.filter(e=>e.tipo==='permuta_assumi').length,permServicoCedi:sv.filter(e=>e.tipo==='permuta_cedi').length,
    permDinAssumi:rec.length,permDinCedi:pag.length,
    resultado:drsoTotal+permRecTotal-permPagTotal,
    aReceber:(drsoTotal-drsoRecebido)+(permRecTotal-permRecebido),aPagar:permPagTotal-permPago,feriasVendidasValor:S.eventos.filter(e=>e.tipo==='ferias_vendidas'&&e.inicio&&e.inicio.slice(0,7)===pref).reduce((a,e)=>a+(Number(e.valor)||0),0),feriasVendidas:S.eventos.filter(e=>e.tipo==='ferias_vendidas'&&e.inicio&&e.inicio.slice(0,7)===pref).length};
}
function banco(){
  let h=0;
  for(const e of S.eventos){
    if(e.tipo==='extra'&&e.destino==='banco'){h+=mkTurno(e.data,e.turno,'extra',e).horas;}
     else if(e.tipo==='banco'){h+=e.horas;}
    else if(e.tipo==='dispensa'&&e.motivo==='Folga do banco'){
      const horasRegistradas=Number(e.bancoHoras);
      if(Number.isFinite(horasRegistradas)&&horasRegistradas>0)h-=horasRegistradas;
      else{
        const t=turnosDoDia(e.data).find(x=>x.cancelado===e||(x.cancelado&&x.cancelado.id===e.id));
        h-=t?t.horas:0;
      }
    }
  }
  return h;
}
function horasMinutosBanco(horas,minutos){
  const h=Number(horas),m=Number(minutos);
  if(!Number.isInteger(h)||!Number.isInteger(m)||h<0||m<0||m>59)return null;
  const total=h*60+m;return total?total/60:null;
}
function podeUsarBanco(horas){return Number.isFinite(horas)&&horas>0&&banco()+1e-9>=horas;}
/** Permutas pagas em dinheiro ainda não acertadas: o que eu recebo (assumi) e o que eu pago (cedi). */
function permutasDinheiro(){
  const receber=[],pagar=[];
  for(const e of S.eventos){
    if(e.pg!=='dinheiro'||e.quitada)continue;
    if(e.tipo==='permuta_assumi')receber.push(e);else if(e.tipo==='permuta_cedi')pagar.push(e);
  }
  const soma=l=>l.reduce((a,e)=>a+(e.valor||0),0);
  return{receber,pagar,totalReceber:soma(receber),totalPagar:soma(pagar)};
}
function ledger(){
  const m={};
  for(const e of S.eventos){
    if(e.tipo!=='permuta_assumi'&&e.tipo!=='permuta_cedi')continue;
    const k=(e.pessoa||'').trim().toLowerCase();
    if(!m[k])m[k]={nome:(e.pessoa||'').trim(),assumi:[],cedi:[]};
    if(e.pg==='dinheiro')continue; // permuta paga em dinheiro não entra na conta de serviços devidos
    if(!e.quitada)(e.tipo==='permuta_assumi'?m[k].assumi:m[k].cedi).push(e);
  }
  return Object.values(m).filter(p=>p.assumi.length||p.cedi.length);
}
//#ENGINE-END

function doGet() {
  if (!srvAcesso_()) {
    return HtmlService.createHtmlOutput(PAG_SEM_VAGA)
      .setTitle('Escala de Plantão')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Escala de Plantão')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/* ---------------- acesso (teste fechado) ---------------- */

const PAG_SEM_VAGA = '<body style="margin:0;background:#0C0E11;color:#ECE8DF;font:16px/1.5 system-ui,sans-serif;padding:32px 20px">' +
  '<h1 style="font-size:24px;margin:0 0 10px">Acesso não liberado</h1>' +
  '<p style="color:#9AA0A8;margin:0">Não foi possível liberar o acesso para este e-mail. ' +
  'Fale com quem te mandou o link.</p></body>';

/**
 * Qualquer e-mail que abrir o app entra e fica em "acessos" nas propriedades do script
 * (editor > Configurações do projeto). E-mails em "livres" entram sem entrar em "acessos".
 */
function srvEmail_() { return String(Session.getActiveUser().getEmail() || '').toLowerCase(); }

function srvListaScript_(k) { return String(PropertiesService.getScriptProperties().getProperty(k) || '').toLowerCase().split(/[\s,;]+/).filter(String); }
function srvAdmin_() { const email = srvEmail_(); return !!email && srvListaScript_('admins').indexOf(email) >= 0; }
const PREFIXO_ASSINATURA = 'assinatura:';
function srvAssinaturas_() {
  const props = PropertiesService.getScriptProperties().getProperties();
  let legadas = {};
  try { const d = JSON.parse(props.assinaturas || '{}'); if (d && typeof d === 'object') legadas = d; } catch (e) {}
  Object.keys(props).filter(function (k) { return k.indexOf(PREFIXO_ASSINATURA) === 0; }).forEach(function (k) {
    try { const d = JSON.parse(props[k]); if (d && typeof d === 'object') legadas[k.slice(PREFIXO_ASSINATURA.length)] = d; } catch (e) {}
  });
  return legadas;
}
function srvAssinatura_(email) {
  const sp = PropertiesService.getScriptProperties(), direta = sp.getProperty(PREFIXO_ASSINATURA + email);
  if (direta) { try { const d = JSON.parse(direta); if (d && typeof d === 'object') return d; } catch (e) {} }
  return srvAssinaturas_()[email] || null;
}
function srvHoje_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function srvDataISOValida_(s) {
  if (!/^\d{4}-\d\d-\d\d$/.test(String(s || ''))) return false;
  const p = String(s).split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}
function srvAssinaturaAtiva_(a) { return !!a && a.status === 'ativo' && (!a.vence || (srvDataISOValida_(a.vence) && a.vence >= srvHoje_())); }

function srvAcesso_() {
  const email = srvEmail_();
  if (!email) return false;
  if (srvAdmin_()) return true;
  const sp = PropertiesService.getScriptProperties();
  const lista = function (k) { return String(sp.getProperty(k) || '').toLowerCase().split(/[\s,;]+/).filter(String); };
  const assinatura = srvAssinatura_(email);
  // teste aberto: qualquer e-mail entra; só quem foi bloqueado no Admin fica de fora (assinatura vencida volta ao acesso de teste)
  if (assinatura && assinatura.status === 'bloqueado') return false;
  if (srvAssinaturaAtiva_(assinatura) || lista('livres').indexOf(email) >= 0 || lista('acessos').indexOf(email) >= 0) return true;
  const lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { throw new Error('Não foi possível obter a trava de acesso. Tente novamente.'); }
  try {
    const acessos = lista('acessos'); // relida dentro da trava: dois colegas abrindo juntos não pegam a mesma vaga
    if (acessos.indexOf(email) >= 0) return true;
    
    acessos.push(email); if (acessos.length > 200) acessos.splice(0, acessos.length - 200);
    sp.setProperty('acessos', acessos.join(', '));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function srvAdminExigir_() { if (!srvAdmin_()) throw new Error('Administração restrita.'); }
function apiAdminRemover(email) { try { return apiAdminRemoverImpl_(email); } catch (e) { Logger.log('ERRO apiAdminRemover: ' + ((e && e.message) || e)); throw e; } } function apiAdminRemoverImpl_(email) {
  srvAdminExigir_();
  email = String(email || '').trim().toLowerCase();
  if (email.indexOf('@') < 1) throw new Error('Informe um e-mail válido.');
  const sp = PropertiesService.getScriptProperties();
  const tirar = function (k) { sp.setProperty(k, srvListaScript_(k).filter(function (e) { return e !== email; }).join(', ')); };
  tirar('acessos');
  tirar('livres');
  sp.deleteProperty(PREFIXO_ASSINATURA + email);
  sp.deleteProperty('uso:' + email);
  return apiAdminResumo();
}
function apiAdminResumo() { try { return apiAdminResumoImpl_(); } catch (e) { Logger.log('ERRO apiAdminResumo: ' + ((e && e.message) || e)); throw e; } } function apiAdminResumoImpl_() {
  srvAdminExigir_();
  const sp = PropertiesService.getScriptProperties(), props = sp.getProperties(), ass = srvAssinaturas_(), emails = {};
  srvListaScript_('acessos').forEach(function (e) { emails[e] = true; });
  srvListaScript_('livres').forEach(function (e) { emails[e] = true; });
  Object.keys(ass).forEach(function (e) { emails[e] = true; });
  Object.keys(props).filter(function (k) { return k.indexOf('uso:') === 0; }).forEach(function (k) { emails[k.slice(4)] = true; });
  const admins = srvListaScript_('admins');
  const usuarios = Object.keys(emails).filter(function (email) { return admins.indexOf(email) < 0; }).sort().map(function (email) {
    const a = ass[email] || {};
    const vencido = a.status === 'ativo' && !!a.vence && (!srvDataISOValida_(a.vence) || a.vence < srvHoje_());
    return { email: email, plano: String(a.plano || 'Teste'), status: a.status === 'bloqueado' ? 'bloqueado' : (vencido ? 'vencido' : (srvAssinaturaAtiva_(a) ? 'ativo' : 'teste')), vence: String(a.vence || ''), uso: String(props['uso:' + email] || '') };
  });
  return { usuarios: usuarios };
}
function apiAdminSalvar(usuario) { try { return apiAdminSalvarImpl_(usuario); } catch (e) { Logger.log('ERRO apiAdminSalvar: ' + ((e && e.message) || e)); throw e; } } function apiAdminSalvarImpl_(usuario) {
  srvAdminExigir_();
  usuario = usuario || {};
  const email = String(usuario.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe um e-mail válido.');
  const status = usuario.status === 'bloqueado' ? 'bloqueado' : 'ativo';
  const vence = String(usuario.vence || '');
  if (vence && !srvDataISOValida_(vence)) throw new Error('Informe um vencimento válido.');
  PropertiesService.getScriptProperties().setProperty(PREFIXO_ASSINATURA + email, JSON.stringify({ plano: String(usuario.plano || 'Mensal').slice(0, 40), status: status, vence: vence }));
  return apiAdminResumo();
}

/**
 * Registro de uso do teste, na propriedade do script "uso:<e-mail>": último acesso, aberturas e quantos lançamentos.
 * Nunca o conteúdo. Falha aqui não pode atrapalhar o app.
 */
function srvRegistrarUso_(estado, abriu) {
  try {
    const email = srvEmail_();
    if (!email) return;
    const sp = PropertiesService.getScriptProperties(), k = 'uso:' + email;
    const ab = (Number((String(sp.getProperty(k) || '').match(/(\d+) abertura/) || [])[1]) || 0) + (abriu ? 1 : 0);
    const nl = estado && estado.eventos ? estado.eventos.length : 0;
    sp.setProperty(k, 'último ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM HH:mm') +
      ' · ' + ab + (ab === 1 ? ' abertura' : ' aberturas') + ' · ' + nl + (nl === 1 ? ' lançamento' : ' lançamentos') +
      ' · ' + (srvConfigurado_(estado) ? 'escala ok' : 'sem escala'));
  } catch (e) {}
}

/* ---------------- armazenamento ---------------- */

function srvProps_() { return PropertiesService.getUserProperties(); }

// nada é gravado enquanto a leitura falhar: gravar por cima apagaria de vez o que não foi lido
const MSG_DANIFICADO = 'Parte dos seus dados não pôde ser lida. Nada foi apagado. Fale com o autor do app antes de continuar.';
function srvLerEstado_() {
  const p = srvProps_().getProperties();
  if (!p.cfg) return null;
  let cfg; try { cfg = JSON.parse(p.cfg); } catch (e) { throw new Error(MSG_DANIFICADO); }
  const eventos = [];
  Object.keys(p)
    .filter(function (k) { return /^ev\d+$/.test(k); })
    // cfg.nev diz quantos blocos valem: um bloco velho que não chegou a ser apagado é ignorado
    .filter(function (k) { return cfg.nev === undefined || Number(k.slice(2)) < cfg.nev; })
    .sort(function (a, b) { return Number(a.slice(2)) - Number(b.slice(2)); })
    .forEach(function (k) { let bloco; try { bloco = JSON.parse(p[k]); } catch (e) { throw new Error(MSG_DANIFICADO); } bloco.forEach(function (e) { eventos.push(e); }); });
  delete cfg.nev;
  cfg.eventos = eventos;
  return cfg;
}

function srvHoraValida_(s) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || '')); }
function srvDuracao_(ini, fim) {
  const a = String(ini).split(':').map(Number), b = String(fim).split(':').map(Number);
  let minutos = (b[0] * 60 + b[1]) - (a[0] * 60 + a[1]);
  if (minutos <= 0) minutos += 1440;
  return minutos / 60;
}
function srvIdSeguro_(id) { return typeof id === 'string' && /^[a-z0-9_-]{1,80}$/i.test(id); }

/** Valida o estado novo; identificadores antigos fora do padrão só podem ser preservados sem alteração. */
function srvValidarEstado_(estado, atual) {
  if (!estado || typeof estado !== 'object' || !Array.isArray(estado.eventos) || !Array.isArray(estado.ciclos)) return 'Os dados enviados não são válidos.';
  const horarios = estado.horarios;
  if (horarios && (!Array.isArray(horarios.dia) || !Array.isArray(horarios.noite) || !srvHoraValida_(horarios.dia[0]) || !srvHoraValida_(horarios.dia[1]) || !srvHoraValida_(horarios.noite[0]) || !srvHoraValida_(horarios.noite[1]))) return 'Os horários da escala não são válidos.';
  for (const c of estado.ciclos) {
    if (!c || !srvDataISOValida_(c.desde) || !Array.isArray(c.seq) || !c.seq.length || !c.seq.every(function (x) { return x === 'dia' || x === 'noite' || x === 'folga'; })) return 'Há um ciclo de escala inválido.';
  }
  const tipos = ['extra', 'permuta_assumi', 'permuta_cedi', 'dispensa', 'licenca', 'ferias_vendidas', 'operacao', 'banco'], ids = {}, antigos = {};
  ((atual && atual.eventos) || []).forEach(function (e) { if (e && typeof e.id === 'string') antigos[e.id] = e; });
  for (const e of estado.eventos) {
    const legadoIgual = antigos[e && e.id] && JSON.stringify(antigos[e.id]) === JSON.stringify(e);
    if (!e || !srvIdSeguro_(e.id) && !legadoIgual || ids[e.id] || tipos.indexOf(e.tipo) < 0 || !srvDataISOValida_(e.data)) return 'Há um lançamento com identificador, tipo ou data inválidos.';
    ids[e.id] = true;
    if (e.tipo === 'licenca' && (!srvDataISOValida_(e.fim) || e.fim < e.data)) return 'Há uma férias ou licença com período inválido.'; if (e.tipo === 'operacao') { if (!e.nome || !String(e.nome).trim()) return 'Informe o nome da operação.'; if (!srvDataISOValida_(e.fim) || e.fim < e.data) return 'O FIM da operação não pode ser antes do INÍCIO. Confira o período da operação.'; if (!srvHoraValida_(e.ini)) return 'Informe um horário de início válido para a operação.'; if (!(Number(e.dur) > 0) || Number(e.dur) > 24) return 'A duração do dia de operação deve ser maior que 0 e no máximo 24h.'; if (['todos','1x1','2x2','2x1','expediente','personalizado'].indexOf(e.padrao) < 0) return 'Padrão de serviço/folga da operação inválido.'; if (e.padrao === 'personalizado' && (!(parseInt(e.serv,10) >= 1) || !(parseInt(e.folga,10) >= 0))) return 'No padrão personalizado da operação, informe dias de serviço (1 ou mais) e de folga (0 ou mais).'; }
    if (e.tipo === 'ferias_vendidas' && (!srvDataISOValida_(e.inicio) || e.data !== e.inicio || e.fim !== addDias(e.inicio, 9) || !srvHoraValida_(e.ini) || Number(e.dur) !== 8 || !(e.valor == null || (Number.isFinite(Number(e.valor)) && Number(e.valor) >= 0)))) return 'Há uma venda de férias inválida: confira o início dos 10 dias, o horário do serviço de 8h e o valor da conversão.'; if (e.tipo === 'banco' && (!Number.isFinite(Number(e.horas)) || !Number(e.horas))) return 'Há um movimento de banco de horas inválido.';
    if (e.tipo === 'extra') {
      if (e.turno !== 'custom' || !srvHoraValida_(e.ini) || !srvHoraValida_(e.fim)) return 'Há uma DRSO com turno ou horário inválido.';
      if (srvDuracao_(e.ini, e.fim) < 6 || srvDuracao_(e.ini, e.fim) > 12) return 'A DRSO precisa ter duração entre 6 e 12 horas.';
    }
    if (e.tipo === 'permuta_assumi') {
      if (!e.pessoa || ['dia', 'noite', 'custom'].indexOf(e.turno) < 0) return 'Há uma permuta com dados inválidos.';
      if (e.turno === 'custom' && (!srvHoraValida_(e.ini) || !srvHoraValida_(e.fim) || srvDuracao_(e.ini, e.fim) > 24)) return 'Há uma permuta com horário inválido.';
    }
    if (e.tipo === 'permuta_cedi' && !e.pessoa) return 'Há uma permuta sem colega informado.';
  }
  return null;
}

/** Saldo final do banco de horas do estado. O cliente já impede débitos sem saldo; o servidor repete a regra em api_salvar. */
function srvSaldoBanco_(estado) {
  const bak = S;
  try {
    S = normalizar(estado);
    let saldo = 0;
    S.eventos.forEach(function (e) {
      if (e.tipo === 'extra' && e.destino === 'banco') saldo += mkTurno(e.data, e.turno, 'extra', e).horas;
      else if (e.tipo === 'banco') saldo += Number(e.horas);
      // Sem bancoHoras, usa as horas do turno do dia (0 se não houver turno), como no relatório do banco.
      else if (e.tipo === 'dispensa' && e.motivo === 'Folga do banco') { if (Number.isFinite(Number(e.bancoHoras)) && Number(e.bancoHoras) > 0) saldo -= Number(e.bancoHoras); else { const t = turnosDoDia(e.data).find(function (x) { return x.cancelado === e || (x.cancelado && x.cancelado.id === e.id); }); saldo -= t ? t.horas : 0; } }
    });
    return saldo;
  } finally {
    S = bak;
  }
}

/** Problemas de cancelamentos (permuta cedida, dispensa) por id: permuta cedida e folga do banco só sobre serviço da escala; atestado/dispensa também em dia de folga; fora de férias, um por dia. */
function srvProblemasCancelamentos_(estado) {
  const bak = S;
  try {
    S = normalizar(estado);
    const cancelados = {}, problemas = {};
    for (const e of S.eventos) {
      if (e.tipo !== 'permuta_cedi' && e.tipo !== 'dispensa') continue;
      const d = fmtBR(e.data), base = baseDoDia(e.data);
      if ((!base || (base.tipo !== 'dia' && base.tipo !== 'noite')) && (e.tipo === 'permuta_cedi' || e.motivo === 'Folga do banco')) problemas[e.id] = e.tipo === 'dispensa' ? ('Folga do banco de horas só dispensa dia de serviço da escala ou da operação: não há serviço em ' + d + '.') : ('Não há serviço da escala nem da operação para cancelar em ' + d + '.');
      else if (!(feriasVendidasDoDia(e.data) && feriasVendidasDoDia(e.data).servico) && S.eventos.some(function (l) { return l.tipo === 'licenca' && l.data <= e.data && e.data <= l.fim; })) problemas[e.id] = 'Já há um lançamento em ' + d + ', dentro das férias/licença. Exclua esse lançamento antes.';
      else if (cancelados[e.data]) problemas[e.id] = 'Já há outro cancelamento para o serviço de ' + d + '.';
      cancelados[e.data] = true;
    }
    const lics=S.eventos.filter(function(e){return e.tipo==='licenca';});for(let i=0;i<lics.length;i++)for(let j=i+1;j<lics.length;j++){const a=lics[i],b=lics[j];if((ehLTS(a)||ehLTS(b))&&a.data<=(b.fim||b.data)&&b.data<=(a.fim||a.data))problemas[b.id]='Já há '+String(a.motivo||'férias/licença')+' de '+fmtBR(a.data)+' a '+fmtBR(a.fim||a.data)+' sobrepondo esse período. Exclua ou edite esse lançamento antes de lançar a LTS.';} const ops=S.eventos.filter(function(e){return e.tipo==='operacao';}); for(let i=0;i<ops.length;i++){for(let j=i+1;j<ops.length;j++){const a=ops[i],b=ops[j];if(a.data<=(b.fim||b.data)&&b.data<=(a.fim||a.data))problemas[b.id]='A operação '+(b.nome||'')+' ('+fmtBR(b.data)+' a '+fmtBR(b.fim||b.data)+') sobrepõe a operação '+(a.nome||'')+' ('+fmtBR(a.data)+' a '+fmtBR(a.fim||a.data)+'). Operações não podem se sobrepor.';}for(const l of lics){const a=ops[i];if(a.data<=(l.fim||l.data)&&l.data<=(a.fim||a.data))problemas[a.id]='A operação '+(a.nome||'')+' ('+fmtBR(a.data)+' a '+fmtBR(a.fim||a.data)+') sobrepõe '+(l.motivo||'férias/licença')+' ('+fmtBR(l.data)+' a '+fmtBR(l.fim||l.data)+'). Exclua ou edite um dos períodos.';}}
    const fvs = S.eventos.filter(function (e) { return e.tipo === 'ferias_vendidas'; }); for (let i = 0; i < fvs.length; i++) { for (let j = i + 1; j < fvs.length; j++) { if (fvs[i].inicio <= fvs[j].fim && fvs[j].inicio <= fvs[i].fim) problemas[fvs[j].id] = 'Esta venda de férias sobrepõe outra venda de férias (' + fmtBR(fvs[i].inicio) + ' a ' + fmtBR(fvs[i].fim) + '). Vendas de férias não podem se sobrepor.'; } for (const op of ops) { if (fvs[i].inicio <= op.fim && op.data <= fvs[i].fim) problemas[fvs[i].id] = 'Esta venda de férias sobrepõe a operação ' + (op.nome || '') + ' (' + fmtBR(op.data) + ' a ' + fmtBR(op.fim) + '). Exclua ou edite um dos períodos.'; } for (const l of lics) { if (l.motivo !== 'Férias' && fvs[i].inicio <= l.fim && l.data <= fvs[i].fim) problemas[fvs[i].id] = 'Esta venda de férias sobrepõe ' + (l.motivo || 'licença/LTS') + ' (' + fmtBR(l.data) + ' a ' + fmtBR(l.fim) + '). A venda de férias só se encaixa em férias; exclua ou edite um dos períodos.'; } } for (const e of S.eventos) { if (e.tipo === 'extra' && feriasVendidasDoDia(e.data)) problemas[e.id] = 'Dentro da venda de férias não pode tirar DRSO. Exclua a DRSO de ' + fmtBR(e.data) + ' antes de lançar a venda de férias.'; } return problemas;
  } finally {
    S = bak;
  }
}

/** Confere destino e valor da DRSO; preenche duração, adicional e valor só quando faltam (valor gravado nunca é recalculado). */
function srvValidarDRSOs_(estado, atual) { const antigos = {}; ((atual && atual.eventos) || []).forEach(function (x) { if (x && x.id) antigos[x.id] = x; });
  const bak = S;
  try {
    S = normalizar(estado);
    for (const e of S.eventos) {
      const ant = e.id ? antigos[e.id] : null; const limites = { obs: 1000, colega: 120, nome: 120, cidade: 120 }; for (const campo in limites) { if (e[campo] != null && String(e[campo]).length > limites[campo] && !(ant && ant[campo] === e[campo])) return 'O campo ' + campo + ' está longo demais (máximo ' + limites[campo] + ' caracteres).'; } if (e.valor != null && e.valor !== '' && Number.isFinite(Number(e.valor)) && Number(e.valor) > 100000 && !(ant && Number(ant.valor) === Number(e.valor))) return 'Valor acima do teto de R$ 100.000.'; if (e.tipo !== 'extra') continue;
      const bancoAntigo = e.destino === 'banco' && ant && ant.destino === 'banco' && ant.data === e.data && ant.turno === e.turno && String(ant.ini || '') === String(e.ini || '') && Number(ant.valor || 0) === Number(e.valor || 0); if (e.destino === 'banco' && !bancoAntigo) return 'DRSO novo ou editado é só em dinheiro; destino banco ficou só para lançamento antigo sem alteração.'; if (e.destino !== 'banco' && e.destino !== 'pagamento') return 'O destino da DRSO não é válido.';
      const t = mkTurno(e.data, e.turno, 'extra', e), calc = calcDRSO(t);
      e.dur = calc.horas;
      if (!Number.isFinite(Number(e.maj))) e.maj = calc.maj;
      // valor gravado (calculado na hora do lançamento ou digitado) não muda depois; só calcula se faltar, com o valor da hora do lançamento
      const vazio = e.valor === null || e.valor === undefined || e.valor === '';
      if (vazio && e.destino === 'pagamento') { const vh = Number(e.vh) || Number(S.valorHora) || 0; if (!vh) return 'Informe um valor válido para a DRSO paga.'; e.valor = Math.round(vh * (calc.norm + calc.maj * 1.3) * 100) / 100; }
      else if (!vazio && (!Number.isFinite(Number(e.valor)) || Number(e.valor) < 0)) return 'Informe um valor válido para a DRSO paga.';
    }
    return null;
  } finally {
    S = bak;
  }
}

/** Registra uma única vez o débito de folgas antigas do banco, antes de qualquer mudança de escala. */
function srvCongelarDebitosBanco_(estado) {
  if (!estado) return false;
  const bak = S;
  try {
    S = normalizar(estado);
    let mudou = false;
    S.eventos.forEach(function (e) {
      if (e.tipo !== 'dispensa' || e.motivo !== 'Folga do banco' || (Number.isFinite(Number(e.bancoHoras)) && Number(e.bancoHoras) > 0)) return;
      const t = turnosDoDia(e.data).find(function (x) { return x.cancelado === e || (x.cancelado && x.cancelado.id === e.id); });
      e.bancoHoras = t ? t.horas : 0;
      mudou = true;
    });
    return mudou;
  } finally {
    S = bak;
  }
}

/** Grava o estado. Devolve a mensagem para o usuário se passar de algum limite (nada é gravado), ou null. */
function srvGravarEstado_(novo, rev) {
  if (novo.eventos.length > MAX_EVENTOS) return 'Lançamentos demais. Exclua os mais antigos.';
  const blocos = [];
  let atual = [], tam = 2;
  novo.eventos.forEach(function (e) {
    const s = JSON.stringify(e);
    if (tam + s.length + 1 > TAM_BLOCO && atual.length) { blocos.push(atual); atual = []; tam = 2; }
    atual.push(e); tam += s.length + 1;
  });
  if (atual.length) blocos.push(atual);
  const cfg = { v: 1, modalidade: novo.modalidade || '', horarios: novo.horarios, ciclos: novo.ciclos, alertas: novo.alertas, valorHora: novo.valorHora, feriados: novo.feriados, ferAnos: novo.ferAnos, feriadosSem: novo.feriadosSem || [], rev: rev, nev: blocos.length };
  const cfgTxt = JSON.stringify(cfg);
  if (cfgTxt.length > TAM_BLOCO) return 'Configuração grande demais.';
  const props = srvProps_();
  const antigos = Object.keys(props.getProperties());
  const grava = { cfg: cfgTxt };
  blocos.forEach(function (b, i) { grava['ev' + i] = JSON.stringify(b); });
  // o Google limita as propriedades do usuário a ~500 KB no total; avisa antes de estourar
  const bytes = Utilities.newBlob(Object.keys(grava).map(function (k) { return k + grava[k]; }).join('')).getBytes().length;
  if (bytes > LIMITE_BYTES) return 'Espaço de armazenamento cheio. Exclua lançamentos antigos.';
  // cfg e blocos vão numa só gravação; cfg.nev faz a leitura ignorar blocos velhos se a limpeza abaixo falhar
  props.setProperties(grava, false);
  antigos.forEach(function (k) {
    if (/^ev\d+$/.test(k) && !(k in grava)) props.deleteProperty(k);
  });
  return null;
}

function srvExigirAcesso_() { if (!srvAcesso_()) throw new Error('Acesso restrito: não há permissão para usar o app.'); }

function api_carregar() { try { return api_carregarImpl_(); } catch (e) { Logger.log('ERRO api_carregar: ' + ((e && e.message) || e)); throw e; } } function api_carregarImpl_() {
  srvExigirAcesso_();
  const lock = LockService.getUserLock();
  try { lock.waitLock(60000); } catch (e) { throw new Error('Não foi possível obter a trava. Tente novamente.'); }
  try {
    const estado = srvLerEstado_();
    const congelou = !!estado && srvCongelarDebitosBanco_(estado);
    const corrigiu = !!estado && atualizarHorariosDoCicloAtivo(estado, srvHoje_());
    if (corrigiu || congelou) { const lim = srvGravarEstado_(estado, estado.rev || 0); if (lim) Logger.log('AVISO api_carregar: ajuste não gravado: ' + lim); }
    srvRegistrarUso_(estado, true);
    const s = srvProps_().getProperty('sync');
    return { email: srvEmail_(), url: (function () { try { return ScriptApp.getService().getUrl(); } catch (e) { return ''; } })(), estado: estado, sync: (function () { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } })(), admin: srvAdmin_(), sincronizarHorarios: corrigiu };
  } finally {
    lock.releaseLock();
  }
}

/** Garante no servidor que o novo estado não cria choque de horário que o anterior não tinha. */
function srvChoqueNovo_(anterior, novo) {
  const bak = S;
  try {
    S = anterior ? normalizar(anterior) : PADRAO();
    const antes = chavesChoque();
    S = novo;
    const nc = novosBloqueios(antes);
    return nc.length ? msgChoque(nc[0]) : null;
  } finally {
    S = bak;
  }
}

function api_salvar(estado, revBase) { try { return api_salvarImpl_(estado, revBase); } catch (e) { Logger.log('ERRO api_salvar: ' + ((e && e.message) || e)); throw e; } } function api_salvarImpl_(estado, revBase) {
  srvExigirAcesso_();
  const lock = LockService.getUserLock();
  try { lock.waitLock(60000); } catch (e) { throw new Error('Não foi possível obter a trava. Tente novamente.'); } // a sincronização da agenda pode segurar a trava por ~40s (lote de LOTE_OPS operações)
  try {
    const atual = srvLerEstado_();
    const revAtual = atual ? (atual.rev || 0) : 0;
    if ((revBase || 0) !== revAtual) return { conflito: true, estado: atual };
    const invalido = srvValidarEstado_(estado, atual);
    if (invalido) return { invalido: true, msg: invalido, estado: atual };
    const novo = normalizar(estado);
    const drsoInvalida = srvValidarDRSOs_(novo, atual);
    if (drsoInvalida) return { invalido: true, msg: drsoInvalida, estado: atual };
    const saldoNovo = srvSaldoBanco_(novo), saldoAntes = atual ? srvSaldoBanco_(atual) : 0;
    if (saldoNovo < -1e-9 && saldoNovo < saldoAntes - 1e-9) return { invalido: true, msg: 'Saldo insuficiente no banco de horas.', estado: atual };
    const probNovos = srvProblemasCancelamentos_(novo), probAntes = atual ? srvProblemasCancelamentos_(atual) : {};
    const prob = Object.keys(probNovos).filter(function (id) { return !probAntes[id]; })[0];
    if (prob) return { invalido: true, msg: probNovos[prob], estado: atual };
    srvCongelarDebitosBanco_(novo);
    atualizarHorariosDoCicloAtivo(novo, srvHoje_());
    const bloqueio = srvChoqueNovo_(atual, novo);
    if (bloqueio) return { choque: true, msg: bloqueio, estado: atual };
    const rev = revAtual + 1;
    const limite = srvGravarEstado_(novo, rev);
    if (limite) return { limite: true, msg: limite, estado: atual };
    srvRegistrarUso_(novo, false);
    return { ok: true, rev: rev };
  } finally {
    lock.releaseLock();
  }
}

/** Apaga tudo do usuário: configuração, lançamentos, a agenda "Plantão" e o gatilho diário. O app volta à configuração inicial. */
function api_apagarTudo() { try { return api_apagarTudoImpl_(); } catch (e) { Logger.log('ERRO api_apagarTudo: ' + ((e && e.message) || e)); throw e; } } function api_apagarTudoImpl_() {
  srvExigirAcesso_();
  const lock = LockService.getUserLock();
  lock.waitLock(60000); // pode estar esperando uma sincronização longa da agenda
  try {
    const props = srvProps_();
    const id = props.getProperty('cal');
    if (id) {
      try { Calendar.Calendars.remove(id); } catch (e) { if (!srvNaoAchou_(e)) throw e; }
    }
    srvRemoverGatilho_();
    props.deleteAllProperties();
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- agenda do Google ---------------- */

/*
 * A agenda usa o serviço avançado Calendar (API v3) com o escopo calendar.app.created:
 * o app só enxerga e altera as agendas que ele mesmo criou, nunca as outras agendas da pessoa.
 */

/** Cor de evento (colorId da API do Google Agenda) por tipo de serviço. */
const COR_EVENTO = { dia: '5', noite: '2', extra: '4', permuta: '9', operacao: '10', ferias_vendidas: '7', dispensa: '11', lts: '3' };

function srvNaoAchou_(e) { return /not ?found|404/i.test(String((e && e.message) || e)); }

/** Devolve o id da agenda "Plantão", criando de novo se ela não existir mais (apagada pela pessoa). */
function srvAgenda_() {
  const props = srvProps_();
  const id = props.getProperty('cal');
  if (id) {
    try { Calendar.Calendars.get(id); return id; } catch (e) { if (!srvNaoAchou_(e)) throw e; }
  }
  const cal = Calendar.Calendars.insert({
    summary: NOME_AGENDA,
    timeZone: Session.getScriptTimeZone(),
    description: 'Criada pelo app Escala de Plantão. Não edite os eventos à mão: o app reescreve esta agenda.'
  });
  props.setProperty('cal', cal.id);
  return cal.id;
}

function srvEspec_(t, tz) {
  const nomeT = t.tipo === 'dia' ? 'DIA' : (t.tipo === 'noite' ? 'NOITE' : '');
  let titulo, cor, desc;
  if (t.origem === 'escala') {
    titulo = t.modalidade === 'expediente' ? 'Expediente' : 'Plantão — ' + nomeT;
    cor = t.tipo === 'dia' ? COR_EVENTO.dia : COR_EVENTO.noite;
    desc = (t.modalidade === 'expediente' ? 'Expediente' : 'Serviço da escala') + ', das ' + t.ini + ' às ' + t.fim + '.';
  } else if (t.origem === 'operacao') { titulo = 'Operação ' + ((t.ev && t.ev.nome) || ''); cor = COR_EVENTO.operacao; desc = 'Serviço da operação' + ((t.ev && t.ev.nome) ? ' ' + t.ev.nome : '') + ((t.ev && t.ev.cidade) ? ' em ' + t.ev.cidade : '') + ', das ' + t.ini + ' às ' + t.fim + '.'; } else if (t.origem === 'ferias_vendidas') { titulo = 'Férias vendidas — serviço'; cor = COR_EVENTO.ferias_vendidas; desc = 'Serviço das férias vendidas, das ' + t.ini + ' às ' + t.fim + '.'; } else if (t.origem === 'extra') {
    titulo = 'DRSO — ' + String(t.horas).replace('.', ',') + 'h';
    cor = COR_EVENTO.extra;
    desc = 'DRSO, das ' + t.ini + ' às ' + t.fim + '.' + (t.ev && t.ev.obs ? ' ' + t.ev.obs : '');
  } else {
    titulo = 'Plantão (permuta com ' + (t.ev && t.ev.pessoa ? t.ev.pessoa : 'colega') + ')';
    cor = COR_EVENTO.permuta;
    desc = 'Serviço assumido em permuta, das ' + t.ini + ' às ' + t.fim + '.' + (t.ev && t.ev.obs ? ' ' + t.ev.obs : '');
  }
  const alertas = t.tipo === 'custom' ? [120] : ((S.alertas && S.alertas[t.tipo]) || []).filter(function (m) { return m > 0; });
  const inicio = t.data + 'T' + t.ini + ':00', fim = t.dataFim + 'T' + t.fim + ':00';
  const legado = t.data + '|' + t.ini + '|' + t.fim + '|' + t.origem; const key = (t.ev && t.ev.id) ? legado + '|' + t.ev.id : legado;
  const sig = JSON.stringify([titulo, inicio, fim, desc, alertas, cor]);
  // a marca (k, sig) vai junto na mesma chamada: não sobra evento do app sem marca se algo falhar
  const recurso = {
    summary: titulo, description: desc, colorId: cor,
    start: { dateTime: inicio, timeZone: tz }, end: { dateTime: fim, timeZone: tz },
    reminders: { useDefault: false, overrides: alertas.map(function (m) { return { method: 'popup', minutes: m }; }) },
    extendedProperties: { private: { k: key, sig: sig } }
  };
  if (t.origem === 'operacao' && t.ev && t.ev.cidade) recurso.location = t.ev.cidade; return { key: key, legado: legado, sig: sig, recurso: recurso };
}

// Atestado/dispensa vira evento de dia inteiro na agenda Plantão, em dia de serviço
// ou de folga; 'Folga do banco' é folga comum e não entra. A chave leva o id do
// lançamento: editar data/motivo atualiza o mesmo evento, excluir o lançamento
// remove o evento e repetir a sincronização não duplica.
function srvEspecLTS_(ev, data) {
  const titulo = 'LTS — Licença para Tratamento de Saúde';
  const desc = titulo + ' (' + fmtBR(ev.data) + ' a ' + fmtBR(ev.fim || ev.data) + ').' + (ev.obs ? ' ' + ev.obs : '');
  const key = 'lts|' + ev.id + '|' + data;
  const sig = JSON.stringify([titulo, data, desc]);
  const recurso = {
    summary: titulo, description: desc, colorId: COR_EVENTO.lts,
    start: { date: data }, end: { date: addDias(data, 1) },
    reminders: { useDefault: false },
    extendedProperties: { private: { k: key, sig: sig } }
  };
  return { key: key, sig: sig, recurso: recurso };}
  function srvEspecDispensa_(ev) {
  const motivo = String(ev.motivo || '');
  const titulo = motivo === 'Atestado médico' ? 'Atestado médico' : 'Dispensa';
  const desc = motivo && motivo !== titulo ? titulo + ' (' + motivo + ').' : titulo + '.';
  const key = 'dispensa|' + ev.id;
  const sig = JSON.stringify([titulo, ev.data, desc]);
  const recurso = {
    summary: titulo, description: desc, colorId: COR_EVENTO.dispensa,
    start: { date: ev.data }, end: { date: addDias(ev.data, 1) },
    reminders: { useDefault: false },
    extendedProperties: { private: { k: key, sig: sig } }
  };
  return { key: key, sig: sig, recurso: recurso };}
  
  function srvLimite_(e) {
  return /muitas agendas|muitos eventos|too many calendars|too many events|rate ?limit|usage limits|quota/i.test(String((e && e.message) || e));
}

function srvConfigurado_(estado) { return !!(estado && estado.ciclos && estado.ciclos.length); }

function srvRemoverGatilho_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizarDiario') ScriptApp.deleteTrigger(t); });
}

function srvGarantirGatilho_() {
  const ja = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'sincronizarDiario'; });
  if (!ja) ScriptApp.newTrigger('sincronizarDiario').timeBased().everyDays(1).atHour(3).create();
}

/**
 * Deixa a agenda "Plantão" igual ao que o app calcula para os próximos HORIZONTE_DIAS dias.
 * Cria o que falta, remove o que sobrou e atualiza o que mudou. Só mexe em eventos criados por ele.
 */
function srvSincronizar_() {
  const estado = srvLerEstado_();
  if (!srvConfigurado_(estado)) throw new Error('Escala ainda não configurada.');
  if (srvCongelarDebitosBanco_(estado)) { const lim = srvGravarEstado_(estado, estado.rev || 0); if (lim) Logger.log('AVISO sincronizar: ajuste não gravado: ' + lim); }
  S = normalizar(estado);
  const calId = srvAgenda_();
  const tz = Session.getScriptTimeZone();
  const hojeStr = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  atualizarHorariosDoCicloAtivo(S, hojeStr);
  const ateStr = addDias(hojeStr, HORIZONTE_DIAS);
  const desej = {};
  for (let n = dnum(hojeStr); n <= dnum(ateStr); n++) {
    turnosDoDia(fromNum(n)).forEach(function (t) {
      if (t.cancelado) return;
      const sp = srvEspec_(t, tz);
      if (!desej[sp.key]) desej[sp.key] = sp;
    });
  }
  // Atestado/dispensa dentro da janela entra no conjunto desejado, inclusive os já
  // lançados antes desta versão (backfill na próxima sincronização, sem duplicar).
  S.eventos.forEach(function (ev) {
    if (ev.tipo !== 'dispensa' || ev.motivo === 'Folga do banco') return;
    if (ev.data < hojeStr || ev.data > ateStr) return;
    const sp = srvEspecDispensa_(ev);
    if (!desej[sp.key]) desej[sp.key] = sp;
  });
  S.eventos.forEach(function(ev){ if(!ehLTS(ev))return; for(let d=ev.data;d<=(ev.fim||ev.data);d=addDias(d,1)){ if(d<hojeStr||d>ateStr)continue; const sp=srvEspecLTS_(ev,d); if(!desej[sp.key])desej[sp.key]=sp; } });
  const ini = Utilities.parseDate(hojeStr + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
  const fimJanela = Utilities.parseDate(addDias(ateStr, 1) + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
  let criados = 0, removidos = 0, atualizados = 0, ops = 0, pendente = 0, limite = false; const desejLegado = {}; Object.keys(desej).forEach(function (k) { const sp = desej[k]; if (sp.legado && sp.legado !== sp.key && !desejLegado[sp.legado]) desejLegado[sp.legado] = sp; });
  const vistos = {};
  // executa uma operação na agenda respeitando o lote e o limite de ritmo do Google
  function tentar(fn) {
    if (limite || ops >= LOTE_OPS) { pendente++; return false; }
    try {
      fn();
      ops++;
      Utilities.sleep(PAUSA_OP_MS);
      return true;
    } catch (e) {
      if (!srvLimite_(e)) throw e;
      limite = true; pendente++;
      return false;
    }
  }
  let existentes = [], pagina;
  do {
    const r = Calendar.Events.list(calId, { timeMin: ini.toISOString(), timeMax: fimJanela.toISOString(), singleEvents: true, maxResults: 2500, pageToken: pagina });
    existentes = existentes.concat(r.items || []);
    pagina = r.nextPageToken;
  } while (pagina);
  existentes.forEach(function (ev) {
    if (ev.start.date ? ev.start.date < hojeStr : new Date(ev.start.dateTime).getTime() < ini.getTime()) return;
    // versões antigas (CalendarApp.setTag) gravavam a marca em "shared"; as novas, em "private"
    const ep = ev.extendedProperties || {};
    const marca = Object.assign({}, ep.shared, ep.private);
    if (!marca.k) return; // evento posto à mão na agenda Plantão: não é do app, fica
    const sp = desej[marca.k] || desejLegado[marca.k];
    if (!sp || vistos[sp.key]) {
      if (tentar(function () { Calendar.Events.remove(calId, ev.id); })) removidos++;
      return;
    }
    vistos[sp.key] = true;
    if (marca.k !== sp.key || marca.sig !== sp.sig) {
      if (tentar(function () { Calendar.Events.update(sp.recurso, calId, ev.id); })) atualizados++;
    }
  });
  Object.keys(desej).forEach(function (k) {
    if (vistos[k]) return;
    if (tentar(function () { Calendar.Events.insert(desej[k].recurso, calId); })) criados++;
  });
  srvGarantirGatilho_();
  const info = { ate: ateStr, quando: Utilities.formatDate(new Date(), tz, 'dd/MM HH:mm'), criados: criados, removidos: removidos, atualizados: atualizados, pendente: pendente, limite: limite };
  srvProps_().setProperty('sync', JSON.stringify(info));
  return info;
}

function api_sincronizar() { try { return api_sincronizarImpl_(); } catch (e) { Logger.log('ERRO api_sincronizar: ' + ((e && e.message) || e)); throw e; } } function api_sincronizarImpl_() {
  srvExigirAcesso_();
  const lock = LockService.getUserLock();
  try { lock.waitLock(30000); } catch (e) { throw new Error('Não foi possível obter a trava. Tente novamente.'); }
  try {
    return srvSincronizar_();
  } finally {
    lock.releaseLock();
  }
}

/** Roda todo dia de madrugada (gatilho criado no primeiro uso) para manter a janela de 60 dias. */
function sincronizarDiario() {
  const t0 = Date.now();
  try {
    // sem escala configurada (dados apagados) não há o que manter: remove o próprio gatilho em vez de falhar todo dia
    if (!srvConfigurado_(srvLerEstado_())) { srvRemoverGatilho_(); return; }
    let r;
    do {
      const lock = LockService.getUserLock();
      try { lock.waitLock(30000); } catch (e) { throw new Error('Não foi possível obter a trava. Tente novamente.'); }
      try { r = srvSincronizar_(); } finally { try { lock.releaseLock(); } catch (x) {} }
      if (r.pendente > 0) Utilities.sleep(r.limite ? 60000 : 2000);
    } while (r.pendente > 0 && Date.now() - t0 < 240000);
  } catch (e) {
    srvProps_().setProperty('sync', JSON.stringify({ erro: String((e && e.message) || e), quando: new Date().toISOString() }));
  }
}
