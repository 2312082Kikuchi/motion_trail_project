const cameraCanvas = document.getElementById('cameraCanvas');
const cameraCtx = cameraCanvas.getContext('2d');
const trailCanvas = document.getElementById('trailCanvas');
const trailCtx = trailCanvas.getContext('2d');

let personTrails = new Map();
const TRAIL_LIFESPAN = 5000; // 軌跡の寿命を少し長く（5秒）
const MAX_TRAIL_POINTS = 50; // 点の数を減らして滑らかさを優先
const BASE_TRAIL_WIDTH = 5;
const VELOCITY_FACTOR = 0.1;
const GLOW_BLUR = 20;
const PARTICLE_COUNT = 10; // 各点から生成するパーティクルの数
const PARTICLE_SIZE = 2;
const PARTICLE_VELOCITY = 1;
const PARTICLE_DECAY = 0.03;

const DOT_GRID_SPACING = 50;
const DOT_GRID_SIZE = 1;
const DOT_GRID_COLOR = 'rgba(255, 255, 255, 0.05)';

const MARKER_COLORS_PALETTE = [
'#FF007F', '#00FFFF', '#FFFF00', '#00FF00', '#FF8C00',
'#8A2BE2', '#FFD700', '#ADFF2F', '#FF1493', '#1E90FF'
];

let pythonCameraOriginalWidth = 0;
let pythonCameraOriginalHeight = 0;
let backgroundImage = null;
let latestPersonData = [];

function resizeCanvas() {
cameraCanvas.width = window.innerWidth / 2;
cameraCanvas.height = window.innerHeight;
trailCanvas.width = window.innerWidth / 2;
trailCanvas.height = window.innerHeight;
trailCtx.shadowBlur = GLOW_BLUR;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const websocket = new WebSocket('ws://localhost:8765');

websocket.onopen = () => console.log('WebSocket connected');
websocket.onclose = () => console.log('WebSocket disconnected');
websocket.onerror = error => console.error('WebSocket error:', error);

websocket.onmessage = event => {
const payload = JSON.parse(event.data);
const personData = payload.persons || [];
const imageData = payload.image;
pythonCameraOriginalWidth = payload.cam_original_width || pythonCameraOriginalWidth;
pythonCameraOriginalHeight = payload.cam_original_height || pythonCameraOriginalHeight;

latestPersonData = personData;

if (imageData) {
    if (!backgroundImage) backgroundImage = new Image();
    backgroundImage.onload = () => console.log("Background image loaded");
    backgroundImage.src = 'data:image/jpeg;base64,' + imageData;
}

const currentTime = Date.now();
const activePersonIds = new Set(personData.map(p => p.id));
personTrails.forEach((trail, id) => {
    if (!activePersonIds.has(id)) {
        trail.forEach(p => p.timestamp = currentTime - TRAIL_LIFESPAN * 2); // 古い点を削除
    }
});

personData.forEach(person => {
    const id = person.id;
    const adjustedX = (pythonCameraOriginalWidth > 0) ? (person.x / pythonCameraOriginalWidth) * trailCanvas.width : person.x;
    const adjustedY = (pythonCameraOriginalHeight > 0) ? (person.y / pythonCameraOriginalHeight) * trailCanvas.height : person.y;

    if (!personTrails.has(id)) personTrails.set(id, []);
    const trail = personTrails.get(id);
    const lastPoint = trail.length > 0 ? trail.at(-1) : null;
    const velocity = lastPoint ? Math.sqrt((adjustedX - lastPoint.x)**2 + (adjustedY - lastPoint.y)**2) / (currentTime - lastPoint.timestamp + 1) : 0;

    trail.push({ x: adjustedX, y: adjustedY, timestamp: currentTime, velocity: velocity, particles: [] });
    while (trail.length > MAX_TRAIL_POINTS) trail.shift();

    // パーティクルを生成
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        trail.at(-1).particles.push({
            x: adjustedX,
            y: adjustedY,
            vx: (Math.random() - 0.5) * PARTICLE_VELOCITY,
            vy: (Math.random() - 0.5) * PARTICLE_VELOCITY,
            alpha: 1
        });
    }
});
};

function drawDotGrid() {
trailCtx.fillStyle = DOT_GRID_COLOR;
trailCtx.shadowBlur = 0;
for (let x = DOT_GRID_SPACING / 2; x < trailCanvas.width; x += DOT_GRID_SPACING) {
for (let y = DOT_GRID_SPACING / 2; y < trailCanvas.height; y += DOT_GRID_SPACING) {
trailCtx.beginPath();
trailCtx.arc(x, y, DOT_GRID_SIZE, 0, Math.PI * 2);
trailCtx.fill();
}
}
trailCtx.shadowBlur = GLOW_BLUR;
}

function drawTrail(trail, color) {
if (trail.length < 2) return;

trailCtx.lineWidth = BASE_TRAIL_WIDTH;
trailCtx.lineCap = 'round';
trailCtx.lineJoin = 'round';
trailCtx.shadowColor = color;

trailCtx.beginPath();
trail.forEach((p, i) => {
    const alpha = 1 - (Date.now() - p.timestamp) / TRAIL_LIFESPAN;
    if (alpha <= 0) return;

    const width = BASE_TRAIL_WIDTH + p.velocity * VELOCITY_FACTOR;
    trailCtx.lineWidth = width * alpha;
    trailCtx.strokeStyle = `rgba(${color.slice(4, -1)}, ${alpha})`; // 軌跡に透明度

    if (i === 0) {
        trailCtx.moveTo(p.x, p.y);
    } else {
        const prev = trailCtx.getLastPoint();
        const midX = (prev.x + p.x) / 2;
        const midY = (prev.y + p.y) / 2;
        trailCtx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    }

    // パーティクルを描画
    p.particles.forEach(particle => {
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.alpha -= PARTICLE_DECAY;
        if (particle.alpha > 0) {
            trailCtx.fillStyle = `rgba(255, 255, 255, ${particle.alpha})`;
            trailCtx.shadowBlur = 5;
            trailCtx.shadowColor = 'white';
            trailCtx.beginPath();
            trailCtx.arc(particle.x, particle.y, PARTICLE_SIZE * particle.alpha, 0, Math.PI * 2);
            trailCtx.fill();
            trailCtx.shadowBlur = GLOW_BLUR;
            trailCtx.shadowColor = color;
        }
    });
    p.particles = p.particles.filter(part => part.alpha > 0);
});
trailCtx.stroke();
}

function animate() {
cameraCtx.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);
trailCtx.clearRect(0, 0, trailCanvas.width, trailCanvas.height);
trailCtx.fillStyle = '#000033'; // 紺色の背景を維持
trailCtx.fillRect(0, 0, trailCanvas.width, trailCanvas.height);
drawDotGrid();

if (backgroundImage && backgroundImage.complete) {
    const imgRatio = backgroundImage.width / backgroundImage.height;
    const canvasRatio = cameraCanvas.width / cameraCanvas.height;
    let drawWidth, drawHeight, offsetX, offsetY;
    if (imgRatio > canvasRatio) {
        drawWidth = cameraCanvas.width;
        drawHeight = cameraCanvas.width / imgRatio;
        offsetX = 0;
        offsetY = (cameraCanvas.height - drawHeight) / 2;
    } else {
        drawHeight = cameraCanvas.height;
        drawWidth = cameraCanvas.height * imgRatio;
        offsetY = 0;
        offsetX = (cameraCanvas.width - drawWidth) / 2;
    }
    cameraCtx.drawImage(backgroundImage, offsetX, offsetY, drawWidth, drawHeight);
}

latestPersonData.forEach(person => {
    const id = person.id;
    const adjustedX = (pythonCameraOriginalWidth > 0) ? (person.x / pythonCameraOriginalWidth) * cameraCanvas.width : person.x;
    const adjustedY = (pythonCameraOriginalHeight > 0) ? (person.y / pythonCameraOriginalHeight) * cameraCanvas.height : person.y;
    const color = MARKER_COLORS_PALETTE.at(id % MARKER_COLORS_PALETTE.length);

    // カメラ映像に枠とIDを描画（以前のコードを参考に）
    const imgRatio = backgroundImage ? backgroundImage.width / backgroundImage.height : 1;
    const canvasRatio = cameraCanvas.width / cameraCanvas.height;
    let displayedImgWidth, displayedImgHeight, displayOffsetX, displayOffsetY;
    if (imgRatio > canvasRatio) {
        displayedImgWidth = cameraCanvas.width;
        displayedImgHeight = cameraCanvas.width / imgRatio;
        displayOffsetX = 0;
        displayOffsetY = (cameraCanvas.height - displayedImgHeight) / 2;
    } else {
        displayedImgHeight = cameraCanvas.height;
        displayedImgWidth = cameraCanvas.height * imgRatio;
        displayOffsetY = 0;
        displayOffsetX = (cameraCanvas.width - displayedImgWidth) / 2;
    }
    const scaleX = displayedImgWidth / pythonCameraOriginalWidth;
    const scaleY = displayedImgHeight / pythonCameraOriginalHeight;
    const displayPersonX = (person.x * scaleX) + displayOffsetX;
    const displayPersonY = (person.y * scaleY) + displayOffsetY;
    const boxWidthRatio = 0.08;
    const boxHeightRatio = 0.2;
    const boxWidth = boxWidthRatio * displayedImgWidth;
    const boxHeight = boxHeightRatio * displayedImgHeight;
    const boxX = displayPersonX - (boxWidth / 2);
    const boxY = displayPersonY - (boxHeight / 2);
    cameraCtx.strokeStyle = color;
    cameraCtx.lineWidth = 2;
    cameraCtx.strokeRect(boxX, boxY, boxWidth, boxHeight);
    cameraCtx.fillStyle = color;
    cameraCtx.font = 'bold 18px Arial';
    cameraCtx.textAlign = 'center';
    cameraCtx.textBaseline = 'bottom';
    cameraCtx.fillText(`ID: ${id}`, displayPersonX, boxY - 5);

    const trail = personTrails.get(id);
    if (trail) {
        // 軌跡の色は白に微かなランダムな色を混ぜる
        const trailBaseColor = '255, 255, 255';
        const randomHue = Math.random() * 60 - 30; // -30から30の範囲でランダムな色相変化
        const trailColor = `rgb(${trailBaseColor})`;
        drawTrail(trail, `rgb(${trailBaseColor})`);

        // 現在位置のマーカー
        const depthFactor = 1 - (adjustedY / trailCanvas.height);
        const markerSize = 10 * (0.5 + depthFactor * 0.5);
        const markerAlpha = 0.7 + depthFactor * 0.3;
        trailCtx.beginPath();
        trailCtx.arc(adjustedX, adjustedY, markerSize, 0, Math.PI * 2);
        trailCtx.fillStyle = `rgba(${color.slice(4, -1)}, ${markerAlpha})`;
        trailCtx.shadowColor = color;
        trailCtx.shadowBlur = GLOW_BLUR * 2;
        trailCtx.fill();
        trailCtx.shadowBlur = GLOW_BLUR;
        const fontSize = 16 * (0.5 + depthFactor * 0.5);
        trailCtx.fillStyle = `rgba(255, 255, 255, ${markerAlpha})`;
        trailCtx.font = `bold ${fontSize}px Arial`;
        trailCtx.textAlign = 'center';
        trailCtx.textBaseline = 'middle';
        trailCtx.fillText(id.toString(), adjustedX, adjustedY);
    }
});

requestAnimationFrame(animate);
}

animate();function drawTrail(trail, color) {
    if (trail.length < 2) return;

    trailCtx.lineWidth = BASE_TRAIL_WIDTH;
    trailCtx.lineCap = 'round';
    trailCtx.lineJoin = 'round';
    trailCtx.shadowColor = color;
    
    trailCtx.beginPath();
    
    // 最初の点に移動
    trailCtx.moveTo(trail[0].x, trail[0].y);

    for (let i = 1; i < trail.length; i++) {
        const p = trail[i];
        const alpha = 1 - (Date.now() - p.timestamp) / TRAIL_LIFESPAN;
        if (alpha <= 0) continue;

        const width = BASE_TRAIL_WIDTH + p.velocity * VELOCITY_FACTOR;
        trailCtx.lineWidth = width * alpha;
        trailCtx.strokeStyle = `rgba(${color.slice(4, -1)}, ${alpha})`;
        
        // シンプルな直線を描く
        trailCtx.lineTo(p.x, p.y);

        // このロジックではパーティクルは描画しない
    }
    
    // パスを閉じて描画
    trailCtx.stroke();

    // パーティクルの描画ロジックを drawTrail から削除
    // animate関数内でまとめて管理する方が良い
}
