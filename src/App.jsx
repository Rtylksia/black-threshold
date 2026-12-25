import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Peer from 'peerjs';

/* ============================================================================
   1. HIGH-CONTRAST GOTHIC ALCHEMICAL PALETTE & CONSTANTS
   - ZERO black text anywhere (#000 / slate-900 / etc.).
   - Every text token is light ivory, silver, or luminous accent on dark surfaces.
   - All buttons use deep jewel-tone gradients paired with bright ivory text.
   ============================================================================ */
const C = {
  bg: '#0d0a10',
  surface: '#16121b',
  panel: '#1e1826',
  control: '#271f31',
  border: '#4d3e5e',
  borderGold: '#c9a145',
  text: '#f6eedb',
  textSub: '#ddd3c0',
  textMuted: '#c4b9a6',
  gold: '#f8d36f',
  mint: '#7ef2be',
  coral: '#ff7d87',
  sky: '#8ce0ff',
  lavender: '#dfbeff',
  ivory: '#fff9ee',
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SESSION_KEY = 'bt_hc_session';
const SETTINGS_KEY = 'bt_hc_settings';
const CUSTOM_ROLES_KEY = 'bt_hc_custom_roles';
const NOTES_PREFIX = 'bt_hc_notes_';
const SUSPECTS_PREFIX = 'bt_hc_suspects_';

// Dedicated PeerJS namespace + redundant public STUN servers for reliable WebRTC
const PEER_PREFIX = 'bt-sanctuary-v2-';
const PEER_ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};
const MAX_HOST_ID_RETRIES = 3;
const MAX_HOST_NET_RETRIES = 4;
const MAX_JOIN_RETRIES = 3;
const JOIN_TIMEOUT_MS = 8500;
const HEARTBEAT_MS = 10000;

function describePeerError(err) {
  const type = err?.type || '';
  switch (type) {
    case 'unavailable-id':
      return 'That room code was already in use on the matchmaking server.';
    case 'peer-unavailable':
      return 'Room not found. Verify the Host still has this room open and the 5-letter code matches.';
    case 'network':
      return 'Lost connection to the matchmaking server. Check Wi-Fi and tap Reconnect.';
    case 'server-error':
      return 'Public PeerJS matchmaking server is temporarily busy. Retrying...';
    case 'socket-error':
    case 'socket-closed':
      return 'Matchmaking connection dropped (often from phone sleep or switching apps).';
    case 'webrtc':
      return 'Direct WebRTC link was blocked. Turn off VPN / iCloud Private Relay or switch off Guest Wi-Fi.';
    case 'ssl-unavailable':
      return 'A secure HTTPS link is required for multiplayer.';
    case 'browser-incompatible':
      return 'This browser does not support WebRTC multiplayer.';
    case 'invalid-id':
    case 'invalid-key':
      return 'Invalid room identifier. Please create or re-enter the room code.';
    default:
      return err?.message
        ? `Connection issue: ${err.message}`
        : `Connection error (${type || 'unknown'}).`;
  }
}

const DEFAULT_DECK_COUNTS = {
  chemA: 10,
  chemB: 10,
  chemC: 10,
  stabilizer: 5,
  checkOther: 3,
  removePlague: 2,
  quarantineBlock: 1,
  checkSelf: 1,
  pbDoubleInfect: 3,
  pbForceQuarantine: 1,
  pbForceChallenge: 1,
  pbSelfInfect: 3,
  pbRepeatInfect: 2,
  pbBlockCheckRemove: 1,
  pbGuessRole: 2,
};

const DEFAULT_SETTINGS = {
  cureSequenceReward: 5,
  cureTarget: 100,
  startingPlagueLevel: 0,
  plagueDeathThreshold: 3,
  cureLabyrinthTurns: 20,
  cureLabyrinthReward: 13,
  suppressionTurns: 20,
  suppressionBlocksPB: true,
  idChallengeCards: 5,
  idChallengeTurns: 0,
  idRevealMode: 'half',
  fallenAidReward: 10,
  fallenAidImmuneNext: true,
  disallowRepeatChallenge: true,
  pbDoomDays: 5,
  singlePbQuarantineRule: true,
  singlePbQuarantineCount: 3,
  quarantineNoRepeat: true,
  minPlayers: 4,
  maxPlayers: 12,
  baseMorningTurns: 5,
  turnScaleEnabled: true,
  handSize: 2,
  stabiliserFailRoll: 1,
  skMode: 'task',
  skTaskPace: 'balanced',
  skPlaysPerKill: 4,
  skImmuneToPlague: true,
  pdHealRequiresCheck: true,
  pdImmuneToPlague: true,
  fortifierCanSelf: true,
  fortifierNoRepeat: true,
  jesterRevengeDelay: 1,
  autoScalePB: true,
  pbCount: 1,
  pdCount: 1,
  skCount: 0,
  jesterCount: 0,
  fortifierCount: 0,
  deadCanVote: true,
  revealRoleOnDeath: true,
  nightTimerSeconds: 0,
  botSpeed: 'normal',
  soundEnabled: true,
  enableCL: true,
  enableIC: true,
  enableSC: true,
  enableFA: true,
  deckCounts: { ...DEFAULT_DECK_COUNTS },
};

const BOT_DELAY_MS = { fast: 450, normal: 900, slow: 1550 };

const SIGIL_LIST = [
  'shield', 'skull', 'vial', 'eye', 'dagger', 'crown', 'moon', 'lantern',
  'hourglass', 'scroll', 'sparkles',
];

const ACCENT_COLORS = [
  '#f8d36f', '#7ef2be', '#8ce0ff', '#ff7d87',
  '#dfbeff', '#ffb870', '#9ae6b4', '#c4b5fd',
];

const FACTION_META = {
  village: {
    label: 'Village',
    color: '#7ef2be',
    text: '#e6fff4',
    bg: '#0e5c42',
    bgDeep: '#0e5c42',
    border: '#5ef0b8',
    desc: 'Works together to complete the Cure or execute every Plaguebearer.',
    defaultWin: 'Reach 100% Cure Progress OR execute all Plaguebearers.',
  },
  plaguebearer: {
    label: 'Plaguebearer',
    color: '#ff96a1',
    text: '#fff0f2',
    bg: '#6b101a',
    bgDeep: '#6b101a',
    border: '#ff7d87',
    desc: 'Allies with fellow Plaguebearers to infect and outnumber the Village.',
    defaultWin: 'Reduce Village below Plaguebearer majority before 100% Cure, OR survive the Doom Timer with no Plaguebearer executed.',
  },
  neutral: {
    label: 'Neutral (Solo)',
    color: '#dfbeff',
    text: '#f8f2ff',
    bg: '#522b7d',
    bgDeep: '#522b7d',
    border: '#d3aaff',
    desc: 'Strictly SOLO — works alone, even against other players with the exact same role!',
    defaultWin: 'Complete your personal solo objective alone — no allies, even with the same role.',
  },
};

const BUILTIN_ROLES = {
  Villager: {
    faction: 'village',
    icon: 'lantern',
    accent: '#E6C167',
    basicIdea:
      'You are an ordinary resident trying to keep your wits about you, build the cure, and figure out who at the table is secretly spreading the plague before it is too late. You rely on conversation, card counting, and careful voting rather than secret night powers.',
    whatYouDo:
      'Morning — Play Chemical cards (A → B → C), Stabilisers, and Utility cards (check/remove plague) to push the cure forward. Afternoon — Debate with the table and vote on Quarantine, Cure Challenges, or Execution. Night — You have no secret ability, so you complete the Night Watch decoy check-in while special roles act.',
    desc: 'Ordinary resident relying on deduction, sequencing, and voting.',
    winCondition:
      'Win with the Village by reaching 100% Cure Progress OR executing every Plaguebearer before the Plaguebearers take over or the day timer runs out.',
  },
  'Plague Doctor': {
    faction: 'village',
    icon: 'mask',
    accent: '#4ADE80',
    basicIdea:
      "You are the Village's chief healer and secret investigator. You quietly track who is carrying hidden plague levels, cure people you have already examined, and keep an eye on the Plaguebearers' latest tricks—all while avoiding giving yourself away to a deadly Guess Role card.",
    whatYouDo:
      'Morning & Afternoon — Play cards, vote, and guide discussions carefully without exposing your identity too early. Night — Choose one ability: (1) Check any player’s exact plague level (including yourself), (2) Remove 1 plague level from a player you previously checked, or (3) View the last 2 Plaguebearer card actions played. Passive — You cannot die from the plague (though you can still be executed, killed by a Serial Killer/Jester, or guessed by a Plaguebearer’s Guess Role card).',
    desc: 'Chief healer & investigator. Passive: Immune to plague death.',
    winCondition:
      'Win with the Village by reaching 100% Cure Progress OR executing every Plaguebearer.',
  },
  Fortifier: {
    faction: 'village',
    icon: 'shield',
    accent: '#67E8F9',
    basicIdea:
      "You are the Village's silent shield-bearer. Each night you lock down one player's sanctuary so no one—neither Plaguebearers, Serial Killers, Plague Doctors, nor other roles—can touch them with night abilities until morning.",
    whatYouDo:
      'Morning & Afternoon — Listen closely to figure out who is likely targeted next (such as a suspected Plague Doctor or someone near death), while helping build the cure. Night — Choose 1 living player (including yourself) to fortify for that night. Other players’ night abilities cannot affect that fortified player (infections, kills, checks, removals, blocks, and custom role effects directed at them are blocked). Restriction — You cannot fortify the same player two nights in a row.',
    desc: 'Night protector blocking all abilities targeting your chosen player.',
    winCondition:
      'Win with the Village by reaching 100% Cure Progress OR executing every Plaguebearer.',
  },
  Plaguebearer: {
    faction: 'plaguebearer',
    icon: 'skull',
    accent: '#F87171',
    basicIdea:
      'You are the hidden saboteur working from inside the group to spread sickness, stall the cure, and frame innocent players. You pretend to help during the day while silently tipping the village past the point of no return at night.',
    whatYouDo:
      'Morning & Afternoon — Blend in, misdirect cure progress or utility checks, and push suspicion onto others during votes. Night — Draw 2 Plaguebearer cards, play 1 (e.g., Double Infection, Forced Action, Self Infection, Repeat Infection, Block Checks/Removals, Guess Role) and put the other on the bottom, then assign 1 plague level to a living target (cannot hit the same player two nights in a row unless using Repeat Infection). Even if quarantined, you still play a Plaguebearer card at night (you just cannot hand out a normal plague level).',
    desc: 'Hidden saboteur spreading plague and playing Plaguebearer cards at night.',
    winCondition:
      'Win with the Plaguebearers if the Village cannot reach 100% Cure Progress before Plaguebearers equal or outnumber living non-Plaguebearers, OR if {doomDays} days pass without a Plaguebearer being executed.',
  },
  'Serial Killer': {
    faction: 'neutral',
    icon: 'dagger',
    accent: '#C4B5FD',
    basicIdea:
      'You are a lone wolf hunter who answers to nobody—not the Village, not the Plaguebearers, and not even another Serial Killer. You shrug off the sickness while quietly completing tricky daytime tasks to sharpen your knife and thin out the table on your own schedule.',
    whatYouDo:
      'Morning — Play strategically to complete your secret, app-measured Random Kill-Unlock Task (calibrated to unlock roughly once every 2.5 nights on average, e.g., playing specific Chemical cards, exchanging cards, landing Stabilisers, avoiding passing, etc.). Once completed, a crimson KILL UNLOCKED! alert appears. Afternoon — Vote to keep suspicion off yourself and stay alive. Night — Whenever your kill is unlocked, choose 1 living player to kill (blocked only if protected/fortified). When not unlocked, complete Night Watch. Passive — Completely immune to dying from the plague.',
    desc: 'Solo hunter immune to plague; unlocks kills via random tasks.',
    winCondition:
      'Win strictly alone by being the last player standing (surviving until all other players—including Plaguebearers and any other Neutral roles—are eliminated).',
  },
  Jester: {
    faction: 'neutral',
    icon: 'jester',
    accent: '#FBBF24',
    basicIdea:
      'You are the chaotic trickster who actually wants the table to turn against you. Instead of trying to prove you are innocent, your goal is to look just suspicious enough to get quarantined and voted to execution—then leave one unforgettable parting curse behind.',
    whatYouDo:
      'Morning & Afternoon — Bluff, make slightly questionable plays, drop subtle hints, or act defensive so the group votes to quarantine and execute you (without revealing outright you are the Jester!). Night — No active night power while alive; use Night Watch. Special Punishment — If you are executed on Day X, you immediately win, AND on Night X + 1 (skipping the immediate night right after your execution, then acting on the night after that), you get to pick 1 living player to kill as punishment!',
    desc: 'Solo trickster who wins if executed and triggers delayed vengeance.',
    winCondition:
      'Win strictly alone by getting executed by the village vote (not by plague or night kills).',
  },
};

const PRESETS = {
  familyUpdated: {
    label: 'Family Updated Defaults',
    desc: '+5% seq, 0→3 plague, 20T Labyrinth & Suppression, SK Task Mode',
    patch: { ...DEFAULT_SETTINGS, deckCounts: { ...DEFAULT_DECK_COUNTS } },
  },
  originalPDF: {
    label: 'Original PDF Rules',
    desc: '+15% seq, 1→4 plague, 15T Labyrinth, +20% CL, +15% FA',
    patch: {
      ...DEFAULT_SETTINGS, cureSequenceReward: 15, startingPlagueLevel: 1, plagueDeathThreshold: 4,
      cureLabyrinthTurns: 15, cureLabyrinthReward: 20, fallenAidReward: 15,
      skCount: 0, jesterCount: 0, fortifierCount: 0, deckCounts: { ...DEFAULT_DECK_COUNTS },
    },
  },
  fastChaos: {
    label: 'Fast Chaos',
    desc: '+10% seq, SK (Fast Tasks) + Jester + Fortifier',
    patch: {
      ...DEFAULT_SETTINGS, cureSequenceReward: 10, baseMorningTurns: 3, skCount: 1, skTaskPace: 'fast',
      jesterCount: 1, fortifierCount: 1, singlePbQuarantineRule: false, pbDoomDays: 4,
      deckCounts: { ...DEFAULT_DECK_COUNTS, pbDoubleInfect: 4, pbGuessRole: 3 },
    },
  },
  hardcoreOutbreak: {
    label: 'Hardcore Outbreak',
    desc: '+4% seq, 1→3 plague, 4 Doom Days, Hard SK Tasks',
    patch: {
      ...DEFAULT_SETTINGS, cureSequenceReward: 4, startingPlagueLevel: 1, plagueDeathThreshold: 3,
      pbDoomDays: 4, cureLabyrinthReward: 10, skTaskPace: 'hard',
      deckCounts: { ...DEFAULT_DECK_COUNTS, removePlague: 1, checkOther: 2, pbDoubleInfect: 4 },
    },
  },
};

const MAIN_CARD_DEFS = [
  { key: 'chemA', type: 'A', label: 'Chemical A', desc: 'Starts or restarts the A → B → C sequence.', color: '#7ef2be' },
  { key: 'chemB', type: 'B', label: 'Chemical B', desc: 'Advances the sequence after Chemical A.', color: '#8ce0ff' },
  { key: 'chemC', type: 'C', label: 'Chemical C', desc: 'Completes A → B → C for Cure Progress!', color: '#f8d36f' },
  { key: 'stabilizer', type: 'STAB', label: 'Stabiliser', desc: 'Substitutes B/C. Rolls d6; fails if ≤ setting.', color: '#f8d36f' },
  { key: 'checkOther', type: 'CHECK', label: 'Check Plague', desc: 'Privately reveal a player’s plague level.', color: '#8ce0ff' },
  { key: 'removePlague', type: 'REMOVE', label: 'Remove Plague', desc: 'Cleanse 1 plague level from a living player.', color: '#7ef2be' },
  { key: 'quarantineBlock', type: 'QBLOCK', label: 'Quarantine Block', desc: 'Hold to block Quarantine when targeted.', color: '#dfbeff' },
  { key: 'checkSelf', type: 'SELF', label: 'Self Check', desc: 'Privately inspect your own plague level.', color: '#8ce0ff' },
];

const PB_CARD_DEFS = [
  { key: 'pbDoubleInfect', type: 'PB_DOUBLE', label: 'Double Infection', desc: 'Infect 2 living targets tonight.' },
  { key: 'pbForceQuarantine', type: 'PB_FORCE_Q', label: 'Force Quarantine', desc: 'Forces tomorrow’s Afternoon to Quarantine.' },
  { key: 'pbForceChallenge', type: 'PB_FORCE_CC', label: 'Force Cure Challenge', desc: 'Forces tomorrow’s Afternoon to a Challenge.' },
  { key: 'pbSelfInfect', type: 'PB_SELF', label: 'Self-Infection', desc: 'Add +1 plague to yourself for deception.' },
  { key: 'pbRepeatInfect', type: 'PB_REPEAT', label: 'Repeat Infection', desc: 'Target the same player as last night.' },
  { key: 'pbBlockCheckRemove', type: 'PB_BLOCK', label: 'Block Checks', desc: 'Blocks Morning Check & Remove cards tomorrow.' },
  { key: 'pbGuessRole', type: 'PB_GUESS', label: 'Guess Role', desc: 'Guess a non-Villager role to assassinate them.' },
];

const CARD_MAP = Object.fromEntries([...MAIN_CARD_DEFS, ...PB_CARD_DEFS].map((c) => [c.type, c]));

/* ============================================================================
   2. FULL COMMAND DSL REFERENCE, TEMPLATES, PARSER & SERIALIZER
   ============================================================================ */
const COMMAND_REFERENCE = [
  {
    group: 'Identity & Metadata',
    items: [
      { cmd: 'ROLE "Name"', desc: 'Sets the role display name shown on cards, roster, and reveals.' },
      { cmd: 'FACTION village | plaguebearer | neutral', desc: 'Assigns alignment (Neutral is strictly solo with no allies).' },
      { cmd: 'IDEA "Text"', desc: 'Plain-English Basic Idea shown in the Role Card opening description.' },
      { cmd: 'WIN "Text"', desc: 'Readable Win Condition text shown when a player reveals their role.' },
      { cmd: 'WIN_RULE survive_to_end | survive_alone | executed | village_win | plaguebearer_win | kill_count:<N>', desc: 'Machine-checked win condition rule evaluated by the Host engine.' },
      { cmd: 'IMMUNE plague | kill | quarantine | check | block', desc: 'Grants immunity to a threat type (you can add multiple IMMUNE lines).' },
      { cmd: 'PASSIVE "Text"', desc: 'Adds a readable passive trait line on the Role Card.' },
      { cmd: 'MAX_COUNT <N>', desc: 'Maximum copies suggested for the roster.' },
    ],
  },
  {
    group: 'Ability Definition & Constraints',
    items: [
      { cmd: 'ABILITY "Name"', desc: 'Starts a new ability block (all following lines belong to it).' },
      { cmd: 'PHASE night | morning | afternoon | passive', desc: 'When this ability can be triggered (Night runs simultaneously).' },
      { cmd: 'TARGET living | other | self | any | dead | quarantined | none', desc: 'Allowed target pool shown in the target selector.' },
      { cmd: 'COUNT <N>', desc: 'Number of targets selected per use.' },
      { cmd: 'LIMIT uses:<N> | cooldown:<N> | per_game:<N> | per_night:<N>', desc: 'Usage limit or cooldown enforced automatically by the Host.' },
      { cmd: 'NO_REPEAT', desc: 'Prevents targeting the same player two nights in a row.' },
      { cmd: 'REQUIRE plague_checked | plague_at_least:<N> | day_at_least:<N> | cards_played:<N> | random_task:<easy|normal|hard> | role_alive:<role> | after_executed_delay:<N>', desc: 'Prerequisite condition checked before allowing activation.' },
    ],
  },
  {
    group: 'Effects (Executable by Engine)',
    items: [
      { cmd: 'EFFECT kill', desc: 'Eliminates the target (respects protect_all, protect_kill, & IMMUNE kill).' },
      { cmd: 'EFFECT add_plague:<N>', desc: 'Adds N plague levels to target (default 1).' },
      { cmd: 'EFFECT remove_plague:<N>', desc: 'Removes N plague levels from target (default 1).' },
      { cmd: 'EFFECT check_plague', desc: 'Privately reports target’s exact plague level.' },
      { cmd: 'EFFECT check_role', desc: 'Privately reports target’s exact role name.' },
      { cmd: 'EFFECT check_faction', desc: 'Privately reports target’s faction (Village / PB / Neutral).' },
      { cmd: 'EFFECT protect_all', desc: 'Blocks ALL incoming night abilities on target tonight.' },
      { cmd: 'EFFECT protect_plague', desc: 'Blocks plague gain on target tonight.' },
      { cmd: 'EFFECT protect_kill', desc: 'Blocks kill effects on target tonight.' },
      { cmd: 'EFFECT block_action', desc: 'Prevents the target’s night ability from resolving tonight.' },
      { cmd: 'EFFECT cure_progress:<+N|-N>', desc: 'Adjusts global Cure Progress directly.' },
      { cmd: 'EFFECT view_last_pb_cards:<N>', desc: 'Privately shows the last N Plaguebearer cards played.' },
      { cmd: 'EFFECT reveal_plague_public', desc: 'Announces target’s plague level in the Dawn Report.' },
      { cmd: 'EFFECT force_vote:<quarantine|challenge>', desc: 'Forces the next Afternoon vote category.' },
      { cmd: 'EFFECT guess_kill:<role>', desc: 'Kills target only if their exact role matches.' },
      { cmd: 'EFFECT swap_plague', desc: 'Swaps plague levels between actor and target.' },
      { cmd: 'EFFECT note:"Message"', desc: 'Sends a custom private message in morning feedback.' },
    ],
  },
  {
    group: 'Triggers & Conditionals',
    items: [
      { cmd: 'ON_TRIGGER night_resolve | on_death | on_executed | on_morning_card | on_targeted', desc: 'Event hook metadata for the ability.' },
      { cmd: 'IF_ALIGN village | plaguebearer | neutral', desc: 'Only runs this ability’s effects if the target matches that alignment.' },
    ],
  },
];

const DSL_TEMPLATES = [
  {
    name: 'Vigilante',
    faction: 'village',
    icon: 'dagger',
    script: `ROLE "Vigilante"
FACTION village
IDEA "A sworn defender who can take one decisive shot at night if you suspect a Plaguebearer."
WIN "Win with the Village by reaching 100% Cure Progress OR executing all Plaguebearers."
WIN_RULE village_win
MAX_COUNT 1
ABILITY "Silver Shot"
PHASE night
TARGET other
LIMIT uses:1
REQUIRE day_at_least:2
EFFECT kill
EFFECT note:"You fired your silver shot into the dark."`,
  },
  {
    name: 'Oracle',
    faction: 'village',
    icon: 'eye',
    script: `ROLE "Oracle"
FACTION village
IDEA "A seer who peers into a player's true allegiance once per night."
WIN "Win with the Village by reaching 100% Cure Progress OR executing all Plaguebearers."
WIN_RULE village_win
MAX_COUNT 1
ABILITY "Read Aura"
PHASE night
TARGET other
NO_REPEAT
EFFECT check_faction
EFFECT check_plague`,
  },
  {
    name: 'Apothecary',
    faction: 'village',
    icon: 'vial',
    script: `ROLE "Apothecary"
FACTION village
IDEA "An alchemist immune to sickness who brews cures and cleanses allies."
WIN "Win with the Village by reaching 100% Cure Progress OR executing all Plaguebearers."
WIN_RULE village_win
IMMUNE plague
PASSIVE "Immune to plague death."
MAX_COUNT 1
ABILITY "Brew Distillate"
PHASE night
TARGET living
LIMIT cooldown:1
EFFECT remove_plague:1
EFFECT cure_progress:+3`,
  },
  {
    name: 'Bodyguard',
    faction: 'village',
    icon: 'shield',
    script: `ROLE "Bodyguard"
FACTION village
IDEA "A loyal shield who prevents lethal attacks on one chosen player each night."
WIN "Win with the Village by reaching 100% Cure Progress OR executing all Plaguebearers."
WIN_RULE village_win
MAX_COUNT 1
ABILITY "Intercept Blow"
PHASE night
TARGET other
NO_REPEAT
EFFECT protect_kill
EFFECT protect_plague`,
  },
  {
    name: 'Saboteur',
    faction: 'plaguebearer',
    icon: 'biohazard',
    script: `ROLE "Saboteur"
FACTION plaguebearer
IDEA "A covert agent who drags cure progress backward while infecting targets."
WIN "Win with the Plaguebearers by stalling the cure or outnumbering the Village."
WIN_RULE plaguebearer_win
MAX_COUNT 1
ABILITY "Taint Batch"
PHASE night
TARGET other
LIMIT cooldown:1
EFFECT cure_progress:-4
EFFECT add_plague:1`,
  },
  {
    name: 'Soulbinder',
    faction: 'neutral',
    icon: 'skull',
    script: `ROLE "Soulbinder"
FACTION neutral
IDEA "A lone reaper who works strictly alone to eliminate every rival."
WIN "Win strictly alone as the last living player standing."
WIN_RULE survive_alone
IMMUNE plague
PASSIVE "Immune to plague death."
MAX_COUNT 1
ABILITY "Sever Soul"
PHASE night
TARGET other
LIMIT cooldown:1
REQUIRE day_at_least:2
EFFECT kill
EFFECT note:"A soul was bound in shadow."`,
  },
];

/* ============================================================================
   3. GENERAL UTILITY & RULE HELPERS
   ============================================================================ */
function stripQuotes(s = '') {
  return String(s).trim().replace(/^"(.*)"$/, '$1');
}

function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function genCode(len = 5) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

function slugify(str = '') {
  return String(str).toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'custom_role';
}

function normalizeFaction(raw = '') {
  const s = String(raw).toLowerCase().trim();
  if (s.includes('plague') || s === 'pb' || s === 'evil') return 'plaguebearer';
  if (s.includes('neutral') || s === 'solo') return 'neutral';
  return 'village';
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
}

function parseRoleDSL(script = '') {
  const role = {
    name: 'Custom Role',
    faction: 'village',
    basicIdea: '',
    winCondition: '',
    winRule: 'village_win',
    immunes: [],
    passives: [],
    maxCount: 1,
    abilities: [],
    errors: [],
  };
  let curAb = null;
  const lines = String(script).split('\n');
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const sp = line.match(/^([A-Z_]+)\s*(.*)$/i);
    if (!sp) {
      role.errors.push(`Line ${idx + 1}: Invalid syntax.`);
      return;
    }
    const kw = sp[1].toUpperCase();
    const rest = sp[2].trim();
    if (kw === 'ROLE') role.name = stripQuotes(rest) || 'Custom Role';
    else if (kw === 'FACTION') role.faction = normalizeFaction(rest);
    else if (kw === 'IDEA') role.basicIdea = stripQuotes(rest);
    else if (kw === 'WIN') role.winCondition = stripQuotes(rest);
    else if (kw === 'WIN_RULE') role.winRule = rest.toLowerCase();
    else if (kw === 'IMMUNE') role.immunes.push(rest.toLowerCase());
    else if (kw === 'PASSIVE') role.passives.push(stripQuotes(rest));
    else if (kw === 'MAX_COUNT') role.maxCount = Math.max(1, parseInt(rest, 10) || 1);
    else if (kw === 'ABILITY') {
      curAb = {
        id: `ab_${idx}`,
        name: stripQuotes(rest) || 'Ability',
        phase: 'night',
        target: 'living',
        count: 1,
        limits: [],
        noRepeat: false,
        requires: [],
        effects: [],
        trigger: 'night_resolve',
        ifAlign: null,
      };
      role.abilities.push(curAb);
    } else if (!curAb) {
      role.errors.push(`Line ${idx + 1}: "${kw}" must appear after ABILITY.`);
    } else if (kw === 'PHASE') curAb.phase = rest.toLowerCase();
    else if (kw === 'TARGET') curAb.target = rest.toLowerCase();
    else if (kw === 'COUNT') curAb.count = Math.max(1, parseInt(rest, 10) || 1);
    else if (kw === 'LIMIT') curAb.limits.push(rest.toLowerCase());
    else if (kw === 'NO_REPEAT') curAb.noRepeat = true;
    else if (kw === 'REQUIRE') curAb.requires.push(rest.toLowerCase());
    else if (kw === 'EFFECT') curAb.effects.push(rest);
    else if (kw === 'ON_TRIGGER') curAb.trigger = rest.toLowerCase();
    else if (kw === 'IF_ALIGN') curAb.ifAlign = normalizeFaction(rest);
    else role.errors.push(`Line ${idx + 1}: Unknown command "${kw}".`);
  });
  return role;
}

function serializeRoleToDSL(cr) {
  const out = [];
  out.push(`ROLE "${cr.name || 'Custom Role'}"`);
  out.push(`FACTION ${normalizeFaction(cr.faction)}`);
  if (cr.basicIdea || cr.lore) out.push(`IDEA "${cr.basicIdea || cr.lore}"`);
  if (cr.winCondition) out.push(`WIN "${cr.winCondition}"`);
  if (cr.winRule) out.push(`WIN_RULE ${cr.winRule}`);
  (cr.immunes || []).forEach((im) => out.push(`IMMUNE ${im}`));
  (cr.passives || []).forEach((p) => out.push(`PASSIVE "${typeof p === 'string' ? p : p.name}"`));
  out.push(`MAX_COUNT ${cr.maxCount || 1}`);
  (cr.abilities || []).forEach((ab) => {
    out.push(`ABILITY "${ab.name || 'Ability'}"`);
    if (ab.phase) out.push(`PHASE ${ab.phase}`);
    if (ab.target) out.push(`TARGET ${ab.target}`);
    if (ab.count && ab.count > 1) out.push(`COUNT ${ab.count}`);
    (ab.limits || []).forEach((l) => out.push(`LIMIT ${l}`));
    if (ab.noRepeat) out.push('NO_REPEAT');
    (ab.requires || []).forEach((r) => out.push(`REQUIRE ${r}`));
    if (ab.trigger) out.push(`ON_TRIGGER ${ab.trigger}`);
    if (ab.ifAlign) out.push(`IF_ALIGN ${ab.ifAlign}`);
    (ab.effects || []).forEach((e) => out.push(`EFFECT ${e}`));
  });
  return out.join('\n');
}

function getMorningTurns(settings, playerCount) {
  const base = Number(settings.baseMorningTurns) || 5;
  if (!settings.turnScaleEnabled) return Math.max(1, base);
  const penalty = Math.floor(Math.max(0, playerCount - 4) / 2);
  return Math.max(1, base - penalty);
}

function getEffectivePB(settings, playerCount) {
  if (!settings.autoScalePB) return Math.max(0, Number(settings.pbCount) || 0);
  if (playerCount <= 6) return 1;
  if (playerCount <= 9) return 2;
  return 3;
}

function getRequiredQuarantines(settings, pbInitialCount) {
  if (settings.singlePbQuarantineRule && pbInitialCount === 1) {
    return Math.max(1, Number(settings.singlePbQuarantineCount) || 3);
  }
  return 1;
}

function getCustomRoleDef(eng, roleName) {
  if (!eng || !Array.isArray(eng.customRoles)) return null;
  return eng.customRoles.find((r) => r.name === roleName) || null;
}

function getRoleFaction(eng, roleName) {
  if (BUILTIN_ROLES[roleName]) return BUILTIN_ROLES[roleName].faction;
  const cr = getCustomRoleDef(eng, roleName);
  if (!cr) return 'village';
  const parsed = cr.dslScript ? parseRoleDSL(cr.dslScript) : cr;
  return normalizeFaction(parsed.faction || cr.faction);
}

function getRoleDetails(eng, roleName, settings) {
  if (BUILTIN_ROLES[roleName]) {
    const b = BUILTIN_ROLES[roleName];
    return {
      name: roleName,
      faction: b.faction,
      icon: b.icon,
      accent: b.accent,
      basicIdea: b.basicIdea,
      whatYouDo: b.whatYouDo,
      winCondition: b.winCondition.replace('{doomDays}', settings.pbDoomDays),
      passives: [],
      immunes: [],
    };
  }
  const cr = getCustomRoleDef(eng, roleName);
  if (cr) {
    const p = cr.dslScript ? parseRoleDSL(cr.dslScript) : cr;
    const f = normalizeFaction(p.faction || cr.faction);
    return {
      name: cr.name,
      faction: f,
      icon: cr.icon || 'sparkles',
      accent: cr.color || FACTION_META[f].color,
      basicIdea: p.basicIdea || cr.lore || 'Custom role created for this sanctuary.',
      whatYouDo: (p.abilities || []).length
        ? p.abilities.map((a) => `${a.name} (${a.phase}): ${(a.effects || []).join(', ') || 'No effect'}`).join(' | ')
        : 'Use discussion, cards, and votes to pursue your goal.',
      winCondition: p.winCondition || FACTION_META[f].defaultWin,
      passives: p.passives || [],
      immunes: p.immunes || [],
    };
  }
  return {
    name: roleName || 'Villager',
    faction: 'village',
    icon: 'lantern',
    accent: '#E6C167',
    basicIdea: BUILTIN_ROLES.Villager.basicIdea,
    whatYouDo: BUILTIN_ROLES.Villager.whatYouDo,
    winCondition: BUILTIN_ROLES.Villager.winCondition,
    passives: [],
    immunes: [],
  };
}

function hasCustomImmunity(eng, roleName, immuneType) {
  const cr = getCustomRoleDef(eng, roleName);
  if (!cr) return false;
  const parsed = cr.dslScript ? parseRoleDSL(cr.dslScript) : cr;
  return (parsed.immunes || []).some((im) => im.toLowerCase() === immuneType.toLowerCase());
}

function buildDeck(defs, deckCounts) {
  const cards = [];
  defs.forEach((def) => {
    const count = Math.max(0, parseInt(deckCounts?.[def.key] ?? 0, 10) || 0);
    for (let i = 0; i < count; i++) {
      cards.push({ id: uid(def.type.toLowerCase()), type: def.type });
    }
  });
  return shuffle(cards);
}

function drawCard(drawPile, discardPile) {
  if (drawPile.length === 0) {
    if (discardPile.length === 0) return null;
    const recycled = shuffle(discardPile.splice(0, discardPile.length));
    drawPile.push(...recycled);
  }
  return drawPile.pop() || null;
}

function pushLog(eng, text, tone = 'neutral') {
  eng.logs.push({
    id: uid('log'),
    day: eng.day || 0,
    phase: eng.phase || 'lobby',
    text,
    tone,
  });
  if (eng.logs.length > 90) eng.logs = eng.logs.slice(-90);
}

/* ============================================================================
   4. SERIAL KILLER RANDOM TASK GENERATOR (~2.5 NIGHTS AVERAGE)
   ============================================================================ */
function assignSkTask(settings, prevId = null) {
  const pace = settings.skTaskPace || 'balanced';
  const bump = pace === 'fast' ? -1 : pace === 'hard' ? 1 : 0;
  const dc = settings.deckCounts || DEFAULT_DECK_COUNTS;
  const hasStab = (dc.stabilizer || 0) > 0;
  const hasChem = (dc.chemA || 0) + (dc.chemB || 0) + (dc.chemC || 0) > 0;

  const pool = [
    {
      id: 'shadow_alchemist',
      title: 'Shadow Alchemist',
      desc: 'Blend in with a helpful Morning play, then quietly sabotage or discard off-order.',
      items: [
        { key: 'validCharge', label: 'Valid Morning Card Plays', cur: 0, req: Math.max(1, 2 + bump) },
        { key: 'sabotage', label: 'Off-Order Discards (Sabotage)', cur: 0, req: Math.max(1, 1 + (pace === 'hard' ? 1 : 0)) },
      ],
    },
    {
      id: 'quiet_exchange',
      title: 'Quiet Exchange',
      desc: 'Cycle cards from the deck to find your moment while casting a dissenting vote.',
      items: [
        { key: 'swapDeck', label: 'Swaps with the Deck', cur: 0, req: Math.max(1, 2 + bump) },
        { key: 'dissent', label: 'Minority Afternoon Votes', cur: 0, req: 1 },
      ],
    },
    {
      id: 'patient_blade',
      title: 'Patient Blade',
      desc: 'Execute clean daytime plays and swap cards across multiple turns.',
      items: [
        { key: 'validCharge', label: 'Valid Morning Card Plays', cur: 0, req: Math.max(2, 3 + bump) },
        { key: 'swapDeck', label: 'Swaps with the Deck', cur: 0, req: Math.max(1, 1 + (pace === 'hard' ? 1 : 0)) },
      ],
    },
    {
      id: 'double_cross',
      title: 'Double Cross',
      desc: 'Cast off-order cards to disrupt the cure and participate in Afternoon voting.',
      items: [
        { key: 'sabotage', label: 'Off-Order Discards (Sabotage)', cur: 0, req: Math.max(1, 2 + bump) },
        { key: 'vote', label: 'Afternoon Votes Cast', cur: 0, req: 1 },
      ],
    },
  ];

  if (hasStab && hasChem) {
    pool.push({
      id: 'volatile_catalyst',
      title: 'Volatile Catalyst',
      desc: 'Play a Chemical card and either swap with the deck or gamble with a Stabiliser.',
      items: [
        { key: 'chemPlay', label: 'Chemical Cards Played (A/B/C)', cur: 0, req: Math.max(1, 2 + bump) },
        { key: 'swapDeck', label: 'Swaps with the Deck', cur: 0, req: 1 },
      ],
    });
  }

  const candidates = pool.filter((t) => t.id !== prevId);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
  return JSON.parse(JSON.stringify(chosen));
}

function advanceSkTask(eng, sid, eventType, meta = {}) {
  if (!eng.players.find((p) => p.sessionId === sid)?.alive) return;
  if (eng.roles[sid] !== 'Serial Killer') return;
  const s = eng.settings;
  if (eng.skUnlocked[sid]) return;

  if (s.skMode === 'fixed') {
    if (eventType === 'card' && meta.validCharge) {
      eng.skCharge[sid] = (eng.skCharge[sid] || 0) + 1;
      if (eng.skCharge[sid] >= s.skPlaysPerKill) {
        eng.skUnlocked[sid] = true;
        eng.skJustUnlocked[sid] = true;
        eng.nightFeedback[sid] = 'KILL UNLOCKED! Select a living victim during the Night Phase.';
      }
    }
    return;
  }

  const task = eng.skTask[sid];
  if (!task || !Array.isArray(task.items)) return;
  let changed = false;
  task.items.forEach((it) => {
    if (it.cur >= it.req) return;
    if (eventType === 'card') {
      if (it.key === 'validCharge' && meta.validCharge) { it.cur += 1; changed = true; }
      if (it.key === 'sabotage' && meta.sabotage) { it.cur += 1; changed = true; }
      if (it.key === 'chemPlay' && ['A', 'B', 'C'].includes(meta.cardType)) { it.cur += 1; changed = true; }
    } else if (eventType === 'swapDeck' && it.key === 'swapDeck') {
      it.cur += 1; changed = true;
    } else if (eventType === 'vote') {
      if (it.key === 'vote') { it.cur += 1; changed = true; }
      if (it.key === 'dissent' && meta.dissent) { it.cur += 1; changed = true; }
    }
  });

  if (changed && task.items.every((it) => it.cur >= it.req)) {
    eng.skUnlocked[sid] = true;
    eng.skJustUnlocked[sid] = true;
    eng.nightFeedback[sid] = 'KILL UNLOCKED! Choose 1 living target tonight.';
  }
}

/* ============================================================================
   5. WEB AUDIO API SOUND EFFECTS
   ============================================================================ */
function createTone(freq, duration = 0.14, type = 'sine', gainVal = 0.08, endFreq = null) {
  try {
    if (!sfx.enabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = sfx._ctx || (sfx._ctx = new AudioCtx());
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + duration);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio errors on muted/locked mobile browsers.
  }
}

const sfx = {
  enabled: true,
  _ctx: null,
  cardClick() { createTone(520, 0.06, 'triangle', 0.06, 390); },
  seqChime() {
    createTone(523, 0.16, 'sine', 0.08);
    setTimeout(() => createTone(659, 0.2, 'sine', 0.08), 80);
    setTimeout(() => createTone(784, 0.28, 'sine', 0.09), 160);
  },
  failThud() { createTone(140, 0.26, 'sawtooth', 0.08, 65); },
  plagueBell() { createTone(220, 0.45, 'triangle', 0.09, 195); },
  gavel() {
    createTone(180, 0.12, 'square', 0.07, 90);
    setTimeout(() => createTone(150, 0.18, 'square', 0.08, 70), 130);
  },
  yourTurn() {
    createTone(587, 0.12, 'sine', 0.09);
    setTimeout(() => createTone(880, 0.22, 'sine', 0.1), 110);
  },
  killUnlock() {
    createTone(260, 0.2, 'sawtooth', 0.07, 195);
    setTimeout(() => createTone(392, 0.35, 'sawtooth', 0.08, 330), 140);
  },
  winVillage() {
    const chord = [
      { f: 523.25, t: 0, d: 0.24, g: 0.09 },
      { f: 659.25, t: 110, d: 0.24, g: 0.09 },
      { f: 783.99, t: 220, d: 0.26, g: 0.1 },
      { f: 1046.5, t: 350, d: 0.55, g: 0.11 },
      { f: 523.25, t: 350, d: 0.65, g: 0.07 },
      { f: 659.25, t: 350, d: 0.65, g: 0.07 },
      { f: 783.99, t: 350, d: 0.65, g: 0.07 },
    ];
    chord.forEach((n) => setTimeout(() => createTone(n.f, n.d, 'triangle', n.g), n.t));
    setTimeout(() => createTone(1318.5, 0.6, 'sine', 0.06, 1567.98), 520);
  },
  winPlaguebearer() {
    createTone(164.81, 0.9, 'sawtooth', 0.08, 123.47);
    setTimeout(() => createTone(116.54, 1.0, 'triangle', 0.1, 82.41), 160);
    setTimeout(() => createTone(233.08, 0.6, 'sawtooth', 0.06, 174.61), 420);
    setTimeout(() => createTone(73.42, 1.2, 'sawtooth', 0.09, 55.0), 700);
  },
  winSolo() {
    createTone(1320, 0.22, 'sawtooth', 0.06, 310);
    setTimeout(() => createTone(1860, 0.16, 'triangle', 0.05, 520), 60);
    setTimeout(() => createTone(220, 0.85, 'sawtooth', 0.07, 207.65), 250);
    setTimeout(() => createTone(311.13, 0.95, 'triangle', 0.08, 293.66), 310);
    setTimeout(() => createTone(110, 1.1, 'sine', 0.09, 98), 460);
  },
  winJester() {
    const notes = [
      { f: 523.25, t: 0, d: 0.11, ty: 'triangle' },
      { f: 659.25, t: 100, d: 0.11, ty: 'triangle' },
      { f: 783.99, t: 200, d: 0.12, ty: 'square' },
      { f: 698.46, t: 320, d: 0.11, ty: 'triangle' },
      { f: 880.0, t: 420, d: 0.13, ty: 'triangle' },
      { f: 1046.5, t: 540, d: 0.2, ty: 'square' },
      { f: 783.99, t: 740, d: 0.1, ty: 'triangle' },
      { f: 1174.66, t: 840, d: 0.42, ty: 'triangle' },
    ];
    notes.forEach((n) => setTimeout(() => createTone(n.f, n.d, n.ty, n.ty === 'square' ? 0.045 : 0.085), n.t));
  },
  winDraw() {
    createTone(196, 0.9, 'triangle', 0.07, 130.81);
    setTimeout(() => createTone(146.83, 1.1, 'sine', 0.08, 98), 320);
  },
};

/* ============================================================================
   6. HANDCRAFTED INLINE SVG ARTWORK & REUSABLE UI CONTROLS
   ============================================================================ */
function CornerFiligree({ pos = 'tl' }) {
  const rot = { tl: 'rotate(0)', tr: 'rotate(90)', br: 'rotate(180)', bl: 'rotate(270)' }[pos];
  const anchor = { tl: 'top-1.5 left-1.5', tr: 'top-1.5 right-1.5', br: 'bottom-1.5 right-1.5', bl: 'bottom-1.5 left-1.5' }[pos];
  return (
    <svg className={`absolute ${anchor} w-6 h-6 pointer-events-none opacity-65`} viewBox="0 0 24 24" fill="none" style={{ transform: rot }}>
      <path d="M2 14V4a2 2 0 012-2h10" stroke="#c9a145" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6 10V6h4" stroke="#f8d36f" strokeWidth="1" strokeLinecap="round" opacity="0.8" />
      <circle cx="4" cy="4" r="1.4" fill="#f8d36f" />
    </svg>
  );
}

function GameEmblem({ className = 'w-20 h-20' }) {
  return (
    <svg className={className} viewBox="0 0 120 120" fill="none">
      <circle cx="60" cy="60" r="54" fill="#16121b" stroke="#c9a145" strokeWidth="2.5" />
      <circle cx="60" cy="60" r="46" fill="none" stroke="#4d3e5e" strokeWidth="1.5" strokeDasharray="4 4" />
      <path d="M60 12L66 20L60 28L54 20Z" fill="#f8d36f" opacity="0.9" />
      <path d="M48 34H72M52 34V48L33 84C31 88 34 94 39 94H81C86 94 89 88 87 84L68 48V34" fill="#1e1826" stroke="#f8d36f" strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M42 73H78L84 86C85 88 83 91 80 91H40C37 91 35 88 36 86L42 73Z" fill="#0e5c42" stroke="#7ef2be" strokeWidth="1.5" />
      <circle cx="53" cy="64" r="4" fill="#f6eedb" />
      <circle cx="67" cy="64" r="4" fill="#f6eedb" />
      <circle cx="53" cy="64" r="1.6" fill="#911c28" />
      <circle cx="67" cy="64" r="1.6" fill="#911c28" />
      <path d="M60 76L63 82L60 88L57 82Z" fill="#ff7d87" />
    </svg>
  );
}

function SigilIcon({ name = 'sparkles', className = 'w-5 h-5' }) {
  switch (name) {
    case 'shield':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M12 8v8M9 12h6" /></svg>;
    case 'skull':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><path d="M8 20v2h8v-2M12.5 17l-.5-1-.5 1h1zM16 20a2 2 0 001.56-3.25 8 8 0 10-11.12 0A2 2 0 008 20" /></svg>;
    case 'vial':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 2v7.31L4.6 19.3A2 2 0 006.35 22h11.3a2 2 0 001.75-2.7L14 9.31V2M8.5 2h7M7 16h10" /></svg>;
    case 'eye':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>;
    case 'dagger':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2" /></svg>;
    case 'crown':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14" /></svg>;
    case 'moon':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" /></svg>;
    case 'lantern':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2h6M10 6h4l2 10H8l2-10zM8 20h8M12 10v3" /></svg>;
    case 'table':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18" /></svg>;
    case 'hand':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="12" height="16" rx="2" /><path d="M8 2h10a2 2 0 012 2v12" /></svg>;
    case 'note':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>;
    case 'copy':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>;
    case 'biohazard':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="2.5" /><path d="M12 9.5A4.5 4.5 0 017.5 5M12 9.5A4.5 4.5 0 0016.5 5M9.8 13.3A4.5 4.5 0 014.5 16M14.2 13.3A4.5 4.5 0 0019.5 16" /></svg>;
    case 'gear':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 010 4h-.09c-.66 0-1.25.4-1.51 1z" /></svg>;
    case 'jester':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18h16l-2-8-4 4-2-9-2 9-4-4-2 8z" /><circle cx="12" cy="3" r="1.5" /><circle cx="4" cy="8" r="1.5" /><circle cx="20" cy="8" r="1.5" /></svg>;
    case 'mask':
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10c0-4 3.5-6 8-6s8 2 8 6c0 3-2 5-4 6l-4 5-4-5c-2-1-4-3-4-6z" /><circle cx="9" cy="10" r="1.5" /><circle cx="15" cy="10" r="1.5" /></svg>;
    default:
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5z" /></svg>;
  }
}

function RoleArtwork({ roleName, icon = 'sparkles', color = '#f8d36f', size = 'w-16 h-16' }) {
  const mappedIcon = BUILTIN_ROLES[roleName]?.icon || icon;
  return (
    <div
      className={`${size} rounded-2xl flex items-center justify-center border-2 shadow-lg`}
      style={{ backgroundColor: '#16121b', borderColor: color, color }}
    >
      <SigilIcon name={mappedIcon} className="w-2/3 h-2/3" />
    </div>
  );
}

function CardArtwork({ type }) {
  const palette = {
    A: { bg: '#0e3c2d', border: '#7ef2be', glyph: 'A', label: '#e9fff5' },
    B: { bg: '#0e334a', border: '#8ce0ff', glyph: 'B', label: '#e9f9ff' },
    C: { bg: '#4f3309', border: '#f8d36f', glyph: 'C', label: '#fff7e0' },
    STAB: { bg: '#472a0b', border: '#ffb870', glyph: '⚗', label: '#fff3e2' },
    CHECK: { bg: '#10344d', border: '#8ce0ff', glyph: '◉', label: '#eafaff' },
    REMOVE: { bg: '#0e4733', border: '#7ef2be', glyph: '✚', label: '#e9fff5' },
    QBLOCK: { bg: '#381e59', border: '#dfbeff', glyph: '⛨', label: '#f8f2ff' },
    SELF: { bg: '#152e4f', border: '#8ce0ff', glyph: '◈', label: '#eafaff' },
  }[type] || { bg: '#4f1018', border: '#ff7d87', glyph: '☣', label: '#fff0f2' };

  return (
    <div
      className="w-full h-16 rounded-xl border flex flex-col items-center justify-center relative"
      style={{ backgroundColor: palette.bg, borderColor: palette.border }}
    >
      <span className="font-display text-2xl font-black leading-none" style={{ color: palette.label }}>
        {palette.glyph}
      </span>
      <span className="text-[9px] uppercase tracking-widest font-bold mt-0.5" style={{ color: palette.border }}>
        {['A', 'B', 'C'].includes(type) ? 'Chemical' : type === 'STAB' ? 'Catalyst' : type.startsWith('PB_') ? 'Plague' : 'Utility'}
      </span>
    </div>
  );
}

function Stepper({ label, value, min = 0, max = 99, suffix = '', hint = '', onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-[#4d3e5e]/60">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[#f6eedb]">{label}</div>
        {hint && <div className="text-[10px] text-[#c4b9a6]">{hint}</div>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, Number(value) - 1))}
          disabled={Number(value) <= min}
          className="w-8 h-8 rounded-lg bg-[#271f31] border border-[#8e7e9e] text-[#f6eedb] font-black text-sm flex items-center justify-center"
        >
          −
        </button>
        <span className="w-12 text-center font-mono text-xs font-bold text-[#f8d36f]">
          {value}{suffix}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, Number(value) + 1))}
          disabled={Number(value) >= max}
          className="w-8 h-8 rounded-lg bg-[#271f31] border border-[#8e7e9e] text-[#f6eedb] font-black text-sm flex items-center justify-center"
        >
          +
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, checked, hint = '', onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-[#4d3e5e]/60">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[#f6eedb]">{label}</div>
        {hint && <div className="text-[10px] text-[#c4b9a6]">{hint}</div>}
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className="w-12 h-7 rounded-full border-2 p-0.5 transition flex items-center shrink-0"
        style={{
          backgroundColor: checked ? '#0e5c42' : '#271f31',
          borderColor: checked ? '#7ef2be' : '#6b5f75',
          justifyContent: checked ? 'flex-end' : 'flex-start',
        }}
      >
        <span className="w-5 h-5 rounded-full bg-[#fff9ee]" />
      </button>
    </div>
  );
}

function GlobalStyles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;900&family=Crimson+Pro:ital,wght@0,400;0,600;1,400&family=Inter:wght@400;500;600;700;800;900&display=swap');
      body { font-family: 'Inter', system-ui, sans-serif; background-color: #0d0a10; color: #f6eedb; margin: 0; }
      input, select, textarea { background-color: #17121c; color: #f8f1e0; border-color: #8e7e9e; }
      select option { background-color: #1a1420; color: #f8f1e0; }
      ::placeholder { color: #bfb3a0; opacity: 1; }
      button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid #f8d36f; outline-offset: 2px; }
      .font-display { font-family: 'Cinzel', Georgia, serif; }
      .font-lore { font-family: 'Crimson Pro', Georgia, serif; }
      .bt-bg {
        background:
          radial-gradient(circle at 50% -10%, rgba(201,161,69,0.12), transparent 52%),
          radial-gradient(circle at 85% 82%, rgba(145,28,40,0.11), transparent 46%),
          linear-gradient(180deg, #0d0a10 0%, #16121b 100%);
      }
      .bt-panel {
        background: linear-gradient(180deg, #1e1826, #16121b);
        border: 1px solid #4d3e5e;
        box-shadow: 0 12px 28px rgba(13,10,16,0.6);
      }
      .bt-card {
        background-color: #16121b;
        border: 1px solid #4d3e5e;
      }
      .bt-input {
        background-color: #121722;
        color: #f8f1e0;
        border: 1px solid #8e7e9e;
      }
      .btn-gold {
        background: linear-gradient(180deg, #8a560f, #6d4107);
        border: 1.5px solid #f5cb62;
        color: #fff8e6;
      }
      .btn-emerald {
        background: linear-gradient(180deg, #0e5c42, #09402e);
        border: 1.5px solid #5ef0b8;
        color: #f2fff9;
      }
      .btn-crimson {
        background: linear-gradient(180deg, #911c28, #6b101a);
        border: 1.5px solid #ff7d87;
        color: #fff4f5;
      }
      .btn-sapphire, .btn-info {
        background: linear-gradient(180deg, #144d6b, #0e374d);
        border: 1.5px solid #7bd8ff;
        color: #f2fbff;
      }
      .btn-violet {
        background: linear-gradient(180deg, #522b7d, #3c1d5e);
        border: 1.5px solid #d3aaff;
        color: #f8f2ff;
      }
      .btn-ghost {
        background-color: #271f31;
        border: 1px solid #8e7e9e;
        color: #f6eedb;
      }
      button:disabled {
        background: #2b2530 !important;
        color: #c4b9a6 !important;
        border: 1.5px dashed #6b5f75 !important;
        cursor: not-allowed;
      }
      @keyframes btPulseRed {
        0%,100% { box-shadow: 0 0 12px rgba(255,59,77,0.45); }
        50% { box-shadow: 0 0 26px rgba(255,59,77,0.88); }
      }
      .bt-pulse-red { animation: btPulseRed 1.4s ease-in-out infinite; }
      @keyframes btSceneFade {
        from { opacity: 0; transform: scale(0.95) translateY(10px); }
        to { opacity: 1; transform: scale(1) translateY(0); }
      }
      @keyframes btRaySpin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      @keyframes btFloatUp {
        0% { transform: translateY(20px) scale(0.8); opacity: 0; }
        20% { opacity: 0.95; }
        85% { opacity: 0.85; }
        100% { transform: translateY(-220px) scale(1.15); opacity: 0; }
      }
      @keyframes btConfettiFall {
        0% { transform: translateY(-40px) rotate(0deg); opacity: 0; }
        12% { opacity: 1; }
        90% { opacity: 0.95; }
        100% { transform: translateY(340px) rotate(540deg); opacity: 0; }
      }
      @keyframes btEclipsePulse {
        0%,100% { transform: scale(1); filter: drop-shadow(0 0 14px rgba(255,77,94,0.65)); }
        50% { transform: scale(1.07); filter: drop-shadow(0 0 32px rgba(255,77,94,0.95)); }
      }
      @keyframes btSlashSweep {
        0% { transform: translateX(-140%) rotate(-24deg); opacity: 0; }
        30% { opacity: 0.95; }
        65% { opacity: 0.85; }
        100% { transform: translateX(180%) rotate(-24deg); opacity: 0; }
      }
      @keyframes btJesterBounce {
        0%,100% { transform: translateY(0) rotate(-3deg); }
        50% { transform: translateY(-10px) rotate(3deg); }
      }
      .bt-scene-in { animation: btSceneFade 0.5s cubic-bezier(0.22,1,0.36,1) both; }
      .bt-ray-spin { animation: btRaySpin 26s linear infinite; }
      .bt-eclipse { animation: btEclipsePulse 2.8s ease-in-out infinite; }
      .bt-jester-bob { animation: btJesterBounce 1.7s ease-in-out infinite; }
    `}</style>
  );
}

/* ============================================================================
   6B. UNIQUE FACTION & JESTER VICTORY SCENES
   ============================================================================ */
const VICTORY_PARTICLES = Array.from({ length: 22 }, (_, i) => ({
  id: i,
  left: ((i * 37) % 92) + 4,
  delay: (i % 10) * 0.28,
  duration: 3.1 + (i % 5) * 0.55,
  size: 6 + (i % 4) * 3,
}));

const VICTORY_THEMES = {
  village: {
    badge: 'Village Victory',
    heading: 'SANCTUARY RESTORED',
    bg: 'linear-gradient(180deg, #0b3327 0%, #104535 45%, #16121b 100%)',
    border: '#7ef2be',
    badgeBg: '#0e5c42',
    badgeText: '#e6fff4',
    titleColor: '#fff9ee',
    accent: '#7ef2be',
    subColor: '#d9ffea',
    btnClass: 'btn-emerald',
    particles: ['#7ef2be', '#f8d36f', '#e6fff4', '#8ce0ff'],
  },
  plaguebearer: {
    badge: 'Plaguebearer Victory',
    heading: 'THE PLAGUE REIGNS',
    bg: 'linear-gradient(180deg, #420810 0%, #630f1a 46%, #16121b 100%)',
    border: '#ff7d87',
    badgeBg: '#6b101a',
    badgeText: '#ffe4e8',
    titleColor: '#fff0f2',
    accent: '#ff96a1',
    subColor: '#ffd4d9',
    btnClass: 'btn-crimson',
    particles: ['#ff7d87', '#ffb870', '#dfbeff', '#ff5463'],
  },
  neutral_solo: {
    badge: 'Solo Neutral Victory',
    heading: 'THE BLADE CLAIMS ALL',
    bg: 'linear-gradient(180deg, #1d1030 0%, #34164f 50%, #240914 100%)',
    border: '#d3aaff',
    badgeBg: '#522b7d',
    badgeText: '#f8f2ff',
    titleColor: '#f8f2ff',
    accent: '#dfbeff',
    subColor: '#ffcbd4',
    btnClass: 'btn-violet',
    particles: ['#dfbeff', '#ff7d87', '#8ce0ff', '#f8d36f'],
  },
  jester: {
    badge: 'Jester Victory!',
    heading: "THE JESTER'S LAST LAUGH",
    bg: 'linear-gradient(180deg, #3c185e 0%, #66246d 45%, #4a2a0b 100%)',
    border: '#f8d36f',
    badgeBg: '#8a560f',
    badgeText: '#fff8e6',
    titleColor: '#fff8e6',
    accent: '#f8d36f',
    subColor: '#ffefbe',
    btnClass: 'btn-gold',
    particles: ['#f8d36f', '#7ef2be', '#ff7d87', '#8ce0ff', '#dfbeff'],
  },
  draw: {
    badge: 'Mutual Doom',
    heading: 'SILENCE AT THRESHOLD',
    bg: 'linear-gradient(180deg, #211c2b 0%, #16121b 100%)',
    border: '#8e7e9e',
    badgeBg: '#271f31',
    badgeText: '#f6eedb',
    titleColor: '#f6eedb',
    accent: '#c4b9a6',
    subColor: '#ddd3c0',
    btnClass: 'btn-ghost',
    particles: ['#c4b9a6', '#8e7e9e', '#f6eedb'],
  },
};

function VictoryCenterpiece({ type }) {
  if (type === 'village') {
    return (
      <div className="relative w-36 h-36 mx-auto flex items-center justify-center">
        <svg className="absolute inset-0 w-36 h-36 bt-ray-spin opacity-45" viewBox="0 0 120 120" fill="none">
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} d="M60 60 L54 4 L66 4 Z" fill={i % 2 === 0 ? '#f8d36f' : '#7ef2be'} transform={`rotate(${i * 30} 60 60)`} />
          ))}
        </svg>
        <svg className="relative w-24 h-24 drop-shadow-2xl" viewBox="0 0 100 100" fill="none">
          <circle cx="50" cy="50" r="44" fill="#0e3c2d" stroke="#f8d36f" strokeWidth="3" />
          <path d="M38 22H62M42 22V38L26 70C24 75 28 80 33 80H67C72 80 76 75 74 70L58 38V22" fill="#16121b" stroke="#7ef2be" strokeWidth="3" strokeLinejoin="round" />
          <path d="M33 60H67L72 72C73 75 70 78 66 78H34C30 78 27 75 28 72L33 60Z" fill="#7ef2be" />
          <path d="M50 42L53 49L60 50L54 54L56 61L50 57L44 61L46 54L40 50L47 49Z" fill="#fff9ee" />
        </svg>
      </div>
    );
  }
  if (type === 'plaguebearer') {
    return (
      <div className="relative w-36 h-36 mx-auto flex items-center justify-center bt-eclipse">
        <svg className="w-28 h-28" viewBox="0 0 120 120" fill="none">
          <circle cx="60" cy="60" r="48" fill="#420810" stroke="#ff7d87" strokeWidth="3.5" />
          <circle cx="60" cy="60" r="38" fill="#1e060a" stroke="#ffb870" strokeWidth="1.5" strokeDasharray="6 4" />
          <circle cx="60" cy="60" r="10" fill="#ff5463" />
          <path d="M60 44A18 18 0 0041 24A22 22 0 0160 44Z" fill="#ff96a1" />
          <path d="M60 44A18 18 0 0179 24A22 22 0 0060 44Z" fill="#ff96a1" />
          <path d="M46 68A18 18 0 0024 76A22 22 0 0146 68Z" fill="#ff96a1" />
          <path d="M74 68A18 18 0 0196 76A22 22 0 0074 68Z" fill="#ff96a1" />
          <path d="M51 74A18 18 0 0060 95A18 18 0 0069 74A22 22 0 0151 74Z" fill="#ffb870" />
        </svg>
      </div>
    );
  }
  if (type === 'neutral_solo') {
    return (
      <div className="relative w-36 h-36 mx-auto flex items-center justify-center overflow-hidden rounded-full border-2 border-[#d3aaff]" style={{ backgroundColor: '#1a0c26' }}>
        <div
          className="absolute inset-y-0 w-10 pointer-events-none"
          style={{
            background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.65), transparent)',
            animation: 'btSlashSweep 2.4s ease-in-out infinite',
          }}
        />
        <svg className="relative w-24 h-24" viewBox="0 0 100 100" fill="none">
          <path d="M22 78L68 22L78 24L32 80Z" fill="#f8f2ff" stroke="#dfbeff" strokeWidth="2" />
          <path d="M20 62L42 82" stroke="#f8d36f" strokeWidth="5" strokeLinecap="round" />
          <path d="M16 86L28 73" stroke="#ff7d87" strokeWidth="6" strokeLinecap="round" />
          <circle cx="72" cy="30" r="3" fill="#ff7d87" />
          <path d="M76 58C76 64 81 70 81 74C81 77 78.5 79 76 79C73.5 79 71 77 71 74C71 70 76 64 76 58Z" fill="#ff5463" />
        </svg>
      </div>
    );
  }
  if (type === 'jester') {
    return (
      <div className="relative w-36 h-36 mx-auto flex items-center justify-center bt-jester-bob">
        <svg className="w-32 h-32 drop-shadow-2xl" viewBox="0 0 120 120" fill="none">
          <circle cx="60" cy="60" r="50" fill="#3c185e" stroke="#f8d36f" strokeWidth="3.5" strokeDasharray="8 5" />
          <path d="M24 76L96 76L88 46L70 60L60 28L50 60L32 46Z" fill="#f8d36f" stroke="#fff8e6" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="60" cy="24" r="6" fill="#ff7d87" stroke="#fff8e6" strokeWidth="2" />
          <circle cx="28" cy="43" r="5.5" fill="#7ef2be" stroke="#fff8e6" strokeWidth="2" />
          <circle cx="92" cy="43" r="5.5" fill="#8ce0ff" stroke="#fff8e6" strokeWidth="2" />
          <path d="M34 86Q60 104 86 86" stroke="#ff7d87" strokeWidth="4" strokeLinecap="round" />
          <circle cx="46" cy="84" r="2.8" fill="#fff8e6" />
          <circle cx="74" cy="84" r="2.8" fill="#fff8e6" />
        </svg>
      </div>
    );
  }
  return (
    <div className="w-32 h-32 mx-auto flex items-center justify-center">
      <svg className="w-24 h-24" viewBox="0 0 100 100" fill="none">
        <path d="M28 18H72M28 82H72M34 18V32L50 50L34 68V82M66 18V32L50 50L66 68V82" stroke="#c4b9a6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M40 76H60L50 64Z" fill="#f8d36f" opacity="0.7" />
      </svg>
    </div>
  );
}

function VictorySceneCard({ type = 'village', subtitle = '', winnerLabel = '', extraNote = '', onReplaySound, onAction = null, actionLabel = 'Continue' }) {
  const theme = VICTORY_THEMES[type] || VICTORY_THEMES.draw;
  const isConfetti = type === 'jester';

  return (
    <div
      className="relative overflow-hidden rounded-3xl p-5 sm:p-7 text-center border-2 shadow-2xl bt-scene-in space-y-3"
      style={{ background: theme.bg, borderColor: theme.border }}
    >
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {VICTORY_PARTICLES.map((p) => (
          <span
            key={p.id}
            style={{
              position: 'absolute',
              left: `${p.left}%`,
              top: isConfetti ? '-14px' : undefined,
              bottom: isConfetti ? undefined : '-10px',
              width: `${p.size}px`,
              height: `${isConfetti ? p.size * 1.4 : p.size}px`,
              borderRadius: isConfetti ? '2px' : '9999px',
              backgroundColor: theme.particles[p.id % theme.particles.length],
              opacity: 0,
              animation: `${isConfetti ? 'btConfettiFall' : 'btFloatUp'} ${p.duration}s linear ${p.delay}s infinite`,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 space-y-3">
        <div
          className="inline-block px-3.5 py-1 rounded-full text-[11px] font-black uppercase tracking-widest border"
          style={{ backgroundColor: theme.badgeBg, color: theme.badgeText, borderColor: theme.border }}
        >
          {theme.badge}
        </div>
        <VictoryCenterpiece type={type} />
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wide leading-tight" style={{ color: theme.titleColor }}>
          {theme.heading}
        </h1>
        {subtitle && (
          <p className="font-lore text-base sm:text-lg font-semibold leading-snug" style={{ color: theme.subColor }}>
            {subtitle}
          </p>
        )}
        {winnerLabel && (
          <div className="inline-block px-3 py-1 rounded-xl text-xs font-bold border" style={{ backgroundColor: '#16121b', color: theme.accent, borderColor: theme.border }}>
            {winnerLabel}
          </div>
        )}
        {extraNote && (
          <div className="text-xs font-semibold px-3 py-2 rounded-xl border" style={{ backgroundColor: '#16121b', color: '#f6eedb', borderColor: theme.border }}>
            {extraNote}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onReplaySound && (
            <button onClick={onReplaySound} className="px-4 py-2 rounded-xl btn-ghost text-xs font-bold">
              Replay Fanfare
            </button>
          )}
          {onAction && (
            <button onClick={onAction} className={`px-5 py-2 rounded-xl text-xs font-black ${theme.btnClass}`}>
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   7. SOUND DISPATCH & HOST-AUTHORITATIVE GAME ENGINE
   ============================================================================ */
function playVictorySound(type) {
  if (type === 'village') sfx.winVillage();
  else if (type === 'plaguebearer') sfx.winPlaguebearer();
  else if (type === 'neutral_solo') sfx.winSolo();
  else if (type === 'jester') sfx.winJester();
  else sfx.winDraw();
}

function buildStandardDeck52() {
  const suits = ['♠', '♥', '♦', '♣'];
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const out = [];
  suits.forEach((s) => ranks.forEach((r) => out.push({ id: `${r}${s}`, rank: r, suit: s })));
  return shuffle(out);
}

function getRoleCustomCount(settings, roleId) {
  return Math.max(0, Number(settings?.customRoleCounts?.[roleId] || 0));
}

function createInitialEngine(roomCode, players, settings, customRoles = []) {
  const cleanSettings = {
    ...DEFAULT_SETTINGS,
    ...settings,
    deckCounts: { ...DEFAULT_DECK_COUNTS, ...(settings.deckCounts || {}) },
    customRoleCounts: { ...(settings.customRoleCounts || {}) },
  };
  const count = players.length;
  const pbTarget = getEffectivePB(cleanSettings, count);

  const rolePool = [];
  for (let i = 0; i < pbTarget; i++) rolePool.push('Plaguebearer');
  for (let i = 0; i < Math.max(0, Number(cleanSettings.pdCount) || 0); i++) rolePool.push('Plague Doctor');
  for (let i = 0; i < Math.max(0, Number(cleanSettings.fortifierCount) || 0); i++) rolePool.push('Fortifier');
  for (let i = 0; i < Math.max(0, Number(cleanSettings.skCount) || 0); i++) rolePool.push('Serial Killer');
  for (let i = 0; i < Math.max(0, Number(cleanSettings.jesterCount) || 0); i++) rolePool.push('Jester');
  (customRoles || []).forEach((cr) => {
    const qty = getRoleCustomCount(cleanSettings, cr.id || cr.name);
    for (let i = 0; i < qty; i++) rolePool.push(cr.name);
  });

  while (rolePool.length < count) rolePool.push('Villager');
  const assignedRoles = shuffle(rolePool.slice(0, count));

  const mainDeck = buildDeck(MAIN_CARD_DEFS, cleanSettings.deckCounts);
  const mainDiscard = [];
  const pbDeck = buildDeck(PB_CARD_DEFS, cleanSettings.deckCounts);
  const pbDiscard = [];

  const roles = {};
  const hands = {};
  const plagueLevels = {};
  const quarantineCount = {};
  const checkedBy = {};
  const skTask = {};
  const skCharge = {};
  const skUnlocked = {};
  const skJustUnlocked = {};
  const cardsPlayedCount = {};
  const killCount = {};
  const customAbilityState = {};
  const nightFeedback = {};

  const enginePlayers = players.map((p, i) => {
    const sid = p.sessionId;
    const role = assignedRoles[i] || 'Villager';
    roles[sid] = role;
    hands[sid] = [];
    for (let h = 0; h < Math.max(1, Number(cleanSettings.handSize) || 2); h++) {
      const c = drawCard(mainDeck, mainDiscard);
      if (c) hands[sid].push(c);
    }
    plagueLevels[sid] = Math.max(0, Number(cleanSettings.startingPlagueLevel) || 0);
    quarantineCount[sid] = 0;
    checkedBy[sid] = [];
    skCharge[sid] = 0;
    skUnlocked[sid] = false;
    skJustUnlocked[sid] = false;
    cardsPlayedCount[sid] = 0;
    killCount[sid] = 0;
    customAbilityState[sid] = {};
    nightFeedback[sid] = '';
    if (role === 'Serial Killer') {
      skTask[sid] = assignSkTask(cleanSettings);
    }
    return {
      sessionId: sid,
      name: p.name,
      isHost: !!p.isHost,
      isBot: !!p.isBot,
      alive: true,
      deathCause: null,
      revealedRole: null,
    };
  });

  const order = shuffle(enginePlayers.map((p) => p.sessionId));
  const morningTurnsTotal = getMorningTurns(cleanSettings, count);

  const eng = {
    roomCode,
    phase: 'morning',
    day: 1,
    settings: cleanSettings,
    customRoles: JSON.parse(JSON.stringify(customRoles || [])),
    players: enginePlayers,
    roles,
    hands,
    mainDeck,
    mainDiscard,
    pbDeck,
    pbDiscard,
    pbHistory: [],
    plagueLevels,
    cureProgress: 0,
    sequenceStep: 0,
    pbInitialCount: assignedRoles.filter((r) => getRoleFaction({ customRoles }, r) === 'plaguebearer').length,
    daysSincePBExecuted: 0,
    quarantinedId: null,
    lastQuarantinedId: null,
    quarantineCount,
    forcedVote: null,
    blockChecksToday: false,
    pbBlockedBySC: false,
    faImmune: {},
    lastPBTarget: {},
    lastFortifyTarget: {},
    lastCustomTargets: {},
    lastChallengeType: null,
    checkedBy,
    skTask,
    skCharge,
    skUnlocked,
    skJustUnlocked,
    jesterWinners: [],
    jesterVengeance: {},
    jesterVengeanceDone: {},
    jesterAlertSeq: 0,
    lastJesterEvent: null,
    cardsPlayedCount,
    killCount,
    customAbilityState,
    nightFeedback,
    dawnReport: [],
    publicReveals: {},
    morningOrder: order,
    morningIdx: 0,
    morningTurnsLeft: morningTurnsTotal,
    morningTurnsTotal,
    pendingExchange: null,
    votes: {},
    challenge: null,
    nightPbOffers: {},
    nightActions: {},
    nightReady: [],
    nightDeadline: 0,
    winner: null,
    winReason: '',
    winnerNames: [],
    logs: [],
    seq: 1,
  };

  pushLog(eng, `Day 1 Dawn — The sanctuary gathers (${count} players, ${morningTurnsTotal} morning turns).`, 'gold');
  return eng;
}

function getLivingPlayers(eng) {
  return eng.players.filter((p) => p.alive);
}

function getEligibleAfternoonVoters(eng) {
  return eng.players.filter((p) => {
    if (!p.alive && !eng.settings.deadCanVote) return false;
    if (p.sessionId === eng.quarantinedId) return false;
    return true;
  });
}

function getActiveJesterVengeanceIds(eng) {
  return eng.players
    .filter((p) => !p.alive && eng.roles[p.sessionId] === 'Jester' && eng.jesterVengeance[p.sessionId] === eng.day && !eng.jesterVengeanceDone[p.sessionId])
    .map((p) => p.sessionId);
}

function getNightParticipants(eng) {
  const livingIds = getLivingPlayers(eng).map((p) => p.sessionId);
  const jesterIds = getActiveJesterVengeanceIds(eng);
  return Array.from(new Set([...livingIds, ...jesterIds]));
}

function getCurrentTurnSessionId(eng) {
  if (!eng || eng.winner) return null;
  if (eng.phase === 'morning') {
    if (eng.pendingExchange) return eng.pendingExchange.toId;
    return eng.morningOrder[eng.morningIdx] || null;
  }
  if (eng.phase === 'challenge' && eng.challenge) {
    if (eng.challenge.type === 'FA') return eng.challenge.fallenId || null;
    if (eng.challenge.order?.length) return eng.challenge.order[eng.challenge.turnIdx] || null;
  }
  return null;
}

function eliminatePlayer(eng, sid, cause = 'plague') {
  const p = eng.players.find((pl) => pl.sessionId === sid);
  if (!p || !p.alive) return false;
  p.alive = false;
  p.deathCause = cause;
  const role = eng.roles[sid];
  if (eng.settings.revealRoleOnDeath) p.revealedRole = role;
  if (cause === 'executed' && getRoleFaction(eng, role) === 'plaguebearer') {
    eng.daysSincePBExecuted = 0;
  }
  if (cause === 'executed' && role === 'Jester') {
    if (!eng.jesterWinners.includes(sid)) eng.jesterWinners.push(sid);
    const delay = Math.max(0, Number(eng.settings.jesterRevengeDelay ?? 1));
    eng.jesterVengeance[sid] = eng.day + delay;
    eng.jesterAlertSeq = (eng.jesterAlertSeq || 0) + 1;
    eng.lastJesterEvent = {
      seq: eng.jesterAlertSeq,
      winnerName: p.name,
      revengeNight: eng.day + delay,
    };
    pushLog(eng, `JESTER VICTORY! ${p.name} was executed and wins alone! Revenge arrives on Night ${eng.day + delay}.`, 'gold');
    sfx.winJester();
  }
  return true;
}

function evaluateWin(eng) {
  if (eng.winner) return eng.winner;
  const living = getLivingPlayers(eng);
  const livingPB = living.filter((p) => getRoleFaction(eng, eng.roles[p.sessionId]) === 'plaguebearer');
  const livingNonPB = living.filter((p) => getRoleFaction(eng, eng.roles[p.sessionId]) !== 'plaguebearer');

  for (const p of eng.players) {
    const cr = getCustomRoleDef(eng, eng.roles[p.sessionId]);
    if (!cr) continue;
    const parsed = cr.dslScript ? parseRoleDSL(cr.dslScript) : cr;
    const kcMatch = (parsed.winRule || '').match(/^kill_count:(\d+)$/);
    if (kcMatch && (eng.killCount[p.sessionId] || 0) >= Number(kcMatch[1])) {
      eng.winner = 'neutral_solo';
      eng.winReason = `${p.name} (${cr.name}) reached ${kcMatch[1]} kills and claimed solo victory!`;
      eng.winnerNames = [p.name];
      eng.phase = 'gameover';
      return eng.winner;
    }
  }

  if (living.length === 0) {
    eng.winner = 'draw';
    eng.winReason = 'Every soul in the sanctuary perished at the Black Threshold.';
    eng.winnerNames = [];
    eng.phase = 'gameover';
    return eng.winner;
  }

  if (living.length === 1) {
    const sole = living[0];
    const soleRole = eng.roles[sole.sessionId];
    const soleFaction = getRoleFaction(eng, soleRole);
    if (soleFaction === 'neutral') {
      eng.winner = 'neutral_solo';
      eng.winReason = `${sole.name} (${soleRole}) outlived everyone and claimed sole victory!`;
      eng.winnerNames = [sole.name];
      eng.phase = 'gameover';
      return eng.winner;
    }
  }

  if (eng.cureProgress >= Number(eng.settings.cureTarget || 100)) {
    eng.winner = 'village';
    eng.winReason = `Cure Progress reached ${eng.cureProgress}%! The sanctuary is saved.`;
    eng.winnerNames = eng.players.filter((p) => getRoleFaction(eng, eng.roles[p.sessionId]) === 'village').map((p) => p.name);
    eng.phase = 'gameover';
    return eng.winner;
  }

  const hasSoloThreat = living.some((p) => {
    const r = eng.roles[p.sessionId];
    if (r === 'Serial Killer') return true;
    const cr = getCustomRoleDef(eng, r);
    const parsed = cr?.dslScript ? parseRoleDSL(cr.dslScript) : cr;
    return parsed?.winRule === 'survive_alone';
  });
  if (eng.pbInitialCount > 0 && livingPB.length === 0 && !hasSoloThreat) {
    eng.winner = 'village';
    eng.winReason = 'All Plaguebearers were eliminated from the sanctuary!';
    eng.winnerNames = eng.players.filter((p) => getRoleFaction(eng, eng.roles[p.sessionId]) === 'village').map((p) => p.name);
    eng.phase = 'gameover';
    return eng.winner;
  }

  if (livingPB.length > 0 && livingPB.length >= livingNonPB.length && !hasSoloThreat) {
    eng.winner = 'plaguebearer';
    eng.winReason = 'Plaguebearers now equal or outnumber the remaining survivors.';
    eng.winnerNames = eng.players.filter((p) => getRoleFaction(eng, eng.roles[p.sessionId]) === 'plaguebearer').map((p) => p.name);
    eng.phase = 'gameover';
    return eng.winner;
  }

  if (eng.daysSincePBExecuted >= Number(eng.settings.pbDoomDays || 5)) {
    eng.winner = 'plaguebearer';
    eng.winReason = `${eng.settings.pbDoomDays} days passed without executing a Plaguebearer.`;
    eng.winnerNames = eng.players.filter((p) => getRoleFaction(eng, eng.roles[p.sessionId]) === 'plaguebearer').map((p) => p.name);
    eng.phase = 'gameover';
    return eng.winner;
  }

  return null;
}

function enterAfternoon(eng) {
  eng.phase = 'afternoon';
  eng.votes = {};
  eng.pendingExchange = null;
  pushLog(eng, `Day ${eng.day} Afternoon — Cast votes for Quarantine, Cure Challenge, or Execution.`, 'sky');
}

function enterNight(eng) {
  eng.phase = 'night';
  eng.nightActions = {};
  eng.nightReady = [];
  eng.nightPbOffers = {};
  eng.challenge = null;
  eng.votes = {};
  eng.blockChecksToday = false;
  eng.forcedVote = null;

  const timerSec = Math.max(0, Number(eng.settings.nightTimerSeconds) || 0);
  eng.nightDeadline = timerSec > 0 ? Date.now() + timerSec * 1000 : 0;

  getLivingPlayers(eng).forEach((p) => {
    const sid = p.sessionId;
    if (getRoleFaction(eng, eng.roles[sid]) === 'plaguebearer') {
      const c1 = drawCard(eng.pbDeck, eng.pbDiscard);
      const c2 = drawCard(eng.pbDeck, eng.pbDiscard);
      eng.nightPbOffers[sid] = [c1, c2].filter(Boolean);
    }
  });

  pushLog(eng, `Night ${eng.day} falls — Everyone performs Night Duties or Night Watch simultaneously.`, 'lavender');
}

function advanceMorningTurn(eng) {
  if (evaluateWin(eng)) return;
  eng.morningTurnsLeft -= 1;
  if (eng.morningTurnsLeft <= 0) {
    enterAfternoon(eng);
    return;
  }
  const total = eng.morningOrder.length;
  for (let step = 1; step <= total; step++) {
    const nextIdx = (eng.morningIdx + step) % total;
    const sid = eng.morningOrder[nextIdx];
    const p = eng.players.find((pl) => pl.sessionId === sid);
    if (p && p.alive && sid !== eng.quarantinedId) {
      eng.morningIdx = nextIdx;
      return;
    }
  }
  enterAfternoon(eng);
}

function advanceChallengeTurn(eng) {
  const ch = eng.challenge;
  if (!ch || !ch.order?.length) return;
  for (let step = 1; step <= ch.order.length; step++) {
    const nextIdx = (ch.turnIdx + step) % ch.order.length;
    const sid = ch.order[nextIdx];
    const p = eng.players.find((pl) => pl.sessionId === sid);
    if (!p || !p.alive || sid === eng.quarantinedId) continue;
    if (ch.type === 'IC' && (ch.hands?.[sid]?.length || 0) === 0) continue;
    ch.turnIdx = nextIdx;
    return;
  }
}

function startChallenge(eng, type) {
  const eligibleOrder = eng.morningOrder.filter((sid) => {
    const p = eng.players.find((pl) => pl.sessionId === sid);
    return p && p.alive && sid !== eng.quarantinedId;
  });
  if (eligibleOrder.length === 0) {
    enterNight(eng);
    return;
  }
  eng.lastChallengeType = type;

  if (type === 'CL') {
    const vals = [];
    for (let v = 1; v <= 10; v++) vals.push(v, v);
    eng.challenge = {
      type: 'CL',
      cards: shuffle(vals).map((v, i) => ({ id: i, value: v, matched: false })),
      firstIdx: null,
      mismatchPair: null,
      turnsLeft: Math.max(1, Number(eng.settings.cureLabyrinthTurns) || 20),
      order: eligibleOrder,
      turnIdx: 0,
    };
    eng.phase = 'challenge';
    pushLog(eng, `Cure Labyrinth begins (${eng.challenge.turnsLeft} turns to match all 10 pairs).`, 'sky');
  } else if (type === 'SC') {
    eng.challenge = {
      type: 'SC',
      cards: shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      turnsLeft: Math.max(1, Number(eng.settings.suppressionTurns) || 20),
      peeks: {},
      order: eligibleOrder,
      turnIdx: 0,
    };
    eng.phase = 'challenge';
    pushLog(eng, `Suppression Challenge begins (${eng.challenge.turnsLeft} turns to order cards 1–10).`, 'sky');
  } else if (type === 'IC') {
    const deck = buildStandardDeck52();
    const hands = {};
    const perPlayer = clamp(Number(eng.settings.idChallengeCards) || 5, 2, 7);
    eligibleOrder.forEach((sid) => {
      hands[sid] = [];
      for (let i = 0; i < perPlayer; i++) {
        const c = deck.pop();
        if (c) hands[sid].push(c);
      }
    });
    const topCard = deck.pop();
    const turnsLimit = Number(eng.settings.idChallengeTurns) || 0;
    eng.challenge = {
      type: 'IC',
      deck,
      hands,
      topCard,
      turnsLeft: turnsLimit,
      unlimited: turnsLimit <= 0,
      order: eligibleOrder,
      turnIdx: 0,
    };
    eng.phase = 'challenge';
    pushLog(eng, 'Identification Challenge begins — match rank or suit to clear every hand!', 'sky');
  } else if (type === 'FA') {
    const dead = eng.players.filter((p) => !p.alive);
    if (dead.length === 0) {
      enterNight(eng);
      return;
    }
    const fallen = dead[Math.floor(Math.random() * dead.length)];
    eng.challenge = {
      type: 'FA',
      fallenId: fallen.sessionId,
      fallenName: fallen.name,
      order: [fallen.sessionId],
      turnIdx: 0,
    };
    eng.phase = 'challenge';
    pushLog(eng, `Fallen Aid begins — ${fallen.name} will choose one living player believed to have 0 plague.`, 'lavender');
  }
}

function resolveAfternoonVotes(eng) {
  const tally = { quarantine: 0, challenge: 0, execute: 0 };
  const qVotes = {};
  const ccVotes = {};
  Object.values(eng.votes).forEach((v) => {
    if (!v || !v.option) return;
    if (tally[v.option] !== undefined) tally[v.option] += 1;
    if (v.option === 'quarantine' && v.targetId) qVotes[v.targetId] = (qVotes[v.targetId] || 0) + 1;
    if (v.option === 'challenge' && v.challengeType) ccVotes[v.challengeType] = (ccVotes[v.challengeType] || 0) + 1;
  });

  const maxV = Math.max(tally.quarantine, tally.challenge, tally.execute);
  let tied = Object.keys(tally).filter((k) => tally[k] === maxV && maxV > 0);
  if (eng.forcedVote) tied = [eng.forcedVote];
  const winnerOpt = tied.length > 0 ? tied[Math.floor(Math.random() * tied.length)] : 'quarantine';

  Object.entries(eng.votes).forEach(([sid, v]) => {
    const isDissent = v.option !== winnerOpt;
    advanceSkTask(eng, sid, 'vote', { dissent: isDissent });
  });

  sfx.gavel();

  if (winnerOpt === 'execute' && eng.quarantinedId) {
    const targetP = eng.players.find((p) => p.sessionId === eng.quarantinedId);
    const reqQ = getRequiredQuarantines(eng.settings, eng.pbInitialCount);
    if (targetP && targetP.alive && (eng.quarantineCount[targetP.sessionId] || 0) >= reqQ) {
      pushLog(eng, `The town votes to EXECUTE ${targetP.name}!`, 'coral');
      eliminatePlayer(eng, targetP.sessionId, 'executed');
      eng.quarantinedId = null;
      if (evaluateWin(eng)) return;
      enterNight(eng);
      return;
    }
  }

  if (winnerOpt === 'challenge') {
    const enabled = [];
    if (eng.settings.enableCL) enabled.push('CL');
    if (eng.settings.enableIC) enabled.push('IC');
    if (eng.settings.enableSC) enabled.push('SC');
    if (eng.settings.enableFA && eng.players.some((p) => !p.alive)) enabled.push('FA');
    let pool = enabled;
    if (eng.settings.disallowRepeatChallenge && enabled.length > 1) {
      pool = enabled.filter((c) => c !== eng.lastChallengeType);
    }
    const topCC = Object.entries(ccVotes)
      .filter(([k]) => pool.includes(k))
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    const chosenCC = topCC || pool[Math.floor(Math.random() * pool.length)];
    if (chosenCC) {
      startChallenge(eng, chosenCC);
      return;
    }
  }

  const validTargets = getLivingPlayers(eng)
    .filter((p) => !(eng.settings.quarantineNoRepeat && p.sessionId === eng.lastQuarantinedId))
    .map((p) => p.sessionId);
  const topQ = Object.entries(qVotes)
    .filter(([id]) => validTargets.includes(id))
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  const targetId = topQ || validTargets[Math.floor(Math.random() * validTargets.length)] || null;

  if (targetId) {
    const targetP = eng.players.find((p) => p.sessionId === targetId);
    const qbIdx = (eng.hands[targetId] || []).findIndex((c) => c.type === 'QBLOCK');
    if (qbIdx >= 0) {
      eng.hands[targetId].splice(qbIdx, 1);
      eng.mainDiscard.push({ id: uid('qblock'), type: 'QBLOCK' });
      const rep = drawCard(eng.mainDeck, eng.mainDiscard);
      if (rep) eng.hands[targetId].push(rep);
      eng.quarantinedId = null;
      pushLog(eng, `${targetP.name} revealed Quarantine Block and avoided Quarantine!`, 'lavender');
    } else {
      eng.quarantinedId = targetId;
      eng.lastQuarantinedId = targetId;
      eng.quarantineCount[targetId] = (eng.quarantineCount[targetId] || 0) + 1;
      pushLog(eng, `${targetP.name} has been Quarantined (${eng.quarantineCount[targetId]}x total).`, 'gold');
    }
  } else {
    pushLog(eng, 'No eligible player could be quarantined today.', 'neutral');
  }

  enterNight(eng);
}

function executeCustomEffect(eng, actorSid, ab, effStr, targetIds, ctx) {
  const actor = eng.players.find((p) => p.sessionId === actorSid);
  const eff = effStr.trim();
  const [rawKey, rawVal] = eff.split(':');
  const key = rawKey.trim().toLowerCase();
  const val = rawVal !== undefined ? rawVal.trim() : '';

  const applyToTarget = (tid) => {
    const tp = eng.players.find((p) => p.sessionId === tid);
    if (!tp) return;
    if (ab.ifAlign && getRoleFaction(eng, eng.roles[tid]) !== ab.ifAlign) return;
    if (ctx.fortified.has(tid) && tid !== actorSid) {
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}${ab.name}: blocked (target fortified).`;
      return;
    }

    if (key === 'kill') {
      ctx.killIntents.push({ by: actorSid, target: tid, label: ab.name });
    } else if (key === 'add_plague') {
      const n = Math.max(1, parseInt(val, 10) || 1);
      ctx.plagueIntents.push({ by: actorSid, target: tid, amount: n, source: ab.name });
    } else if (key === 'remove_plague') {
      const n = Math.max(1, parseInt(val, 10) || 1);
      eng.plagueLevels[tid] = Math.max(0, (eng.plagueLevels[tid] || 0) - n);
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}Removed ${n} plague from ${tp.name}.`;
    } else if (key === 'check_plague') {
      if (!eng.checkedBy[actorSid]) eng.checkedBy[actorSid] = [];
      if (!eng.checkedBy[actorSid].includes(tid)) eng.checkedBy[actorSid].push(tid);
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}${tp.name} plague level: ${eng.plagueLevels[tid] || 0}.`;
    } else if (key === 'check_role') {
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}${tp.name}'s role: ${eng.roles[tid]}.`;
    } else if (key === 'check_faction') {
      const fm = FACTION_META[getRoleFaction(eng, eng.roles[tid])];
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}${tp.name} aligns with ${fm.label}.`;
    } else if (key === 'protect_all') {
      ctx.fortified.add(tid);
    } else if (key === 'protect_plague') {
      ctx.protectPlague.add(tid);
    } else if (key === 'protect_kill') {
      ctx.protectKill.add(tid);
    } else if (key === 'block_action') {
      ctx.blockedActors.add(tid);
    } else if (key === 'cure_progress') {
      const delta = parseInt(val, 10) || 0;
      eng.cureProgress = clamp(eng.cureProgress + delta, 0, Number(eng.settings.cureTarget || 100));
      ctx.dawn.push(`Alchemical shift: Cure Progress ${delta >= 0 ? '+' : ''}${delta}%.`);
    } else if (key === 'view_last_pb_cards') {
      const n = Math.max(1, parseInt(val, 10) || 2);
      const last = eng.pbHistory.slice(-n).join(', ') || 'None yet';
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}Last PB cards: ${last}.`;
    } else if (key === 'reveal_plague_public') {
      eng.publicReveals[tid] = eng.plagueLevels[tid] || 0;
      ctx.dawn.push(`Public revelation: ${tp.name} has ${eng.plagueLevels[tid] || 0} plague.`);
    } else if (key === 'force_vote') {
      const mode = val.toLowerCase().includes('chall') ? 'challenge' : 'quarantine';
      eng.forcedVote = mode;
      ctx.dawn.push(`Decree: Next Afternoon vote is forced to ${mode.toUpperCase()}.`);
    } else if (key === 'guess_kill') {
      if ((eng.roles[tid] || '').toLowerCase() === stripQuotes(val).toLowerCase()) {
        ctx.killIntents.push({ by: actorSid, target: tid, label: ab.name });
      }
    } else if (key === 'swap_plague') {
      const tmp = eng.plagueLevels[actorSid] || 0;
      eng.plagueLevels[actorSid] = eng.plagueLevels[tid] || 0;
      eng.plagueLevels[tid] = tmp;
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}Swapped plague with ${tp.name}.`;
    } else if (key === 'note') {
      const msg = stripQuotes(eff.slice(5));
      eng.nightFeedback[actorSid] = `${eng.nightFeedback[actorSid] ? eng.nightFeedback[actorSid] + ' • ' : ''}${msg}`;
    }
  };

  if (ab.target === 'none') applyToTarget(actorSid);
  else if (ab.target === 'self') applyToTarget(actorSid);
  else (targetIds || []).forEach(applyToTarget);

  if (actor) {
    if (!eng.customAbilityState[actorSid]) eng.customAbilityState[actorSid] = {};
    const st = eng.customAbilityState[actorSid][ab.id] || { uses: 0, lastDayUsed: -99 };
    st.uses += 1;
    st.lastDayUsed = eng.day;
    eng.customAbilityState[actorSid][ab.id] = st;
    if (!eng.lastCustomTargets[actorSid]) eng.lastCustomTargets[actorSid] = {};
    eng.lastCustomTargets[actorSid][ab.id] = targetIds || [];
  }
}

function resolveNight(eng) {
  const ctx = {
    fortified: new Set(),
    protectPlague: new Set(),
    protectKill: new Set(),
    blockedActors: new Set(),
    plagueIntents: [],
    killIntents: [],
    dawn: [],
  };

  eng.players.forEach((p) => {
    eng.nightFeedback[p.sessionId] = '';
    eng.skJustUnlocked[p.sessionId] = false;
  });

  eng.players.forEach((p) => {
    const sid = p.sessionId;
    if (!p.alive || sid === eng.quarantinedId) return;
    const act = eng.nightActions[sid] || {};
    if (eng.roles[sid] === 'Fortifier' && act.fortifyTargetId) {
      ctx.fortified.add(act.fortifyTargetId);
      eng.lastFortifyTarget[sid] = act.fortifyTargetId;
      const tn = eng.players.find((x) => x.sessionId === act.fortifyTargetId)?.name || 'Target';
      eng.nightFeedback[sid] = `You fortified ${tn} against all night abilities.`;
    }
    const cr = getCustomRoleDef(eng, eng.roles[sid]);
    if (cr && act.customAbilities) {
      const parsed = cr.dslScript ? parseRoleDSL(cr.dslScript) : cr;
      (parsed.abilities || []).forEach((ab) => {
        if (ab.phase !== 'night') return;
        const tIds = act.customAbilities[ab.id];
        if (!tIds) return;
        (ab.effects || []).forEach((ef) => {
          const k = ef.trim().split(':')[0].toLowerCase();
          if (['protect_all', 'protect_plague', 'protect_kill', 'block_action'].includes(k)) {
            executeCustomEffect(eng, sid, ab, ef, tIds, ctx);
          }
        });
      });
    }
  });

  eng.players.forEach((p) => {
    const sid = p.sessionId;
    const role = eng.roles[sid];
    const act = eng.nightActions[sid] || {};
    const isJesterRevenge = !p.alive && role === 'Jester' && eng.jesterVengeance[sid] === eng.day && !eng.jesterVengeanceDone[sid];

    if (!p.alive && !isJesterRevenge) return;
    if (ctx.blockedActors.has(sid)) {
      eng.nightFeedback[sid] = 'Your night action was mysteriously blocked.';
      return;
    }

    if (isJesterRevenge) {
      eng.jesterVengeanceDone[sid] = true;
      if (act.jesterKillTargetId) {
        ctx.killIntents.push({ by: sid, target: act.jesterKillTargetId, label: 'Jester Vengeance' });
      }
      return;
    }

    if (getRoleFaction(eng, role) === 'plaguebearer') {
      const offer = eng.nightPbOffers[sid] || [];
      const chosenCard = offer.find((c) => c.id === act.pbCardId) || offer[0];
      let allowRepeat = false;
      let infectCount = 1;

      if (chosenCard) {
        const unchosen = offer.filter((c) => c.id !== chosenCard.id);
        eng.pbDeck.unshift(...unchosen);
        eng.pbDiscard.push(chosenCard);
        eng.pbHistory.push(CARD_MAP[chosenCard.type]?.label || chosenCard.type);

        if (chosenCard.type === 'PB_DOUBLE') infectCount = 2;
        else if (chosenCard.type === 'PB_REPEAT') allowRepeat = true;
        else if (chosenCard.type === 'PB_FORCE_Q') {
          eng.forcedVote = 'quarantine';
          ctx.dawn.push('A dark decree forces today’s Afternoon vote to Quarantine!');
        } else if (chosenCard.type === 'PB_FORCE_CC') {
          eng.forcedVote = 'challenge';
          ctx.dawn.push('A dark decree forces today’s Afternoon vote to a Cure Challenge!');
        } else if (chosenCard.type === 'PB_BLOCK') {
          eng.blockChecksToday = true;
          ctx.dawn.push('Smoke chokes the apothecary — Check & Remove cards are blocked today!');
        } else if (chosenCard.type === 'PB_SELF') {
          eng.plagueLevels[sid] = (eng.plagueLevels[sid] || 0) + 1;
          eng.nightFeedback[sid] = 'You discreetly added +1 plague to yourself for deception.';
        } else if (chosenCard.type === 'PB_GUESS' && act.guessTargetId && act.guessRole) {
          const gp = eng.players.find((x) => x.sessionId === act.guessTargetId);
          if (gp && gp.alive && eng.roles[act.guessTargetId] !== 'Villager') {
            if (eng.roles[act.guessTargetId] === act.guessRole) {
              ctx.killIntents.push({ by: sid, target: act.guessTargetId, label: 'Role Assassination' });
              eng.nightFeedback[sid] = `Correct guess! ${gp.name} was the ${act.guessRole}.`;
            } else {
              eng.nightFeedback[sid] = `Wrong guess — ${gp.name} was not the ${act.guessRole}.`;
            }
          }
        }
      }

      if (sid !== eng.quarantinedId && !eng.pbBlockedBySC) {
        const targets = [act.infectTargetId, infectCount === 2 ? act.infectTargetId2 : null].filter(Boolean);
        targets.forEach((tid) => {
          if (!allowRepeat && eng.lastPBTarget[sid] === tid && targets.length === 1) return;
          ctx.plagueIntents.push({ by: sid, target: tid, amount: 1, source: 'Plague' });
          eng.lastPBTarget[sid] = tid;
        });
      } else if (eng.pbBlockedBySC) {
        eng.nightFeedback[sid] = `${eng.nightFeedback[sid] ? eng.nightFeedback[sid] + ' • ' : ''}Suppression Challenge blocked infections tonight.`;
      }
    }

    if (sid === eng.quarantinedId) return;

    if (role === 'Plague Doctor' && act.pdAction) {
      if (act.pdAction === 'view_pb') {
        const lastTwo = eng.pbHistory.slice(-2).join(' · ') || 'None played yet';
        eng.nightFeedback[sid] = `Last 2 PB cards played: ${lastTwo}.`;
      } else if (act.pdAction === 'check' && act.targetId) {
        if (ctx.fortified.has(act.targetId) && act.targetId !== sid) {
          eng.nightFeedback[sid] = 'Check blocked — target was fortified tonight.';
        } else {
          if (!eng.checkedBy[sid]) eng.checkedBy[sid] = [];
          if (!eng.checkedBy[sid].includes(act.targetId)) eng.checkedBy[sid].push(act.targetId);
          const tn = eng.players.find((x) => x.sessionId === act.targetId)?.name || 'Target';
          eng.nightFeedback[sid] = `${tn} has Plague Level ${eng.plagueLevels[act.targetId] || 0}.`;
        }
      } else if (act.pdAction === 'heal' && act.targetId) {
        if (ctx.fortified.has(act.targetId) && act.targetId !== sid) {
          eng.nightFeedback[sid] = 'Heal blocked — target was fortified tonight.';
        } else if (!eng.settings.pdHealRequiresCheck || (eng.checkedBy[sid] || []).includes(act.targetId)) {
          eng.plagueLevels[act.targetId] = Math.max(0, (eng.plagueLevels[act.targetId] || 0) - 1);
          const tn = eng.players.find((x) => x.sessionId === act.targetId)?.name || 'Target';
          eng.nightFeedback[sid] = `Removed 1 plague from ${tn}.`;
        } else {
          eng.nightFeedback[sid] = 'Could not heal — player must be checked first.';
        }
      }
    }

    if (role === 'Serial Killer' && eng.skUnlocked[sid] && act.skKillTargetId) {
      ctx.killIntents.push({ by: sid, target: act.skKillTargetId, label: 'Serial Killer' });
      eng.skUnlocked[sid] = false;
      eng.skCharge[sid] = 0;
      eng.skTask[sid] = assignSkTask(eng.settings, eng.skTask[sid]?.id);
    }

    const cr = getCustomRoleDef(eng, role);
    if (cr && act.customAbilities) {
      const parsed = cr.dslScript ? parseRoleDSL(cr.dslScript) : cr;
      (parsed.abilities || []).forEach((ab) => {
        if (ab.phase !== 'night') return;
        const tIds = act.customAbilities[ab.id];
        if (!tIds) return;
        (ab.effects || []).forEach((ef) => {
          const k = ef.trim().split(':')[0].toLowerCase();
          if (!['protect_all', 'protect_plague', 'protect_kill', 'block_action'].includes(k)) {
            executeCustomEffect(eng, sid, ab, ef, tIds, ctx);
          }
        });
      });
    }
  });

  ctx.plagueIntents.forEach(({ by, target, amount }) => {
    const tp = eng.players.find((x) => x.sessionId === target);
    if (!tp || !tp.alive) return;
    if (ctx.fortified.has(target) || ctx.protectPlague.has(target) || eng.faImmune[target]) {
      if (eng.nightFeedback[by] !== undefined && by !== target) {
        eng.nightFeedback[by] = `${eng.nightFeedback[by] ? eng.nightFeedback[by] + ' • ' : ''}Infection bounced off a protected player.`;
      }
      return;
    }
    eng.plagueLevels[target] = (eng.plagueLevels[target] || 0) + amount;
  });

  ctx.killIntents.forEach(({ by, target, label }) => {
    const tp = eng.players.find((x) => x.sessionId === target);
    if (!tp || !tp.alive) return;
    const targetRole = eng.roles[target];
    if (ctx.fortified.has(target) || ctx.protectKill.has(target) || hasCustomImmunity(eng, targetRole, 'kill')) {
      eng.nightFeedback[by] = `${eng.nightFeedback[by] ? eng.nightFeedback[by] + ' • ' : ''}Kill attempt was blocked!`;
      return;
    }
    if (eliminatePlayer(eng, target, label.toLowerCase())) {
      eng.killCount[by] = (eng.killCount[by] || 0) + 1;
      ctx.dawn.push(`${tp.name} was found dead in the morning (${label}).`);
    }
  });

  const deathLimit = Math.max(1, Number(eng.settings.plagueDeathThreshold) || 3);
  getLivingPlayers(eng).forEach((p) => {
    const sid = p.sessionId;
    const role = eng.roles[sid];
    if ((eng.plagueLevels[sid] || 0) < deathLimit) return;
    if (role === 'Plague Doctor' && eng.settings.pdImmuneToPlague) return;
    if (role === 'Serial Killer' && eng.settings.skImmuneToPlague) return;
    if (hasCustomImmunity(eng, role, 'plague')) return;
    if (eliminatePlayer(eng, sid, 'plague')) {
      ctx.dawn.push(`${p.name} succumbed to the Black Threshold plague!`);
      sfx.plagueBell();
    }
  });

  eng.pbBlockedBySC = false;
  eng.faImmune = {};
  eng.dawnReport = ctx.dawn.length > 0 ? ctx.dawn : ['A quiet dawn breaks — no souls fell during the night.'];
  eng.dawnReport.forEach((line) => pushLog(eng, `Dawn ${eng.day + 1}: ${line}`, line.includes('dead') || line.includes('succumbed') ? 'coral' : 'gold'));

  eng.daysSincePBExecuted += 1;
  eng.day += 1;
  if (evaluateWin(eng)) return;

  const livingIds = getLivingPlayers(eng).filter((p) => p.sessionId !== eng.quarantinedId).map((p) => p.sessionId);
  eng.phase = 'morning';
  eng.morningTurnsTotal = getMorningTurns(eng.settings, getLivingPlayers(eng).length);
  eng.morningTurnsLeft = eng.morningTurnsTotal;
  const firstIdx = eng.morningOrder.findIndex((id) => livingIds.includes(id));
  eng.morningIdx = firstIdx >= 0 ? firstIdx : 0;
  eng.nightReady = [];
  eng.nightActions = {};
  eng.nightPbOffers = {};
  eng.nightDeadline = 0;
}

function processAction(eng, sid, action) {
  if (!action || !action.type) return eng;
  eng.seq = (eng.seq || 0) + 1;

  if (eng.winner && action.type !== 'HOST_RETURN_LOBBY') return eng;

  switch (action.type) {
    case 'MORNING_PASS': {
      if (eng.phase !== 'morning' || eng.morningOrder[eng.morningIdx] !== sid) break;
      const p = eng.players.find((x) => x.sessionId === sid);
      pushLog(eng, `${p?.name || 'Player'} passed their morning turn.`, 'neutral');
      advanceMorningTurn(eng);
      break;
    }
    case 'MORNING_SWAP_DECK': {
      if (eng.phase !== 'morning' || eng.morningOrder[eng.morningIdx] !== sid) break;
      const idx = (eng.hands[sid] || []).findIndex((c) => c.id === action.cardId);
      if (idx < 0) break;
      const [oldC] = eng.hands[sid].splice(idx, 1);
      eng.mainDiscard.push(oldC);
      const rep = drawCard(eng.mainDeck, eng.mainDiscard);
      if (rep) eng.hands[sid].push(rep);
      const p = eng.players.find((x) => x.sessionId === sid);
      pushLog(eng, `${p?.name || 'Player'} exchanged a card with the deck.`, 'neutral');
      advanceSkTask(eng, sid, 'swapDeck');
      advanceMorningTurn(eng);
      break;
    }
    case 'MORNING_SWAP_PLAYER_REQ': {
      if (eng.phase !== 'morning' || eng.morningOrder[eng.morningIdx] !== sid) break;
      const fromCard = (eng.hands[sid] || []).find((c) => c.id === action.cardId);
      const target = eng.players.find((x) => x.sessionId === action.targetId);
      if (!fromCard || !target || !target.alive || target.sessionId === eng.quarantinedId) break;
      if (target.isBot) {
        const toHand = eng.hands[target.sessionId] || [];
        if (toHand.length > 0) {
          const toCard = toHand[Math.floor(Math.random() * toHand.length)];
          eng.hands[sid] = eng.hands[sid].filter((c) => c.id !== fromCard.id).concat(toCard);
          eng.hands[target.sessionId] = toHand.filter((c) => c.id !== toCard.id).concat(fromCard);
          pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} traded a card with ${target.name}.`, 'sky');
          advanceMorningTurn(eng);
        }
      } else {
        eng.pendingExchange = {
          id: uid('ex'),
          fromId: sid,
          fromName: eng.players.find((x) => x.sessionId === sid)?.name || 'Player',
          fromCardId: fromCard.id,
          toId: target.sessionId,
        };
      }
      break;
    }
    case 'MORNING_SWAP_PLAYER_RESP': {
      const ex = eng.pendingExchange;
      if (!ex || ex.toId !== sid) break;
      if (action.accept) {
        const fromCard = (eng.hands[ex.fromId] || []).find((c) => c.id === ex.fromCardId);
        const toCard = (eng.hands[ex.toId] || []).find((c) => c.id === action.myCardId) || (eng.hands[ex.toId] || [])[0];
        if (fromCard && toCard) {
          eng.hands[ex.fromId] = eng.hands[ex.fromId].filter((c) => c.id !== fromCard.id).concat(toCard);
          eng.hands[ex.toId] = eng.hands[ex.toId].filter((c) => c.id !== toCard.id).concat(fromCard);
          pushLog(eng, `${ex.fromName} and ${eng.players.find((x) => x.sessionId === sid)?.name} exchanged cards!`, 'sky');
          eng.pendingExchange = null;
          advanceMorningTurn(eng);
          break;
        }
      }
      pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} declined the card trade.`, 'neutral');
      eng.pendingExchange = null;
      break;
    }
    case 'MORNING_PLAY': {
      if (eng.phase !== 'morning' || eng.morningOrder[eng.morningIdx] !== sid) break;
      const idx = (eng.hands[sid] || []).findIndex((c) => c.id === action.cardId);
      if (idx < 0) break;
      const [card] = eng.hands[sid].splice(idx, 1);
      eng.mainDiscard.push(card);
      const actorName = eng.players.find((x) => x.sessionId === sid)?.name || 'Player';
      const targetP = eng.players.find((x) => x.sessionId === action.targetId);
      let validCharge = false;
      let sabotage = false;

      if (card.type === 'A') {
        eng.sequenceStep = 1;
        validCharge = true;
        pushLog(eng, `${actorName} played Chemical A — sequence started!`, 'mint');
        sfx.cardClick();
      } else if (card.type === 'B') {
        if (eng.sequenceStep === 1) {
          eng.sequenceStep = 2;
          validCharge = true;
          pushLog(eng, `${actorName} played Chemical B — sequence advances to B!`, 'sky');
          sfx.cardClick();
        } else {
          sabotage = true;
          pushLog(eng, `${actorName} played Chemical B out of order (discarded).`, 'coral');
          sfx.failThud();
        }
      } else if (card.type === 'C') {
        if (eng.sequenceStep === 2) {
          eng.sequenceStep = 0;
          const rew = Math.max(1, Number(eng.settings.cureSequenceReward) || 5);
          eng.cureProgress = clamp(eng.cureProgress + rew, 0, Number(eng.settings.cureTarget || 100));
          validCharge = true;
          pushLog(eng, `${actorName} played Chemical C — SEQUENCE COMPLETE! +${rew}% Cure Progress.`, 'gold');
          sfx.seqChime();
        } else {
          sabotage = true;
          pushLog(eng, `${actorName} played Chemical C out of order (discarded).`, 'coral');
          sfx.failThud();
        }
      } else if (card.type === 'STAB') {
        if (eng.sequenceStep === 0) {
          sabotage = true;
          pushLog(eng, `${actorName} tried to start a sequence with a Stabiliser (failed).`, 'coral');
          sfx.failThud();
        } else {
          const roll = Math.floor(Math.random() * 6) + 1;
          if (roll <= Number(eng.settings.stabiliserFailRoll || 1)) {
            eng.sequenceStep = 0;
            sabotage = true;
            pushLog(eng, `${actorName} played Stabiliser — rolled a ${roll}! Sequence shattered.`, 'coral');
            sfx.failThud();
          } else if (eng.sequenceStep === 1) {
            eng.sequenceStep = 2;
            validCharge = true;
            pushLog(eng, `${actorName} played Stabiliser (rolled ${roll}) — substituted Chemical B!`, 'gold');
            sfx.cardClick();
          } else {
            eng.sequenceStep = 0;
            const rew = Math.max(1, Number(eng.settings.cureSequenceReward) || 5);
            eng.cureProgress = clamp(eng.cureProgress + rew, 0, Number(eng.settings.cureTarget || 100));
            validCharge = true;
            pushLog(eng, `${actorName} played Stabiliser (rolled ${roll}) — SEQUENCE COMPLETE! +${rew}% Cure.`, 'gold');
            sfx.seqChime();
          }
        }
      } else if (card.type === 'CHECK') {
        if (eng.blockChecksToday) {
          pushLog(eng, `${actorName} used Check Plague, but checks are blocked today!`, 'coral');
        } else if (targetP) {
          if (!eng.checkedBy[sid]) eng.checkedBy[sid] = [];
          if (!eng.checkedBy[sid].includes(targetP.sessionId)) eng.checkedBy[sid].push(targetP.sessionId);
          eng.nightFeedback[sid] = `Morning Check: ${targetP.name} has Plague Level ${eng.plagueLevels[targetP.sessionId] || 0}.`;
          validCharge = true;
          pushLog(eng, `${actorName} privately checked ${targetP.name}'s plague level.`, 'sky');
        }
      } else if (card.type === 'SELF') {
        if (eng.blockChecksToday) {
          pushLog(eng, `${actorName} tried Self Check, but checks are blocked today!`, 'coral');
        } else {
          if (!eng.checkedBy[sid]) eng.checkedBy[sid] = [];
          if (!eng.checkedBy[sid].includes(sid)) eng.checkedBy[sid].push(sid);
          eng.nightFeedback[sid] = `Self Check: Your plague level is ${eng.plagueLevels[sid] || 0}.`;
          validCharge = true;
          pushLog(eng, `${actorName} privately checked their own plague level.`, 'sky');
        }
      } else if (card.type === 'REMOVE') {
        if (eng.blockChecksToday) {
          pushLog(eng, `${actorName} used Remove Plague, but removals are blocked today!`, 'coral');
        } else if (targetP) {
          eng.plagueLevels[targetP.sessionId] = Math.max(0, (eng.plagueLevels[targetP.sessionId] || 0) - 1);
          validCharge = true;
          pushLog(eng, `${actorName} cleansed 1 plague level from ${targetP.name}.`, 'mint');
          sfx.cardClick();
        }
      } else if (card.type === 'QBLOCK') {
        pushLog(eng, `${actorName} discarded Quarantine Block.`, 'neutral');
      }

      const rep = drawCard(eng.mainDeck, eng.mainDiscard);
      if (rep) eng.hands[sid].push(rep);
      eng.cardsPlayedCount[sid] = (eng.cardsPlayedCount[sid] || 0) + 1;
      advanceSkTask(eng, sid, 'card', { validCharge, sabotage, cardType: card.type });
      advanceMorningTurn(eng);
      break;
    }
    case 'VOTE_AFTERNOON': {
      if (eng.phase !== 'afternoon') break;
      const eligible = getEligibleAfternoonVoters(eng).map((p) => p.sessionId);
      if (!eligible.includes(sid)) break;
      eng.votes[sid] = {
        option: eng.forcedVote || action.option,
        targetId: action.targetId || null,
        challengeType: action.challengeType || null,
      };
      if (eligible.every((id) => !!eng.votes[id])) {
        resolveAfternoonVotes(eng);
      }
      break;
    }
    case 'CL_FLIP': {
      const ch = eng.challenge;
      if (eng.phase !== 'challenge' || !ch || ch.type !== 'CL') break;
      if (ch.order[ch.turnIdx] !== sid) break;
      const card = ch.cards[action.idx];
      if (!card || card.matched || action.idx === ch.firstIdx) break;
      ch.mismatchPair = null;
      if (ch.firstIdx === null) {
        ch.firstIdx = action.idx;
      } else {
        const firstCard = ch.cards[ch.firstIdx];
        if (firstCard.value === card.value) {
          firstCard.matched = true;
          card.matched = true;
          sfx.seqChime();
          pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} matched pair #${card.value}!`, 'mint');
        } else {
          ch.mismatchPair = [ch.firstIdx, action.idx];
          sfx.failThud();
        }
        ch.firstIdx = null;
        ch.turnsLeft -= 1;
        if (ch.cards.every((c) => c.matched)) {
          const rew = Math.max(1, Number(eng.settings.cureLabyrinthReward) || 13);
          eng.cureProgress = clamp(eng.cureProgress + rew, 0, Number(eng.settings.cureTarget || 100));
          pushLog(eng, `Cure Labyrinth SOLVED! +${rew}% Cure Progress.`, 'gold');
          if (!evaluateWin(eng)) enterNight(eng);
          break;
        }
        if (ch.turnsLeft <= 0) {
          pushLog(eng, 'Cure Labyrinth failed — out of turns.', 'coral');
          enterNight(eng);
          break;
        }
        advanceChallengeTurn(eng);
      }
      break;
    }
    case 'CL_CLEAR_MISMATCH': {
      if (eng.challenge?.type === 'CL') eng.challenge.mismatchPair = null;
      break;
    }
    case 'SC_PEEK': {
      const ch = eng.challenge;
      if (eng.phase !== 'challenge' || !ch || ch.type !== 'SC') break;
      if (ch.order[ch.turnIdx] !== sid) break;
      const val = ch.cards[action.idx];
      if (val === undefined) break;
      ch.peeks[sid] = `Slot #${action.idx + 1} holds card ${val}.`;
      ch.turnsLeft -= 1;
      pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} peeked at slot #${action.idx + 1}.`, 'sky');
      const sorted = ch.cards.every((v, i) => v === i + 1);
      if (sorted || ch.turnsLeft <= 0) {
        if (sorted) {
          eng.pbBlockedBySC = !!eng.settings.suppressionBlocksPB;
          pushLog(eng, 'Suppression Challenge WON! Plaguebearers cannot infect tonight!', 'mint');
          sfx.seqChime();
        } else {
          pushLog(eng, `Suppression ended unsolved (${ch.cards.join(', ')}).`, 'coral');
          sfx.failThud();
        }
        enterNight(eng);
      } else {
        advanceChallengeTurn(eng);
      }
      break;
    }
    case 'SC_SWAP': {
      const ch = eng.challenge;
      if (eng.phase !== 'challenge' || !ch || ch.type !== 'SC') break;
      if (ch.order[ch.turnIdx] !== sid) break;
      const { idxA, idxB } = action;
      if (idxA === idxB || ch.cards[idxA] === undefined || ch.cards[idxB] === undefined) break;
      const tmp = ch.cards[idxA];
      ch.cards[idxA] = ch.cards[idxB];
      ch.cards[idxB] = tmp;
      ch.turnsLeft -= 1;
      pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} swapped slot #${idxA + 1} ↔ #${idxB + 1}.`, 'gold');
      const sorted = ch.cards.every((v, i) => v === i + 1);
      if (sorted || ch.turnsLeft <= 0) {
        if (sorted) {
          eng.pbBlockedBySC = !!eng.settings.suppressionBlocksPB;
          pushLog(eng, 'Suppression Challenge WON! Cards sorted 1–10!', 'mint');
          sfx.seqChime();
        } else {
          pushLog(eng, `Suppression ended unsolved (${ch.cards.join(', ')}).`, 'coral');
          sfx.failThud();
        }
        enterNight(eng);
      } else {
        advanceChallengeTurn(eng);
      }
      break;
    }
    case 'IC_PLAY': {
      const ch = eng.challenge;
      if (eng.phase !== 'challenge' || !ch || ch.type !== 'IC') break;
      if (ch.order[ch.turnIdx] !== sid) break;
      const hand = ch.hands[sid] || [];
      const card = hand[action.cardIdx];
      if (!card) break;
      const valid = card.rank === ch.topCard.rank || card.suit === ch.topCard.suit;
      if (valid) {
        hand.splice(action.cardIdx, 1);
        ch.topCard = card;
        pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} matched ${card.rank}${card.suit}!`, 'mint');
        sfx.cardClick();
        if (Object.values(ch.hands).every((h) => h.length === 0)) {
          const living = getLivingPlayers(eng);
          const revealN = eng.settings.idRevealMode === 'all' ? living.length : Math.max(1, Math.floor(living.length / 2));
          shuffle(living).slice(0, revealN).forEach((pl) => {
            eng.publicReveals[pl.sessionId] = eng.plagueLevels[pl.sessionId] || 0;
          });
          pushLog(eng, `Identification Challenge WON! Revealed plague levels for ${revealN} players.`, 'gold');
          sfx.seqChime();
          enterNight(eng);
          break;
        }
      } else {
        pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} played an invalid card! Everyone draws 1.`, 'coral');
        sfx.failThud();
        ch.order.forEach((id) => {
          if (ch.hands[id]?.length > 0 && ch.deck.length > 0) ch.hands[id].push(ch.deck.pop());
        });
      }
      if (!ch.unlimited) {
        ch.turnsLeft -= 1;
        if (ch.turnsLeft <= 0) {
          pushLog(eng, 'Identification Challenge failed — out of turns.', 'coral');
          enterNight(eng);
          break;
        }
      }
      advanceChallengeTurn(eng);
      break;
    }
    case 'IC_PASS': {
      const ch = eng.challenge;
      if (eng.phase !== 'challenge' || !ch || ch.type !== 'IC') break;
      if (ch.order[ch.turnIdx] !== sid) break;
      if (ch.deck.length > 0) ch.hands[sid].push(ch.deck.pop());
      pushLog(eng, `${eng.players.find((x) => x.sessionId === sid)?.name} passed and drew a card.`, 'neutral');
      if (!ch.unlimited) {
        ch.turnsLeft -= 1;
        if (ch.turnsLeft <= 0) {
          pushLog(eng, 'Identification Challenge failed — out of turns.', 'coral');
          enterNight(eng);
          break;
        }
      }
      advanceChallengeTurn(eng);
      break;
    }
    case 'FA_PICK': {
      const ch = eng.challenge;
      if (eng.phase !== 'challenge' || !ch || ch.type !== 'FA' || ch.fallenId !== sid) break;
      const tp = eng.players.find((x) => x.sessionId === action.targetId);
      if (!tp || !tp.alive) break;
      const lvl = eng.plagueLevels[tp.sessionId] || 0;
      eng.publicReveals[tp.sessionId] = lvl;
      if (lvl === 0) {
        const rew = Math.max(1, Number(eng.settings.fallenAidReward) || 10);
        eng.cureProgress = clamp(eng.cureProgress + rew, 0, Number(eng.settings.cureTarget || 100));
        if (eng.settings.fallenAidImmuneNext) eng.faImmune[tp.sessionId] = true;
        pushLog(eng, `Fallen Aid SUCCEEDED! ${tp.name} has 0 plague (+${rew}% Cure & immune tonight).`, 'mint');
        sfx.seqChime();
      } else {
        pushLog(eng, `Fallen Aid missed — ${tp.name} has plague level ${lvl}.`, 'coral');
        sfx.failThud();
      }
      if (!evaluateWin(eng)) enterNight(eng);
      break;
    }
    case 'NIGHT_SUBMIT': {
      if (eng.phase !== 'night') break;
      eng.nightActions[sid] = action.payload || {};
      if (!eng.nightReady.includes(sid)) eng.nightReady.push(sid);
      const needed = getNightParticipants(eng);
      if (needed.every((id) => eng.nightReady.includes(id))) {
        resolveNight(eng);
      }
      break;
    }
    case 'FORCE_RESOLVE_NIGHT': {
      if (eng.phase === 'night') resolveNight(eng);
      break;
    }
    case 'HOST_SKIP_TURN': {
      if (eng.phase === 'morning') {
        eng.pendingExchange = null;
        advanceMorningTurn(eng);
      } else if (eng.phase === 'afternoon') {
        resolveAfternoonVotes(eng);
      } else if (eng.phase === 'challenge') {
        enterNight(eng);
      } else if (eng.phase === 'night') {
        resolveNight(eng);
      }
      break;
    }
    default:
      break;
  }

  return eng;
}

function buildPublicState(eng) {
  if (!eng) return null;
  const activeTurnId = getCurrentTurnSessionId(eng);
  const eligibleVoters = getEligibleAfternoonVoters(eng).map((p) => p.sessionId);
  const nightParticipants = getNightParticipants(eng);

  let challengePub = null;
  if (eng.challenge) {
    const ch = eng.challenge;
    if (ch.type === 'CL') {
      challengePub = {
        type: 'CL',
        turnsLeft: ch.turnsLeft,
        order: ch.order,
        turnIdx: ch.turnIdx,
        firstIdx: ch.firstIdx,
        cards: ch.cards.map((c, idx) => ({
          id: c.id,
          matched: c.matched,
          revealed: c.matched || idx === ch.firstIdx || (ch.mismatchPair && ch.mismatchPair.includes(idx)),
          value: c.matched || idx === ch.firstIdx || (ch.mismatchPair && ch.mismatchPair.includes(idx)) ? c.value : null,
        })),
      };
    } else if (ch.type === 'SC') {
      challengePub = {
        type: 'SC',
        turnsLeft: ch.turnsLeft,
        order: ch.order,
        turnIdx: ch.turnIdx,
        count: ch.cards.length,
      };
    } else if (ch.type === 'IC') {
      challengePub = {
        type: 'IC',
        topCard: ch.topCard,
        turnsLeft: ch.turnsLeft,
        unlimited: ch.unlimited,
        order: ch.order,
        turnIdx: ch.turnIdx,
        counts: Object.fromEntries(Object.entries(ch.hands).map(([id, h]) => [id, h.length])),
      };
    } else if (ch.type === 'FA') {
      challengePub = {
        type: 'FA',
        fallenId: ch.fallenId,
        fallenName: ch.fallenName,
      };
    }
  }

  return {
    roomCode: eng.roomCode,
    phase: eng.phase,
    day: eng.day,
    settings: eng.settings,
    customRoles: eng.customRoles,
    players: eng.players.map((p) => ({
      sessionId: p.sessionId,
      name: p.name,
      isHost: p.isHost,
      isBot: p.isBot,
      alive: p.alive,
      deathCause: p.deathCause,
      revealedRole: eng.winner ? eng.roles[p.sessionId] : p.revealedRole,
      revealedFaction: eng.winner ? getRoleFaction(eng, eng.roles[p.sessionId]) : (p.revealedRole ? getRoleFaction(eng, p.revealedRole) : null),
      finalPlague: eng.winner ? (eng.plagueLevels[p.sessionId] || 0) : (eng.publicReveals[p.sessionId] !== undefined ? eng.publicReveals[p.sessionId] : null),
      quarantineCount: eng.quarantineCount[p.sessionId] || 0,
      handCount: (eng.hands[p.sessionId] || []).length,
    })),
    cureProgress: eng.cureProgress,
    sequenceStep: eng.sequenceStep,
    pbInitialCount: eng.pbInitialCount,
    daysSincePBExecuted: eng.daysSincePBExecuted,
    quarantinedId: eng.quarantinedId,
    lastQuarantinedId: eng.lastQuarantinedId,
    forcedVote: eng.forcedVote,
    blockChecksToday: eng.blockChecksToday,
    lastChallengeType: eng.lastChallengeType,
    morningOrder: eng.morningOrder,
    morningIdx: eng.morningIdx,
    morningTurnsLeft: eng.morningTurnsLeft,
    morningTurnsTotal: eng.morningTurnsTotal,
    activeTurnId,
    pendingExchange: eng.pendingExchange ? { fromId: eng.pendingExchange.fromId, fromName: eng.pendingExchange.fromName, toId: eng.pendingExchange.toId } : null,
    votesCount: Object.keys(eng.votes).length,
    eligibleVoterIds: eligibleVoters,
    votedIds: Object.keys(eng.votes),
    challenge: challengePub,
    nightReadyIds: eng.nightReady,
    nightParticipantIds: nightParticipants,
    nightDeadline: eng.nightDeadline,
    dawnReport: eng.dawnReport,
    jesterWinners: eng.jesterWinners,
    jesterWinnerNames: eng.jesterWinners.map((id) => eng.players.find((p) => p.sessionId === id)?.name).filter(Boolean),
    lastJesterEvent: eng.lastJesterEvent,
    winner: eng.winner,
    winReason: eng.winReason,
    winnerNames: eng.winnerNames,
    deckRemaining: eng.mainDeck.length,
    logs: eng.logs.slice(-30),
    seq: eng.seq,
  };
}

function buildPrivateState(eng, sid) {
  if (!eng || !sid) return null;
  const role = eng.roles[sid] || 'Villager';
  const faction = getRoleFaction(eng, role);
  const pbAllies = faction === 'plaguebearer'
    ? eng.players.filter((p) => p.sessionId !== sid && getRoleFaction(eng, eng.roles[p.sessionId]) === 'plaguebearer').map((p) => p.name)
    : [];
  const isJesterRevenge = !eng.players.find((p) => p.sessionId === sid)?.alive && role === 'Jester' && eng.jesterVengeance[sid] === eng.day && !eng.jesterVengeanceDone[sid];

  return {
    sessionId: sid,
    role,
    faction,
    hand: eng.hands[sid] || [],
    checkedIds: eng.checkedBy[sid] || [],
    checkedLevels: Object.fromEntries((eng.checkedBy[sid] || []).map((id) => [id, eng.plagueLevels[id] || 0])),
    pbAllies,
    nightPbOffer: eng.nightPbOffers[sid] || [],
    lastPBTarget: eng.lastPBTarget[sid] || null,
    lastFortifyTarget: eng.lastFortifyTarget[sid] || null,
    skTask: eng.skTask[sid] || null,
    skCharge: eng.skCharge[sid] || 0,
    skUnlocked: !!eng.skUnlocked[sid],
    skJustUnlocked: !!eng.skJustUnlocked[sid],
    jesterRevengeActive: isJesterRevenge,
    jesterRevengeNight: eng.jesterVengeance[sid] || null,
    nightFeedback: eng.nightFeedback[sid] || '',
    scPeek: eng.challenge?.type === 'SC' ? (eng.challenge.peeks?.[sid] || '') : '',
    icHand: eng.challenge?.type === 'IC' ? (eng.challenge.hands?.[sid] || []) : [],
    customAbilityState: eng.customAbilityState[sid] || {},
    lastCustomTargets: eng.lastCustomTargets[sid] || {},
    cardsPlayedCount: eng.cardsPlayedCount[sid] || 0,
    myVote: eng.votes[sid] || null,
    nightSubmitted: eng.nightReady.includes(sid),
  };
}

/* ============================================================================
   8. SMART ACTIVE BOT AI
   ============================================================================ */
function pickBotMorningAction(eng, sid) {
  const hand = eng.hands[sid] || [];
  const role = eng.roles[sid];
  const faction = getRoleFaction(eng, role);
  const living = getLivingPlayers(eng).filter((p) => p.sessionId !== eng.quarantinedId);
  const others = living.filter((p) => p.sessionId !== sid);

  const findType = (t) => hand.find((c) => c.type === t);

  if (eng.pendingExchange?.toId === sid) {
    return { type: 'MORNING_SWAP_PLAYER_RESP', accept: true, myCardId: hand[0]?.id };
  }

  if (role === 'Serial Killer' && !eng.skUnlocked[sid] && eng.skTask[sid]) {
    const undone = eng.skTask[sid].items.find((it) => it.cur < it.req);
    if (undone) {
      if (undone.key === 'swapDeck' && hand[0]) return { type: 'MORNING_SWAP_DECK', cardId: hand[0].id };
      if (undone.key === 'sabotage') {
        const badB = eng.sequenceStep !== 1 ? findType('B') : null;
        const badC = eng.sequenceStep !== 2 ? findType('C') : null;
        if (badB || badC) return { type: 'MORNING_PLAY', cardId: (badB || badC).id };
      }
      if (undone.key === 'chemPlay') {
        const chem = findType('A') || findType('B') || findType('C');
        if (chem) return { type: 'MORNING_PLAY', cardId: chem.id };
      }
    }
  }

  if (!eng.blockChecksToday) {
    const rm = findType('REMOVE');
    if (rm) {
      const checkedInfected = (eng.checkedBy[sid] || []).find((id) => (eng.plagueLevels[id] || 0) > 0 && living.some((p) => p.sessionId === id));
      if (checkedInfected && faction === 'village') return { type: 'MORNING_PLAY', cardId: rm.id, targetId: checkedInfected };
    }
    const ck = findType('CHECK');
    if (ck && others.length > 0 && faction !== 'plaguebearer') {
      const un = others.find((p) => !(eng.checkedBy[sid] || []).includes(p.sessionId)) || others[0];
      return { type: 'MORNING_PLAY', cardId: ck.id, targetId: un.sessionId };
    }
    const sf = findType('SELF');
    if (sf) return { type: 'MORNING_PLAY', cardId: sf.id };
  }

  const cA = findType('A');
  const cB = findType('B');
  const cC = findType('C');
  const stab = findType('STAB');

  if (faction === 'plaguebearer' && Math.random() < 0.45) {
    if (eng.sequenceStep === 2 && cA) return { type: 'MORNING_PLAY', cardId: cA.id };
    if (hand[0] && hand[0].type !== 'C') return { type: 'MORNING_SWAP_DECK', cardId: hand[0].id };
  }

  if (eng.sequenceStep === 0 && cA) return { type: 'MORNING_PLAY', cardId: cA.id };
  if (eng.sequenceStep === 1 && cB) return { type: 'MORNING_PLAY', cardId: cB.id };
  if (eng.sequenceStep === 2 && cC) return { type: 'MORNING_PLAY', cardId: cC.id };
  if ((eng.sequenceStep === 1 || eng.sequenceStep === 2) && stab && Math.random() < 0.65) {
    return { type: 'MORNING_PLAY', cardId: stab.id };
  }

  const swapCard = hand.find((c) => c.type !== 'A' && c.type !== 'QBLOCK') || hand[0];
  if (swapCard && Math.random() < 0.75) return { type: 'MORNING_SWAP_DECK', cardId: swapCard.id };
  return { type: 'MORNING_PASS' };
}

function pickBotAfternoonVote(eng, sid) {
  const role = eng.roles[sid];
  const faction = getRoleFaction(eng, role);
  const reqQ = getRequiredQuarantines(eng.settings, eng.pbInitialCount);
  const qTarget = eng.players.find((p) => p.sessionId === eng.quarantinedId);
  const canExec = qTarget && qTarget.alive && (eng.quarantineCount[qTarget.sessionId] || 0) >= reqQ;
  const validQ = getLivingPlayers(eng).filter((p) => p.sessionId !== sid && !(eng.settings.quarantineNoRepeat && p.sessionId === eng.lastQuarantinedId));
  const randomQ = validQ[Math.floor(Math.random() * validQ.length)]?.sessionId || null;

  if (eng.forcedVote) {
    return { type: 'VOTE_AFTERNOON', option: eng.forcedVote, targetId: randomQ, challengeType: 'CL' };
  }
  if (canExec && (faction === 'village' ? Math.random() < 0.55 : Math.random() < 0.35)) {
    return { type: 'VOTE_AFTERNOON', option: 'execute' };
  }
  const enabledCC = [];
  if (eng.settings.enableCL) enabledCC.push('CL');
  if (eng.settings.enableSC) enabledCC.push('SC');
  if (eng.settings.enableIC) enabledCC.push('IC');
  if (eng.settings.enableFA && eng.players.some((p) => !p.alive)) enabledCC.push('FA');
  const ccPool = eng.settings.disallowRepeatChallenge && enabledCC.length > 1
    ? enabledCC.filter((t) => t !== eng.lastChallengeType)
    : enabledCC;

  if (ccPool.length > 0 && Math.random() < (role === 'Jester' ? 0.25 : 0.45)) {
    return { type: 'VOTE_AFTERNOON', option: 'challenge', challengeType: ccPool[Math.floor(Math.random() * ccPool.length)] };
  }
  return { type: 'VOTE_AFTERNOON', option: 'quarantine', targetId: randomQ };
}

function pickBotNightAction(eng, sid) {
  const role = eng.roles[sid];
  const faction = getRoleFaction(eng, role);
  const living = getLivingPlayers(eng);
  const others = living.filter((p) => p.sessionId !== sid);
  const payload = {};

  if (faction === 'plaguebearer') {
    const offer = eng.nightPbOffers[sid] || [];
    const card = offer[0];
    if (card) payload.pbCardId = card.id;
    const valid = others.filter((p) => p.sessionId !== eng.lastPBTarget[sid]);
    const pool = valid.length ? valid : others;
    if (pool.length) {
      payload.infectTargetId = pool[Math.floor(Math.random() * pool.length)].sessionId;
      if (card?.type === 'PB_DOUBLE' && pool.length > 1) {
        payload.infectTargetId2 = pool.find((p) => p.sessionId !== payload.infectTargetId)?.sessionId;
      }
      if (card?.type === 'PB_GUESS') {
        const gt = pool[0];
        payload.guessTargetId = gt.sessionId;
        payload.guessRole = 'Plague Doctor';
      }
    }
  } else if (role === 'Plague Doctor') {
    const infectedChecked = (eng.checkedBy[sid] || []).find((id) => (eng.plagueLevels[id] || 0) > 0 && living.some((p) => p.sessionId === id));
    if (infectedChecked) {
      payload.pdAction = 'heal';
      payload.targetId = infectedChecked;
    } else {
      const un = living.find((p) => !(eng.checkedBy[sid] || []).includes(p.sessionId)) || living[0];
      payload.pdAction = Math.random() < 0.2 ? 'view_pb' : 'check';
      payload.targetId = un?.sessionId;
    }
  } else if (role === 'Fortifier') {
    const valid = living.filter((p) => (eng.settings.fortifierCanSelf || p.sessionId !== sid) && (!eng.settings.fortifierNoRepeat || p.sessionId !== eng.lastFortifyTarget[sid]));
    if (valid.length) payload.fortifyTargetId = valid[Math.floor(Math.random() * valid.length)].sessionId;
  } else if (role === 'Serial Killer' && eng.skUnlocked[sid] && others.length) {
    payload.skKillTargetId = others[Math.floor(Math.random() * others.length)].sessionId;
  } else if (!living.some((p) => p.sessionId === sid) && role === 'Jester' && others.length) {
    payload.jesterKillTargetId = others[Math.floor(Math.random() * others.length)].sessionId;
  } else {
    payload.watch = 'ok';
  }

  return { type: 'NIGHT_SUBMIT', payload };
}

function pickBotChallengeAction(eng, sid) {
  const ch = eng.challenge;
  if (!ch) return null;
  if (ch.type === 'CL') {
    const avail = ch.cards.map((c, idx) => ({ ...c, idx })).filter((c) => !c.matched && c.idx !== ch.firstIdx);
    if (!avail.length) return null;
    if (ch.firstIdx !== null) {
      const known = avail.find((c) => c.value === ch.cards[ch.firstIdx].value);
      if (known && Math.random() < 0.45) return { type: 'CL_FLIP', idx: known.idx };
    }
    return { type: 'CL_FLIP', idx: avail[Math.floor(Math.random() * avail.length)].idx };
  }
  if (ch.type === 'SC') {
    if (Math.random() < 0.5) return { type: 'SC_PEEK', idx: Math.floor(Math.random() * ch.cards.length) };
    const a = Math.floor(Math.random() * ch.cards.length);
    let b = Math.floor(Math.random() * ch.cards.length);
    if (a === b) b = (a + 1) % ch.cards.length;
    return { type: 'SC_SWAP', idxA: a, idxB: b };
  }
  if (ch.type === 'IC') {
    const h = ch.hands[sid] || [];
    const matchIdx = h.findIndex((c) => c.rank === ch.topCard.rank || c.suit === ch.topCard.suit);
    if (matchIdx >= 0) return { type: 'IC_PLAY', cardIdx: matchIdx };
    return { type: 'IC_PASS' };
  }
  if (ch.type === 'FA') {
    const living = getLivingPlayers(eng);
    if (!living.length) return null;
    return { type: 'FA_PICK', targetId: living[Math.floor(Math.random() * living.length)].sessionId };
  }
  return null;
}

/* ============================================================================
   9. MAIN APPLICATION COMPONENT (DEFAULT EXPORT)
   ============================================================================ */
export default function App() {
  const savedSess = useMemo(() => loadJSON(SESSION_KEY, null), []);
  const urlRoom = useMemo(() => {
    try {
      return (new URLSearchParams(window.location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    } catch {
      return '';
    }
  }, []);

  const [sessionId] = useState(() => savedSess?.sessionId || uid('p'));
  const [playerName, setPlayerName] = useState(() => savedSess?.name || '');
  const [joinCode, setJoinCode] = useState(() => urlRoom || savedSess?.roomCode || '');
  const [mode, setMode] = useState('home'); // 'home' | 'lobby' | 'game'
  const [isHost, setIsHost] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [connStatus, setConnStatus] = useState('idle'); // 'idle' | 'connecting' | 'open' | 'reconnecting' | 'error'
  const [connError, setConnError] = useState('');
  const [linkedPeersCount, setLinkedPeersCount] = useState(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [toast, setToast] = useState('');

  const [settings, setSettings] = useState(() => ({
    ...DEFAULT_SETTINGS,
    ...(loadJSON(SETTINGS_KEY, {}) || {}),
    deckCounts: { ...DEFAULT_DECK_COUNTS, ...(loadJSON(SETTINGS_KEY, {})?.deckCounts || {}) },
  }));
  const [customRoles, setCustomRoles] = useState(() => loadJSON(CUSTOM_ROLES_KEY, []) || []);
  const [lobbyPlayers, setLobbyPlayers] = useState([]);
  const [lobbyTab, setLobbyTab] = useState('roles'); // roles | rules | decks | challenges | builder | presets

  const [pub, setPub] = useState(null);
  const [priv, setPriv] = useState(null);
  const [activeTab, setActiveTab] = useState('table'); // table | hand | role | notes
  const [revealHand, setRevealHand] = useState(false);
  const [revealRole, setRevealRole] = useState(false);
  const [showHostDrawer, setShowHostDrawer] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [previewSceneType, setPreviewSceneType] = useState(null);
  const [jesterPopup, setJesterPopup] = useState(null);
  const [showJesterEncore, setShowJesterEncore] = useState(false);
  const lastWinPlayedRef = useRef('');
  const lastJesterSeqRef = useRef(0);
  const lastTurnAlertRef = useRef('');

  const [notesText, setNotesText] = useState('');
  const [suspectTags, setSuspectTags] = useState({});

  const [selectedCardId, setSelectedCardId] = useState(null);
  const [selectedTargetId, setSelectedTargetId] = useState('');
  const [swapMode, setSwapMode] = useState(false);
  const [voteOpt, setVoteOpt] = useState('quarantine');
  const [voteTarget, setVoteTarget] = useState('');
  const [voteChallenge, setVoteChallenge] = useState('CL');
  const [scSwapA, setScSwapA] = useState(null);

  const [nightPbCardId, setNightPbCardId] = useState('');
  const [nightPbTarget1, setNightPbTarget1] = useState('');
  const [nightPbTarget2, setNightPbTarget2] = useState('');
  const [nightGuessRole, setNightGuessRole] = useState('Plague Doctor');
  const [nightPdAction, setNightPdAction] = useState('check');
  const [nightPdTarget, setNightPdTarget] = useState('');
  const [nightFortTarget, setNightFortTarget] = useState('');
  const [nightKillTarget, setNightKillTarget] = useState('');
  const [nightCustomTargets, setNightCustomTargets] = useState({});
  const [nightWatchNote, setNightWatchNote] = useState('Keeping watch');

  const [rbId, setRbId] = useState(null);
  const [rbName, setRbName] = useState('');
  const [rbFaction, setRbFaction] = useState('village');
  const [rbIcon, setRbIcon] = useState('sparkles');
  const [rbColor, setRbColor] = useState('#7ef2be');
  const [rbScript, setRbScript] = useState(DSL_TEMPLATES[0].script);
  const [rbImportText, setRbImportText] = useState('');

  // Network & fresh-state refs (avoids stale closures in PeerJS listeners!)
  const peerRef = useRef(null);
  const connsRef = useRef({});
  const hostConnRef = useRef(null);
  const engineRef = useRef(null);
  const botTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const heartbeatTimerRef = useRef(null);
  const wakeLockRef = useRef(null);
  const manualLeaveRef = useRef(false);
  const hostNetRetriesRef = useRef(0);

  const settingsRef = useRef(settings);
  const customRolesRef = useRef(customRoles);
  const lobbyPlayersRef = useRef(lobbyPlayers);
  const roomCodeRef = useRef(roomCode);
  const playerNameRef = useRef(playerName);
  const isHostRef = useRef(isHost);
  const modeRef = useRef(mode);

  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { customRolesRef.current = customRoles; }, [customRoles]);
  useEffect(() => { lobbyPlayersRef.current = lobbyPlayers; }, [lobbyPlayers]);
  useEffect(() => { roomCodeRef.current = roomCode; }, [roomCode]);
  useEffect(() => { playerNameRef.current = playerName; }, [playerName]);
  useEffect(() => { isHostRef.current = isHost; }, [isHost]);
  useEffect(() => { modeRef.current = mode; }, [mode]);

  const showMsg = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3500);
  }, []);

  const refreshLinkedCount = useCallback(() => {
    const openCount = Object.values(connsRef.current).filter((c) => c && c.open).length;
    setLinkedPeersCount(openCount);
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      if ('wakeLock' in navigator && !wakeLockRef.current) {
        const lock = await navigator.wakeLock.request('screen');
        wakeLockRef.current = lock;
        setWakeLockActive(true);
        lock.addEventListener?.('release', () => {
          wakeLockRef.current = null;
          setWakeLockActive(false);
        });
      }
    } catch {
      // Wake Lock not permitted or unsupported on this device.
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    try { wakeLockRef.current?.release?.(); } catch {}
    wakeLockRef.current = null;
    setWakeLockActive(false);
  }, []);

  const clearTimers = useCallback(() => {
    if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    if (heartbeatTimerRef.current) { clearInterval(heartbeatTimerRef.current); heartbeatTimerRef.current = null; }
  }, []);

  const teardownNetwork = useCallback(() => {
    manualLeaveRef.current = true;
    clearTimers();
    releaseWakeLock();
    Object.values(connsRef.current).forEach((c) => { try { c?.close(); } catch {} });
    connsRef.current = {};
    setLinkedPeersCount(0);
    try { hostConnRef.current?.close(); } catch {}
    hostConnRef.current = null;
    const oldPeer = peerRef.current;
    peerRef.current = null;
    try { oldPeer?.destroy(); } catch {}
  }, [clearTimers, releaseWakeLock]);

  useEffect(() => {
    sfx.enabled = !!settings.soundEnabled;
    saveJSON(SETTINGS_KEY, settings);
  }, [settings]);

  useEffect(() => {
    saveJSON(CUSTOM_ROLES_KEY, customRoles);
  }, [customRoles]);

  useEffect(() => {
    if (!roomCode) return;
    setNotesText(loadJSON(`${NOTES_PREFIX}${roomCode}`, '') || '');
    setSuspectTags(loadJSON(`${SUSPECTS_PREFIX}${roomCode}`, {}) || {});
  }, [roomCode]);

  const updateNotes = (val) => {
    setNotesText(val);
    if (roomCode) saveJSON(`${NOTES_PREFIX}${roomCode}`, val);
  };

  const cycleSuspectTag = (tid) => {
    const order = ['', 'Safe', 'Suspect', 'PB?', 'SK?', 'Jester?'];
    const cur = suspectTags[tid] || '';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    const updated = { ...suspectTags, [tid]: next };
    setSuspectTags(updated);
    if (roomCode) saveJSON(`${SUSPECTS_PREFIX}${roomCode}`, updated);
  };

  useEffect(() => () => {
    teardownNetwork();
    if (botTimerRef.current) clearTimeout(botTimerRef.current);
  }, [teardownNetwork]);

  // Broadcast helpers using fresh refs
  const syncAll = useCallback((eng) => {
    if (!eng) return;
    const pState = buildPublicState(eng);
    setPub(pState);
    setPriv(buildPrivateState(eng, sessionId));

    Object.entries(connsRef.current).forEach(([peerSid, conn]) => {
      if (conn && conn.open) {
        try {
          conn.send({
            type: 'state',
            publicState: pState,
            privateState: buildPrivateState(eng, peerSid),
          });
        } catch {}
      }
    });
  }, [sessionId]);

  const syncLobby = useCallback((code, playersList, s, cr) => {
    Object.values(connsRef.current).forEach((conn) => {
      if (conn && conn.open) {
        try {
          conn.send({ type: 'lobby', roomCode: code, players: playersList, settings: s, customRoles: cr });
        } catch {}
      }
    });
  }, []);

  // Host PeerJS connection starter (NEVER falls back to fake local/bot mode!)
  const startHostPeer = useCallback((code, idAttempt = 0) => {
    manualLeaveRef.current = false;
    clearTimers();
    const prevPeer = peerRef.current;
    peerRef.current = null;
    try { prevPeer?.destroy(); } catch {}

    setConnStatus(idAttempt > 0 ? 'reconnecting' : 'connecting');
    setConnError(idAttempt > 0 ? `Room code was taken — retrying with ${code}...` : '');

    let peer;
    try {
      peer = new Peer(`${PEER_PREFIX}${code.toLowerCase()}`, {
        debug: 1,
        secure: true,
        config: PEER_ICE_CONFIG,
      });
    } catch (e) {
      setConnStatus('error');
      setConnError(describePeerError(e));
      return;
    }

    peerRef.current = peer;

    peer.on('open', () => {
      if (peerRef.current !== peer) return;
      hostNetRetriesRef.current = 0;
      setConnStatus('open');
      setConnError('');
      requestWakeLock();
      showMsg(`Room ${code} is online and ready for players!`);

      // Heartbeat keeps signaling / data channels warm across mobile routers
      if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = setInterval(() => {
        if (peerRef.current !== peer) return;
        Object.values(connsRef.current).forEach((c) => {
          if (c && c.open) {
            try { c.send({ type: 'ping', t: Date.now() }); } catch {}
          }
        });
        if (peer.disconnected && !peer.destroyed && !manualLeaveRef.current) {
          try { peer.reconnect(); } catch {}
        }
      }, HEARTBEAT_MS);
    });

    peer.on('disconnected', () => {
      if (peerRef.current !== peer || manualLeaveRef.current) return;
      setConnStatus('reconnecting');
      setConnError('Matchmaking connection paused — reconnecting...');
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        if (peerRef.current === peer && !peer.destroyed && peer.disconnected) {
          try { peer.reconnect(); } catch {}
        }
      }, 1500);
    });

    peer.on('error', (err) => {
      if (peerRef.current !== peer || manualLeaveRef.current) return;

      // Global room code collision? Auto-pick a fresh 5-char code if match hasn't begun
      if (err?.type === 'unavailable-id' && !engineRef.current && idAttempt < MAX_HOST_ID_RETRIES) {
        const freshCode = genCode(5);
        roomCodeRef.current = freshCode;
        setRoomCode(freshCode);
        saveJSON(SESSION_KEY, { sessionId, name: playerNameRef.current || 'Host', roomCode: freshCode });
        retryTimerRef.current = setTimeout(() => startHostPeer(freshCode, idAttempt + 1), 600);
        return;
      }

      // Transient network / socket / server hiccup? Auto-reconnect without kicking to offline mode
      if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err?.type)) {
        if (hostNetRetriesRef.current < MAX_HOST_NET_RETRIES) {
          hostNetRetriesRef.current += 1;
          setConnStatus('reconnecting');
          setConnError(`${describePeerError(err)} (Attempt ${hostNetRetriesRef.current}/${MAX_HOST_NET_RETRIES})`);
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            if (peerRef.current !== peer || manualLeaveRef.current) return;
            if (!peer.destroyed && peer.disconnected) {
              try { peer.reconnect(); } catch { startHostPeer(roomCodeRef.current, MAX_HOST_ID_RETRIES); }
            } else {
              startHostPeer(roomCodeRef.current, MAX_HOST_ID_RETRIES);
            }
          }, 1800 * hostNetRetriesRef.current);
          return;
        }
      }

      setConnStatus('error');
      setConnError(describePeerError(err));
      showMsg(describePeerError(err));
    });

    peer.on('connection', (conn) => {
      if (peerRef.current !== peer) return;

      conn.on('open', () => {
        refreshLinkedCount();
      });

      conn.on('close', () => {
        const sid = conn._btSessionId;
        if (sid && connsRef.current[sid] === conn) {
          delete connsRef.current[sid];
        }
        refreshLinkedCount();
      });

      conn.on('error', () => {
        const sid = conn._btSessionId;
        if (sid && connsRef.current[sid] === conn) {
          delete connsRef.current[sid];
        }
        refreshLinkedCount();
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') {
          try { conn.send({ type: 'pong' }); } catch {}
          return;
        }
        if (msg.type === 'pong') return;

        if (msg.type === 'join' && msg.sessionId) {
          const prevConn = connsRef.current[msg.sessionId];
          if (prevConn && prevConn !== conn) {
            try { prevConn.close(); } catch {}
          }
          conn._btSessionId = msg.sessionId;
          connsRef.current[msg.sessionId] = conn;
          refreshLinkedCount();

          if (engineRef.current) {
            const inMatch = engineRef.current.players.some((p) => p.sessionId === msg.sessionId);
            if (inMatch) {
              try {
                conn.send({
                  type: 'state',
                  publicState: buildPublicState(engineRef.current),
                  privateState: buildPrivateState(engineRef.current, msg.sessionId),
                });
              } catch {}
            } else {
              try {
                conn.send({ type: 'notice', message: 'A match is already in progress in this room.' });
              } catch {}
            }
            return;
          }

          const prevList = lobbyPlayersRef.current;
          const exists = prevList.find((p) => p.sessionId === msg.sessionId);
          const nextList = exists
            ? prevList.map((p) => (p.sessionId === msg.sessionId ? { ...p, name: msg.name || p.name } : p))
            : [...prevList, { sessionId: msg.sessionId, name: msg.name || 'Guest', isHost: false, isBot: false }];
          lobbyPlayersRef.current = nextList;
          setLobbyPlayers(nextList);
          syncLobby(roomCodeRef.current, nextList, settingsRef.current, customRolesRef.current);
        } else if (msg.type === 'action' && engineRef.current && msg.sessionId) {
          processAction(engineRef.current, msg.sessionId, msg.action);
          syncAll(engineRef.current);
        }
      });
    });
  }, [clearTimers, refreshLinkedCount, requestWakeLock, sessionId, showMsg, syncAll, syncLobby]);

  // Guest PeerJS connector (uses JSON serialization for iOS Safari + retries + timeout!)
  const connectAsGuest = useCallback((cleanName, code, attempt = 1) => {
    manualLeaveRef.current = false;
    clearTimers();
    const prevConn = hostConnRef.current;
    hostConnRef.current = null;
    try { prevConn?.close(); } catch {}
    const prevPeer = peerRef.current;
    peerRef.current = null;
    try { prevPeer?.destroy(); } catch {}

    setConnStatus(attempt > 1 ? 'reconnecting' : 'connecting');
    setConnError(attempt > 1 ? `Reconnecting to ${code} (attempt ${attempt}/${MAX_JOIN_RETRIES})...` : '');

    let attemptSettled = false;
    const failOrRetry = (errLike) => {
      if (attemptSettled || manualLeaveRef.current) return;
      attemptSettled = true;
      clearTimers();
      const friendly = describePeerError(errLike);
      if (attempt < MAX_JOIN_RETRIES) {
        setConnStatus('reconnecting');
        setConnError(`${friendly} Retrying (${attempt + 1}/${MAX_JOIN_RETRIES})...`);
        retryTimerRef.current = setTimeout(() => {
          connectAsGuest(cleanName, code, attempt + 1);
        }, 1600);
      } else {
        setConnStatus('error');
        setConnError(friendly);
        showMsg(friendly);
      }
    };

    let peer;
    try {
      peer = new Peer(undefined, {
        debug: 1,
        secure: true,
        config: PEER_ICE_CONFIG,
      });
    } catch (e) {
      failOrRetry(e);
      return;
    }

    peerRef.current = peer;

    // Overall timeout catches silent WebRTC ICE hangs on mobile networks
    retryTimerRef.current = setTimeout(() => {
      if (!hostConnRef.current?.open) {
        failOrRetry({ message: 'Connection timed out reaching the Host phone.' });
      }
    }, JOIN_TIMEOUT_MS);

    peer.on('open', () => {
      if (peerRef.current !== peer || manualLeaveRef.current) return;
      let conn;
      try {
        conn = peer.connect(`${PEER_PREFIX}${code.toLowerCase()}`, {
          reliable: true,
          serialization: 'json',
        });
      } catch (e) {
        failOrRetry(e);
        return;
      }

      hostConnRef.current = conn;

      conn.on('open', () => {
        if (peerRef.current !== peer || manualLeaveRef.current) return;
        attemptSettled = true;
        if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
        setConnStatus('open');
        setConnError('');
        if (modeRef.current === 'home') setMode('lobby');
        try {
          conn.send({ type: 'join', sessionId, name: cleanName });
        } catch {}

        if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = setInterval(() => {
          if (hostConnRef.current === conn && conn.open) {
            try { conn.send({ type: 'ping', t: Date.now() }); } catch {}
          }
        }, HEARTBEAT_MS);
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') {
          try { conn.send({ type: 'pong' }); } catch {}
          return;
        }
        if (msg.type === 'pong') return;
        if (msg.type === 'notice' && msg.message) {
          showMsg(msg.message);
          return;
        }
        if (msg.type === 'lobby') {
          setLobbyPlayers(msg.players || []);
          lobbyPlayersRef.current = msg.players || [];
          if (msg.settings) { setSettings(msg.settings); settingsRef.current = msg.settings; }
          if (msg.customRoles) { setCustomRoles(msg.customRoles); customRolesRef.current = msg.customRoles; }
          setMode('lobby');
        } else if (msg.type === 'state') {
          setPub(msg.publicState);
          setPriv(msg.privateState);
          setMode('game');
        }
      });

      conn.on('close', () => {
        if (peerRef.current !== peer || manualLeaveRef.current) return;
        if (heartbeatTimerRef.current) { clearInterval(heartbeatTimerRef.current); heartbeatTimerRef.current = null; }
        if (attemptSettled) {
          // Dropped after successfully connecting — auto reconnect!
          attemptSettled = false;
          failOrRetry({ message: 'Disconnected from Host.' });
        }
      });

      conn.on('error', (err) => {
        if (peerRef.current !== peer || manualLeaveRef.current) return;
        failOrRetry(err);
      });
    });

    peer.on('disconnected', () => {
      if (peerRef.current !== peer || manualLeaveRef.current) return;
      if (!peer.destroyed) {
        try { peer.reconnect(); } catch {}
      }
    });

    peer.on('error', (err) => {
      if (peerRef.current !== peer || manualLeaveRef.current) return;
      failOrRetry(err);
    });
  }, [clearTimers, sessionId, showMsg]);

  // Auto-reconnect & restore Wake Lock whenever a phone returns from texting/backgrounding
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || manualLeaveRef.current || modeRef.current === 'home') return;
      if (isHostRef.current) {
        requestWakeLock();
        const peer = peerRef.current;
        if (!peer || peer.destroyed) {
          if (roomCodeRef.current) startHostPeer(roomCodeRef.current, MAX_HOST_ID_RETRIES);
        } else if (peer.disconnected) {
          setConnStatus('reconnecting');
          try { peer.reconnect(); } catch {}
        }
      } else if (roomCodeRef.current && (!hostConnRef.current || !hostConnRef.current.open)) {
        connectAsGuest(playerNameRef.current || 'Player', roomCodeRef.current, 1);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [connectAsGuest, requestWakeLock, startHostPeer]);

  // Clear CL mismatch after 1.3s automatically on Host
  useEffect(() => {
    if (!isHost || !engineRef.current) return;
    const eng = engineRef.current;
    if (eng.phase === 'challenge' && eng.challenge?.type === 'CL' && eng.challenge.mismatchPair) {
      const t = setTimeout(() => {
        if (engineRef.current?.challenge?.mismatchPair) {
          processAction(engineRef.current, sessionId, { type: 'CL_CLEAR_MISMATCH' });
          syncAll(engineRef.current);
        }
      }, 1300);
      return () => clearTimeout(t);
    }
  }, [pub?.seq, isHost, sessionId, syncAll]);

  // Night countdown timer on Host
  useEffect(() => {
    if (!isHost || pub?.phase !== 'night' || !pub?.nightDeadline) return;
    const interval = setInterval(() => {
      if (engineRef.current?.phase === 'night' && Date.now() >= (engineRef.current?.nightDeadline || Infinity)) {
        processAction(engineRef.current, sessionId, { type: 'FORCE_RESOLVE_NIGHT' });
        syncAll(engineRef.current);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [isHost, pub?.phase, pub?.nightDeadline, sessionId, syncAll]);

  // Automated Smart Bot runner (Host only)
  useEffect(() => {
    if (!isHost || !pub || pub.phase === 'gameover') return;
    const eng = engineRef.current;
    if (!eng) return;

    const delay = BOT_DELAY_MS[settings.botSpeed] || 900;
    const runNextBot = () => {
      const cur = engineRef.current;
      if (!cur || cur.winner) return;

      if (cur.phase === 'morning') {
        const sid = cur.pendingExchange ? cur.pendingExchange.toId : cur.morningOrder[cur.morningIdx];
        const p = cur.players.find((x) => x.sessionId === sid);
        if (p?.isBot) {
          const act = pickBotMorningAction(cur, sid);
          if (act) { processAction(cur, sid, act); syncAll(cur); }
        }
      } else if (cur.phase === 'afternoon') {
        const elig = getEligibleAfternoonVoters(cur).map((p) => p.sessionId);
        const pendingBot = cur.players.find((p) => p.isBot && elig.includes(p.sessionId) && !cur.votes[p.sessionId]);
        if (pendingBot) {
          processAction(cur, pendingBot.sessionId, pickBotAfternoonVote(cur, pendingBot.sessionId));
          syncAll(cur);
        }
      } else if (cur.phase === 'challenge' && cur.challenge) {
        const sid = getCurrentTurnSessionId(cur);
        const p = cur.players.find((x) => x.sessionId === sid);
        if (p?.isBot) {
          const act = pickBotChallengeAction(cur, sid);
          if (act) { processAction(cur, sid, act); syncAll(cur); }
        }
      } else if (cur.phase === 'night') {
        const needed = getNightParticipants(cur);
        const pendingBot = cur.players.find((p) => p.isBot && needed.includes(p.sessionId) && !cur.nightReady.includes(p.sessionId));
        if (pendingBot) {
          processAction(cur, pendingBot.sessionId, pickBotNightAction(cur, pendingBot.sessionId));
          syncAll(cur);
        }
      }
    };

    if (botTimerRef.current) clearTimeout(botTimerRef.current);
    botTimerRef.current = setTimeout(runNextBot, delay);
    return () => { if (botTimerRef.current) clearTimeout(botTimerRef.current); };
  }, [isHost, pub, settings.botSpeed, syncAll]);

  // Victory sound + Jester instant execution scene alerts
  useEffect(() => {
    if (!pub) return;
    if (pub.lastJesterEvent && pub.lastJesterEvent.seq > lastJesterSeqRef.current) {
      lastJesterSeqRef.current = pub.lastJesterEvent.seq;
      setJesterPopup(pub.lastJesterEvent);
      playVictorySound('jester');
    }
    if (pub.phase === 'gameover' && pub.winner && lastWinPlayedRef.current !== `${pub.roomCode}_${pub.winner}`) {
      lastWinPlayedRef.current = `${pub.roomCode}_${pub.winner}`;
      setShowJesterEncore(false);
      playVictorySound(pub.winner);
    }
  }, [pub]);

  const isMyTurn = useMemo(() => {
    if (!pub || pub.phase === 'gameover') return false;
    if (pub.activeTurnId === sessionId) return true;
    if (pub.phase === 'afternoon' && (pub.eligibleVoterIds || []).includes(sessionId) && !(pub.votedIds || []).includes(sessionId)) return true;
    if (pub.phase === 'night' && (pub.nightParticipantIds || []).includes(sessionId) && !(pub.nightReadyIds || []).includes(sessionId)) return true;
    return false;
  }, [pub, sessionId]);

  const activeTurnName = useMemo(() => {
    if (!pub || !pub.activeTurnId) return '';
    return pub.players.find((p) => p.sessionId === pub.activeTurnId)?.name || 'Player';
  }, [pub]);

  useEffect(() => {
    const key = isMyTurn ? `${pub?.phase}_${pub?.day}_${pub?.seq}_me` : '';
    if (isMyTurn && lastTurnAlertRef.current !== key && pub?.phase !== 'night') {
      lastTurnAlertRef.current = key;
      sfx.yourTurn();
    }
  }, [isMyTurn, pub?.phase, pub?.day, pub?.seq]);

  useEffect(() => {
    if (priv?.skJustUnlocked) {
      sfx.killUnlock();
      showMsg('KILL UNLOCKED! Choose a living target during Night Phase.');
    }
  }, [priv?.skJustUnlocked, showMsg]);

  const sendAction = useCallback((action) => {
    if (isHost) {
      if (!engineRef.current) return;
      processAction(engineRef.current, sessionId, action);
      syncAll(engineRef.current);
    } else if (hostConnRef.current?.open) {
      hostConnRef.current.send({ type: 'action', sessionId, action });
    } else {
      showMsg('Lost link to Host — tap Reconnect.');
    }
  }, [isHost, sessionId, syncAll, showMsg]);

  // Host Create Sanctuary
  const handleHostCreate = () => {
    const cleanName = playerName.trim() || 'Host';
    const code = genCode(5);
    saveJSON(SESSION_KEY, { sessionId, name: cleanName, roomCode: code });
    setPlayerName(cleanName);
    playerNameRef.current = cleanName;
    setRoomCode(code);
    roomCodeRef.current = code;
    setIsHost(true);
    isHostRef.current = true;
    const initialList = [{ sessionId, name: cleanName, isHost: true, isBot: false }];
    lobbyPlayersRef.current = initialList;
    setLobbyPlayers(initialList);
    setMode('lobby');
    startHostPeer(code, 0);
  };

  // Client Join Sanctuary
  const handleJoinRoom = () => {
    const cleanName = playerName.trim() || 'Player';
    const code = joinCode.trim().toUpperCase().slice(0, 5);
    if (code.length < 4) { showMsg('Enter a valid 5-character room code.'); return; }
    saveJSON(SESSION_KEY, { sessionId, name: cleanName, roomCode: code });
    setPlayerName(cleanName);
    playerNameRef.current = cleanName;
    setRoomCode(code);
    roomCodeRef.current = code;
    setIsHost(false);
    isHostRef.current = false;
    connectAsGuest(cleanName, code, 1);
  };

  const handleManualReconnect = () => {
    if (isHost) {
      hostNetRetriesRef.current = 0;
      startHostPeer(roomCodeRef.current, MAX_HOST_ID_RETRIES);
    } else {
      connectAsGuest(playerNameRef.current || 'Player', roomCodeRef.current || joinCode.trim().toUpperCase(), 1);
    }
  };

  const handleLeaveToHome = () => {
    teardownNetwork();
    engineRef.current = null;
    setPub(null);
    setPriv(null);
    setLobbyPlayers([]);
    lobbyPlayersRef.current = [];
    setConnStatus('idle');
    setConnError('');
    setShowHostDrawer(false);
    setMode('home');
  };

  // Lobby Bots & Settings helpers (broadcast cleanly outside updaters!)
  const botNames = ['Alden', 'Bram', 'Clara', 'Dorian', 'Evelyn', 'Freya', 'Gideon', 'Helena', 'Isolde', 'Julian', 'Kael'];
  const updateLobbyPlayers = (next) => {
    lobbyPlayersRef.current = next;
    setLobbyPlayers(next);
    if (isHost && roomCodeRef.current) {
      syncLobby(roomCodeRef.current, next, settingsRef.current, customRolesRef.current);
    }
  };

  const addBot = () => {
    const prev = lobbyPlayersRef.current;
    if (prev.length >= settingsRef.current.maxPlayers) return;
    const used = new Set(prev.map((p) => p.name));
    const pick = botNames.find((n) => !used.has(`${n} (Bot)`)) || `Bot ${prev.length + 1}`;
    updateLobbyPlayers([...prev, { sessionId: uid('bot'), name: `${pick} (Bot)`, isHost: false, isBot: true }]);
  };

  const fillBotsTo4 = () => {
    const next = [...lobbyPlayersRef.current];
    const targetMin = Math.max(4, settingsRef.current.minPlayers);
    while (next.length < targetMin) {
      const used = new Set(next.map((p) => p.name));
      const pick = botNames.find((n) => !used.has(`${n} (Bot)`)) || `Bot ${next.length + 1}`;
      next.push({ sessionId: uid('bot'), name: `${pick} (Bot)`, isHost: false, isBot: true });
    }
    updateLobbyPlayers(next);
  };

  const removePlayer = (sid) => {
    const next = lobbyPlayersRef.current.filter((p) => p.sessionId !== sid || p.isHost);
    updateLobbyPlayers(next);
  };

  const applySettings = (next) => {
    settingsRef.current = next;
    setSettings(next);
    if (isHost && roomCodeRef.current) {
      syncLobby(roomCodeRef.current, lobbyPlayersRef.current, next, customRolesRef.current);
    }
  };

  const patchSetting = (key, val) => {
    applySettings({ ...settingsRef.current, [key]: val });
  };

  const patchDeckCount = (key, val) => {
    applySettings({
      ...settingsRef.current,
      deckCounts: { ...settingsRef.current.deckCounts, [key]: Math.max(0, Number(val) || 0) },
    });
  };

  const patchCustomRoleCount = (roleKey, val) => {
    applySettings({
      ...settingsRef.current,
      customRoleCounts: { ...(settingsRef.current.customRoleCounts || {}), [roleKey]: Math.max(0, Number(val) || 0) },
    });
  };

  const startGame = () => {
    const playersList = lobbyPlayersRef.current;
    if (playersList.length < Math.max(4, settingsRef.current.minPlayers)) {
      showMsg(`Need at least ${Math.max(4, settingsRef.current.minPlayers)} players to start!`);
      return;
    }
    lastWinPlayedRef.current = '';
    const eng = createInitialEngine(roomCodeRef.current, playersList, settingsRef.current, customRolesRef.current);
    engineRef.current = eng;
    setMode('game');
    setActiveTab('role');
    setRevealRole(false);
    setRevealHand(false);
    syncAll(eng);
  };

  const returnToLobby = () => {
    engineRef.current = null;
    setPub(null);
    setPriv(null);
    setMode('lobby');
    setShowHostDrawer(false);
    syncLobby(roomCodeRef.current, lobbyPlayersRef.current, settingsRef.current, customRolesRef.current);
  };

  const copyInviteLink = () => {
    try {
      const base = `${window.location.origin}${window.location.pathname}`;
      const url = `${base}?room=${roomCode}`;
      navigator.clipboard?.writeText(url);
      showMsg(`Invite link copied for room ${roomCode}!`);
    } catch {
      showMsg(`Share room code: ${roomCode}`);
    }
  };

  // Role Builder Save / Edit / Delete
  const parsedRb = useMemo(() => {
    const p = parseRoleDSL(rbScript);
    p.faction = normalizeFaction(p.faction || rbFaction);
    return p;
  }, [rbScript, rbFaction]);

  const handleSaveCustomRole = () => {
    const finalName = rbName.trim() || parsedRb.name || 'Custom Role';
    if (BUILTIN_ROLES[finalName]) {
      showMsg('Choose a name different from built-in roles.');
      return;
    }
    const id = rbId || slugify(finalName);
    const updatedScript = rbScript
      .replace(/^ROLE\s+.*$/m, `ROLE "${finalName}"`)
      .replace(/^FACTION\s+.*$/m, `FACTION ${rbFaction}`);
    const entry = {
      id,
      name: finalName,
      faction: rbFaction,
      icon: rbIcon,
      color: rbColor,
      dslScript: updatedScript.includes('ROLE ') ? updatedScript : `ROLE "${finalName}"\nFACTION ${rbFaction}\n${updatedScript}`,
      basicIdea: parsedRb.basicIdea,
      winCondition: parsedRb.winCondition || FACTION_META[rbFaction].defaultWin,
    };
    const prev = customRolesRef.current;
    const next = prev.some((r) => r.id === id) ? prev.map((r) => (r.id === id ? entry : r)) : [...prev, entry];
    customRolesRef.current = next;
    setCustomRoles(next);
    if (isHost && roomCodeRef.current) syncLobby(roomCodeRef.current, lobbyPlayersRef.current, settingsRef.current, next);
    setRbId(null);
    setRbName('');
    showMsg(`Saved custom role "${finalName}"!`);
  };

  const myPlayer = pub?.players?.find((p) => p.sessionId === sessionId);
  const myRoleDetails = useMemo(() => {
    if (!pub || !priv) return null;
    return getRoleDetails({ customRoles: pub.customRoles }, priv.role, pub.settings);
  }, [pub, priv]);

  const reqQuarantines = pub ? getRequiredQuarantines(pub.settings, pub.pbInitialCount) : 1;
  const qPlayer = pub?.players?.find((p) => p.sessionId === pub.quarantinedId);
  const canExecuteNow = !!(qPlayer && qPlayer.alive && qPlayer.quarantineCount >= reqQuarantines);

  const mainDeckTotal = MAIN_CARD_DEFS.reduce((acc, d) => acc + Math.max(0, Number(settings.deckCounts?.[d.key] || 0)), 0);
  const pbDeckTotal = PB_CARD_DEFS.reduce((acc, d) => acc + Math.max(0, Number(settings.deckCounts?.[d.key] || 0)), 0);
  const allLiving = pub?.players?.filter((p) => p.alive) || [];
  const livingOthers = allLiving.filter((p) => p.sessionId !== sessionId);

  const customNightAbilities = useMemo(() => {
    if (!pub || !priv) return [];
    const cr = (pub.customRoles || []).find((r) => r.name === priv.role);
    if (!cr) return [];
    const parsed = cr.dslScript ? parseRoleDSL(cr.dslScript) : cr;
    return (parsed.abilities || []).filter((ab) => ab.phase === 'night');
  }, [pub, priv]);

  const statusColor = connStatus === 'open' ? '#7ef2be' : connStatus === 'error' ? '#ff96a1' : '#8ce0ff';
  const statusText = connStatus === 'open'
    ? (isHost ? `● Online · ${linkedPeersCount} phone${linkedPeersCount === 1 ? '' : 's'} linked${wakeLockActive ? ' · Awake' : ''}` : '● Connected to Host')
    : connStatus === 'reconnecting'
      ? '● Reconnecting...'
      : connStatus === 'connecting'
        ? '● Connecting...'
        : connStatus === 'error'
          ? '● Connection Error'
          : '● Idle';

  /* --------------------------------------------------------------------------
     UI RENDERING: PERSISTENT TOP TURN BANNER
     -------------------------------------------------------------------------- */
  const renderTurnBanner = () => {
    if (mode !== 'game' || !pub || pub.phase === 'gameover') return null;
    if (isMyTurn) {
      let jumpHint = 'Complete your turn below';
      if (pub.phase === 'morning') jumpHint = pub.pendingExchange?.toId === sessionId ? 'Respond to card trade!' : 'Tap Hand tab to play a card';
      else if (pub.phase === 'afternoon') jumpHint = 'Tap Table tab to cast your vote';
      else if (pub.phase === 'challenge') jumpHint = 'Tap Table tab to play Challenge';
      else if (pub.phase === 'night') jumpHint = 'Tap Hand/Duties to submit Night action';
      return (
        <div
          className="fixed top-0 left-0 right-0 z-[120] px-3 py-2 text-center border-b-2 bt-pulse-red"
          style={{ background: 'linear-gradient(90deg, #7a0c18, #b01728, #7a0c18)', borderColor: '#ff96a1' }}
        >
          <div className="text-sm sm:text-base font-black tracking-wide uppercase" style={{ color: '#fff8ee' }}>
            IT IS YOUR TURN!
          </div>
          <div className="text-[11px] font-bold" style={{ color: '#ffe4e8' }}>{jumpHint}</div>
        </div>
      );
    }

    let label = `Waiting on ${pub.phase === 'night' ? `${Math.max(0, pub.nightParticipantIds.length - pub.nightReadyIds.length)} players (Night)` : `${Math.max(0, pub.eligibleVoterIds.length - pub.votedIds.length)} votes`}`;
    if (activeTurnName) label = `It is ${activeTurnName}'s turn`;
    return (
      <div
        className="fixed top-0 left-0 right-0 z-[120] px-3 py-1.5 text-center border-b"
        style={{ backgroundColor: '#2d0c14', borderColor: '#ff7d87' }}
      >
        <div className="text-xs sm:text-sm font-extrabold tracking-wide" style={{ color: '#ff8a95' }}>
          {label}
        </div>
      </div>
    );
  };

  /* --------------------------------------------------------------------------
     HOME SCREEN
     -------------------------------------------------------------------------- */
  if (mode === 'home') {
    const busyJoining = connStatus === 'connecting' || connStatus === 'reconnecting';
    return (
      <div className="min-h-screen bt-bg text-[#f6eedb] px-4 py-8 flex items-center justify-center">
        <GlobalStyles />
        <div className="w-full max-w-md space-y-5 relative">
          {toast && (
            <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[150] px-4 py-2 rounded-xl border text-xs font-bold shadow-xl" style={{ backgroundColor: '#1e1826', borderColor: '#f8d36f', color: '#fff8e6' }}>
              {toast}
            </div>
          )}
          <div className="text-center space-y-2">
            <GameEmblem className="w-24 h-24 mx-auto drop-shadow-2xl" />
            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-widest text-[#f8d36f]">
              BLACK THRESHOLD
            </h1>
            <p className="font-lore text-base text-[#ddd3c0]">
              A gothic social deduction card game for 4–12 phones around one table.
            </p>
          </div>

          <div className="bt-panel rounded-3xl p-5 space-y-4 relative overflow-hidden">
            <CornerFiligree pos="tl" /><CornerFiligree pos="tr" /><CornerFiligree pos="bl" /><CornerFiligree pos="br" />
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#f8d36f] mb-1">Your Name</label>
              <input
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="e.g., Sam, Mom, Elena..."
                maxLength={20}
                className="w-full rounded-xl px-3.5 py-3 text-sm font-semibold border bt-input"
              />
            </div>

            <button disabled={busyJoining} onClick={handleHostCreate} className="w-full py-3.5 rounded-2xl btn-gold text-sm font-black tracking-wide uppercase shadow-lg">
              Create Sanctuary (Host)
            </button>

            <div className="flex items-center gap-2 text-[11px] text-[#c4b9a6] font-bold uppercase tracking-widest">
              <span className="h-px flex-1 bg-[#4d3e5e]" />or join game<span className="h-px flex-1 bg-[#4d3e5e]" />
            </div>

            <div className="flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
                placeholder="CODE"
                className="flex-1 rounded-xl px-3 py-3 text-center font-mono text-base font-black tracking-widest uppercase border bt-input"
              />
              <button disabled={busyJoining} onClick={handleJoinRoom} className="px-6 py-3 rounded-xl btn-emerald text-sm font-black uppercase">
                {busyJoining ? 'Joining...' : 'Join'}
              </button>
            </div>

            {(busyJoining || connStatus === 'error') && (
              <div
                className="rounded-2xl p-3 border text-xs space-y-2"
                style={{
                  backgroundColor: connStatus === 'error' ? '#420810' : '#10344d',
                  borderColor: connStatus === 'error' ? '#ff7d87' : '#8ce0ff',
                  color: '#fff8ee',
                }}
              >
                <div className="font-bold">{connStatus === 'error' ? 'Connection Failed' : statusText}</div>
                {connError && <div className="text-[11px] text-[#ffe4e8] leading-snug">{connError}</div>}
                {busyJoining && (
                  <button onClick={handleLeaveToHome} className="px-3 py-1.5 rounded-lg btn-ghost text-[11px] font-bold">
                    Cancel
                  </button>
                )}
              </div>
            )}

            <p className="text-[11px] text-center text-[#c4b9a6]">
              Tip: Keep everyone on the same Wi-Fi with VPN / Private Relay turned off.
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* --------------------------------------------------------------------------
     LOBBY SCREEN
     -------------------------------------------------------------------------- */
  if (mode === 'lobby') {
    const canStart = lobbyPlayers.length >= Math.max(4, settings.minPlayers);
    return (
      <div className="min-h-screen bt-bg text-[#f6eedb] pb-28 px-3 pt-4">
        <GlobalStyles />
        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[150] px-4 py-2 rounded-xl border text-xs font-bold shadow-xl" style={{ backgroundColor: '#1e1826', borderColor: '#f8d36f', color: '#fff8e6' }}>
            {toast}
          </div>
        )}

        <div className="max-w-2xl mx-auto space-y-4">
          {/* Header Bar */}
          <div className="bt-panel rounded-2xl p-4 space-y-2.5 relative overflow-hidden">
            <CornerFiligree pos="tl" /><CornerFiligree pos="tr" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-[#c4b9a6]">Sanctuary Room Code</div>
                <div className="font-mono text-3xl font-black tracking-widest text-[#f8d36f] leading-none mt-1">{roomCode}</div>
                <div className="text-[11px] mt-1 font-bold" style={{ color: statusColor }}>{statusText}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {connStatus !== 'open' && (
                  <button onClick={handleManualReconnect} className="px-3.5 py-2 rounded-xl btn-emerald text-xs font-black">
                    Reconnect
                  </button>
                )}
                <button onClick={copyInviteLink} className="px-3.5 py-2 rounded-xl btn-sapphire text-xs font-black flex items-center gap-1.5">
                  <SigilIcon name="copy" className="w-4 h-4" /> Link
                </button>
                <button onClick={() => setShowRulesModal(true)} className="px-3 py-2 rounded-xl btn-ghost text-xs font-bold">
                  Rules
                </button>
                <button onClick={handleLeaveToHome} className="px-3 py-2 rounded-xl btn-ghost text-xs font-bold">
                  Leave
                </button>
              </div>
            </div>

            {connError && (
              <div className="rounded-xl px-3 py-2 border text-[11px] font-semibold" style={{
                backgroundColor: connStatus === 'error' ? '#420810' : '#10344d',
                borderColor: connStatus === 'error' ? '#ff7d87' : '#8ce0ff',
                color: '#fff8ee',
              }}>
                {connError}
                {connStatus === 'error' && (
                  <span className="block mt-1 text-[#ffe4e8]">
                    Try disabling VPN/iCloud Private Relay, avoiding Guest Wi-Fi, and keeping the Host screen open.
                  </span>
                )}
              </div>
            )}

            {isHost && connStatus === 'open' && (
              <div className="text-[10px] text-[#c4b9a6]">
                Keep this Host screen awake & unlocked while family joins with code <span className="font-mono font-bold text-[#f8d36f]">{roomCode}</span>.
              </div>
            )}
          </div>

          {/* Players List + Optional Bots */}
          <div className="bt-panel rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-black uppercase tracking-wider text-[#f8d36f]">
                Seated Players ({lobbyPlayers.length}/{settings.maxPlayers})
              </h2>
              {isHost && (
                <div className="flex gap-1.5">
                  <button onClick={fillBotsTo4} className="px-3 py-1.5 rounded-lg btn-violet text-[11px] font-black">
                    Fill to 4
                  </button>
                  <button onClick={addBot} className="px-3 py-1.5 rounded-lg btn-ghost text-[11px] font-bold">
                    + Bot
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {lobbyPlayers.map((p) => {
                const liveLinked = p.isHost || p.isBot || !isHost || !!connsRef.current[p.sessionId]?.open;
                return (
                  <div key={p.sessionId} className="bt-card rounded-xl px-3 py-2 flex items-center justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#f6eedb] truncate">{p.name}</div>
                      <div className="text-[10px] font-semibold" style={{
                        color: p.isHost ? '#f8d36f' : p.isBot ? '#dfbeff' : liveLinked ? '#7ef2be' : '#ff96a1',
                      }}>
                        {p.isHost ? 'Host' : p.isBot ? 'Smart Bot' : liveLinked ? 'Phone ●' : 'Reconnecting'}
                      </div>
                    </div>
                    {isHost && !p.isHost && (
                      <button onClick={() => removePlayer(p.sessionId)} className="text-xs font-black px-1.5 py-0.5 rounded bg-[#420810] text-[#ff96a1]">×</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Customization Tabs */}
          <div className="flex overflow-x-auto gap-1.5 pb-1">
            {[
              { id: 'roles', label: 'Roles' },
              { id: 'rules', label: 'Rules' },
              { id: 'decks', label: `Decks (${mainDeckTotal}/${pbDeckTotal})` },
              { id: 'challenges', label: 'Challenges' },
              { id: 'builder', label: 'Role Builder' },
              { id: 'presets', label: 'Presets' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setLobbyTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 border ${lobbyTab === t.id ? 'btn-gold' : 'btn-ghost'}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="bt-panel rounded-2xl p-4 space-y-2">
            {lobbyTab === 'roles' && (
              <div>
                <Toggle label="Auto-Scale Plaguebearers" checked={settings.autoScalePB} hint="4–6: 1 PB · 7–9: 2 PBs · 10–12: 3 PBs" onChange={(v) => isHost && patchSetting('autoScalePB', v)} />
                {!settings.autoScalePB && <Stepper label="Plaguebearer Count" value={settings.pbCount} min={0} max={5} onChange={(v) => isHost && patchSetting('pbCount', v)} />}
                <Stepper label="Plague Doctors" value={settings.pdCount} min={0} max={3} onChange={(v) => isHost && patchSetting('pdCount', v)} />
                <Toggle label="PD Immune to Plague" checked={settings.pdImmuneToPlague} onChange={(v) => isHost && patchSetting('pdImmuneToPlague', v)} />
                <Toggle label="PD Heal Requires Check First" checked={settings.pdHealRequiresCheck} onChange={(v) => isHost && patchSetting('pdHealRequiresCheck', v)} />
                <Stepper label="Fortifiers" value={settings.fortifierCount} min={0} max={3} onChange={(v) => isHost && patchSetting('fortifierCount', v)} />
                <Toggle label="Fortifier Can Target Self" checked={settings.fortifierCanSelf} onChange={(v) => isHost && patchSetting('fortifierCanSelf', v)} />
                <Toggle label="Fortifier No Repeat Nights" checked={settings.fortifierNoRepeat} onChange={(v) => isHost && patchSetting('fortifierNoRepeat', v)} />
                <Stepper label="Serial Killers (Solo Neutral)" value={settings.skCount} min={0} max={3} onChange={(v) => isHost && patchSetting('skCount', v)} />
                {settings.skCount > 0 && (
                  <div className="pl-3 border-l-2 border-[#d3aaff] space-y-1 my-1">
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-xs font-semibold text-[#dfbeff]">SK Unlock Mode</span>
                      <select
                        value={settings.skMode}
                        disabled={!isHost}
                        onChange={(e) => patchSetting('skMode', e.target.value)}
                        className="rounded-lg px-2 py-1 text-xs border bt-input"
                      >
                        <option value="task">Random Tasks (~2.5 Nights)</option>
                        <option value="fixed">Fixed Valid Card Count</option>
                      </select>
                    </div>
                    {settings.skMode === 'task' ? (
                      <div className="flex items-center justify-between py-1.5">
                        <span className="text-xs font-semibold text-[#dfbeff]">Task Difficulty</span>
                        <select
                          value={settings.skTaskPace}
                          disabled={!isHost}
                          onChange={(e) => patchSetting('skTaskPace', e.target.value)}
                          className="rounded-lg px-2 py-1 text-xs border bt-input"
                        >
                          <option value="fast">Fast (~1.5–2 Nights)</option>
                          <option value="balanced">Balanced (~2.5 Nights)</option>
                          <option value="hard">Hard (~3–3.5 Nights)</option>
                        </select>
                      </div>
                    ) : (
                      <Stepper label="Valid Plays Per Kill" value={settings.skPlaysPerKill} min={1} max={10} onChange={(v) => isHost && patchSetting('skPlaysPerKill', v)} />
                    )}
                    <Toggle label="SK Immune to Plague" checked={settings.skImmuneToPlague} onChange={(v) => isHost && patchSetting('skImmuneToPlague', v)} />
                  </div>
                )}
                <Stepper label="Jesters (Solo Neutral)" value={settings.jesterCount} min={0} max={3} onChange={(v) => isHost && patchSetting('jesterCount', v)} />
                {settings.jesterCount > 0 && (
                  <Stepper label="Jester Revenge Delay (Nights)" value={settings.jesterRevengeDelay} min={0} max={3} hint="1 = night AFTER execution night" onChange={(v) => isHost && patchSetting('jesterRevengeDelay', v)} />
                )}
                {customRoles.length > 0 && (
                  <div className="pt-3 space-y-1">
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#dfbeff]">Custom Roles</div>
                    {customRoles.map((cr) => (
                      <Stepper
                        key={cr.id}
                        label={`${cr.name} (${FACTION_META[normalizeFaction(cr.faction)].label})`}
                        value={getRoleCustomCount(settings, cr.id)}
                        min={0}
                        max={4}
                        onChange={(v) => isHost && patchCustomRoleCount(cr.id, v)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {lobbyTab === 'rules' && (
              <div>
                <Stepper label="Cure Reward Per A→B→C" value={settings.cureSequenceReward} min={1} max={50} suffix="%" onChange={(v) => isHost && patchSetting('cureSequenceReward', v)} />
                <Stepper label="Cure Target" value={settings.cureTarget} min={20} max={200} suffix="%" onChange={(v) => isHost && patchSetting('cureTarget', v)} />
                <Stepper label="Starting Plague Level" value={settings.startingPlagueLevel} min={0} max={4} onChange={(v) => isHost && patchSetting('startingPlagueLevel', v)} />
                <Stepper label="Plague Death Threshold" value={settings.plagueDeathThreshold} min={1} max={8} onChange={(v) => isHost && patchSetting('plagueDeathThreshold', v)} />
                <Stepper label="PB Doom Days (No Exec)" value={settings.pbDoomDays} min={1} max={20} suffix="d" onChange={(v) => isHost && patchSetting('pbDoomDays', v)} />
                <Toggle label="Single-PB Quarantine Rule" checked={settings.singlePbQuarantineRule} hint="Must quarantine target multiple times before execution" onChange={(v) => isHost && patchSetting('singlePbQuarantineRule', v)} />
                {settings.singlePbQuarantineRule && (
                  <Stepper label="Quarantines Needed" value={settings.singlePbQuarantineCount} min={1} max={5} suffix="x" onChange={(v) => isHost && patchSetting('singlePbQuarantineCount', v)} />
                )}
                <Toggle label="No Repeat Quarantine" checked={settings.quarantineNoRepeat} onChange={(v) => isHost && patchSetting('quarantineNoRepeat', v)} />
                <Stepper label="Base Morning Turns" value={settings.baseMorningTurns} min={1} max={12} onChange={(v) => isHost && patchSetting('baseMorningTurns', v)} />
                <Toggle label="Scale Turns Down With Players" checked={settings.turnScaleEnabled} onChange={(v) => isHost && patchSetting('turnScaleEnabled', v)} />
                <Stepper label="Hand Size" value={settings.handSize} min={1} max={4} onChange={(v) => isHost && patchSetting('handSize', v)} />
                <Stepper label="Stabiliser Fails On Roll ≤" value={settings.stabiliserFailRoll} min={0} max={5} onChange={(v) => isHost && patchSetting('stabiliserFailRoll', v)} />
                <Stepper label="Night Countdown Timer (0=Off)" value={settings.nightTimerSeconds} min={0} max={300} suffix="s" onChange={(v) => isHost && patchSetting('nightTimerSeconds', v)} />
                <Toggle label="Dead Players Can Vote" checked={settings.deadCanVote} onChange={(v) => isHost && patchSetting('deadCanVote', v)} />
                <Toggle label="Reveal Role On Death" checked={settings.revealRoleOnDeath} onChange={(v) => isHost && patchSetting('revealRoleOnDeath', v)} />
                <Toggle label="Sound Effects" checked={settings.soundEnabled} onChange={(v) => patchSetting('soundEnabled', v)} />
                <div className="flex items-center justify-between py-2">
                  <span className="text-xs font-semibold text-[#f6eedb]">Bot Speed</span>
                  <select value={settings.botSpeed} onChange={(e) => patchSetting('botSpeed', e.target.value)} className="rounded-lg px-2 py-1 text-xs border bt-input">
                    <option value="fast">Fast</option>
                    <option value="normal">Normal</option>
                    <option value="slow">Slow</option>
                  </select>
                </div>
              </div>
            )}

            {lobbyTab === 'decks' && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-black uppercase text-[#7ef2be]">Main Deck ({mainDeckTotal} cards)</span>
                    <span className="text-[10px] text-[#c4b9a6]">Set any card to 0 to remove it</span>
                  </div>
                  {MAIN_CARD_DEFS.map((d) => (
                    <Stepper
                      key={d.key}
                      label={d.label}
                      hint={d.desc}
                      value={settings.deckCounts?.[d.key] ?? 0}
                      min={0}
                      max={20}
                      onChange={(v) => isHost && patchDeckCount(d.key, v)}
                    />
                  ))}
                </div>
                <div>
                  <div className="text-xs font-black uppercase text-[#ff96a1] mb-1">Plaguebearer Deck ({pbDeckTotal} cards)</div>
                  {PB_CARD_DEFS.map((d) => (
                    <Stepper
                      key={d.key}
                      label={d.label}
                      hint={d.desc}
                      value={settings.deckCounts?.[d.key] ?? 0}
                      min={0}
                      max={10}
                      onChange={(v) => isHost && patchDeckCount(d.key, v)}
                    />
                  ))}
                </div>
              </div>
            )}

            {lobbyTab === 'challenges' && (
              <div>
                <Toggle label="Disallow Repeat Challenge" checked={settings.disallowRepeatChallenge} onChange={(v) => isHost && patchSetting('disallowRepeatChallenge', v)} />
                <Toggle label="Enable Cure Labyrinth (Pairs)" checked={settings.enableCL} onChange={(v) => isHost && patchSetting('enableCL', v)} />
                <Stepper label="Cure Labyrinth Turns" value={settings.cureLabyrinthTurns} min={5} max={40} onChange={(v) => isHost && patchSetting('cureLabyrinthTurns', v)} />
                <Stepper label="Cure Labyrinth Reward" value={settings.cureLabyrinthReward} min={1} max={50} suffix="%" onChange={(v) => isHost && patchSetting('cureLabyrinthReward', v)} />
                <Toggle label="Enable Suppression (Sort 1–10)" checked={settings.enableSC} onChange={(v) => isHost && patchSetting('enableSC', v)} />
                <Stepper label="Suppression Turns" value={settings.suppressionTurns} min={5} max={40} onChange={(v) => isHost && patchSetting('suppressionTurns', v)} />
                <Toggle label="Suppression Blocks PB Tonight" checked={settings.suppressionBlocksPB} onChange={(v) => isHost && patchSetting('suppressionBlocksPB', v)} />
                <Toggle label="Enable Identification (Match Hand)" checked={settings.enableIC} onChange={(v) => isHost && patchSetting('enableIC', v)} />
                <Stepper label="ID Cards Per Player" value={settings.idChallengeCards} min={2} max={7} onChange={(v) => isHost && patchSetting('idChallengeCards', v)} />
                <Stepper label="ID Turns (0 = Unlimited)" value={settings.idChallengeTurns} min={0} max={50} onChange={(v) => isHost && patchSetting('idChallengeTurns', v)} />
                <div className="flex items-center justify-between py-2 border-b border-[#4d3e5e]/60">
                  <span className="text-xs font-semibold text-[#f6eedb]">ID Win Reveal</span>
                  <select value={settings.idRevealMode} onChange={(e) => isHost && patchSetting('idRevealMode', e.target.value)} className="rounded-lg px-2 py-1 text-xs border bt-input">
                    <option value="half">Half Rounded Down</option>
                    <option value="all">All Living Players</option>
                  </select>
                </div>
                <Toggle label="Enable Fallen Aid (Post-Death)" checked={settings.enableFA} onChange={(v) => isHost && patchSetting('enableFA', v)} />
                <Stepper label="Fallen Aid Cure Reward" value={settings.fallenAidReward} min={1} max={40} suffix="%" onChange={(v) => isHost && patchSetting('fallenAidReward', v)} />
                <Toggle label="Fallen Aid Grants Night Immunity" checked={settings.fallenAidImmuneNext} onChange={(v) => isHost && patchSetting('fallenAidImmuneNext', v)} />
              </div>
            )}

            {lobbyTab === 'builder' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-black text-[#f8d36f]">Custom Role Builder (DSL)</h3>
                  <button onClick={() => setShowGuideModal(true)} className="px-3 py-1.5 rounded-lg btn-sapphire text-[11px] font-black">
                    Command Guide
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {DSL_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.name}
                      onClick={() => {
                        setRbId(null);
                        setRbName(tpl.name);
                        setRbFaction(tpl.faction);
                        setRbIcon(tpl.icon);
                        setRbColor(FACTION_META[tpl.faction].color);
                        setRbScript(tpl.script);
                      }}
                      className="px-2.5 py-1 rounded-lg btn-ghost text-[11px] font-bold"
                    >
                      + {tpl.name}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input value={rbName} onChange={(e) => setRbName(e.target.value)} placeholder="Role Name" className="rounded-xl px-3 py-2 text-xs border bt-input" />
                  <select value={rbFaction} onChange={(e) => setRbFaction(e.target.value)} className="rounded-xl px-3 py-2 text-xs border bt-input">
                    <option value="village">Faction: Village</option>
                    <option value="plaguebearer">Faction: Plaguebearer</option>
                    <option value="neutral">Faction: Neutral (Solo)</option>
                  </select>
                  <select value={rbIcon} onChange={(e) => setRbIcon(e.target.value)} className="rounded-xl px-3 py-2 text-xs border bt-input">
                    {SIGIL_LIST.map((ic) => <option key={ic} value={ic}>Icon: {ic}</option>)}
                  </select>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {ACCENT_COLORS.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setRbColor(col)}
                        className="w-6 h-6 rounded-full border-2"
                        style={{ backgroundColor: col, borderColor: rbColor === col ? '#fff9ee' : '#4d3e5e' }}
                      />
                    ))}
                  </div>
                </div>

                <textarea
                  rows={10}
                  value={rbScript}
                  onChange={(e) => setRbScript(e.target.value)}
                  className="w-full rounded-xl p-3 font-mono text-[11px] leading-relaxed border bt-input"
                />

                {parsedRb.errors.length > 0 && (
                  <div className="rounded-xl p-2.5 border text-[11px] font-semibold" style={{ backgroundColor: '#420810', borderColor: '#ff7d87', color: '#ffe4e8' }}>
                    {parsedRb.errors.map((err, i) => <div key={i}>• {err}</div>)}
                  </div>
                )}

                <div className="bt-card rounded-2xl p-3.5 space-y-2 border-2" style={{ borderColor: rbColor }}>
                  <div className="flex items-center gap-3">
                    <RoleArtwork roleName={rbName || parsedRb.name} icon={rbIcon} color={rbColor} size="w-12 h-12" />
                    <div>
                      <div className="font-display text-sm font-black" style={{ color: '#fff9ee' }}>{rbName || parsedRb.name}</div>
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black border" style={{ backgroundColor: FACTION_META[rbFaction].bg, color: FACTION_META[rbFaction].text, borderColor: FACTION_META[rbFaction].border }}>
                        {FACTION_META[rbFaction].label}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#ddd3c0]">{parsedRb.basicIdea || 'No IDEA line set yet.'}</p>
                  <p className="text-[11px] font-bold" style={{ color: rbColor }}>WIN: {parsedRb.winCondition || FACTION_META[rbFaction].defaultWin}</p>
                </div>

                <div className="flex gap-2">
                  <button onClick={handleSaveCustomRole} className="flex-1 py-2.5 rounded-xl btn-emerald text-xs font-black uppercase">
                    {rbId ? 'Update Role' : 'Save Custom Role'}
                  </button>
                  <button onClick={() => { setRbId(null); setRbName(''); setRbScript(DSL_TEMPLATES[0].script); }} className="px-4 py-2.5 rounded-xl btn-ghost text-xs font-bold">
                    Reset
                  </button>
                </div>

                {customRoles.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#4d3e5e]">
                    <div className="text-[11px] font-black uppercase text-[#f8d36f]">Saved Custom Roles</div>
                    {customRoles.map((cr) => (
                      <div key={cr.id} className="bt-card rounded-xl p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#f6eedb] truncate">{cr.name}</div>
                          <div className="text-[10px]" style={{ color: FACTION_META[normalizeFaction(cr.faction)].color }}>{FACTION_META[normalizeFaction(cr.faction)].label}</div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => {
                              setRbId(cr.id); setRbName(cr.name); setRbFaction(normalizeFaction(cr.faction));
                              setRbIcon(cr.icon || 'sparkles'); setRbColor(cr.color || '#7ef2be');
                              setRbScript(cr.dslScript || serializeRoleToDSL(cr));
                            }}
                            className="px-2.5 py-1 rounded-lg btn-ghost text-[10px] font-bold"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => {
                              const next = customRolesRef.current.filter((x) => x.id !== cr.id);
                              customRolesRef.current = next;
                              setCustomRoles(next);
                              if (isHost && roomCodeRef.current) syncLobby(roomCodeRef.current, lobbyPlayersRef.current, settingsRef.current, next);
                            }}
                            className="px-2.5 py-1 rounded-lg btn-crimson text-[10px] font-bold"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {lobbyTab === 'presets' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.entries(PRESETS).map(([k, pr]) => (
                    <button
                      key={k}
                      disabled={!isHost}
                      onClick={() => {
                        applySettings({ ...pr.patch, deckCounts: { ...pr.patch.deckCounts }, customRoleCounts: {} });
                        showMsg(`Loaded preset: ${pr.label}`);
                      }}
                      className="bt-card rounded-xl p-3 text-left border hover:border-[#f8d36f] transition"
                    >
                      <div className="text-xs font-black text-[#f8d36f]">{pr.label}</div>
                      <div className="text-[11px] text-[#c4b9a6] mt-0.5">{pr.desc}</div>
                    </button>
                  ))}
                </div>

                <div className="bt-card rounded-2xl p-3.5 space-y-2 border border-[#c9a145]/70">
                  <div className="text-xs font-black uppercase tracking-wider text-[#f8d36f]">Preview Ending Scenes & Sound Effects</div>
                  <p className="text-[11px] text-[#ddd3c0]">Tap any button to preview its animated victory screen and Web Audio fanfare right now.</p>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => { setPreviewSceneType('village'); playVictorySound('village'); }} className="px-3 py-2 rounded-xl btn-emerald text-xs font-black">Village</button>
                    <button onClick={() => { setPreviewSceneType('plaguebearer'); playVictorySound('plaguebearer'); }} className="px-3 py-2 rounded-xl btn-crimson text-xs font-black">Plaguebearer</button>
                    <button onClick={() => { setPreviewSceneType('neutral_solo'); playVictorySound('neutral_solo'); }} className="px-3 py-2 rounded-xl btn-violet text-xs font-black">Serial Killer / Solo</button>
                    <button onClick={() => { setPreviewSceneType('jester'); playVictorySound('jester'); }} className="px-3 py-2 rounded-xl btn-gold text-xs font-black">Jester</button>
                    <button onClick={() => { setPreviewSceneType('draw'); playVictorySound('draw'); }} className="px-3 py-2 rounded-xl btn-ghost text-xs font-bold">Mutual Doom</button>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#4d3e5e]">
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        const dump = JSON.stringify({ settings, customRoles }, null, 2);
                        setRbImportText(dump);
                        navigator.clipboard?.writeText(dump);
                        showMsg('Settings + Custom Roles copied as JSON!');
                      }}
                      className="px-3.5 py-2 rounded-xl btn-sapphire text-xs font-black"
                    >
                      Export JSON
                    </button>
                    <button
                      disabled={!isHost}
                      onClick={() => {
                        try {
                          const parsed = JSON.parse(rbImportText);
                          const nextRoles = Array.isArray(parsed.customRoles) ? parsed.customRoles : customRolesRef.current;
                          if (Array.isArray(parsed.customRoles)) {
                            customRolesRef.current = nextRoles;
                            setCustomRoles(nextRoles);
                          }
                          if (parsed.settings) applySettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
                          showMsg('Imported configuration!');
                        } catch {
                          showMsg('Invalid JSON pasted.');
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl btn-emerald text-xs font-black"
                    >
                      Import JSON
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={rbImportText}
                    onChange={(e) => setRbImportText(e.target.value)}
                    placeholder="Paste exported JSON settings here..."
                    className="w-full rounded-xl p-2.5 font-mono text-[10px] border bt-input"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Start Game Footer */}
        <div className="fixed bottom-0 left-0 right-0 p-3 border-t border-[#4d3e5e]" style={{ backgroundColor: '#16121b' }}>
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
            <div className="text-xs text-[#ddd3c0]">
              {isHost ? (canStart ? 'Ready to deal roles!' : `Need ${Math.max(4, settings.minPlayers) - lobbyPlayers.length} more player(s)`) : 'Waiting for Host to start...'}
            </div>
            {isHost && (
              <button disabled={!canStart} onClick={startGame} className="px-7 py-3 rounded-2xl btn-gold text-sm font-black uppercase tracking-wider">
                Start Game
              </button>
            )}
          </div>
        </div>

        {previewSceneType && (
          <div className="fixed inset-0 z-[140] p-4 flex items-center justify-center" style={{ backgroundColor: 'rgba(13,10,16,0.92)' }}>
            <div className="w-full max-w-md">
              <VictorySceneCard
                type={previewSceneType}
                subtitle={
                  previewSceneType === 'village' ? 'Cure reached 100% — dawn breaks over the sanctuary!'
                    : previewSceneType === 'plaguebearer' ? 'The village succumbed before completing the cure.'
                      : previewSceneType === 'neutral_solo' ? 'One lone hunter remains standing in silence.'
                        : previewSceneType === 'jester' ? 'You fools executed the Jester — vengeance awaits!'
                          : 'No living soul survived the Black Threshold.'
                }
                winnerLabel={previewSceneType === 'jester' ? 'Preview Winner: Jester' : 'Preview Ending Scene'}
                onReplaySound={() => playVictorySound(previewSceneType)}
                onAction={() => setPreviewSceneType(null)}
                actionLabel="Close Preview"
              />
            </div>
          </div>
        )}

        {showGuideModal && (
          <div className="fixed inset-0 z-[140] p-3 flex items-center justify-center" style={{ backgroundColor: 'rgba(13,10,16,0.92)' }}>
            <div className="bt-panel w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-black text-[#f8d36f]">Role Builder Command Guide</h2>
                <button onClick={() => setShowGuideModal(false)} className="px-3 py-1.5 rounded-lg btn-ghost text-xs font-bold">Close</button>
              </div>
              {COMMAND_REFERENCE.map((grp) => (
                <div key={grp.group} className="space-y-1.5">
                  <div className="text-xs font-black uppercase text-[#7ef2be]">{grp.group}</div>
                  {grp.items.map((it) => (
                    <div key={it.cmd} className="bt-card rounded-xl p-2.5">
                      <div className="font-mono text-[11px] font-bold text-[#f8d36f]">{it.cmd}</div>
                      <div className="text-[11px] text-[#ddd3c0] mt-0.5">{it.desc}</div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {showRulesModal && (
          <div className="fixed inset-0 z-[140] p-3 flex items-center justify-center" style={{ backgroundColor: 'rgba(13,10,16,0.92)' }}>
            <div className="bt-panel w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-black text-[#f8d36f]">Sanctuary Rules & Roles</h2>
                <button onClick={() => setShowRulesModal(false)} className="px-3 py-1.5 rounded-lg btn-ghost text-xs font-bold">Close</button>
              </div>
              {Object.entries(BUILTIN_ROLES).map(([name, info]) => (
                <div key={name} className="bt-card rounded-2xl p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-black" style={{ color: info.accent }}>{name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black border" style={{ backgroundColor: FACTION_META[info.faction].bg, color: FACTION_META[info.faction].text, borderColor: FACTION_META[info.faction].border }}>
                      {FACTION_META[info.faction].label}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#f6eedb]"><strong className="text-[#f8d36f]">Basic Idea:</strong> {info.basicIdea}</p>
                  <p className="text-[11px] text-[#ddd3c0]"><strong className="text-[#8ce0ff]">What You Do:</strong> {info.whatYouDo}</p>
                  <p className="text-[11px] text-[#7ef2be]"><strong>Win Condition:</strong> {info.winCondition.replace('{doomDays}', settings.pbDoomDays)}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  /* --------------------------------------------------------------------------
     GAME OVER ENDING SCREEN
     -------------------------------------------------------------------------- */
  if (pub?.phase === 'gameover') {
    const hasJesterWin = (pub.jesterWinnerNames || []).length > 0;
    const displayType = showJesterEncore && hasJesterWin ? 'jester' : (pub.winner || 'draw');
    return (
      <div className="min-h-screen bt-bg text-[#f6eedb] px-3 py-6">
        <GlobalStyles />
        <div className="max-w-xl mx-auto space-y-4">
          <VictorySceneCard
            type={displayType}
            subtitle={displayType === 'jester' && pub.winner !== 'jester'
              ? `${pub.jesterWinnerNames.join(', ')} tricked the village into executing them and ALSO won individually!`
              : pub.winReason}
            winnerLabel={displayType === 'jester' && hasJesterWin
              ? `Jester Winner(s): ${pub.jesterWinnerNames.join(', ')}`
              : (pub.winnerNames?.length ? `Winners: ${pub.winnerNames.join(', ')}` : 'No Survivors')}
            extraNote={hasJesterWin && !showJesterEncore ? `Also celebrating Solo Jester Winner: ${pub.jesterWinnerNames.join(', ')}` : ''}
            onReplaySound={() => playVictorySound(displayType)}
            onAction={isHost ? startGame : null}
            actionLabel="Play Again (Same Rules)"
          />

          {hasJesterWin && pub.winner !== 'jester' && (
            <button
              onClick={() => {
                const next = !showJesterEncore;
                setShowJesterEncore(next);
                playVictorySound(next ? 'jester' : pub.winner);
              }}
              className="w-full py-2.5 rounded-2xl btn-gold text-xs font-black uppercase tracking-wide"
            >
              {showJesterEncore ? `Back to ${VICTORY_THEMES[pub.winner]?.badge || 'Ending'}` : 'Play Jester Victory Encore'}
            </button>
          )}

          <div className="bt-panel rounded-2xl p-4 space-y-2">
            <h3 className="font-display text-sm font-black uppercase text-[#f8d36f]">Final Role Reveals</h3>
            <div className="space-y-1.5">
              {pub.players.map((p) => {
                const fm = FACTION_META[p.revealedFaction || 'village'];
                return (
                  <div key={p.sessionId} className="bt-card rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#f6eedb]">
                        {p.name} {!p.alive && <span className="text-[#ff96a1]">(Dead: {p.deathCause})</span>}
                      </div>
                      <div className="text-[11px] font-semibold" style={{ color: fm.color }}>
                        {p.revealedRole} · {fm.label}
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold text-[#f8d36f]">☣ {p.finalPlague ?? 0}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {isHost && (
            <button onClick={returnToLobby} className="w-full py-3 rounded-2xl btn-ghost text-xs font-black uppercase">
              Return to Lobby & Settings
            </button>
          )}
        </div>
      </div>
    );
  }

  /* --------------------------------------------------------------------------
     ACTIVE GAME SCREEN
     -------------------------------------------------------------------------- */
  const myLiving = !!myPlayer?.alive;
  const amQuarantined = pub?.quarantinedId === sessionId;
  const canMorningAct = pub?.phase === 'morning' && pub?.activeTurnId === sessionId && !pub?.pendingExchange;
  const myChallengeTurn = pub?.phase === 'challenge' && (
    (pub.challenge?.type === 'FA' && pub.challenge.fallenId === sessionId) ||
    (pub.challenge?.order && pub.challenge.order[pub.challenge.turnIdx] === sessionId)
  );
  const nightSubmitted = !!priv?.nightSubmitted;
  const canVoteNow = pub?.phase === 'afternoon' && (pub.eligibleVoterIds || []).includes(sessionId) && !(pub.votedIds || []).includes(sessionId);

  return (
    <div className="min-h-screen bt-bg text-[#f6eedb] pt-16 pb-24 px-3">
      <GlobalStyles />
      {renderTurnBanner()}

      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[140] px-4 py-2 rounded-xl border text-xs font-bold shadow-xl" style={{ backgroundColor: '#1e1826', borderColor: '#f8d36f', color: '#fff8e6' }}>
          {toast}
        </div>
      )}

      {jesterPopup && (
        <div className="fixed inset-0 z-[150] p-4 flex items-center justify-center" style={{ backgroundColor: 'rgba(13,10,16,0.92)' }}>
          <div className="w-full max-w-md">
            <VictorySceneCard
              type="jester"
              subtitle={`${jesterPopup.winnerName} was executed and WINS as the Jester!`}
              winnerLabel={`Delayed Punishment: Night ${jesterPopup.revengeNight}`}
              extraNote="On that night, the Jester chooses one living player to kill!"
              onReplaySound={() => playVictorySound('jester')}
              onAction={() => setJesterPopup(null)}
              actionLabel="Continue Match"
            />
          </div>
        </div>
      )}

      <div className="max-w-xl mx-auto space-y-3">
        {/* Compact Status Header */}
        <div className="bt-panel rounded-2xl p-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-[#f8d36f]">
              Day {pub?.day} · {pub?.phase}
            </div>
            <div className="text-xs font-bold text-[#ddd3c0]">
              Room {roomCode} · Cure: <span className="text-[#7ef2be]">{pub?.cureProgress}%</span> / {pub?.settings.cureTarget}%
            </div>
            {connStatus !== 'open' && (
              <div className="text-[10px] font-bold mt-0.5 flex items-center gap-2" style={{ color: statusColor }}>
                <span>{statusText}</span>
                <button onClick={handleManualReconnect} className="underline text-[#f8d36f]">Reconnect</button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-1 rounded-lg text-[10px] font-black border" style={{ backgroundColor: '#420810', borderColor: '#ff7d87', color: '#ffe4e8' }}>
              Doom {pub?.daysSincePBExecuted}/{pub?.settings.pbDoomDays}d
            </span>
            <button onClick={() => setShowHostDrawer(true)} className="px-2.5 py-1.5 rounded-lg btn-ghost text-xs font-bold">
              <SigilIcon name="gear" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cure Bar & Sequence */}
        <div className="bt-panel rounded-2xl p-3 space-y-2">
          <div className="w-full h-3 rounded-full overflow-hidden border border-[#4d3e5e]" style={{ backgroundColor: '#120d17' }}>
            <div
              className="h-full transition-all duration-500"
              style={{ width: `${Math.min(100, (pub.cureProgress / pub.settings.cureTarget) * 100)}%`, background: 'linear-gradient(90deg, #0e5c42, #7ef2be, #f8d36f)' }}
            />
          </div>
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              {['A', 'B', 'C'].map((letter, idx) => (
                <span
                  key={letter}
                  className="w-7 h-7 rounded-lg flex items-center justify-center font-display font-black border"
                  style={{
                    backgroundColor: pub.sequenceStep > idx ? '#0e5c42' : '#271f31',
                    borderColor: pub.sequenceStep > idx ? '#7ef2be' : '#4d3e5e',
                    color: pub.sequenceStep > idx ? '#e6fff4' : '#c4b9a6',
                  }}
                >
                  {letter}
                </span>
              ))}
              {pub.blockChecksToday && <span className="ml-1 px-2 py-0.5 rounded bg-[#420810] text-[#ff96a1] text-[10px] font-black border border-[#ff7d87]">Checks Blocked</span>}
            </div>
            <span className="text-[11px] font-semibold text-[#c4b9a6]">
              {pub.phase === 'morning' ? `Turns Left: ${pub.morningTurnsLeft}` : `Deck: ${pub.deckRemaining}`}
            </span>
          </div>
        </div>

        {pub.pendingExchange?.toId === sessionId && (
          <div className="bt-panel rounded-2xl p-4 border-2 border-[#f8d36f] space-y-2.5">
            <div className="text-xs font-black text-[#f8d36f] uppercase">Card Trade Offer from {pub.pendingExchange.fromName}</div>
            <div className="grid grid-cols-2 gap-2">
              {(priv?.hand || []).map((c) => (
                <button
                  key={c.id}
                  onClick={() => sendAction({ type: 'MORNING_SWAP_PLAYER_RESP', accept: true, myCardId: c.id })}
                  className="bt-card rounded-xl p-2 text-center border border-[#7ef2be]"
                >
                  <div className="text-xs font-bold text-[#f6eedb]">Give {CARD_MAP[c.type]?.label || c.type}</div>
                </button>
              ))}
            </div>
            <button onClick={() => sendAction({ type: 'MORNING_SWAP_PLAYER_RESP', accept: false })} className="w-full py-2 rounded-xl btn-crimson text-xs font-black">
              Decline Trade
            </button>
          </div>
        )}

        {activeTab === 'table' && (
          <div className="space-y-3">
            {pub.dawnReport?.length > 0 && (
              <div className="bt-card rounded-2xl p-3 border border-[#c9a145]/70">
                <div className="text-[10px] font-black uppercase text-[#f8d36f] mb-1">Dawn Report</div>
                {pub.dawnReport.map((line, i) => <div key={i} className="text-xs text-[#f6eedb]">{line}</div>)}
              </div>
            )}

            {pub.phase === 'afternoon' && (
              <div className="bt-panel rounded-2xl p-4 space-y-3 border border-[#8ce0ff]">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-black text-[#8ce0ff]">Afternoon Vote</h3>
                  <span className="text-[11px] font-bold text-[#ddd3c0]">{pub.votesCount}/{pub.eligibleVoterIds.length} voted</span>
                </div>
                {pub.forcedVote && (
                  <div className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#420810] border border-[#ff7d87] text-[#ffe4e8]">
                    Plaguebearer Decree: Forced to {pub.forcedVote.toUpperCase()}!
                  </div>
                )}
                {canVoteNow ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        disabled={pub.forcedVote && pub.forcedVote !== 'quarantine'}
                        onClick={() => setVoteOpt('quarantine')}
                        className={`py-2 rounded-xl text-[11px] font-black ${voteOpt === 'quarantine' ? 'btn-gold' : 'btn-ghost'}`}
                      >
                        Quarantine
                      </button>
                      <button
                        disabled={pub.forcedVote && pub.forcedVote !== 'challenge'}
                        onClick={() => setVoteOpt('challenge')}
                        className={`py-2 rounded-xl text-[11px] font-black ${voteOpt === 'challenge' ? 'btn-sapphire' : 'btn-ghost'}`}
                      >
                        Challenge
                      </button>
                      <button
                        disabled={!canExecuteNow || !!pub.forcedVote}
                        onClick={() => setVoteOpt('execute')}
                        className={`py-2 rounded-xl text-[11px] font-black ${voteOpt === 'execute' ? 'btn-crimson' : 'btn-ghost'}`}
                      >
                        Execute
                      </button>
                    </div>
                    {(voteOpt === 'quarantine' || pub.forcedVote === 'quarantine') && (
                      <select value={voteTarget} onChange={(e) => setVoteTarget(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                        <option value="">Select player to Quarantine...</option>
                        {allLiving.filter((p) => !(pub.settings.quarantineNoRepeat && p.sessionId === pub.lastQuarantinedId)).map((p) => (
                          <option key={p.sessionId} value={p.sessionId}>{p.name} ({p.quarantineCount}x quarantined)</option>
                        ))}
                      </select>
                    )}
                    {(voteOpt === 'challenge' || pub.forcedVote === 'challenge') && (
                      <select value={voteChallenge} onChange={(e) => setVoteChallenge(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                        {pub.settings.enableCL && <option value="CL">Cure Labyrinth (Pairs)</option>}
                        {pub.settings.enableSC && <option value="SC">Suppression (Sort 1–10)</option>}
                        {pub.settings.enableIC && <option value="IC">Identification (Match Hand)</option>}
                        {pub.settings.enableFA && pub.players.some((p) => !p.alive) && <option value="FA">Fallen Aid (Dead Picks)</option>}
                      </select>
                    )}
                    <button
                      onClick={() => sendAction({ type: 'VOTE_AFTERNOON', option: pub.forcedVote || voteOpt, targetId: voteTarget, challengeType: voteChallenge })}
                      className="w-full py-2.5 rounded-xl btn-emerald text-xs font-black uppercase"
                    >
                      Submit Vote
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-[#ddd3c0]">
                    {amQuarantined ? 'You are quarantined and cannot vote today.' : 'Vote recorded — waiting for remaining voters...'}
                  </div>
                )}
              </div>
            )}

            {pub.phase === 'challenge' && pub.challenge && (
              <div className="bt-panel rounded-2xl p-4 space-y-3 border border-[#f8d36f]">
                {pub.challenge.type === 'CL' && (
                  <>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-black text-[#f8d36f]">Cure Labyrinth (Pairs)</h3>
                      <span className="text-xs font-mono font-bold text-[#8ce0ff]">{pub.challenge.turnsLeft}T left</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {pub.challenge.cards.map((c, idx) => (
                        <button
                          key={c.id}
                          disabled={!myChallengeTurn || c.matched}
                          onClick={() => sendAction({ type: 'CL_FLIP', idx })}
                          className="h-12 rounded-xl font-mono text-sm font-black border"
                          style={{
                            backgroundColor: c.matched ? '#0e5c42' : c.revealed ? '#144d6b' : '#271f31',
                            borderColor: c.matched ? '#7ef2be' : c.revealed ? '#8ce0ff' : '#6b5f75',
                            color: '#fff9ee',
                          }}
                        >
                          {c.revealed ? c.value : '?'}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {pub.challenge.type === 'SC' && (
                  <>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-black text-[#f8d36f]">Suppression (Sort 1–10)</h3>
                      <span className="text-xs font-mono font-bold text-[#8ce0ff]">{pub.challenge.turnsLeft}T left</span>
                    </div>
                    {priv?.scPeek && <div className="text-xs font-bold text-[#7ef2be] bg-[#0e3c2d] border border-[#7ef2be] rounded-lg px-2.5 py-1.5">Private Peek: {priv.scPeek}</div>}
                    <div className="grid grid-cols-5 gap-1.5">
                      {Array.from({ length: pub.challenge.count }, (_, idx) => (
                        <div key={idx} className="space-y-1">
                          <button
                            disabled={!myChallengeTurn}
                            onClick={() => {
                              if (scSwapA === null) setScSwapA(idx);
                              else { sendAction({ type: 'SC_SWAP', idxA: scSwapA, idxB: idx }); setScSwapA(null); }
                            }}
                            className="w-full h-11 rounded-xl font-mono text-xs font-black border"
                            style={{ backgroundColor: scSwapA === idx ? '#6d4107' : '#271f31', borderColor: scSwapA === idx ? '#f8d36f' : '#8e7e9e', color: '#fff9ee' }}
                          >
                            #{idx + 1}
                          </button>
                          <button
                            disabled={!myChallengeTurn}
                            onClick={() => sendAction({ type: 'SC_PEEK', idx })}
                            className="w-full py-0.5 rounded bg-[#144d6b] border border-[#8ce0ff] text-[9px] font-bold text-[#e9f9ff]"
                          >
                            Peek
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {pub.challenge.type === 'IC' && (
                  <>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-black text-[#f8d36f]">Identification Challenge</h3>
                      <span className="px-2.5 py-1 rounded-lg bg-[#144d6b] border border-[#8ce0ff] text-xs font-black text-[#fff9ee]">
                        Top: {pub.challenge.topCard?.rank}{pub.challenge.topCard?.suit}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(priv?.icHand || []).map((c, idx) => (
                        <button
                          key={c.id}
                          disabled={!myChallengeTurn}
                          onClick={() => sendAction({ type: 'IC_PLAY', cardIdx: idx })}
                          className="px-3 py-2 rounded-xl btn-ghost text-xs font-black"
                        >
                          {c.rank}{c.suit}
                        </button>
                      ))}
                      {myChallengeTurn && (
                        <button onClick={() => sendAction({ type: 'IC_PASS' })} className="px-3 py-2 rounded-xl btn-crimson text-xs font-black">
                          Pass (+1)
                        </button>
                      )}
                    </div>
                  </>
                )}

                {pub.challenge.type === 'FA' && (
                  <div className="space-y-2.5">
                    <h3 className="font-display text-sm font-black text-[#dfbeff]">Fallen Aid — {pub.challenge.fallenName} Chooses</h3>
                    {pub.challenge.fallenId === sessionId ? (
                      <div className="grid grid-cols-2 gap-2">
                        {allLiving.map((p) => (
                          <button key={p.sessionId} onClick={() => sendAction({ type: 'FA_PICK', targetId: p.sessionId })} className="py-2 rounded-xl btn-violet text-xs font-black">
                            Pick {p.name}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#ddd3c0]">Guide {pub.challenge.fallenName} aloud toward a living player with 0 plague!</p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="bt-panel rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-black text-[#f8d36f]">Sanctuary Roster</h3>
                {qPlayer && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded bg-[#4f3309] border border-[#f8d36f] text-[#fff7e0]">
                    Quarantined: {qPlayer.name} ({qPlayer.quarantineCount}/{reqQuarantines})
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {pub.players.map((p) => {
                  const tag = suspectTags[p.sessionId];
                  const isTurn = pub.activeTurnId === p.sessionId;
                  return (
                    <div
                      key={p.sessionId}
                      onClick={() => cycleSuspectTag(p.sessionId)}
                      className="bt-card rounded-xl p-2.5 cursor-pointer border"
                      style={{ borderColor: isTurn ? '#ff7d87' : p.sessionId === pub.quarantinedId ? '#f8d36f' : '#4d3e5e', opacity: p.alive ? 1 : 0.7 }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-[#f6eedb] truncate">{p.name}</span>
                        {tag && <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-[#522b7d] text-[#f8f2ff]">{tag}</span>}
                      </div>
                      <div className="text-[10px] mt-0.5 flex items-center justify-between" style={{ color: p.alive ? '#7ef2be' : '#ff96a1' }}>
                        <span>{p.alive ? (p.sessionId === pub.quarantinedId ? 'Quarantined' : 'Alive') : `Dead (${p.revealedRole || '?'})`}</span>
                        <span className="text-[#c4b9a6]">
                          {p.finalPlague !== null ? `☣${p.finalPlague}` : priv?.checkedLevels?.[p.sessionId] !== undefined ? `☣${priv.checkedLevels[p.sessionId]}*` : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="text-[10px] text-[#c4b9a6] text-center">Tap any player card to cycle private suspect tag.</div>
            </div>

            <div className="bt-panel rounded-2xl p-4 space-y-1.5 max-h-56 overflow-y-auto">
              <h3 className="font-display text-xs font-black uppercase text-[#f8d36f]">Chronicle Log</h3>
              {[...(pub.logs || [])].reverse().map((l) => (
                <div key={l.id} className="text-[11px] leading-snug border-b border-[#4d3e5e]/40 pb-1" style={{
                  color: l.tone === 'gold' ? '#f8d36f' : l.tone === 'mint' ? '#7ef2be' : l.tone === 'coral' ? '#ff96a1' : l.tone === 'sky' ? '#8ce0ff' : l.tone === 'lavender' ? '#dfbeff' : '#ddd3c0',
                }}>
                  <span className="text-[#c4b9a6] mr-1">[D{l.day}]</span>{l.text}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'hand' && (
          <div className="space-y-3">
            {priv?.nightFeedback && (
              <div className="bt-card rounded-2xl p-3 border border-[#8ce0ff]" style={{ backgroundColor: '#10344d' }}>
                <div className="text-[10px] font-black uppercase text-[#8ce0ff]">Private Report</div>
                <div className="text-xs font-semibold text-[#f2fbff] mt-0.5">{priv.nightFeedback}</div>
              </div>
            )}

            {priv?.role === 'Serial Killer' && myLiving && (
              <div className="bt-panel rounded-2xl p-3.5 border-2" style={{ borderColor: priv.skUnlocked ? '#ff7d87' : '#d3aaff' }}>
                {priv.skUnlocked ? (
                  <div className="text-center space-y-1">
                    <div className="text-sm font-black uppercase text-[#ff96a1] bt-pulse-red rounded-xl py-1">KILL UNLOCKED!</div>
                    <div className="text-xs text-[#f6eedb]">Choose 1 living victim during the Night Phase.</div>
                  </div>
                ) : pub.settings.skMode === 'fixed' ? (
                  <div className="text-xs font-bold text-[#dfbeff]">
                    Kill Charge: {priv.skCharge} / {pub.settings.skPlaysPerKill} valid Morning card plays
                  </div>
                ) : priv.skTask && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-black uppercase text-[#dfbeff]">Task: {priv.skTask.title}</div>
                    <div className="text-[11px] text-[#ddd3c0]">{priv.skTask.desc}</div>
                    {priv.skTask.items.map((it) => (
                      <div key={it.key} className="flex items-center justify-between text-[11px] font-bold" style={{ color: it.cur >= it.req ? '#7ef2be' : '#f6eedb' }}>
                        <span>{it.cur >= it.req ? '✓' : '○'} {it.label}</span>
                        <span>{it.cur}/{it.req}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {pub.phase === 'night' && (
              <div className="bt-panel rounded-2xl p-4 space-y-3 border-2 border-[#d3aaff]">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-black text-[#dfbeff]">Night {pub.day} Duties</h3>
                  <span className="text-[11px] font-bold text-[#7ef2be]">{pub.nightReadyIds.length}/{pub.nightParticipantIds.length} Ready</span>
                </div>

                {nightSubmitted ? (
                  <div className="text-xs text-[#7ef2be] font-bold text-center py-3">
                    Duty locked in! Waiting for everyone else to confirm ready.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {priv?.faction === 'plaguebearer' && myLiving && (
                      <div className="space-y-2">
                        <div className="text-xs font-bold text-[#ff96a1]">Draw 2 Plague Cards — Play 1:</div>
                        <div className="grid grid-cols-1 gap-1.5">
                          {(priv.nightPbOffer || []).map((c) => (
                            <button
                              key={c.id}
                              onClick={() => setNightPbCardId(c.id)}
                              className={`p-2.5 rounded-xl text-left border ${nightPbCardId === c.id ? 'btn-crimson' : 'btn-ghost'}`}
                            >
                              <div className="text-xs font-black">{CARD_MAP[c.type]?.label || c.type}</div>
                              <div className="text-[10px] text-[#ffe4e8]">{CARD_MAP[c.type]?.desc}</div>
                            </button>
                          ))}
                        </div>
                        {!amQuarantined && (
                          <>
                            <select value={nightPbTarget1} onChange={(e) => setNightPbTarget1(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                              <option value="">Infect Target 1...</option>
                              {livingOthers.map((p) => <option key={p.sessionId} value={p.sessionId}>{p.name}</option>)}
                            </select>
                            {(priv.nightPbOffer.find((c) => c.id === nightPbCardId)?.type === 'PB_DOUBLE') && (
                              <select value={nightPbTarget2} onChange={(e) => setNightPbTarget2(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                                <option value="">Infect Target 2...</option>
                                {livingOthers.filter((p) => p.sessionId !== nightPbTarget1).map((p) => <option key={p.sessionId} value={p.sessionId}>{p.name}</option>)}
                              </select>
                            )}
                            {(priv.nightPbOffer.find((c) => c.id === nightPbCardId)?.type === 'PB_GUESS') && (
                              <select value={nightGuessRole} onChange={(e) => setNightGuessRole(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                                {Object.keys(BUILTIN_ROLES).filter((r) => r !== 'Villager').concat((pub.customRoles || []).map((r) => r.name)).map((rn) => (
                                  <option key={rn} value={rn}>Guess Role: {rn}</option>
                                ))}
                              </select>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {priv?.role === 'Plague Doctor' && myLiving && !amQuarantined && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-1.5">
                          <button onClick={() => setNightPdAction('check')} className={`py-2 rounded-xl text-[11px] font-black ${nightPdAction === 'check' ? 'btn-sapphire' : 'btn-ghost'}`}>Check</button>
                          <button onClick={() => setNightPdAction('heal')} className={`py-2 rounded-xl text-[11px] font-black ${nightPdAction === 'heal' ? 'btn-emerald' : 'btn-ghost'}`}>Heal</button>
                          <button onClick={() => setNightPdAction('view_pb')} className={`py-2 rounded-xl text-[11px] font-black ${nightPdAction === 'view_pb' ? 'btn-violet' : 'btn-ghost'}`}>Last 2 PB</button>
                        </div>
                        {nightPdAction !== 'view_pb' && (
                          <select value={nightPdTarget} onChange={(e) => setNightPdTarget(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                            <option value="">Choose player...</option>
                            {allLiving.map((p) => (
                              <option key={p.sessionId} value={p.sessionId}>
                                {p.name} {(priv.checkedIds || []).includes(p.sessionId) ? '(Checked)' : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                    {priv?.role === 'Fortifier' && myLiving && !amQuarantined && (
                      <select value={nightFortTarget} onChange={(e) => setNightFortTarget(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                        <option value="">Fortify a living player...</option>
                        {allLiving
                          .filter((p) => (pub.settings.fortifierCanSelf || p.sessionId !== sessionId) && (!pub.settings.fortifierNoRepeat || p.sessionId !== priv.lastFortifyTarget))
                          .map((p) => <option key={p.sessionId} value={p.sessionId}>{p.name}</option>)}
                      </select>
                    )}

                    {((priv?.role === 'Serial Killer' && myLiving && priv.skUnlocked) || priv?.jesterRevengeActive) && (
                      <select value={nightKillTarget} onChange={(e) => setNightKillTarget(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                        <option value="">{priv.jesterRevengeActive ? 'Jester Vengeance — pick victim...' : 'Serial Killer — pick victim...'}</option>
                        {livingOthers.map((p) => <option key={p.sessionId} value={p.sessionId}>{p.name}</option>)}
                      </select>
                    )}

                    {customNightAbilities.map((ab) => (
                      <div key={ab.id} className="space-y-1.5">
                        <div className="text-xs font-bold text-[#f8d36f]">{ab.name}</div>
                        <select
                          value={nightCustomTargets[ab.id] || ''}
                          onChange={(e) => setNightCustomTargets((prev) => ({ ...prev, [ab.id]: e.target.value }))}
                          className="w-full rounded-xl px-3 py-2 text-xs border bt-input"
                        >
                          <option value="">Select target...</option>
                          {(ab.target === 'other' ? livingOthers : allLiving).map((p) => <option key={p.sessionId} value={p.sessionId}>{p.name}</option>)}
                        </select>
                      </div>
                    ))}

                    <div className="bt-card rounded-xl p-2.5 space-y-1">
                      <div className="text-[11px] font-bold text-[#c4b9a6]">Night Watch Check-In (Decoy for Passive Roles)</div>
                      <select value={nightWatchNote} onChange={(e) => setNightWatchNote(e.target.value)} className="w-full rounded-lg px-2 py-1.5 text-xs border bt-input">
                        <option>Keeping watch silently</option>
                        <option>Listening for footsteps</option>
                        <option>Checking window latch</option>
                      </select>
                    </div>

                    <button
                      onClick={() => sendAction({
                        type: 'NIGHT_SUBMIT',
                        payload: {
                          pbCardId: nightPbCardId || priv?.nightPbOffer?.[0]?.id || '',
                          infectTargetId: nightPbTarget1,
                          infectTargetId2: nightPbTarget2,
                          guessTargetId: nightPbTarget1,
                          guessRole: nightGuessRole,
                          pdAction: nightPdAction,
                          targetId: nightPdTarget,
                          fortifyTargetId: nightFortTarget,
                          skKillTargetId: priv?.role === 'Serial Killer' ? nightKillTarget : '',
                          jesterKillTargetId: priv?.jesterRevengeActive ? nightKillTarget : '',
                          customAbilities: Object.fromEntries(Object.entries(nightCustomTargets).filter(([, v]) => !!v).map(([k, v]) => [k, [v]])),
                          watch: nightWatchNote,
                        },
                      })}
                      className="w-full py-3 rounded-2xl btn-violet text-xs font-black uppercase tracking-wide"
                    >
                      Confirm Done & Ready
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="bt-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-black text-[#f8d36f]">Your Hand ({priv?.hand?.length || 0})</h3>
                <button onClick={() => setRevealHand((r) => !r)} className="px-3 py-1.5 rounded-xl btn-ghost text-xs font-black">
                  {revealHand ? 'Hide Cards' : 'Tap to Reveal'}
                </button>
              </div>
              {!revealHand ? (
                <div className="h-28 rounded-2xl border-2 border-dashed border-[#4d3e5e] flex items-center justify-center text-xs font-bold text-[#c4b9a6]">
                  Privacy Cover Active — Tap "Reveal" when safe
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    {(priv?.hand || []).map((c) => {
                      const def = CARD_MAP[c.type] || { label: c.type, desc: '' };
                      const sel = selectedCardId === c.id;
                      return (
                        <button
                          key={c.id}
                          onClick={() => setSelectedCardId(sel ? null : c.id)}
                          className="bt-card rounded-2xl p-2.5 text-left space-y-1.5 border-2"
                          style={{ borderColor: sel ? '#f8d36f' : '#4d3e5e' }}
                        >
                          <CardArtwork type={c.type} />
                          <div className="text-xs font-black text-[#f6eedb]">{def.label}</div>
                          <div className="text-[10px] text-[#c4b9a6] leading-tight">{def.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  {canMorningAct && selectedCardId && (
                    <div className="bt-card rounded-xl p-3 space-y-2 border border-[#7ef2be]">
                      <div className="flex gap-1.5">
                        <button onClick={() => setSwapMode(false)} className={`flex-1 py-1.5 rounded-lg text-[11px] font-black ${!swapMode ? 'btn-emerald' : 'btn-ghost'}`}>Play Card</button>
                        <button onClick={() => setSwapMode(true)} className={`flex-1 py-1.5 rounded-lg text-[11px] font-black ${swapMode ? 'btn-sapphire' : 'btn-ghost'}`}>Trade With Player</button>
                      </div>
                      {(['CHECK', 'REMOVE'].includes(priv.hand.find((x) => x.id === selectedCardId)?.type) || swapMode) && (
                        <select value={selectedTargetId} onChange={(e) => setSelectedTargetId(e.target.value)} className="w-full rounded-xl px-3 py-2 text-xs border bt-input">
                          <option value="">Choose living player...</option>
                          {(swapMode ? livingOthers : allLiving).filter((p) => p.sessionId !== pub.quarantinedId).map((p) => (
                            <option key={p.sessionId} value={p.sessionId}>{p.name}</option>
                          ))}
                        </select>
                      )}
                      <button
                        onClick={() => {
                          if (swapMode) sendAction({ type: 'MORNING_SWAP_PLAYER_REQ', cardId: selectedCardId, targetId: selectedTargetId });
                          else sendAction({ type: 'MORNING_PLAY', cardId: selectedCardId, targetId: selectedTargetId });
                          setSelectedCardId(null); setSwapMode(false);
                        }}
                        className="w-full py-2.5 rounded-xl btn-gold text-xs font-black uppercase"
                      >
                        {swapMode ? 'Send Trade Offer' : 'Confirm Play'}
                      </button>
                      <button
                        onClick={() => { sendAction({ type: 'MORNING_SWAP_DECK', cardId: selectedCardId }); setSelectedCardId(null); }}
                        className="w-full py-2 rounded-xl btn-ghost text-[11px] font-bold"
                      >
                        Swap This Card With Deck
                      </button>
                    </div>
                  )}

                  {canMorningAct && (
                    <button onClick={() => sendAction({ type: 'MORNING_PASS' })} className="w-full py-2.5 rounded-xl btn-ghost text-xs font-black">
                      Pass Morning Turn
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'role' && (
          <div className="bt-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-black text-[#f8d36f]">Secret Role Card</h3>
              <button onClick={() => setRevealRole((r) => !r)} className="px-3 py-1.5 rounded-xl btn-ghost text-xs font-black">
                {revealRole ? 'Hide Role' : 'Tap to Reveal'}
              </button>
            </div>
            {!revealRole || !myRoleDetails ? (
              <div className="h-44 rounded-2xl border-2 border-dashed border-[#4d3e5e] flex items-center justify-center text-xs font-bold text-[#c4b9a6]">
                Shield your screen — tap "Reveal" privately
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-3.5">
                  <RoleArtwork roleName={myRoleDetails.name} icon={myRoleDetails.icon} color={myRoleDetails.accent} size="w-16 h-16" />
                  <div>
                    <h2 className="font-display text-xl font-black text-[#fff9ee]">{myRoleDetails.name}</h2>
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black border mt-0.5" style={{
                      backgroundColor: FACTION_META[myRoleDetails.faction].bg,
                      color: FACTION_META[myRoleDetails.faction].text,
                      borderColor: FACTION_META[myRoleDetails.faction].border,
                    }}>
                      {FACTION_META[myRoleDetails.faction].label}
                    </span>
                  </div>
                </div>
                <div className="bt-card rounded-xl p-3 space-y-2 text-xs leading-relaxed">
                  <p className="text-[#f6eedb]"><strong className="text-[#f8d36f]">Basic Idea:</strong> {myRoleDetails.basicIdea}</p>
                  <p className="text-[#ddd3c0]"><strong className="text-[#8ce0ff]">What You Do:</strong> {myRoleDetails.whatYouDo}</p>
                  <p className="font-bold text-[#7ef2be]">Win Condition: {myRoleDetails.winCondition}</p>
                  {priv?.pbAllies?.length > 0 && (
                    <p className="text-[#ff96a1] font-bold">Fellow Plaguebearers: {priv.pbAllies.join(', ')}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="bt-panel rounded-2xl p-4 space-y-3">
            <h3 className="font-display text-sm font-black text-[#f8d36f]">Private Deduction Notes</h3>
            <textarea
              rows={10}
              value={notesText}
              onChange={(e) => updateNotes(e.target.value)}
              placeholder="Track card plays, claims, plague checks, and alibis privately on your phone..."
              className="w-full rounded-xl p-3 text-xs leading-relaxed border bt-input"
            />
          </div>
        )}
      </div>

      {/* Bottom Tab Navigation Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-[110] border-t border-[#4d3e5e] px-2 py-2" style={{ backgroundColor: '#16121b' }}>
        <div className="max-w-xl mx-auto grid grid-cols-4 gap-1.5">
          {[
            { id: 'table', label: 'Table', icon: 'table' },
            { id: 'hand', label: pub?.phase === 'night' ? 'Duties' : 'Hand', icon: pub?.phase === 'night' ? 'moon' : 'hand' },
            { id: 'role', label: 'Role', icon: 'mask' },
            { id: 'notes', label: 'Notes', icon: 'note' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-black border ${activeTab === t.id ? 'btn-gold' : 'btn-ghost'}`}
            >
              <SigilIcon name={t.icon} className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Host Controls / Settings Drawer */}
      {showHostDrawer && (
        <div className="fixed inset-0 z-[150] p-4 flex items-center justify-center" style={{ backgroundColor: 'rgba(13,10,16,0.92)' }}>
          <div className="bt-panel w-full max-w-sm rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#f8d36f]">Table Controls</h3>
              <button onClick={() => setShowHostDrawer(false)} className="px-3 py-1 rounded-lg btn-ghost text-xs font-bold">Close</button>
            </div>
            <div className="bt-card rounded-xl p-2.5 flex items-center justify-between text-xs">
              <span className="font-bold" style={{ color: statusColor }}>{statusText}</span>
              <button onClick={handleManualReconnect} className="px-2.5 py-1 rounded-lg btn-emerald text-[10px] font-black">Reconnect</button>
            </div>
            <Toggle label="Sound Effects" checked={settings.soundEnabled} onChange={(v) => patchSetting('soundEnabled', v)} />
            {isHost && (
              <div className="space-y-2 pt-2 border-t border-[#4d3e5e]">
                <button onClick={() => { sendAction({ type: 'HOST_SKIP_TURN' }); setShowHostDrawer(false); }} className="w-full py-2.5 rounded-xl btn-sapphire text-xs font-black">
                  Force Advance Phase / Skip Turn
                </button>
                {pub?.phase === 'night' && (
                  <button onClick={() => { sendAction({ type: 'FORCE_RESOLVE_NIGHT' }); setShowHostDrawer(false); }} className="w-full py-2.5 rounded-xl btn-violet text-xs font-black">
                    Force Resolve Night Now
                  </button>
                )}
                <button onClick={returnToLobby} className="w-full py-2.5 rounded-xl btn-crimson text-xs font-black">
                  End Match & Return to Lobby
                </button>
              </div>
            )}
            <button onClick={handleLeaveToHome} className="w-full py-2 rounded-xl btn-ghost text-xs font-bold">
              Leave Room
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
