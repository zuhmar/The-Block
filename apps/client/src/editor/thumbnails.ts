import type { CatalogAsset } from "./catalog";
/** One visible thumbnail at a time, using the viewport's shared model cache. */
export class AssetThumbnails {
  private observer: IntersectionObserver;
  private queue: {
    image: HTMLImageElement;
    asset: CatalogAsset;
    generation: number;
  }[] = [];
  private generation = 0;
  private running = false;
  constructor(
    root: HTMLElement,
    private render: (asset: CatalogAsset) => Promise<string | undefined>,
  ) {
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            const image = e.target as HTMLImageElement;
            this.observer.unobserve(image);
            const item = (image as HTMLImageElement & { entry?: CatalogAsset })
              .entry;
            if (item)
              this.queue.push({
                image,
                asset: item,
                generation: this.generation,
              });
          }
        void this.run();
      },
      { root, rootMargin: "80px" },
    );
  }
  reset() {
    this.generation++;
    this.queue = [];
    this.observer.disconnect();
  }
  observe(image: HTMLImageElement, asset: CatalogAsset) {
    (image as HTMLImageElement & { entry?: CatalogAsset }).entry = asset;
    this.observer.observe(image);
  }
  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const item = this.queue.shift()!;
        if (item.generation !== this.generation || !item.image.isConnected)
          continue;
        try {
          const url = await this.render(item.asset);
          if (
            url &&
            item.generation === this.generation &&
            item.image.isConnected
          ) {
            item.image.src = url;
            item.image.classList.add("ready");
          }
        } catch {
          /* The asset label remains usable when WebGL readback is unavailable. */
        }
      }
    } finally {
      this.running = false;
    }
  }
}
