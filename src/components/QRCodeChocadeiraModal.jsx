import { useRef } from 'react';
import { Download, QrCode, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import toast from 'react-hot-toast';

export default function QRCodeChocadeiraModal({ isOpen, onClose, chocadeiraId }) {
  const qrRef = useRef(null);

  if (!isOpen) return null;

  const qrUrl = `${window.location.origin}/?id=${encodeURIComponent(chocadeiraId)}`;

  const baixarEtiqueta = () => {
    const qrCanvas = qrRef.current;
    if (!qrCanvas) {
      toast.error('Não foi possível gerar a imagem do QR Code.');
      return;
    }

    const padding = 24;
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = qrCanvas.width + padding * 2;
    labelCanvas.height = qrCanvas.height + 112;
    const context = labelCanvas.getContext('2d');
    if (!context) {
      toast.error('Não foi possível preparar a etiqueta PNG.');
      return;
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, labelCanvas.width, labelCanvas.height);
    context.drawImage(qrCanvas, padding, padding);
    context.fillStyle = '#1f2937';
    context.font = 'bold 24px Arial, sans-serif';
    context.textAlign = 'center';
    context.fillText(
      chocadeiraId,
      labelCanvas.width / 2,
      qrCanvas.height + 82,
      labelCanvas.width - padding * 2
    );

    const link = document.createElement('a');
    link.download = `eclochick-${chocadeiraId}-qr.png`;
    link.href = labelCanvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-chocadeira-title"
        className="relative w-full max-w-sm rounded-3xl border border-eclo-border bg-eclo-card p-6 text-center text-eclo-graphite-dark shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar QR Code"
          className="absolute right-4 top-4 rounded-full p-2 text-eclo-graphite hover:bg-eclo-primary-soft"
        >
          <X size={20} />
        </button>

        <div className="mb-3 flex justify-center text-eclo-primary">
          <QrCode size={30} />
        </div>
        <h2 id="qr-chocadeira-title" className="mb-5 text-xl font-bold">
          QR Code da Chocadeira
        </h2>
        <div className="mx-auto inline-flex rounded-2xl bg-white p-3 shadow-sm">
          <QRCodeCanvas ref={qrRef} value={qrUrl} size={240} level="M" includeMargin />
        </div>
        <p className="mt-4 break-all text-lg font-bold tracking-wide">{chocadeiraId}</p>
        <p className="mt-1 break-all text-xs text-eclo-graphite">{qrUrl}</p>
        <button
          type="button"
          onClick={baixarEtiqueta}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-eclo-primary px-4 py-3 font-bold text-eclo-graphite-dark transition-colors hover:bg-eclo-primary-hover"
        >
          <Download size={18} />
          Baixar Etiqueta PNG
        </button>
      </section>
    </div>
  );
}
