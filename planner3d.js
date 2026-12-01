/* ==========================================================================
   PLANNER3D.JS — CargoPack 3D Pro v3.0 (Exact Engine + On-Demand Three.js)
   ========================================================================== */

(function () {
  "use strict";

  const CONTAINERS = {
    "20ft": { name: "20' Standard", l: 5.90, w: 2.35, h: 2.39, cbm: 33.14 },
    "40ft": { name: "40' Standard", l: 12.03, w: 2.35, h: 2.39, cbm: 67.57 },
    "40hc": { name: "40' High Cube", l: 12.03, w: 2.35, h: 2.69, cbm: 76.05 }
  };

  const SKU_PALETTE = [
    "#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899",
    "#8b5cf6", "#06b6d4", "#84cc16", "#f97316", "#ef4444",
    "#3b82f6", "#14b8a6", "#eab308", "#d946ef", "#22c55e",
    "#f43f5e", "#a855f7", "#0284c7", "#65a30d", "#ea580c",
    "#dc2626", "#7c3aed", "#0d9488", "#ca8a04", "#db2777",
    "#2563eb", "#16a34a", "#e11d48", "#0891b2", "#4d7c0f"
  ];

  let libsLoaded = false;
  let libsPromise = null;
  let threeReady = false;

  let rawItemsData = [];
  let packedResult = null;
  let currentStepIndex = 0;
  let isPlaying = false;
  let playTimer = null;
  let isPackingBusy = false;

  // Three.js Globals
  let scene, camera, renderer, controls, raycaster, mouse;
  let containerMeshGroup, boxesMeshGroup;
  let allBoxMeshes = [];

  const geoCache = new Map();
  const edgeGeoCache = new Map();
  const normalMatCache = new Map();
  const highlightMatCache = new Map();
  let normalEdgeMat = null;
  let highlightEdgeMat = null;

  /* ------------------------------------------------------------------------
     LAZY LOADER FOR THREE.JS, ORBITCONTROLS & PAPAPARSE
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

  async function ensureLibraries() {
    if (libsLoaded) return;
    if (libsPromise) return libsPromise;

    const loaderEl = document.getElementById("p3d-lazy-loader");
    if (loaderEl) loaderEl.classList.remove("hidden");

    libsPromise = (async () => {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js");
      await loadScript("https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js");
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/PapaParse/5.4.1/papaparse.min.js");
      libsLoaded = true;
      if (loaderEl) loaderEl.classList.add("hidden");
    })();

    return libsPromise;
  }

  /* ------------------------------------------------------------------------
     MODAL HELPERS
     ------------------------------------------------------------------------ */
  window.showModal = function (title, message) {
    document.getElementById("modal-title").innerText = title;
    document.getElementById("modal-message").innerText = message;
    document.getElementById("modal").classList.remove("hidden");
  };

  window.closeModal = function () {
    document.getElementById("modal").classList.add("hidden");
  };

  /* ------------------------------------------------------------------------
     THREE.JS SCENE & WIREFRAME INITIALIZATION
     ------------------------------------------------------------------------ */
  function updateContainerInfoDisplay() {
    const spec = CONTAINERS[document.getElementById("container-select").value];
    document.getElementById("container-dims-hint").innerText = `${spec.l.toFixed(2)} × ${spec.w.toFixed(2)} × ${spec.h.toFixed(2)} m`;
    document.getElementById("stat-container-vol").innerText = `${spec.cbm.toFixed(2)} CBM`;
  }

  function initThreeJS() {
    if (threeReady) return;
    const container = document.getElementById("canvas-container");
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    containerMeshGroup = new THREE.Group();
    boxesMeshGroup = new THREE.Group();
    normalEdgeMat = new THREE.LineBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.42 });
    highlightEdgeMat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: false, opacity: 1.0 });

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);

    camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    camera.position.set(16.5, 9.5, 13.5);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxDistance = 65;
    controls.minDistance = 2;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.75);
    dirLight1.position.set(18, 30, 22);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x94a3b8, 0.45);
    dirLight2.position.set(-18, 14, -18);
    scene.add(dirLight2);

    const gridHelper = new THREE.GridHelper(36, 36, 0x334155, 0x1e293b);
    gridHelper.position.set(6, -0.02, 1.2);
    scene.add(gridHelper);

    scene.add(containerMeshGroup);
    scene.add(boxesMeshGroup);

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();
    renderer.domElement.addEventListener("mousemove", onCanvasMouseMove);
    renderer.domElement.addEventListener("mouseleave", () => {
      document.getElementById("box-tooltip").classList.add("hidden");
    });

    threeReady = true;
    updateContainerWireframe();
    animateThree();
  }

  function createFloorLabelMesh(text, bgColor, textColor) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = textColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = textColor;
    ctx.font = "bold 52px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(1.9, 0.48);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.PI / 2;
    return mesh;
  }

  function updateContainerWireframe() {
    if (!threeReady) return;
    containerMeshGroup.clear();
    const spec = CONTAINERS[document.getElementById("container-select").value];
    const L = spec.l, W = spec.w, H = spec.h;

    const boxGeo = new THREE.BoxGeometry(L, H, W);
    const shellMat = new THREE.MeshBasicMaterial({
      color: 0x6366f1,
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
      side: THREE.BackSide
    });
    const shellMesh = new THREE.Mesh(boxGeo, shellMat);
    shellMesh.position.set(L / 2, H / 2, W / 2);
    containerMeshGroup.add(shellMesh);

    const edges = new THREE.EdgesGeometry(boxGeo);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.85 });
    const wireframeBox = new THREE.LineSegments(edges, lineMat);
    wireframeBox.position.set(L / 2, H / 2, W / 2);
    containerMeshGroup.add(wireframeBox);

    const floorGeo = new THREE.PlaneGeometry(L, W);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(L / 2, 0, W / 2);
    containerMeshGroup.add(floor);

    const backWallGeo = new THREE.PlaneGeometry(W, H);
    const backWallMat = new THREE.MeshBasicMaterial({
      color: 0x4f46e5,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const backWall = new THREE.Mesh(backWallGeo, backWallMat);
    backWall.rotation.y = Math.PI / 2;
    backWall.position.set(0.002, H / 2, W / 2);
    containerMeshGroup.add(backWall);

    const backLabel = createFloorLabelMesh("BACK WALL (START)", "rgba(30,27,75,0.9)", "#a5b4fc");
    backLabel.position.set(-0.45, 0.01, W / 2);
    containerMeshGroup.add(backLabel);

    const doorLabel = createFloorLabelMesh("DOOR END (FRONT)", "rgba(6,78,59,0.9)", "#6ee7b7");
    doorLabel.position.set(L + 0.45, 0.01, W / 2);
    containerMeshGroup.add(doorLabel);

    controls.target.set(L / 2, H / 2, W / 2);
  }

  function onCanvasMouseMove(event) {
    if (allBoxMeshes.length === 0) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const visibleMeshes = allBoxMeshes.filter((m) => m.visible);
    const intersects = raycaster.intersectObjects(visibleMeshes, false);

    const tooltip = document.getElementById("box-tooltip");
    if (intersects.length > 0) {
      const d = intersects[0].object.userData;
      document.getElementById("tooltip-color").style.backgroundColor = d.color;
      document.getElementById("tooltip-title").innerText = d.boxName;
      document.getElementById("tooltip-dims").innerText = `Placed: ${d.l} × ${d.w} × ${d.h} cm`;
      document.getElementById("tooltip-pos").innerText = `Coords (X,Y,Z): ${d.x}, ${d.y}, ${d.z} cm`;
      document.getElementById("tooltip-step").innerText = `Carton #${d.orderNum} • Step ${d.stepIndex}`;

      let left = event.clientX - rect.left + 16;
      let top = event.clientY - rect.top + 16;
      if (left + 230 > rect.width) left = event.clientX - rect.left - 230;
      if (top + 100 > rect.height) top = event.clientY - rect.top - 100;

      tooltip.style.left = `${Math.max(8, left)}px`;
      tooltip.style.top = `${Math.max(8, top)}px`;
      tooltip.classList.remove("hidden");
    } else {
      tooltip.classList.add("hidden");
    }
  }

  function animateThree() {
    requestAnimationFrame(animateThree);
    if (controls) controls.update();
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  function onWindowResize() {
    if (!threeReady) return;
    const container = document.getElementById("canvas-container");
    if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  }

  /* ------------------------------------------------------------------------
     CSV TEMPLATE, UPLOAD & IMPORT FROM PACKING LIST
     ------------------------------------------------------------------------ */
  window.downloadTemplate = function () {
    const csvContent =
      "Item Name,Length (cm),Width (cm),Height (cm),Quantity,Color\n" +
      "SKU-101,60,40,40,45,#4f46e5\n" +
      "SKU-102,50,35,45,60,#10b981\n" +
      "SKU-103,45,45,38,40,#f59e0b\n" +
      "SKU-104,38,28,50,30,#ec4899\n";

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cargopack_template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  window.handleFileUpload = async function (event) {
    const file = event.target.files[0];
    if (!file) return;

    await ensureLibraries();
    initThreeJS();

    document.getElementById("uploaded-filename").innerText = `Loaded: ${file.name}`;
    document.getElementById("canvas-status-label").innerText = "Parsing CSV...";

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      worker: false,
      complete: function (results) {
        try {
          if (!results.data || results.data.length === 0) {
            showModal("Empty CSV", "The uploaded CSV file contains no rows.");
            return;
          }

          const parsed = [];
          results.data.forEach((row, idx) => {
            const norm = {};
            Object.keys(row).forEach((k) => {
              norm[k.trim().toLowerCase()] = row[k];
            });

            const name = norm["item name"] || norm["item"] || norm["name"] || norm["sku"] || `Item-${idx + 1}`;
            const l = Math.round(parseFloat(norm["length (cm)"] || norm["length"] || norm["l"]));
            const w = Math.round(parseFloat(norm["width (cm)"] || norm["width"] || norm["w"]));
            const h = Math.round(parseFloat(norm["height (cm)"] || norm["height"] || norm["h"]));
            const qty = parseInt(norm["quantity"] || norm["qty"] || norm["cartons"] || norm["q"], 10);

            let color = (norm["color"] || "").trim();
            if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) {
              color = SKU_PALETTE[idx % SKU_PALETTE.length];
            }

            if (l > 0 && w > 0 && h > 0 && qty > 0 && !isNaN(l) && !isNaN(w) && !isNaN(h) && !isNaN(qty)) {
              parsed.push({ name: String(name).trim(), l, w, h, qty, color });
            }
          });

          if (parsed.length === 0) {
            showModal(
              "Invalid CSV Columns",
              "No valid cargo rows were detected. Ensure headers include: Item Name, Length (cm), Width (cm), Height (cm), Quantity."
            );
            return;
          }

          rawItemsData = parsed;
          renderCargoTable();
          runPackingAlgorithmAsync();
        } catch (err) {
          showModal("Parse Error", "Failed to process CSV data: " + err.message);
        }
      },
      error: function (err) {
        showModal("CSV Read Error", err.message);
      }
    });

    event.target.value = "";
  };

  window.importFromPackingList = async function () {
    await ensureLibraries();
    initThreeJS();
    if (!window.ExportCalcBridge) return;

    const list = window.ExportCalcBridge.getMasterCartonsFor3D();
    if (list.length === 0) {
      showModal("No Packing List Items", "Calculate or add items in the CBM Calculator first, then import them here.");
      return;
    }

    rawItemsData = list.map((it, idx) => ({
      name: it.name,
      l: Math.max(1, it.l),
      w: Math.max(1, it.w),
      h: Math.max(1, it.h),
      qty: it.qty,
      color: SKU_PALETTE[idx % SKU_PALETTE.length]
    }));

    document.getElementById("uploaded-filename").innerText = `Imported: ${rawItemsData.length} SKU(s) from Calculator`;
    renderCargoTable();
    runPackingAlgorithmAsync();
  };

  function renderCargoTable() {
    const tbody = document.getElementById("cargo-table-body");
    tbody.innerHTML = "";

    if (rawItemsData.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" class="p-4 text-center text-slate-500 italic text-xs">Upload a CSV file to load cargo items.</td></tr>`;
      document.getElementById("total-items-badge").innerText = "0 units";
      document.getElementById("total-cbm-badge").innerText = "0.00 CBM";
      return;
    }

    let totalQty = 0;
    let totalCbm = 0;
    const frag = document.createDocumentFragment();

    rawItemsData.forEach((item) => {
      totalQty += item.qty;
      totalCbm += (item.l * item.w * item.h * item.qty) / 1000000;

      const tr = document.createElement("tr");
      tr.className = "hover:bg-slate-800/40 transition";
      tr.innerHTML = `
        <td class="py-1.5 px-2.5 font-medium text-white flex items-center space-x-2">
          <span class="w-2.5 h-2.5 rounded-full shrink-0 inline-block" style="background-color: ${item.color}"></span>
          <span class="truncate max-w-[115px]" title="${item.name}">${item.name}</span>
        </td>
        <td class="py-1.5 px-2 text-slate-400 font-mono text-[11px]">${item.l}×${item.w}×${item.h}</td>
        <td class="py-1.5 px-2.5 text-indigo-300 font-bold font-mono text-right">${item.qty}</td>
      `;
      frag.appendChild(tr);
    });

    tbody.appendChild(frag);
    document.getElementById("total-items-badge").innerText = `${totalQty} units`;
    document.getElementById("total-cbm-badge").innerText = `${totalCbm.toFixed(2)} CBM`;
  }

  /* ------------------------------------------------------------------------
     HIGH-DENSITY 3D MAXIMAL FREE-SPACES + WALL-BUILDING PACKING ENGINE
     ------------------------------------------------------------------------ */
  function getUniqueOrientations(l, w, h) {
    const raw = [
      { l: l, w: w, h: h },
      { l: l, w: h, h: w },
      { l: w, w: l, h: h },
      { l: w, w: h, h: l },
      { l: h, w: l, h: w },
      { l: h, w: w, h: l }
    ];
    const unique = [];
    const seen = new Set();
    for (let i = 0; i < raw.length; i++) {
      const o = raw[i];
      const key = `${o.l}_${o.w}_${o.h}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(o);
      }
    }
    return unique;
  }

  function boxesOverlap(a, b) {
    return (
      a.x < b.x + b.l && a.x + a.l > b.x &&
      a.y < b.y + b.h && a.y + a.h > b.y &&
      a.z < b.z + b.w && a.z + a.w > b.z
    );
  }

  function isContainedIn(a, b) {
    return (
      a.x >= b.x && a.y >= b.y && a.z >= b.z &&
      a.x + a.l <= b.x + b.l &&
      a.y + a.h <= b.y + b.h &&
      a.z + a.w <= b.z + b.w
    );
  }

  function updateFreeSpaces(freeSpaces, placedBox, minDim) {
    const nextSpaces = [];

    for (let i = 0; i < freeSpaces.length; i++) {
      const fs = freeSpaces[i];
      if (!boxesOverlap(fs, placedBox)) {
        nextSpaces.push(fs);
        continue;
      }

      if (placedBox.x > fs.x) {
        const nl = placedBox.x - fs.x;
        if (nl >= minDim) nextSpaces.push({ x: fs.x, y: fs.y, z: fs.z, l: nl, w: fs.w, h: fs.h });
      }
      if (placedBox.x + placedBox.l < fs.x + fs.l) {
        const nx = placedBox.x + placedBox.l;
        const nl = (fs.x + fs.l) - nx;
        if (nl >= minDim) nextSpaces.push({ x: nx, y: fs.y, z: fs.z, l: nl, w: fs.w, h: fs.h });
      }
      if (placedBox.y > fs.y) {
        const nh = placedBox.y - fs.y;
        if (nh >= minDim) nextSpaces.push({ x: fs.x, y: fs.y, z: fs.z, l: fs.l, w: fs.w, h: nh });
      }
      if (placedBox.y + placedBox.h < fs.y + fs.h) {
        const ny = placedBox.y + placedBox.h;
        const nh = (fs.y + fs.h) - ny;
        if (nh >= minDim) nextSpaces.push({ x: fs.x, y: ny, z: fs.z, l: fs.l, w: fs.w, h: nh });
      }
      if (placedBox.z > fs.z) {
        const nw = placedBox.z - fs.z;
        if (nw >= minDim) nextSpaces.push({ x: fs.x, y: fs.y, z: fs.z, l: fs.l, w: nw, h: fs.h });
      }
      if (placedBox.z + placedBox.w < fs.z + fs.w) {
        const nz = placedBox.z + placedBox.w;
        const nw = (fs.z + fs.w) - nz;
        if (nw >= minDim) nextSpaces.push({ x: fs.x, y: fs.y, z: nz, l: fs.l, w: nw, h: fs.h });
      }
    }

    nextSpaces.sort((a, b) => (b.l * b.w * b.h) - (a.l * a.w * a.h));

    const maximal = [];
    for (let i = 0; i < nextSpaces.length; i++) {
      const cand = nextSpaces[i];
      let dominated = false;
      for (let j = 0; j < maximal.length; j++) {
        if (isContainedIn(cand, maximal[j])) {
          dominated = true;
          break;
        }
      }
      if (!dominated) maximal.push(cand);
    }

    maximal.sort((a, b) => (a.x - b.x) || (a.y - b.y) || (a.z - b.z));
    return maximal;
  }

  function executeSinglePackingPass(skuGroups, cL, cW, cH, strategyMode, minDim) {
    let freeSpaces = [{ x: 0, y: 0, z: 0, l: cL, w: cW, h: cH }];
    const packedBoxes = [];
    const unpackedBoxes = [];

    const pool = [];
    for (let g = 0; g < skuGroups.length; g++) {
      const grp = skuGroups[g];
      const oris = getUniqueOrientations(grp.l, grp.w, grp.h);
      for (let q = 0; q < grp.qty; q++) {
        pool.push({
          id: grp.startId + q,
          name: grp.name,
          l: grp.l,
          w: grp.w,
          h: grp.h,
          color: grp.color,
          volume: grp.unitVol,
          orientations: oris
        });
      }
    }

    for (let bIdx = 0; bIdx < pool.length; bIdx++) {
      const box = pool[bIdx];
      const orientations = box.orientations;

      let bestSpaceIdx = -1;
      let bestOri = null;
      let bestScore = Infinity;

      for (let sIdx = 0; sIdx < freeSpaces.length; sIdx++) {
        const fs = freeSpaces[sIdx];
        if (fs.l * fs.w * fs.h < box.volume) continue;
        if (bestSpaceIdx !== -1 && fs.x > freeSpaces[bestSpaceIdx].x + 80) break;

        for (let oIdx = 0; oIdx < orientations.length; oIdx++) {
          const ori = orientations[oIdx];
          if (ori.l <= fs.l && ori.w <= fs.w && ori.h <= fs.h) {
            let score = fs.x * 100000 + fs.y * 600 + fs.z * 50;

            if (strategyMode === 0) {
              score += (fs.w % ori.w) * 14 + (fs.h % ori.h) * 14 + ori.l * 2;
            } else if (strategyMode === 1) {
              score += ori.l * 28 + (fs.w - ori.w) * 4;
            } else if (strategyMode === 2) {
              score += Math.min(fs.w - ori.w, fs.h - ori.h) * 16 + ori.h * 5;
            } else {
              score += ori.h * 22 + (fs.w % ori.w) * 10;
            }

            if (score < bestScore) {
              bestScore = score;
              bestSpaceIdx = sIdx;
              bestOri = ori;
            }
          }
        }
      }

      if (bestSpaceIdx !== -1 && bestOri) {
        const fs = freeSpaces[bestSpaceIdx];
        const placed = {
          id: box.id,
          name: box.name,
          color: box.color,
          x: fs.x,
          y: fs.y,
          z: fs.z,
          l: bestOri.l,
          w: bestOri.w,
          h: bestOri.h,
          volume: box.volume
        };

        if (
          placed.x >= 0 && placed.y >= 0 && placed.z >= 0 &&
          placed.x + placed.l <= cL &&
          placed.y + placed.h <= cH &&
          placed.z + placed.w <= cW
        ) {
          packedBoxes.push(placed);
          freeSpaces = updateFreeSpaces(freeSpaces, placed, minDim);
        } else {
          unpackedBoxes.push(box);
        }
      } else {
        unpackedBoxes.push(box);
      }
    }

    let packedVolume = 0;
    for (let i = 0; i < packedBoxes.length; i++) packedVolume += packedBoxes[i].volume;
    return { packedBoxes, unpackedBoxes, packedVolume };
  }

  window.runPackingAlgorithmAsync = async function () {
    if (isPackingBusy) return;
    if (!rawItemsData || rawItemsData.length === 0) {
      showModal("No Cargo Data", "Please upload a CSV file first before running the packing algorithm.");
      return;
    }

    await ensureLibraries();
    initThreeJS();
    stopPlayback();
    isPackingBusy = true;

    const btn = document.getElementById("run-pack-btn");
    const btnIcon = document.getElementById("run-pack-icon");
    const btnText = document.getElementById("run-pack-text");
    const progWrap = document.getElementById("packing-progress-wrap");
    const progBar = document.getElementById("packing-progress-bar");
    const progLabel = document.getElementById("packing-progress-label");
    const progPct = document.getElementById("packing-progress-pct");

    btn.disabled = true;
    btnIcon.className = "fa-solid fa-spinner fa-spin";
    btnText.innerText = "Optimizing 3D Layout...";
    progWrap.classList.remove("hidden");
    document.getElementById("canvas-status-label").innerText = "Running AI Multi-Pass Packing...";

    try {
      const typeKey = document.getElementById("container-select").value;
      const containerSpec = CONTAINERS[typeKey];

      const cL = Math.round(containerSpec.l * 100);
      const cW = Math.round(containerSpec.w * 100);
      const cH = Math.round(containerSpec.h * 100);

      let idCounter = 1;
      let minDim = Infinity;
      const skuGroups = rawItemsData.map((item) => {
        const l = Math.round(item.l);
        const w = Math.round(item.w);
        const h = Math.round(item.h);
        const qty = parseInt(item.qty, 10);
        minDim = Math.min(minDim, l, w, h);
        const grp = {
          name: item.name,
          l, w, h, qty,
          color: item.color,
          unitVol: l * w * h,
          totalVol: l * w * h * qty,
          maxEdge: Math.max(l, w, h),
          footprint: Math.max(l * w, l * h, w * h),
          startId: idCounter
        };
        idCounter += qty;
        return grp;
      });

      const totalUnits = skuGroups.reduce((s, g) => s + g.qty, 0);

      const passes = [
        { label: "SKU Batch Wall (Harmonic)", order: [...skuGroups].sort((a, b) => b.totalVol - a.totalVol), mode: 0 },
        { label: "SKU Batch Wall (Slim-X)", order: [...skuGroups].sort((a, b) => b.totalVol - a.totalVol), mode: 1 },
        { label: "Unit Volume Desc (Harmonic)", order: [...skuGroups].sort((a, b) => b.unitVol - a.unitVol), mode: 0 },
        { label: "Longest Edge Desc (BSSF)", order: [...skuGroups].sort((a, b) => b.maxEdge - a.maxEdge), mode: 2 },
        { label: "Footprint Desc (Flat Layer)", order: [...skuGroups].sort((a, b) => b.footprint - a.footprint), mode: 3 },
        { label: "Randomized Heuristic #1", order: [...skuGroups].sort(() => Math.random() - 0.5), mode: 0 },
        { label: "Randomized Heuristic #2", order: [...skuGroups].sort(() => Math.random() - 0.5), mode: 1 },
        { label: "Randomized Heuristic #3", order: [...skuGroups].sort(() => Math.random() - 0.5), mode: 2 }
      ];

      let bestPass = null;

      for (let p = 0; p < passes.length; p++) {
        const pct = Math.round(((p + 1) / passes.length) * 100);
        progLabel.innerText = `Pass ${p + 1}/${passes.length}: ${passes[p].label}`;
        progPct.innerText = `${pct}%`;
        progBar.style.width = `${pct}%`;

        await new Promise((resolve) => setTimeout(resolve, 16));

        const res = executeSinglePackingPass(passes[p].order, cL, cW, cH, passes[p].mode, minDim);
        if (
          !bestPass ||
          res.packedVolume > bestPass.packedVolume ||
          (res.packedVolume === bestPass.packedVolume && res.packedBoxes.length > bestPass.packedBoxes.length)
        ) {
          bestPass = res;
        }

        if (bestPass.packedBoxes.length === totalUnits) {
          progLabel.innerText = `100% Fit achieved on Pass ${p + 1}!`;
          progPct.innerText = "100%";
          progBar.style.width = "100%";
          break;
        }
      }

      const sortedPacked = bestPass.packedBoxes.sort((a, b) => {
        if (a.x !== b.x) return a.x - b.x;
        if (a.y !== b.y) return a.y - b.y;
        return a.z - b.z;
      });

      sortedPacked.forEach((box, idx) => {
        box.orderNum = idx + 1;
      });

      packedResult = {
        containerSpec,
        cL, cW, cH,
        packedBoxes: sortedPacked,
        unpackedBoxes: bestPass.unpackedBoxes,
        steps: [],
        totalVolume: (cL * cW * cH) / 1000000,
        packedVolume: bestPass.packedVolume / 1000000
      };

      initVisualMeshes();
      rebuildLoadingSteps(true);
      updateStatsUI();
    } catch (err) {
      showModal("Packing Error", "An unexpected error occurred during 3D packing: " + err.message);
    } finally {
      isPackingBusy = false;
      btn.disabled = false;
      btnIcon.className = "fa-solid fa-wand-magic-sparkles";
      btnText.innerText = "Run AI Multi-Pass Packing";
      setTimeout(() => progWrap.classList.add("hidden"), 600);
    }
  };

  /* ------------------------------------------------------------------------
     3D MESH CREATION & STEP PLAYBACK CONTROLS
     ------------------------------------------------------------------------ */
  function getBoxGeometry(l, h, w) {
    const key = `${l}_${h}_${w}`;
    if (!geoCache.has(key)) {
      const geom = new THREE.BoxGeometry(l / 100, h / 100, w / 100);
      geoCache.set(key, geom);
      edgeGeoCache.set(key, new THREE.EdgesGeometry(geom));
    }
    return { geom: geoCache.get(key), edgeGeom: edgeGeoCache.get(key) };
  }

  function getBoxMaterials(colorHex) {
    if (!normalMatCache.has(colorHex)) {
      normalMatCache.set(colorHex, new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.48,
        metalness: 0.06
      }));
      highlightMatCache.set(colorHex, new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: new THREE.Color(0xfef08a),
        emissiveIntensity: 0.32,
        roughness: 0.3,
        metalness: 0.1
      }));
    }
    return {
      normal: normalMatCache.get(colorHex),
      highlight: highlightMatCache.get(colorHex)
    };
  }

  function initVisualMeshes() {
    boxesMeshGroup.clear();
    allBoxMeshes = [];

    if (!packedResult || packedResult.packedBoxes.length === 0) return;

    packedResult.packedBoxes.forEach((box) => {
      const { geom, edgeGeom } = getBoxGeometry(box.l, box.h, box.w);
      const mats = getBoxMaterials(box.color);

      const mesh = new THREE.Mesh(geom, mats.normal);
      mesh.position.set(
        (box.x + box.l / 2) / 100,
        (box.y + box.h / 2) / 100,
        (box.z + box.w / 2) / 100
      );

      const wireframe = new THREE.LineSegments(edgeGeom, normalEdgeMat);
      mesh.add(wireframe);

      mesh.userData = {
        orderNum: box.orderNum,
        stepIndex: 1,
        boxName: box.name,
        color: box.color,
        l: box.l,
        w: box.w,
        h: box.h,
        x: box.x,
        y: box.y,
        z: box.z,
        wireframe: wireframe,
        normalMat: mats.normal,
        highlightMat: mats.highlight
      };

      boxesMeshGroup.add(mesh);
      allBoxMeshes.push(mesh);
    });
  }

  window.onStepModeChange = function () {
    const mode = document.getElementById("step-mode-select").value;
    const batchWrap = document.getElementById("batch-size-wrap");
    const batchInput = document.getElementById("batch-size-input");

    if (mode === "single") {
      batchWrap.classList.add("opacity-40", "pointer-events-none");
      batchInput.value = 1;
    } else if (mode === "batch") {
      batchWrap.classList.remove("opacity-40", "pointer-events-none");
      if (parseInt(batchInput.value, 10) <= 1) batchInput.value = 10;
    } else {
      batchWrap.classList.add("opacity-40", "pointer-events-none");
    }

    if (packedResult) {
      stopPlayback();
      rebuildLoadingSteps(false);
    }
  };

  window.onBatchSizeInput = function () {
    if (!packedResult) return;
    const mode = document.getElementById("step-mode-select").value;
    if (mode !== "batch") return;
    stopPlayback();
    rebuildLoadingSteps(false);
  };

  function rebuildLoadingSteps(showFullAfter = false) {
    if (!packedResult || packedResult.packedBoxes.length === 0) return;

    const mode = document.getElementById("step-mode-select").value;
    const boxes = packedResult.packedBoxes;
    const steps = [];

    if (mode === "single") {
      for (let i = 0; i < boxes.length; i++) {
        steps.push([boxes[i]]);
      }
    } else if (mode === "batch") {
      let n = parseInt(document.getElementById("batch-size-input").value, 10);
      if (isNaN(n) || n < 1) n = 1;
      for (let i = 0; i < boxes.length; i += n) {
        steps.push(boxes.slice(i, i + n));
      }
    } else {
      let currentBatch = [];
      let currentWall = Math.floor(boxes[0].x / 60);
      for (let i = 0; i < boxes.length; i++) {
        const boxWall = Math.floor(boxes[i].x / 60);
        if (boxWall !== currentWall || currentBatch.length >= 35) {
          if (currentBatch.length > 0) {
            steps.push(currentBatch);
            currentBatch = [];
          }
          currentWall = boxWall;
        }
        currentBatch.push(boxes[i]);
      }
      if (currentBatch.length > 0) steps.push(currentBatch);
    }

    packedResult.steps = steps;

    const orderToStep = new Int32Array(boxes.length + 1);
    steps.forEach((stepArr, idx) => {
      const stepNum = idx + 1;
      for (let j = 0; j < stepArr.length; j++) {
        orderToStep[stepArr[j].orderNum] = stepNum;
      }
    });

    for (let i = 0; i < allBoxMeshes.length; i++) {
      const mesh = allBoxMeshes[i];
      mesh.userData.stepIndex = orderToStep[mesh.userData.orderNum];
    }

    const slider = document.getElementById("step-slider");
    slider.min = 0;
    slider.max = steps.length;
    document.getElementById("slider-max-label").innerText = steps.length;

    if (showFullAfter) {
      currentStepIndex = steps.length;
      applyStepVisuals(false);
    } else {
      currentStepIndex = Math.min(Math.max(1, currentStepIndex), steps.length);
      applyStepVisuals(true);
    }
  }

  function updateStatsUI() {
    if (!packedResult) return;

    const cVol = packedResult.totalVolume;
    const pVol = packedResult.packedVolume;
    const eff = Math.min(100, (pVol / cVol) * 100);

    document.getElementById("stat-container-vol").innerText = `${cVol.toFixed(2)} CBM`;
    document.getElementById("stat-packed-vol").innerText = `${pVol.toFixed(2)} CBM`;
    document.getElementById("stat-efficiency").innerText = `${eff.toFixed(1)}%`;
    document.getElementById("efficiency-bar").style.width = `${eff.toFixed(1)}%`;

    const packedCount = packedResult.packedBoxes.length;
    const totalUnits = packedCount + packedResult.unpackedBoxes.length;
    document.getElementById("stat-packed-units").innerText = `${packedCount} / ${totalUnits}`;

    const summaryEl = document.getElementById("packing-summary-text");
    if (packedResult.unpackedBoxes.length === 0) {
      summaryEl.className = "text-[11px] text-emerald-400 font-medium leading-snug";
      summaryEl.innerText = `✓ 100% Fit! All ${packedCount} cartons (${pVol.toFixed(2)} CBM) fit inside ${packedResult.containerSpec.name}.`;
    } else {
      summaryEl.className = "text-[11px] text-amber-400 font-medium leading-snug";
      summaryEl.innerText = `Packed ${packedCount} of ${totalUnits} cartons (${pVol.toFixed(2)} CBM). ${packedResult.unpackedBoxes.length} cartons could not fit.`;
    }
  }

  function applyStepVisuals(highlightActiveStep = true) {
    if (!packedResult || packedResult.steps.length === 0) return;

    const totalSteps = packedResult.steps.length;
    const totalCartons = packedResult.packedBoxes.length;
    currentStepIndex = Math.max(0, Math.min(currentStepIndex, totalSteps));

    document.getElementById("step-slider").value = currentStepIndex;

    for (let i = 0; i < allBoxMeshes.length; i++) {
      const mesh = allBoxMeshes[i];
      const sIdx = mesh.userData.stepIndex;

      if (sIdx <= currentStepIndex) {
        mesh.visible = true;
        if (highlightActiveStep && sIdx === currentStepIndex) {
          mesh.material = mesh.userData.highlightMat;
          mesh.userData.wireframe.material = highlightEdgeMat;
        } else {
          mesh.material = mesh.userData.normalMat;
          mesh.userData.wireframe.material = normalEdgeMat;
        }
      } else {
        mesh.visible = false;
      }
    }

    const titleEl = document.getElementById("step-instruction-title");
    const descEl = document.getElementById("step-instruction-desc");
    const statusEl = document.getElementById("canvas-status-label");

    if (currentStepIndex === 0) {
      titleEl.innerText = `Step 0 of ${totalSteps} (0 / ${totalCartons} Cartons)`;
      descEl.innerText = `Empty ${packedResult.containerSpec.name} — Press Next or Play to begin loading from the Back Wall.`;
      statusEl.innerText = `Empty Container (Step 0 / ${totalSteps})`;
      return;
    }

    const activeBatch = packedResult.steps[currentStepIndex - 1];
    const firstNum = activeBatch[0].orderNum;
    const lastNum = activeBatch[activeBatch.length - 1].orderNum;
    const rangeText = firstNum === lastNum
      ? `Carton ${firstNum} / ${totalCartons}`
      : `Cartons ${firstNum}–${lastNum} / ${totalCartons}`;

    const grouped = new Map();
    activeBatch.forEach((b) => {
      const key = `${b.name}__${b.l}x${b.w}x${b.h}`;
      if (!grouped.has(key)) {
        grouped.set(key, { name: b.name, dims: `${b.l}×${b.w}×${b.h} cm`, count: 0 });
      }
      grouped.get(key).count++;
    });

    const descParts = [];
    grouped.forEach((v) => descParts.push(`${v.count}x ${v.name} [${v.dims}]`));

    if (!highlightActiveStep && currentStepIndex === totalSteps) {
      titleEl.innerText = `Full Container View (${totalCartons} Cartons • ${totalSteps} Steps)`;
      descEl.innerText = `All ${totalCartons} packed cartons shown. Use Prev, Next, or the Timeline Slider to inspect individual steps.`;
      statusEl.innerText = `Full Container (${totalCartons} cartons)`;
    } else {
      titleEl.innerText = `Step ${currentStepIndex} of ${totalSteps} (${rangeText})`;
      descEl.innerText = `Load: ${descParts.join(", ")}`;
      statusEl.innerText = `Step ${currentStepIndex} / ${totalSteps} (${lastNum}/${totalCartons} cartons)`;
    }
  }

  window.onSliderScrub = function (val) {
    if (!packedResult) return;
    stopPlayback();
    currentStepIndex = parseInt(val, 10);
    applyStepVisuals(true);
  };

  window.stepReset = function () {
    if (!packedResult) return;
    stopPlayback();
    currentStepIndex = 0;
    applyStepVisuals(true);
  };

  window.stepPrev = function () {
    if (!packedResult) return;
    stopPlayback();
    if (currentStepIndex > 0) {
      currentStepIndex--;
      applyStepVisuals(true);
    }
  };

  window.stepNext = function () {
    if (!packedResult) return;
    stopPlayback();
    if (currentStepIndex < packedResult.steps.length) {
      currentStepIndex++;
      applyStepVisuals(true);
    }
  };

  window.showFullContainer = function () {
    if (!packedResult || packedResult.steps.length === 0) return;
    stopPlayback();
    currentStepIndex = packedResult.steps.length;
    applyStepVisuals(false);
  };

  function getPlayDelayMs() {
    const speed = parseFloat(document.getElementById("speed-select").value) || 1;
    const mode = document.getElementById("step-mode-select").value;
    const baseMs = mode === "single" ? 350 : 900;
    return Math.max(30, Math.round(baseMs / speed));
  }

  window.onSpeedChange = function () {
    if (isPlaying) {
      clearInterval(playTimer);
      playTimer = setInterval(advancePlaybackTick, getPlayDelayMs());
    }
  };

  window.togglePlayPause = function () {
    if (!packedResult || packedResult.steps.length === 0) {
      showModal("Notice", "Upload a CSV and run packing first to play the loading sequence.");
      return;
    }
    if (isPlaying) stopPlayback();
    else startPlayback();
  };

  function startPlayback() {
    if (currentStepIndex >= packedResult.steps.length) {
      currentStepIndex = 0;
      applyStepVisuals(true);
    }
    isPlaying = true;
    document.getElementById("play-icon").className = "fa-solid fa-pause";
    document.getElementById("play-text").innerText = "Pause";
    playTimer = setInterval(advancePlaybackTick, getPlayDelayMs());
  }

  function advancePlaybackTick() {
    if (!packedResult || currentStepIndex >= packedResult.steps.length) {
      stopPlayback();
      return;
    }
    currentStepIndex++;
    applyStepVisuals(true);
  }

  function stopPlayback() {
    isPlaying = false;
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    const icon = document.getElementById("play-icon");
    const txt = document.getElementById("play-text");
    if (icon) icon.className = "fa-solid fa-play";
    if (txt) txt.innerText = "Play";
  }

  /* ------------------------------------------------------------------------
     SYNCED WAREHOUSE TALLY SHEET CSV EXPORT
     ------------------------------------------------------------------------ */
  function describeLoadPosition(box, cL, cH) {
    const xRatio = (box.x + box.l / 2) / cL;
    const yRatio = (box.y + box.h / 2) / cH;

    const depthZone = xRatio < 0.33 ? "Back" : (xRatio < 0.67 ? "Mid" : "Front");
    const heightZone = yRatio < 0.33 ? "Floor" : (yRatio < 0.67 ? "Mid-Level" : "Top");
    return `${depthZone} / ${heightZone}`;
  }

  window.downloadTallySheet = function () {
    if (!packedResult || packedResult.steps.length === 0) {
      showModal("No Packed Data", "Please upload a CSV file and run packing before exporting the Tally Sheet.");
      return;
    }

    const mode = document.getElementById("step-mode-select").value;
    const modeLabel = mode === "single"
      ? "CartonByCarton"
      : (mode === "batch" ? `Batch_${document.getElementById("batch-size-input").value}` : "AutoWall");

    let csv = "Step #,Carton Range,Item Name,Dimensions (cm),Qty in Step,Load Position,Cumulative Cartons\n";
    let cumulative = 0;

    packedResult.steps.forEach((stepArr, sIdx) => {
      const stepNum = sIdx + 1;
      const firstNum = stepArr[0].orderNum;
      const lastNum = stepArr[stepArr.length - 1].orderNum;
      const rangeStr = firstNum === lastNum ? `#${firstNum}` : `#${firstNum}-#${lastNum}`;

      const groups = new Map();
      stepArr.forEach((box) => {
        const pos = describeLoadPosition(box, packedResult.cL, packedResult.cH);
        const dims = `${box.l}x${box.w}x${box.h}`;
        const key = `${box.name}|${dims}|${pos}`;
        if (!groups.has(key)) {
          groups.set(key, { name: box.name, dims, pos, qty: 0 });
        }
        groups.get(key).qty++;
      });

      groups.forEach((g) => {
        cumulative += g.qty;
        const safeName = g.name.replace(/"/g, '""');
        csv += `Step ${stepNum},"${rangeStr}","${safeName}","${g.dims}",${g.qty},"${g.pos}",${cumulative}\n`;
      });
    });

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CargoPack_TallySheet_${modeLabel}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  /* ------------------------------------------------------------------------
     LIFECYCLE HOOKS
     ------------------------------------------------------------------------ */
  window.Planner3D = {
    onOpen: async () => {
      await ensureLibraries();
      initThreeJS();
      updateContainerInfoDisplay();
      setTimeout(onWindowResize, 50);
    }
  };

  window.addEventListener("DOMContentLoaded", () => {
    updateContainerInfoDisplay();
    window.addEventListener("resize", onWindowResize);

    document.getElementById("container-select").addEventListener("change", () => {
      updateContainerInfoDisplay();
      updateContainerWireframe();
      if (rawItemsData.length > 0 && !isPackingBusy) {
        runPackingAlgorithmAsync();
      }
    });

    const dz = document.getElementById("csv-dropzone");
    dz.addEventListener("dragover", (e) => {
      e.preventDefault();
      dz.classList.add("border-indigo-400", "bg-indigo-950/30");
    });
    dz.addEventListener("dragleave", () => {
      dz.classList.remove("border-indigo-400", "bg-indigo-950/30");
    });
    dz.addEventListener("drop", () => {
      dz.classList.remove("border-indigo-400", "bg-indigo-950/30");
    });
  });
})();
