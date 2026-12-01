/* ==========================================================================
   PLANNER3D.JS — CargoPack 3D Pro (Lazy-Loaded Three.js + Wall-Builder Engine)
   ========================================================================== */

(function () {
  "use strict";

  const CONTAINERS = {
    "20ft": { name: "20' Standard", l: 590, w: 235, h: 239, cbm: 33.14 },
    "40ft": { name: "40' Standard", l: 1203, w: 235, h: 239, cbm: 67.57 },
    "40hc": { name: "40' High Cube", l: 1203, w: 235, h: 269, cbm: 76.05 }
  };

  const PALETTE = [
    "#38bdf8", "#34d399", "#fbbf24", "#f472b6", "#a78bfa",
    "#fb923c", "#2dd4bf", "#60a5fa", "#f87171", "#4ade80",
    "#e879f9", "#facc15", "#22d3ee", "#818cf8", "#fb7185",
    "#a3e635", "#c084fc", "#2563eb", "#059669", "#d97706"
  ];

  let libsLoaded = false;
  let libsLoadingPromise = null;
  let sceneInitialized = false;

  let scene, camera, renderer, controls, raycaster, mouse;
  let containerGroup, boxesGroup;
  let boxMeshes = [];
  let highlightWireframes = [];

  let cargoItems = [];       // [{ name, l, w, h, qty, color }]
  let packedPlacements = []; // [{ name, x, y, z, dx, dy, dz, color, cbm }]
  let loadingSteps = [];     // [[placement indices], ...]
  let currentStep = 0;
  let isPlaying = false;
  let playTimer = null;

  const el = (id) => document.getElementById(id);

  function showToast(msg) {
    if (window.AppNav && window.AppNav.showToast) window.AppNav.showToast(msg);
  }

  /* ------------------------------------------------------------------------
     LAZY SCRIPT LOADER (Loads Three.js, OrbitControls & PapaParse on demand)
     ------------------------------------------------------------------------ */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("Failed to load " + src));
      document.head.appendChild(s);
    });
  }

  async function ensure3DLibraries() {
    if (libsLoaded) return;
    if (libsLoadingPromise) return libsLoadingPromise;

    el("p3dLoader").style.display = "flex";
    libsLoadingPromise = (async () => {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js");
      await loadScript("https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js");
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/PapaParse/5.4.1/papaparse.min.js");
      libsLoaded = true;
      el("p3dLoader").style.display = "none";
    })();

    return libsLoadingPromise;
  }

  /* ------------------------------------------------------------------------
     THREE.JS SCENE SETUP
     ------------------------------------------------------------------------ */
  function initThreeScene() {
    if (sceneInitialized) return;
    const host = el("p3dCanvasHost");

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1e293b);

    const w = host.clientWidth || 800;
    const h = host.clientHeight || 600;
    camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 200);
    camera.position.set(14, 9, 13);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    host.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(6, 1.3, 1.17);

    const ambient = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(ambient);

    const dir1 = new THREE.DirectionalLight(0xffffff, 0.65);
    dir1.position.set(20, 30, 22);
    scene.add(dir1);

    const dir2 = new THREE.DirectionalLight(0x94a3b8, 0.35);
    dir2.position.set(-18, 12, -16);
    scene.add(dir2);

    const grid = new THREE.GridHelper(30, 30, 0x334155, 0x0f172a);
    grid.position.set(6, -0.01, 1.17);
    scene.add(grid);

    containerGroup = new THREE.Group();
    boxesGroup = new THREE.Group();
    scene.add(containerGroup);
    scene.add(boxesGroup);

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    window.addEventListener("resize", handleResize);

    sceneInitialized = true;
    buildContainerWireframe();
    animate();
  }

  function handleResize() {
    if (!sceneInitialized || !renderer) return;
    const host = el("p3dCanvasHost");
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w > 0 && h > 0) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
  }

  function animate() {
    requestAnimationFrame(animate);
    if (controls) controls.update();
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  function buildContainerWireframe() {
    if (!containerGroup) return;
    while (containerGroup.children.length > 0) {
      containerGroup.remove(containerGroup.children[0]);
    }

    const spec = CONTAINERS[el("p3dContainerSelect").value];
    const L = spec.l / 100;
    const W = spec.w / 100;
    const H = spec.h / 100;

    const geo = new THREE.BoxGeometry(L, H, W);
    const edges = new THREE.EdgesGeometry(geo);
    const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
    line.position.set(L / 2, H / 2, W / 2);
    containerGroup.add(line);

    const floorGeo = new THREE.PlaneGeometry(L, W);
    const floorMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(L / 2, 0.002, W / 2);
    containerGroup.add(floor);

    setCameraPreset("iso");
    el("p3dStatTotalCbm").textContent = `${spec.cbm.toFixed(2)} CBM`;
  }

  function setCameraPreset(preset) {
    if (!camera || !controls) return;
    const spec = CONTAINERS[el("p3dContainerSelect").value];
    const L = spec.l / 100;
    const W = spec.w / 100;
    const H = spec.h / 100;
    controls.target.set(L / 2, H / 2, W / 2);

    if (preset === "iso") camera.position.set(L * 1.25, H * 3.2, W * 4.5);
    else if (preset === "side") camera.position.set(L / 2, H * 0.7, W * 5.8);
    else if (preset === "top") camera.position.set(L / 2, L * 1.15, W / 2 + 0.01);
    else if (preset === "front") camera.position.set(L * 1.75, H * 0.8, W / 2);
    controls.update();
  }

  function onPointerMove(e) {
    if (!raycaster || boxMeshes.length === 0) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const visibleMeshes = boxMeshes.filter((m) => m.visible);
    const hits = raycaster.intersectObjects(visibleMeshes, false);
    const tip = el("p3dTooltip");

    if (hits.length > 0) {
      const d = hits[0].object.userData;
      tip.style.display = "block";
      tip.style.left = `${e.clientX - rect.left + 12}px`;
      tip.style.top = `${e.clientY - rect.top + 12}px`;
      tip.innerHTML = `<strong>${d.name}</strong><br/>Dims: ${d.dx} × ${d.dy} × ${d.dz} cm<br/>Pos: X=${Math.round(d.x)}cm, Y=${Math.round(d.y)}cm, Z=${Math.round(d.z)}cm`;
    } else {
      tip.style.display = "none";
    }
  }

  /* ------------------------------------------------------------------------
     25-PASS WALL-BUILDING + DISJOINT SUB-SPACE 3D PACKING ENGINE
     ------------------------------------------------------------------------ */
  function getOrientations(l, w, h) {
    const raw = [
      [l, w, h], [l, h, w],
      [w, l, h], [w, h, l],
      [h, l, w], [h, w, l]
    ];
    const seen = new Set();
    const out = [];
    for (const o of raw) {
      const key = o.join(",");
      if (!seen.has(key)) {
        seen.add(key);
        out.push(o);
      }
    }
    return out;
  }

  function runSingleWallPass(skuList, cL, cW, cH, seed) {
    const rem = skuList.map((s) => ({ ...s }));
    const packed = [];
    let curX = 0;

    // Deterministic seeded PRNG for reproducible multi-pass exploration
    let sVal = seed || 1;
    const rand = () => {
      sVal = (sVal * 1664525 + 1013904223) % 4294967296;
      return sVal / 4294967296;
    };

    while (true) {
      const avail = rem.filter((s) => s.qty > 0);
      if (avail.length === 0) break;
      const remX = cL - curX;
      if (remX < 5) break;

      let anchor = avail[0];
      if (seed > 2 && avail.length > 1) {
        const k = Math.min(3, avail.length);
        anchor = avail[Math.floor(rand() * k)];
      }

      let bestOri = null;
      let bestWallScore = -1e18;

      for (const [dx, dy, dz] of getOrientations(anchor.l, anchor.w, anchor.h)) {
        if (dx > remX + 1e-5 || dy > cH + 1e-5 || dz > cW + 1e-5) continue;
        const cols = Math.floor(cW / dz);
        const rows = Math.floor(cH / dy);
        const cap = cols * rows;
        if (cap <= 0) continue;

        const used = Math.min(anchor.qty, cap);
        const fillRatio = (used * dy * dz) / (cW * cH);
        const zEff = (cols * dz) / cW;
        const yEff = (rows * dy) / cH;
        let score = fillRatio * 100 + (zEff * yEff) * 40 - dx / 100;
        if (seed > 2) score += (rand() - 0.5) * 10;

        if (score > bestWallScore) {
          bestWallScore = score;
          bestOri = [dx, dy, dz];
        }
      }

      if (!bestOri) {
        let foundAlt = false;
        for (const alt of avail) {
          for (const [dx, dy, dz] of getOrientations(alt.l, alt.w, alt.h)) {
            if (dx <= remX + 1e-5 && dy <= cH + 1e-5 && dz <= cW + 1e-5) {
              anchor = alt;
              bestOri = [dx, dy, dz];
              foundAlt = true;
              break;
            }
          }
          if (foundAlt) break;
        }
        if (!foundAlt) break;
      }

      const wallDx = bestOri[0];
      const sliceSpaces = [[curX, 0, 0, wallDx, cH, cW]];

      while (sliceSpaces.length > 0) {
        sliceSpaces.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]));
        const [sx, sy, sz, sl, sh, sw] = sliceSpaces.shift();

        let bestFit = null;
        let bestFitScore = -1e18;

        for (const sku of rem) {
          if (sku.qty <= 0) continue;
          for (const [dx, dy, dz] of getOrientations(sku.l, sku.w, sku.h)) {
            if (dx <= sl + 1e-5 && dy <= sh + 1e-5 && dz <= sw + 1e-5) {
              const volRatio = (dx * dy * dz) / (sl * sh * sw);
              const depthMatch = dx / sl;
              const sameBonus = sku.name === anchor.name ? 0.15 : 0;
              const ny = Math.floor(sh / dy);
              const nz = Math.floor(sw / dz);
              const tileEff = ((ny * dy) / sh) * ((nz * dz) / sw);
              const score = depthMatch * 50 + tileEff * 35 + volRatio * 15 + sameBonus * 20;
              if (score > bestFitScore) {
                bestFitScore = score;
                bestFit = { sku, dx, dy, dz };
              }
            }
          }
        }

        if (!bestFit) continue;

        const { sku, dx, dy, dz } = bestFit;
        const nx = Math.min(Math.floor(sl / dx), sku.qty);
        const ny = Math.floor(sh / dy);
        const nz = Math.floor(sw / dz);

        if (sku.qty >= nx * ny * nz && nx > 0 && ny > 0 && nz > 0) {
          for (let ix = 0; ix < nx; ix++) {
            for (let iz = 0; iz < nz; iz++) {
              for (let iy = 0; iy < ny; iy++) {
                packed.push({
                  name: sku.name,
                  color: sku.color,
                  x: sx + ix * dx,
                  y: sy + iy * dy,
                  z: sz + iz * dz,
                  dx, dy, dz,
                  cbm: (dx * dy * dz) / 1000000
                });
                sku.qty -= 1;
              }
            }
          }
          const usedL = nx * dx;
          const usedH = ny * dy;
          const usedW = nz * dz;
          if (sh - usedH > 3) sliceSpaces.push([sx, sy + usedH, sz, usedL, sh - usedH, usedW]);
          if (sw - usedW > 3) sliceSpaces.push([sx, sy, sz + usedW, usedL, sh, sw - usedW]);
          if (sl - usedL > 3) sliceSpaces.push([sx + usedL, sy, sz, sl - usedL, sh, sw]);
        } else {
          packed.push({
            name: sku.name,
            color: sku.color,
            x: sx, y: sy, z: sz,
            dx, dy, dz,
            cbm: (dx * dy * dz) / 1000000
          });
          sku.qty -= 1;
          if (sh - dy > 3) sliceSpaces.push([sx, sy + dy, sz, dx, sh - dy, dz]);
          if (sw - dz > 3) sliceSpaces.push([sx, sy, sz + dz, dx, sh, sw - dz]);
          if (sl - dx > 3) sliceSpaces.push([sx + dx, sy, sz, sl - dx, sh, sw]);
        }
      }

      curX += wallDx;
    }

    return packed;
  }

  function runMultiPassPacking() {
    if (cargoItems.length === 0) {
      showToast("Please upload a CSV or import items first!");
      return;
    }

    stopPlayback();
    const spec = CONTAINERS[el("p3dContainerSelect").value];
    const totalRequestedUnits = cargoItems.reduce((acc, it) => acc + it.qty, 0);

    let bestPacked = [];
    let bestCbm = -1;

    for (let pass = 0; pass < 25; pass++) {
      let ordered = [...cargoItems];
      if (pass === 0) {
        ordered.sort((a, b) => (b.l * b.w * b.h * b.qty) - (a.l * a.w * a.h * a.qty));
      } else if (pass === 1) {
        ordered.sort((a, b) => (b.l * b.w * b.h) - (a.l * a.w * a.h));
      } else if (pass === 2) {
        ordered.sort((a, b) => Math.max(b.l, b.w, b.h) - Math.max(a.l, a.w, a.h));
      } else {
        // Fisher-Yates shuffle
        for (let i = ordered.length - 1; i > 0; i--) {
          const j = (pass * 31 + i * 17) % (i + 1);
          [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
        }
      }

      const result = runSingleWallPass(ordered, spec.l, spec.w, spec.h, pass);
      const usedCbm = result.reduce((acc, b) => acc + b.cbm, 0);

      if (result.length > bestPacked.length || (result.length === bestPacked.length && usedCbm > bestCbm)) {
        bestPacked = result;
        bestCbm = usedCbm;
      }

      // Early exit if 100% of requested units fit
      if (bestPacked.length === totalRequestedUnits) break;
    }

    // Sort final placements strictly Back-to-Front (X), Bottom-to-Top (Y), Left-to-Right (Z)
    bestPacked.sort((a, b) => {
      if (Math.abs(a.x - b.x) > 1) return a.x - b.x;
      if (Math.abs(a.y - b.y) > 1) return a.y - b.y;
      return a.z - b.z;
    });

    packedPlacements = bestPacked;
    render3DBoxes();
    rebuildLoadingSteps(true);
    updatePackingStats(totalRequestedUnits);
  }

  /* ------------------------------------------------------------------------
     3D MESH GENERATION & STEP-BY-STEP PLAYBACK
     ------------------------------------------------------------------------ */
  function render3DBoxes() {
    while (boxesGroup.children.length > 0) {
      boxesGroup.remove(boxesGroup.children[0]);
    }
    boxMeshes = [];
    highlightWireframes = [];

    packedPlacements.forEach((p, idx) => {
      const l = (p.dx - 0.3) / 100;
      const h = (p.dy - 0.3) / 100;
      const w = (p.dz - 0.3) / 100;

      const geo = new THREE.BoxGeometry(l, h, w);
      const mat = new THREE.MeshLambertMaterial({ color: p.color });
      const mesh = new THREE.Mesh(geo, mat);

      mesh.position.set(
        (p.x + p.dx / 2) / 100,
        (p.y + p.dy / 2) / 100,
        (p.z + p.dz / 2) / 100
      );
      mesh.userData = { ...p, index: idx };

      // Subtle dark edge border
      const edgeGeo = new THREE.EdgesGeometry(geo);
      const edgeMat = new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.45 });
      const edgeLine = new THREE.LineSegments(edgeGeo, edgeMat);
      mesh.add(edgeLine);

      // Bright yellow active-step highlight frame
      const hiMat = new THREE.LineBasicMaterial({ color: 0xfacc15 });
      const hiLine = new THREE.LineSegments(edgeGeo, hiMat);
      hiLine.visible = false;
      mesh.add(hiLine);

      boxesGroup.add(mesh);
      boxMeshes.push(mesh);
      highlightWireframes.push(hiLine);
    });
  }

  function rebuildLoadingSteps(jumpToFull) {
    const mode = el("p3dStepMode").value;
    const batchVal = Math.max(1, parseInt(el("p3dBatchSize").value, 10) || 10);
    el("p3dBatchSize").style.display = mode === "batch" ? "inline-block" : "none";

    loadingSteps = [];
    if (packedPlacements.length === 0) {
      el("p3dStepSlider").max = 0;
      el("p3dStepSlider").value = 0;
      applyStepView(0);
      return;
    }

    if (mode === "1") {
      for (let i = 0; i < packedPlacements.length; i++) {
        loadingSteps.push([i]);
      }
    } else if (mode === "batch") {
      for (let i = 0; i < packedPlacements.length; i += batchVal) {
        const group = [];
        for (let j = i; j < Math.min(i + batchVal, packedPlacements.length); j++) {
          group.push(j);
        }
        loadingSteps.push(group);
      }
    } else {
      // Auto Wall / Layer grouping by X slice & SKU
      let curGroup = [0];
      for (let i = 1; i < packedPlacements.length; i++) {
        const prev = packedPlacements[i - 1];
        const curr = packedPlacements[i];
        if (Math.abs(curr.x - prev.x) < 2 && curr.name === prev.name && curGroup.length < 40) {
          curGroup.push(i);
        } else {
          loadingSteps.push(curGroup);
          curGroup = [i];
        }
      }
      if (curGroup.length > 0) loadingSteps.push(curGroup);
    }

    el("p3dStepSlider").max = loadingSteps.length;
    const targetStep = jumpToFull ? loadingSteps.length : Math.min(currentStep, loadingSteps.length);
    applyStepView(targetStep);
  }

  function applyStepView(stepNum) {
    currentStep = Math.max(0, Math.min(stepNum, loadingSteps.length));
    el("p3dStepSlider").value = currentStep;

    const activeSet = new Set(currentStep > 0 && currentStep <= loadingSteps.length ? loadingSteps[currentStep - 1] : []);
    const visibleSet = new Set();
    for (let s = 0; s < currentStep; s++) {
      for (const idx of loadingSteps[s]) visibleSet.add(idx);
    }

    boxMeshes.forEach((mesh, idx) => {
      mesh.visible = visibleSet.has(idx);
      highlightWireframes[idx].visible = activeSet.has(idx) && currentStep < loadingSteps.length;
    });

    el("p3dStepBadge").textContent = `STEP ${currentStep} OF ${loadingSteps.length}`;

    if (loadingSteps.length === 0) {
      el("p3dStepText").textContent = "Upload cargo CSV to generate loading sequence";
    } else if (currentStep === 0) {
      el("p3dStepText").textContent = "Empty Container — Press Next or Play Sequence to begin loading";
    } else {
      const indices = loadingSteps[currentStep - 1];
      const counts = {};
      indices.forEach((idx) => {
        const p = packedPlacements[idx];
        const key = `${p.name} (${p.dx}×${p.dy}×${p.dz}cm)`;
        counts[key] = (counts[key] || 0) + 1;
      });
      const summary = Object.entries(counts).map(([k, v]) => `${v}× ${k}`).join(", ");
      el("p3dStepText").textContent = `Load: ${summary} (${visibleSet.size}/${packedPlacements.length} total loaded)`;
    }
  }

  function stopPlayback() {
    isPlaying = false;
    clearInterval(playTimer);
    playTimer = null;
    el("p3dPlayBtn").textContent = "▶ Play Sequence";
  }

  function togglePlayback() {
    if (loadingSteps.length === 0) return;
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (currentStep >= loadingSteps.length) {
      applyStepView(0);
    }
    isPlaying = true;
    el("p3dPlayBtn").textContent = "⏸ Pause";
    const delay = parseInt(el("p3dSpeedSelect").value, 10) || 400;

    playTimer = setInterval(() => {
      if (currentStep >= loadingSteps.length) {
        stopPlayback();
        return;
      }
      applyStepView(currentStep + 1);
    }, delay);
  }

  function updatePackingStats(totalRequested) {
    const spec = CONTAINERS[el("p3dContainerSelect").value];
    const usedCbm = packedPlacements.reduce((acc, b) => acc + b.cbm, 0);
    const eff = Math.min(100, Math.round((usedCbm / spec.cbm) * 100));

    el("p3dStatTotalCbm").textContent = `${spec.cbm.toFixed(2)} CBM`;
    el("p3dStatUsedCbm").textContent = `${usedCbm.toFixed(2)} CBM`;
    el("p3dStatUnits").textContent = `${packedPlacements.length} / ${totalRequested}`;
    el("p3dStatEff").textContent = `${eff}%`;
    el("p3dProgressBar").style.width = `${eff}%`;

    const diff = totalRequested - packedPlacements.length;
    el("p3dStatusNote").textContent = diff === 0
      ? `✓ 100% Fit! All ${packedPlacements.length} cartons packed inside ${spec.name}.`
      : `Packed ${packedPlacements.length} of ${totalRequested} cartons (${diff} did not fit).`;
  }

  /* ------------------------------------------------------------------------
     CSV PARSING, TEMPLATE & TALLY SHEET EXPORT
     ------------------------------------------------------------------------ */
  function renderCargoItemsList() {
    const tbody = el("p3dItemsTbody");
    if (cargoItems.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" class="p3d-empty">Upload a CSV file or import from your Packing List.</td></tr>`;
      el("p3dInputSummary").textContent = "0 units • 0.00 CBM";
      return;
    }

    let totalUnits = 0;
    let totalCbm = 0;
    tbody.innerHTML = cargoItems.map((it) => {
      totalUnits += it.qty;
      totalCbm += (it.l * it.w * it.h * it.qty) / 1000000;
      return `
        <tr>
          <td><span class="p3d-dot" style="background:${it.color};"></span>${it.name}</td>
          <td>${it.l}×${it.w}×${it.h}</td>
          <td style="text-align:right; font-weight:700; color:#38bdf8;">${it.qty}</td>
        </tr>
      `;
    }).join("");

    el("p3dInputSummary").textContent = `${totalUnits} units • ${totalCbm.toFixed(2)} CBM`;
  }

  function handleCsvUpload(file) {
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsed = [];
        results.data.forEach((row, idx) => {
          const keys = Object.keys(row);
          const findVal = (patterns) => {
            const k = keys.find((key) => patterns.some((p) => key.toLowerCase().includes(p)));
            return k ? row[k] : "";
          };

          const name = String(findVal(["item", "name", "sku", "code"]) || `Item-${idx + 1}`).trim();
          const l = parseFloat(findVal(["length", "len", "l ("]));
          const w = parseFloat(findVal(["width", "wid", "w ("]));
          const h = parseFloat(findVal(["height", "hgt", "h ("]));
          const qty = parseInt(findVal(["qty", "quantity", "carton", "pcs"]), 10);
          const colorRaw = String(findVal(["color", "colour"]) || "").trim();

          if (l > 0 && w > 0 && h > 0 && qty > 0) {
            parsed.push({
              name,
              l, w, h, qty,
              color: colorRaw.startsWith("#") ? colorRaw : PALETTE[parsed.length % PALETTE.length]
            });
          }
        });

        if (parsed.length === 0) {
          showToast("No valid rows found in CSV!");
          return;
        }

        cargoItems = parsed;
        renderCargoItemsList();
        runMultiPassPacking();
        showToast(`Loaded ${parsed.length} SKUs from CSV!`);
      }
    });
  }

  function downloadTemplateCsv() {
    const csv = [
      "Item Name,Length (cm),Width (cm),Height (cm),Quantity,Color",
      "LC-79680 Brass Lantern,64,32,47,80,#38bdf8",
      "LC-79679 Mango Wood Tray,40,35,50,60,#34d399",
      "LC-47931 Glass Hurricane,45,45,39,50,#fbbf24"
    ].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Container_Stuffing_Template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportTallySheetCsv() {
    if (loadingSteps.length === 0) {
      showToast("Run packing first to generate tally sheet!");
      return;
    }

    const spec = CONTAINERS[el("p3dContainerSelect").value];
    const rows = [
      ["Step No", "Item Name", "Carton Dims (cm)", "Qty in Step", "Cumulative Loaded", "Zone (Length)", "Level (Height)"]
    ];

    let cumulative = 0;
    loadingSteps.forEach((indices, sIdx) => {
      const grouped = {};
      indices.forEach((idx) => {
        const p = packedPlacements[idx];
        const zone = p.x < spec.l * 0.33 ? "Back Wall" : p.x < spec.l * 0.66 ? "Middle" : "Front Door";
        const level = p.y < spec.h * 0.33 ? "Floor" : p.y < spec.h * 0.66 ? "Mid-Height" : "Top";
        const key = `${p.name}|${p.dx}x${p.dy}x${p.dz}|${zone}|${level}`;
        grouped[key] = (grouped[key] || 0) + 1;
      });

      Object.entries(grouped).forEach(([key, count]) => {
        cumulative += count;
        const [name, dims, zone, level] = key.split("|");
        rows.push([`Step ${sIdx + 1}`, name, dims, count, cumulative, zone, level]);
      });
    });

    const csvContent = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Container_Loading_Tally_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Excel Tally Sheet downloaded!");
  }

  /* ------------------------------------------------------------------------
     PUBLIC BRIDGE & EVENT WIRING
     ------------------------------------------------------------------------ */
  window.Planner3D = {
    onOpen: async () => {
      await ensure3DLibraries();
      initThreeScene();
      setTimeout(handleResize, 60);
    },
    importFromCalculator: async () => {
      await ensure3DLibraries();
      initThreeScene();
      if (!window.ExportCalcBridge) return;
      const items = window.ExportCalcBridge.getMasterCartonsFor3D();
      if (items.length === 0) {
        showToast("No items in Calculator list yet!");
        return;
      }
      cargoItems = items.map((it, idx) => ({
        ...it,
        color: PALETTE[idx % PALETTE.length]
      }));
      renderCargoItemsList();
      runMultiPassPacking();
      showToast(`Imported ${cargoItems.length} item(s) from Packing List!`);
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    el("p3dContainerSelect").addEventListener("change", () => {
      if (!sceneInitialized) return;
      buildContainerWireframe();
      if (cargoItems.length > 0) runMultiPassPacking();
    });

    el("p3dCsvInput").addEventListener("change", (e) => {
      handleCsvUpload(e.target.files[0]);
      e.target.value = "";
    });

    el("p3dTemplateBtn").addEventListener("click", downloadTemplateCsv);
    el("p3dImportCalcBtn").addEventListener("click", () => window.Planner3D.importFromCalculator());
    el("p3dRunBtn").addEventListener("click", runMultiPassPacking);
    el("p3dExportTallyBtn").addEventListener("click", exportTallySheetCsv);

    el("p3dStepMode").addEventListener("change", () => {
      stopPlayback();
      rebuildLoadingSteps(false);
    });
    el("p3dBatchSize").addEventListener("input", () => {
      stopPlayback();
      rebuildLoadingSteps(false);
    });
    el("p3dStepSlider").addEventListener("input", (e) => {
      stopPlayback();
      applyStepView(parseInt(e.target.value, 10));
    });

    el("p3dResetStepBtn").addEventListener("click", () => { stopPlayback(); applyStepView(0); });
    el("p3dPrevBtn").addEventListener("click", () => { stopPlayback(); applyStepView(currentStep - 1); });
    el("p3dNextBtn").addEventListener("click", () => { stopPlayback(); applyStepView(currentStep + 1); });
    el("p3dPlayBtn").addEventListener("click", togglePlayback);
    el("p3dSpeedSelect").addEventListener("change", () => {
      if (isPlaying) {
        stopPlayback();
        togglePlayback();
      }
    });
    el("p3dFullViewBtn").addEventListener("click", () => {
      stopPlayback();
      applyStepView(loadingSteps.length);
    });

    document.querySelectorAll("[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => setCameraPreset(btn.getAttribute("data-cam")));
    });
  });
})();
