import { useState } from 'react';
import { X, PlayCircle, Egg, Scale } from 'lucide-react';
import { ESPECIES_CONFIG } from '../utils/config';

export default function ModalIniciarCiclo({ isOpen, onClose, onConfirm }) {
  const [quantidadeOvos, setQuantidadeOvos] = useState('');
  const [especie, setEspecie] = useState('galinha');
  const [pesoInicialBandeja, setPesoInicialBandeja] = useState('');
  const [erro, setErro] = useState('');

  if (!isOpen) return null;

  const especieConfig = ESPECIES_CONFIG[especie] || ESPECIES_CONFIG.galinha;

  const limpar = () => {
    setQuantidadeOvos('');
    setEspecie('galinha');
    setPesoInicialBandeja('');
    setErro('');
  };

  const handleConfirmar = () => {
    const qtd = Number(quantidadeOvos);
    if (!quantidadeOvos || isNaN(qtd) || qtd <= 0) {
      setErro('Informe uma quantidade válida de ovos (maior que zero).');
      return;
    }

    const peso = String(pesoInicialBandeja).trim();
    let pesoInicial = null;
    if (peso !== '') {
      const pesoNum = Number(peso.replace(',', '.'));
      if (!Number.isFinite(pesoNum) || pesoNum <= 0) {
        setErro('Peso inicial inválido. Deixe em branco ou informe um número maior que zero.');
        return;
      }
      pesoInicial = pesoNum;
    }

    setErro('');
    onConfirm({
      quantidadeOvos: qtd,
      especie,
      pesoInicialBandeja: pesoInicial,
    });
    limpar();
  };

  const handleClose = () => {
    limpar();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-eclo-card rounded-3xl p-6 w-full max-w-md shadow-2xl relative animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto border border-eclo-border">
        <button
          onClick={handleClose}
          className="absolute top-4 right-4 text-eclo-graphite hover:text-eclo-graphite-dark"
          aria-label="Fechar"
        >
          <X size={24} />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="bg-eclo-primary-soft p-3 rounded-full mb-4">
            <PlayCircle size={32} className="text-eclo-primary" />
          </div>

          <h2 className="text-xl font-bold text-eclo-graphite-dark mb-4">Iniciar Novo Ciclo</h2>

          <div className="w-full text-left mb-4">
            <p className="block text-sm font-semibold text-eclo-graphite-dark mb-2">Escolha a espécie</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.entries(ESPECIES_CONFIG).map(([key, cfg]) => {
                const selecionada = especie === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEspecie(key)}
                    aria-pressed={selecionada}
                    className={`p-3 rounded-xl border-2 text-sm font-medium transition-all text-left ${
                      selecionada
                        ? 'border-eclo-primary bg-eclo-primary-soft text-eclo-graphite-dark shadow-sm'
                        : 'border-eclo-border bg-eclo-card text-eclo-graphite hover:border-eclo-primary hover:bg-eclo-primary-soft/40'
                    }`}
                  >
                    {cfg.nome}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="w-full bg-eclo-primary-soft border border-eclo-primary/30 rounded-2xl p-3 mb-4 text-left text-xs text-eclo-graphite">
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              <div><span className="text-eclo-graphite">Total:</span> <strong className="text-eclo-graphite-dark">{especieConfig.diasTotais} dias</strong></div>
              <div><span className="text-eclo-graphite">Viragem até:</span> <strong className="text-eclo-graphite-dark">dia {especieConfig.diaTransferencia - 1}</strong></div>
              <div><span className="text-eclo-graphite">Incubação:</span> <strong className="text-eclo-graphite-dark">{especieConfig.incubacao.tempIdeal.toFixed(1)}°C / {especieConfig.incubacao.umidIdeal}%</strong></div>
              <div><span className="text-eclo-graphite">Eclosão:</span> <strong className="text-eclo-graphite-dark">{especieConfig.eclosao.tempIdeal.toFixed(1)}°C / {especieConfig.eclosao.umidIdeal}%</strong></div>
            </div>
          </div>

          <div className="relative w-full mb-3">
            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-eclo-graphite">
              <Egg size={22} />
            </div>
            <input
              type="number"
              value={quantidadeOvos}
              onChange={(e) => setQuantidadeOvos(e.target.value)}
              placeholder="Quantidade de ovos"
              className="w-full text-center text-lg font-bold p-3 pl-12 border-2 border-eclo-border rounded-xl focus:border-eclo-primary focus:outline-none text-eclo-graphite-dark"
              min="1"
              autoFocus
            />
          </div>

          <div className="relative w-full mb-2">
            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-eclo-graphite">
              <Scale size={22} />
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={pesoInicialBandeja}
              onChange={(e) => setPesoInicialBandeja(e.target.value)}
              placeholder="Peso inicial da bandeja (g) - opcional"
              className="w-full text-center text-sm font-medium p-3 pl-12 border-2 border-eclo-border rounded-xl focus:border-eclo-primary focus:outline-none text-eclo-graphite-dark"
            />
          </div>

          {erro && <p className="text-eclo-danger text-xs mb-3">{erro}</p>}

          <button
            onClick={handleConfirmar}
            className="w-full mt-2 bg-eclo-primary text-eclo-graphite-dark py-3 rounded-xl font-bold hover:bg-eclo-primary-hover transition-colors flex items-center justify-center gap-2"
          >
            <PlayCircle size={20} />
            Iniciar Ciclo
          </button>
        </div>
      </div>
    </div>
  );
}
