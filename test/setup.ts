// Minimal ImageData polyfill for the Node test environment. The pure model
// only reads `data`, `width`, and `height` off ImageData — no need for a full
// jsdom shim.
if (typeof globalThis.ImageData === 'undefined') {
  class ImageDataPolyfill {
    readonly data: Uint8ClampedArray;
    readonly width: number;
    readonly height: number;
    readonly colorSpace: 'srgb' = 'srgb';
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  }
  // @ts-expect-error – attaching a global for tests
  globalThis.ImageData = ImageDataPolyfill;
}
