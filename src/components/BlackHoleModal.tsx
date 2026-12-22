import { X } from 'lucide-react';
import { useEffect } from 'react';

interface BlackHoleModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
}

export function BlackHoleModal({ open, title, onClose }: BlackHoleModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const embeddedSimHtml = (window as unknown as { __BH_SIM_HTML__?: string }).__BH_SIM_HTML__;

  return (
    <div className="sim-modal" role="dialog" aria-modal="true" aria-label="شبیه‌ساز سه‌بعدی سیاهچاله">
      <div className="sim-modal-bar">
        <span style={{ fontSize: 13.5, fontWeight: 700 }}>
          {title ? `شبیه‌ساز سه‌بعدی — ${title}` : 'شبیه‌ساز سه‌بعدی زنده سیاهچاله (WebGL)'}
        </span>
        <button className="ghost-btn" onClick={onClose}>
          <X size={16} />
          <span>بستن</span>
        </button>
      </div>
      {embeddedSimHtml ? (
        <iframe
          className="sim-iframe"
          srcDoc={embeddedSimHtml}
          title="کاوشگر سه‌بعدی منظومه گارگانتوآ"
        />
      ) : (
        <iframe
          className="sim-iframe"
          src="/blackhole-sim.html"
          title="کاوشگر سه‌بعدی منظومه گارگانتوآ"
        />
      )}
    </div>
  );
}
