import { sound } from '../audio';
import { AWAKENINGS_BY_ID, ECONOMY, GEM_SPECS, TIER_NAMES } from '../core/data';
import { HEX_DIR_LABELS, hexKey } from '../core/hex';
import {
  canExpandTowerSlot,
  canExtractTowerGem,
  getAwakeningMasteryCost,
  getEligibleAwakenings,
  getExtractTowerCost,
  getOffsetLabel,
  getTowerAttackSpeed,
  getTowerColorStatusValues,
  getTowerDistinctColors,
  getTowerEffectiveRange,
  getTowerMaxElementSockets,
  getTowerSameColorPurityBonus,
  getTowerUnifiedBaseDamage,
  isSocketColorLockedByAwakening,
  isTowerNearRestoredPrism,
  isTowerOnPlateau,
  isTowerOnVein,
  resolveRefractionForm,
  RUNIC_SLATE_META,
  type GameCommand,
} from '../core/simulation';
import type { GameState, TargetingMode } from '../core/types';
import { ASTROLABE_ICONS, statChip } from './icons';

function escAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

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
      <div class="card-title card-title-solo" title="點擊地圖上的寶石塔查看詳情">
        <span class="ui-btn-inline">${ASTROLABE_ICONS.inspect}<span>塔訊</span></span>
        ${onOpenAwakeningRecipes ? `<button id="btn-open-recipes" class="btn-mini ui-icon-btn" title="覺醒配方 (16)" aria-label="覺醒配方">${ASTROLABE_ICONS.recipe}</button>` : ''}
      </div>
    `;
    document.getElementById('btn-open-recipes')?.addEventListener('click', () => {
      onOpenAwakeningRecipes?.();
    });
    return;
  }

  const spec = GEM_SPECS[tower.color];
  const maxSlots = getTowerMaxElementSockets(tower, state);
  const range = getTowerEffectiveRange(tower, state);
  const spd = getTowerAttackSpeed(tower, state);
  const baseDmg = getTowerUnifiedBaseDamage(state, tower);
  const onVein = isTowerOnVein(tower, state);
  const onPlateau = isTowerOnPlateau(tower, state);
  const nearPrism = isTowerNearRestoredPrism(tower, state);
  const activeAwakening = tower.awakeningId ? AWAKENINGS_BY_ID[tower.awakeningId] : undefined;
  const eligibleAwakenings = getEligibleAwakenings(tower, state);
  const canExpand = canExpandTowerSlot(tower, state);
  const isActionablePhase = state.phase !== 'REWARD' && state.phase !== 'VICTORY' && state.phase !== 'DEFEAT';

  const elemChips: string[] = [];
  if (maxSlots === 0) {
    elemChips.push(
      `<span class="slot-chip slot-chip-empty" title="T3 解鎖 1 格輔助槽、T4+ 解鎖 2 格輔助槽">T3+ 開放鑲嵌</span>`,
    );
  }
  for (let i = 0; i < maxSlots; i++) {
    const s = tower.elementSockets[i];
    if (s) {
      const sp = GEM_SPECS[s.color];
      const isSame = s.color === tower.color;
      const locked = isSocketColorLockedByAwakening(tower, s.color, state);
      const ocTag = s.overcharge ? `+${s.overcharge}` : '';
      const tip = escAttr(`${sp.elementName} T${s.tier}${ocTag}｜${isSame ? sp.sameColorSummary : sp.socketSummary}`);
      const actionCtrl = locked
        ? `<span class="socket-lock-icon" title="覺醒鎖定">${ASTROLABE_ICONS.lock}</span>`
        : `<button data-unequip-socket="${i}" class="btn-mini socket-eject-btn" ${isActionablePhase ? '' : 'disabled'} title="免費卸下 (0G)" aria-label="卸下">${ASTROLABE_ICONS.extract}</button>`;
      elemChips.push(
        `<span class="slot-chip ui-btn-inline" style="border-color:${sp.hexFill}" title="${tip}"><i class="gem-dot-sm" style="background:${sp.hexFill}"></i><strong>T${s.tier}${ocTag}</strong>${isSame ? '★' : ''}${actionCtrl}</span>`,
      );
    } else {
      elemChips.push(`<span class="slot-chip slot-chip-empty" title="空輔助槽">${ASTROLABE_ICONS.plus}</span>`);
    }
  }

  const quickBagHtml =
    maxSlots > 0 && state.gemBag.length > 0 && isActionablePhase
      ? `
        <div class="slot-row compact-bag-row" title="免費鑲嵌 (0G)">
          ${state.gemBag
            .map((g, bi) => {
              const sp = GEM_SPECS[g.color];
              const isSame = g.color === tower.color;
              const hasSameColor = tower.elementSockets.some((s) => s.color === g.color);
              const allLocked =
                !hasSameColor &&
                tower.elementSockets.length >= maxSlots &&
                tower.elementSockets.every((s) => isSocketColorLockedByAwakening(tower, s.color, state));
              const ocTag = g.overcharge ? `+${g.overcharge}` : '';
              const tip = escAttr(`+${sp.name} T${g.tier}${ocTag}｜${isSame ? sp.sameColorSummary : sp.socketSummary}`);
              return `<button class="btn-mini ui-btn-inline" data-equip-bag="${bi}" style="border-color:${sp.hexFill}" ${allLocked ? 'disabled' : ''} title="${tip}"><i class="gem-dot-sm" style="background:${sp.hexFill}"></i>+${g.tier}${ocTag}</button>`;
            })
            .join('')}
        </div>
      `
      : '';

  const targets: Array<{ id: TargetingMode; label: string; tip: string }> = [
    { id: 'first', label: '最前', tip: '優先最接近終點' },
    { id: 'strongest', label: '高血', tip: '優先最高生命' },
    { id: 'elite', label: '菁英', tip: '優先菁英與首領' },
    { id: 'smart_spread', label: '擴散', tip: '分散施加狀態' },
  ];
  const targetBtns = targets
    .map(
      (t) =>
        `<button class="${tower.targeting === t.id ? 'btn-active' : ''}" data-target="${t.id}" title="${t.tip}">${t.label}</button>`,
    )
    .join('');

  let pinRow = '';
  if (tower.color === 'blue') {
    const dirTxt = tower.pinnedDir !== null ? HEX_DIR_LABELS[tower.pinnedDir] : '自動';
    pinRow = `
      <div class="action-row">
        <button id="btn-pin-dir" class="ui-btn-inline" title="釘選 60° 射線方向">${ASTROLABE_ICONS.ray}<span>${dirTxt}</span></button>
        ${tower.pinnedDir !== null ? `<button id="btn-clear-pin" class="ui-icon-btn" title="恢復自動" aria-label="恢復自動">${ASTROLABE_ICONS.close}</button>` : ''}
      </div>
    `;
  } else if (tower.color === 'green') {
    const hexTxt = tower.pinnedHex ? getOffsetLabel(tower.pinnedHex) : '自動';
    pinRow = `
      <div class="action-row">
        <button id="btn-pin-hex" class="ui-btn-inline" title="釘選毒池格">${ASTROLABE_ICONS.poison}<span>${hexTxt}</span></button>
        ${tower.pinnedHex ? `<button id="btn-clear-pin" class="ui-icon-btn" title="恢復自動" aria-label="恢復自動">${ASTROLABE_ICONS.close}</button>` : ''}
      </div>
    `;
  }

  const awakeningBanner = activeAwakening
    ? `
      <div class="awakening-banner" style="border-color:${activeAwakening.primaryColor}" title="${escAttr(activeAwakening.description)}">
        <div class="awakening-banner-head" style="color:${activeAwakening.secondaryColor}">
          <span>${activeAwakening.badge} ${activeAwakening.name}</span>
          <span class="awakening-tag">${activeAwakening.shortTag}</span>
        </div>
      </div>
    `
    : '';

  const expandSlotRow = canExpand
    ? `
      <div class="action-row">
        <button id="btn-expand-slot" class="btn-gold ui-btn-inline" ${!isActionablePhase || state.gold < ECONOMY.slotExpandCost ? 'disabled' : ''} title="解鎖第 4 元素槽">
          ${ASTROLABE_ICONS.unlock}<span>+1槽 · ${ECONOMY.slotExpandCost}G</span>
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
                .map((c) => `<i class="gem-dot-sm" style="background:${GEM_SPECS[c].hexFill}"></i>`)
                .join('');
              return `
                <button class="awakening-btn" data-awaken-id="${def.id}" style="border-color:${def.primaryColor}" ${!isActionablePhase || state.gold < cost ? 'disabled' : ''} title="${escAttr(def.description)}">
                  <span class="awakening-btn-top">
                    <strong style="color:${def.secondaryColor}">${def.badge} ${def.name}</strong>
                    <span class="awakening-cost ui-btn-inline">${ASTROLABE_ICONS.coin}${cost}</span>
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

  const ocBadge =
    tower.overcharge >= 2
      ? `<span class="ui-badge" style="color:#f0abfc" title="五晶稜鏡化：命中附帶全狀態">✦+${tower.overcharge}</span>`
      : tower.overcharge === 1
        ? `<span class="ui-badge" style="color:#fde047" title="超載 +1">★+1</span>`
        : '';

  const purity = getTowerSameColorPurityBonus(tower, state);
  const refractionForm = resolveRefractionForm(getTowerDistinctColors(tower), tower.tier);
  const masteryLvl = tower.masteryLevel ?? 0;
  const masteryCost = getAwakeningMasteryCost(tower, state);
  const masteryRow =
    masteryCost !== null
      ? `
      <div class="action-row">
        <button id="btn-master-awakening" class="awakening-btn" style="border-color:#fde047;width:100%" ${!isActionablePhase || state.gold < masteryCost ? 'disabled' : ''} title="專精深化：+22%傷 / +14%速 / +35%覺醒技威（鎖定本專精路線）">
          <span class="awakening-btn-top">
            <strong style="color:#fde047" class="ui-btn-inline">${ASTROLABE_ICONS.upgrade}<span>Lv.${masteryLvl + 1} ${'★'.repeat(masteryLvl + 1)}</span></strong>
            <span class="awakening-cost">${masteryCost}G</span>
          </span>
        </button>
      </div>
    `
      : '';

  const terrainAuraChips: string[] = [];
  if (state.spire2Mode) {
    const sv = getTowerColorStatusValues(tower, state);
    let label = '';
    let color = spec.hexGlow;
    let tip = '';
    if (sv.activeKey === 'red') {
      const pct = Math.round(sv.burnTotalRatio * 100);
      label = `🔥 ${pct}%`;
      color = '#fb7185';
      tip = `燃燒（總階 T${sv.totalTier}）：3 秒共 ${pct}% 命中傷`;
    } else if (sv.activeKey === 'yellow') {
      label = `⚡ ${sv.stunDurationSec.toFixed(2)}s`;
      color = '#fde047';
      tip = `停頓（總階 T${sv.totalTier}）：${sv.stunDurationSec.toFixed(2)}s（冷卻 ${sv.stunCooldownSec}s，Boss 減半）`;
    } else if (sv.activeKey === 'blue') {
      const pct = Math.round(sv.chillRatio * 100);
      label = `❄️ -${pct}%`;
      color = '#7dd3fc';
      tip = `緩速（總階 T${sv.totalTier}）：-${pct}% 移速（2.5s）`;
    } else if (sv.activeKey === 'orange_flare') {
      const pct = Math.round(sv.vulnBonus * 100);
      label = `💥 +${pct}%`;
      color = '#fb923c';
      tip = `橙焰 · 易傷折光（總階 T${sv.totalTier}）：全隊承傷 +${pct}%（3.5s）`;
    } else if (sv.activeKey === 'purple_shatter') {
      const amt = Math.round(sv.shatterAmount);
      label = `🛡️ -${amt}`;
      color = '#c084fc';
      tip = `紫晶 · 破甲折光（總階 T${sv.totalTier}）：破甲 -${amt}（4.0s）`;
    } else if (sv.activeKey === 'green_blight') {
      const pct = (sv.poisonDpsRatio * 100).toFixed(1);
      label = `☠️ ${pct}%/s`;
      color = '#4ade80';
      tip = `翠毒 · 劇毒折光（總階 T${sv.totalTier}）：每層 ${pct}%/s 真傷（5s，壓制回血）`;
    } else if (sv.activeKey === 'white_prism') {
      label = `✦ 6效 T${sv.totalTier}`;
      color = '#f8fafc';
      tip = `白光 · 稜鏡主宰（總階 T${sv.totalTier}）：🔥${Math.round(sv.burnTotalRatio * 100)}%｜⚡${sv.stunDurationSec.toFixed(2)}s｜❄️-${Math.round(sv.chillRatio * 100)}%｜💥+${Math.round(sv.vulnBonus * 100)}%｜🛡️-${Math.round(sv.shatterAmount)}｜☠️${(sv.poisonDpsRatio * 100).toFixed(1)}%/s`;
    }
    if (label) {
      terrainAuraChips.push(
        `<span class="slot-chip" data-color-status-chip="${sv.activeKey}" style="border-color:${color};color:${color}" title="${escAttr(tip)}">${label}</span>`,
      );
    }
  } else if (refractionForm) {
    terrainAuraChips.push(
      `<span class="slot-chip" style="border-color:${refractionForm.colorHex};color:${refractionForm.colorHex}" title="${refractionForm.name}">✦ ${refractionForm.name}</span>`,
    );
  }
  if (masteryLvl > 0) {
    terrainAuraChips.push(
      `<span class="slot-chip" style="border-color:#fde047;color:#fde047" title="專精深化 +${masteryLvl * 22}%傷 / +${masteryLvl * 14}%速 / +${masteryLvl * 35}%技威">${'★'.repeat(masteryLvl)}</span>`,
    );
  }
  if (purity.count > 0) {
    terrainAuraChips.push(
      `<span class="slot-chip ui-btn-inline" style="border-color:${spec.hexGlow};color:${spec.hexGlow}" title="本色純度 ×${purity.count}：+${Math.round(purity.damageBonus * 100)}%傷 / +${Math.round(purity.hasteBonus * 100)}%速">${ASTROLABE_ICONS.merge}×${purity.count}</span>`,
    );
  }
  if (onPlateau) {
    const dmgPct = Math.round((ECONOMY.plateauDamageMult - 1) * 100);
    terrainAuraChips.push(
      `<span class="slot-chip ui-btn-inline" style="border-color:#f59e0b;color:#fcd34d" title="高地 +${ECONOMY.plateauRangeBonus}射程 / +${dmgPct}%傷">${ASTROLABE_ICONS.elevation}+${ECONOMY.plateauRangeBonus}</span>`,
    );
  }
  if (onVein) {
    terrainAuraChips.push(
      `<span class="slot-chip ui-btn-inline" style="border-color:#10b981;color:#6ee7b7" title="靈脈 +8%攻速 / +5%效應">${ASTROLABE_ICONS.sparkles}+8%</span>`,
    );
  }
  if (nearPrism) {
    terrainAuraChips.push(
      `<span class="slot-chip ui-btn-inline" style="border-color:#e879f9;color:#f0abfc" title="古代稜鏡光環 +15%傷 / +1射程">${ASTROLABE_ICONS.prism}+15%</span>`,
    );
  }
  const underSlate = state.slates?.[hexKey(tower.coord)];
  if (underSlate) {
    const sMeta = RUNIC_SLATE_META[underSlate];
    const shortName = sMeta.name.replace(/^[^\s]+\s/, '');
    const scNote = state.schoolId === 'sculptor' ? '（刻紋師 ×1.3）' : '';
    terrainAuraChips.push(
      `<span class="slot-chip ui-btn-inline" style="border-color:${sMeta.color};color:${sMeta.color}" title="${sMeta.name} · ${sMeta.description}${scNote}">${sMeta.badge}${shortName}</span>`,
    );
  }
  const terrainAuraRow = terrainAuraChips.length > 0 ? `<div class="slot-row">${terrainAuraChips.join('')}</div>` : '';
  const dmgStr = Number.isInteger(baseDmg) ? baseDmg : Number(baseDmg.toFixed(1));

  panelInspector.innerHTML = `
    <div class="card-title" title="${escAttr(`${spec.name} · ${TIER_NAMES[tower.tier]} · ${spec.shapeName}`)}">
      <span class="ui-chip-row">
        <i class="gem-dot-sm" style="background:${spec.hexFill}"></i>
        <strong style="color:${spec.hexGlow}">${spec.name}</strong>
        <span class="ui-badge">T${tower.tier}</span>
        ${ocBadge}
      </span>
      ${statChip('sword', Math.round(tower.totalDamage).toLocaleString(), '累積傷害')}
    </div>
    <div class="inspector-stat-bar">
      ${statChip('dmg', dmgStr, '單發傷害')}
      ${statChip('rate', `${spd.toFixed(2)}/s`, '攻速')}
      ${statChip('range', range, '射程')}
    </div>
    ${terrainAuraRow}
    ${awakeningBanner}
    <div class="slot-row slot-grid">${elemChips.join('')}</div>
    ${quickBagHtml}
    ${expandSlotRow}
    ${masteryRow}
    ${awakeningActions}
    ${
      !tower.awakeningId && tower.tier <= 3
        ? `<div class="action-row"><button id="btn-extract-tower" class="ui-btn-inline" ${canExtractTowerGem(state, tower) ? '' : 'disabled'} title="拔晶回收至背包（原地留牆）">${ASTROLABE_ICONS.extract}<span>拔晶 · ${getExtractTowerCost(state)}G</span></button></div>`
        : ''
    }
    <div class="action-row inspector-target-row">${targetBtns}${onOpenAwakeningRecipes ? `<button id="btn-open-recipes" class="ui-icon-btn" title="覺醒配方 (16)" aria-label="覺醒配方">${ASTROLABE_ICONS.recipe}</button>` : ''}</div>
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
