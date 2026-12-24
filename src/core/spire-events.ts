import { RELIC_IDS, SPIRE_DATA } from './data';
import { PRIMARY_GEM_COLORS } from './spire2';
import { resolveSpire2EventChoice } from './spire2-events';
import { pushSound, withRng } from './state';
import { createTerraformCard, generateTerraformChoices, isSlateAllowedForState } from './terraform';
import type { GameState, GemColor, GemTier, RunicSlateId, SpireEventId } from './types';

export interface SpireEventChoice {
  label: string;
  detail: string;
  canSelect?: (state: GameState) => boolean;
  apply: (state: GameState) => void;
}

export interface SpireEventDef {
  id: SpireEventId;
  icon: string;
  title: string;
  description: string;
  choices: SpireEventChoice[];
}

function randomGemColor(state: GameState): GemColor {
  return withRng(state, (r) => PRIMARY_GEM_COLORS[Math.floor(r.next() * PRIMARY_GEM_COLORS.length)]!);
}

const ALTAR_SLATES: readonly RunicSlateId[] = [
  'slate_sniper',
  'slate_path_haste',
  'slate_purity',
  'slate_echo',
  'slate_axis',
];

const SPIRE_EVENT_LOGIC: readonly SpireEventDef[] = [
  {
    id: 'meteor_forge',
    icon: '☄️',
    title: '隕石鍛造爐',
    description: '一座仍在燃燒的星鐵熔爐靜靜懸浮在星盤邊緣，灼熱的稜鏡碎屑正等待工匠伸手淬鍊。',
    choices: [
      {
        label: '🔥 徒手淬鍊（-4 HP）',
        detail: '獲得 1 顆高階輔助寶石 ＋ 1 張隨機祭壇石板',
        canSelect: (s) => s.hp > 4,
        apply: (s) => {
          s.hp = Math.max(1, s.hp - 4);
          const tier: GemTier = s.spire?.act === 1 ? 3 : 4;
          s.gemBag.push({ color: randomGemColor(s), tier });
          const legalAltarSlates = ALTAR_SLATES.filter((id) => isSlateAllowedForState(s, id));
          const slateId = withRng(s, (r) => legalAltarSlates[Math.floor(r.next() * legalAltarSlates.length)]!);
          s.spire?.terraformHand.push(createTerraformCard(s, 'slate', { slateId }));
        },
      },
      {
        label: '💰 收集冷卻碎屑',
        detail: '安全離開並獲得 +35G',
        apply: (s) => {
          s.gold += 35;
        },
      },
    ],
  },
  {
    id: 'astral_usurer',
    icon: '⚖️',
    title: '星界高利貸',
    description: '身披星圖長袍的商販遞出一袋沉甸甸的星幣：「只要一點生命上限作為抵押，現在就能讓你的迷宮成形。」',
    choices: [
      {
        label: '📜 簽署血契（最大生命 -3）',
        detail: '立刻獲得 +90G',
        canSelect: (s) => s.maxHp > 6,
        apply: (s) => {
          s.maxHp = Math.max(4, s.maxHp - 3);
          s.hp = Math.min(s.hp, s.maxHp);
          s.gold += 90;
        },
      },
      {
        label: '🤝 禮貌拒絕',
        detail: '商販讚賞你的克制，贈與 +15G 作為見面禮',
        apply: (s) => {
          s.gold += 15;
        },
      },
    ],
  },
  {
    id: 'shattered_obelisk',
    icon: '🗿',
    title: '破碎的古代方尖碑',
    description: '廢墟中央倒塌著一座共鳴方尖碑，若以金幣啟動修復法陣，可將它改造成你的戰場地標。',
    choices: [
      {
        label: '✦ 啟動修復法陣（-40G）',
        detail: '獲得 1 張「古代稜鏡」＋ 1 張隨機法則石板',
        canSelect: (s) => s.gold >= 40,
        apply: (s) => {
          s.gold -= 40;
          s.spire?.terraformHand.push(
            createTerraformCard(s, s.schoolId === 'sculptor' ? 'lava' : 'ancient_prism'),
          );
          s.spire?.terraformHand.push(createTerraformCard(s, 'slate'));
        },
      },
      {
        label: '⛏️ 拆解方尖碑碎晶',
        detail: '直接變現獲得 +30G',
        apply: (s) => {
          s.gold += 30;
        },
      },
    ],
  },
  {
    id: 'void_crucible',
    icon: '🌀',
    title: '虛空熔爐',
    description: '深紫色的星界漩渦能以生命力精煉場上最強的寶石塔，將其直接淬鍊升階。',
    choices: [
      {
        label: '💎 灌注生命升階（-3 HP）',
        detail: '場上最高階塔 +1 階（未滿 T7）；刻紋師或無可升塔改領 1 張石板＋45G',
        canSelect: (s) => s.hp > 3,
        apply: (s) => {
          s.hp = Math.max(1, s.hp - 3);
          const eligible = s.towers
            .filter((t) => t.tier < 7)
            .sort((a, b) => b.tier - a.tier || a.id - b.id);
          if (s.schoolId !== 'sculptor' && eligible.length > 0) {
            eligible[0]!.tier = (eligible[0]!.tier + 1) as GemTier;
          } else {
            s.spire?.terraformHand.push(createTerraformCard(s, 'slate'));
            s.gold += 45;
          }
        },
      },
      {
        label: '❤️ 汲取星光療傷',
        detail: '恢復 +4 HP',
        apply: (s) => {
          s.hp = Math.min(s.maxHp, s.hp + 4);
        },
      },
    ],
  },
  {
    id: 'geologist_notes',
    icon: '🗺️',
    title: '地質學家遺稿',
    description: '你在一座棄置觀星台找到前代建築師的地貌手札，裡面夾著完整的地形與石板藍圖。',
    choices: [
      {
        label: '📚 買斷完整藍圖（-35G）',
        detail: '獲得 1 張隨機法則石板 ＋ 1 張隨機地貌卡',
        canSelect: (s) => s.gold >= 35,
        apply: (s) => {
          s.gold -= 35;
          s.spire?.terraformHand.push(createTerraformCard(s, 'slate'));
          const terrain = generateTerraformChoices(s, 1, 'terrain')[0];
          if (terrain) s.spire?.terraformHand.push(terrain);
        },
      },
      {
        label: '📄 抄錄一頁筆記',
        detail: '免費獲得 1 張隨機地貌卡',
        apply: (s) => {
          const terrain = generateTerraformChoices(s, 1, 'terrain')[0];
          if (terrain) s.spire?.terraformHand.push(terrain);
        },
      },
    ],
  },
  {
    id: 'lost_caravan',
    icon: '🐪',
    title: '迷失的寶石商隊',
    description: '一支在星霧中迷路的商隊願意以折扣價出清兩顆精雕 T3 輔助寶石，換取回程路費。',
    choices: [
      {
        label: '💎 全數收購（-50G）',
        detail: '立刻獲得 2 顆隨機 T3 輔助寶石',
        canSelect: (s) => s.gold >= 50,
        apply: (s) => {
          s.gold -= 50;
          s.gemBag.push({ color: randomGemColor(s), tier: 3 });
          s.gemBag.push({ color: randomGemColor(s), tier: 3 });
        },
      },
      {
        label: '🧭 指引方向',
        detail: '商隊免費贈送 1 顆隨機 T2 輔助寶石',
        apply: (s) => {
          s.gemBag.push({ color: randomGemColor(s), tier: 2 });
        },
      },
    ],
  },
  {
    id: 'time_rift',
    icon: '⏳',
    title: '時間裂縫',
    description: '裂縫中流淌著加速的時間砂，將它引導至你的主力寶石塔，可永久加快它的射擊節奏。',
    choices: [
      {
        label: '⚡ 加速主力寶石塔（-3 HP）',
        detail: '場上最強塔永久 +15% 攻速（無塔改領 +55G）',
        canSelect: (s) => s.hp > 3,
        apply: (s) => {
          s.hp = Math.max(1, s.hp - 3);
          if (s.towers.length > 0) {
            const best = [...s.towers].sort((a, b) => b.tier - a.tier || b.totalDamage - a.totalDamage)[0]!;
            best.mergeHasteBonus = (best.mergeHasteBonus ?? 0) + 0.15;
          } else {
            s.gold += 55;
          }
        },
      },
      {
        label: '🌿 封印裂縫',
        detail: '恢復 +3 HP 並獲得 +20G',
        apply: (s) => {
          s.hp = Math.min(s.maxHp, s.hp + 3);
          s.gold += 20;
        },
      },
    ],
  },
  {
    id: 'gilded_altar',
    icon: '🏆',
    title: '黃金祭壇',
    description: '祭壇上刻著貪婪與煉金的雙重符文，獻上少許生命即可帶走整套黃金產線藍圖。',
    choices: [
      {
        label: '💰 接受煉金祝福（-4 HP）',
        detail: '獲得「💰 煉金石板」＋「🌋 熔岩」地形卡',
        canSelect: (s) => s.hp > 4,
        apply: (s) => {
          s.hp = Math.max(1, s.hp - 4);
          s.spire?.terraformHand.push(createTerraformCard(s, 'slate', { slateId: 'slate_alchemy' }));
          s.spire?.terraformHand.push(createTerraformCard(s, 'lava'));
        },
      },
      {
        label: '🪙 刮取祭壇金箔',
        detail: '安全獲得 +45G',
        apply: (s) => {
          s.gold += 45;
        },
      },
    ],
  },
  {
    id: 'prism_spring',
    icon: '🌈',
    title: '稜鏡共鳴泉',
    description: '清澈的星塵泉水與棋盤上每一座寶石塔產生共振，能同時提升全場陣容的運作效率。',
    choices: [
      {
        label: '✨ 引泉灌注全場（-45G）',
        detail: '目前場上所有寶石塔永久 +6% 攻速（無塔改領 1 張純度石板）',
        canSelect: (s) => s.gold >= 45,
        apply: (s) => {
          s.gold -= 45;
          if (s.towers.length > 0) {
            for (const t of s.towers) {
              t.mergeHasteBonus = (t.mergeHasteBonus ?? 0) + 0.06;
            }
          } else {
            s.spire?.terraformHand.push(
              createTerraformCard(s, 'slate', {
                slateId: s.schoolId === 'sculptor' ? 'slate_echo' : 'slate_purity',
              }),
            );
          }
        },
      },
      {
        label: '💧 裝瓶帶走',
        detail: '安全獲得 +30G',
        apply: (s) => {
          s.gold += 30;
        },
      },
    ],
  },
  {
    id: 'stardust_vault',
    icon: '🧰',
    title: '星塵遺物箱',
    description: '一只設有防禦符文的古老遺物箱橫亙在通道中，強行破封必定會觸發反噬。',
    choices: [
      {
        label: '🏺 強行破封取寶（-5 HP）',
        detail: '隨機獲得 1 件尚未擁有的局內遺物',
        canSelect: (s) => s.hp > 5,
        apply: (s) => {
          s.hp = Math.max(1, s.hp - 5);
          const unowned = RELIC_IDS.filter((id) => !s.relics.includes(id));
          if (unowned.length > 0) {
            const picked = withRng(s, (r) => unowned[Math.floor(r.next() * unowned.length)]!);
            s.relics.push(picked);
            if (picked === 'RL-16') {
              s.maxHp = Math.max(4, s.maxHp - 4);
              s.hp = Math.min(s.hp, s.maxHp);
            }
          } else {
            s.gold += 80;
          }
        },
      },
      {
        label: '🚶 繞道而行',
        detail: '安全獲得 +25G 並恢復 +2 HP',
        apply: (s) => {
          s.gold += 25;
          s.hp = Math.min(s.maxHp, s.hp + 2);
        },
      },
    ],
  },
];

export const SPIRE_EVENT_IDS: readonly SpireEventId[] = SPIRE_EVENT_LOGIC.map((e) => e.id);

export const SPIRE_EVENTS: readonly SpireEventDef[] = SPIRE_EVENT_LOGIC.map((ev) => {
  const text = SPIRE_DATA.events[ev.id];
  return {
    ...ev,
    icon: text.icon,
    title: text.title,
    description: text.description,
    choices: ev.choices.map((ch, i) => ({
      ...ch,
      label: text.choices[i]?.label ?? ch.label,
      detail: text.choices[i]?.detail ?? ch.detail,
    })),
  };
});

export const SPIRE_EVENTS_BY_ID: Record<SpireEventId, SpireEventDef> = Object.fromEntries(
  SPIRE_EVENTS.map((e) => [e.id, e]),
) as Record<SpireEventId, SpireEventDef>;

export function pickSpireEventForNode(state: GameState): SpireEventId {
  return withRng(state, (r) => SPIRE_EVENT_IDS[Math.floor(r.next() * SPIRE_EVENT_IDS.length)]!);
}

export function resolveSpireEvent(state: GameState, choiceIndex: number): boolean {
  const sp = state.spire;
  if (!sp) return false;
  if (sp.pendingSpire2EventId) {
    if (!resolveSpire2EventChoice(state, sp.pendingSpire2EventId, choiceIndex)) return false;
    delete sp.pendingSpire2EventId;
    sp.totalFloorsCleared++;
    state.phase = 'SPIRE_MAP';
    return true;
  }
  if (!sp.pendingEventId) return false;
  const def = SPIRE_EVENTS_BY_ID[sp.pendingEventId];
  if (!def) return false;
  const choice = def.choices[choiceIndex];
  if (!choice) return false;
  if (choice.canSelect && !choice.canSelect(state)) return false;

  choice.apply(state);
  delete sp.pendingEventId;
  sp.totalFloorsCleared++;
  state.phase = 'SPIRE_MAP';
  pushSound(state, 'merge');
  return true;
}
