import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountWorldClock } from '@/lib/worldClock';

describe('worldClock without WebGL', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('uses a 2d context and cleans up pins without an hour strip', async () => {
    const contexts: { setTransform: ReturnType<typeof vi.fn> }[] = [];
    const makeContext = (canvas: HTMLCanvasElement) => {
      const setTransform = vi.fn();
      const context = {
        canvas,
        drawImage: vi.fn(),
        getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
        putImageData: vi.fn(),
        createImageData: vi.fn((width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) })),
        setTransform,
      } as unknown as CanvasRenderingContext2D;
      contexts.push({ setTransform });
      return context;
    };
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    getContext.mockImplementation(function (this: HTMLCanvasElement, type: string) {
      if (type === 'webgl') return null;
      if (type === '2d') return makeContext(this);
      return null;
    } as typeof HTMLCanvasElement.prototype.getContext);
    vi.stubGlobal('Image', class {
      src = '';
      decode = () => Promise.resolve();
    });
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    document.body.innerHTML = `<div id="root">
      <canvas data-wc="map"></canvas>
      <div data-wc="pins"><div data-wc="sun"></div></div>
      <span data-wc="utc"></span><span data-wc="date"></span>
    </div>`;
    const root = document.getElementById('root')!;
    let cleanup!: () => void;
    expect(() => { cleanup = mountWorldClock(root); }).not.toThrow();
    expect(getContext).toHaveBeenCalledWith('webgl', { antialias: false });
    expect(getContext).toHaveBeenCalledWith('2d');
    await vi.waitFor(() => expect(contexts[0]?.setTransform).toHaveBeenCalled());
    expect(root.querySelectorAll('.wc-pin')).toHaveLength(14);
    expect(root.querySelector('[data-wc="hours"]')).toBeNull();
    expect(root.querySelector('.wc-hours')).toBeNull();

    cleanup();
    expect(root.querySelectorAll('.wc-pin')).toHaveLength(0);
    expect(root.querySelector('[data-wc="hours"]')).toBeNull();
  });
});
