// The Symbol Identification Code: 30 digits made from the stored fields, and back (APP-6(E) Ver 1
// Annex A, A.4 to A.13). Digits: 1-2 version, 3 context, 4 standard identity, 5-6 symbol set, 7 status,
// 8 headquarters/task force/dummy, 9-10 amplifier, 11-16 entity, 17-18 sector 1, 19-20 sector 2,
// 21 and 22 the common-modifier digits, 23-27 reserved, 28-30 geographical entity (a country). The app
// does not store 23-30: the standard does not give the list of geographical codes.
import { SidcSchema, type Sidc } from '../model/schema';

const UNUSED = '00000000';

export function sidcToString(s: Sidc): string {
  return (
    s.version +
    s.context +
    s.standardIdentity +
    s.symbolSet +
    s.status +
    s.hqTfDummy +
    s.amplifier +
    s.entity +
    s.sector1 +
    s.sector2 +
    s.commonSector1 +
    s.commonSector2 +
    UNUSED
  );
}

/**
 * The fields of a 30-digit code; undefined when it is not one the app can store: another version or
 * symbol set, or digits 23-30 in use. Whether its values exist is for validateSymbol().
 */
export function sidcFromString(code: string): Sidc | undefined {
  if (!/^\d{30}$/.test(code) || !code.endsWith(UNUSED)) return undefined;
  const parsed = SidcSchema.safeParse({
    version: code.slice(0, 2),
    context: code[2],
    standardIdentity: code[3],
    symbolSet: code.slice(4, 6),
    status: code[6],
    hqTfDummy: code[7],
    amplifier: code.slice(8, 10),
    entity: code.slice(10, 16),
    sector1: code.slice(16, 18),
    sector2: code.slice(18, 20),
    commonSector1: code[20],
    commonSector2: code[21],
  });
  return parsed.success ? parsed.data : undefined;
}

/** A plain symbol: friend, present, reality, with no amplifiers or modifiers. */
export function plainSidc(symbolSet: Sidc['symbolSet'], entity: string): Sidc {
  return {
    version: '14',
    context: '0',
    standardIdentity: '3',
    symbolSet,
    status: '0',
    hqTfDummy: '0',
    amplifier: '00',
    entity,
    sector1: '00',
    sector2: '00',
    commonSector1: '0',
    commonSector2: '0',
  };
}
