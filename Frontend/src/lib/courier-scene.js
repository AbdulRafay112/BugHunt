// Round 2 rooms are sorted by challenge position, one repair per question.
export const courierParts = [
  { id: 'oxygen', name: 'Oxygen line' },
  { id: 'navigation', name: 'Navigation dish' },
  { id: 'portEngine', name: 'Port engine' },
  { id: 'canopy', name: 'Cockpit canopy' },
  { id: 'portWing', name: 'Port wing' },
  { id: 'nose', name: 'Nose sensor' },
  { id: 'hatch', name: 'Airlock hatch' },
  { id: 'starboardWing', name: 'Starboard wing' },
  { id: 'starboardEngine', name: 'Starboard engine' },
  { id: 'reactor', name: 'Reactor core' },
];

export function syncCourier(scene, rooms) {
  courierParts.forEach(({ id }, index) => scene?.repair(id, rooms[index]?.cleared ? 1 : 0));
}

export function createCourierScene(sky, canvas, onDeparture, { diagnostics = true } = {}) {
  const background = sky.getContext('2d');
  const context = canvas.getContext('2d');
  if (!background || !context) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const palette = {
    ivory: [233, 246, 250], ink: [19, 45, 65], alloy: [138, 179, 199],
    glass: [42, 213, 243], amber: [255, 171, 38], steel: [74, 107, 129],
    mint: [90, 242, 207], gold: [255, 185, 91], darkGlass: [9, 78, 106],
  };
  const anchors = {};
  const repairDuration = 810;
  const engines = [-1.59, 1.59];
  const stars = Array.from({ length: 185 }, (_, index) => ({
    x: (index * .61803398875) % 1,
    y: (index * .41421356237) % 1,
    distance: (index % 9 + 1) / 9,
    tint: ['#95d8ff', '#e5f5ff', '#9bbcd5', '#ffe4cb'][index % 4],
  }));
  const restored = new Map();
  let selected = 'oxygen';
  let checking = false;
  let launchAt = null;
  let launched = false;
  let orbit = { yaw: -.29, pitch: .66 };
  let drag = null;
  let frameId;
  let skySize;
  let shipSize;
  let lastFrame = -Infinity;
  let projectedHull;

  function fit(element, ctx) {
    const width = element.clientWidth;
    const height = element.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    element.width = Math.round(width * scale);
    element.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    return { width, height };
  }

  function resize() {
    skySize = fit(sky, background);
    shipSize = fit(canvas, context);
    projectedHull = null;
  }

  function starfield(now, thrust) {
    const { width, height } = skySize;
    background.clearRect(0, 0, width, height);
    for (const star of stars) {
      const time = motion.matches ? 0 : now * (.003 + star.distance * .011);
      const travel = thrust * star.distance * 52;
      const x = ((star.x * width - time - travel) % width + width) % width;
      const y = ((star.y * height + (time + travel) * .23) % height + height) % height;
      const pulse = motion.matches ? .83 : .8 + .2 * Math.sin(now * .002 + star.x * 27);
      background.globalAlpha = (.26 + star.distance * .63) * pulse;
      background.strokeStyle = background.fillStyle = star.tint;
      if (thrust > .05) {
        background.lineWidth = 1 + star.distance;
        background.beginPath();
        background.moveTo(x, y);
        background.lineTo(x + thrust * (7 + star.distance * 41), y - thrust * star.distance * 14);
        background.stroke();
      } else {
        background.beginPath();
        background.arc(x, y, .42 + star.distance * 1.35, 0, Math.PI * 2);
        background.fill();
      }
    }
    background.globalAlpha = 1;
  }

  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const mix = (start, end, weight) => start + (end - start) * weight;
  const smooth = t => t * t * (3 - 2 * t);
  const add = (a, b) => a.map((part, index) => part + b[index]);
  const subtract = (a, b) => a.map((part, index) => part - b[index]);
  const scaleVector = (a, scale) => a.map(part => part * scale);
  const dot = (a, b) => a.reduce((sum, part, index) => sum + part * b[index], 0);
  const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
  const average = points => scaleVector(points.reduce(add, [0, 0, 0]), 1 / points.length);

  function model(now) {
    const faces = [];

    function solid(vertices, sides, material, emissive = false) {
      const core = average(vertices);
      for (const side of sides) {
        const points = side.map(index => vertices[index]);
        const center = average(points);
        let normal = cross(subtract(points[1], points[0]), subtract(points[2], points[0]));
        if (dot(normal, subtract(center, core)) < 0) normal = scaleVector(normal, -1);
        normal = scaleVector(normal, 1 / (Math.hypot(...normal) || 1));
        faces.push({ points, center, normal, rgb: palette[material], emissive });
      }
    }

    function tube(rings, material, sides = 10, emissive = false) {
      const vertices = rings.flatMap(([x, y, z, height, width]) =>
        Array.from({ length: sides }, (_, part) => {
          const angle = (part + .5) * Math.PI * 2 / sides;
          return [x, y + Math.cos(angle) * height, z + Math.sin(angle) * width];
        }));
      const count = rings.length;
      const base = Array.from({ length: sides }, (_, index) => index);
      const polygons = [base, base.map(index => index + (count - 1) * sides)];
      for (let ring = 1; ring < count; ring += 1) {
        const from = (ring - 1) * sides;
        for (let part = 0; part < sides; part += 1) {
          const next = (part + 1) % sides;
          polygons.push([from + part, from + next, from + next + sides, from + part + sides]);
        }
      }
      solid(vertices, polygons, material, emissive);
    }

    function plate(outline, deep, material) {
      const top = outline.map(([x, y, z]) => [x, y + deep, z]);
      const indexes = outline.map((_, index) => index);
      const length = indexes.length;
      solid([...outline, ...top], [
        indexes, indexes.map(index => index + length),
        ...indexes.map(index => [index, (index + 1) % length, (index + 1) % length + length, index + length]),
      ], material);
    }


    // A swept crescent hull around a raised, split-glass cockpit.
    tube([[-2.4,-.14,0,.25,.57],[-1.95,-.05,0,.52,.98],[-.84,-.02,0,.62,1.18],
      [.52,-.02,0,.51,.9],[1.59,-.09,0,.34,.55],[2.58,-.08,0,.21,.31],[2.95,-.08,0,.055,.09]], 'ivory', 14);
    tube([[-2.38,-.32,0,.19,.55],[-1.5,-.42,0,.25,.91],[.42,-.36,0,.22,.73],
      [1.68,-.26,0,.12,.49],[2.64,-.12,0,.027,.15]], 'ink', 12);
    const canopy = progress('canopy', now);
    const lift = (1 - canopy) * .56;
    anchors.canopy = [1.31, .68 + lift, .34];
    tube([[.39,.37+lift,0,.25,.46],[.77,.39+lift,0,.48,.67],[1.31,.28+lift,0,.44,.51],
      [2.03,.11+lift,0,.22,.3],[2.37,.02+lift,0,.1,.19]], canopy > .92 ? 'glass' : 'steel', 12);
    tube([[.91,.36+lift,0,.486,.654],[.99,.347+lift,0,.48,.626]], 'darkGlass', 12);
    const nose = progress('nose', now);
    const gap = (1 - nose) * .52;
    anchors.nose = [2.82 + gap, -.08 - gap, 0];
    tube([[2.52+gap,-.08-gap,0,.227,.34],[2.68+gap,-.08-gap,0,.18,.266],
      [2.96+gap,-.08-gap,0,.055,.1]], nose > .92 ? 'amber' : 'steel', 12);

    const hatch = progress('hatch', now);
    const hatchY = .54 + (1 - hatch) * .55;
    anchors.hatch = [-.16, hatchY + .08, .35];
    plate([[-.57,hatchY,-.24],[.25,hatchY,-.24],[.25,hatchY,.46],[-.57,hatchY,.46]],
      .09, hatch > .92 ? 'alloy' : 'ink');
    const reactor = progress('reactor', now);
    const coreY = .35 + (1 - reactor) * .68;
    anchors.reactor = [-1.9, coreY, .42];
    tube([[-2.23,coreY,.24,.21,.34],[-1.58,coreY,.24,.24,.34]], 'ink');
    tube([[-2.09,coreY,.24,.25,.37],[-1.73,coreY,.24,.27,.37]],
      reactor > .92 ? 'mint' : 'amber', 10, reactor > .92);
    for (const side of [-1,1]) {
      const wingId = side < 0 ? 'portWing' : 'starboardWing';
      const deployed = progress(wingId, now);
      // The damaged wing folds in toward the hull along its root.
      const fold = ([x, y, z]) => [x, y + (1 - deployed) * .32 * (Math.abs(z) - .66),
        side * (.66 + (Math.abs(z) - .66) * mix(.52, 1, deployed))];
      anchors[wingId] = fold([-2.22, .21, 2.35 * side]);
      const wing = [[.67,-.29,.66*side],[-.1,-.18,1.53*side],[-1.76,.04,2.37*side],
        [-2.53,.02,2.63*side],[-2.13,-.26,1.66*side],[-1.86,-.35,.66*side]];
      plate(wing.map(fold),.18, deployed > .92 ? 'alloy' : 'steel');
      plate([[-.51,-.003,1.67*side],[-1.78,.22,2.39*side],[-2.53,.2,2.63*side],
        [-2.24,.145,2.07*side]].map(fold),.05, deployed > .92 ? 'amber' : 'ink');
      plate([[-1.52,.19,1.54*side],[-1.83,.2,1.86*side],[-2.17,.17,1.91*side],
        [-2.13,.16,1.64*side]].map(fold),.07,'ink');
    }

    for (const mount of engines) {
      const side = Math.sign(mount);
      const engineId = side < 0 ? 'portEngine' : 'starboardEngine';
      const power = progress(engineId, now);
      plate([[-.41, -.31, .75 * side], [-.75, -.31, 1.68 * side], [-1.87, -.31, 1.67 * side],
        [-1.71, -.31, .76 * side]], .22, 'alloy');
      tube([[-2.24, -.29, mount, .31, .35], [-.63, -.29, mount, .31, .35]], 'ink');
      const offset = side * mix(side < 0 ? 1.18 : .66, 0, power);
      const y = -.3 + mix(side < 0 ? .28 : -.66, 0, power);
      const z = mount + offset;
      anchors[engineId] = [-2.2, y + .32, z];
      tube([[-2.57, y, z, .31, .36], [-2.32, y, z, .4, .457], [-1.42, y, z, .43, .482],
        [-.84, y, z, .32, .36], [-.65, y, z, .21, .23]], 'alloy', 12);
      tube([[-2.38, y, z, .4, .456], [-2.26, y, z, .416, .465]], 'amber', 12);
      tube([[-2.71, y, z, .32, .395], [-2.51, y, z, .351, .399]], 'ink', 12);
      tube([[-2.73, y, z, .23, .282], [-2.71, y, z, .23, .282]], power > .92 ? 'gold' : 'steel', 10, power > .92);
    }

    const oxygen = progress('oxygen', now);
    tube([[-1.46, .2, 1.05, .24, .19], [.39, .2, 1.05, .24, .19]], 'ink', 10);
    for (const [a, b] of [[-1.42, -.94], [-.16, .34]]) {
      tube([[a, .22, 1.14, .14, .138], [b, .22, 1.14, .14, .138]], 'steel', 10);
      tube([[b - .085, .22, 1.14, .175, .16], [b - .006, .22, 1.14, .175, .16]], 'alloy', 10);
    }
    const ox = mix(-1.05, -.54, oxygen);
    const oz = mix(1.58, 1.15, oxygen);
    const oy = mix(.88, .22, oxygen);
    anchors.oxygen = [ox, oy, oz];
    tube([[ox - .37, oy, oz, .13, .15], [ox + .38, oy, oz, .13, .15]], oxygen > .92 ? 'mint' : 'alloy', 10, oxygen > .92);
    for (const offset of [-.32, .29]) {
      tube([[ox + offset, oy, oz, .165, .174], [ox + offset + .065, oy, oz, .165, .174]], 'ivory', 10);
    }

    const navigation = progress('navigation', now);
    const dishHeight = mix(.64, 1.58, navigation);
    anchors.navigation = [-1.06, dishHeight + .15, 0];
    plate([[-1.22, .77, -.16], [-.95, .77, -.16], [-.95, .77, .16], [-1.22, .77, .16]], dishHeight - .76, 'steel');
    const rotation = mix(-1.05, .28, navigation);
    const dish = [[-.24, -.11, -.36], [-.24, -.11, .36], [.15, -.12, .48], [.4, .15, .31],
      [.4, .15, -.31], [.15, -.12, -.48]].map(([x, y, z]) =>
      [-1.07 + x * Math.cos(rotation) + z * Math.sin(rotation), dishHeight + y,
        -x * Math.sin(rotation) + z * Math.cos(rotation)]);
    plate(dish, .105, navigation > .92 ? 'alloy' : 'amber');
    tube([[-1.18, dishHeight + .15, 0, .09, .1], [-.92, dishHeight + .15, 0, .08, .085]],
      navigation > .92 ? 'mint' : 'steel', 8, navigation > .92);
    return faces;
  }

  function progress(id, now) {
    const repair = restored.get(id);
    if (!repair) return 0;
    if (motion.matches) return repair.to;
    return mix(repair.from, repair.to, smooth(clamp((now - repair.start) / repairDuration)));
  }

  function drawShip(now, flight, thrust) {
    const { width, height } = shipSize;
    context.clearRect(0, 0, width, height);
    if (flight === 1) return;
    const yaw = orbit.yaw + flight * 1.72;
    const pitch = mix(orbit.pitch, .15, flight);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
    const zoom = Math.min(width / 8.25, height / (diagnostics ? 5.15 : 4.55)) * (1 - flight);
    const horizontal = width * (.53 + flight * .27);
    const vertical = height * ((diagnostics ? .47 : .52) - flight * .31);
    const rotate = ([x, y, z]) => {
      const a = x * cy + z * sy;
      const c = -x * sy + z * cy;
      return [a, y * cx - c * sx, y * sx + c * cx];
    };
    const flatten = ([x, y, z]) => {
      const perspective = 9 / (9 - z);
      return [horizontal + x * zoom * perspective, vertical - y * zoom * perspective];
    };
    const project = point => flatten(rotate(point));
    // Stars and diagnostics animate independently of the hull geometry.
    if (!projectedHull || flight > 0) {
      projectedHull = model(now).flatMap(face => {
        const center = rotate(face.center);
        const normal = rotate(face.normal);
        if (dot(normal, subtract([0, 0, 9], center)) < 0) return [];
        const diffuse = .57 + .41 * Math.max(0, dot(normal, [-.48, .66, .57]));
        const factor = face.emissive ? 1.11 : diffuse;
        const fill = 'rgb(' + face.rgb.map(part => Math.min(255, Math.round(part * factor))).join(',') + ')';
        const path = new Path2D();
        face.points.forEach((point, index) => {
          if (index === 0) path.moveTo(...project(point));
          else path.lineTo(...project(point));
        });
        path.closePath();
        return [{ depth: center[2], fill, path }];
      }).sort((a, b) => a.depth - b.depth);
    }

    function glow(point, size, color) {
      const [x, y] = project(point);
      const halo = context.createRadialGradient(x, y, 1, x, y, size);
      halo.addColorStop(0, color);
      halo.addColorStop(1, '#0000');
      context.fillStyle = halo;
      context.fillRect(x - size, y - size, size * 2, size * 2);
    }

    const enginesOnline = launchAt !== null && now >= launchAt;
    if (enginesOnline) {
      for (const z of engines) {
        const flicker = motion.matches ? 0 : Math.sin(now * .028 + z * 5) * .135;
        const start = project([-2.7, -.3, z]);
        const tail = project([-3.69 - thrust * 2.4 + flicker, -.3, z]);
        const flame = context.createLinearGradient(...start, ...tail);
        flame.addColorStop(0, '#fff8d4');
        flame.addColorStop(.24, '#ffb46e');
        flame.addColorStop(.58, '#ff815ea9');
        flame.addColorStop(1, '#ff963500');
        context.strokeStyle = flame;
        context.lineWidth = Math.max(1, zoom * (.255 + thrust * .20 + flicker * .24));
        context.lineCap = 'round';
        context.shadowColor = '#ff844f';
        context.shadowBlur = 16 * (1 - flight);
        context.beginPath();
        context.moveTo(...start);
        context.lineTo(...tail);
        context.stroke();
        context.shadowBlur = 0;
      }
    }
    context.strokeStyle = '#07233866';
    context.lineWidth = clamp(zoom / 120, .45, 1.3);
    context.lineJoin = 'round';
    for (const face of projectedHull) {
      context.fillStyle = face.fill;
      context.fill(face.path);
      context.stroke(face.path);
    }
    if (flight > 0 || [...restored.values()].some(repair => now - repair.start < repairDuration)) {
      projectedHull = null;
    }
    if (flight > 0) {
      if (flight > .84) glow([0, 0, 0], 1 + 54 * (1 - flight), '#ffebac');
      return;
    }
    glow([.81, .82, .38], zoom * .65, '#6fefff45');
    const oxygenOnline = progress('oxygen', now) > .92;
    if (oxygenOnline) {
      for (const x of [.23, .52, .82]) {
        const point = [x, .39, x > .75 ? 1.02 : 1.086];
        if (rotate([0, 0, 1])[2] < .12) continue;
        const [lampX, lampY] = project(point);
        const pulse = motion.matches ? 1 : .7 + .3 * Math.sin(now * .005 - x * 9);
        glow(point, zoom * .24, 'rgba(104,255,218,' + (pulse * .7) + ')');
        context.fillStyle = '#c5ffee';
        context.fillRect(lampX - 3, lampY - 2, 6, 4);
      }
    }
    if (progress('navigation', now) > .92) {
      const [originX, originY] = project([2.65, -.05, 0]);
      const destinationX = width * .94;
      const destinationY = height * .19;
      const lane = context.createLinearGradient(originX, originY, destinationX, destinationY);
      lane.addColorStop(0, '#41cfff20');
      lane.addColorStop(.8, '#62edffaa');
      lane.addColorStop(1, '#b6ffff');
      context.strokeStyle = lane;
      context.lineWidth = 1.5;
      context.setLineDash([3, 6]);
      context.beginPath();
      context.moveTo(originX, originY);
      context.quadraticCurveTo(width * .76, height * .47, destinationX, destinationY);
      context.stroke();
      context.setLineDash([]);
      context.beginPath();
      context.arc(destinationX, destinationY, 4, 0, Math.PI * 2);
      context.stroke();
      const [x, y] = project(anchors.navigation);
      for (let wave = 0; wave < 3; wave += 1) {
        const t = motion.matches ? (wave + 1) / 4 : (now * .0007 + wave / 3) % 1;
        const radius = 10 + t * 38;
        context.strokeStyle = 'rgba(89,226,255,' + ((1 - t) * .82) + ')';
        context.lineWidth = 2;
        context.beginPath();
        context.ellipse(x - 2, y - t * 5, radius, radius * .72, -.26, Math.PI * 1.04, Math.PI * 1.85);
        context.stroke();
      }
    }
    if (!diagnostics) return;
    for (const [id, anchor] of Object.entries(anchors)) {
      const [x, y] = project(anchor);
      const fraction = progress(id, now);
      const online = fraction >= 1;
      const active = id === selected;
      const color = online ? '#5bffdc' : '#ff995d';
      const age = now - (restored.get(id)?.start ?? -Infinity);
      if (!active && age > 1100) continue;
      if (!online) {
        glow(anchor, zoom * .65, '#ff572299');
        // Sparks stay pinned to the damaged part as the player orbits the ship.
        for (let i = 0; i < 7 * (1 - fraction); i++) {
          const t = motion.matches ? .44 : (now / 950 + i * .37) % 1;
          const angle = i * 2.4;
          const distance = 9 + t * 22;
          const dx = Math.cos(angle), dy = Math.sin(angle);
          context.strokeStyle = `rgba(255, 165, 75, ${1 - t})`;
          context.lineWidth = 1.6;
          context.beginPath();
          context.moveTo(x + dx * distance, y + dy * distance);
          context.lineTo(x + dx * (distance + 4), y + dy * (distance + 4));
          context.stroke();
        }
      }
      if (online) glow(anchor, zoom * .65, '#5bffdc88');
      const pulse = checking && active && !motion.matches ? Math.sin(now * .005) * 2 : 0;
      context.strokeStyle = checking && active ? '#a8f6ff' : color;
      context.lineWidth = 1.2;
      context.beginPath();
      context.arc(x, y, (checking && active ? 13 : 8) + pulse, 0, Math.PI * 2);
      context.stroke();
      if (!active) continue;
      const text = checking ? 'SCANNING' : online ? 'ONLINE' : 'FAULT';
      const labelY = clamp(y - 30, 19, height - 10);
      context.font = '700 11px Consolas, monospace';
      const labelWidth = context.measureText(text).width + 14;
      const left = x > labelWidth + 32;
      const labelX = left ? x - labelWidth - 22 : x + 22;
      context.beginPath();
      context.moveTo(x + (left ? -7 : 7), y - 6);
      context.lineTo(left ? labelX + labelWidth : labelX, labelY - 5);
      context.stroke();
      context.fillStyle = '#081225f2';
      context.fillRect(labelX, labelY - 15, labelWidth, 20);
      context.fillStyle = checking ? '#a8f6ff' : color;
      context.fillText(text, labelX + 7, labelY - 1);
    }
  }

  function frame(now) {
    frameId = requestAnimationFrame(frame);
    if (projectedHull && now - lastFrame < 32) return;
    lastFrame = now;
    const elapsed = launchAt === null ? 0 : Math.max(0, now - launchAt);
    const flight = motion.matches ? Number(elapsed >= 600) : smooth(clamp((elapsed - 650) / 2450));
    const thrust = motion.matches ? 0 : smooth(clamp(elapsed / 680)) * (1 - flight);
    starfield(now, thrust);
    drawShip(now, flight, thrust);
    if (launchAt !== null && !launched && flight === 1) {
      launched = true;
      onDeparture?.();
    }
  }

  function turn(dx, dy) {
    projectedHull = null;
    orbit.yaw += dx * .011;
    orbit.pitch = clamp(orbit.pitch + dy * .01, -.65, 1.18);
  }


  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  canvas.addEventListener('pointerdown', event => {
    if (launched && !motion.matches) return;
    drag = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (!drag) return;
    turn(event.clientX - drag.x, event.clientY - drag.y);
    drag = { x: event.clientX, y: event.clientY };
  }, options);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, () => { drag = null; }, options);
  }
  canvas.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] };
    if (!Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    turn(...directions[event.key]);
  }, options);

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  observer.observe(sky);
  resize();
  frameId = requestAnimationFrame(frame);

  return {
    display(id, isChecking) {
      selected = id;
      checking = isChecking;
    },
    repair(id, fraction) {
      const previous = restored.get(id);
      if (previous?.to === fraction) return;
      const now = performance.now();
      projectedHull = null;
      // Restore saved progress immediately and animate only subsequent changes.
      restored.set(id, { from: progress(id, now), to: fraction, start: previous ? now : -Infinity });
    },
    launch() {
      if (launchAt !== null) return;
      launchAt = performance.now() + (motion.matches ? 0 : repairDuration);
    },
    destroy() {
      listeners.abort();
      observer.disconnect();
      cancelAnimationFrame(frameId);
    },
  };
}
