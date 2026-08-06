import { JsonValue, UnflattenJSONRequest } from '@/types';

/**
 * Sentinel used to represent an empty object (`{}`) in the flat map.
 * Without it, empty objects would silently vanish during round-trips.
 */
export const EMPTY_OBJECT = "@@EMPTY_OBJECT@@";

/**
 * Sentinel used to represent an empty array (`[]`) in the flat map.
 */
export const EMPTY_ARRAY = "@@EMPTY_ARRAY@@";

/**
 * Escapes a single key segment so that `.`, `[`, `]` and `%` are reversible.
 *
 * - `.` is a path separator in the flat notation
 * - `[n]` is an array-index suffix in the flat notation
 * - `%` is the escape character itself (escaped first)
 */
export const escapeKeySegment = (key: string): string =>
  key.replace(/%/g, "%25").replace(/\./g, "%2E").replace(/\[/g, "%5B").replace(/\]/g, "%5D");

export const unescapeKeySegment = (key: string): string =>
  key.replace(/%5D/g, "]").replace(/%5B/g, "[").replace(/%2E/g, ".").replace(/%25/g, "%");

/**
 * Recursively flattens a JSON document into dotted paths.
 *
 * - Objects are traversed (`A.B.C`)
 * - Arrays are traversed by index (`ARR[0].KEY`, `ARR[0][1]` for nested arrays)
 * - Scalars become leaves
 * - Empty objects/arrays become sentinel leaves (see EMPTY_OBJECT / EMPTY_ARRAY)
 *
 * The returned flat map is the exact contract the AI receives (flat keys,
 * returned unchanged) and what `unflattenJSON` consumes.
 */
export const flattenJSON = (obj: any, prefix = ""): Record<string, JsonValue> => {
  const result: Record<string, JsonValue> = {};

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const item = obj[i];
      const itemKey = `${prefix}[${i}]`;
      if (item !== null && typeof item === "object") {
        Object.assign(result, flattenJSON(item, itemKey));
      } else {
        result[itemKey] = item as JsonValue;
      }
    }
    return result;
  }

  for (const key of Object.keys(obj)) {
    const value = obj[key];
    const safeKey = escapeKeySegment(key);
    const newKey = prefix ? `${prefix}.${safeKey}` : safeKey;

    if (value !== null && typeof value === "object") {
      if (Array.isArray(value)) {
        if (value.length === 0) {
          result[newKey] = EMPTY_ARRAY;
          continue;
        }
        Object.assign(result, flattenJSON(value, newKey));
      } else if (Object.keys(value).length === 0) {
        result[newKey] = EMPTY_OBJECT;
      } else {
        Object.assign(result, flattenJSON(value, newKey));
      }
    } else {
      result[newKey] = value as JsonValue;
    }
  }

  return result;
};

/**
 * Reconstructs a JSON document from the flat map.
 *
 * Supports dotted object paths (`A.B.C`), array index suffixes
 * (`ARR[0].KEY`, `ARR[0][1]`), and sentinels for empty objects/arrays.
 *
 * When `original` is provided it is used as a deep-cloned starting point —
 * the caller's object is never mutated.
 */
export const unflattenJSON = ({ flat, original }: UnflattenJSONRequest): any => {
  const result: any = original ? structuredClone(original) : {};

  for (const fullKey of Object.keys(flat)) {
    const segments = fullKey.split(".");

    let acc: any = result;

    for (let i = 0; i < segments.length; i++) {
      const isLast = i === segments.length - 1;

      if (isLast) {
        setDeep(acc, segments[i], flat[fullKey]);
      } else {
        acc = ensureContainer(acc, segments[i]);
      }
    }
  }

  return result;
};

/**
 * Parses a path segment like `ITEMS[0]` or `[1][2]` into a base name and a
 * list of array indices. Plain segments return no indices.
 */
const parseSegment = (segment: string): { name: string; indices: number[] } => {
  const match = /^(.+?)((\[\d+\])+)$/.exec(segment);

  if (!match) {
    return { name: segment, indices: [] };
  }

  const indices: number[] = [];
  const indexRegex = /\[(\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = indexRegex.exec(match[2])) !== null) {
    indices.push(Number(m[1]));
  }

  return { name: match[1] || "", indices };
};

/**
 * Navigates (creating as needed) into an array slot chain for the current
 * segment and returns the container for the next segment.
 *
 * Segment `A[0][1]` on `acc`: ensures `acc.A` is an array, ensures
 * `acc.A[0]` is an object, returns `acc.A[0]`.
 */
const ensureContainer = (acc: any, segment: string): any => {
  const { name, indices } = parseSegment(segment);

  if (indices.length === 0) {
    const key = unescapeKeySegment(name);
    if (!acc[key] || typeof acc[key] !== "object" || acc[key] === null) {
      acc[key] = {};
    }
    return acc[key];
  }

  let current = acc;

  for (let i = 0; i < indices.length; i++) {
    if (name && i === 0) {
      if (!Array.isArray(current[name])) {
        current[name] = [];
      }
      current = current[name];
    }

    const index = indices[i];

    if (i === indices.length - 1) {
      if (!current[index] || typeof current[index] !== "object" || current[index] === null) {
        current[index] = {};
      }
      return current[index];
    }

    if (!Array.isArray(current[index])) {
      current[index] = [];
    }
    current = current[index];
  }

  return current;
};

/**
 * Writes the leaf value for the final segment of a path.
 */
const setDeep = (acc: any, segment: string, value: JsonValue): void => {
  const { name, indices } = parseSegment(segment);

  if (indices.length === 0) {
    acc[unescapeKeySegment(name)] = restoreValue(value);
    return;
  }

  let current = acc;

  for (let i = 0; i < indices.length; i++) {
    if (name && i === 0) {
      if (!Array.isArray(current[name])) {
        current[name] = [];
      }
      current = current[name];
    }

    const index = indices[i];

    if (i === indices.length - 1) {
      current[index] = restoreValue(value);
      return;
    }

    if (!Array.isArray(current[index])) {
      current[index] = [];
    }
    current = current[index];
  }
};

const restoreValue = (value: JsonValue): any => {
  if (value === EMPTY_OBJECT) return {};
  if (value === EMPTY_ARRAY) return [];
  return value;
};
