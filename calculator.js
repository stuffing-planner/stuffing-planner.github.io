/* ==========================================================================
   CALCULATOR.JS — Automatic Packing & CBM Calculator (v6 — CM-First Engine)
   ========================================================================== */

(function () {
  "use strict";

  const STORAGE_STD_KEY = "export_packing_standards_v4";
  const STORAGE_LIST_KEY = "export_packing_list_v1";
  const CM_PER_INCH = 2.54;
  const CFT_PER_CBM = 35.3147;
  const FLAP_FACTOR = 1.15;

  const DEFAULT_STANDARDS = {
    roundCm: 0.5,
    roundIn: 0.5,
    maxDimCm: 64.0,
    maxTargetWt: 18.0,
    ply5: 0.8,
    ply7: 1.5,
    cushPowderLW: 1.2,
    cushPowderH: 0.6,
    cushEnamelLW: 1.6,
    cushEnamelH: 0.8,
    cushWoodLW: 1.4,
    cushWoodH: 0.7,
    cushMixLW: 2.0,
    cushMixH: 1.0,
    cushGlassLW: 3.5,
    cushGlassH: 2.5,
    mailInnerLW: 2.0,
    mailInnerH: 1.0,
    mailMaster: 1.5,
    mailWtPct: 4.0,
    gsm5: 480,
    gsm7: 880,
    wtPowder: 3.5,
    wtEnamel: 4.5,
    wtWood: 4.5,
    wtMix: 6.0,
    wtGlass: 10.0
  };

  const MATERIAL_LABELS = {
    powder: "Powder-Coated Metal",
    enamel: "Enamelled Metal",
    wood: "Wooden Trays/Decor",
    mix: "Mix Decor",
    glass: "Glass/Fragile",
    metal: "Metal"
  };

  const PACK_LABELS = {
    normal: "Normal Export",
    mailorder: "Mail-Order / Drop-Test"
  };

  let standards = loadStandards();
  let packingList = loadPackingList();
  let currentUnit = "cm";
  let lastCalculation = null;

  const el = (id) => document.getElementById(id);

  function getStdInputs() {
    return {
      roundCm: el("stdRoundCm"),
      roundIn: el("stdRoundIn"),
      maxDimCm: el("stdMaxDimCm"),
      maxTargetWt: el("stdMaxWt"),
      ply5: el("stdPly5"),
      ply7: el("stdPly7"),
      cushPowderLW: el("stdCushPowderLW"),
      cushPowderH: el("stdCushPowderH"),
      cushEnamelLW: el("stdCushEnamelLW"),
      cushEnamelH: el("stdCushEnamelH"),
      cushWoodLW: el("stdCushWoodLW"),
      cushWoodH: el("stdCushWoodH"),
      cushMixLW: el("stdCushMixLW"),
      cushMixH: el("stdCushMixH"),
      cushGlassLW: el("stdCushGlassLW"),
      cushGlassH: el("stdCushGlassH"),
      mailInnerLW: el("stdMailInnerLW"),
      mailInnerH: el("stdMailInnerH"),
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
  }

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
      const list = saved ? JSON.parse(saved) : [];
      return Array.isArray(list) ? list : [];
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
    if (!toast) return;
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

  function roundToStep(val, step) {
    const s = step > 0 ? step : 0.5;
    return Math.round(val / s) * s;
  }

  function formatNumberClean(val, step) {
    const num = Number(val) || 0;
    if (step === 1) return Math.round(num).toString();
    if (step === 0.5) return (Math.round(num * 2) / 2).toFixed(1).replace(/\.0$/, "");
    return (Math.round(num * 4) / 4).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  }

  function fmtDimCmValues(lCm, wCm, hCm) {
    const s = standards.roundCm || 0.5;
    return `${formatNumberClean(lCm, s)} × ${formatNumberClean(wCm, s)} × ${formatNumberClean(hCm, s)} cm`;
  }

  function fmtDimInValues(lIn, wIn, hIn) {
    const s = standards.roundIn || 0.5;
    return `${formatNumberClean(lIn, s)} × ${formatNumberClean(wIn, s)} × ${formatNumberClean(hIn, s)} in`;
  }

  function calcBoxWeightKg(lCm, wCm, hCm, gsm) {
    const areaM2 = (2 * (lCm * wCm + wCm * hCm + hCm * lCm)) / 10000;
    return areaM2 * FLAP_FACTOR * (gsm / 1000);
  }

  function findOptimalLayout(n, uL, uW, uH) {
    const maxDimCm = standards.maxDimCm || 64;
    const stepCm = standards.roundCm || 0.5;
    let best = { a: n, b: 1, c: 1, score: Infinity };

    for (let a = 1; a <= n; a++) {
      if (n % a !== 0) continue;
      const rem = n / a;
      for (let b = 1; b <= rem; b++) {
        if (rem % b !== 0) continue;
        const c = rem / b;
        const mL = roundToStep(uL * a + standards.ply7, stepCm);
        const mW = roundToStep(uW * b + standards.ply7, stepCm);
        const mH = roundToStep(uH * c + standards.ply7, stepCm);
        const maxDim = Math.max(mL, mW, mH);
        const surface = 2 * (mL * mW + mW * mH + mH * mL);
        const oversizePenalty = maxDim > maxDimCm ? (maxDim - maxDimCm) * 2000 : 0;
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
    const prodWt = Math.max(0.005, parseFloat(el("prodWt").value) || 0);
    const material = el("materialType").value;
    const packType = el("packingType").value;
    const useInner = el("useInnerBox").checked;
    const stepIn = standards.roundIn || 0.5;
    const stepCm = standards.roundCm || 0.5;

    const prodL = currentUnit === "in" ? rawL * CM_PER_INCH : rawL;
    const prodW = currentUnit === "in" ? rawW * CM_PER_INCH : rawW;
    const prodH = currentUnit === "in" ? rawH * CM_PER_INCH : rawH;

    const cushMapLW = {
      powder: standards.cushPowderLW,
      enamel: standards.cushEnamelLW,
      wood: standards.cushWoodLW,
      mix: standards.cushMixLW,
      glass: standards.cushGlassLW
    };
    const cushMapH = {
      powder: standards.cushPowderH,
      enamel: standards.cushEnamelH,
      wood: standards.cushWoodH,
      mix: standards.cushMixH,
      glass: standards.cushGlassH
    };
    const wtPctMap = {
      powder: standards.wtPowder,
      enamel: standards.wtEnamel,
      wood: standards.wtWood,
      mix: standards.wtMix,
      glass: standards.wtGlass
    };

    const matCushLW = cushMapLW[material] !== undefined ? cushMapLW[material] : 1.4;
    const matCushH = cushMapH[material] !== undefined ? cushMapH[material] : 0.7;
    const matWtPct = wtPctMap[material] !== undefined ? wtPctMap[material] : 4.0;
    const isMailOrder = packType === "mailorder";

    const extraInnerLW = isMailOrder ? standards.mailInnerLW : 0;
    const extraInnerH = isMailOrder ? standards.mailInnerH : 0;
    const extraMaster = isMailOrder ? standards.mailMaster : 0;
    const totalCushWtPct = matWtPct + (isMailOrder ? standards.mailWtPct : 0);

    let innerL = 0, innerW = 0, innerH = 0;
    let innerLIn = 0, innerWIn = 0, innerHIn = 0;
    let unitL, unitW, unitH;

    if (useInner) {
      const rawInL = prodL + matCushLW + extraInnerLW + standards.ply5;
      const rawInW = prodW + matCushLW + extraInnerLW + standards.ply5;
      const rawInH = prodH + matCushH + extraInnerH + standards.ply5;

      innerL = roundToStep(rawInL, stepCm);
      innerW = roundToStep(rawInW, stepCm);
      innerH = roundToStep(rawInH, stepCm);

      innerLIn = roundToStep(rawInL / CM_PER_INCH, stepIn);
      innerWIn = roundToStep(rawInW / CM_PER_INCH, stepIn);
      innerHIn = roundToStep(rawInH / CM_PER_INCH, stepIn);

      unitL = innerL;
      unitW = innerW;
      unitH = innerH;
    } else {
      unitL = prodL + matCushLW + extraInnerLW;
      unitW = prodW + matCushLW + extraInnerLW;
      unitH = prodH + matCushH + extraInnerH;
    }

    let layout;
    if (manualDims) {
      layout = { a: manualDims.a, b: manualDims.b, c: manualDims.c };
      pcs = layout.a * layout.b * layout.c;
    } else {
      layout = findOptimalLayout(pcs, unitL, unitW, unitH);
    }

    const rawMasterL = unitL * layout.a + standards.ply7 + extraMaster;
    const rawMasterW = unitW * layout.b + standards.ply7 + extraMaster;
    const rawMasterH = unitH * layout.c + standards.ply7 + extraMaster;

    const masterL = roundToStep(rawMasterL, stepCm);
    const masterW = roundToStep(rawMasterW, stepCm);
    const masterH = roundToStep(rawMasterH, stepCm);

    const masterLIn = roundToStep(rawMasterL / CM_PER_INCH, stepIn);
    const masterWIn = roundToStep(rawMasterW / CM_PER_INCH, stepIn);
    const masterHIn = roundToStep(rawMasterH / CM_PER_INCH, stepIn);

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
      innerLIn, innerWIn, innerHIn,
      masterL, masterW, masterH,
      masterLIn, masterWIn, masterHIn,
      cbm, cft,
      netWt, totalCartonWt, cushionWt, grossWt
    };
  }

  function autoSuggestPieces() {
    const practicalCounts = [1, 2, 4, 6, 8, 9, 10, 12, 16, 18, 20, 24, 30, 36, 48];
    const maxWt = standards.maxTargetWt || 18;
    const maxDimCm = standards.maxDimCm || 64;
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

      if (maxDim > maxDimCm) {
        score -= (maxDim - maxDimCm) * 15;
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

    el("limitsSummaryHint").textContent = `Max ${standards.maxDimCm} cm • 15–20 kg`;
    el("autoLayoutHint").textContent = `${isManual ? "Manual" : "Auto"}: ${res.layout.a} × ${res.layout.b} × ${res.layout.c}`;
    el("outLayoutBadge").textContent = `${res.layout.a}×${res.layout.b}×${res.layout.c} (${res.pcs} pcs)`;

    if (res.useInner) {
      el("innerTag").textContent = "5-Ply Active";
      el("innerTag").style.color = "var(--teal-light)";
      el("outInnerCm").textContent = fmtDimCmValues(res.innerL, res.innerW, res.innerH);
      el("outInnerIn").textContent = fmtDimInValues(res.innerLIn, res.innerWIn, res.innerHIn);
    } else {
      el("innerTag").textContent = "Disabled";
      el("innerTag").style.color = "var(--text-light)";
      el("outInnerCm").textContent = "N/A — Direct Master";
      el("outInnerIn").textContent = "No 5-Ply Inner Box";
    }

    el("outMasterCm").textContent = fmtDimCmValues(res.masterL, res.masterW, res.masterH);
    el("outMasterIn").textContent = fmtDimInValues(res.masterLIn, res.masterWIn, res.masterHIn);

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

  function getItemInnerInStr(item) {
    if (!item.useInner) return "N/A";
    const lIn = item.innerLIn !== undefined ? item.innerLIn : (Number(item.innerL) || 0) / CM_PER_INCH;
    const wIn = item.innerWIn !== undefined ? item.innerWIn : (Number(item.innerW) || 0) / CM_PER_INCH;
    const hIn = item.innerHIn !== undefined ? item.innerHIn : (Number(item.innerH) || 0) / CM_PER_INCH;
    return fmtDimInValues(lIn, wIn, hIn);
  }

  function getItemMasterInStr(item) {
    const lIn = item.masterLIn !== undefined ? item.masterLIn : (Number(item.masterL) || 0) / CM_PER_INCH;
    const wIn = item.masterWIn !== undefined ? item.masterWIn : (Number(item.masterW) || 0) / CM_PER_INCH;
    const hIn = item.masterHIn !== undefined ? item.masterHIn : (Number(item.masterH) || 0) / CM_PER_INCH;
    return fmtDimInValues(lIn, wIn, hIn);
  }

  function formatBuyerEmail(item) {
    const innerStr = item.useInner
      ? `${fmtDimCmValues(item.innerL, item.innerW, item.innerH)} (${getItemInnerInStr(item)})`
      : "N/A (Direct Master Packing)";
    const layStr = item.layout ? `${item.layout.a}×${item.layout.b}×${item.layout.c}` : "Auto";

    return [
      `PACKING & CBM SUMMARY`,
      `----------------------------------------`,
      `Item Code / Name : ${item.itemCode}`,
      `Material         : ${MATERIAL_LABELS[item.material] || item.material}`,
      `Packing Standard : ${PACK_LABELS[item.packType] || item.packType}`,
      `Product Size     : ${item.rawL} × ${item.rawW} × ${item.rawH} ${item.unit}`,
      `5-Ply Inner Box  : ${innerStr}`,
      `7-Ply Master Ctn : ${fmtDimCmValues(item.masterL, item.masterW, item.masterH)} (${getItemMasterInStr(item)})`,
      `Pcs / Master Ctn : ${item.pcs} pcs (Layout: ${layStr})`,
      `Master CBM       : ${Number(item.cbm).toFixed(4)} CBM (${(Number(item.cft) || Number(item.cbm) * CFT_PER_CBM).toFixed(2)} CFT)`,
      `Net Weight       : ${(Number(item.netWt) || 0).toFixed(2)} kg`,
      `Est. Gross Wt    : ${(Number(item.grossWt) || 0).toFixed(2)} kg`
    ].join("\n");
  }

  function formatPashaRow(item) {
    const innerCm = item.useInner ? fmtDimCmValues(item.innerL, item.innerW, item.innerH) : "N/A";
    const innerIn = item.useInner ? getItemInnerInStr(item) : "N/A";
    const ctns = Math.max(1, parseInt(item.orderCtns, 10) || 20);
    const cbm = Number(item.cbm) || 0;
    return [
      item.itemCode,
      MATERIAL_LABELS[item.material] || item.material,
      PACK_LABELS[item.packType] || item.packType,
      `${item.rawL}x${item.rawW}x${item.rawH} ${item.unit}`,
      item.pcs,
      innerCm,
      innerIn,
      fmtDimCmValues(item.masterL, item.masterW, item.masterH),
      getItemMasterInStr(item),
      cbm.toFixed(4),
      ctns,
      (cbm * ctns).toFixed(4),
      (Number(item.netWt) || 0).toFixed(2),
      (Number(item.grossWt) || 0).toFixed(2)
    ].join("\t");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function updatePackingTotalsOnly() {
    if (packingList.length === 0) return;
    let totalOrderPcs = 0, totalUnitCbm = 0, totalCtns = 0, totalOrderCbm = 0, totalOrderGross = 0;

    packingList.forEach((item, idx) => {
      const ctns = Math.max(1, parseInt(item.orderCtns, 10) || 1);
      const pcs = Number(item.pcs) || 1;
      const cbm = Number(item.cbm) || 0;
      const gross = Number(item.grossWt) || 0;
      const rowOrderCbm = cbm * ctns;

      totalOrderPcs += pcs * ctns;
      totalUnitCbm += cbm;
      totalCtns += ctns;
      totalOrderCbm += rowOrderCbm;
      totalOrderGross += gross * ctns;

      const rowCbmEl = el(`rowOrderCbm_${idx}`);
      if (rowCbmEl) rowCbmEl.textContent = rowOrderCbm.toFixed(4);
    });

    el("footTotalItems").textContent = packingList.length;
    el("footTotalOrderPcs").textContent = totalOrderPcs;
    el("footUnitCbm").textContent = totalUnitCbm.toFixed(4);
    el("footTotalCtns").textContent = totalCtns;
    el("footTotalOrderCbm").textContent = totalOrderCbm.toFixed(4);
    el("footTotalOrderGross").textContent = `${totalOrderGross.toFixed(2)} kg`;
  }

  function renderPackingList() {
    const tbody = el("packingTableBody");
    const tfoot = el("packingTableFoot");
    el("listCount").textContent = packingList.length;

    if (packingList.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="11" class="empty-state">
            No items added yet. Calculate an item above and click <strong>"+ Add to Packing List"</strong> to build your export sheet.
          </td>
        </tr>`;
      tfoot.style.display = "none";
      return;
    }

    tbody.innerHTML = packingList.map((item, idx) => {
      const ctns = Math.max(1, parseInt(item.orderCtns, 10) || 20);
      item.orderCtns = ctns;
      const cbm = Number(item.cbm) || 0;
      const gross = Number(item.grossWt) || 0;
      const orderCbm = cbm * ctns;

      const innerHtml = item.useInner
        ? `<div class="table-cm-big">${fmtDimCmValues(item.innerL, item.innerW, item.innerH)}</div><div class="table-in-sub">${getItemInnerInStr(item)}</div>`
        : `<span style="color:var(--text-light);">Direct Master</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(item.itemCode)}</strong></td>
          <td>
            <div>${MATERIAL_LABELS[item.material] || item.material}</div>
            <div style="color:var(--text-light);font-size:0.74rem;">${PACK_LABELS[item.packType] || item.packType}</div>
          </td>
          <td>${item.rawL} × ${item.rawW} × ${item.rawH} ${item.unit}</td>
          <td><strong>${item.pcs}</strong></td>
          <td>${innerHtml}</td>
          <td>
            <div class="table-cm-big">${fmtDimCmValues(item.masterL, item.masterW, item.masterH)}</div>
            <div class="table-in-sub">${getItemMasterInStr(item)}</div>
          </td>
          <td>${cbm.toFixed(4)}</td>
          <td>
            <input type="number" class="table-ctn-input" min="1" max="10000" value="${ctns}" data-ctns-idx="${idx}" title="Master Cartons in Order" />
          </td>
          <td><strong id="rowOrderCbm_${idx}" style="color:#34d399;">${orderCbm.toFixed(4)}</strong></td>
          <td><strong>${gross.toFixed(2)} kg</strong></td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn btn-outline btn-sm" data-copy-idx="${idx}" title="Copy Row">Copy</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-del-idx="${idx}" title="Delete">✕</button>
          </td>
        </tr>
      `;
    }).join("");

    tfoot.style.display = "table-footer-group";
    updatePackingTotalsOnly();
  }

  function exportToCsv() {
    if (packingList.length === 0) {
      showToast("Packing list is empty!");
      return;
    }

    const headers = [
      "Item Code / Name", "Material", "Packing Type", "Product Size",
      "Pcs per Master", "5-Ply Inner (cm)", "5-Ply Inner (in)",
      "7-Ply Master (cm)", "7-Ply Master (in)", "Master CBM",
      "Order Cartons", "Total Order CBM",
      "Net Weight (kg)", "Est. Gross Weight (kg)"
    ];

    const csvEscape = (val) => `"${String(val).replace(/"/g, '""')}"`;

    const rows = packingList.map((item) => {
      const ctns = item.orderCtns || 20;
      const cbm = Number(item.cbm) || 0;
      return [
        item.itemCode,
        MATERIAL_LABELS[item.material] || item.material,
        PACK_LABELS[item.packType] || item.packType,
        `${item.rawL} x ${item.rawW} x ${item.rawH} ${item.unit}`,
        item.pcs,
        item.useInner ? fmtDimCmValues(item.innerL, item.innerW, item.innerH) : "N/A",
        item.useInner ? getItemInnerInStr(item) : "N/A",
        fmtDimCmValues(item.masterL, item.masterW, item.masterH),
        getItemMasterInStr(item),
        cbm.toFixed(4),
        ctns,
        (cbm * ctns).toFixed(4),
        (Number(item.netWt) || 0).toFixed(2),
        (Number(item.grossWt) || 0).toFixed(2)
      ].map(csvEscape).join(",");
    });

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
    const stdInputs = getStdInputs();
    Object.keys(stdInputs).forEach((key) => {
      if (stdInputs[key]) stdInputs[key].value = standards[key];
    });
  }

  function readStandardsFromUI() {
    const stdInputs = getStdInputs();
    Object.keys(stdInputs).forEach((key) => {
      if (!stdInputs[key]) return;
      const val = parseFloat(stdInputs[key].value);
      standards[key] = isNaN(val) ? DEFAULT_STANDARDS[key] : val;
    });
    saveStandards();
    updateLiveCalculation();
  }

  window.ExportCalcBridge = {
    getMasterCartonsFor3D: () => {
      if (packingList.length > 0) {
        return packingList.map((item) => ({
          name: item.itemCode,
          l: Math.round(Number(item.masterL) || 40),
          w: Math.round(Number(item.masterW) || 30),
          h: Math.round(Number(item.masterH) || 30),
          qty: Math.max(1, parseInt(item.orderCtns, 10) || 20)
        }));
      }
      if (lastCalculation) {
        const ctns = Math.max(1, parseInt(el("orderCtnsInput").value, 10) || 20);
        return [{
          name: lastCalculation.itemCode,
          l: Math.round(lastCalculation.masterL),
          w: Math.round(lastCalculation.masterW),
          h: Math.round(lastCalculation.masterH),
          qty: ctns
        }];
      }
      return [];
    }
  };

  function initCalculator() {
    if (initCalculator._done) return;
    initCalculator._done = true;

    el("btnToggleStandards").addEventListener("click", () => {
      el("standardsPanel").classList.toggle("open");
    });
    el("btnCloseStandards").addEventListener("click", () => {
      el("standardsPanel").classList.remove("open");
    });
    el("btnResetStandards").addEventListener("click", () => {
      standards = Object.assign({}, DEFAULT_STANDARDS);
      saveStandards();
      populateStandardsUI();
      updateLiveCalculation();
      showToast("Factory standards reset to defaults");
    });

    const stdInputs = getStdInputs();
    Object.values(stdInputs).forEach((inp) => {
      if (!inp) return;
      inp.addEventListener("input", readStandardsFromUI);
      inp.addEventListener("change", readStandardsFromUI);
    });

    function setUnit(newUnit) {
      if (currentUnit === newUnit) return;
      const factor = newUnit === "cm" ? CM_PER_INCH : 1 / CM_PER_INCH;
      ["prodL", "prodW", "prodH"].forEach((id) => {
        const val = parseFloat(el(id).value);
        if (!isNaN(val) && val > 0) {
          el(id).value = newUnit === "cm" ? (val * factor).toFixed(1) : (val * factor).toFixed(2);
        }
      });
      currentUnit = newUnit;
      el("unitCm").classList.toggle("active", newUnit === "cm");
      el("unitIn").classList.toggle("active", newUnit === "in");
      el("unitLabelBadge").textContent = newUnit === "cm" ? "in Centimeters (CM)" : "in Inches (in)";
      updateLiveCalculation();
    }

    el("unitCm").addEventListener("click", () => setUnit("cm"));
    el("unitIn").addEventListener("click", () => setUnit("in"));

    ["itemCode", "prodL", "prodW", "prodH", "prodWt", "materialType", "packingType", "useInnerBox", "pcsPerMaster", "layL", "layW", "layH"].forEach((id) => {
      const node = el(id);
      if (!node) return;
      node.addEventListener("input", updateLiveCalculation);
      node.addEventListener("change", updateLiveCalculation);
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
      { code: "HD-EN-2088 Enamelled Aluminium Bowl", l: 25.5, w: 25.5, h: 11.5, wt: 0.45, mat: "enamel", pack: "normal", unit: "cm", ctns: 40 },
      { code: "HD-WD-4410 Mango Wood Serving Tray", l: 40.5, w: 30.5, h: 6.5, wt: 0.65, mat: "wood", pack: "normal", unit: "cm", ctns: 35 },
      { code: "HD-PC-1042 Powder-Coated Iron Tray", l: 35.5, w: 25.5, h: 5.0, wt: 0.325, mat: "powder", pack: "normal", unit: "cm", ctns: 50 }
    ];
    let sampleIdx = 0;

    el("btnLoadSample").addEventListener("click", () => {
      const s = sampleItems[sampleIdx % sampleItems.length];
      sampleIdx++;
      currentUnit = s.unit;
      el("unitCm").classList.add("active");
      el("unitIn").classList.remove("active");
      el("unitLabelBadge").textContent = "in Centimeters (CM)";
      el("itemCode").value = s.code;
      el("prodL").value = s.l;
      el("prodW").value = s.w;
      el("prodH").value = s.h;
      el("prodWt").value = s.wt;
      el("materialType").value = s.mat;
      el("packingType").value = s.pack;
      el("useInnerBox").checked = true;
      el("orderCtnsInput").value = s.ctns;
      autoSuggestPieces();
      showToast(`Loaded sample: ${s.code}`);
    });

    el("btnCopyEmail").addEventListener("click", () => {
      if (lastCalculation) copyTextToClipboard(formatBuyerEmail(lastCalculation), "Copied for Buyer Email!");
    });

    el("btnCopyPasha").addEventListener("click", () => {
      if (lastCalculation) {
        const copyObj = Object.assign({}, lastCalculation, {
          orderCtns: Math.max(1, parseInt(el("orderCtnsInput").value, 10) || 20)
        });
        copyTextToClipboard(formatPashaRow(copyObj), "Copied row for Pasha / Excel!");
      }
    });

    el("btnAddToList").addEventListener("click", () => {
      if (!lastCalculation) return;
      const orderCtns = Math.max(1, parseInt(el("orderCtnsInput").value, 10) || 20);
      packingList.push(Object.assign({}, lastCalculation, { orderCtns }));
      savePackingList();
      renderPackingList();
      showToast(`Added "${lastCalculation.itemCode}" (${orderCtns} ctns)`);
    });

    el("btnSendListTo3D").addEventListener("click", () => {
      if (window.AppNav && window.AppNav.showPlanner3DView) {
        window.AppNav.showPlanner3DView();
        setTimeout(() => {
          if (typeof window.importFromPackingList === "function") {
            window.importFromPackingList();
          }
        }, 350);
      }
    });

    el("packingTableBody").addEventListener("input", (e) => {
      const ctnInp = e.target.closest("[data-ctns-idx]");
      if (ctnInp) {
        const idx = parseInt(ctnInp.getAttribute("data-ctns-idx"), 10);
        const rawVal = parseInt(ctnInp.value, 10);
        if (!isNaN(rawVal) && rawVal >= 1) {
          packingList[idx].orderCtns = rawVal;
          savePackingList();
          updatePackingTotalsOnly();
        }
      }
    });

    el("packingTableBody").addEventListener("change", (e) => {
      const ctnInp = e.target.closest("[data-ctns-idx]");
      if (ctnInp) {
        const idx = parseInt(ctnInp.getAttribute("data-ctns-idx"), 10);
        const val = Math.max(1, parseInt(ctnInp.value, 10) || 1);
        ctnInp.value = val;
        packingList[idx].orderCtns = val;
        savePackingList();
        updatePackingTotalsOnly();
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
        "5-Ply Inner (cm)", "5-Ply Inner (in)", "7-Ply Master (cm)", "7-Ply Master (in)",
        "CBM/Ctn", "Order Ctns", "Total CBM", "Net Wt (kg)", "Gross Wt (kg)"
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
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCalculator);
  } else {
    initCalculator();
  }
})();
