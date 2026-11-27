import { TIER_RADII } from '../config/themes';
import { JAR_RECT, type FruitBody } from './types';

export interface MergeEvent {
  a: FruitBody;
  b: FruitBody;
  targetLevel: number; // 1..10, or 11 for double-watermelon mega clear
  x: number;
  y: number;
  isRainbowMerge: boolean;
}

const GRAVITY = 1520;
const SUB_STEPS = 6;
const RESTITUTION = 0.14;
const WALL_RESTITUTION = 0.22;
const FRICTION = 0.26;
const LINEAR_DAMPING = 0.9965;
const ANGULAR_DAMPING = 0.985;
const MAX_SPEED = 1150;

/**
 * 零依赖轻量级 2D 圆形刚体物理引擎（针对合成大西瓜手感调优）
 * 特性：6 子步防穿模、质量按面积加权、平滑滚动与摩擦、同级自动合并触发、支持摇一摇物理脉冲
 */
export class PhysicsEngine {
  private nextId = 1;

  public createFruit(
    level: number,
    x: number,
    y: number,
    options?: {
      isRainbow?: boolean;
      vx?: number;
      vy?: number;
      initialScale?: number;
      hasCollided?: boolean;
    },
  ): FruitBody {
    const isRainbow = Boolean(options?.isRainbow);
    const radius = isRainbow ? 25 : TIER_RADII[Math.max(0, Math.min(10, level))];
    const mass = Math.max(1, (radius * radius) / 256);

    return {
      id: this.nextId++,
      level: isRainbow ? -1 : level,
      isRainbow,
      x,
      y,
      vx: options?.vx ?? 0,
      vy: options?.vy ?? 0,
      radius,
      mass,
      angle: 0,
      angularVel: 0,
      age: 0,
      hasCollided: options?.hasCollided ?? false,
      scaleAnim: options?.initialScale ?? 1,
      scaleVel: 0,
      happyTimer: 0,
      blinkTimer: 1.5 + Math.random() * 3.5,
      isBlinking: false,
      inDanger: false,
      merging: false,
    };
  }

  public step(fruits: FruitBody[], rawDt: number): MergeEvent[] {
    const dt = Math.min(rawDt, 1 / 30);
    const subDt = dt / SUB_STEPS;
    const merges: MergeEvent[] = [];

    // 更新动画状态与年龄（每帧一次）
    for (const f of fruits) {
      f.age += dt;
      if (f.happyTimer > 0) f.happyTimer = Math.max(0, f.happyTimer - dt);

      // 弹簧缩放回归 1.0
      if (Math.abs(1 - f.scaleAnim) > 0.001 || Math.abs(f.scaleVel) > 0.001) {
        const springForce = (1 - f.scaleAnim) * 260;
        f.scaleVel = (f.scaleVel + springForce * dt) * Math.exp(-13 * dt);
        f.scaleAnim += f.scaleVel * dt;
      } else {
        f.scaleAnim = 1;
        f.scaleVel = 0;
      }

      // 眨眼计时
      f.blinkTimer -= dt;
      if (f.blinkTimer <= 0) {
        if (f.isBlinking) {
          f.isBlinking = false;
          f.blinkTimer = 2.2 + Math.random() * 3.8;
        } else {
          f.isBlinking = true;
          f.blinkTimer = 0.13;
        }
      }
    }

    for (let s = 0; s < SUB_STEPS; s++) {
      // 1. 积分受力与速度
      for (const f of fruits) {
        if (f.merging) continue;
        f.vy += GRAVITY * subDt;

        // 限制极限速度防穿透
        const speedSq = f.vx * f.vx + f.vy * f.vy;
        if (speedSq > MAX_SPEED * MAX_SPEED) {
          const inv = MAX_SPEED / Math.sqrt(speedSq);
          f.vx *= inv;
          f.vy *= inv;
        }

        f.x += f.vx * subDt;
        f.y += f.vy * subDt;
        f.angle += f.angularVel * subDt;

        f.vx *= LINEAR_DAMPING;
        f.vy *= LINEAR_DAMPING;
        f.angularVel *= ANGULAR_DAMPING;
      }

      // 2. 圆形刚体两两碰撞与合成检测
      const count = fruits.length;
      for (let i = 0; i < count; i++) {
        const a = fruits[i];
        if (a.merging) continue;

        for (let j = i + 1; j < count; j++) {
          const b = fruits[j];
          if (b.merging) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.radius + b.radius;
          const distSq = dx * dx + dy * dy;

          if (distSq < minDist * minDist) {
            a.hasCollided = true;
            b.hasCollided = true;

            // 检测是否触发合成
            const mergeInfo = this.checkMergeable(a, b);
            if (mergeInfo) {
              a.merging = true;
              b.merging = true;
              merges.push(mergeInfo);
              break;
            }

            const dist = Math.sqrt(distSq) || 0.0001;
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;

            const invMassA = 1 / a.mass;
            const invMassB = 1 / b.mass;
            const invMassSum = invMassA + invMassB;

            // 位置分离（按反质量分配，大球更稳）
            const corr = (overlap * 0.82) / invMassSum;
            a.x -= nx * corr * invMassA;
            a.y -= ny * corr * invMassA;
            b.x += nx * corr * invMassB;
            b.y += ny * corr * invMassB;

            // 法向相对速度
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0) {
              const e = Math.abs(velAlongNormal) < 40 ? 0 : RESTITUTION;
              const jImpulse = (-(1 + e) * velAlongNormal) / invMassSum;
              const ix = jImpulse * nx;
              const iy = jImpulse * ny;

              a.vx -= ix * invMassA;
              a.vy -= iy * invMassA;
              b.vx += ix * invMassB;
              b.vy += iy * invMassB;

              // 切向摩擦与真实滚动旋转
              const tx = -ny;
              const ty = nx;
              const velAlongTangent =
                rvx * tx + rvy * ty - a.angularVel * a.radius - b.angularVel * b.radius;
              let jt = (-velAlongTangent * FRICTION) / invMassSum;
              const maxFriction = jImpulse * 0.45;
              jt = Math.max(-maxFriction, Math.min(maxFriction, jt));

              a.vx -= jt * tx * invMassA;
              a.vy -= jt * ty * invMassA;
              b.vx += jt * tx * invMassB;
              b.vy += jt * ty * invMassB;

              a.angularVel += (jt / (a.mass * a.radius)) * 0.55;
              b.angularVel += (jt / (b.mass * b.radius)) * 0.55;
            }
          }
        }
      }

      // 3. 容器内壁与底部边界约束
      for (const f of fruits) {
        if (f.merging) continue;

        if (f.x - f.radius < JAR_RECT.left) {
          f.x = JAR_RECT.left + f.radius;
          if (f.vx < 0) f.vx = -f.vx * WALL_RESTITUTION;
          f.angularVel -= f.vy * 0.002;
        } else if (f.x + f.radius > JAR_RECT.right) {
          f.x = JAR_RECT.right - f.radius;
          if (f.vx > 0) f.vx = -f.vx * WALL_RESTITUTION;
          f.angularVel += f.vy * 0.002;
        }

        if (f.y + f.radius > JAR_RECT.bottom) {
          f.y = JAR_RECT.bottom - f.radius;
          f.hasCollided = true;
          if (f.vy > 0) {
            f.vy = Math.abs(f.vy) < 42 ? 0 : -f.vy * RESTITUTION;
          }
          // 地面滚动摩擦
          f.vx *= 0.96;
          f.angularVel = f.vx / Math.max(12, f.radius);
        }
      }
    }

    // 静止微抖动归零
    for (const f of fruits) {
      if (Math.abs(f.vx) < 2.2 && Math.abs(f.vy) < 2.2 && f.y + f.radius >= JAR_RECT.bottom - 1.5) {
        f.vx *= 0.7;
        f.angularVel *= 0.7;
      }
    }

    return merges;
  }

  private checkMergeable(a: FruitBody, b: FruitBody): MergeEvent | null {
    // 情况 1：其中一个为万能彩球（不能两个彩球相消）
    if (a.isRainbow !== b.isRainbow) {
      const target = a.isRainbow ? b : a;
      const nextLevel = target.level + 1;
      return {
        a,
        b,
        targetLevel: nextLevel, // 如果 target 是大西瓜(10)，则 targetLevel = 11 触发超级爆破
        x: target.x,
        y: target.y,
        isRainbowMerge: true,
      };
    }

    // 情况 2：两个普通同级水果合成
    if (!a.isRainbow && !b.isRainbow && a.level === b.level) {
      const nextLevel = a.level + 1; // 两个大西瓜(10)相撞 -> 11 触发双瓜盛典消除
      return {
        a,
        b,
        targetLevel: nextLevel,
        x: (a.x + b.x) * 0.5,
        y: (a.y + b.y) * 0.5,
        isRainbowMerge: false,
      };
    }

    return null;
  }

  /**
   * 摇一摇道具：给容器内所有水果施加一次强烈的随机物理扰动
   */
  public applyShakeImpulse(fruits: FruitBody[]): void {
    const dir = Math.random() > 0.5 ? 1 : -1;
    for (const f of fruits) {
      const weightFactor = Math.max(0.55, 1.25 - f.level * 0.06);
      f.vx += (dir * (180 + Math.random() * 210) + (Math.random() - 0.5) * 160) * weightFactor;
      f.vy -= (260 + Math.random() * 260) * weightFactor;
      f.angularVel += (Math.random() - 0.5) * 8;
    }
  }

  /**
   * 合成瞬间给周边水果一个柔和的冲击波推力，增强打击感
   */
  public applyRadialPush(
    fruits: FruitBody[],
    cx: number,
    cy: number,
    radius: number,
    strength: number,
    excludeId?: number,
  ): void {
    const maxDist = radius * 2.4;
    for (const f of fruits) {
      if (f.id === excludeId || f.merging) continue;
      const dx = f.x - cx;
      const dy = f.y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1 && d < maxDist) {
        const factor = (1 - d / maxDist) * strength;
        f.vx += (dx / d) * factor;
        f.vy += (dy / d) * factor - factor * 0.25;
      }
    }
  }
}
