import { useState, useRef, useEffect } from 'react';

export default function BeforeAfterPreview({ before, after }) {
  const [pos, setPos] = useState(50);
  const containerRef = useRef(null);
  const dragging = useRef(false);

  const updatePos = (clientX) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setPos(pct);
  };

  useEffect(() => {
    const onMove = (e) => { if (dragging.current) updatePos(e.touches?.[0]?.clientX ?? e.clientX); };
    const onUp = () => { dragging.current = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative rounded-xl overflow-hidden select-none cursor-ew-resize border border-border"
      style={{ userSelect: 'none' }}>
      {/* After image (full) */}
      <img src={after} alt="After" className="w-full h-auto block" draggable={false} />
      {/* Before image (clipped) */}
      <div className="absolute inset-0 overflow-hidden" style={{ width: `${pos}%` }}>
        <img src={before} alt="Before" className="absolute inset-0 w-full h-full object-cover" style={{ maxWidth: 'none', width: containerRef.current?.offsetWidth + 'px' }} draggable={false} />
      </div>
      {/* Divider */}
      <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg" style={{ left: `${pos}%`, transform: 'translateX(-50%)' }}>
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-8 w-8 rounded-full bg-white shadow-lg border border-border flex items-center justify-center cursor-ew-resize"
          onMouseDown={() => { dragging.current = true; }}
          onTouchStart={() => { dragging.current = true; }}
        >
          <div className="flex gap-0.5">
            <div className="w-0.5 h-3 bg-gray-400 rounded" />
            <div className="w-0.5 h-3 bg-gray-400 rounded" />
          </div>
        </div>
        <div className="absolute top-2 -translate-x-1/2 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded font-medium whitespace-nowrap">Before</div>
        <div className="absolute bottom-2 -translate-x-1/2 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded font-medium whitespace-nowrap">After</div>
      </div>
    </div>
  );
}