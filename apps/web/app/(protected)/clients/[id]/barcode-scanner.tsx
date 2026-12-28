'use client';

import { useEffect, useRef, useState } from 'react';
import type { IScannerControls } from '@zxing/browser';

async function makeReader() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType, NotFoundException }] = await Promise.all([
    import('@zxing/browser'),
    import('@zxing/library'),
  ]);
  const hints = new Map([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.ITF]],
  ]);
  let rotated: HTMLCanvasElement | undefined;

  class OrientationAwareReader extends BrowserMultiFormatReader {
    override decodeFromCanvas(canvas: HTMLCanvasElement) {
      try {
        return super.decodeFromCanvas(canvas);
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
        rotated ??= canvas.ownerDocument.createElement('canvas');
        const context = rotated.getContext('2d');
        if (!context) throw error;

        // Retry sideways barcodes with the frame's width and height swapped.
        if (rotated.width !== canvas.height) rotated.width = canvas.height;
        if (rotated.height !== canvas.width) rotated.height = canvas.width;
        context.setTransform(0, 1, -1, 0, rotated.width, 0);
        context.drawImage(canvas, 0, 0);
        return super.decodeFromCanvas(rotated);
      }
    }
  }

  return new OrientationAwareReader(hints, { delayBetweenScanAttempts: 180 });
}

export async function readBarcodePhoto(file: File) {
  if (!file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) {
    throw new Error('Choose a barcode photo under 12 MB.');
  }
  const reader = await makeReader();
  const url = URL.createObjectURL(file);
  try {
    return (await reader.decodeFromImageUrl(url)).getText();
  } catch {
    throw new Error('Couldn’t read the barcode. Try a sharper photo or enter the digits.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function BarcodeScanner({ onDetected }: { onDetected: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState('Opening camera…');

  useEffect(() => {
    const preview = video.current;
    if (!preview) return;
    let active = true;
    let stream: MediaStream | undefined;
    let controls: IScannerControls | undefined;

    function stop() {
      active = false;
      controls?.stop();
      stream?.getTracks().forEach((track) => track.stop());
    }

    async function open() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('Camera access is unavailable here. Use a photo or enter the digits.');
        return;
      }
      try {
        const reader = await makeReader();
        if (!active) return;
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
        } });
        if (!active) {
          stop();
          return;
        }
        controls = await reader.decodeFromStream(stream, preview!, (result, _error, scan) => {
          if (!active || !result) return;
          controls = scan;
          stop();
          onDetected(result.getText());
        });
        if (active) setStatus('Centre the whole barcode inside the frame.');
        else stop();
      } catch (error) {
        if (!active) return;
        stop();
        setStatus(error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow it in your browser or use a photo.'
          : 'Couldn’t open the camera. Use a photo or enter the digits.');
      }
    }

    void open();
    return stop;
  }, [onDetected]);

  return <div className="barcode-camera">
    <div className="barcode-camera-preview">
      <video ref={video} aria-label="Barcode camera preview" muted playsInline />
      <span className="barcode-scan-frame" aria-hidden="true" />
    </div>
    <p className="muted" role="status">{status}</p>
  </div>;
}
