import {
  buildBurstKeypadChars,
  generateBursts,
  generateCallsign,
  generateParkRef,
} from './dxPotaGenerator';
import type { QsoFlowMode } from './models';
import { normalizeMorseText } from './morseScorer';
import { defaultRandom, type RandomSource } from './random';

export interface QsoStation {
  flow: QsoFlowMode;
  callsign: string;
  cqAudio: string;
  exchangeAudio: string;
  expectedExchange: string;
  exchangeHint: string;
  confirmationAudio: string;
  pitchOffsetHz: number;
  callsignKeypad: string[];
  exchangeKeypad: string[];
}

export interface QsoLogResult {
  expectedCall: string;
  loggedCall: string;
  callMatch: boolean;
  expectedExchange: string;
  loggedExchange: string;
  exchangeMatch: boolean;
  fullCleanQso: boolean;
}

const CONTEST_STATES = [
  'CT', 'NY', 'MA', 'PA', 'OH', 'FL', 'TX', 'CA',
  'WA', 'CO', 'NC', 'VA', 'IL', 'MI', 'GA', 'AZ',
];
const CONTEST_ZONES = ['03', '04', '05', '14', '15', '25'];
const CONTEST_SERIALS = ['TT1', 'TT4', 'TT9', 'T12', 'T28', 'ATT', 'EN', '1TT', '2NN'];

export function nextQsoStation(params: {
  mode: QsoFlowMode;
  pitchDriftEnabled: boolean;
  kochFilterLesson?: number | null;
  random?: RandomSource;
}): QsoStation {
  const {
    mode,
    pitchDriftEnabled,
    kochFilterLesson = null,
    random = defaultRandom,
  } = params;

  const activeFlow: QsoFlowMode =
    mode === 'MIXED'
      ? random.nextBoolean()
        ? 'POTA_HUNTER'
        : 'CONTEST_SP'
      : mode;

  const call =
    kochFilterLesson !== null
      ? generateBursts({
          track: 'CALLSIGNS',
          count: 4,
          kochFilterLesson,
          random,
        })[0]
      : generateCallsign(random);

  const pitchOffsetHz = pitchDriftEnabled ? random.nextIntRange(-65, 66) : 0;

  if (activeFlow === 'POTA_HUNTER') {
    const parkOrExchange =
      kochFilterLesson !== null
        ? generateBursts({
            track: 'EXCHANGES',
            count: 4,
            kochFilterLesson,
            random,
          })[0]
        : generateParkRef(random);

    const cqAudio =
      kochFilterLesson !== null ? `DE ${call} K` : `CQ POTA DE ${call} K`;
    const exchangeAudio =
      kochFilterLesson !== null ? parkOrExchange : `UR 5NN ${parkOrExchange} BK`;

    return {
      flow: 'POTA_HUNTER',
      callsign: call,
      cqAudio,
      exchangeAudio,
      expectedExchange: parkOrExchange,
      exchangeHint:
        kochFilterLesson !== null
          ? 'Copy the Koch-filtered exchange'
          : 'Copy the POTA Park Ref (e.g. US-1234)',
      confirmationAudio: 'TU 73 EE',
      pitchOffsetHz,
      callsignKeypad: buildBurstKeypadChars({
        activeBurst: call,
        track: 'CALLSIGNS',
        kochFilterLesson,
      }),
      exchangeKeypad: buildBurstKeypadChars({
        activeBurst: parkOrExchange,
        track: 'EXCHANGES',
        kochFilterLesson,
      }),
    };
  }

  let exchangeCore: string;
  if (kochFilterLesson !== null) {
    exchangeCore = generateBursts({
      track: 'EXCHANGES',
      count: 4,
      kochFilterLesson,
      random,
    })[0];
  } else {
    switch (random.nextInt(3)) {
      case 0:
        exchangeCore = `5NN ${CONTEST_STATES[random.nextInt(CONTEST_STATES.length)]}`;
        break;
      case 1:
        exchangeCore = `5NN ${CONTEST_ZONES[random.nextInt(CONTEST_ZONES.length)]}`;
        break;
      default:
        exchangeCore = `5NN ${CONTEST_SERIALS[random.nextInt(CONTEST_SERIALS.length)]}`;
        break;
    }
  }

  const cqAudio =
    kochFilterLesson !== null ? `DE ${call} K` : `CQ TEST ${call}`;
  const exchangeAudio =
    kochFilterLesson !== null ? exchangeCore : `${exchangeCore} BK`;

  return {
    flow: 'CONTEST_SP',
    callsign: call,
    cqAudio,
    exchangeAudio,
    expectedExchange: exchangeCore,
    exchangeHint: 'Copy 5NN + State / Zone / Cut Serial',
    confirmationAudio: `TU ${call}`,
    pitchOffsetHz,
    callsignKeypad: buildBurstKeypadChars({
      activeBurst: call,
      track: 'CALLSIGNS',
      kochFilterLesson,
    }),
    exchangeKeypad: buildBurstKeypadChars({
      activeBurst: exchangeCore,
      track: 'EXCHANGES',
      kochFilterLesson,
    }),
  };
}

export function evaluateQso(
  station: QsoStation,
  loggedCall: string,
  loggedExchange: string,
): QsoLogResult {
  const cleanExpCall = normalizeMorseText(station.callsign);
  const cleanActCall = normalizeMorseText(loggedCall);
  const cleanExpExch = normalizeMorseText(station.expectedExchange);
  const cleanActExch = normalizeMorseText(loggedExchange);

  const callMatch = cleanExpCall.length > 0 && cleanExpCall === cleanActCall;
  const exchangeMatch = cleanExpExch.length > 0 && cleanExpExch === cleanActExch;

  return {
    expectedCall: station.callsign,
    loggedCall: loggedCall.trim().toUpperCase(),
    callMatch,
    expectedExchange: station.expectedExchange,
    loggedExchange: loggedExchange.trim().toUpperCase(),
    exchangeMatch,
    fullCleanQso: callMatch && exchangeMatch,
  };
}
