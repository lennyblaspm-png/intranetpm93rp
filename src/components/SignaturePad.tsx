"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eraser, PenTool, CheckCircle2 } from "lucide-react";

interface SignaturePadProps {
  signerLabel: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
}

export default function SignaturePad({
  signerLabel,
  value,
  onChange,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const [hasSigned, setHasSigned] = useState(Boolean(value));

  // Initialiser le canvas haute résolution
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 560;
    const height = 160;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0B1F3A";
    ctx.lineWidth = 2.4;

    if (!value) {
      hasStrokeRef.current = false;
      setHasSigned(false);
    }
  }, [value === null]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = 560 / rect.width;
    const scaleY = 160 / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    // Point visible même sur un clic simple
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
    hasStrokeRef.current = true;
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function finishStroke() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokeRef.current) return;
    setHasSigned(true);
    onChange(canvas.toDataURL("image/png"));
  }

  function handleClear() {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    hasStrokeRef.current = false;
    setHasSigned(false);
    onChange(null);
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
            <PenTool className="w-3.5 h-3.5 text-[#1D63B8]" />
            Signature de l&apos;agent rédacteur *
          </span>
          {hasSigned ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" />
              Signé
            </span>
          ) : (
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Tracez votre signature dans la case
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleClear}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <Eraser className="w-3.5 h-3.5" />
          <span>Effacer</span>
        </button>
      </div>

      <div className="relative rounded-2xl border-2 border-dashed border-slate-300 hover:border-[#1D63B8] bg-[#fcfdff] overflow-hidden transition">
        {/* Ligne de signature discrète */}
        <div
          className="pointer-events-none absolute inset-x-8 bottom-7 border-b border-slate-300/80"
          aria-hidden="true"
        />
        {!hasSigned && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-slate-400 text-xs sm:text-sm select-none">
            Signez ici à la souris ou au doigt
          </div>
        )}
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="block w-full h-[160px] touch-none cursor-crosshair"
        />
      </div>

      <p className="text-[11px] font-mono text-slate-500 flex flex-wrap justify-between gap-2">
        <span>Rédacteur : {signerLabel}</span>
        <span>Signature horodatée automatiquement à l&apos;envoi</span>
      </p>
    </div>
  );
}
