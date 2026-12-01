import { useEffect, useRef } from 'react';
import type { ColorScheme } from '@/context/SettingsContext';

interface LostNeuralCanvasProps {
  colorScheme: ColorScheme;
  isDark: boolean;
  isReconnecting: boolean;
  reducedMotion: boolean;
}

interface AmbientNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  isCrimson: boolean;
  pulseOffset: number;
  hasSonar: boolean;
}

interface SeveredPair {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  avx: number;
  avy: number;
  bvx: number;
  bvy: number;
  phase: number;
  speed: number;
  reconnectProgress: number;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  isAccent: boolean;
}

interface TouchRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

/**
 * Full-screen interactive neural canvas tailored for the 404 "Lost in Thought" state.
 * Features drifting neural constellations, severed synaptic pathways attempting to bridge
 * their gaps, pulsing accent/red nodes, and smooth pointer + touch physics.
 */
export function LostNeuralCanvas({
  colorScheme,
  isDark,
  isReconnecting,
  reducedMotion,
}: LostNeuralCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reconnectingRef = useRef(isReconnecting);

  useEffect(() => {
    reconnectingRef.current = isReconnecting;
  }, [isReconnecting]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let isPageHidden = typeof document !== 'undefined' && document.hidden;

    const isArctic = colorScheme === 'arctic';
    const primaryRgb = isArctic
      ? isDark
        ? '244, 63, 88'
        : '228, 0, 43'
      : isDark
      ? '161, 138, 255'
      : '128, 103, 245';

    const crimsonRgb = isDark ? '244, 63, 88' : '228, 0, 43';
    const secondaryRgb = isArctic
      ? isDark
        ? '156, 198, 224'
        : '98, 146, 184'
      : isDark
      ? '184, 168, 255'
      : '142, 122, 232';

    const pointer = {
      x: -9999,
      y: -9999,
      targetX: -9999,
      targetY: -9999,
      active: false,
      isTouch: false,
    };

    const ripples: TouchRipple[] = [];

    const updatePointer = (clientX: number, clientY: number, isTouch = false) => {
      pointer.targetX = clientX;
      pointer.targetY = clientY;
      if (!pointer.active) {
        pointer.x = clientX;
        pointer.y = clientY;
      }
      pointer.active = true;
      pointer.isTouch = isTouch;
    };

    const clearPointer = () => {
      pointer.active = false;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      updatePointer(e.clientX, e.clientY, false);
    };

    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      updatePointer(touch.clientX, touch.clientY, true);
      if (!reducedMotion) {
        ripples.push({
          x: touch.clientX,
          y: touch.clientY,
          radius: 6,
          maxRadius: 115,
          alpha: isDark ? 0.42 : 0.3,
        });
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      updatePointer(touch.clientX, touch.clientY, true);
    };

    const onTouchEnd = () => {
      setTimeout(() => {
        if (pointer.isTouch) clearPointer();
      }, 450);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('mouseleave', clearPointer, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    let ambientNodes: AmbientNode[] = [];
    let severedPairs: SeveredPair[] = [];
    let dustParticles: DustParticle[] = [];

    const initScene = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isMobile = width < 640;
      const area = width * height;
      const centerX = width / 2;
      const centerY = height * 0.34;

      const ambientCount = isMobile
        ? Math.min(Math.max(Math.floor(area / 22000), 22), 34)
        : Math.min(Math.max(Math.floor(area / 21000), 38), 68);

      ambientNodes = Array.from({ length: ambientCount }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.34,
        vy: (Math.random() - 0.5) * 0.34,
        radius: Math.random() * 1.6 + 1.1,
        alpha: isDark ? Math.random() * 0.38 + 0.16 : Math.random() * 0.28 + 0.12,
        isCrimson: idx % 4 === 0,
        pulseOffset: Math.random() * Math.PI * 2,
        hasSonar: idx % 7 === 0,
      }));

      // Broken / severed neural pathway pairs orbiting the brain & mid-field
      const pairCount = isMobile ? 7 : 12;
      severedPairs = Array.from({ length: pairCount }, (_, idx) => {
        const angle = (idx / pairCount) * Math.PI * 2 + Math.random() * 0.35;
        const ringRadius = (isMobile ? 95 : 140) + Math.random() * (isMobile ? 85 : 165);
        const mx = centerX + Math.cos(angle) * ringRadius * (isMobile ? 1 : 1.25);
        const my = centerY + Math.sin(angle) * ringRadius * 0.78;
        const pairAngle = angle + Math.PI / 2 + (Math.random() - 0.5) * 0.7;
        const halfSpan = 26 + Math.random() * 20;

        return {
          ax: mx - Math.cos(pairAngle) * halfSpan,
          ay: my - Math.sin(pairAngle) * halfSpan,
          bx: mx + Math.cos(pairAngle) * halfSpan,
          by: my + Math.sin(pairAngle) * halfSpan,
          avx: (Math.random() - 0.5) * 0.14,
          avy: (Math.random() - 0.5) * 0.14,
          bvx: (Math.random() - 0.5) * 0.14,
          bvy: (Math.random() - 0.5) * 0.14,
          phase: Math.random() * Math.PI * 2,
          speed: 0.025 + Math.random() * 0.02,
          reconnectProgress: 0,
        };
      });

      const dustCount = isMobile
        ? Math.min(Math.max(Math.floor(area / 18000), 28), 46)
        : Math.min(Math.max(Math.floor(area / 16000), 45), 88);

      dustParticles = Array.from({ length: dustCount }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.24,
        vy: (Math.random() - 0.5) * 0.24,
        radius: Math.random() * 1.4 + 0.65,
        baseAlpha: isDark ? Math.random() * 0.4 + 0.14 : Math.random() * 0.3 + 0.08,
        phase: Math.random() * Math.PI * 2,
        speed: 0.012 + Math.random() * 0.02,
        isAccent: idx % 3 !== 0,
      }));
    };

    initScene();
    window.addEventListener('resize', initScene);

    let time = 0;

    const renderFrame = () => {
      time += 0.016;
      ctx.clearRect(0, 0, width, height);

      const reconnecting = reconnectingRef.current;
      const centerX = width / 2;
      const centerY = height * 0.34;

      if (pointer.active) {
        pointer.x += (pointer.targetX - pointer.x) * 0.12;
        pointer.y += (pointer.targetY - pointer.y) * 0.12;
      }

      // 1. Subtle central cosmic glow behind 404 & brain
      const coreRadius = Math.min(width * 0.5, 320);
      const coreGlow = ctx.createRadialGradient(centerX, centerY, 20, centerX, centerY, coreRadius);
      const baseGlowAlpha = (isDark ? 0.15 : 0.08) * (reconnecting ? 1.45 : 1);
      coreGlow.addColorStop(0, `rgba(${primaryRgb}, ${baseGlowAlpha})`);
      coreGlow.addColorStop(0.55, `rgba(${secondaryRgb}, ${baseGlowAlpha * 0.38})`);
      coreGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(centerX, centerY, coreRadius, 0, Math.PI * 2);
      ctx.fill();

      // 2. Update & draw ambient constellation nodes
      if (!reducedMotion) {
        for (let i = 0; i < ambientNodes.length; i++) {
          const n = ambientNodes[i];
          n.x += n.vx;
          n.y += n.vy;

          if (pointer.active) {
            const dx = pointer.x - n.x;
            const dy = pointer.y - n.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 160 && dist > 12) {
              // Subtle electromagnetic attraction toward pointer for reconnection feel
              const pull = (1 - dist / 160) * 0.55;
              n.x += (dx / dist) * pull;
              n.y += (dy / dist) * pull;
            }
          }

          if (n.x < -24) n.x = width + 24;
          if (n.x > width + 24) n.x = -24;
          if (n.y < -24) n.y = height + 24;
          if (n.y > height + 24) n.y = -24;
        }
      }

      const maxLinkDist = width < 640 ? 95 : 120;
      for (let i = 0; i < ambientNodes.length; i++) {
        const a = ambientNodes[i];
        for (let j = i + 1; j < ambientNodes.length; j++) {
          const b = ambientNodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);

          if (dist < maxLinkDist) {
            const alpha = (1 - dist / maxLinkDist) * (isDark ? 0.16 : 0.11);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(${secondaryRgb}, ${alpha})`;
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }

        if (pointer.active && !reducedMotion) {
          const pdx = a.x - pointer.x;
          const pdy = a.y - pointer.y;
          const pdist = Math.hypot(pdx, pdy);
          if (pdist < 130) {
            const pAlpha = (1 - pdist / 130) * (isDark ? 0.32 : 0.24);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = `rgba(${a.isCrimson ? crimsonRgb : primaryRgb}, ${pAlpha})`;
            ctx.lineWidth = 0.95;
            ctx.stroke();
          }
        }
      }

      // Draw ambient nodes & pulsing sonar rings
      for (let i = 0; i < ambientNodes.length; i++) {
        const n = ambientNodes[i];
        const rgb = n.isCrimson ? crimsonRgb : primaryRgb;
        const pulse = reducedMotion ? 1 : 0.75 + Math.sin(time * 2.1 + n.pulseOffset) * 0.25;

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${n.alpha * pulse})`;
        ctx.fill();

        if (n.hasSonar && !reducedMotion) {
          const cycle = (time * 0.55 + n.pulseOffset) % 1;
          const sonarRadius = n.radius + cycle * 15;
          const sonarAlpha = (1 - cycle) * (isDark ? 0.38 : 0.28);
          ctx.beginPath();
          ctx.arc(n.x, n.y, sonarRadius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${crimsonRgb}, ${sonarAlpha})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // 3. Severed / Broken Synaptic Pathways attempting to reconnect
      for (let i = 0; i < severedPairs.length; i++) {
        const pair = severedPairs[i];

        if (!reducedMotion) {
          pair.phase += pair.speed;
          pair.ax += pair.avx;
          pair.ay += pair.avy;
          pair.bx += pair.bvx;
          pair.by += pair.bvy;

          // Keep drift gently bounded by reversing when pair stretches or shrinks too much
          const span = Math.hypot(pair.bx - pair.ax, pair.by - pair.ay);
          if (span > 95 || span < 38) {
            pair.avx *= -1;
            pair.avy *= -1;
            pair.bvx *= -1;
            pair.bvy *= -1;
          }
        }

        const midX = (pair.ax + pair.bx) / 2;
        const midY = (pair.ay + pair.by) / 2;
        const pointerNear =
          pointer.active && Math.hypot(pointer.x - midX, pointer.y - midY) < 135;

        const targetReconnect = reconnecting || pointerNear ? 1 : 0;
        pair.reconnectProgress += (targetReconnect - pair.reconnectProgress) * (reducedMotion ? 1 : 0.08);

        const gapRatio = 0.36 - pair.reconnectProgress * 0.36; // 0.36 gap -> 0 when reconnected
        const stubRatio = 0.5 - gapRatio * 0.5;

        const aStubX = pair.ax + (pair.bx - pair.ax) * stubRatio;
        const aStubY = pair.ay + (pair.by - pair.ay) * stubRatio;
        const bStubX = pair.bx - (pair.bx - pair.ax) * stubRatio;
        const bStubY = pair.by - (pair.by - pair.ay) * stubRatio;

        const stubAlpha = isDark ? 0.34 : 0.24;

        // Left severed stub
        ctx.beginPath();
        ctx.moveTo(pair.ax, pair.ay);
        ctx.lineTo(aStubX, aStubY);
        ctx.strokeStyle = `rgba(${secondaryRgb}, ${stubAlpha})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Right severed stub
        ctx.beginPath();
        ctx.moveTo(pair.bx, pair.by);
        ctx.lineTo(bStubX, bStubY);
        ctx.strokeStyle = `rgba(${secondaryRgb}, ${stubAlpha})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Reconnection arc bridging the gap when hovered/reconnecting
        if (pair.reconnectProgress > 0.05) {
          ctx.beginPath();
          ctx.moveTo(aStubX, aStubY);
          ctx.lineTo(bStubX, bStubY);
          ctx.strokeStyle = `rgba(${crimsonRgb}, ${pair.reconnectProgress * (isDark ? 0.72 : 0.55)})`;
          ctx.lineWidth = 1.35;
          ctx.stroke();
        } else if (!reducedMotion) {
          // Tiny spark attempting to jump the gap
          const attempt = (Math.sin(pair.phase * 1.4) + 1) * 0.5;
          if (attempt > 0.45) {
            const sparkAlpha = (attempt - 0.45) * 1.2 * (isDark ? 0.65 : 0.5);
            const sx = aStubX + (bStubX - aStubX) * attempt;
            const sy = aStubY + (bStubY - aStubY) * attempt;
            ctx.beginPath();
            ctx.arc(sx, sy, 1.35, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${crimsonRgb}, ${sparkAlpha})`;
            ctx.fill();
          }
        }

        // Endpoint pulsing red nodes
        const endpointPulse = reducedMotion ? 1 : 0.7 + Math.sin(pair.phase) * 0.3;
        const endpointAlpha = (isDark ? 0.55 : 0.42) * endpointPulse;

        ctx.beginPath();
        ctx.arc(pair.ax, pair.ay, 2.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${crimsonRgb}, ${endpointAlpha})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(pair.bx, pair.by, 2.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${crimsonRgb}, ${endpointAlpha})`;
        ctx.fill();
      }

      // 4. Touch ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.radius += 2.6;
        r.alpha *= 0.94;
        if (r.radius >= r.maxRadius || r.alpha < 0.02) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${crimsonRgb}, ${r.alpha})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // 5. Floating dust particles
      for (let i = 0; i < dustParticles.length; i++) {
        const p = dustParticles[i];
        if (!reducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          p.phase += p.speed;

          if (p.x < 0) p.x = width;
          if (p.x > width) p.x = 0;
          if (p.y < 0) p.y = height;
          if (p.y > height) p.y = 0;
        }

        const pulse = reducedMotion ? 0.85 : 0.55 + Math.sin(p.phase) * 0.45;
        const alpha = Math.min(p.baseAlpha * pulse * (reconnecting ? 1.35 : 1), 0.85);
        const rgb = p.isAccent ? crimsonRgb : secondaryRgb;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
        ctx.fill();
      }

      if (!reducedMotion && !isPageHidden) {
        animationFrameId = requestAnimationFrame(renderFrame);
      }
    };

    const onVisibilityChange = () => {
      isPageHidden = document.hidden;
      if (!isPageHidden && !reducedMotion) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = requestAnimationFrame(renderFrame);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    renderFrame();

    return () => {
      window.removeEventListener('resize', initScene);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('mouseleave', clearPointer);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [colorScheme, isDark, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full select-none"
      aria-hidden="true"
    />
  );
}
