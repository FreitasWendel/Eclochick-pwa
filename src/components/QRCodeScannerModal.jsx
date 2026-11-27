import { useEffect, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import { Camera, X } from 'lucide-react';

export default function QRCodeScannerModal({ onClose, onScan }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const onScanRef = useRef(onScan);
  const [erro, setErro] = useState('');
  const [isIniciando, setIsIniciando] = useState(true);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let cancelado = false;
    const leitor = new BrowserQRCodeReader();

    const iniciarCamera = async () => {
      try {
        const controls = await leitor.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: 'environment' } } },
          videoRef.current,
          (resultado, erroLeitura, scannerControls) => {
            if (resultado && !cancelado) {
              cancelado = true;
              scannerControls.stop();
              onScanRef.current(resultado.getText());
              return;
            }

            if (
              erroLeitura
              && !['NotFoundException', 'ChecksumException', 'FormatException'].includes(erroLeitura.name)
            ) {
              setErro('Não foi possível ler o QR Code. Ajuste a posição e tente novamente.');
            }
          }
        );

        if (cancelado) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        setIsIniciando(false);
      } catch (error) {
        if (!cancelado) {
          console.error('Erro ao iniciar leitor de QR Code:', error);
          setErro('Não foi possível acessar a câmera. Permita o acesso nas configurações do navegador.');
          setIsIniciando(false);
        }
      }
    };

    void iniciarCamera();

    return () => {
      cancelado = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
    >
      <section className="w-full max-w-md rounded-3xl border border-eclo-border bg-eclo-card p-5 text-eclo-graphite-dark shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Camera size={21} className="text-eclo-primary" />
            <h2 id="qr-scanner-title" className="text-lg font-bold">Ler QR Code</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 hover:bg-eclo-primary-soft"
            aria-label="Fechar leitor de QR Code"
          >
            <X size={20} />
          </button>
        </div>

        <div className="overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} className="aspect-video w-full object-cover" muted playsInline />
        </div>

        <p className="mt-4 text-center text-sm text-eclo-graphite">
          {isIniciando ? 'Iniciando câmera...' : 'Aponte a câmera para o QR Code da chocadeira.'}
        </p>
        {erro && <p role="alert" className="mt-3 text-center text-sm text-eclo-danger">{erro}</p>}
      </section>
    </div>
  );
}
