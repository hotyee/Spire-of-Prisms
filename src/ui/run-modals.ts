import { ECONOMY, MAPS_BY_ID, RELICS, RULE_CORES } from '../core/data';
import {
  getBetweenMapRestHealAmount,
  getMarketCopyCost,
  getMarketUpgradeCost,
  isSpire2Mode,
  SPIRE2_MARKET_REMOVE_REFUND,
  SPIRE2_RELICS_BY_ID,
  type GameCommand,
  type RunStardustReward,
} from '../core/simulation';
import type { GameState, RunConfig } from '../core/types';
import type { RunStats } from '../platform/storage';
import { renderSummaryModal, type CampaignSummaryInfo, type EndlessSummaryInfo } from './screens';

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

  if (state.phase === 'REWARD' && state.rewardDraft) {
    const d = state.rewardDraft;
    modalOverlay.classList.remove('hidden');

    const title =
      d.source === 'map_clear'
        ? `🏆 突破第 ${state.wave} 波幕間首領！`
        : state.endlessMode
          ? `♾️ 擊敗無盡第 ${state.wave} 波首領！`
          : `★ 擊敗第 ${state.wave} 波菁英！`;
    const subtitle =
      d.source === 'map_clear'
        ? `完成幕間整備與稜鏡商行採購後，將直接迎戰第 ${state.wave + 1} 波——你的迷宮石牆、防禦塔與已修復機關將完整保留！`
        : state.endlessMode
          ? '挑選無盡戰利品並逛逛稜鏡商行，強化你的終局迷宮後繼續挑戰下一波！'
          : '請從 3 個局內遺物中選擇 1 個（全域即時生效，疊出你的通關 Synergy）。';

    const hasUnownedCoreOpt = d.ruleCoreOptions.some((id) => !state.ruleCoreBag.includes(id));
    const coreSection =
      d.ruleCoreOptions.length === 0
        ? ''
        : `
          <div class="draft-section">
            <h3>選擇 1 個規則核心 ${d.pickedRuleCore ? '✅' : ''}</h3>
            <div class="draft-grid">
              ${d.ruleCoreOptions
                .map((id) => {
                  const def = RULE_CORES[id]!;
                  const picked = d.pickedRuleCore && state.ruleCoreBag.includes(id);
                  const ownedLocked = !d.pickedRuleCore && state.ruleCoreBag.includes(id) && hasUnownedCoreOpt;
                  return `
                    <button class="draft-opt ${picked ? 'picked' : ownedLocked ? 'sold' : ''}" data-pick-core="${id}" ${d.pickedRuleCore || ownedLocked ? 'disabled' : ''}>
                      <strong class="rarity-${def.rarity}">⬡ ${def.name}${ownedLocked ? '（已持有）' : ''}</strong>
                      <span class="muted">${def.description}</span>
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
            <h3>1. 選擇 1 個局內遺物（全域被動生效） ${d.pickedRelic ? '✅' : ''}</h3>
            <div class="draft-grid">
              ${d.relicOptions
                .map((id) => {
                  const def = RELICS[id] ?? SPIRE2_RELICS_BY_ID[id];
                  if (!def) return '';
                  const picked = d.pickedRelic && state.relics.includes(id);
                  const ownedLocked = !d.pickedRelic && state.relics.includes(id) && hasUnownedRelicOpt;
                  return `
                    <button class="draft-opt ${picked ? 'picked' : ownedLocked ? 'sold' : ''}" data-pick-relic="${id}" ${d.pickedRelic || ownedLocked ? 'disabled' : ''}>
                      <strong style="color:#fde047">🏺 ${def.name}${ownedLocked ? '（已持有）' : ''}</strong>
                      <span class="muted">${def.description}</span>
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
          <h3>2. 幕間整補抉擇 ${d.pickedRest ? '✅' : ''}</h3>
          <div class="draft-grid">
            <button class="draft-opt" data-pick-rest="heal" ${d.pickedRest ? 'disabled' : ''}>
              <strong style="color:#4ade80">❤️ 修復稜鏡核心（回復 +${restHealAmt} HP）</strong>
              <span class="muted">目前生命 ${state.hp}/${state.maxHp}，穩健迎戰第 ${state.wave + 1} 波</span>
            </button>
            <button class="draft-opt" data-pick-rest="gold" ${d.pickedRest ? 'disabled' : ''}>
              <strong style="color:#facc15">💰 貪婪採礦（獲得 +${ECONOMY.restGoldAmount} G）</strong>
              <span class="muted">直接衝高抽池等級或於下方稜鏡商行選購遺物！</span>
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
            <h3>✦ 稜鏡商行（選購補齊 Synergy · 目前持有 💰 ${state.gold} G）</h3>
            <button id="btn-reroll-shop" class="btn-gold" ${state.gold < shop.rerollCost ? 'disabled' : ''}>🔄 刷新商行 (${shop.rerollCost}G)</button>
          </div>
          <div class="muted" style="margin-bottom:8px">可自由以金幣加購或刷新；完成上方與下方必選項目後將直接出發，想購物請先選購！</div>
          <div class="draft-grid">
            ${shop.items
              .map((item, idx) => {
                if (item.kind === 'rule_core') {
                  const def = RULE_CORES[item.id]!;
                  const alreadyOwned = state.ruleCoreBag.includes(item.id);
                  const disabled = item.purchased || alreadyOwned || state.gold < item.price;
                  const statusTxt = item.purchased || alreadyOwned ? '✓ 已購得' : `購買 · ${item.price} G`;
                  return `
                    <button class="draft-opt ${item.purchased || alreadyOwned ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''}>
                      <strong class="rarity-${def.rarity}">⬡ ${def.name}</strong>
                      <span class="muted">${def.description}</span>
                      <div class="shop-price-row"><span>規則核心</span><span>${statusTxt}</span></div>
                    </button>
                  `;
                }
                if (item.kind === 'relic') {
                  const def = RELICS[item.id] ?? SPIRE2_RELICS_BY_ID[item.id];
                  if (!def) return '';
                  const alreadyOwned = state.relics.includes(item.id);
                  const disabled = item.purchased || alreadyOwned || state.gold < item.price;
                  const statusTxt = item.purchased || alreadyOwned ? '✓ 已購得' : `購買 · ${item.price} G`;
                  return `
                    <button class="draft-opt ${item.purchased || alreadyOwned ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''}>
                      <strong style="color:#fde047">🏺 ${def.name}</strong>
                      <span class="muted">${def.description}</span>
                      <div class="shop-price-row"><span>局內遺物</span><span>${statusTxt}</span></div>
                    </button>
                  `;
                }
                if (item.kind === 'terraform' && item.terraformCard) {
                  const card = item.terraformCard;
                  const disabled = item.purchased || state.gold < item.price;
                  const statusTxt = item.purchased ? '✓ 已購得' : `購買 · ${item.price} G`;
                  return `
                    <button class="draft-opt ${item.purchased ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''}>
                      <strong style="color:#c084fc">${card.name}${(card.charges ?? 1) > 1 ? ` ×${card.charges}` : ''}</strong>
                      <span class="muted">${card.description}</span>
                      <div class="shop-price-row"><span>黑市地貌／石板</span><span>${statusTxt}</span></div>
                    </button>
                  `;
                }
                const fullHp = state.hp >= state.maxHp;
                const disabled = item.purchased || fullHp || state.gold < item.price;
                const statusTxt = item.purchased ? '✓ 已修復' : fullHp ? '生命已滿' : `購買 · ${item.price} G`;
                return `
                  <button class="draft-opt ${item.purchased ? 'sold' : ''}" data-buy-shop="${idx}" ${disabled ? 'disabled' : ''}>
                    <strong style="color:#4ade80">❤️ 緊急修復（+${ECONOMY.shopHealAmount} HP）</strong>
                    <span class="muted">目前生命 ${state.hp}/${state.maxHp}，額外補給穩過下張地圖</span>
                    <div class="shop-price-row"><span>基地補給</span><span>${statusTxt}</span></div>
                  </button>
                `;
              })
              .join('')}
          </div>
          ${
            isSpire2Mode(state) && state.spire && state.spire.terraformHand.length > 0
              ? (() => {
                  const copyCost = getMarketCopyCost(state);
                  const upgCost = getMarketUpgradeCost(state);
                  const rows = state.spire.terraformHand
                    .map(
                      (c) => `
                        <div class="shop-service-row" style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:6px;padding:6px 8px;border:1px solid rgba(196,154,75,0.28);border-radius:6px;background:rgba(15,23,42,0.45)">
                          <span style="font-size:12px"><strong>${c.name}</strong>${(c.charges ?? 1) > 1 ? ` ×${c.charges}` : ''}</span>
                          <span style="display:flex;gap:4px">
                            <button class="btn-ctrl" data-market-copy="${c.uid}" ${state.gold < copyCost ? 'disabled' : ''}>複製 ${copyCost}G</button>
                            <button class="btn-ctrl" data-market-upg="${c.uid}" ${state.gold < upgCost ? 'disabled' : ''}>強化 ${upgCost}G</button>
                            <button class="btn-ctrl" data-market-rm="${c.uid}">移除 +${SPIRE2_MARKET_REMOVE_REFUND}G</button>
                          </span>
                        </div>
                      `,
                    )
                    .join('');
                  return `<div style="margin-top:10px"><div style="font-size:12px;font-weight:700;color:#fde047">⚒️ 黑市牌庫服務（複製／強化次數／移除退款）</div>${rows}</div>`;
                })()
              : ''
          }
          ${
            state.spire && d.pickedRelic
              ? `<div class="action-row" style="margin-top:12px"><button id="btn-leave-spire-shop" class="btn-primary">🌌 離開黑市，返回尖塔星圖</button></div>`
              : ''
          }
        </div>
      `;

    const mapChoiceSection =
      d.nextMapOptions.length === 0
        ? ''
        : `
          <div class="draft-section">
            <h3>選擇下一張地圖 ${d.pickedNextMapId ? '✅' : ''}</h3>
            <div class="draft-grid">
              ${d.nextMapOptions
                .map((mapId) => {
                  const m = MAPS_BY_ID[mapId]!;
                  const picked = d.pickedNextMapId === mapId;
                  const modTag = m.modifier ? m.modifier.tag : '⚖️ 標準平衡（無額外負面詞條）';
                  return `
                    <button class="draft-opt ${picked ? 'picked' : ''}" data-pick-map="${mapId}" ${d.pickedNextMapId ? 'disabled' : ''}>
                      <strong style="color:#38bdf8">🗺️ ${m.name}（${m.cols}×${m.rows}）</strong>
                      <span style="color:#fde047;font-size:11px;font-weight:600">${modTag}</span>
                      <span class="muted">${m.subtitle}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;

    const rerollRow =
      d.rerollsLeft > 0 && (!d.pickedRuleCore || !d.pickedRelic)
        ? `<div class="action-row" style="margin-bottom:10px"><button id="btn-reroll-reward" class="btn-gold">🎲 重骰戰利品（剩餘 ${d.rerollsLeft} 次）</button></div>`
        : '';

    modalContent.innerHTML = `
      <h2>${title}</h2>
      <p class="muted">${subtitle}</p>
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
