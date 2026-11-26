import Notch from '../core/Notch';
import { MODULOS } from '../core/modulos';
import { dataLocalISO } from '../modules/foco/lib/data';

const nada = () => {};

// ?cena=fechada | casa | foco
const cena = new URLSearchParams(location.search).get('cena') ?? 'fechada';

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

export default function Demo() {
  const janela = { expandida: cena !== 'fechada', modulo: cena === 'casa' ? 'casa' : 'foco' };
  return <Notch modulos={MODULOS} estados={{ foco, casa }} janela={janela} />;
}
