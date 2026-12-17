import L from 'leaflet';
import { HEAT_GRADIENT, peakCellWeight } from './heatMath';
export { HEAT_GRADIENT, HEAT_GRADIENT_CSS, peakCellWeight } from './heatMath';

/**
 * Kernel-density heatmap for Leaflet, drawn on a canvas the way Google Maps, Mapbox and
 * Leaflet.heat render heatmaps: every weighted point adds a soft radial "blob", overlaps
 * accumulate, and the accumulated intensity is coloured through a blue→cyan→lime→yellow→red
 * ramp. The blob radius is fixed in metres, so the picture keeps its meaning at every zoom,
 * and intensities are normalised so the densest area on screen is the hottest colour.
 */
export interface HeatPoint { lat: number; lng: number; weight: number }

function buildPalette(): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 256, 0);
  for (const [stop, color] of HEAT_GRADIENT) gradient.addColorStop(stop, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 1);
  return ctx.getImageData(0, 0, 256, 1).data;
}

export class DensityHeatLayer extends L.Layer {
  private points: HeatPoint[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private stamp: HTMLCanvasElement | null = null;
  private stampRadius = 0;
  private palette: Uint8ClampedArray | null = null;
  private frame = 0;
  /** Peak weight of the last draw, for the legend. */
  lastPeak = 0;
  onDraw?: (peak: number) => void;

  constructor(private options2: { radiusMeters: number; opacity: number; minRadiusPx?: number; maxRadiusPx?: number }) {
    super();
  }

  setPoints(points: HeatPoint[]) { this.points = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.weight > 0); this.redraw(); return this; }
  setOpacity(opacity: number) { this.options2.opacity = opacity; if (this.canvas) this.canvas.style.opacity = String(opacity); return this; }
  setRadiusMeters(radiusMeters: number) { this.options2.radiusMeters = radiusMeters; this.redraw(); return this; }

  override onAdd(map: L.Map) {
    this.canvas = L.DomUtil.create('canvas', 'leaflet-density-heat leaflet-layer') as HTMLCanvasElement;
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.opacity = String(this.options2.opacity);
    const animated = (map as any)._zoomAnimated;
    L.DomUtil.addClass(this.canvas, `leaflet-zoom-${animated ? 'animated' : 'hide'}`);
    map.getPanes().overlayPane.appendChild(this.canvas);
    map.on('moveend zoomend resize viewreset', this.redraw, this);
    if (animated) map.on('zoomanim', this.animateZoom, this);
    this.redraw();
    return this;
  }

  override onRemove(map: L.Map) {
    map.off('moveend zoomend resize viewreset', this.redraw, this);
    map.off('zoomanim', this.animateZoom, this);
    cancelAnimationFrame(this.frame);
    this.canvas?.remove();
    this.canvas = null;
    return this;
  }

  private animateZoom(event: L.ZoomAnimEvent) {
    if (!this.canvas || !this._map) return;
    const scale = this._map.getZoomScale(event.zoom);
    const offset = (this._map as any)._latLngBoundsToNewLayerBounds(this._map.getBounds(), event.zoom, event.center).min;
    L.DomUtil.setTransform(this.canvas, offset, scale);
  }

  redraw = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  };

  /** Pixel radius of the kernel at the current zoom, from its size in metres. */
  private radiusPx(map: L.Map): number {
    const center = map.getCenter();
    const metersPerPixel = (40075016.686 * Math.abs(Math.cos((center.lat * Math.PI) / 180))) / Math.pow(2, map.getZoom() + 8);
    const radius = this.options2.radiusMeters / metersPerPixel;
    return Math.round(Math.min(this.options2.maxRadiusPx ?? 70, Math.max(this.options2.minRadiusPx ?? 12, radius)));
  }

  private kernel(radius: number): HTMLCanvasElement {
    if (this.stamp && this.stampRadius === radius) return this.stamp;
    const blur = radius * 0.6;
    const size = (radius + blur) * 2;
    const stamp = document.createElement('canvas');
    stamp.width = stamp.height = size;
    const ctx = stamp.getContext('2d')!;
    // Shadow-blurred disc drawn off-canvas: a smooth Gaussian-like falloff (the simpleheat technique).
    ctx.shadowOffsetX = ctx.shadowOffsetY = size * 2;
    ctx.shadowBlur = blur;
    ctx.shadowColor = 'black';
    ctx.beginPath();
    ctx.arc(-size * 1.5, -size * 1.5, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    this.stamp = stamp;
    this.stampRadius = radius;
    return stamp;
  }

  private draw() {
    const map = this._map;
    const canvas = this.canvas;
    if (!map || !canvas) return;
    const size = map.getSize();
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);
    canvas.width = size.x;
    canvas.height = size.y;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, size.x, size.y);
    if (!this.points.length) { this.lastPeak = 0; this.onDraw?.(0); return; }

    const radius = this.radiusPx(map);
    const stamp = this.kernel(radius);
    const half = stamp.width / 2;
    const projected = this.points
      .map(point => { const p = map.latLngToContainerPoint([point.lat, point.lng]); return { x: p.x, y: p.y, weight: point.weight }; })
      .filter(p => p.x > -half && p.y > -half && p.x < size.x + half && p.y < size.y + half);
    const peak = peakCellWeight(projected, radius);
    this.lastPeak = peak;
    this.onDraw?.(peak);
    if (!peak) return;

    for (const point of projected) {
      // A single point reaches about 1/peak of full intensity, so the densest spot hits red.
      // Each point contributes its true share of the peak (no inflated floor, so clusters of
      // different sizes stay distinguishable); the palette makes even a small share visible blue.
      ctx.globalAlpha = Math.min(1, Math.max(point.weight / peak, 0.04));
      ctx.drawImage(stamp, point.x - half, point.y - half);
    }
    ctx.globalAlpha = 1;

    const image = ctx.getImageData(0, 0, size.x, size.y);
    const pixels = image.data;
    const palette = this.palette || (this.palette = buildPalette());
    for (let i = 3; i < pixels.length; i += 4) {
      const alpha = pixels[i];
      if (!alpha) continue;
      const j = alpha * 4;
      pixels[i - 3] = palette[j];
      pixels[i - 2] = palette[j + 1];
      pixels[i - 1] = palette[j + 2];
      // Opacity follows the palette (transparent at the faint edge), so blobs fade out smoothly.
      pixels[i] = palette[j + 3];
    }
    ctx.putImageData(image, 0, 0);
  }
}
