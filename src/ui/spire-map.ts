import {
  SPIRE_AFFIX_META,
  SPIRE_PACING_META,
  SPIRE_EVENTS_BY_ID,
  SPIRE2_EVENTS_BY_ID,
  SPIRE2_FLOORS_PER_ACT,
  computeSpireShapeAddition,
  getSelectableSpireNodeIds,
  getSpireShapeMeta,
  isCampfireHealBlocked,
  normalizeSchoolId,
  SCHOOL_DEFS,
  type GameCommand,
} from '../core/simulation';
import { ASTROLABE_ICONS, statChip } from './icons';
import { renderSchoolAvatarHtml } from './school-portraits';
import { renderSpireShapePreviewSvg } from './spire-shape-preview';
import type { GameState, SpireCampfireChoice, SpireNode, SpireShapeId } from '../core/types';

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
    state.phase === 'PREP' && sp?.pendingSculptorChoices && sp.pendingSculptorChoices.length > 0,
  );
  if (!sp || (state.phase !== 'SPIRE_MAP' && !hasSculptorDraft) || peekingBoard) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  container.classList.remove('hidden');

  if (hasSculptorDraft && sp.pendingSculptorChoices) {
    const cardsHtml = sp.pendingSculptorChoices
      .map(
        (card, idx) => `
          <button class="spire-choice-btn spire-choice-compact" data-sculptor-idx="${idx}" title="${escAttr(card.description)}">
            <span class="spire-choice-glyph">${ASTROLABE_ICONS.slate}</span>
            <strong>${card.name}</strong>
            ${(card.charges ?? 1) > 1 ? `<span class="ui-badge">×${card.charges}</span>` : ''}
          </button>
        `,
      )
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2 class="sculptor-draft-heading">${renderSchoolAvatarHtml('sculptor', 36)}<span class="ui-badge-lg">3 → 1</span></h2>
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

  if (sp.pendingCampfire) {
    const healBlocked = isCampfireHealBlocked(state);
    const hasCard = sp.terraformHand.length > 0;
    const firstCardName = hasCard ? sp.terraformHand[0]!.name : '';
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2 class="ui-btn-inline" style="justify-content:center">${ASTROLABE_ICONS.campfire}<span>A${sp.act}</span></h2>
        <div class="spire-campfire-grid">
          <button class="spire-choice-btn spire-choice-compact" data-campfire="rest" ${healBlocked ? 'disabled' : ''} title="${healBlocked ? '裂光王冠禁用營地回血' : `休整回復 +5 HP（目前 ${state.hp}/${state.maxHp}）`}">
            <span class="spire-choice-glyph" style="color:#fb7185">${ASTROLABE_ICONS.heart}</span>
            <strong>+5</strong>
            <span class="ui-badge">${state.hp}/${state.maxHp}</span>
          </button>
          <button class="spire-choice-btn spire-choice-compact" data-campfire="upgrade" title="${escAttr(hasCard ? `強化「${firstCardName}」次數 +1` : '手牌空白，改獲隨機石板')}">
            <span class="spire-choice-glyph" style="color:#e6c87a">${ASTROLABE_ICONS.upgrade}</span>
            <strong>+1</strong>
            <span class="ui-badge">${hasCard ? firstCardName.slice(0, 4) : '石板'}</span>
          </button>
          <button class="spire-choice-btn spire-choice-compact" data-campfire="copy" ${hasCard ? '' : 'disabled'} title="${escAttr(hasCard ? `複製「${firstCardName}」` : '尚無手牌可複製')}">
            <span class="spire-choice-glyph" style="color:#38bdf8">${ASTROLABE_ICONS.copy}</span>
            <strong>×2</strong>
            <span class="ui-badge">${hasCard ? firstCardName.slice(0, 4) : '—'}</span>
          </button>
          <button class="spire-choice-btn spire-choice-compact" data-campfire="salvage" title="拆解舊件領取 +45G">
            <span class="spire-choice-glyph" style="color:#facc15">${ASTROLABE_ICONS.coin}</span>
            <strong>+45</strong>
            <span class="ui-badge">金幣</span>
          </button>
        </div>
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('[data-campfire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.dispatch({
          type: 'RESOLVE_SPIRE_CAMPFIRE',
          choice: btn.dataset.campfire as SpireCampfireChoice,
        });
      });
    });
    return;
  }

  if (sp.pendingShrineChoices && sp.pendingShrineChoices.length > 0) {
    const cardsHtml = sp.pendingShrineChoices
      .map(
        (card, idx) => `
          <button class="spire-choice-btn spire-choice-compact" data-shrine-idx="${idx}" title="${escAttr(card.description)}">
            <span class="spire-choice-glyph">${ASTROLABE_ICONS.shrine}</span>
            <strong>${card.name}</strong>
            ${(card.charges ?? 1) > 1 ? `<span class="ui-badge">×${card.charges}</span>` : ''}
          </button>
        `,
      )
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2 class="ui-btn-inline" style="justify-content:center">${ASTROLABE_ICONS.shrine}<span>3 → 1</span></h2>
        <div class="spire-campfire-grid">${cardsHtml}</div>
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('[data-shrine-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.dispatch({
          type: 'PICK_SPIRE_SHRINE_CARD',
          choiceIndex: Number(btn.dataset.shrineIdx),
        });
      });
    });
    return;
  }

  if (sp.pendingSpire2EventId) {
    const ev = SPIRE2_EVENTS_BY_ID[sp.pendingSpire2EventId];
    if (ev) {
      const choicesHtml = ev.choices
        .map(
          (c, idx) => `
            <button class="spire-choice-btn spire-choice-compact" data-event-idx="${idx}" title="${escAttr(c.detail)}">
              <strong>${c.label}</strong>
              <span class="ui-badge">${c.detail.length > 16 ? `${c.detail.slice(0, 15)}…` : c.detail}</span>
            </button>
          `,
        )
        .join('');
      container.innerHTML = `
        <div class="spire-card spire-campfire-card" title="${escAttr(ev.description)}">
          <h2 class="ui-btn-inline" style="justify-content:center">${ASTROLABE_ICONS.event}<span>${ev.title}</span></h2>
          <div class="spire-campfire-grid">${choicesHtml}</div>
        </div>
      `;
      container.querySelectorAll<HTMLButtonElement>('[data-event-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          callbacks.dispatch({
            type: 'RESOLVE_SPIRE_EVENT',
            choiceIndex: Number(btn.dataset.eventIdx),
          });
        });
      });
      return;
    }
  }

  if (sp.pendingEventId) {
    const ev = SPIRE_EVENTS_BY_ID[sp.pendingEventId];
    if (ev) {
      const choicesHtml = ev.choices
        .map((c, idx) => {
          const allowed = !c.canSelect || c.canSelect(state);
          return `
            <button class="spire-choice-btn spire-choice-compact" data-event-idx="${idx}" ${allowed ? '' : 'disabled'} title="${escAttr(c.detail)}">
              <strong>${c.label}</strong>
              <span class="ui-badge">${allowed ? (c.detail.length > 16 ? `${c.detail.slice(0, 15)}…` : c.detail) : '×'}</span>
            </button>
          `;
        })
        .join('');
      container.innerHTML = `
        <div class="spire-card spire-campfire-card" title="${escAttr(ev.description)}">
          <h2 class="ui-btn-inline" style="justify-content:center">${ASTROLABE_ICONS.event}<span>${ev.title}</span></h2>
          <div class="spire-campfire-grid">${choicesHtml}</div>
        </div>
      `;
      container.querySelectorAll<HTMLButtonElement>('[data-event-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          callbacks.dispatch({
            type: 'RESOLVE_SPIRE_EVENT',
            choiceIndex: Number(btn.dataset.eventIdx),
          });
        });
      });
      return;
    }
  }

  const selectable = new Set(getSelectableSpireNodeIds(state));
  const visited = new Set(sp.visitedNodeIds);
  const actName = sp.act === 1 ? '暮光石基' : sp.act === 2 ? '星穹迴廊' : '蝕光之巔';

  // Deterministic node positions (0..1000 x 0..900 SVG coordinate space, Boss at top, Floor 0 at bottom)
  const W = 920;
  const H = 840;
  const floorsCount = SPIRE2_FLOORS_PER_ACT;
  const posById = new Map<string, { x: number; y: number }>();
  for (let f = 0; f < floorsCount; f++) {
    const rowNodes = sp.graph.filter((n) => n.floor === f).sort((a, b) => a.col - b.col);
    const y = H - 72 - (f / Math.max(1, floorsCount - 1)) * (H - 144);
    const span = rowNodes.length === 1 ? 0 : Math.min(600, rowNodes.length * 168);
    rowNodes.forEach((n, i) => {
      const base = rowNodes.length === 1 ? W / 2 : W / 2 - span / 2 + (i / (rowNodes.length - 1)) * span;
      // Subtle organic stagger so the path feels like a hand-drawn star chart
      const jitter = f === 0 || f === floorsCount - 1 ? 0 : (((n.floor * 31 + n.col * 17) % 5) - 2) * 14;
      posById.set(n.id, { x: base + jitter, y });
    });
  }

  // Brass constellation edges connecting floor f -> floor f+1
  const edgeLines: string[] = [];
  for (const node of sp.graph) {
    const p1 = posById.get(node.id);
    if (!p1) continue;
    for (const nextId of node.nextIds) {
      const p2 = posById.get(nextId);
      if (!p2) continue;
      const isActiveEdge = node.id === sp.currentNodeId && selectable.has(nextId);
      const isTraveled = visited.has(node.id) && visited.has(nextId);
      const cls = isActiveEdge
        ? 'constellation-edge active'
        : isTraveled
          ? 'constellation-edge traveled'
          : 'constellation-edge';
      const mx = (p1.x + p2.x) / 2 + (p2.x - p1.x) * 0.08;
      const my = (p1.y + p2.y) / 2;
      edgeLines.push(`<path class="${cls}" d="M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}" />`);
    }
  }

  // Circular antique-brass medallions positioned directly on the constellation
  const nodesHtml = sp.graph
    .map((n) => {
      const p = posById.get(n.id);
      if (!p) return '';
      const isSelectable = selectable.has(n.id);
      const isVisited = visited.has(n.id);
      const isCurrent = sp.currentNodeId === n.id;
      const affixesText = (n.affixes ?? []).map((a) => SPIRE_AFFIX_META[a].label).join(' · ');
      const patternText = n.pacingPattern ? SPIRE_PACING_META[n.pacingPattern].label : '';
      const tooltipParts = [
        `F${n.floor + 1} · ${NODE_KIND_SHORT[n.kind]}`,
        n.legionName ?? '',
        patternText,
        affixesText,
        n.rewardLabel ?? '',
      ].filter(Boolean);
      const cls = [
        'constellation-node',
        `cnode-${n.kind}`,
        isSelectable ? 'selectable' : '',
        isVisited ? 'visited' : '',
        isCurrent ? 'current' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const shortLabel = n.kind === 'boss' ? '首領' : isSelectable ? NODE_KIND_SHORT[n.kind] : '';
      return `
        <button
          class="${cls}"
          data-spire-node="${n.id}"
          style="left:${((p.x / W) * 100).toFixed(2)}%;top:${((p.y / H) * 100).toFixed(2)}%"
          title="${escAttr(tooltipParts.join(' ｜ '))}"
          aria-label="${escAttr(tooltipParts.join(' '))}"
          ${isSelectable ? '' : 'disabled'}
        >
          <span class="cnode-ring">
            <span class="cnode-glyph">${NODE_KIND_ICON[n.kind]}</span>
          </span>
          ${shortLabel ? `<span class="cnode-label">${shortLabel}</span>` : ''}
          ${isVisited ? `<span class="cnode-check" aria-hidden="true">${ASTROLABE_ICONS.check}</span>` : ''}
        </button>
      `;
    })
    .join('');

  const orbitalHtml =
    sp.orbitalChoices && sp.orbitalChoices.length > 0 && selectable.size > 0
      ? `<div class="orbital-gates-strip" role="group" aria-label="外環星門">${sp.orbitalChoices
          .map(
            (g) =>
              `<button class="btn-ctrl orbital-gate-btn" data-orbital-kind="${g.kind}" title="${escAttr(`${g.label}｜${g.rewardTag}`)}">${NODE_KIND_ICON[g.kind]}<strong>${NODE_KIND_SHORT[g.kind]}</strong><span class="ui-badge">${g.rewardTag}</span></button>`,
          )
          .join('')}</div>`
      : '';

  const activeSchoolId = normalizeSchoolId(state.schoolId ?? state.runConfig.lordId);
  const activeSchool = SCHOOL_DEFS[activeSchoolId];
  container.innerHTML = `
    <div class="constellation-screen">
      <div class="constellation-header">
        <div class="constellation-title-row">
          ${renderSchoolAvatarHtml(activeSchoolId, 40)}
          <div>
            <h2 class="title-heading-serif" title="${escAttr(`Act ${sp.act} · ${actName} · ${activeSchool.name}`)}">A${sp.act} · ${actName}</h2>
            <div class="constellation-sub ui-chip-row">${statChip('layer', `${sp.totalFloorsCleared + 1}/${SPIRE2_FLOORS_PER_ACT * 3}`, '當前層數')}${statChip('heart', `${state.hp}/${state.maxHp}`, '生命')}${statChip('coin', state.gold, '金幣')}</div>
          </div>
        </div>
        <button id="btn-spire-peek-board" class="btn-ctrl ui-btn-inline" title="檢視星盤">${ASTROLABE_ICONS.eye}<span>星盤</span></button>
      </div>
      ${orbitalHtml}
      <div class="constellation-stage">
        <div class="constellation-canvas">
          <svg class="constellation-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
            ${edgeLines.join('')}
          </svg>
          ${nodesHtml}
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-spire-peek-board')?.addEventListener('click', () => {
    callbacks.onPeekBoard();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-orbital-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetKind = btn.dataset.orbitalKind;
      const selectableIds = getSelectableSpireNodeIds(state);
      const matched = sp.graph.find((n) => selectableIds.includes(n.id) && n.kind === targetKind);
      const nodeId = matched?.id ?? selectableIds[0];
      if (nodeId) {
        callbacks.dispatch({ type: 'SELECT_SPIRE_NODE', nodeId });
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-spire-node]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.dispatch({ type: 'SELECT_SPIRE_NODE', nodeId: btn.dataset.spireNode! });
    });
  });
}
