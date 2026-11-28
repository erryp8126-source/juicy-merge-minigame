import { TIER_RADII } from '../config/themes';
import { DANGER_Y, JAR_RECT, type FruitBody, type GameMode } from './types';

export interface MergeEvent {
  a: FruitBody;
  b: FruitBody;
  targetLevel: number; // 1..10, or 11 for double-watermelon mega clear
  x: number;
  y: number;
  isRainbowMerge: boolean;
}

interface ModePhysicsParams {
  gravity: number;
  restitution: number;
  wallRestitution: number;
}

const CLASSIC_PHYSICS: ModePhysicsParams = {
  gravity: 1520,
  restitution: 0.14,
  wallRestitution: 0.22,
};

const BOUNCY_PHYSICS: ModePhysicsParams = {
  gravity: 1094,
  restitution: 0.42,
  wallRestitution: 0.48,
};

const SUB_STEPS = 6;
const FRICTION = 0.26;
const PENETRATION_SLOP = 0.5;
const LINEAR_DAMPING_PER_FRAME = Math.pow(0.9965, SUB_STEPS);
const ANGULAR_DAMPING_PER_FRAME = Math.pow(0.985, SUB_STEPS);
const FLOOR_FRICTION_PER_FRAME = Math.pow(0.96, SUB_STEPS);
const MAX_SPEED = 1150;
const SHAKE_MAX_VX = 460;
const SHAKE_MAX_VY = 420;
const SHAKE_MAX_ANGULAR_VEL = 12;

/**
 * 零依赖轻量级 2D 圆形刚体物理引擎（针对合成大西瓜手感调优）
 * 特性：6 子步防穿模、帧率无关指数阻尼、0.5px 穿透容差防微抖、重合球分离法向量兜底、质量按面积加权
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

  public step(fruits: FruitBody[], rawDt: number, mode: GameMode = 'classic'): MergeEvent[] {
    const params = mode === 'bouncy' ? BOUNCY_PHYSICS : CLASSIC_PHYSICS;
    const dt = Math.min(rawDt, 1 / 30);
    const subDt = dt / SUB_STEPS;
    const linDamp = Math.pow(LINEAR_DAMPING_PER_FRAME, subDt * 60);
    const angDamp = Math.pow(ANGULAR_DAMPING_PER_FRAME, subDt * 60);
    const floorDamp = Math.pow(FLOOR_FRICTION_PER_FRAME, subDt * 60);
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
      // 1. 积分受力与速度（帧率无关阻尼）
      for (const f of fruits) {
        if (f.merging) continue;
        f.vy += params.gravity * subDt;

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

        f.vx *= linDamp;
        f.vy *= linDamp;
        f.angularVel *= angDamp;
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

            let dist: number;
            let nx: number;
            let ny: number;
            if (distSq < 1e-8) {
              // 球心完全重合时使用非零默认分离法向量，避免 (0, 0) 无法分离
              dist = 0;
              const sign = ((a.id ^ b.id) & 1) === 0 ? 1 : -1;
              nx = sign * 0.2588190451;
              ny = -0.9659258263;
            } else {
              dist = Math.sqrt(distSq);
              nx = dx / dist;
              ny = dy / dist;
            }
            const overlap = minDist - dist;

            const invMassA = 1 / a.mass;
            const invMassB = 1 / b.mass;
            const invMassSum = invMassA + invMassB;

            // 位置分离（加入 0.5px 穿透容差 slop 消除堆叠静置微抖）
            const slopOverlap = Math.max(0, overlap - PENETRATION_SLOP);
            if (slopOverlap > 0) {
              const corr = (slopOverlap * 0.82) / invMassSum;
              a.x -= nx * corr * invMassA;
              a.y -= ny * corr * invMassA;
              b.x += nx * corr * invMassB;
              b.y += ny * corr * invMassB;
            }

            // 法向相对速度
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0) {
              const e = Math.abs(velAlongNormal) < 40 ? 0 : params.restitution;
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
          if (f.vx < 0) f.vx = -f.vx * params.wallRestitution;
          f.angularVel -= f.vy * 0.002;
        } else if (f.x + f.radius > JAR_RECT.right) {
          f.x = JAR_RECT.right - f.radius;
          if (f.vx > 0) f.vx = -f.vx * params.wallRestitution;
          f.angularVel += f.vy * 0.002;
        }

        if (f.y + f.radius > JAR_RECT.bottom) {
          f.y = JAR_RECT.bottom - f.radius;
          f.hasCollided = true;
          if (f.vy > 0) {
            f.vy = Math.abs(f.vy) < 42 ? 0 : -f.vy * params.restitution;
          }
          // 地面滚动摩擦
          f.vx *= floorDamp;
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
   * - 修正万能彩球 (level === -1) 的质量权重
   * - 靠近顶部警戒线的水果衰减向上冲量并对 vx/vy 限幅，防止直接震飞出警戒线
   */
  public applyShakeImpulse(fruits: FruitBody[]): void {
    const dir = Math.random() > 0.5 ? 1 : -1;
    const span = Math.max(1, JAR_RECT.bottom - DANGER_Y);
    for (const f of fruits) {
      const effectiveLevel = f.isRainbow || f.level < 0 ? 2 : f.level;
      const weightFactor = Math.max(0.55, Math.min(1.2, 1.2 - effectiveLevel * 0.06));
      const heightRatio = Math.max(0, Math.min(1, (f.y - DANGER_Y) / span));
      const upScale = 0.25 + 0.75 * heightRatio;

      const dvx = (dir * (180 + Math.random() * 210) + (Math.random() - 0.5) * 160) * weightFactor;
      const dvy = (260 + Math.random() * 260) * weightFactor * upScale;

      f.vx = Math.max(-SHAKE_MAX_VX, Math.min(SHAKE_MAX_VX, f.vx + dvx));
      f.vy = Math.max(-SHAKE_MAX_VY, Math.min(SHAKE_MAX_VY, f.vy - dvy));
      f.angularVel = Math.max(
        -SHAKE_MAX_ANGULAR_VEL,
        Math.min(SHAKE_MAX_ANGULAR_VEL, f.angularVel + (Math.random() - 0.5) * 8),
      );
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
