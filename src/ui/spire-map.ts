import {
  SPIRE_AFFIX_META,
  SPIRE_PACING_META,
  SPIRE2_FLOORS_PER_ACT,
  computeSpireShapeAddition,
  getSelectableSpireNodeIds,
  getSpireShapeMeta,
  normalizeSchoolId,
  RUNIC_SLATE_META,
  SCHOOL_DEFS,
  type GameCommand,
} from '../core/simulation';
import { ASTROLABE_ICONS, statChip } from './icons';
import { renderSchoolAvatarHtml } from './school-portraits';
import { renderSpireShapePreviewSvg } from './spire-shape-preview';
import type { GameState, SpireNode, SpireShapeId } from '../core/types';

export interface SpireMapUiCallbacks {
  dispatch: (cmd: GameCommand) => void;
  onPeekBoard: () => void;
}

function escAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

const NODE_KIND_ICON: Record<SpireNode['kind'], string> = {
  combat: ASTROLABE_ICONS.sword,
  elite: ASTROLABE_ICONS.skull,
  shrine: ASTROLABE_ICONS.shrine,
  shop: ASTROLABE_ICONS.shop,
  event: ASTROLABE_ICONS.event,
  campfire: ASTROLABE_ICONS.campfire,
  boss: ASTROLABE_ICONS.crown,
};

const NODE_KIND_SHORT: Record<SpireNode['kind'], string> = {
  combat: '戰鬥',
  elite: '菁英',
  shrine: '祭壇',
  shop: '黑市',
  event: '奇遇',
  campfire: '營地',
  boss: '首領',
};

export function renderSpireMapOverlay(
  container: HTMLElement,
  state: GameState,
  peekingBoard: boolean,
  callbacks: SpireMapUiCallbacks,
): void {
  const sp = state.spire;
  const hasSculptorDraft = Boolean(
    (state.phase === 'PLACE_5' || state.phase === 'PREP') &&
      sp?.pendingSculptorChoices &&
      sp.pendingSculptorChoices.length > 0,
  );
  if (!sp || (state.phase !== 'SPIRE_MAP' && !hasSculptorDraft) || peekingBoard) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  container.classList.remove('hidden');

  if (hasSculptorDraft && sp.pendingSculptorChoices) {
    const draftCount = sp.pendingSculptorChoices.length;
    const cardsHtml = sp.pendingSculptorChoices
      .map((card, idx) => {
        const sMeta = card.slateId ? RUNIC_SLATE_META[card.slateId] : null;
        const glyph = sMeta ? sMeta.badge : ASTROLABE_ICONS.slate;
        const catPill = sMeta
          ? `<span class="ui-badge" style="border-color:${sMeta.color};color:${sMeta.color}">${sMeta.category === 'path' ? '路徑' : '祭壇'}</span>`
          : '';
        return `
          <button class="spire-choice-btn spire-choice-compact" data-sculptor-idx="${idx}" title="${escAttr(card.description)}"${sMeta ? ` style="border-color:${sMeta.color}88"` : ''}>
            <span class="spire-choice-glyph">${glyph}</span>
            <strong>${card.name}</strong>
            ${catPill}
            ${(card.charges ?? 1) > 1 ? `<span class="ui-badge">×${card.charges}</span>` : ''}
          </button>
        `;
      })
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2 class="sculptor-draft-heading">${renderSchoolAvatarHtml('sculptor', 36)}<span class="ui-badge-lg">${draftCount} → 1</span></h2>
        <div class="spire-campfire-grid">${cardsHtml}</div>
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('[data-sculptor-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.dispatch({
          type: 'PICK_SCULPTOR_CARD',
          choiceIndex: Number(btn.dataset.sculptorIdx),
        });
      });
    });
    return;
  }

  if (sp.pendingExpansion) {
    const tagLabel = { path: '路徑', space: '空間', uniform: '均勻' } as const;
    const cardsHtml = sp.pendingExpansion.options
      .map((id) => {
        const meta = getSpireShapeMeta(id);
        const gain = computeSpireShapeAddition(sp.shapeCells, id).length;
        return `
          <button class="spire-choice-btn spire-expansion-btn" data-expansion="${id}" title="${escAttr(meta.description)}">
            ${renderSpireShapePreviewSvg(sp.shapeCells, id)}
            <strong>${meta.name}</strong>
            <span class="ui-chip-row">
              <span class="ui-badge">${tagLabel[meta.tag]}</span>
              <span class="ui-badge">+${gain}</span>
            </span>
          </button>`;
      })
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2 class="ui-btn-inline" style="justify-content:center">${ASTROLABE_ICONS.layer}<span>A${sp.act} → A${sp.act + 1}</span></h2>
        <div class="expansion-legend-dots">
          <span><i style="background:#64748b"></i>現有</span>
          <span><i style="background:#e6c87a"></i>新增</span>
          <span><i style="background:#22c55e"></i>入</span>
          <span><i style="background:#f43f5e"></i>出</span>
        </div>
        <div class="spire-campfire-grid spire-expansion-grid">${cardsHtml}</div>
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('[data-expansion]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.dispatch({ type: 'CHOOSE_SPIRE_EXPANSION', shapeId: btn.dataset.expansion as SpireShapeId });
      });
    });
    return;
  }

  const selectableIds = getSelectableSpireNodeIds(state);
  const selectableNodes = selectableIds
    .map((id) => sp.graph.find((n) => n.id === id))
    .filter((n): n is SpireNode => Boolean(n))
    .sort((a, b) => a.col - b.col);

  const actName = sp.act === 1 ? '暮光石基' : sp.act === 2 ? '星穹迴廊' : '蝕光之巔';
  const floorsCount = SPIRE2_FLOORS_PER_ACT;
  const activeFloor = selectableNodes[0]?.floor ?? sp.floor;
  const bossNode = sp.graph.find((n) => n.floor === floorsCount - 1 && n.kind === 'boss') ?? null;

  // Compact horizontal 7-floor Act progress bar (keeps Boss preview without blocking the hex board)
  const visitedSet = new Set(sp.visitedNodeIds);
  const stepItemsHtml: string[] = [];
  for (let f = 0; f < floorsCount; f++) {
    const isBoss = f === floorsCount - 1;
    const isCurrent = f === activeFloor;
    const isDone =
      f < activeFloor ||
      sp.graph.some((n) => n.floor === f && visitedSet.has(n.id) && !isCurrent);
    const cls = [
      'rift-step',
      isBoss ? 'boss' : '',
      isCurrent ? 'current' : '',
      isDone ? 'done' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const stepLabel = isBoss ? (bossNode?.legionName ?? '首領') : `F${f + 1}`;
    const stepTitle = isBoss
      ? `F${f + 1} · 首領：${bossNode?.legionName ?? '章節首領'}`
      : `F${f + 1}${isDone ? '（已完成）' : isCurrent ? '（當前選擇）' : ''}`;
    stepItemsHtml.push(`
      <div class="${cls}" title="${escAttr(stepTitle)}">
        <span class="rift-step-dot">${isDone ? ASTROLABE_ICONS.check : isBoss ? ASTROLABE_ICONS.crown : f + 1}</span>
        <span class="rift-step-label">${escAttr(stepLabel)}</span>
      </div>
    `);
  }

  // Rift Contract Cards for the current selectable choices (2-3 cards, or 1 Boss card on F7)
  const cardsHtml = selectableNodes
    .map((n) => {
      const affixes = (n.affixes ?? []).map((a) => SPIRE_AFFIX_META[a]);
      const patternMeta = n.pacingPattern ? SPIRE_PACING_META[n.pacingPattern] : null;
      const title = n.kind === 'shop' ? '稜鏡黑市' : (n.legionName ?? NODE_KIND_SHORT[n.kind]);
      const chips: string[] = [];
      if (patternMeta) {
        chips.push(`<span class="rift-chip rift-chip-pattern">${escAttr(patternMeta.label)}</span>`);
      }
      for (const af of affixes) {
        chips.push(`<span class="rift-chip rift-chip-affix">${escAttr(af.label)}</span>`);
      }
      const contract = n.contract;
      const ctaLabel = n.kind === 'shop' ? '進入黑市' : n.kind === 'boss' ? '討伐首領' : contract ? '賭注開戰' : '接受契約';
      const tooltipParts = [
        `F${n.floor + 1} · ${NODE_KIND_SHORT[n.kind]}`,
        n.legionName ?? '',
        patternMeta?.label ?? '',
        affixes.map((a) => a.label).join(' · '),
        contract ? `契約：${contract.riskName}（${contract.riskLabel}）→ 額外 ${contract.rewardLabel}` : '',
        n.rewardLabel ?? '',
      ].filter(Boolean);
      const contractHtml = contract
        ? `
          <div class="rift-contract-box">
            <span class="rift-contract-risk">⚠ ${escAttr(contract.riskName)}：${escAttr(contract.riskLabel)}</span>
            <span class="rift-contract-reward">✦ +${escAttr(contract.rewardLabel)}</span>
          </div>`
        : '';
      return `
        <button
          class="rift-card rift-card-${n.kind}${contract ? ' rift-card-contracted' : ''}"
          data-spire-node="${n.id}"
          title="${escAttr(tooltipParts.join(' ｜ '))}"
          aria-label="${escAttr(tooltipParts.join(' '))}"
        >
          <div class="rift-card-top">
            <span class="rift-card-kind">
              <span class="rift-card-icon">${NODE_KIND_ICON[n.kind]}</span>
              <span>${NODE_KIND_SHORT[n.kind]}</span>
            </span>
            <span class="rift-card-floor">F${n.floor + 1}</span>
          </div>
          <div class="rift-card-title">${escAttr(title)}</div>
          ${chips.length > 0 ? `<div class="rift-card-chips">${chips.join('')}</div>` : `<div class="rift-card-chips rift-card-chips-empty"><span class="rift-chip rift-chip-calm">${n.kind === 'shop' ? '休整採購' : '標準軍團'}</span></div>`}
          ${contractHtml}
          ${n.rewardLabel ? `<div class="rift-card-reward">${escAttr(n.rewardLabel)}</div>` : ''}
          <div class="rift-card-cta">${ctaLabel}</div>
        </button>
      `;
    })
    .join('');

  const activeSchoolId = normalizeSchoolId(state.schoolId ?? state.runConfig.lordId);
  const activeSchool = SCHOOL_DEFS[activeSchoolId];
  const gridColsClass =
    selectableNodes.length === 1
      ? 'rift-cards-single'
      : selectableNodes.length === 2
        ? 'rift-cards-pair'
        : '';

  container.innerHTML = `
    <div class="rift-screen">
      <div class="rift-header">
        <div class="constellation-title-row">
          ${renderSchoolAvatarHtml(activeSchoolId, 40)}
          <div>
            <h2 class="title-heading-serif" title="${escAttr(`Act ${sp.act} · ${actName} · ${activeSchool.name}`)}">A${sp.act} · ${actName}</h2>
            <div class="constellation-sub ui-chip-row">${statChip('layer', `${sp.totalFloorsCleared + 1}/${floorsCount * 3}`, '當前層數')}${statChip('heart', `${state.hp}/${state.maxHp}`, '生命')}${statChip('coin', state.gold, '金幣')}</div>
          </div>
        </div>
        <button id="btn-spire-peek-board" class="btn-ctrl ui-btn-inline" title="檢視星盤">${ASTROLABE_ICONS.eye}<span>星盤</span></button>
      </div>
      <div class="rift-progress-wrap" aria-label="本章進度">
        <div class="rift-progress-track">
          ${stepItemsHtml.join('')}
        </div>
      </div>
      <div class="rift-stage">
        <div class="rift-cards-heading">選擇下一層裂隙契約</div>
        <div class="rift-cards-grid ${gridColsClass}">
          ${cardsHtml}
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-spire-peek-board')?.addEventListener('click', () => {
    callbacks.onPeekBoard();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-spire-node]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.dispatch({ type: 'SELECT_SPIRE_NODE', nodeId: btn.dataset.spireNode! });
    });
  });
}
