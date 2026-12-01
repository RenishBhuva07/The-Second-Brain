import { useEffect, useRef } from 'react';

interface NeuralSynapseCanvasProps {
  colorScheme: 'classic' | 'arctic';
  isDark: boolean;
  isAwakened?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  alpha: number;
  pulsePhase: number;
  pulseSpeed: number;
  isCore?: boolean;
}

interface NeuralNode {
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  layer: 'ambient' | 'orbital';
  angle?: number;
  distance?: number;
  speed?: number;
}

/**
 * Full-screen 60 FPS Neural Synapse & Cosmic Consciousness Canvas.
 * Spans edge-to-edge across the entire screen, with:
 * - Subtle mouse-responsive electromagnetic field movement
 * - Edge-to-edge floating neural nodes with synaptic proximity connections
 * - Concentric neural orbital pathways surrounding the hero brain
 * - Dynamic color-scheme adaptation (Arctic Rebel Red/Sky vs Classic Purple/Violet)
 * - Ultra-smooth organic motion and full prefers-reduced-motion accessibility support.
 */
export function NeuralSynapseCanvas({
  colorScheme,
  isDark,
  isAwakened = false,
}: NeuralSynapseCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = 0;
    let height = 0;
    let dpr = 1;

    // Check reduced motion accessibility
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Theme-derived RGB colors
    // Arctic: Racing Red (228, 0, 43 / 244, 63, 88), Glacier Blue (156, 198, 224)
    // Classic: Electric Purple (128, 103, 245 / 161, 138, 255), Violet Accent (184, 168, 255)
    const isArctic = colorScheme === 'arctic';
    const primaryRgb = isArctic
      ? isDark
        ? '244, 63, 88'
        : '228, 0, 43'
      : isDark
      ? '161, 138, 255'
      : '128, 103, 245';

    const secondaryRgb = isArctic
      ? isDark
        ? '156, 198, 224'
        : '120, 160, 195'
      : isDark
      ? '184, 168, 255'
      : '150, 130, 240';

    // Interactive mouse positioning with smooth damping
    const mouse = {
      x: -9999,
      y: -9999,
      targetX: -9999,
      targetY: -9999,
      active: false,
    };

    const handleMouseMove = (e: MouseEvent) => {
      mouse.targetX = e.clientX;
      mouse.targetY = e.clientY;
      mouse.active = true;
    };

    const handleMouseLeave = () => {
      mouse.active = false;
      mouse.targetX = -9999;
      mouse.targetY = -9999;
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseleave', handleMouseLeave, { passive: true });

    let ambientNodes: NeuralNode[] = [];
    let orbitalNodes: NeuralNode[] = [];
    let particles: Particle[] = [];

    const handleResize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const centerX = width / 2;
      const centerY = height * 0.38; // Matches brain hero position on screen

      // 1. Ambient edge-to-edge neural nodes (screen-wide constellation)
      // Scale count gracefully based on viewport area
      const screenArea = width * height;
      const ambientCount = Math.min(Math.max(Math.floor(screenArea / 18000), 45), 90);

      ambientNodes = Array.from({ length: ambientCount }, () => {
        const x = Math.random() * width;
        const y = Math.random() * height;
        return {
          x,
          y,
          baseX: x,
          baseY: y,
          vx: (Math.random() - 0.5) * 0.4,
          vy: (Math.random() - 0.5) * 0.4,
          radius: Math.random() * 1.8 + 1.2,
          alpha: isDark ? Math.random() * 0.4 + 0.15 : Math.random() * 0.3 + 0.1,
          layer: 'ambient',
        };
      });

      // 2. Core cluster nodes around the brain logo center
      const orbitalCount = 20;
      orbitalNodes = Array.from({ length: orbitalCount }, (_, i) => {
        const angle = Math.random() * Math.PI * 2;
        const distance = 50 + Math.random() * 120;
        const x = centerX + Math.cos(angle) * distance;
        const y = centerY + Math.sin(angle) * (distance * 0.88);
        return {
          x,
          y,
          baseX: x,
          baseY: y,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          radius: (i % 3 === 0 ? 2.4 : 1.6),
          alpha: isDark ? 0.45 + (i % 3) * 0.12 : 0.3 + (i % 3) * 0.08,
          layer: 'ambient',
        };
      });

      // 3. Floating neural energy particles across the entire viewport
      const particleCount = Math.min(Math.max(Math.floor(screenArea / 14000), 55), 110);
      particles = Array.from({ length: particleCount }, (_, idx) => {
        const isCore = idx < 30;
        let x: number;
        let y: number;

        if (isCore) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 70 + Math.random() * 150;
          x = centerX + Math.cos(angle) * dist;
          y = centerY + Math.sin(angle) * (dist * 0.85);
        } else {
          x = Math.random() * width;
          y = Math.random() * height;
        }

        return {
          x,
          y,
          vx: (Math.random() - 0.5) * 0.3,
          vy: (Math.random() - 0.5) * 0.3,
          radius: Math.random() * 1.6 + 0.8,
          baseAlpha: isDark ? Math.random() * 0.45 + 0.15 : Math.random() * 0.35 + 0.1,
          alpha: 0,
          pulsePhase: Math.random() * Math.PI * 2,
          pulseSpeed: Math.random() * 0.025 + 0.01,
          isCore,
        };
      });
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    let time = 0;

    const render = () => {
      time += 0.016;
      ctx.clearRect(0, 0, width, height);

      // Smooth mouse follow
      if (mouse.active) {
        mouse.x += (mouse.targetX - mouse.x) * 0.08;
        mouse.y += (mouse.targetY - mouse.y) * 0.08;
      }

      const centerX = width / 2;
      const centerY = height * 0.38;

      // 1. Central Ambient Depth Radial Glow
      const centerGlow = ctx.createRadialGradient(
        centerX,
        centerY,
        25,
        centerX,
        centerY,
        220
      );
      const glowAlpha = isDark ? 0.14 : 0.07;
      centerGlow.addColorStop(0, `rgba(${primaryRgb}, ${glowAlpha})`);
      centerGlow.addColorStop(0.5, `rgba(${secondaryRgb}, ${glowAlpha * 0.45})`);
      centerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = centerGlow;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 220, 0, Math.PI * 2);
      ctx.fill();

      // 2. Update Core Cluster and Ambient Nodes with gentle boundary wrap and mouse repulsion
      const allMovable = [...orbitalNodes, ...ambientNodes];
      if (!prefersReducedMotion) {
        allMovable.forEach((node) => {
          node.x += node.vx;
          node.y += node.vy;

          // Gentle mouse interactive repulsion field
          if (mouse.active) {
            const mdx = node.x - mouse.x;
            const mdy = node.y - mouse.y;
            const mdist = Math.sqrt(mdx * mdx + mdy * mdy);
            if (mdist < 140 && mdist > 0) {
              const force = (1 - mdist / 140) * 1.8;
              node.x += (mdx / mdist) * force;
              node.y += (mdy / mdist) * force;
            }
          }

          // Screen bounds wrap
          if (node.x < -20) node.x = width + 20;
          if (node.x > width + 20) node.x = -20;
          if (node.y < -20) node.y = height + 20;
          if (node.y > height + 20) node.y = -20;
        });
      }

      // 5. Draw Synaptic Connection Lines across Ambient & Orbital Nodes
      const allConnectable = [...orbitalNodes, ...ambientNodes];
      const maxConnectDist = 100;

      for (let i = 0; i < allConnectable.length; i++) {
        const a = allConnectable[i];
        for (let j = i + 1; j < allConnectable.length; j++) {
          const b = allConnectable[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < maxConnectDist) {
            const lineAlpha = (1 - dist / maxConnectDist) * 0.16 * (isDark ? 1 : 0.7);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(${secondaryRgb}, ${lineAlpha})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }

        // Connect ambient nodes subtly to mouse position when hovered nearby
        if (mouse.active) {
          const mdx = a.x - mouse.x;
          const mdy = a.y - mouse.y;
          const mdist = Math.sqrt(mdx * mdx + mdy * mdy);
          if (mdist < 110) {
            const mouseLineAlpha = (1 - mdist / 110) * 0.28 * (isDark ? 1 : 0.8);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(${primaryRgb}, ${mouseLineAlpha})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }

      // 6. Draw Nodes (both orbital core & edge-to-edge ambient)
      allConnectable.forEach((node) => {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${primaryRgb}, ${node.alpha})`;
        ctx.fill();

        // Subtle node halo glow
        if (node.radius > 1.8) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius * 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${primaryRgb}, ${node.alpha * 0.25})`;
          ctx.fill();
        }
      });

      // 7. Update and Draw Full-Screen Floating Neural Dust / Particles
      particles.forEach((p) => {
        if (!prefersReducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          p.pulsePhase += p.pulseSpeed;

          if (p.isCore) {
            const dx = p.x - centerX;
            const dy = p.y - centerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 220) {
              p.vx -= (dx / dist) * 0.02;
              p.vy -= (dy / dist) * 0.02;
            } else if (dist < 45) {
              p.vx += (dx / dist) * 0.02;
              p.vy += (dy / dist) * 0.02;
            }
          } else {
            if (p.x < 0) p.x = width;
            if (p.x > width) p.x = 0;
            if (p.y < 0) p.y = height;
            if (p.y > height) p.y = 0;
          }
        }

        const pulse = 0.6 + Math.sin(p.pulsePhase) * 0.4;
        const currentAlpha = p.baseAlpha * pulse * (isAwakened ? 1.8 : 1);

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${primaryRgb}, ${Math.min(currentAlpha, 0.85)})`;
        ctx.fill();
      });

      if (!prefersReducedMotion) {
        animationFrameId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [colorScheme, isDark, isAwakened]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full select-none"
      aria-hidden="true"
    />
  );
}