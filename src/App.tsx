import React, { useState, useEffect, useRef } from 'react';

const WORLD_SIZE = 4500;
const INITIAL_HP = 100;
const INITIAL_BIOMASS = 0;
const POINTS_PER_LEVEL = 5000;

// Paletas de ambientes biológicos dinâmicos para cada nível
const LEVEL_THEMES = [
  {
    name: 'Corrente Sanguínea (Vaso Arterial)',
    bgCenter: '#280407',
    bgOuter: '#0d0102',
    gridColor: 'rgba(255, 50, 50, 0.04)',
    erythrocyteInner: '#a81322',
    erythrocyteMid: '#5c0608',
    erythrocyteOuter: '#330002',
    cellOutline: '#06d6a0',
    cellFill: 'rgba(17, 94, 89, 0.85)'
  },
  {
    name: 'Fluido Linfático (Linfonodo Inflamado)',
    bgCenter: '#1b2a1a',
    bgOuter: '#081208',
    gridColor: 'rgba(74, 222, 128, 0.05)',
    erythrocyteInner: '#4ade80',
    erythrocyteMid: '#166534',
    erythrocyteOuter: '#052e16',
    cellOutline: '#38bdf8',
    cellFill: 'rgba(14, 116, 144, 0.85)'
  },
  {
    name: 'Líquido Sinovial (Articulação Séptica)',
    bgCenter: '#1e1b4b',
    bgOuter: '#090524',
    gridColor: 'rgba(129, 140, 248, 0.05)',
    erythrocyteInner: '#818cf8',
    erythrocyteMid: '#3730a3',
    erythrocyteOuter: '#1e1b4b',
    cellOutline: '#f43f5e',
    cellFill: 'rgba(136, 19, 55, 0.85)'
  },
  {
    name: 'Muco Intestinal (Trato Digestivo)',
    bgCenter: '#291b00',
    bgOuter: '#0d0900',
    gridColor: 'rgba(250, 204, 21, 0.05)',
    erythrocyteInner: '#eab308',
    erythrocyteMid: '#854d0e',
    erythrocyteOuter: '#422006',
    cellOutline: '#a855f7',
    cellFill: 'rgba(88, 28, 135, 0.85)'
  }
];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [gameState, setGameState] = useState<'MENU' | 'PLAYING' | 'LEVEL_SUMMARY' | 'GAMEOVER'>('MENU');
  const [currentLevel, setCurrentLevel] = useState(1);
  const [hp, setHp] = useState(INITIAL_HP);
  const [biomass, setBiomass] = useState(INITIAL_BIOMASS);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => Number(localStorage.getItem('vdb_highscore') || 0));
  const [spores, setSpores] = useState(0);
  const [survivalTime, setSurvivalTime] = useState(0);
  const [difficultyTier, setDifficultyTier] = useState(1);
  const [growthPhase, setGrowthPhase] = useState('Fase Lag');
  const [activeBuffs, setActiveBuffs] = useState<any>({});
  const [sporeCooldown, setSporeCooldown] = useState(0);
  const [respawnTimer, setRespawnTimer] = useState<number | null>(null);

  // Estatísticas acumuladas no nível atual
  const [levelStats, setLevelStats] = useState({
    nutrientsCollected: 0,
    plasmidsAbsorbed: 0,
    macrophagesEliminated: 0,
    fissionsPerformed: 0,
    sporesFormed: 0,
    levelDuration: 0
  });

  const gameData = useRef({
    player: {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: 36,
      hp: INITIAL_HP,
      biomass: INITIAL_BIOMASS,
      flagellaPhase: 0,
      isDormant: false,
      dormantTimeRemaining: 0,
      invulnerableTimer: 0,
      nucleoidSeed: Array.from({ length: 16 }, () => Math.random() * Math.PI * 2),
      inclusions: Array.from({ length: 8 }, () => ({
        dist: 0.2 + Math.random() * 0.5,
        angle: Math.random() * Math.PI * 2,
        size: 3 + Math.random() * 3
      }))
    },
    touch: {
      active: false,
      startX: 0,
      startY: 0,
      currX: 0,
      currY: 0,
      vectorX: 0,
      vectorY: 0
    },
    nutrients: [] as any[],
    plasmids: [] as any[],
    macrophages: [] as any[],
    hyphae: [] as any[],
    zones: [] as any[],
    erythrocytes: [] as any[],
    clones: [] as any[],
    buffs: {
      flagellum: 0,
      catalase_sod: 0,
      thermal_res: 0,
      ph_res: 0,
      capsule: 0,
      super_bact: 0
    },
    score: 0,
    scoreAtLevelStart: 0,
    spores: 0,
    sporeCooldownTimer: 0,
    startTime: 0,
    lastTime: 0,
    levelStartTime: 0,
    difficultyTimer: 0,
    tier: 1,
    plasmidSpawnTimer: 0,
    currentLevel: 1,
    stats: {
      nutrientsCollected: 0,
      plasmidsAbsorbed: 0,
      macrophagesEliminated: 0,
      fissionsPerformed: 0,
      sporesFormed: 0
    }
  });

  const wrapCoord = (val: number, max: number) => {
    const half = max / 2;
    let res = val;
    while (res < -half) res += max;
    while (res > half) res -= max;
    return res;
  };

  const getWrappedDelta = (x1: number, y1: number, x2: number, y2: number, size: number) => {
    let dx = x1 - x2;
    let dy = y1 - y2;
    const half = size / 2;
    if (dx > half) dx -= size;
    if (dx < -half) dx += size;
    if (dy > half) dy -= size;
    if (dy < -half) dy += size;
    return { dx, dy, dist: Math.hypot(dx, dy) };
  };

  const resetLevelStats = () => {
    gameData.current.stats = {
      nutrientsCollected: 0,
      plasmidsAbsorbed: 0,
      macrophagesEliminated: 0,
      fissionsPerformed: 0,
      sporesFormed: 0
    };
    gameData.current.levelStartTime = performance.now();
  };

  const setupLevelWorld = (level: number) => {
    const data = gameData.current;
    data.currentLevel = level;
    setCurrentLevel(level);

    // Multiplicador base de dificuldade acumulada da fase
    const levelDifficultyScale = 1 + (level - 1) * 0.18;

    // Reposiciona hemácias e microambiente
    data.erythrocytes = Array.from({ length: 130 }, () => ({
      x: (Math.random() - 0.5) * WORLD_SIZE,
      y: (Math.random() - 0.5) * WORLD_SIZE,
      z: 0.35 + Math.random() * 0.65,
      radius: 22 + Math.random() * 26,
      rotation: Math.random() * Math.PI,
      rotSpeed: (Math.random() - 0.5) * 0.01
    }));

    // Zonas Ambientais Risco/Recompensa
    data.zones = [
      { id: 'fever', name: 'Foco Inflamatório (Febre)', x: -1000, y: -800, baseRadius: 480 * Math.min(1.4, levelDifficultyScale), currentRadius: 480, pulseSpeed: 0.0018, color: 'rgba(230, 57, 70, 0.28)', border: '#e63946', type: 'thermal', harmOffset: 0 },
      { id: 'o2', name: 'Bolsão de Alta Tensão de O₂', x: 1050, y: -700, baseRadius: 450 * Math.min(1.4, levelDifficultyScale), currentRadius: 450, pulseSpeed: 0.0014, color: 'rgba(0, 245, 212, 0.24)', border: '#00f5d4', type: 'o2', harmOffset: 2.1 },
      { id: 'acid', name: 'Área de Acidose Lática', x: 350, y: 1100, baseRadius: 520 * Math.min(1.4, levelDifficultyScale), currentRadius: 520, pulseSpeed: 0.0016, color: 'rgba(155, 246, 142, 0.24)', border: '#9bf68e', type: 'acid', harmOffset: 4.2 }
    ];

    // Hifas Fúngicas
    data.hyphae = Array.from({ length: 24 + level * 4 }, (_, i) => {
      const branches = [];
      const branchCount = 3 + Math.floor(Math.random() * 4);
      let curAngle = Math.random() * Math.PI * 2;
      for (let b = 0; b < branchCount; b++) {
        curAngle += (Math.random() - 0.5) * 0.8;
        const length = 45 + Math.random() * 55;
        branches.push({ angle: curAngle, length, septaCount: 4 });
      }
      return {
        id: i,
        x: (Math.random() - 0.5) * (WORLD_SIZE * 0.85),
        y: (Math.random() - 0.5) * (WORLD_SIZE * 0.85),
        branches,
        pulseOffset: Math.random() * Math.PI
      };
    });

    // Nutrientes
    data.nutrients = Array.from({ length: 260 }, () => ({
      x: (Math.random() - 0.5) * WORLD_SIZE,
      y: (Math.random() - 0.5) * WORLD_SIZE,
      radius: 4 + Math.random() * 4,
      color: Math.random() > 0.4 ? '#ffea00' : '#4cc9f0'
    }));

    // Macrófagos
    const macrophageCount = Math.min(30, 10 + level * 3);
    data.macrophages = Array.from({ length: macrophageCount }, (_, i) => ({
      id: i,
      x: (Math.random() - 0.5) * WORLD_SIZE,
      y: (Math.random() - 0.5) * WORLD_SIZE,
      type: i % 3 === 0 ? 'GIANT' : i % 3 === 1 ? 'TRACKER' : 'SENTINEL',
      radius: i % 3 === 0 ? 70 : i % 3 === 1 ? 32 : 46,
      baseSpeed: (i % 3 === 0 ? 0.75 : i % 3 === 1 ? 2.4 : 1.35) * levelDifficultyScale
    }));

    data.plasmids = [];
    spawnPlasmids(true);
    resetLevelStats();
  };

  const initGame = () => {
    const data = gameData.current;
    data.player.x = 0;
    data.player.y = 0;
    data.player.vx = 0;
    data.player.vy = 0;
    data.player.hp = INITIAL_HP;
    data.player.biomass = INITIAL_BIOMASS;
    data.player.isDormant = false;
    data.player.dormantTimeRemaining = 0;
    data.player.invulnerableTimer = 0;
    data.score = 0;
    data.scoreAtLevelStart = 0;
    data.spores = 0;
    data.sporeCooldownTimer = 0;
    data.startTime = performance.now();
    data.lastTime = performance.now();
    data.difficultyTimer = 0;
    data.tier = 1;
    data.plasmidSpawnTimer = 0;
    data.clones = [];
    setRespawnTimer(null);
    setDifficultyTier(1);

    Object.keys(data.buffs).forEach(k => (data.buffs[k as keyof typeof data.buffs] = 0));

    setupLevelWorld(1);

    setHp(INITIAL_HP);
    setBiomass(INITIAL_BIOMASS);
    setScore(0);
    setSpores(0);
    setGameState('PLAYING');
  };

  const advanceToNextLevel = () => {
    const nextLevel = currentLevel + 1;
    gameData.current.scoreAtLevelStart = gameData.current.score;
    setupLevelWorld(nextLevel);
    setGameState('PLAYING');
  };

  const spawnPlasmids = (isInitial = false) => {
    const data = gameData.current;
    const types = ['flagellum', 'catalase_sod', 'thermal_res', 'ph_res', 'capsule'];
    const regularCount = isInitial ? 7 : 3;

    for (let i = 0; i < regularCount; i++) {
      data.plasmids.push({
        x: (Math.random() - 0.5) * (WORLD_SIZE * 0.85),
        y: (Math.random() - 0.5) * (WORLD_SIZE * 0.85),
        type: types[Math.floor(Math.random() * types.length)],
        radius: 14
      });
    }

    if (data.zones.length > 0) {
      const targetZone = data.zones[Math.floor(Math.random() * data.zones.length)];
      const r = Math.random() * (targetZone.baseRadius * 0.55);
      const theta = Math.random() * Math.PI * 2;
      data.plasmids.push({
        x: wrapCoord(targetZone.x + Math.cos(theta) * r, WORLD_SIZE),
        y: wrapCoord(targetZone.y + Math.sin(theta) * r, WORLD_SIZE),
        type: 'super_bact',
        radius: 18
      });
    }
  };

  const handleBinaryFission = () => {
    const data = gameData.current;
    if (data.player.isDormant) return;
    if (data.player.hp <= 25 && data.player.biomass >= 30) {
      data.player.biomass -= 30;
      data.player.hp = Math.min(100, data.player.hp + 45);
      data.score += 500;
      data.stats.fissionsPerformed += 1;

      data.clones.push({
        x: wrapCoord(data.player.x - Math.cos(data.player.angle) * 60, WORLD_SIZE),
        y: wrapCoord(data.player.y - Math.sin(data.player.angle) * 60, WORLD_SIZE),
        vx: -Math.cos(data.player.angle) * 2,
        vy: -Math.sin(data.player.angle) * 2,
        radius: data.player.radius * 0.85,
        lifeTimer: 12
      });
    }
  };

  const handleSporulation = () => {
    const data = gameData.current;
    if (data.player.isDormant) return;
    if (data.player.biomass >= 40 && data.sporeCooldownTimer <= 0) {
      data.player.biomass = Math.floor(data.player.biomass * 0.5);
      data.spores += 1;
      data.stats.sporesFormed += 1;
      data.sporeCooldownTimer = 150;
      data.score += 350;
    }
  };

  const handlePointerDown = (clientX: number, clientY: number) => {
    if (!canvasRef.current || gameData.current.player.isDormant) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    if (x < window.innerWidth * 0.75) {
      gameData.current.touch = {
        active: true,
        startX: x,
        startY: y,
        currX: x,
        currY: y,
        vectorX: 0,
        vectorY: 0
      };
    }
  };

  const handlePointerMove = (clientX: number, clientY: number) => {
    const touch = gameData.current.touch;
    if (!touch.active || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    touch.currX = clientX - rect.left;
    touch.currY = clientY - rect.top;

    const dx = touch.currX - touch.startX;
    const dy = touch.currY - touch.startY;
    const dist = Math.hypot(dx, dy);
    const maxRadius = 60;

    if (dist > 0) {
      const angle = Math.atan2(dy, dx);
      const intensity = Math.min(dist / maxRadius, 1);
      touch.vectorX = Math.cos(angle) * intensity;
      touch.vectorY = Math.sin(angle) * intensity;
    }
  };

  const handlePointerUp = () => {
    gameData.current.touch.active = false;
    gameData.current.touch.vectorX = 0;
    gameData.current.touch.vectorY = 0;
  };

  useEffect(() => {
    let animationFrameId: number;

    const loop = (time: number) => {
      const data = gameData.current;
      const dt = Math.min((time - data.lastTime) / 1000, 0.1);
      data.lastTime = time;

      if (gameState === 'PLAYING') {
        updatePhysics(dt, time);
        render(time);
      }

      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationFrameId);
  }, [gameState]);

  const updatePhysics = (dt: number, time: number) => {
    const data = gameData.current;
    const p = data.player;
    const now = performance.now();
    const totalElapsed = (now - data.startTime) / 1000;

    // Checagem de Conclusão de Nível (5000 pontos no nível atual)
    const levelScoreProgress = data.score - data.scoreAtLevelStart;
    if (levelScoreProgress >= POINTS_PER_LEVEL) {
      setLevelStats({
        nutrientsCollected: data.stats.nutrientsCollected,
        plasmidsAbsorbed: data.stats.plasmidsAbsorbed,
        macrophagesEliminated: data.stats.macrophagesEliminated,
        fissionsPerformed: data.stats.fissionsPerformed,
        sporesFormed: data.stats.sporesFormed,
        levelDuration: Math.floor((now - data.levelStartTime) / 1000)
      });
      setGameState('LEVEL_SUMMARY');
      return;
    }

    if (p.isDormant) {
      p.dormantTimeRemaining -= dt;
      setRespawnTimer(Math.max(1, Math.ceil(p.dormantTimeRemaining)));

      if (p.dormantTimeRemaining <= 0) {
        p.isDormant = false;
        p.hp = 100;
        p.biomass = 20;
        p.invulnerableTimer = 5.0;
        setRespawnTimer(null);
      }
      return;
    }

    if (p.invulnerableTimer > 0) {
      p.invulnerableTimer = Math.max(0, p.invulnerableTimer - dt);
    }

    if (totalElapsed < 45) {
      setGrowthPhase('Fase Lag (Adaptação)');
    } else if (totalElapsed < 160) {
      setGrowthPhase('Fase Exponencial / Log');
    } else if (totalElapsed < 240) {
      setGrowthPhase('Fase Estacionária');
    } else {
      setGrowthPhase('Fase de Declínio');
    }

    // Aumento de dificuldade dinâmica a cada 30 segundos
    data.difficultyTimer += dt;
    if (data.difficultyTimer >= 30) {
      data.difficultyTimer = 0;
      data.tier += 1;
      setDifficultyTier(data.tier);

      data.zones.forEach(z => (z.baseRadius = Math.min(950, z.baseRadius * 1.08)));

      if (data.macrophages.length < 35) {
        const id = data.macrophages.length;
        data.macrophages.push({
          id,
          x: wrapCoord(p.x + (Math.random() - 0.5) * 1800, WORLD_SIZE),
          y: wrapCoord(p.y + (Math.random() - 0.5) * 1800, WORLD_SIZE),
          type: id % 2 === 0 ? 'TRACKER' : 'SENTINEL',
          radius: id % 2 === 0 ? 32 : 46,
          baseSpeed: (id % 2 === 0 ? 2.5 : 1.4) * (1 + (data.currentLevel - 1) * 0.15)
        });
      }
    }

    data.zones.forEach(z => {
      const pulseHarmonic = Math.sin(time * z.pulseSpeed + z.harmOffset) * 0.12;
      const breathingWave = Math.cos(time * z.pulseSpeed * 0.5 + z.harmOffset) * 0.06;
      z.currentRadius = z.baseRadius * (1 + pulseHarmonic + breathingWave);
    });

    if (data.sporeCooldownTimer > 0) {
      data.sporeCooldownTimer = Math.max(0, data.sporeCooldownTimer - dt);
      setSporeCooldown(Math.ceil(data.sporeCooldownTimer));
    }

    Object.keys(data.buffs).forEach(key => {
      const k = key as keyof typeof data.buffs;
      if (data.buffs[k] > 0) {
        data.buffs[k] = Math.max(0, data.buffs[k] - dt);
      }
    });

    data.plasmidSpawnTimer += dt;
    if (data.plasmidSpawnTimer >= 75) {
      spawnPlasmids();
      data.plasmidSpawnTimer = 0;
    }

    let speedMult = 1.0;
    if (data.buffs.flagellum > 0 || data.buffs.super_bact > 0) speedMult = 2.2;

    const maxSpeed = 4.0 * speedMult;
    const accel = 0.25;
    const friction = 0.94;

    const inputX = data.touch.vectorX;
    const inputY = data.touch.vectorY;

    if (inputX !== 0 || inputY !== 0) {
      p.vx += inputX * accel * speedMult;
      p.vy += inputY * accel * speedMult;
      p.angle = Math.atan2(inputY, inputX);
      p.flagellaPhase += 0.35 * speedMult;
    } else {
      p.flagellaPhase += 0.08;
    }

    const curSpeed = Math.hypot(p.vx, p.vy);
    if (curSpeed > maxSpeed) {
      p.vx = (p.vx / curSpeed) * maxSpeed;
      p.vy = (p.vy / curSpeed) * maxSpeed;
    }

    p.vx *= friction;
    p.vy *= friction;
    p.x = wrapCoord(p.x + p.vx, WORLD_SIZE);
    p.y = wrapCoord(p.y + p.vy, WORLD_SIZE);

    data.clones.forEach((clone, idx) => {
      clone.x = wrapCoord(clone.x + clone.vx, WORLD_SIZE);
      clone.y = wrapCoord(clone.y + clone.vy, WORLD_SIZE);
      clone.lifeTimer -= dt;
      if (clone.lifeTimer <= 0) data.clones.splice(idx, 1);
    });

    const isFullyImmune = p.invulnerableTimer > 0 || data.buffs.super_bact > 0;

    // Dano de Zonas com Gradiente Radial
    data.zones.forEach(zone => {
      const { dist } = getWrappedDelta(p.x, p.y, zone.x, zone.y, WORLD_SIZE);
      if (dist < zone.currentRadius) {
        let isImmune = isFullyImmune;
        if (zone.type === 'thermal' && data.buffs.thermal_res > 0) isImmune = true;
        if (zone.type === 'o2' && data.buffs.catalase_sod > 0) isImmune = true;
        if (zone.type === 'acid' && data.buffs.ph_res > 0) isImmune = true;

        if (!isImmune) {
          const proximityRatio = Math.max(0, 1 - (dist / zone.currentRadius));
          const scaledDamage = 8 + (proximityRatio * 30);
          p.hp -= scaledDamage * dt;
        }
      }
    });

    // Dano das Hifas
    data.hyphae.forEach(h => {
      const { dist } = getWrappedDelta(p.x, p.y, h.x, h.y, WORLD_SIZE);
      if (dist < p.radius + 70) {
        if (!isFullyImmune) {
          p.hp -= 18 * dt;
        }
      }
    });

    // Nutrientes
    data.nutrients.forEach((n, idx) => {
      const { dist } = getWrappedDelta(p.x, p.y, n.x, n.y, WORLD_SIZE);
      if (dist < p.radius + n.radius) {
        data.nutrients.splice(idx, 1);
        p.biomass = Math.min(100, p.biomass + 2.5);
        data.score += 50;
        data.stats.nutrientsCollected += 1;

        data.nutrients.push({
          x: wrapCoord(p.x + (Math.random() - 0.5) * 2200, WORLD_SIZE),
          y: wrapCoord(p.y + (Math.random() - 0.5) * 2200, WORLD_SIZE),
          radius: 4 + Math.random() * 4,
          color: Math.random() > 0.4 ? '#ffea00' : '#4cc9f0'
        });
      }
    });

    // Plasmídeos
    data.plasmids.forEach((plasmid, idx) => {
      const { dist } = getWrappedDelta(p.x, p.y, plasmid.x, plasmid.y, WORLD_SIZE);
      if (dist < p.radius + plasmid.radius) {
        data.plasmids.splice(idx, 1);
        data.score += 250;
        data.stats.plasmidsAbsorbed += 1;

        if (plasmid.type === 'flagellum') data.buffs.flagellum = 30;
        if (plasmid.type === 'catalase_sod') data.buffs.catalase_sod = 60;
        if (plasmid.type === 'thermal_res') data.buffs.thermal_res = 60;
        if (plasmid.type === 'ph_res') data.buffs.ph_res = 60;
        if (plasmid.type === 'capsule') data.buffs.capsule = 15;
        if (plasmid.type === 'super_bact') {
          data.buffs.super_bact = 20;
          data.buffs.flagellum = 20;
        }
      }
    });

    // Macrófagos
    const speedDifficultyMultiplier = (1 + (data.tier - 1) * 0.12) * (1 + (data.currentLevel - 1) * 0.08);
    const hasCapsule = data.buffs.capsule > 0 || isFullyImmune;

    data.macrophages.forEach(m => {
      let targetX = p.x;
      let targetY = p.y;
      let isChasing = !hasCapsule;

      if (data.clones.length > 0) {
        targetX = data.clones[0].x;
        targetY = data.clones[0].y;
        isChasing = true;
      }

      let moveVx = 0;
      let moveVy = 0;

      if (isChasing) {
        const { dx, dy } = getWrappedDelta(targetX, targetY, m.x, m.y, WORLD_SIZE);
        const angle = Math.atan2(dy, dx);
        const currentSpeed = m.baseSpeed * speedDifficultyMultiplier;
        moveVx = Math.cos(angle) * currentSpeed;
        moveVy = Math.sin(angle) * currentSpeed;
      }

      data.zones.forEach(zone => {
        const { dx, dy, dist } = getWrappedDelta(m.x, m.y, zone.x, zone.y, WORLD_SIZE);
        const safeRadius = zone.currentRadius + m.radius + 20;

        if (dist < safeRadius && dist > 0) {
          const pushAngle = Math.atan2(dy, dx);
          const pushForce = ((safeRadius - dist) / safeRadius) * 5.0;
          moveVx += Math.cos(pushAngle) * pushForce;
          moveVy += Math.sin(pushAngle) * pushForce;
        }
      });

      m.x = wrapCoord(m.x + moveVx, WORLD_SIZE);
      m.y = wrapCoord(m.y + moveVy, WORLD_SIZE);

      const { dist } = getWrappedDelta(p.x, p.y, m.x, m.y, WORLD_SIZE);
      if (dist < p.radius + m.radius) {
        if (data.buffs.super_bact > 0) {
          m.x = wrapCoord(p.x + (Math.random() - 0.5) * 3000, WORLD_SIZE);
          m.y = wrapCoord(p.y + (Math.random() - 0.5) * 3000, WORLD_SIZE);
          data.score += 1000;
          data.stats.macrophagesEliminated += 1;
        } else if (!isFullyImmune && !hasCapsule) {
          p.hp -= (22 + data.currentLevel * 2) * dt;
        }
      }
    });

    data.score += Math.floor(10 * dt);

    if (p.hp <= 0) {
      if (data.spores > 0) {
        data.spores -= 1;
        p.isDormant = true;
        p.dormantTimeRemaining = 5.0;
      } else {
        setGameState('GAMEOVER');
        if (data.score > highScore) {
          setHighScore(data.score);
          localStorage.setItem('vdb_highscore', String(data.score));
        }
      }
    }

    setHp(Math.max(0, Math.floor(p.hp)));
    setBiomass(Math.floor(p.biomass));
    setScore(data.score);
    setSpores(data.spores);
    setSurvivalTime(Math.floor(totalElapsed));
    setActiveBuffs({ ...data.buffs });
  };

  const render = (time: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);
    const data = gameData.current;
    const p = data.player;

    const theme = LEVEL_THEMES[(currentLevel - 1) % LEVEL_THEMES.length];

    ctx.save();
    ctx.clearRect(0, 0, width, height);

    // Fundo Biológico Conforme Tema do Nível
    const bgGrad = ctx.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, Math.max(width, height));
    bgGrad.addColorStop(0, theme.bgCenter);
    bgGrad.addColorStop(1, theme.bgOuter);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Hemácias em Paralaxe Estável
    data.erythrocytes.forEach(e => {
      const { dx, dy } = getWrappedDelta(e.x, e.y, p.x, p.y, WORLD_SIZE);
      const renderX = width / 2 + dx * e.z;
      const renderY = height / 2 + dy * e.z;

      if (renderX < -100 || renderX > width + 100 || renderY < -100 || renderY > height + 100) return;

      ctx.save();
      ctx.translate(renderX, renderY);
      ctx.scale(e.z, e.z);
      ctx.rotate(e.rotation);

      const rGrad = ctx.createRadialGradient(-e.radius * 0.3, -e.radius * 0.3, 2, 0, 0, e.radius);
      rGrad.addColorStop(0, theme.erythrocyteInner);
      rGrad.addColorStop(0.75, theme.erythrocyteMid);
      rGrad.addColorStop(1, theme.erythrocyteOuter);

      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius, e.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 0.35, e.radius * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    ctx.save();
    ctx.translate(width / 2, height / 2);

    // Zonas Ambientais
    data.zones.forEach(z => {
      const { dx, dy } = getWrappedDelta(z.x, z.y, p.x, p.y, WORLD_SIZE);
      if (Math.hypot(dx, dy) > z.currentRadius + Math.max(width, height)) return;

      ctx.save();
      ctx.translate(dx, dy);

      const zoneGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, z.currentRadius);
      zoneGrad.addColorStop(0, z.border);
      zoneGrad.addColorStop(0.35, z.color);
      zoneGrad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = zoneGrad;
      ctx.strokeStyle = z.border;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = z.border;
      ctx.shadowBlur = 18;

      ctx.beginPath();
      const nodeCount = 32;
      for (let i = 0; i < nodeCount; i++) {
        const theta = (i / nodeCount) * Math.PI * 2;
        const wave1 = Math.sin(theta * 5 + time * 0.0035 + z.harmOffset) * (z.currentRadius * 0.06);
        const wave2 = Math.cos(theta * 3 - time * 0.002) * (z.currentRadius * 0.04);
        const rad = z.currentRadius + wave1 + wave2;
        const px = Math.cos(theta) * rad;
        const py = Math.sin(theta) * rad;

        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = z.border;
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(z.name, 0, -z.currentRadius - 16);
      ctx.restore();
    });

    // Hifas Fúngicas
    data.hyphae.forEach(h => {
      const { dx, dy } = getWrappedDelta(h.x, h.y, p.x, p.y, WORLD_SIZE);
      if (Math.abs(dx) > width || Math.abs(dy) > height) return;

      ctx.save();
      ctx.translate(dx, dy);
      const pulse = Math.sin(time * 0.003 + h.pulseOffset) * 0.3 + 0.7;

      ctx.shadowColor = 'rgba(165, 243, 252, 0.8)';
      ctx.shadowBlur = 14 * pulse;

      h.branches.forEach((b: any) => {
        let curX = 0;
        let curY = 0;
        const segLen = b.length / b.septaCount;

        for (let s = 0; s < b.septaCount; s++) {
          const nextX = curX + Math.cos(b.angle) * segLen;
          const nextY = curY + Math.sin(b.angle) * segLen;

          ctx.strokeStyle = 'rgba(224, 242, 254, 0.95)';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(curX, curY);
          ctx.lineTo(nextX, nextY);
          ctx.stroke();

          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 2;
          const perpAngle = b.angle + Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(nextX - Math.cos(perpAngle) * 4, nextY - Math.sin(perpAngle) * 4);
          ctx.lineTo(nextX + Math.cos(perpAngle) * 4, nextY + Math.sin(perpAngle) * 4);
          ctx.stroke();

          curX = nextX;
          curY = nextY;
        }
      });
      ctx.restore();
    });

    // Nutrientes
    data.nutrients.forEach(n => {
      const { dx, dy } = getWrappedDelta(n.x, n.y, p.x, p.y, WORLD_SIZE);
      if (Math.abs(dx) > width / 2 + 50 || Math.abs(dy) > height / 2 + 50) return;

      ctx.fillStyle = n.color;
      ctx.shadowColor = n.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(dx, dy, n.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    // Plasmídeos
    data.plasmids.forEach(pl => {
      const { dx, dy } = getWrappedDelta(pl.x, pl.y, p.x, p.y, WORLD_SIZE);
      if (Math.abs(dx) > width / 2 + 50 || Math.abs(dy) > height / 2 + 50) return;

      ctx.save();
      ctx.translate(dx, dy);
      const color = pl.type === 'super_bact' ? '#ff0055' : pl.type === 'catalase_sod' ? '#00f5d4' : '#fee440';
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;

      ctx.beginPath();
      ctx.ellipse(0, 0, pl.radius, pl.radius * 0.45, time * 0.002, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pl.radius * 0.7, 0, 3, 0, Math.PI * 2);
      ctx.arc(-pl.radius * 0.7, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Macrófagos
    data.macrophages.forEach(m => {
      const { dx, dy } = getWrappedDelta(m.x, m.y, p.x, p.y, WORLD_SIZE);
      if (Math.abs(dx) > width / 2 + 100 || Math.abs(dy) > height / 2 + 100) return;

      ctx.save();
      ctx.translate(dx, dy);

      const mGrad = ctx.createRadialGradient(-m.radius * 0.25, -m.radius * 0.25, 4, 0, 0, m.radius * 1.25);
      mGrad.addColorStop(0, '#7b2cbf');
      mGrad.addColorStop(0.5, '#480ca8');
      mGrad.addColorStop(0.85, '#240046');
      mGrad.addColorStop(1, '#10002b');

      ctx.fillStyle = mGrad;
      ctx.strokeStyle = '#c77dff';
      ctx.lineWidth = 3.5;

      ctx.beginPath();
      const points = 28;
      for (let i = 0; i < points; i++) {
        const a = (i / points) * Math.PI * 2;
        const wave1 = Math.sin(a * 4 + time * 0.0025) * (m.radius * 0.18);
        const wave2 = Math.cos(a * 7 - time * 0.004) * (m.radius * 0.08);
        const rad = m.radius + wave1 + wave2;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;

        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 158, 244, 0.4)';
      ctx.beginPath();
      ctx.arc(-m.radius * 0.15, -m.radius * 0.1, m.radius * 0.25, 0, Math.PI * 2);
      ctx.arc(m.radius * 0.15, -m.radius * 0.05, m.radius * 0.22, 0, Math.PI * 2);
      ctx.arc(0, m.radius * 0.18, m.radius * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Clones
    data.clones.forEach(clone => {
      const { dx, dy } = getWrappedDelta(clone.x, clone.y, p.x, p.y, WORLD_SIZE);
      ctx.save();
      ctx.translate(dx, dy);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, clone.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // RENDERIZAR JOGADOR
    if (p.isDormant) {
      ctx.save();
      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#00f5d4';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#06d6a0';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.rotate(p.angle);

      if (p.invulnerableTimer > 0) {
        ctx.strokeStyle = `rgba(0, 245, 212, ${0.4 + Math.sin(time * 0.015) * 0.3})`;
        ctx.lineWidth = 5;
        ctx.shadowColor = '#00f5d4';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.save();
      ctx.strokeStyle = theme.cellOutline;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-p.radius, 0);
      for (let i = 0; i < 45; i += 3) {
        const wave = Math.sin(i * 0.35 - p.flagellaPhase) * (8 + i * 0.25);
        ctx.lineTo(-p.radius - i * 1.6, wave);
      }
      ctx.stroke();
      ctx.restore();

      if (data.buffs.capsule > 0 || data.buffs.super_bact > 0) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(-p.radius * 1.35, -p.radius * 0.85, p.radius * 2.7, p.radius * 1.7, p.radius * 0.8);
        } else {
          ctx.rect(-p.radius * 1.35, -p.radius * 0.85, p.radius * 2.7, p.radius * 1.7);
        }
        ctx.fill();
        ctx.stroke();
      }

      const wallThickness = (p.hp / 100) * 6.5;
      const cytoAlpha = Math.max(0.2, (p.hp / 100));

      const cytoGrad = ctx.createRadialGradient(0, 0, 5, 0, 0, p.radius);
      cytoGrad.addColorStop(0, theme.cellFill);
      cytoGrad.addColorStop(1, 'rgba(15, 23, 42, 0.6)');
      ctx.fillStyle = cytoGrad;

      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(-p.radius, -p.radius * 0.55, p.radius * 2, p.radius * 1.1, p.radius * 0.55);
      } else {
        ctx.rect(-p.radius, -p.radius * 0.55, p.radius * 2, p.radius * 1.1);
      }
      ctx.fill();

      if (wallThickness > 0.3) {
        ctx.strokeStyle = data.buffs.super_bact > 0 ? '#ff0055' : theme.cellOutline;
        ctx.lineWidth = wallThickness;
        ctx.stroke();
      }

      ctx.fillStyle = '#ffb703';
      p.inclusions.forEach(inc => {
        const ix = Math.cos(inc.angle) * (p.radius * 0.6 * inc.dist);
        const iy = Math.sin(inc.angle) * (p.radius * 0.35 * inc.dist);
        ctx.beginPath();
        ctx.arc(ix, iy, inc.size, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.strokeStyle = '#f1fa8c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      p.nucleoidSeed.forEach((seedAngle, idx) => {
        const wobble = Math.sin(time * 0.003 + seedAngle) * 4;
        const nx = Math.cos(seedAngle) * (14 + wobble);
        const ny = Math.sin(seedAngle) * (8 + wobble);
        if (idx === 0) ctx.moveTo(nx, ny);
        else ctx.lineTo(nx, ny);
      });
      ctx.closePath();
      ctx.stroke();

      if (data.spores > 0) {
        ctx.save();
        ctx.translate(p.radius * 0.45, 0);
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#00f5d4';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#00f5d4';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#5eead4';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    ctx.restore();
    ctx.restore();

    // Joystick Virtual
    const touch = data.touch;
    if (touch.active) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(touch.startX, touch.startY, 55, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(6, 214, 160, 0.65)';
      ctx.beginPath();
      ctx.arc(touch.currX, touch.currY, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const levelProgressScore = score - gameData.current.scoreAtLevelStart;

  return (
    <div style={styles.container}>
      <canvas
        ref={canvasRef}
        style={styles.canvas}
        onTouchStart={e => handlePointerDown(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={e => handlePointerMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handlePointerUp}
        onMouseDown={e => handlePointerDown(e.clientX, e.clientY)}
        onMouseMove={e => handlePointerMove(e.clientX, e.clientY)}
        onMouseUp={handlePointerUp}
      />

      {respawnTimer !== null && (
        <div style={styles.respawnOverlay}>
          <div style={styles.respawnBox}>
            <h2 style={{ color: '#00f5d4', margin: 0, fontSize: '1.5rem' }}>GERMINAÇÃO DO ENDÓSPORO</h2>
            <p style={{ color: '#e2e8f0', fontSize: '0.9rem', margin: '8px 0' }}>Reconstruindo parede celular...</p>
            <div style={{ fontSize: '3rem', fontWeight: 'bold', color: '#f1fa8c' }}>{respawnTimer}s</div>
            <small style={{ color: '#94a3b8' }}>+5s de Imunidade ao ressurgir</small>
          </div>
        </div>
      )}

      {gameState === 'PLAYING' && (
        <div style={styles.hudContainer}>
          <div style={styles.hudTopRow}>
            <div>
              <h1 style={styles.gameTitle}>Vida de Bactéria</h1>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <span style={styles.levelBadge}>Nível {currentLevel}: {LEVEL_THEMES[(currentLevel - 1) % LEVEL_THEMES.length].name}</span>
                <span style={styles.phaseBadge}>{growthPhase}</span>
              </div>
            </div>
            <div style={styles.statsPanel}>
              <div>🏆 Score: {score}</div>
              <div>🎯 Meta do Nível: {levelProgressScore} / {POINTS_PER_LEVEL}</div>
              <div>⭐ Recorde: {highScore}</div>
              <div>🛡️ Esporos: {spores}</div>
            </div>
          </div>

          <div style={styles.barsContainer}>
            <div style={styles.barWrapper}>
              <span style={styles.barLabel}>Progresso para Concluir Nível ({Math.min(100, Math.floor((levelProgressScore / POINTS_PER_LEVEL) * 100))}%)</span>
              <div style={styles.barBg}>
                <div style={{ ...styles.barFill, width: `${Math.min(100, (levelProgressScore / POINTS_PER_LEVEL) * 100)}%`, backgroundColor: '#38bdf8' }} />
              </div>
            </div>
            <div style={styles.barWrapper}>
              <span style={styles.barLabel}>Parede Celular / Peptideoglicano ({hp}%)</span>
              <div style={styles.barBg}>
                <div style={{ ...styles.barFill, width: `${hp}%`, backgroundColor: hp > 30 ? '#06d6a0' : '#e63946' }} />
              </div>
            </div>
            <div style={styles.barWrapper}>
              <span style={styles.barLabel}>Biomassa Acumulada ({biomass}%)</span>
              <div style={styles.barBg}>
                <div style={{ ...styles.barFill, width: `${biomass}%`, backgroundColor: '#ffb703' }} />
              </div>
            </div>
          </div>

          <div style={styles.buffsRow}>
            {gameData.current.player.invulnerableTimer > 0 && (
              <span style={{ ...styles.buffChip, borderColor: '#00f5d4', color: '#00f5d4' }}>
                ✨ Invulnerabilidade ({Math.ceil(gameData.current.player.invulnerableTimer)}s)
              </span>
            )}
            {activeBuffs.super_bact > 0 && <span style={styles.buffChip}>☣️ Super Bactéria ({Math.ceil(activeBuffs.super_bact)}s)</span>}
            {activeBuffs.flagellum > 0 && <span style={styles.buffChip}>⚡ Flagelo Ativo ({Math.ceil(activeBuffs.flagellum)}s)</span>}
            {activeBuffs.catalase_sod > 0 && <span style={styles.buffChip}>🛡️ Catalase/SOD ({Math.ceil(activeBuffs.catalase_sod)}s)</span>}
            {activeBuffs.thermal_res > 0 && <span style={styles.buffChip}>🔥 Resist. Térmica ({Math.ceil(activeBuffs.thermal_res)}s)</span>}
            {activeBuffs.ph_res > 0 && <span style={styles.buffChip}>🧪 Tolerância pH ({Math.ceil(activeBuffs.ph_res)}s)</span>}
            {activeBuffs.capsule > 0 && <span style={styles.buffChip}>🟣 Cápsula Antifagocítica ({Math.ceil(activeBuffs.capsule)}s)</span>}
          </div>
        </div>
      )}

      {/* MODAL DE RESUMO DE NÍVEL (5000 PONTOS) */}
      {gameState === 'LEVEL_SUMMARY' && (
        <div style={styles.overlay}>
          <div style={styles.card}>
            <div style={{ fontSize: '2.5rem', marginBottom: 6 }}>🧬</div>
            <h2 style={{ color: '#38bdf8', fontSize: '1.75rem', margin: '0 0 4px 0' }}>NÍVEL {currentLevel} CONCLUÍDO!</h2>
            <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginBottom: 16 }}>
              A colônia sobreviveu com sucesso e proliferou no ambiente.
            </p>

            <div style={styles.summaryStatsGrid}>
              <div style={styles.summaryStatItem}>
                <span style={styles.summaryStatLabel}>Nutrientes Absorvidos</span>
                <strong style={styles.summaryStatVal}>{levelStats.nutrientsCollected}</strong>
              </div>
              <div style={styles.summaryStatItem}>
                <span style={styles.summaryStatLabel}>Plasmídeos Integrados</span>
                <strong style={styles.summaryStatVal}>{levelStats.plasmidsAbsorbed}</strong>
              </div>
              <div style={styles.summaryStatItem}>
                <span style={styles.summaryStatLabel}>Macrófagos Lisados</span>
                <strong style={styles.summaryStatVal}>{levelStats.macrophagesEliminated}</strong>
              </div>
              <div style={styles.summaryStatItem}>
                <span style={styles.summaryStatLabel}>Fissões Binárias</span>
                <strong style={styles.summaryStatVal}>{levelStats.fissionsPerformed}</strong>
              </div>
              <div style={styles.summaryStatItem}>
                <span style={styles.summaryStatLabel}>Esporos Criados</span>
                <strong style={styles.summaryStatVal}>{levelStats.sporesFormed}</strong>
              </div>
              <div style={styles.summaryStatItem}>
                <span style={styles.summaryStatLabel}>Tempo no Nível</span>
                <strong style={styles.summaryStatVal}>{levelStats.levelDuration}s</strong>
              </div>
            </div>

            <div style={styles.nextLevelPreview}>
              <span style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>Próximo Microambiente:</span>
              <strong style={{ color: '#06d6a0', fontSize: '0.95rem' }}>
                {LEVEL_THEMES[currentLevel % LEVEL_THEMES.length].name}
              </strong>
              <small style={{ color: '#f87171', fontSize: '0.75rem', marginTop: 2 }}>
                ⚠️ Ameaça imune aumentada (+18% velocidade & densidade de macrófagos)
              </small>
            </div>

            <button style={styles.playButton} onClick={advanceToNextLevel}>
              AVANÇAR PARA O NÍVEL {currentLevel + 1}
            </button>
          </div>
        </div>
      )}

      {gameState === 'PLAYING' && (
        <div style={styles.actionButtonsContainer}>
          <button
            style={{
              ...styles.bioButton,
              opacity: hp <= 25 && biomass >= 30 ? 1 : 0.45,
              borderColor: '#00f5d4'
            }}
            onClick={handleBinaryFission}
          >
            <strong>FISSÃO BINÁRIA</strong>
            <small>Vida ≤25% & Bio ≥30</small>
          </button>

          <button
            style={{
              ...styles.bioButton,
              opacity: biomass >= 40 && sporeCooldown === 0 ? 1 : 0.45,
              borderColor: '#ffb703'
            }}
            onClick={handleSporulation}
          >
            <strong>FORMAR ESPORO</strong>
            <small>{sporeCooldown > 0 ? `CD: ${sporeCooldown}s` : '50% Biomassa'}</small>
          </button>
        </div>
      )}

      {gameState === 'MENU' && (
        <div style={styles.overlay}>
          <div style={styles.card}>
            <h1 style={styles.menuTitle}>VIDA DE BACTÉRIA</h1>
            <p style={styles.menuText}>
              Sobreviva na corrente sanguínea como um microrganismo procarionte. Desvie dos macrófagos, absorva nutrientes e alcance 5.000 pontos para evoluir e avançar de microambiente tecidual.
            </p>
            <button style={styles.playButton} onClick={initGame}>
              INICIAR COLÔNIA
            </button>
          </div>
        </div>
      )}

      {gameState === 'GAMEOVER' && (
        <div style={styles.overlay}>
          <div style={styles.card}>
            <h2 style={{ color: '#e63946', fontSize: '2rem', marginBottom: 10 }}>LISE CELULAR TOTAL</h2>
            <p style={styles.menuText}>Sua parede de peptideoglicano rompeu por completo no Nível {currentLevel}.</p>
            <div style={styles.scoreBoard}>
              <div>Pontuação Final: <strong>{score}</strong></div>
              <div>Tempo Sobrevivido: <strong>{survivalTime}s</strong></div>
              <div>Recorde Histórico: <strong>{highScore}</strong></div>
            </div>
            <button style={styles.playButton} onClick={initGame}>
              JOGAR NOVAMENTE
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const styles: { [key: string]: React.CSSProperties } = {
  container: {
    position: 'relative',
    width: '100vw',
    height: '100vh',
    overflow: 'hidden',
    backgroundColor: '#000',
    userSelect: 'none',
    touchAction: 'none'
  },
  canvas: {
    display: 'block',
    width: '100%',
    height: '100%'
  },
  hudContainer: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    pointerEvents: 'none'
  },
  hudTopRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    color: '#fff',
    textShadow: '0 2px 4px rgba(0,0,0,0.8)'
  },
  gameTitle: {
    fontSize: '1.25rem',
    fontWeight: 'bold',
    margin: 0,
    color: '#06d6a0'
  },
  levelBadge: {
    fontSize: '0.75rem',
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
    padding: '2px 8px',
    borderRadius: 4,
    border: '1px solid #38bdf8',
    color: '#38bdf8',
    display: 'inline-block'
  },
  phaseBadge: {
    fontSize: '0.75rem',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: '2px 8px',
    borderRadius: 4,
    border: '1px solid #06d6a0',
    color: '#f1fa8c',
    display: 'inline-block'
  },
  statsPanel: {
    fontSize: '0.8rem',
    textAlign: 'right',
    display: 'flex',
    flexDirection: 'column',
    gap: 2
  },
  barsContainer: {
    marginTop: 8,
    display: 'flex',
    flexDirection: 'column',
    gap: 6
  },
  barWrapper: {
    width: '100%',
    maxWidth: 280
  },
  barLabel: {
    fontSize: '0.7rem',
    color: '#e0e0e0',
    fontWeight: 'bold',
    textShadow: '0 1px 2px rgba(0,0,0,0.9)'
  },
  barBg: {
    height: 10,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 5,
    overflow: 'hidden',
    border: '1px solid rgba(255,255,255,0.2)'
  },
  barFill: {
    height: '100%',
    transition: 'width 0.2s linear'
  },
  buffsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8
  },
  buffChip: {
    fontSize: '0.75rem',
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    color: '#fff',
    padding: '3px 8px',
    borderRadius: 12,
    border: '1px solid #ff0055'
  },
  actionButtonsContainer: {
    position: 'absolute',
    bottom: 24,
    right: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 12
  },
  bioButton: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    color: '#fff',
    border: '2px solid',
    borderRadius: 12,
    padding: '10px 16px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    cursor: 'pointer',
    touchAction: 'manipulation'
  },
  respawnOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.7)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10
  },
  respawnBox: {
    backgroundColor: '#0f172a',
    border: '2px solid #00f5d4',
    borderRadius: 16,
    padding: 24,
    textAlign: 'center',
    boxShadow: '0 0 25px rgba(0, 245, 212, 0.3)'
  },
  overlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.85)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 20
  },
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 24,
    maxWidth: 440,
    width: '100%',
    textAlign: 'center',
    border: '1px solid #334155'
  },
  menuTitle: {
    color: '#06d6a0',
    fontSize: '1.8rem',
    marginBottom: 12
  },
  menuText: {
    color: '#cbd5e1',
    fontSize: '0.9rem',
    lineHeight: 1.5,
    marginBottom: 20
  },
  summaryStatsGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 10,
    backgroundColor: '#0f172a',
    padding: 14,
    borderRadius: 10,
    marginBottom: 16,
    textAlign: 'left'
  },
  summaryStatItem: {
    display: 'flex',
    flexDirection: 'column'
  },
  summaryStatLabel: {
    fontSize: '0.72rem',
    color: '#94a3b8'
  },
  summaryStatVal: {
    fontSize: '1.1rem',
    color: '#f8fafc'
  },
  nextLevelPreview: {
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    border: '1px dashed #475569',
    borderRadius: 8,
    padding: '10px 12px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    marginBottom: 18
  },
  scoreBoard: {
    backgroundColor: '#0f172a',
    padding: 12,
    borderRadius: 8,
    marginBottom: 20,
    color: '#f8fafc',
    display: 'flex',
    flexDirection: 'column',
    gap: 6
  },
  playButton: {
    backgroundColor: '#06d6a0',
    color: '#0f172a',
    fontWeight: 'bold',
    fontSize: '1rem',
    border: 'none',
    borderRadius: 8,
    padding: '12px 24px',
    width: '100%',
    cursor: 'pointer'
  }
};