/* ==========================================================================
   CALCULATOR.JS — Automatic Packing & CBM Calculator (Home Decor Export)
   Tuned for Iron/Aluminium (Powder-Coated & Enamelled) Trays/Bowls & Wood
   ========================================================================== */

(function () {
  "use strict";

  const STORAGE_STD_KEY = "export_packing_standards_v2";
  const STORAGE_LIST_KEY = "export_packing_list_v1";
  const CM_PER_INCH = 2.54;
  const CFT_PER_CBM = 35.3147;
  const FLAP_FACTOR = 1.15;

  const DEFAULT_STANDARDS = {
    ply5: 1.0,          // cm per dim (5-ply individual inner box)
    ply7: 1.6,          // cm per dim (7-ply master carton)
    maxTargetWt: 18.0,  // kg target max (15-20 kg ideal)
    cushPowder: 1.2,    // cm per dim (Polybag + single bubble wrap)
    cushEnamel: 1.8,    // cm per dim (Butter paper + bubble pouch + rim protection)
    cushWood: 1.5,      // cm per dim (Polybag + EPE foam sheet)
    cushMix: 2.2,       // cm per dim (Foam + bubble wrap)
    cushGlass: 4.0,     // cm per dim (Thermocol)
    mailInner: 2.0,     // extra cm on inner box for Mail-Order / Drop-Test
    mailMaster: 1.5,    // extra cm on master carton for Mail-Order
    mailWtPct: 4.0,     // extra % cushioning weight for Mail-Order
    gsm5: 750,          // 5-ply board GSM
    gsm7: 1100,         // 7-ply board GSM
    wtPowder: 3.5,      // % of product net weight
    wtEnamel: 4.5,      // %
    wtWood: 4.5,        // %
    wtMix: 6.0,         // %
    wtGlass: 10.0       // %
  };

  const MATERIAL_LABELS = {
    powder: "Powder-Coated Metal",
    enamel: "Enamelled Metal",
    wood: "Wooden Trays/Decor",
    mix: "Mix Decor",
    glass: "Glass/Fragile"
  };

  const PACK_LABELS = {
    normal: "Normal Export",
    mailorder: "Mail-Order / Drop-Test"
  };

  let standards = loadStandards();
  let packingList = loadPackingList();
  let currentUnit = "in";
  let lastCalculation = null;

  const el = (id) => document.getElementById(id);

  const stdInputs = {
    ply5: el("stdPly5"),
    ply7: el("stdPly7"),
    maxTargetWt: el("stdMaxWt"),
    cushPowder: el("stdCushPowder"),
    cushEnamel: el("stdCushEnamel"),
    cushWood: el("stdCushWood"),
    cushMix: el("stdCushMix"),
    cushGlass: el("stdCushGlass"),
    mailInner: el("stdMailInner"),
    mailMaster: el("stdMailMaster"),
    mailWtPct: el("stdMailWtPct"),
    gsm5: el("stdGsm5"),
    gsm7: el("stdGsm7"),
    wtPowder: el("stdWtPowder"),
    wtEnamel: el("stdWtEnamel"),
    wtWood: el("stdWtWood"),
    wtMix: el("stdWtMix"),
    wtGlass: el("stdWtGlass")
  };

  function loadStandards() {
    try {
      const saved = localStorage.getItem(STORAGE_STD_KEY);
      return saved ? Object.assign({}, DEFAULT_STANDARDS, JSON.parse(saved)) : Object.assign({}, DEFAULT_STANDARDS);
    } catch (e) {
      return Object.assign({}, DEFAULT_STANDARDS);
    }
  }

  function saveStandards() {
    try {
      localStorage.setItem(STORAGE_STD_KEY, JSON.stringify(standards));
    } catch (e) {}
  }

  function loadPackingList() {
    try {
      const saved = localStorage.getItem(STORAGE_LIST_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  }

  function savePackingList() {
    try {
      localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(packingList));
    } catch (e) {}
  }

  function showToast(msg) {
    if (window.AppNav && window.AppNav.showToast) {
      window.AppNav.showToast(msg);
      return;
    }
    const toast = el("toast");
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.remove("show"), 2200);
  }

  function copyTextToClipboard(text, successMsg) {
    const fallbackCopy = () => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand("copy");
        showToast(successMsg || "Copied!");
      } catch (err) {
        showToast("Copy failed. Please copy manually.");
      }
      document.body.removeChild(ta);
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg || "Copied!"),
        () => fallbackCopy()
      );
    } else {
      fallbackCopy();
    }
  }

  function fmtDimCm(l, w, h) {
    return `${l.toFixed(1)} × ${w.toFixed(1)} × ${h.toFixed(1)} cm`;
  }

  function fmtDimIn(l, w, h) {
    return `${(l / CM_PER_INCH).toFixed(2)} × ${(w / CM_PER_INCH).toFixed(2)} × ${(h / CM_PER_INCH).toFixed(2)} in`;
  }

  function calcBoxWeightKg(lCm, wCm, hCm, gsm) {
    const areaM2 = (2 * (lCm * wCm + wCm * hCm + hCm * lCm)) / 10000;
    return areaM2 * FLAP_FACTOR * (gsm / 1000);
  }

  function findOptimalLayout(n, uL, uW, uH) {
    let best = { a: n, b: 1, c: 1, score: Infinity };
    for (let a = 1; a <= n; a++) {
      if (n % a !== 0) continue;
      const rem = n / a;
      for (let b = 1; b <= rem; b++) {
        if (rem % b !== 0) continue;
        const c = rem / b;
        const mL = uL * a;
        const mW = uW * b;
        const mH = uH * c;
        const maxDim = Math.max(mL, mW, mH);
        const surface = 2 * (mL * mW + mW * mH + mH * mL);
        const oversizePenalty = maxDim > 75 ? (maxDim - 75) * 500 : 0;
        const score = surface + oversizePenalty;
        if (score < best.score) {
          best = { a, b, c, score };
        }
      }
    }
    return best;
  }

  function computePackingForPcs(pcs, manualDims) {
    const rawL = Math.max(0.1, parseFloat(el("prodL").value) || 0);
    const rawW = Math.max(0.1, parseFloat(el("prodW").value) || 0);
    const rawH = Math.max(0.1, parseFloat(el("prodH").value) || 0);
    const prodWt = Math.max(0.01, parseFloat(el("prodWt").value) || 0);
    const material = el("materialType").value;
    const packType = el("packingType").value;
    const useInner = el("useInnerBox").checked;

    const prodL = currentUnit === "in" ? rawL * CM_PER_INCH : rawL;
    const prodW = currentUnit === "in" ? rawW * CM_PER_INCH : rawW;
    const prodH = currentUnit === "in" ? rawH * CM_PER_INCH : rawH;

    const cushMap = {
      powder: standards.cushPowder,
      enamel: standards.cushEnamel,
      wood: standards.cushWood,
      mix: standards.cushMix,
      glass: standards.cushGlass
    };
    const wtPctMap = {
      powder: standards.wtPowder,
      enamel: standards.wtEnamel,
      wood: standards.wtWood,
      mix: standards.wtMix,
      glass: standards.wtGlass
    };

    const matCush = cushMap[material] !== undefined ? cushMap[material] : 1.5;
    const matWtPct = wtPctMap[material] !== undefined ? wtPctMap[material] : 4.0;
    const isMailOrder = packType === "mailorder";

    const extraInner = isMailOrder ? standards.mailInner : 0;
    const extraMaster = isMailOrder ? standards.mailMaster : 0;
    const totalCushWtPct = matWtPct + (isMailOrder ? standards.mailWtPct : 0);

    let innerL = 0, innerW = 0, innerH = 0;
    let unitL, unitW, unitH;

    if (useInner) {
      innerL = prodL + matCush + extraInner + standards.ply5;
      innerW = prodW + matCush + extraInner + standards.ply5;
      innerH = prodH + matCush + extraInner + standards.ply5;
      unitL = innerL;
      unitW = innerW;
      unitH = innerH;
    } else {
      unitL = prodL + matCush + extraInner;
      unitW = prodW + matCush + extraInner;
      unitH = prodH + matCush + extraInner;
    }

    let layout;
    if (manualDims) {
      layout = { a: manualDims.a, b: manualDims.b, c: manualDims.c };
      pcs = layout.a * layout.b * layout.c;
    } else {
      layout = findOptimalLayout(pcs, unitL, unitW, unitH);
    }

    const masterL = unitL * layout.a + standards.ply7 + extraMaster;
    const masterW = unitW * layout.b + standards.ply7 + extraMaster;
    const masterH = unitH * layout.c + standards.ply7 + extraMaster;

    const cbm = (masterL * masterW * masterH) / 1000000;
    const cft = cbm * CFT_PER_CBM;

    const netWt = prodWt * pcs;
    const innerBoxWtTotal = useInner ? calcBoxWeightKg(innerL, innerW, innerH, standards.gsm5) * pcs : 0;
    const masterCartonWt = calcBoxWeightKg(masterL, masterW, masterH, standards.gsm7);
    const totalCartonWt = innerBoxWtTotal + masterCartonWt;
    const cushionWt = netWt * (totalCushWtPct / 100);
    const grossWt = netWt + totalCartonWt + cushionWt;

    return {
      itemCode: (el("itemCode").value || "Untitled Item").trim(),
      rawL, rawW, rawH,
      unit: currentUnit,
      prodL, prodW, prodH, prodWt,
      material, packType, useInner,
      pcs, layout,
      innerL, innerW, innerH,
      masterL, masterW, masterH,
      cbm, cft,
      netWt, totalCartonWt, cushionWt, grossWt
    };
  }

  function autoSuggestPieces() {
    const practicalCounts = [1, 2, 4, 6, 8, 9, 10, 12, 16, 18, 24, 30, 36, 48];
    const maxWt = standards.maxTargetWt || 18;
    let bestPcs = 1;
    let bestScore = -Infinity;

    for (const n of practicalCounts) {
      const res = computePackingForPcs(n, null);
      const maxDim = Math.max(res.masterL, res.masterW, res.masterH);
      if (res.grossWt > 22 && n > 1) continue;

      let score = 0;
      if (res.grossWt >= 14.5 && res.grossWt <= Math.max(20, maxWt)) {
        score += 100 - Math.abs(res.grossWt - maxWt) * 3;
      } else if (res.grossWt < 14.5) {
        score += 50 + res.grossWt * 2;
      } else {
        score += 40 - (res.grossWt - 20) * 10;
      }

      if (maxDim > 75) {
        score -= (maxDim - 75) * 1.5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestPcs = n;
      }
    }

    el("manualLayoutToggle").checked = false;
    el("manualLayoutInputs").style.display = "none";
    el("pcsPerMaster").value = bestPcs;
    updateLiveCalculation();
    showToast(`Auto-suggested ${bestPcs} pcs / master carton`);
  }

  function updateLiveCalculation() {
    const isManual = el("manualLayoutToggle").checked;
    let pcs = Math.max(1, parseInt(el("pcsPerMaster").value, 10) || 1);
    let manualDims = null;

    if (isManual) {
      const a = Math.max(1, parseInt(el("layL").value, 10) || 1);
      const b = Math.max(1, parseInt(el("layW").value, 10) || 1);
      const c = Math.max(1, parseInt(el("layH").value, 10) || 1);
      manualDims = { a, b, c };
      pcs = a * b * c;
      el("pcsPerMaster").value = pcs;
    }

    const res = computePackingForPcs(pcs, manualDims);
    lastCalculation = res;

    el("autoLayoutHint").textContent = `${isManual ? "Manual" : "Auto"}: ${res.layout.a} × ${res.layout.b} × ${res.layout.c}`;
    el("outLayoutBadge").textContent = `${res.layout.a}×${res.layout.b}×${res.layout.c} (${res.pcs} pcs)`;

    if (res.useInner) {
      el("innerTag").textContent = "5-Ply Active";
      el("innerTag").style.color = "var(--teal)";
      el("outInnerCm").textContent = fmtDimCm(res.innerL, res.innerW, res.innerH);
      el("outInnerIn").textContent = fmtDimIn(res.innerL, res.innerW, res.innerH);
    } else {
      el("innerTag").textContent = "Disabled";
      el("innerTag").style.color = "var(--text-light)";
      el("outInnerCm").textContent = "N/A — Direct Master";
      el("outInnerIn").textContent = "No 5-Ply Inner Box";
    }

    el("outMasterCm").textContent = fmtDimCm(res.masterL, res.masterW, res.masterH);
    el("outMasterIn").textContent = fmtDimIn(res.masterL, res.masterW, res.masterH);

    el("outCbm").textContent = `${res.cbm.toFixed(4)} CBM`;
    el("outCft").textContent = `${res.cft.toFixed(2)} CFT`;
    el("est20gp").textContent = res.cbm > 0 ? `${Math.floor(28 / res.cbm)} ctns` : "0 ctns";
    el("est40gp").textContent = res.cbm > 0 ? `${Math.floor(58 / res.cbm)} ctns` : "0 ctns";
    el("est40hc").textContent = res.cbm > 0 ? `${Math.floor(68 / res.cbm)} ctns` : "0 ctns";

    el("outPcsSummary").textContent = `${res.pcs} pcs / ctn`;
    el("outGrossWt").textContent = `${res.grossWt.toFixed(2)} kg`;
    el("outNetWt").textContent = `${res.netWt.toFixed(2)} kg`;
    el("outCartonWt").textContent = `${res.totalCartonWt.toFixed(2)} kg`;
    el("outCushionWt").textContent = `${res.cushionWt.toFixed(2)} kg`;

    const badge = el("weightStatusBadge");
    badge.className = "badge";
    if (res.grossWt >= 15 && res.grossWt <= 20) {
      badge.classList.add("badge-green");
      badge.textContent = "✓ Optimal Weight (15–20 kg)";
    } else if (res.grossWt < 15) {
      badge.classList.add("badge-blue");
      badge.textContent = "Light Carton (< 15 kg)";
    } else if (res.grossWt <= 24) {
      badge.classList.add("badge-amber");
      badge.textContent = "⚠ Heavy Carton (> 20 kg)";
    } else {
      badge.classList.add("badge-red");
      badge.textContent = "⚠ Overweight Alert (> 24 kg)";
    }
  }

  function formatBuyerEmail(item) {
    const innerStr = item.useInner
      ? `${fmtDimIn(item.innerL, item.innerW, item.innerH)} (${fmtDimCm(item.innerL, item.innerW, item.innerH)})`
      : "N/A (Direct Master Packing)";

    return [
      `PACKING & CBM SUMMARY`,
      `----------------------------------------`,
      `Item Code / Name : ${item.itemCode}`,
      `Material         : ${MATERIAL_LABELS[item.material] || item.material}`,
      `Packing Standard : ${PACK_LABELS[item.packType]}`,
      `Product Size     : ${item.rawL} × ${item.rawW} × ${item.rawH} ${item.unit}`,
      `5-Ply Inner Box  : ${innerStr}`,
      `7-Ply Master Ctn : ${fmtDimIn(item.masterL, item.masterW, item.masterH)} (${fmtDimCm(item.masterL, item.masterW, item.masterH)})`,
      `Pcs / Master Ctn : ${item.pcs} pcs (Layout: ${item.layout.a}×${item.layout.b}×${item.layout.c})`,
      `Master CBM       : ${item.cbm.toFixed(4)} CBM (${item.cft.toFixed(2)} CFT)`,
      `Net Weight       : ${item.netWt.toFixed(2)} kg`,
      `Est. Gross Wt    : ${item.grossWt.toFixed(2)} kg`
    ].join("\n");
  }

  function formatPashaRow(item) {
    const innerIn = item.useInner ? fmtDimIn(item.innerL, item.innerW, item.innerH) : "N/A";
    const innerCm = item.useInner ? fmtDimCm(item.innerL, item.innerW, item.innerH) : "N/A";
    return [
      item.itemCode,
      MATERIAL_LABELS[item.material] || item.material,
      PACK_LABELS[item.packType],
      `${item.rawL}x${item.rawW}x${item.rawH} ${item.unit}`,
      item.pcs,
      innerIn,
      innerCm,
      fmtDimIn(item.masterL, item.masterW, item.masterH),
      fmtDimCm(item.masterL, item.masterW, item.masterH),
      item.cbm.toFixed(4),
      item.netWt.toFixed(2),
      item.grossWt.toFixed(2)
    ].join("\t");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderPackingList() {
    const tbody = el("packingTableBody");
    const tfoot = el("packingTableFoot");
    el("listCount").textContent = packingList.length;

    if (packingList.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="10" class="empty-state">
            No items added yet. Calculate an item above and click <strong>"+ Add to Packing List"</strong> to build your export sheet.
          </td>
        </tr>`;
      tfoot.style.display = "none";
      return;
    }

    let totalPcs = 0, totalCbm = 0, totalNet = 0, totalGross = 0;

    tbody.innerHTML = packingList.map((item, idx) => {
      totalPcs += item.pcs;
      totalCbm += item.cbm;
      totalNet += item.netWt;
      totalGross += item.grossWt;

      const innerHtml = item.useInner
        ? `<div><strong>${fmtDimIn(item.innerL, item.innerW, item.innerH)}</strong></div><div style="color:var(--text-light);font-size:0.75rem;">${fmtDimCm(item.innerL, item.innerW, item.innerH)}</div>`
        : `<span style="color:var(--text-light);">Direct Master</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(item.itemCode)}</strong></td>
          <td>
            <div>${MATERIAL_LABELS[item.material] || item.material}</div>
            <div style="color:var(--text-light);font-size:0.74rem;">${PACK_LABELS[item.packType]}</div>
          </td>
          <td>${item.rawL} × ${item.rawW} × ${item.rawH} ${item.unit}</td>
          <td><strong>${item.pcs}</strong></td>
          <td>${innerHtml}</td>
          <td>
            <div><strong>${fmtDimIn(item.masterL, item.masterW, item.masterH)}</strong></div>
            <div style="color:var(--text-light);font-size:0.75rem;">${fmtDimCm(item.masterL, item.masterW, item.masterH)}</div>
          </td>
          <td><strong>${item.cbm.toFixed(4)}</strong></td>
          <td>${item.netWt.toFixed(2)} kg</td>
          <td><strong>${item.grossWt.toFixed(2)} kg</strong></td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn btn-outline btn-sm" data-copy-idx="${idx}" title="Copy Row">Copy</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-del-idx="${idx}" title="Delete">✕</button>
          </td>
        </tr>
      `;
    }).join("");

    tfoot.style.display = "table-footer-group";
    el("footTotalItems").textContent = packingList.length;
    el("footTotalPcs").textContent = totalPcs;
    el("footTotalCbm").textContent = totalCbm.toFixed(4);
    el("footAvgCbm").textContent = (totalCbm / packingList.length).toFixed(4);
    el("footTotalNet").textContent = `${totalNet.toFixed(2)} kg`;
    el("footTotalGross").textContent = `${totalGross.toFixed(2)} kg`;
  }

  function exportToCsv() {
    if (packingList.length === 0) {
      showToast("Packing list is empty!");
      return;
    }

    const headers = [
      "Item Code / Name", "Material", "Packing Type", "Product Size",
      "Pcs per Master", "5-Ply Inner (in)", "5-Ply Inner (cm)",
      "7-Ply Master (in)", "7-Ply Master (cm)", "Master CBM",
      "Net Weight (kg)", "Est. Gross Weight (kg)"
    ];

    const csvEscape = (val) => `"${String(val).replace(/"/g, '""')}"`;

    const rows = packingList.map((item) => [
      item.itemCode,
      MATERIAL_LABELS[item.material] || item.material,
      PACK_LABELS[item.packType],
      `${item.rawL} x ${item.rawW} x ${item.rawH} ${item.unit}`,
      item.pcs,
      item.useInner ? fmtDimIn(item.innerL, item.innerW, item.innerH) : "N/A",
      item.useInner ? fmtDimCm(item.innerL, item.innerW, item.innerH) : "N/A",
      fmtDimIn(item.masterL, item.masterW, item.masterH),
      fmtDimCm(item.masterL, item.masterW, item.masterH),
      item.cbm.toFixed(4),
      item.netWt.toFixed(2),
      item.grossWt.toFixed(2)
    ].map(csvEscape).join(","));

    const csvContent = "\uFEFF" + [headers.map(csvEscape).join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `Export_Packing_CBM_${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("CSV downloaded for Excel!");
  }

  function populateStandardsUI() {
    Object.keys(stdInputs).forEach((key) => {
      if (stdInputs[key]) stdInputs[key].value = standards[key];
    });
  }

  function readStandardsFromUI() {
    Object.keys(stdInputs).forEach((key) => {
      if (!stdInputs[key]) return;
      const val = parseFloat(stdInputs[key].value);
      standards[key] = isNaN(val) ? DEFAULT_STANDARDS[key] : val;
    });
    saveStandards();
    updateLiveCalculation();
  }

  // Expose Master Cartons to CargoPack 3D Pro
  window.ExportCalcBridge = {
    getMasterCartonsFor3D: () => {
      if (packingList.length > 0) {
        return packingList.map((item) => ({
          name: item.itemCode,
          l: Math.round(item.masterL),
          w: Math.round(item.masterW),
          h: Math.round(item.masterH),
          qty: 20
        }));
      }
      if (lastCalculation) {
        return [{
          name: lastCalculation.itemCode,
          l: Math.round(lastCalculation.masterL),
          w: Math.round(lastCalculation.masterW),
          h: Math.round(lastCalculation.masterH),
          qty: 20
        }];
      }
      return [];
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    el("btnToggleStandards").addEventListener("click", () => el("standardsPanel").classList.toggle("open"));
    el("btnCloseStandards").addEventListener("click", () => el("standardsPanel").classList.remove("open"));
    el("btnResetStandards").addEventListener("click", () => {
      standards = Object.assign({}, DEFAULT_STANDARDS);
      saveStandards();
      populateStandardsUI();
      updateLiveCalculation();
      showToast("Factory standards reset to defaults");
    });

    Object.values(stdInputs).forEach((inp) => {
      if (inp) inp.addEventListener("input", readStandardsFromUI);
    });

    function setUnit(newUnit) {
      if (currentUnit === newUnit) return;
      const factor = newUnit === "cm" ? CM_PER_INCH : 1 / CM_PER_INCH;
      ["prodL", "prodW", "prodH"].forEach((id) => {
        const val = parseFloat(el(id).value);
        if (!isNaN(val) && val > 0) {
          el(id).value = (val * factor).toFixed(2);
        }
      });
      currentUnit = newUnit;
      el("unitIn").classList.toggle("active", newUnit === "in");
      el("unitCm").classList.toggle("active", newUnit === "cm");
      el("unitLabelBadge").textContent = newUnit === "in" ? "in Inches" : "in Centimeters";
      updateLiveCalculation();
    }

    el("unitIn").addEventListener("click", () => setUnit("in"));
    el("unitCm").addEventListener("click", () => setUnit("cm"));

    ["itemCode", "prodL", "prodW", "prodH", "prodWt", "materialType", "packingType", "useInnerBox", "pcsPerMaster", "layL", "layW", "layH"].forEach((id) => {
      el(id).addEventListener("input", updateLiveCalculation);
      el(id).addEventListener("change", updateLiveCalculation);
    });

    el("manualLayoutToggle").addEventListener("change", (e) => {
      const show = e.target.checked;
      el("manualLayoutInputs").style.display = show ? "grid" : "none";
      if (show && lastCalculation) {
        el("layL").value = lastCalculation.layout.a;
        el("layW").value = lastCalculation.layout.b;
        el("layH").value = lastCalculation.layout.c;
      }
      updateLiveCalculation();
    });

    el("btnAutoSuggest").addEventListener("click", autoSuggestPieces);

    const sampleItems = [
      { code: "HD-EN-2088 Enamelled Aluminium Bowl", l: 10, w: 10, h: 4.5, wt: 1.55, mat: "enamel", pack: "normal", unit: "in" },
      { code: "HD-WD-4410 Mango Wood Serving Tray", l: 16, w: 12, h: 2.5, wt: 1.45, mat: "wood", pack: "normal", unit: "in" },
      { code: "HD-PC-1042 Powder-Coated Iron Tray", l: 14, w: 10, h: 2, wt: 1.35, mat: "powder", pack: "normal", unit: "in" }
    ];
    let sampleIdx = 0;

    el("btnLoadSample").addEventListener("click", () => {
      const s = sampleItems[sampleIdx % sampleItems.length];
      sampleIdx++;
      currentUnit = s.unit;
      el("unitIn").classList.add("active");
      el("unitCm").classList.remove("active");
      el("unitLabelBadge").textContent = "in Inches";
      el("itemCode").value = s.code;
      el("prodL").value = s.l;
      el("prodW").value = s.w;
      el("prodH").value = s.h;
      el("prodWt").value = s.wt;
      el("materialType").value = s.mat;
      el("packingType").value = s.pack;
      el("useInnerBox").checked = true;
      autoSuggestPieces();
      showToast(`Loaded sample: ${s.code}`);
    });

    el("btnCopyEmail").addEventListener("click", () => {
      if (lastCalculation) copyTextToClipboard(formatBuyerEmail(lastCalculation), "Copied for Buyer Email!");
    });

    el("btnCopyPasha").addEventListener("click", () => {
      if (lastCalculation) copyTextToClipboard(formatPashaRow(lastCalculation), "Copied row for Pasha / Excel!");
    });

    el("btnAddToList").addEventListener("click", () => {
      if (!lastCalculation) return;
      packingList.push(Object.assign({}, lastCalculation));
      savePackingList();
      renderPackingList();
      showToast(`Added "${lastCalculation.itemCode}" to list`);
    });

    el("btnSendListTo3D").addEventListener("click", () => {
      if (window.AppNav && window.AppNav.showPlanner3DView) {
        window.AppNav.showPlanner3DView();
        setTimeout(() => {
          if (typeof window.importFromPackingList === "function") {
            window.importFromPackingList();
          }
        }, 400);
      }
    });

    el("packingTableBody").addEventListener("click", (e) => {
      const copyBtn = e.target.closest("[data-copy-idx]");
      if (copyBtn) {
        const idx = parseInt(copyBtn.getAttribute("data-copy-idx"), 10);
        copyTextToClipboard(formatPashaRow(packingList[idx]), "Row copied for Pasha / Excel!");
        return;
      }
      const delBtn = e.target.closest("[data-del-idx]");
      if (delBtn) {
        const idx = parseInt(delBtn.getAttribute("data-del-idx"), 10);
        packingList.splice(idx, 1);
        savePackingList();
        renderPackingList();
        showToast("Item removed");
      }
    });

    el("btnCopyTable").addEventListener("click", () => {
      if (packingList.length === 0) {
        showToast("Packing list is empty!");
        return;
      }
      const header = [
        "Item Code/Name", "Material", "Packing Type", "Product Size", "Pcs/Ctn",
        "5-Ply Inner (in)", "5-Ply Inner (cm)", "7-Ply Master (in)", "7-Ply Master (cm)",
        "CBM", "Net Wt (kg)", "Gross Wt (kg)"
      ].join("\t");
      const body = packingList.map(formatPashaRow).join("\n");
      copyTextToClipboard(`${header}\n${body}`, "Full table copied for Excel / Pasha!");
    });

    el("btnExportCsv").addEventListener("click", exportToCsv);

    el("btnClearList").addEventListener("click", () => {
      if (packingList.length === 0) {
        showToast("List is already empty");
        return;
      }
      el("confirmModal").classList.add("open");
    });

    el("modalCancel").addEventListener("click", () => el("confirmModal").classList.remove("open"));
    el("modalConfirm").addEventListener("click", () => {
      packingList = [];
      savePackingList();
      renderPackingList();
      el("confirmModal").classList.remove("open");
      showToast("Packing list cleared");
    });

    populateStandardsUI();
    updateLiveCalculation();
    renderPackingList();
  });
})();
