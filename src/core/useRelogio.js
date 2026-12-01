import { useEffect, useState } from 'react';

const formato = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

// "21:40", atualizado na virada de cada minuto (um timer por minuto, não por segundo)
export function useRelogio() {
  const [agora, setAgora] = useState(() => formato.format(new Date()));
  useEffect(() => {
    let timer = 0;
    const agendar = () => {
      const d = new Date();
      timer = setTimeout(() => {
        setAgora(formato.format(new Date()));
        agendar();
      }, 60000 - d.getSeconds() * 1000 - d.getMilliseconds() + 50);
    };
    agendar();
    return () => clearTimeout(timer);
  }, []);
  return agora;
}
