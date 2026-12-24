import { ECONOMY, MAPS_BY_ID, RELICS, RULE_CORES } from '../core/data';
import {
  getBetweenMapRestHealAmount,
  getMarketCopyCost,
  getMarketUpgradeCost,
  SPIRE2_MARKET_REMOVE_REFUND,
  SPIRE2_RELICS_BY_ID,
  type GameCommand,
  type RunStardustReward,
} from '../core/simulation';
import type { GameState, RunConfig } from '../core/types';
import type { RunStats } from '../platform/storage';
import { ASTROLABE_ICONS, statChip } from './icons';
import { renderSummaryModal, type CampaignSummaryInfo, type EndlessSummaryInfo } from './screens';

function escAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}


export interface RunModalDeps {
  modalOverlay: HTMLElement;
  modalContent: HTMLElement;
  getState: () => GameState;
  getRunStats: () => RunStats;
  getLastRunStardustReward: () => RunStardustReward | null;
  getLastEndlessSummary?: () => EndlessSummaryInfo | null;
  getLastCampaignSummary?: () => CampaignSummaryInfo | null;
  dispatch: (cmd: GameCommand) => boolean;
  onResizeCanvas: () => void;
  onEnterEndless?: () => void;
  onStartNewRun: (seed?: number | null, runConfigOverride?: Partial<RunConfig>) => void;
  onShowTitleScreen: (saveCurrent?: boolean) => void;
}

export function renderRunModal(deps: RunModalDeps): void {
  const { modalOverlay, modalContent, dispatch } = deps;
  const state = deps.getState();

  const isSummary = state.phase === 'VICTORY' || state.phase === 'DEFEAT';
  modalContent.classList.toggle('modal-card-compact', isSummary);

  if (state.phase === 'REWARD' && state.rewardDraft) {
    const d = state.rewardDraft;
    modalOverlay.classList.remove('hidden');

    const titleIcon =
      d.source === 'map_clear'
        ? ASTROLABE_ICONS.trophy
        : state.endlessMode
          ? ASTROLABE_ICONS.infinity
          : ASTROLABE_ICONS.crown;
    const titleLabel = d.source === 'map_clear' ? `W${state.wave}` : state.endlessMode ? `∞ W${state.wave}` : `W${state.wave}`;

    const hasUnownedCoreOpt = d.ruleCoreOptions.some((id) => !state.ruleCoreBag.includes(id));
    const coreSection =
      d.ruleCoreOptions.length === 0
        ? ''
        : `
          <div class="draft-section">
            <h3 class="ui-btn-inline">${ASTROLABE_ICONS.pool}<span>核心</span>${d.pickedRuleCore ? ASTROLABE_ICONS.check : ''}</h3>
            <div class="draft-grid">
              ${d.ruleCoreOptions
                .map((id) => {
                  const def = RULE_CORES[id]!;
                  const picked = d.pickedRuleCore && state.ruleCoreBag.includes(id);
                  const ownedLocked = !d.pickedRuleCore && state.ruleCoreBag.includes(id) && hasUnownedCoreOpt;
                  return `
                    <button class="draft-opt draft-opt-compact ${picked ? 'picked' : ownedLocked ? 'sold' : ''}" data-pick-core="${id}" ${d.pickedRuleCore || ownedLocked ? 'disabled' : ''} title="${escAttr(def.description)}">
                      <strong class="rarity-${def.rarity} ui-btn-inline">${ASTROLABE_ICONS.pool}<span>${def.name}</span></strong>
                      ${ownedLocked ? '<span class="ui-badge">已持有</span>' : `<span class="draft-desc">${def.description}</span>`}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;

    const hasUnownedRelicOpt = d.relicOptions.some((id) => !state.relics.includes(id));
    const relicSection =
      d.relicOptions.length === 0
        ? ''
        : `
          <div class="draft-section">
            <h3 class="ui-btn-inline">${ASTROLABE_ICONS.relic}<span>遺物</span>${d.pickedRelic ? ASTROLABE_ICONS.check : ''}</h3>
            <div class="draft-grid">
              ${d.relicOptions
                .map((id) => {
                  const def = RELICS[id] ?? SPIRE2_RELICS_BY_ID[id];
                  if (!def) return '';
                  const picked = d.pickedRelic && state.relics.includes(id);
                  const ownedLocked = !d.pickedRelic && state.relics.includes(id) && hasUnownedRelicOpt;
                  return `
                    <button class="draft-opt draft-opt-compact ${picked ? 'picked' : ownedLocked ? 'sold' : ''}" data-pick-relic="${id}" ${d.pickedRelic || ownedLocked ? 'disabled' : ''} title="${escAttr(def.description)}">
                      <strong class="ui-btn-inline" style="color:#fde047">${ASTROLABE_ICONS.relic}<span>${def.name}</span></strong>
                      ${ownedLocked ? '<span class="ui-badge">已持有</span>' : `<span class="draft-desc">${def.description}</span>`}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;

    const restHealAmt = getBetweenMapRestHealAmount(state);
    const restSection = !d.needsRestChoice
      ? ''
      : `
        <div class="draft-section">
          <h3 class="ui-btn-inline">${ASTROLABE_ICONS.campfire}<span>整補</span>${d.pickedRest ? ASTROLABE_ICONS.check : ''}</h3>
          <div class="draft-grid">
            <button class="draft-opt draft-opt-compact" data-pick-rest="heal" ${d.pickedRest ? 'disabled' : ''} title="修復核心回復 +${restHealAmt} HP">
              <strong class="ui-btn-inline" style="color:#4ade80">${ASTROLABE_ICONS.heart}<span>+${restHealAmt}</span></strong>
              <span class="ui-badge">${state.hp}/${state.maxHp}</span>
            </button>
            <button class="draft-opt draft-opt-compact" data-pick-rest="gold" ${d.pickedRest ? 'disabled' : ''} title="獲得 +${ECONOMY.restGoldAmount}G">
              <strong class="ui-btn-inline" style="color:#facc15">${ASTROLABE_ICONS.coin}<span>+${ECONOMY.restGoldAmount}G</span></strong>
              <span class="ui-badge">金幣</span>
            </button>
          </div>
        </div>
      `;

    const shop = d.shop ?? null;
    const shopSection = !shop
      ? ''
      : `
        <div class="shop-section">
          <div class="shop-header">
            <h3 class="ui-chip-row">${ASTROLABE_ICONS.shop}<span>黑市</span>${statChip('coin', state.gold, '持有金幣')}</h3>
            <button id="btn-reroll-shop" class="btn-gold ui-btn-inline" ${state.gold < shop.rerollCost ? 'disabled' : ''} title="刷新商品">${ASTROLABE_ICONS.dice}<span>${shop.rerollCost}G</span></button>
          </div>
          <div class="draft-grid">
            ${shop.items
              .map((item, idx) => {
                if (item.kind === 'rule_core') {
                  const def = RULE_CORES[item.id]!;
                  const alreadyOwned = state.ruleCoreBag.includes(item.id);
                  const disabled = item.purchased || alreadyOwned || state.gold < item.price;
                  const statusTxt = item.purchased || alreadyOwned ? ASTROLABE_ICONS.check : `${item.price}G`;
                  return `
                    <button class="draft-opt draft-opt-compact ${item.purchased || alreadyOwned ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''} title="${escAttr(def.description)}">
                      <strong class="rarity-${def.rarity} ui-btn-inline">${ASTROLABE_ICONS.pool}<span>${def.name}</span></strong>
                      <span class="draft-desc">${def.description}</span>
                      <div class="shop-price-row"><span>${statusTxt}</span></div>
                    </button>
                  `;
                }
                if (item.kind === 'relic') {
                  const def = RELICS[item.id] ?? SPIRE2_RELICS_BY_ID[item.id];
                  if (!def) return '';
                  const alreadyOwned = state.relics.includes(item.id);
                  const disabled = item.purchased || alreadyOwned || state.gold < item.price;
                  const statusTxt = item.purchased || alreadyOwned ? ASTROLABE_ICONS.check : `${item.price}G`;
                  return `
                    <button class="draft-opt draft-opt-compact ${item.purchased || alreadyOwned ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''} title="${escAttr(def.description)}">
                      <strong class="ui-btn-inline" style="color:#fde047">${ASTROLABE_ICONS.relic}<span>${def.name}</span></strong>
                      <span class="draft-desc">${def.description}</span>
                      <div class="shop-price-row"><span>${statusTxt}</span></div>
                    </button>
                  `;
                }
                if (item.kind === 'terraform' && item.terraformCard) {
                  const card = item.terraformCard;
                  const disabled = item.purchased || state.gold < item.price;
                  const statusTxt = item.purchased ? ASTROLABE_ICONS.check : `${item.price}G`;
                  return `
                    <button class="draft-opt draft-opt-compact ${item.purchased ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''} title="${escAttr(card.description)}">
                      <strong class="ui-btn-inline" style="color:#c084fc">${ASTROLABE_ICONS.slate}<span>${card.name}${(card.charges ?? 1) > 1 ? ` ×${card.charges}` : ''}</span></strong>
                      <span class="draft-desc">${card.description}</span>
                      <div class="shop-price-row"><span>${statusTxt}</span></div>
                    </button>
                  `;
                }
                const fullHp = state.hp >= state.maxHp;
                const disabled = item.purchased || fullHp || state.gold < item.price;
                const statusTxt = item.purchased ? ASTROLABE_ICONS.check : fullHp ? 'MAX' : `${item.price}G`;
                return `
                  <button class="draft-opt draft-opt-compact ${item.purchased ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''} title="修復 +${ECONOMY.shopHealAmount} HP">
                    <strong class="ui-btn-inline" style="color:#4ade80">${ASTROLABE_ICONS.heart}<span>+${ECONOMY.shopHealAmount}</span></strong>
                    <div class="shop-price-row"><span class="ui-badge">${state.hp}/${state.maxHp}</span><span>${statusTxt}</span></div>
                  </button>
                `;
              })
              .join('')}
          </div>
          ${
            state.spire
              ? (() => {
                  const serviceable = state.spire.terraformHand.filter((c) => c.kind !== 'checkpoint');
                  if (serviceable.length === 0) return '';
                  const copyCost = getMarketCopyCost(state);
                  const upgCost = getMarketUpgradeCost(state);
                  const rows = serviceable
                    .map(
                      (c) => `
                        <div class="shop-service-row">
                          <span class="ui-btn-inline">${ASTROLABE_ICONS.slate}<strong>${c.name}</strong>${(c.charges ?? 1) > 1 ? `<span class="ui-badge">×${c.charges}</span>` : ''}</span>
                          <span class="ui-chip-row">
                            <button class="btn-ctrl ui-btn-inline" data-market-copy="${c.uid}" ${state.gold < copyCost ? 'disabled' : ''} title="複製">${ASTROLABE_ICONS.copy}<span>${copyCost}</span></button>
                            <button class="btn-ctrl ui-btn-inline" data-market-upg="${c.uid}" ${state.gold < upgCost ? 'disabled' : ''} title="強化次數 +1">${ASTROLABE_ICONS.upgrade}<span>${upgCost}</span></button>
                            <button class="btn-ctrl ui-btn-inline" data-market-rm="${c.uid}" title="移除退款">${ASTROLABE_ICONS.trash}<span>+${SPIRE2_MARKET_REMOVE_REFUND}</span></button>
                          </span>
                        </div>
                      `,
                    )
                    .join('');
                  return `<div style="margin-top:10px">${rows}</div>`;
                })()
              : ''
          }
          ${
            state.spire && d.pickedRelic
              ? `<div class="action-row" style="margin-top:12px"><button id="btn-leave-spire-shop" class="btn-primary ui-btn-inline">${ASTROLABE_ICONS.layer}<span>星圖</span></button></div>`
              : ''
          }
        </div>
      `;

    const mapChoiceSection =
      d.nextMapOptions.length === 0
        ? ''
        : `
          <div class="draft-section">
            <h3 class="ui-btn-inline">${ASTROLABE_ICONS.mapFlat}<span>路線</span>${d.pickedNextMapId ? ASTROLABE_ICONS.check : ''}</h3>
            <div class="draft-grid">
              ${d.nextMapOptions
                .map((mapId) => {
                  const m = MAPS_BY_ID[mapId]!;
                  const picked = d.pickedNextMapId === mapId;
                  const modTag = m.modifier ? m.modifier.tag : '標準';
                  return `
                    <button class="draft-opt draft-opt-compact ${picked ? 'picked' : ''}" data-pick-map="${mapId}" ${d.pickedNextMapId ? 'disabled' : ''} title="${escAttr(`${m.name}｜${m.subtitle}`)}">
                      <strong class="ui-btn-inline" style="color:#38bdf8">${ASTROLABE_ICONS.mapFlat}<span>${m.name}</span></strong>
                      <span class="ui-badge">${m.cols}×${m.rows} · ${modTag}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;

    const rerollRow =
      d.rerollsLeft > 0 && (!d.pickedRuleCore || !d.pickedRelic)
        ? `<div class="action-row" style="margin-bottom:10px"><button id="btn-reroll-reward" class="btn-gold ui-btn-inline" title="重骰戰利品">${ASTROLABE_ICONS.dice}<span>×${d.rerollsLeft}</span></button></div>`
        : '';

    modalContent.innerHTML = `
      <h2 class="ui-btn-inline">${titleIcon}<span>${titleLabel}</span></h2>
      ${rerollRow}
      ${coreSection}
      ${relicSection}
      ${restSection}
      ${shopSection}
      ${mapChoiceSection}
    `;

    const syncAfterRewardPick = () => {
      if (deps.getState().phase === 'PLACE_5') {
        deps.onResizeCanvas();
      }
    };

    document.getElementById('btn-reroll-reward')?.addEventListener('click', () => {
      dispatch({ type: 'REROLL_REWARD' });
    });
    document.getElementById('btn-reroll-shop')?.addEventListener('click', () => {
      dispatch({ type: 'REROLL_SHOP' });
    });
    document.getElementById('btn-leave-spire-shop')?.addEventListener('click', () => {
      dispatch({ type: 'LEAVE_SPIRE_SHOP' });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-buy-shop]').forEach((b) => {
      b.addEventListener('click', () => {
        dispatch({ type: 'BUY_SHOP_ITEM', slotIndex: Number(b.dataset.buyShop) });
      });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-market-copy]').forEach((b) => {
      b.addEventListener('click', () => {
        dispatch({ type: 'MARKET_COPY_CARD', cardUid: b.dataset.marketCopy! });
      });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-market-upg]').forEach((b) => {
      b.addEventListener('click', () => {
        dispatch({ type: 'MARKET_UPGRADE_CARD', cardUid: b.dataset.marketUpg! });
      });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-market-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        dispatch({ type: 'MARKET_REMOVE_CARD', cardUid: b.dataset.marketRm! });
      });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-pick-core]').forEach((b) => {
      b.addEventListener('click', () => {
        if (dispatch({ type: 'PICK_REWARD_RULE_CORE', coreId: b.dataset.pickCore! })) {
          syncAfterRewardPick();
        }
      });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-pick-relic]').forEach((b) => {
      b.addEventListener('click', () => {
        if (dispatch({ type: 'PICK_REWARD_RELIC', relicId: b.dataset.pickRelic! })) {
          syncAfterRewardPick();
        }
      });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-pick-rest]').forEach((b) => {
      b.addEventListener('click', () => {
        if (dispatch({ type: 'PICK_BETWEEN_MAP_REST', choice: b.dataset.pickRest as 'heal' | 'gold' })) {
          syncAfterRewardPick();
        }
      });
    });
    modalContent.querySelectorAll<HTMLButtonElement>('[data-pick-map]').forEach((b) => {
      b.addEventListener('click', () => {
        if (dispatch({ type: 'PICK_NEXT_MAP', mapId: b.dataset.pickMap! })) {
          syncAfterRewardPick();
        }
      });
    });
    return;
  }

  if (state.phase === 'VICTORY' || state.phase === 'DEFEAT') {
    modalOverlay.classList.remove('hidden');
    renderSummaryModal(
      modalContent,
      state,
      deps.getRunStats(),
      deps.getLastRunStardustReward(),
      {
        onEnterEndless: deps.onEnterEndless,
        onRetrySameSeed: () => {
          deps.onStartNewRun(state.seed, state.runConfig);
        },
        onPlayNewSeed: () => {
          deps.onStartNewRun(null);
        },
        onReturnTitle: () => {
          deps.onShowTitleScreen(false);
        },
      },
      deps.getLastEndlessSummary?.() ?? null,
      deps.getLastCampaignSummary?.() ?? null,
    );
    return;
  }

  modalOverlay.classList.add('hidden');
}
