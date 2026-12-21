import { sound } from '../audio';
import { AWAKENINGS_BY_ID, ECONOMY, GEM_SPECS, TIER_NAMES } from '../core/data';
import { HEX_DIR_LABELS } from '../core/hex';
import {
  canExpandTowerSlot,
  canExtractTowerGem,
  getAwakeningMasteryCost,
  getEligibleAwakenings,
  getExtractTowerCost,
  getOffsetLabel,
  getTowerAttackSpeed,
  getTowerBaseDamage,
  getTowerDistinctColors,
  getTowerEffectiveRange,
  getTowerMaxElementSockets,
  getTowerSameColorPurityBonus,
  isSocketColorLockedByAwakening,
  isTowerNearRestoredPrism,
  isTowerOnPlateau,
  isTowerOnVein,
  resolveRefractionForm,
  type GameCommand,
} from '../core/simulation';
import type { GameState, GemColor, TargetingMode } from '../core/types';

const SUPPORT_SHORT_TAGS: Record<GemColor, string> = {
  red: '爆裂濺射',
  blue: '寒霜衝擊',
  yellow: '連鎖電弧',
  green: '腐蝕毒沼',
  purple: '虛空斬殺',
};

export interface InspectorPanelDeps {
  panelInspector: HTMLElement;
  state: GameState;
  dispatch: (cmd: GameCommand) => boolean;
  setMode: (mode: 'pin_dir' | 'pin_hex') => void;
  onOpenAwakeningRecipes?: () => void;
}

export function renderInspectorPanel(deps: InspectorPanelDeps): void {
  const { panelInspector, state, dispatch, setMode, onOpenAwakeningRecipes } = deps;
  const tower = state.towers.find((t) => t.id === state.selectedTowerId);
  if (!tower) {
    panelInspector.innerHTML = `
      <div class="card-title">
        <span>🔍 寶石塔檢視器</span>
        ${onOpenAwakeningRecipes ? `<button id="btn-open-recipes" class="btn-mini" title="查看全部 7 組煉晶覺醒配方與門檻">📖 覺醒表</button>` : ''}
      </div>
      <div class="muted">點擊地圖上任一座寶石塔，可查看射程幾何、免費拆裝輔助寶石、煉晶覺醒與鎖敵優先序。</div>
    `;
    document.getElementById('btn-open-recipes')?.addEventListener('click', () => {
      onOpenAwakeningRecipes?.();
    });
    return;
  }

  const spec = GEM_SPECS[tower.color];
  const maxSlots = getTowerMaxElementSockets(tower);
  const range = getTowerEffectiveRange(tower, state);
  const spd = getTowerAttackSpeed(tower, state);
  const baseDmg = getTowerBaseDamage(tower, state);
  const onVein = isTowerOnVein(tower, state);
  const onPlateau = isTowerOnPlateau(tower, state);
  const nearPrism = isTowerNearRestoredPrism(tower, state);
  const activeAwakening = tower.awakeningId ? AWAKENINGS_BY_ID[tower.awakeningId] : undefined;
  const eligibleAwakenings = getEligibleAwakenings(tower, state);
  const canExpand = canExpandTowerSlot(tower, state);
  const isActionablePhase = state.phase !== 'REWARD' && state.phase !== 'VICTORY' && state.phase !== 'DEFEAT';

  const elemChips = [];
  for (let i = 0; i < maxSlots; i++) {
    const s = tower.elementSockets[i];
    if (s) {
      const sp = GEM_SPECS[s.color];
      const isSame = s.color === tower.color;
      const locked = isSocketColorLockedByAwakening(tower, s.color, state);
      const roleTag = isSame ? '★本色強化' : SUPPORT_SHORT_TAGS[s.color];
      const ocTag = s.overcharge ? `+${s.overcharge}` : '';
      const tip = isSame ? sp.sameColorSummary : sp.socketSummary;
      const actionCtrl = locked
        ? `<span style="margin-left:4px;color:#fde047;font-size:10px" title="煉晶覺醒配方核心寶石不可拆下（可同色高階升級）">🔒覺醒</span>`
        : `<button data-unequip-socket="${i}" class="btn-mini" style="margin-left:4px" ${isActionablePhase ? '' : 'disabled'} title="免費卸下回輔助背包（0G）">卸下</button>`;
      elemChips.push(
        `<span class="slot-chip" style="border-color:${sp.hexFill}" title="${tip}"><i style="width:8px;height:8px;border-radius:50%;background:${sp.hexFill};display:inline-block"></i>${sp.elementName} T${s.tier}${ocTag} · ${roleTag}${actionCtrl}</span>`,
      );
    } else {
      elemChips.push(`<span class="slot-chip muted">空輔助槽（五選一或從背包鑲入）</span>`);
    }
  }

  const quickBagHtml =
    state.gemBag.length > 0 && isActionablePhase
      ? `
        <div class="slot-row" style="margin-top:4px">
          <span class="muted" style="font-size:11px;width:100%">💎 一鍵從背包鑲嵌（免費 0G，同色限 1 顆）：</span>
          ${state.gemBag
            .map((g, bi) => {
              const sp = GEM_SPECS[g.color];
              const isSame = g.color === tower.color;
              const hasSameColor = tower.elementSockets.some((s) => s.color === g.color);
              const allLocked =
                !hasSameColor &&
                tower.elementSockets.length >= maxSlots &&
                tower.elementSockets.every((s) => isSocketColorLockedByAwakening(tower, s.color, state));
              const tag = hasSameColor ? '換同色' : isSame ? '★本色' : SUPPORT_SHORT_TAGS[g.color];
              const ocTag = g.overcharge ? `+${g.overcharge}` : '';
              return `<button class="btn-mini" data-equip-bag="${bi}" style="border-color:${sp.hexFill}" ${allLocked ? 'disabled' : ''} title="${isSame ? sp.sameColorSummary : sp.socketSummary}">+${sp.elementName}T${g.tier}${ocTag} (${tag})</button>`;
            })
            .join('')}
        </div>
      `
      : '';

  const targets: Array<{ id: TargetingMode; label: string }> = [
    { id: 'first', label: '最前' },
    { id: 'strongest', label: '最高血' },
    { id: 'elite', label: '菁英' },
    { id: 'smart_spread', label: '擴散' },
  ];
  const targetBtns = targets
    .map(
      (t) =>
        `<button class="${tower.targeting === t.id ? 'btn-active' : ''}" data-target="${t.id}">${t.label}</button>`,
    )
    .join('');

  let pinRow = '';
  if (tower.color === 'blue') {
    const dirTxt = tower.pinnedDir !== null ? HEX_DIR_LABELS[tower.pinnedDir] : '自動瞄準';
    pinRow = `
      <div class="action-row">
        <button id="btn-pin-dir">📌 60° 方向：${dirTxt}</button>
        ${tower.pinnedDir !== null ? `<button id="btn-clear-pin">恢復自動</button>` : ''}
      </div>
    `;
  } else if (tower.color === 'green') {
    const hexTxt = tower.pinnedHex ? getOffsetLabel(tower.pinnedHex) : '自動落點';
    pinRow = `
      <div class="action-row">
        <button id="btn-pin-hex">📌 毒池格：${hexTxt}</button>
        ${tower.pinnedHex ? `<button id="btn-clear-pin">恢復自動</button>` : ''}
      </div>
    `;
  }

  const awakeningBanner = activeAwakening
    ? `
      <div class="awakening-banner" style="border-color:${activeAwakening.primaryColor}">
        <div class="awakening-banner-head" style="color:${activeAwakening.secondaryColor}">
          <span>${activeAwakening.badge} 已覺醒：${activeAwakening.name}</span>
          <span class="awakening-tag">${activeAwakening.shortTag}</span>
        </div>
        <div class="muted">${activeAwakening.description}</div>
      </div>
    `
    : '';

  const expandSlotRow = canExpand
    ? `
      <div class="action-row">
        <button id="btn-expand-slot" class="btn-gold" ${!isActionablePhase || state.gold < ECONOMY.slotExpandCost ? 'disabled' : ''} title="破限解鎖第 4 元素槽，可鑲滿 4 顆異色寶石湊齊 5 色原初稜鏡">
          🔓 破限解鎖 4 元素槽 (${ECONOMY.slotExpandCost}G)
        </button>
      </div>
    `
    : '';

  const awakeningActions =
    eligibleAwakenings.length > 0
      ? `
        <div class="awakening-actions">
          ${eligibleAwakenings
            .map(({ def, cost }) => {
              const dots = def.colors
                .map(
                  (c) =>
                    `<i style="width:7px;height:7px;border-radius:50%;background:${GEM_SPECS[c].hexFill};display:inline-block"></i>`,
                )
                .join('');
              const verb = activeAwakening ? '進階覺醒' : '煉晶覺醒';
              return `
                <button class="awakening-btn" data-awaken-id="${def.id}" style="border-color:${def.primaryColor}" ${!isActionablePhase || state.gold < cost ? 'disabled' : ''} title="${def.description}">
                  <span class="awakening-btn-top">
                    <strong style="color:${def.secondaryColor}">${def.badge} ${verb}：${def.name}</strong>
                    <span class="awakening-cost">${cost}G</span>
                  </span>
                  <span class="awakening-btn-sub">
                    <span class="awakening-dots">${dots}</span>
                    <span>${def.shortTag}</span>
                  </span>
                </button>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const ocTitle =
    tower.overcharge >= 2
      ? ` <span style="color:#f0abfc">🌈超載+${tower.overcharge}</span>`
      : tower.overcharge === 1
        ? ` <span style="color:#fde047">★超載+1</span>`
        : '';
  const prismaticBanner =
    tower.overcharge >= 2
      ? `<div style="color:#f0abfc;font-size:11px;font-weight:700;margin-top:4px">🌈 五晶稜鏡化：每次命中自動附帶全 5 種基礎元素狀態！</div>`
      : '';
  const purity = getTowerSameColorPurityBonus(tower, state);
  const refractionForm = state.spire2Mode
    ? resolveRefractionForm(getTowerDistinctColors(tower), tower.tier)
    : null;
  const purityIdentity =
    tower.color === 'red'
      ? ' · 餘震強化'
      : tower.color === 'yellow'
        ? ' · 連鎖+3跳'
        : tower.color === 'blue' || tower.color === 'purple'
          ? ' · +1射程'
          : '';
  const masteryLvl = tower.masteryLevel ?? 0;
  const masteryCost = getAwakeningMasteryCost(tower, state);
  const masteryRow =
    masteryCost !== null
      ? `
      <div class="action-row">
        <button id="btn-master-awakening" class="awakening-btn" style="border-color:#fde047;width:100%" ${!isActionablePhase || state.gold < masteryCost ? 'disabled' : ''} title="深化本 2/3 色覺醒：+22% 基礎傷害、+14% 攻速、+35% 覺醒特效倍率（鎖定為本專精路線，不再升四／五色）">
          <span class="awakening-btn-top">
            <strong style="color:#fde047">🔥 專精深化 Lv.${masteryLvl + 1} (${'★'.repeat(masteryLvl + 1)})</strong>
            <span class="awakening-cost">${masteryCost}G</span>
          </span>
          <span class="awakening-btn-sub"><span>+22%傷 / +14%速 / +35%覺醒技威</span></span>
        </button>
      </div>
    `
      : '';

  const terrainAuraChips: string[] = [];
  if (refractionForm) {
    terrainAuraChips.push(
      `<span class="slot-chip" style="border-color:${refractionForm.colorHex};color:${refractionForm.colorHex}">✦ ${refractionForm.name}</span>`,
    );
  }
  if (masteryLvl > 0) {
    terrainAuraChips.push(
      `<span class="slot-chip" style="border-color:#fde047;color:#fde047">🔥 專精深化 ${'★'.repeat(masteryLvl)} (+${masteryLvl * 22}%傷/+${masteryLvl * 14}%速/+${masteryLvl * 35}%技威)</span>`,
    );
  }
  if (purity.count > 0) {
    terrainAuraChips.push(
      `<span class="slot-chip" style="border-color:${spec.hexGlow};color:${spec.hexGlow}">💎 本色純度×${purity.count} (+${Math.round(purity.damageBonus * 100)}%傷/+${Math.round(purity.hasteBonus * 100)}%速${purityIdentity})</span>`,
    );
  }
  if (onPlateau) {
    const dmgPct = Math.round((ECONOMY.plateauDamageMult - 1) * 100);
    terrainAuraChips.push(
      `<span class="slot-chip" style="border-color:#f59e0b;color:#fcd34d">⛰ 高地優勢 +${ECONOMY.plateauRangeBonus}射程/+${dmgPct}%傷</span>`,
    );
  }
  if (onVein) {
    terrainAuraChips.push(`<span class="slot-chip" style="border-color:#10b981;color:#6ee7b7">✨ 靈脈共振 +8%攻速/+5%效應</span>`);
  }
  if (nearPrism) {
    terrainAuraChips.push(`<span class="slot-chip" style="border-color:#e879f9;color:#f0abfc">✦ 古代稜鏡光環 +15%傷/+1射程</span>`);
  }
  const terrainAuraRow = terrainAuraChips.length > 0 ? `<div class="slot-row">${terrainAuraChips.join('')}</div>` : '';

  panelInspector.innerHTML = `
    <div class="card-title">
      <span style="color:${spec.hexGlow}">${spec.name} · ${TIER_NAMES[tower.tier]}${ocTitle}</span>
      <span class="muted">累積傷害 ${Math.round(tower.totalDamage).toLocaleString()}</span>
    </div>
    <div class="muted">
      ${spec.shapeName} ｜ 傷害 <strong>${Number.isInteger(baseDmg) ? baseDmg : Number(baseDmg.toFixed(1))}</strong> ｜ 攻速 <strong>${spd.toFixed(2)}/s</strong> ｜ 射程 <strong>${range}格</strong>
    </div>
    ${terrainAuraRow}
    ${prismaticBanner}
    ${awakeningBanner}
    <div class="slot-row">${elemChips.join('')}</div>
    ${quickBagHtml}
    ${expandSlotRow}
    ${masteryRow}
    ${awakeningActions}
    ${
      !tower.awakeningId && tower.tier <= 3
        ? `<div class="action-row"><button id="btn-extract-tower" ${canExtractTowerGem(state, tower) ? '' : 'disabled'} title="將 T1–T3 未覺醒基底寶石（含已鑲嵌輔助寶石）回收至輔助寶石背包，原地保留石牆不破壞迷宮（僅限非戰鬥期）">💎 拔晶回收 (${getExtractTowerCost(state)}G)</button></div>`
        : ''
    }
    <div class="action-row">${targetBtns}${onOpenAwakeningRecipes ? `<button id="btn-open-recipes" title="查看全部 16 組煉晶覺醒配方與門檻">📖 覺醒表</button>` : ''}</div>
    ${pinRow}
  `;

  panelInspector.querySelectorAll<HTMLButtonElement>('[data-unequip-socket]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dispatch({
        type: 'UNEQUIP_ELEMENT_SOCKET',
        towerId: tower.id,
        slotIndex: Number(btn.dataset.unequipSocket),
      });
    });
  });
  panelInspector.querySelectorAll<HTMLButtonElement>('[data-equip-bag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dispatch({
        type: 'EQUIP_ELEMENT_SOCKET',
        towerId: tower.id,
        bagIndex: Number(btn.dataset.equipBag),
      });
    });
  });
  panelInspector.querySelectorAll<HTMLButtonElement>('[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dispatch({
        type: 'SET_TOWER_TARGETING',
        towerId: tower.id,
        mode: btn.dataset.target as TargetingMode,
      });
      sound.play('click');
    });
  });
  document.getElementById('btn-extract-tower')?.addEventListener('click', () => {
    dispatch({ type: 'EXTRACT_TOWER_GEM', towerId: tower.id });
  });
  document.getElementById('btn-master-awakening')?.addEventListener('click', () => {
    dispatch({ type: 'MASTER_AWAKENING', towerId: tower.id });
  });
  document.getElementById('btn-open-recipes')?.addEventListener('click', () => {
    onOpenAwakeningRecipes?.();
  });
  document.getElementById('btn-pin-dir')?.addEventListener('click', () => setMode('pin_dir'));
  document.getElementById('btn-pin-hex')?.addEventListener('click', () => setMode('pin_hex'));
  document.getElementById('btn-clear-pin')?.addEventListener('click', () => {
    if (tower.color === 'blue') dispatch({ type: 'PIN_TOWER_DIR', towerId: tower.id, dir: null });
    if (tower.color === 'green') dispatch({ type: 'PIN_TOWER_HEX', towerId: tower.id, coord: null });
    sound.play('click');
  });
  document.getElementById('btn-expand-slot')?.addEventListener('click', () => {
    dispatch({ type: 'EXPAND_TOWER_SLOT', towerId: tower.id });
  });
  panelInspector.querySelectorAll<HTMLButtonElement>('[data-awaken-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dispatch({ type: 'AWAKEN_TOWER', towerId: tower.id, awakeningId: btn.dataset.awakenId! });
    });
  });
}
