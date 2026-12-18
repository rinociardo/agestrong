// validate.js — checks a value against a JSON Schema (draft 2020-12 subset).
// Supported keywords, and nothing else (unknown keywords throw, so a schema
// never silently means less than it says):
//   type, enum, const, properties, required, additionalProperties, items,
//   minItems, maxItems, uniqueItems, minimum, maximum, minLength, maxLength,
//   pattern, anyOf, $ref ('#/$defs/name'), $defs, $schema, $id, title,
//   description, $comment, default, examples.
// Returns a list of { path, message }; empty means valid.

const KNOWN = new Set(['type', 'enum', 'const', 'properties', 'required', 'additionalProperties',
  'items', 'minItems', 'maxItems', 'uniqueItems', 'minimum', 'maximum', 'minLength', 'maxLength',
  'pattern', 'anyOf', '$ref', '$defs', '$schema', '$id', 'title', 'description', '$comment',
  'default', 'examples']);

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}
function typeMatches(want, v) {
  const got = typeOf(v);
  return want === got || (want === 'number' && got === 'integer');
}

export function validate(schema, value, root = schema, path = '$', errors = []) {
  if (schema === true) return errors;
  if (schema === false) { errors.push({ path, message: 'not allowed' }); return errors; }
  for (const k of Object.keys(schema)) if (!KNOWN.has(k)) throw new Error(`schema keyword not supported: ${k}`);

  if (schema.$ref) {
    const m = /^#\/\$defs\/(.+)$/.exec(schema.$ref);
    if (!m || !root.$defs || !root.$defs[m[1]]) throw new Error(`unresolved $ref ${schema.$ref}`);
    validate(root.$defs[m[1]], value, root, path, errors);
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some(t => typeMatches(t, value))) {
      errors.push({ path, message: `should be ${types.join(' or ')}, is ${typeOf(value)}` });
      return errors;
    }
  }
  if ('const' in schema && JSON.stringify(value) !== JSON.stringify(schema.const))
    errors.push({ path, message: `should be ${JSON.stringify(schema.const)}` });
  if (schema.enum && !schema.enum.some(e => JSON.stringify(e) === JSON.stringify(value)))
    errors.push({ path, message: `should be one of ${schema.enum.map(e => JSON.stringify(e)).join(', ')}` });

  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) errors.push({ path, message: `should be ≥ ${schema.minimum}` });
    if (schema.maximum != null && value > schema.maximum) errors.push({ path, message: `should be ≤ ${schema.maximum}` });
  }
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) errors.push({ path, message: `should have at least ${schema.minLength} characters` });
    if (schema.maxLength != null && value.length > schema.maxLength) errors.push({ path, message: `should have at most ${schema.maxLength} characters` });
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push({ path, message: `should match ${schema.pattern}` });
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) errors.push({ path, message: `should have at least ${schema.minItems} items` });
    if (schema.maxItems != null && value.length > schema.maxItems) errors.push({ path, message: `should have at most ${schema.maxItems} items` });
    if (schema.uniqueItems && new Set(value.map(v => JSON.stringify(v))).size !== value.length) errors.push({ path, message: 'items should be unique' });
    if (schema.items) value.forEach((v, i) => validate(schema.items, v, root, `${path}[${i}]`, errors));
  }
  if (typeOf(value) === 'object') {
    for (const r of schema.required || []) if (!(r in value)) errors.push({ path, message: `missing "${r}"` });
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) validate(props[k], v, root, `${path}.${k}`, errors);
      else if (schema.additionalProperties === false) errors.push({ path, message: `unexpected "${k}"` });
      else if (typeof schema.additionalProperties === 'object') validate(schema.additionalProperties, v, root, `${path}.${k}`, errors);
    }
  }
  if (schema.anyOf) {
    const ok = schema.anyOf.some(s => validate(s, value, root, path, []).length === 0);
    if (!ok) errors.push({ path, message: 'matches none of the allowed shapes' });
  }
  return errors;
}

export function describe(errors, max = 3) {
  return errors.slice(0, max).map(e => `${e.path}: ${e.message}`).join('; ') + (errors.length > max ? ` (+${errors.length - max} more)` : '');
}
