import {
  SPIRE_AFFIX_META,
  SPIRE_EVENTS_BY_ID,
  SPIRE_FLOORS_PER_ACT,
  SPIRE2_EVENTS_BY_ID,
  SPIRE2_FLOORS_PER_ACT,
  computeSpireShapeAddition,
  getSelectableSpireNodeIds,
  getSpireShapeMeta,
  isCampfireHealBlocked,
  isSpire2Mode,
  type GameCommand,
} from '../core/simulation';
import { renderSpireShapePreviewSvg } from './spire-shape-preview';
import type { GameState, SpireCampfireChoice, SpireNode, SpireShapeId } from '../core/types';

export interface SpireMapUiCallbacks {
  dispatch: (cmd: GameCommand) => void;
  onPeekBoard: () => void;
}

const NODE_KIND_ICON: Record<SpireNode['kind'], string> = {
  combat: '⚔️',
  elite: '💀',
  shrine: '⛰',
  shop: '🛒',
  event: '❓',
  campfire: '🔥',
  boss: '👑',
};

const NODE_KIND_TITLE: Record<SpireNode['kind'], string> = {
  combat: '普通戰鬥',
  elite: '菁英強敵',
  shrine: '地貌祭壇',
  shop: '稜鏡黑市',
  event: '星界奇遇',
  campfire: '星火營地',
  boss: '章節首領',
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
          <button class="spire-choice-btn" data-sculptor-idx="${idx}">
            <strong>${card.name}${(card.charges ?? 1) > 1 ? ` ×${card.charges}` : ''}</strong>
            <span class="muted">${card.description}</span>
          </button>
        `,
      )
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2>🪨 萬象刻紋 · 免費 3 選 1</h2>
        <p class="muted">不立寶石塔，以地貌與石板構築死亡地毯。挑選 1 張加入手牌：</p>
        <div class="spire-campfire-grid">
          ${cardsHtml}
        </div>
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

  // M5-E2: post-Boss board expansion choice (E4 upgrades this to shape previews)
  if (sp.pendingExpansion) {
    const tagLabel = { path: '路徑型', space: '空間型', uniform: '均勻型' } as const;
    const cardsHtml = sp.pendingExpansion.options
      .map((id) => {
        const meta = getSpireShapeMeta(id);
        const gain = computeSpireShapeAddition(sp.shapeCells, id).length;
        return `
          <button class="spire-choice-btn spire-expansion-btn" data-expansion="${id}">
            ${renderSpireShapePreviewSvg(sp.shapeCells, id)}
            <strong>${meta.name} · ${tagLabel[meta.tag]} · +${gain} 格</strong>
            <span class="muted">${meta.description}</span>
          </button>`;
      })
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2>🌌 星盤擴張 · Act ${sp.act} → Act ${sp.act + 1}</h2>
        <p class="muted">選擇一種擴張方式（原有迷宮、塔與地形完整保留；選定後下一場戰鬥多一輪五選一）：</p>
        <p class="muted spire-preview-legend">■ 灰：現有星盤 ｜ ■ 金：新增區域 ｜ ■ 綠：入口 ｜ ■ 紅：出口</p>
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

  // If currently resolving a Campfire node, render 4-pick-1 (Spire 2.0) or legacy 3-pick-1
  if (sp.pendingCampfire) {
    if (isSpire2Mode(state)) {
      const healBlocked = isCampfireHealBlocked(state);
      const hasCard = sp.terraformHand.length > 0;
      container.innerHTML = `
        <div class="spire-card spire-campfire-card">
          <h2>🔥 星火營地 · Act ${sp.act}</h2>
          <p class="muted">在迎戰下一層強敵前，從四項星火整備擇一：</p>
          <div class="spire-campfire-grid">
            <button class="spire-choice-btn" data-campfire="rest" ${healBlocked ? 'disabled' : ''}>
              <strong>❤️ 休整回復 +5 HP</strong>
              <span class="muted">${healBlocked ? '裂光王冠禁用營地回血' : `目前 ${state.hp} / ${state.maxHp} HP`}</span>
            </button>
            <button class="spire-choice-btn" data-campfire="upgrade">
              <strong>⚒️ 強化首張地貌／石板卡</strong>
              <span class="muted">${hasCard ? `「${sp.terraformHand[0]!.name}」次數 +1` : '手牌空白，改獲隨機石板'}</span>
            </button>
            <button class="spire-choice-btn" data-campfire="copy" ${hasCard ? '' : 'disabled'}>
              <strong>🪞 複製首張手牌</strong>
              <span class="muted">${hasCard ? `複製「${sp.terraformHand[0]!.name}」` : '尚無手牌可複製'}</span>
            </button>
            <button class="spire-choice-btn" data-campfire="salvage">
              <strong>💰 拆解舊件 +45G</strong>
              <span class="muted">直接領取黑市／升池軍費</span>
            </button>
          </div>
        </div>
      `;
    } else {
      container.innerHTML = `
        <div class="spire-card spire-campfire-card">
          <h2>🔥 星火營地 · Act ${sp.act}</h2>
          <p class="muted">在迎戰下一層強敵前，選擇一項星火整備：</p>
          <div class="spire-campfire-grid">
            <button class="spire-choice-btn" data-campfire="heal">
              <strong>❤️ 恢復生命 +6 HP</strong>
              <span class="muted">目前 ${state.hp} / ${state.maxHp} HP</span>
            </button>
            <button class="spire-choice-btn" data-campfire="upgrade_pool">
              <strong>💎 免費升級抽池</strong>
              <span class="muted">${state.poolLevel < 8 ? `抽池 Lv.${state.poolLevel} → Lv.${state.poolLevel + 1}` : '已滿級，改領 +50G'}</span>
            </button>
            <button class="spire-choice-btn" data-campfire="haste_tower">
              <strong>⚒️ 鍛造主力塔 +10% 攻速</strong>
              <span class="muted">${state.towers.length > 0 ? '永久強化場上最強寶石塔' : '尚無寶石塔，改領 +40G'}</span>
            </button>
          </div>
        </div>
      `;
    }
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

  // If currently resolving a Shrine node, render the 3-choice Terraform/Slate draft modal
  if (sp.pendingShrineChoices && sp.pendingShrineChoices.length > 0) {
    const cardsHtml = sp.pendingShrineChoices
      .map(
        (card, idx) => `
          <button class="spire-choice-btn" data-shrine-idx="${idx}">
            <strong>${card.name}${(card.charges ?? 1) > 1 ? ` ×${card.charges}` : ''}</strong>
            <span class="muted">${card.description}</span>
          </button>
        `,
      )
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2>⛰ 地貌祭壇 · Act ${sp.act}</h2>
        <p class="muted">從以下 3 張地貌／中繼點／法則石板卡中挑選 1 張加入手牌（非戰鬥期可隨時鋪設）：</p>
        <div class="spire-campfire-grid">
          ${cardsHtml}
        </div>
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

  // Spire 2.0 dynamic event modal
  if (sp.pendingSpire2EventId) {
    const ev = SPIRE2_EVENTS_BY_ID[sp.pendingSpire2EventId];
    if (ev) {
      const choicesHtml = ev.choices
        .map(
          (c, idx) => `
            <button class="spire-choice-btn" data-event-idx="${idx}">
              <strong>${c.label}</strong>
              <span class="muted">${c.detail}</span>
            </button>
          `,
        )
        .join('');
      container.innerHTML = `
        <div class="spire-card spire-campfire-card">
          <h2>${ev.icon} 星界奇遇 · ${ev.title}</h2>
          <p class="muted">${ev.description}</p>
          <div class="spire-campfire-grid">
            ${choicesHtml}
          </div>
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

  // If currently resolving an Astral Narrative Event, render the interactive Event modal
  if (sp.pendingEventId) {
    const ev = SPIRE_EVENTS_BY_ID[sp.pendingEventId];
    if (ev) {
      const choicesHtml = ev.choices
        .map((c, idx) => {
          const allowed = !c.canSelect || c.canSelect(state);
          return `
            <button class="spire-choice-btn" data-event-idx="${idx}" ${allowed ? '' : 'disabled'}>
              <strong>${c.label}</strong>
              <span class="muted">${c.detail}${allowed ? '' : '（條件不足）'}</span>
            </button>
          `;
        })
        .join('');
      container.innerHTML = `
        <div class="spire-card spire-campfire-card">
          <h2>${ev.icon} 星界奇遇 · ${ev.title}</h2>
          <p class="muted">${ev.description}</p>
          <div class="spire-campfire-grid">
            ${choicesHtml}
          </div>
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
  const floorsCount = isSpire2Mode(state) ? SPIRE2_FLOORS_PER_ACT : SPIRE_FLOORS_PER_ACT;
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
      const tooltipParts = [
        `F${n.floor + 1} · ${NODE_KIND_TITLE[n.kind]}`,
        n.legionName ?? '',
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
      const shortLabel = n.kind === 'boss' ? '首領' : n.legionName ? n.legionName.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').slice(0, 4) : NODE_KIND_TITLE[n.kind];
      return `
        <button
          class="${cls}"
          data-spire-node="${n.id}"
          style="left:${((p.x / W) * 100).toFixed(2)}%;top:${((p.y / H) * 100).toFixed(2)}%"
          title="${tooltipParts.join(' ｜ ')}"
          ${isSelectable ? '' : 'disabled'}
        >
          <span class="cnode-ring">
            <span class="cnode-glyph">${NODE_KIND_ICON[n.kind]}</span>
          </span>
          <span class="cnode-label">${shortLabel}</span>
          ${isVisited ? '<span class="cnode-check" aria-hidden="true">✓</span>' : ''}
        </button>
      `;
    })
    .join('');

  const orbitalHtml =
    isSpire2Mode(state) && sp.orbitalChoices && sp.orbitalChoices.length > 0 && selectable.size > 0
      ? `<div class="orbital-gates-strip" role="group" aria-label="外環命運星門">${sp.orbitalChoices
          .map(
            (g) =>
              `<button class="btn-ctrl orbital-gate-btn" data-orbital-kind="${g.kind}">${NODE_KIND_ICON[g.kind]} <strong>${g.label}</strong> <span class="muted">${g.rewardTag}</span></button>`,
          )
          .join('')}</div>`
      : '';

  container.innerHTML = `
    <div class="constellation-screen">
      <div class="constellation-header">
        <div>
          <h2 class="title-heading-serif">Act ${sp.act} · ${actName}</h2>
          <div class="constellation-sub">第 ${sp.totalFloorsCleared + 1} / ${isSpire2Mode(state) ? SPIRE2_FLOORS_PER_ACT * 3 : 27} 層 · 選擇星軌前進</div>
        </div>
        <button id="btn-spire-peek-board" class="btn-ctrl">檢視星盤</button>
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
