import { useEffect } from 'react';
import Notch from '../core/Notch';
import { mostrarAviso } from '../core/avisos';
import { IconeAr, IconeVolume } from '../core/icones';
import { MODULOS } from '../core/modulos';
import { dataLocalISO } from '../modules/foco/lib/data';

const nada = () => {};

// ?cena=fechada-vazia | fechada | fechada-musica | fechada-ambos | fechada-pausado | casa | foco | musica | sistema
const params = new URLSearchParams(location.search);
const cena = params.get('cena') ?? 'fechada';
// ?aviso=volume | casa: um aviso rápido na ilha (fica até a captura)
const AVISOS = {
  volume: { chave: 'volume', icone: IconeVolume, texto: '62%', valor: 0.62, duracao: 60000 },
  casa: { chave: 'casa', icone: IconeAr, texto: 'Ar-condicionado em 20°', duracao: 60000 },
};

function daquiA(dias) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return dataLocalISO(d);
}

const pomodoro = {
  modo: 'foco',
  rodando: true,
  segundos: 14 * 60 + 47,
  restante: 14 * 60 + 47,
  progresso: 0.41,
  ciclos: 2,
  config: { focoMin: 25, pausaMin: 5, pausaLongaMin: 15, ciclosParaLonga: 4, avancoAutomatico: true },
  iniciar: nada,
  pausar: nada,
  alternar: nada,
  reiniciar: nada,
  alterarConfig: nada,
  alternarAvancoAutomatico: nada,
};

const foco = {
  session: { user: { id: 'demo' } },
  pronto: true,
  pomodoro,
  hoje: {
    carregando: false,
    perfil: { nome: 'Ana', data_prova: daquiA(87) },
    materiasHoje: [
      { id: 1, nome: 'Direito Constitucional' },
      { id: 2, nome: 'Português' },
      { id: 3, nome: 'Raciocínio Lógico' },
    ],
    concluidas: { 1: true },
    ultimoAssunto: { 1: 'Controle de constitucionalidade', 2: 'Crase' },
    anotacoesPendentes: [{}, {}, {}],
    carregar: nada,
    marcarEstudada: nada,
    desmarcar: nada,
  },
};

const ar = ['ligar', 'desligar', 'temp_menos', 'temp_mais', 'frio', 'quente', 'auto', 'ventilar'].map((id) => ({ id, rotulo: id }));
const ventos = [
  { id: 'vento_auto', rotulo: 'Vento auto' },
  { id: 'vento_baixo', rotulo: 'Vento baixo' },
  { id: 'vento_medio', rotulo: 'Vento médio' },
  { id: 'vento_alto', rotulo: 'Vento alto' },
];
const teclas = ['Volume+', 'Up', 'Mute', 'Left', 'Home', 'Right', 'Volume-', 'Down', 'Back'].map((id) => ({ id, rotulo: id }));

const casa = {
  status: { estado: 'online' },
  online: true,
  pendentes: {},
  errosAparelho: {},
  alternar: nada,
  comando: nada,
  reconectar: nada,
  atualizar: nada,
  dispositivos: [
    { id: 'a', nome: 'Luz da mesa', tipo: 'light', conexao: 'local', liga_desliga: true, ligado: true, online: true, comandos: [] },
    { id: 'b', nome: 'Ventilador', tipo: 'switch', conexao: 'local', liga_desliga: true, ligado: false, online: true, comandos: [] },
    {
      id: 'c',
      nome: 'Ar-condicionado',
      tipo: 'cloud_ac',
      conexao: 'nuvem',
      liga_desliga: true,
      ligado: true,
      online: true,
      temperatura: 23,
      modo: 'frio',
      vento: 'vento_baixo',
      comandos: [...ar, ...ventos],
    },
    {
      id: 'd',
      nome: 'Projetor',
      tipo: 'ir_remote',
      conexao: 'nuvem',
      liga_desliga: false,
      online: true,
      comandos: [{ id: 'PowerOn', rotulo: 'Liga/desliga' }, ...teclas],
    },
  ],
};

// capa fictícia desenhada aqui mesmo (sem imagem de terceiros)
const CAPA = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#2b4a6b"/><stop offset="1" stop-color="#0d1822"/></linearGradient></defs>' +
    '<rect width="120" height="120" fill="url(#g)"/><circle cx="84" cy="38" r="16" fill="#9bcbff" opacity=".85"/>' +
    '<path d="M0 92 C30 70 50 104 80 84 S110 74 120 80 V120 H0Z" fill="#163049"/></svg>',
)}`;

// cores fictícias para a letra dos ícones (as capturas não usam ícones reais de terceiros)
const icone = (cor) => ({ img: null, cor });

const musica = {
  situacao: { configurado: true, conectado: true },
  conectado: true,
  estado: {
    tocando: true,
    dispositivo: 'Este PC',
    lidoEm: Date.now(),
    item: { titulo: 'Maré Mansa ao Entardecer', artista: 'Trio Fictício', capa: CAPA, duracaoMs: 214000, progressoMs: 83000 },
  },
  corCapa: [74, 128, 180],
  aSeguir: { titulo: 'Vento Norte', artista: 'Trio Fictício' },
  recarregarSituacao: nada,
  recemPausado: false,
  volume: { nivel: 62, mudo: false },
  erroVolume: null,
  erro: null,
  ocupado: null,
  tocar: nada,
  continuar: nada,
  pausar: nada,
  proxima: nada,
  anterior: nada,
  posicao: nada,
  mudarVolume: nada,
  salvarClientId: nada,
  conectar: nada,
  desconectar: nada,
};

const sistema = {
  lista: {
    sites: [
      { id: 'youtube', nome: 'YouTube' },
      { id: 'netflix', nome: 'Netflix' },
      { id: 'gmail', nome: 'Gmail' },
      { id: 'agenda', nome: 'Google Agenda' },
      { id: 'focoaprova', nome: 'FocoAprova' },
      { id: 'github', nome: 'GitHub' },
    ],
    apps: [
      { id: 'vscode', nome: 'VS Code' },
      { id: 'whatsapp', nome: 'WhatsApp' },
      { id: 'spotify', nome: 'Spotify' },
      { id: 'explorador', nome: 'Explorador de Arquivos' },
      { id: 'calculadora', nome: 'Calculadora' },
    ],
    erros: [],
  },
  icones: {
    site: {
      youtube: icone('#c4302b'),
      netflix: icone('#b1060f'),
      gmail: icone('#c5221f'),
      agenda: icone('#1a73e8'),
      focoaprova: icone('#2b4a6b'),
      github: icone('#3d444d'),
    },
    app: {
      vscode: icone('#0065a9'),
      whatsapp: icone('#1da851'),
      spotify: icone('#1aa34a'),
      explorador: icone('#c99a2e'),
      calculadora: icone('#0067c0'),
    },
  },
  volume: { nivel: 40, mudo: false },
  erroVolume: null,
  aviso: null,
  ocupado: null,
  abrirSite: nada,
  abrirApp: nada,
  pesquisar: nada,
  bloquear: nada,
  print: nada,
  editarLista: nada,
  mudarVolume: nada,
  tentarVolume: nada,
};

// aba Início (tarefas e clima fictícios)
const dia = (n) => {
  const x = new Date();
  x.setDate(x.getDate() + n);
  return dataLocalISO(x);
};
const tarefas = [
  { id: 't1', titulo: 'Resultado do processo seletivo', descricao: 'Conferir no site da banca', prioridade: 1, data: dia(0), hora: '12:00', atrasada: false, recorrente: false, projeto: 'Inbox', secao: null },
  { id: 't2', titulo: 'Pagar a conta de luz', descricao: null, prioridade: 4, data: dia(-1), hora: null, atrasada: true, recorrente: false, projeto: 'Meu dia', secao: 'Prioridade' },
  { id: 't3', titulo: 'Checar o andamento do pedido', descricao: null, prioridade: 3, data: dia(0), hora: '09:00', atrasada: false, recorrente: false, projeto: 'Meu dia', secao: 'Prioridade' },
  { id: 't4', titulo: 'Estudar', descricao: null, prioridade: 1, data: dia(0), hora: '09:00', atrasada: false, recorrente: true, projeto: 'Estudos', secao: null },
  { id: 't5', titulo: 'Consulta no dentista', descricao: 'Chegar 15 min antes', prioridade: 2, data: dia(0), hora: '14:00', atrasada: false, recorrente: false, projeto: 'Saúde', secao: null },
  { id: 't6', titulo: 'Comprar pão e café', descricao: null, prioridade: 1, data: dia(0), hora: null, atrasada: false, recorrente: false, projeto: 'Meu dia', secao: 'Se der tempo' },
];
const inicio = {
  situacao: { conectado: true },
  conectado: true,
  tarefas,
  pendentes: tarefas.filter((t) => t.id !== 't6'),
  proxima: tarefas[1],
  concluidas: { t6: true },
  erro: null,
  concluir: nada,
  desfazer: nada,
  adicionar: nada,
  abrirTodoist: nada,
  recarregar: nada,
  cidade: 'Recife',
  clima: {
    cidade: 'Recife, Pernambuco',
    agora: { temperatura: 29, sensacao: 32, condicao: 'parcialmente nublado' },
    hoje: { minima: 24, maxima: 31, chance_chuva_pct: 20 },
  },
  erroClima: null,
  abrirConfiguracoes: nada,
};

// pílula fechada: fechada (só timer) | fechada-musica | fechada-ambos | fechada-pausado
const FECHADAS = {
  'fechada-vazia': { foco: { ...foco, session: null }, musica: { ...musica, conectado: false } },
  fechada: { foco, musica: { ...musica, conectado: false } },
  'fechada-musica': { foco: { ...foco, session: null }, musica },
  'fechada-ambos': { foco, musica },
  'fechada-pausado': {
    foco: { ...foco, session: null },
    musica: { ...musica, estado: { ...musica.estado, tocando: false }, recemPausado: true },
  },
};

export default function Demo() {
  useEffect(() => {
    const a = AVISOS[params.get('aviso')];
    if (a) setTimeout(() => mostrarAviso(a), 300);
  }, []);
  const fechada = FECHADAS[cena];
  const janela = { expandida: !fechada, modulo: fechada ? 'foco' : cena };
  const estados = { inicio, foco, casa, musica, sistema, ...fechada };
  return <Notch modulos={MODULOS} estados={estados} janela={janela} />;
}
