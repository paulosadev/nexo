import { useCallback, useEffect, useMemo, useState } from 'react';

// "Sua Biblioteca" do Spotify. A lista vem do cache na hora (disco, no processo
// principal) e é atualizada em segundo plano a cada vez que a biblioteca abre.
// As capas ficam no cache HTTP do próprio Chromium.
const ponte = () => window.nexo?.musica;

export const FILTROS = [
  { id: 'playlist', rotulo: 'Playlists', tipos: ['curtidas', 'episodios', 'playlist'] },
  { id: 'album', rotulo: 'Álbuns', tipos: ['album'] },
  { id: 'artista', rotulo: 'Artistas', tipos: ['artista'] },
  { id: 'podcast', rotulo: 'Podcasts', tipos: ['podcast', 'episodios'] },
];

const normalizar = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export function useBiblioteca(ativa) {
  const [dados, setDados] = useState(null); // { itens, usuario, lidoEm }
  const [erro, setErro] = useState(null);
  const [atualizando, setAtualizando] = useState(false);
  const [filtro, setFiltro] = useState(null);
  const [ordem, setOrdem] = useState('recentes'); // recentes | alfabetica
  const [busca, setBusca] = useState('');

  useEffect(() => {
    if (!ativa) return undefined;
    setAtualizando(true);
    ponte()
      ?.biblioteca()
      .then((r) => {
        if (r.ok) setDados(r.dados);
        else setErro(r.erro);
        if (!r.doCache) setAtualizando(false);
      });
    return ponte()?.aoMudarBiblioteca((r) => {
      setAtualizando(false);
      if (r.ok) {
        setDados(r.dados);
        setErro(null);
      } else setErro(r.erro);
    });
  }, [ativa]);

  const itens = useMemo(() => {
    let l = dados?.itens ?? [];
    if (filtro) {
      const tipos = FILTROS.find((f) => f.id === filtro).tipos;
      l = l.filter((i) => tipos.includes(i.tipo));
    }
    const t = normalizar(busca.trim());
    if (t) l = l.filter((i) => normalizar(i.nome).includes(t) || normalizar(i.subtitulo).includes(t));
    const fixos = l.filter((i) => i.fixo);
    const resto = l.filter((i) => !i.fixo);
    resto.sort(ordem === 'alfabetica' ? (a, b) => a.nome.localeCompare(b.nome, 'pt-BR') : (a, b) => b.em - a.em);
    return [...fixos, ...resto];
  }, [dados, filtro, busca, ordem]);

  const tocar = useCallback((item, aPartirDe = null, faixas = null) => {
    return ponte()?.tocarItem({ tipo: item.tipo, uri: item.uri, aPartirDe, faixas: faixas?.map((f) => f.uri) });
  }, []);

  return { dados, itens, erro, atualizando, filtro, setFiltro, ordem, setOrdem, busca, setBusca, tocar };
}

// faixas de um item aberto
export function useItem(item) {
  const [faixas, setFaixas] = useState(null);
  const [restrito, setRestrito] = useState(false);
  const [erro, setErro] = useState(null);
  useEffect(() => {
    if (!item) return;
    setFaixas(null);
    setRestrito(false);
    setErro(null);
    ponte()
      ?.abrirItem(item.tipo, item.id)
      .then((r) => {
        if (!r.ok) return setErro(r.erro);
        setFaixas(r.dados.faixas);
        setRestrito(!!r.dados.restrito);
      });
  }, [item]);
  return { faixas, restrito, erro };
}
