import type Phaser from 'phaser';

/** Линия предпросмотра порядка попаданий по кубам. */
export class AttackPath {
  private readonly graphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, depth = 5) {
    this.graphics = scene.add.graphics().setDepth(depth);
  }

  destroy() {
    this.graphics.destroy();
  }

  draw(points: ReadonlyArray<{ x: number; y: number }>) {
    const g = this.graphics.clear();
    if (!points.length) return;
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1], b = points[j];
      g.lineStyle(4, 0x140a02, 0.4).lineBetween(a.x, a.y, b.x, b.y);
      g.lineStyle(1.5, 0xffffff, 0.95).lineBetween(a.x, a.y, b.x, b.y);
    }
    const first = points[0];
    g.fillStyle(0x140a02, 0.8).fillCircle(first.x, first.y, 5);
    g.fillStyle(0xffffff, 1).fillCircle(first.x, first.y, 3.5);
  }
}
