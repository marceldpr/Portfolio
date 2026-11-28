import type { Texture } from "three";

/** Updates the same cropped texture used by the flat print and its folds. */
export class AnimatedCover {
  private video = document.createElement("video");
  private running = false;
  private disposed = false;
  private failed = false;
  private playAttempt = 0;
  private frame = 0;
  private canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D;

  constructor(private texture: Texture, private url: string) {
    this.canvas = texture.image as HTMLCanvasElement;
    this.context = this.canvas.getContext("2d")!;
    this.video.muted = true;
    this.video.loop = true;
    this.video.playsInline = true;
    this.video.preload = "none";
  }

  setPlaying(playing: boolean) {
    if (this.disposed || this.failed || this.running === playing) return;
    this.running = playing;
    const attempt = ++this.playAttempt;
    if (!playing) {
      this.video.pause();
      this.video.cancelVideoFrameCallback?.(this.frame);
      return;
    }
    // Keep the supplied AVIF as the fallback on browsers without frame callbacks.
    if (!this.video.requestVideoFrameCallback) { this.running = false; this.failed = true; return; }
    if (!this.video.src) this.video.src = this.url;
    this.video.play().then(() => {
      if (attempt !== this.playAttempt) return;
      if (!this.running || this.disposed) { this.video.pause(); return; }
      this.video.cancelVideoFrameCallback(this.frame);
      this.frame = this.video.requestVideoFrameCallback(this.draw);
    }).catch(() => {
      if (attempt !== this.playAttempt) return;
      this.running = false;
      this.failed = true;
    });
  }

  private draw = () => {
    if (!this.running || this.disposed) return;
    const scale = Math.max(this.canvas.width / this.video.videoWidth, this.canvas.height / this.video.videoHeight);
    const width = this.video.videoWidth * scale;
    const height = this.video.videoHeight * scale;
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.drawImage(this.video, (this.canvas.width - width) / 2, (this.canvas.height - height) / 2, width, height);
    this.texture.needsUpdate = true;
    this.frame = this.video.requestVideoFrameCallback(this.draw);
  };

  dispose() {
    this.setPlaying(false);
    this.disposed = true;
    this.video.removeAttribute("src");
    this.video.load();
  }
}
