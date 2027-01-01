import { charactersForLesson, clamp, KOCH_SEQUENCE, MORSE_TABLE } from './lcwoCurriculum';
import type { DrillTrack } from './models';
import { defaultRandom, type RandomSource } from './random';

const US_PREFIXES = [
  'K', 'W', 'N', 'AA', 'AB', 'AC', 'AD', 'AE', 'AF', 'AG', 'AI', 'AJ', 'AK', 'AL',
  'KA', 'KB', 'KC', 'KD', 'KE', 'KF', 'KG', 'KI', 'KJ', 'KK', 'KM', 'KN', 'KO', 'KR', 'KS', 'KT', 'KU', 'KV', 'KW', 'KX', 'KY', 'KZ',
  'NA', 'NB', 'NC', 'ND', 'NE', 'NF', 'NG', 'NI', 'NJ', 'NK', 'NM', 'NN', 'NO', 'NR', 'NS', 'NT', 'NU', 'NV', 'NW', 'NX', 'NY', 'NZ',
  'WA', 'WB', 'WC', 'WD', 'WE', 'WF', 'WG', 'WI', 'WJ', 'WK', 'WM', 'WN', 'WO', 'WR', 'WS', 'WT', 'WU', 'WV', 'WW', 'WX', 'WY', 'WZ',
];

const DX_PREFIXES = [
  'DL', 'DJ', 'DK', 'G', 'M', 'GW', 'GM', 'F', 'I', 'IK', 'IZ', 'EA', 'CT',
  'PA', 'ON', 'SM', 'OH', 'LA', 'OZ', 'OK', 'SP', 'HA', 'OE', 'HB9', 'YU',
  'JA', 'JH', 'JR', 'JE', 'VK', 'ZL', 'VE', 'VA', 'PY', 'LU', 'CE', 'ZS', 'KH6', 'KL7',
];

const US_STATES = [
  'CT', 'MA', 'ME', 'NH', 'RI', 'VT', 'NJ', 'NY', 'PA', 'DE', 'MD', 'VA', 'NC', 'SC', 'GA', 'FL',
  'OH', 'MI', 'IN', 'IL', 'WI', 'MN', 'IA', 'MO', 'TX', 'OK', 'KS', 'NE', 'CO', 'NM', 'AZ', 'UT',
  'CA', 'OR', 'WA', 'ID', 'MT', 'WY', 'NV', 'TN', 'KY', 'AL', 'MS', 'LA', 'AR',
];

const CQ_ZONES = ['03', '04', '05', '08', '14', '15', '16', '20', '25', '30', '31', '33'];

const CUT_SERIALS = [
  'TT1', 'TT2', 'TT3', 'TT4', 'TT5', 'TT7', 'TT8', 'TT9', 'T12', 'T24', 'T38', 'T5N',
  'ATT', 'EN', '5NN', '599', '1TT', '2NN', '3TT', '4EN', 'A5', 'N9',
];

const POTA_PARK_PREFIXES = ['US', 'CA', 'GB', 'DE', 'JP', 'AU', 'FR', 'IT', 'NL'];

const HIGH_VALUE_ABBREVS = [
  'CQ', 'CQ DX', 'CQ POTA', 'DE', 'TU', '73', 'QRL?', 'QRZ?', 'AGN', 'AGN?',
  'NR', 'NR?', 'K', 'BK', 'QSL', 'QTH', 'FB', 'SRI', 'ES', 'PSE', 'GA', 'GE',
  'GM', 'R', 'RR', 'CFM', 'UR', 'RST', 'HW?', 'UP', 'POTA', 'SOTA',
];

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isLetter(ch: string): boolean {
  return ch >= 'A' && ch <= 'Z';
}

export function generateCallsign(random: RandomSource = defaultRandom): string {
  const isDx = random.nextFloat() < 0.45;
  let base: string;
  if (!isDx) {
    const prefix = US_PREFIXES[random.nextInt(US_PREFIXES.length)];
    const digit = random.nextIntRange(0, 10);
    const suffixLen =
      prefix.length === 1 ? random.nextIntRange(1, 4) : random.nextIntRange(1, 3);
    let suffix = '';
    for (let i = 0; i < suffixLen; i++) {
      suffix += LETTERS[random.nextInt(LETTERS.length)];
    }
    base = `${prefix}${digit}${suffix}`;
  } else {
    const prefix = DX_PREFIXES[random.nextInt(DX_PREFIXES.length)];
    const hasDigit = isDigit(prefix[prefix.length - 1]);
    const digitPart = hasDigit ? '' : String(random.nextIntRange(0, 10));
    const suffixLen = random.nextIntRange(2, 4);
    let suffix = '';
    for (let i = 0; i < suffixLen; i++) {
      suffix += LETTERS[random.nextInt(LETTERS.length)];
    }
    base = `${prefix}${digitPart}${suffix}`;
  }
  return random.nextFloat() < 0.14 ? `${base}/P` : base;
}

export function generateParkRef(random: RandomSource = defaultRandom): string {
  const country =
    random.nextFloat() < 0.65
      ? 'US'
      : POTA_PARK_PREFIXES[random.nextInt(POTA_PARK_PREFIXES.length)];
  const number = random.nextIntRange(1000, 9999);
  return `${country}-${number}`;
}

export function generateExchange(random: RandomSource = defaultRandom): string {
  switch (random.nextInt(7)) {
    case 0:
      return `5NN ${US_STATES[random.nextInt(US_STATES.length)]}`;
    case 1:
      return `5NN ${CQ_ZONES[random.nextInt(CQ_ZONES.length)]}`;
    case 2:
      return `599 ${US_STATES[random.nextInt(US_STATES.length)]}`;
    case 3:
      return `5NN ${CUT_SERIALS[random.nextInt(CUT_SERIALS.length)]}`;
    case 4:
      return `TU ${generateCallsign(random)}`;
    case 5:
      return `5NN ${generateParkRef(random)}`;
    default:
      return `NR ${CUT_SERIALS[random.nextInt(CUT_SERIALS.length)]}`;
  }
}

export function generateAbbreviationBurst(random: RandomSource = defaultRandom): string {
  if (random.nextFloat() < 0.28) {
    return generateParkRef(random);
  }
  return HIGH_VALUE_ABBREVS[random.nextInt(HIGH_VALUE_ABBREVS.length)];
}

export function generateBursts(params: {
  track: DrillTrack;
  count?: number;
  kochFilterLesson?: number | null;
  random?: RandomSource;
}): string[] {
  const { track, count = 12, kochFilterLesson = null, random = defaultRandom } = params;
  const safeCount = clamp(count, 4, 24);

  if (kochFilterLesson === null || track === 'KOCH') {
    return Array.from({ length: safeCount }, () => {
      switch (track) {
        case 'CALLSIGNS':
          return generateCallsign(random);
        case 'EXCHANGES':
          return generateExchange(random);
        case 'ABBREVIATIONS':
          return generateAbbreviationBurst(random);
        case 'KOCH':
          return 'KM';
      }
    });
  }

  const unlocked = charactersForLesson(kochFilterLesson);
  const unlockedSet = new Set(unlocked);
  const unlockedLettersList = unlocked.filter(isLetter);
  const unlockedLetters =
    unlockedLettersList.length > 0 ? unlockedLettersList : unlocked;
  const unlockedDigits = unlocked.filter(isDigit);

  const validAbbrevs = HIGH_VALUE_ABBREVS.filter((phrase) =>
    [...phrase].every((ch) => ch === ' ' || unlockedSet.has(ch)),
  );
  const validStates = US_STATES.filter((st) =>
    [...st].every((ch) => unlockedSet.has(ch)),
  );
  const validCutSerials = CUT_SERIALS.filter((s) =>
    [...s].every((ch) => unlockedSet.has(ch)),
  );
  const validUsPrefixes = US_PREFIXES.filter((p) =>
    [...p].every((ch) => unlockedSet.has(ch)),
  );
  const validDxPrefixes = DX_PREFIXES.filter((p) =>
    [...p].every((ch) => unlockedSet.has(ch)),
  );

  const pickFrom = (arr: readonly string[], n: number) => {
    let out = '';
    for (let i = 0; i < n; i++) out += arr[random.nextInt(arr.length)];
    return out;
  };

  const makeFilteredCallsign = (): string => {
    const prefixPool = [...validUsPrefixes, ...validDxPrefixes];
    const prefix =
      prefixPool.length > 0
        ? prefixPool[random.nextInt(prefixPool.length)]
        : pickFrom(unlockedLetters, Math.min(2, unlockedLetters.length));
    const mid =
      unlockedDigits.length > 0
        ? unlockedDigits[random.nextInt(unlockedDigits.length)]
        : '';
    const suffixLen = mid
      ? random.nextIntRange(2, 4)
      : random.nextIntRange(1, 3);
    const suffix = pickFrom(unlockedLetters, suffixLen);
    const base = `${prefix}${mid}${suffix}`.slice(0, 6);
    return unlockedSet.has('/') && unlockedSet.has('P') && random.nextFloat() < 0.16
      ? `${base}/P`
      : base;
  };

  const makeFilteredExchange = (): string => {
    let rst: string;
    if (unlockedSet.has('5') && unlockedSet.has('N')) {
      rst = '5NN';
    } else if (unlockedSet.has('5') && unlockedSet.has('9')) {
      rst = '599';
    } else if (unlockedSet.has('T') && unlockedSet.has('U')) {
      rst = 'TU';
    } else {
      rst = pickFrom(unlocked, Math.min(3, unlocked.length));
    }
    let tail: string;
    if (validStates.length > 0 && random.nextFloat() < 0.45) {
      tail = validStates[random.nextInt(validStates.length)];
    } else if (validCutSerials.length > 0 && random.nextFloat() < 0.5) {
      tail = validCutSerials[random.nextInt(validCutSerials.length)];
    } else {
      tail = pickFrom(unlocked, 2);
    }
    return `${rst} ${tail}`;
  };

  const makeFilteredAbbrev = (): string => {
    if (validAbbrevs.length > 0 && random.nextFloat() < 0.75) {
      return validAbbrevs[random.nextInt(validAbbrevs.length)];
    }
    return pickFrom(unlocked, random.nextIntRange(2, 4));
  };

  return Array.from({ length: safeCount }, () => {
    switch (track) {
      case 'CALLSIGNS':
        return makeFilteredCallsign();
      case 'EXCHANGES':
        return makeFilteredExchange();
      case 'ABBREVIATIONS':
        return makeFilteredAbbrev();
    }
  });
}

export function buildBurstKeypadChars(params: {
  activeBurst: string;
  track: DrillTrack;
  maxKeys?: number;
  kochFilterLesson?: number | null;
}): string[] {
  const { activeBurst, track, maxKeys = 15, kochFilterLesson = null } = params;
  const required = new Set<string>();
  for (const ch of activeBurst.toUpperCase()) {
    if (ch in MORSE_TABLE) required.add(ch);
  }

  let distractorPool: readonly string[];
  if (kochFilterLesson !== null) {
    distractorPool = charactersForLesson(kochFilterLesson);
  } else {
    switch (track) {
      case 'CALLSIGNS':
        distractorPool = [
          'K', 'W', 'N', 'D', 'L', 'J', 'A', 'V', 'E', '1',
          '2', '3', '5', '7', '9', '/', 'P', 'R', 'M', 'S',
        ];
        break;
      case 'EXCHANGES':
        distractorPool = [
          '5', 'N', '9', 'T', 'U', 'A', 'E', '0', '1', '4',
          'C', 'M', 'R', '-', 'K', 'W',
        ];
        break;
      case 'ABBREVIATIONS':
        distractorPool = [
          'C', 'Q', 'D', 'E', 'T', 'U', '7', '3', 'R', 'L',
          '?', 'A', 'G', 'N', 'K', 'B', '-', '1', '2', '4',
        ];
        break;
      case 'KOCH':
        distractorPool = KOCH_SEQUENCE;
        break;
    }
  }

  const targetSize =
    kochFilterLesson !== null
      ? Math.max(required.size, Math.min(distractorPool.length, clamp(maxKeys, 6, 18)))
      : Math.max(required.size, clamp(maxKeys, 10, 18));

  for (const ch of distractorPool) {
    if (required.size >= targetSize) break;
    required.add(ch);
  }

  const rank = (ch: string) => (isDigit(ch) ? 0 : isLetter(ch) ? 1 : 2);
  return Array.from(required).sort((a, b) => {
    const r = rank(a) - rank(b);
    return r !== 0 ? r : a.localeCompare(b);
  });
}
