import { getIntegerIdColumn } from './identifiers';
import type { ColumnDef, Dialect, TableDef } from './types';

const FIRST_NAMES = [
  'Ava', 'Liam', 'Mia', 'Noah', 'Zoe', 'Ethan', 'Isla', 'Lucas', 'Nora', 'Mason',
  'Elena', 'Owen', 'Sofia', 'Leo', 'Amara', 'Finn', 'Priya', 'Diego', 'Hana', 'Omar',
  'Clara', 'Jonas', 'Maya', 'Theo', 'Ines', 'Kai', 'Layla', 'Mateo', 'Ruby', 'Sam',
];

const LAST_NAMES = [
  'Carter', 'Bennett', 'Nguyen', 'Silva', 'Khan', 'Fischer', 'Moreau', 'Rossi', 'Kim', 'Patel',
  'Andersson', 'Garcia', 'Okafor', 'Novak', 'Tanaka', 'Murphy', 'Haddad', 'Kowalski', 'Larsen', 'Mensah',
  'Rivera', 'Schmidt', 'Dubois', 'Ibrahim', 'Chen', 'Costa', 'Walsh', 'Petrov', 'Yilmaz', 'Sato',
];

const CITIES = [
  'Austin', 'Berlin', 'Lisbon', 'Toronto', 'Osaka', 'Nairobi', 'Dublin', 'Seattle',
  'Barcelona', 'Melbourne', 'Cape Town', 'Montreal', 'Stockholm', 'Singapore', 'Denver',
];

const COUNTRIES = [
  'United States', 'Germany', 'Portugal', 'Canada', 'Japan', 'Kenya', 'Ireland',
  'Australia', 'Spain', 'South Africa', 'Sweden', 'Singapore', 'Brazil', 'France',
];

const COUNTRY_CODES = ['US', 'DE', 'PT', 'CA', 'JP', 'KE', 'IE', 'AU', 'ES', 'ZA', 'SE', 'SG', 'BR', 'FR'];

const STREETS = [
  'Maple Street', 'Oak Avenue', 'Cedar Lane', 'Sunset Boulevard', 'River Road',
  'Pine Court', 'Harbor Way', 'Lakeview Drive', 'Market Street', 'Hillcrest Road',
];

const COMPANIES = [
  'Northwind Labs', 'Blue Harbor', 'Cedar & Co', 'Lumen Works', 'Atlas Supply',
  'Brightline', 'Orbit Digital', 'Summit Goods', 'Harbor & Finch', 'Nova Retail',
];

const PRODUCT_ADJECTIVES = [
  'Wireless', 'Ergonomic', 'Portable', 'Premium', 'Compact', 'Smart', 'Classic',
  'Eco', 'Ultra', 'Everyday', 'Pro', 'Mini',
];

const PRODUCT_NOUNS = [
  'Headphones', 'Keyboard', 'Backpack', 'Coffee Grinder', 'Desk Lamp', 'Water Bottle',
  'Notebook', 'Speaker', 'Phone Stand', 'Chair', 'Mouse', 'Travel Mug',
];

const CATEGORY_NAMES = [
  'Electronics', 'Home & Kitchen', 'Office', 'Outdoors', 'Audio', 'Accessories',
  'Fitness', 'Travel', 'Books', 'Toys',
];

const COLORS = ['Black', 'White', 'Slate', 'Navy', 'Forest', 'Sand', 'Coral', 'Silver'];
const LANGUAGES = ['English', 'Spanish', 'French', 'German', 'Portuguese', 'Japanese'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];
const ROLES = ['admin', 'editor', 'viewer', 'customer', 'manager'];
const JOB_TITLES = ['Product Designer', 'Software Engineer', 'Data Analyst', 'Operations Lead', 'Marketing Manager', 'Support Specialist'];
const DEPARTMENTS = ['Engineering', 'Design', 'Operations', 'Marketing', 'Sales', 'Support'];
const TAGS = ['featured', 'new', 'sale', 'limited', 'popular', 'eco', 'premium'];
const US_STATES = ['California', 'Texas', 'New York', 'Washington', 'Colorado', 'Florida', 'Oregon', 'Illinois'];
const LOREM = [
  'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit', 'sed', 'do',
  'eiusmod', 'tempor', 'incididunt', 'ut', 'labore', 'et', 'dolore', 'magna', 'aliqua', 'enim',
  'ad', 'minim', 'veniam', 'quis', 'nostrud', 'exercitation', 'ullamco', 'laboris', 'nisi',
  'aliquip', 'ex', 'ea', 'commodo', 'consequat',
];

const PRODUCT_DESCRIPTION_SENTENCES = [
  'A versatile option designed for everyday use.',
  'Built with quality materials and attention to detail.',
  'A practical choice that balances comfort, durability, and value.',
  'Designed to fit easily into your daily routine.',
  'A reliable pick for both everyday tasks and special occasions.',
  'Thoughtfully made to deliver consistent results over time.',
  'A clean, modern design that works well in a variety of settings.',
  'An easy-to-use option with a focus on simplicity and performance.',
  'A well-rounded selection that meets the needs of busy users.',
  'Made for people who value quality and straightforward functionality.',
];

const PERSON_DESCRIPTION_SENTENCES = [
  'A detail-oriented professional with a focus on quality and follow-through.',
  'Experienced in collaborating with cross-functional teams and delivering results.',
  'Curious by nature, with an interest in learning and thoughtful execution.',
  'Comfortable working independently and communicating clearly with stakeholders.',
  'Known for a calm, practical approach to complex problems.',
  'Brings a strong mix of technical skill, empathy, and reliability.',
  'Motivated by clean work, clear communication, and steady improvement.',
  'A dependable teammate who enjoys turning ideas into useful outcomes.',
  'Focused on building thoughtful solutions that are easy to maintain.',
  'Brings energy, curiosity, and a willingness to help others succeed.',
];

const GENERIC_DESCRIPTION_SENTENCES = [
  'A clear and practical option designed for everyday use.',
  'Built with attention to detail and a focus on reliability.',
  'A flexible choice that works well across a range of situations.',
  'Designed to be simple, useful, and easy to work with.',
  'A thoughtful option that balances quality, clarity, and value.',
  'Made to deliver consistent results without unnecessary complexity.',
  'A well-rounded selection with a focus on long-term usefulness.',
  'An adaptable option that fits neatly into existing workflows.',
  'A dependable choice for teams that value clarity and efficiency.',
  'Created with a focus on quality, usability, and steady performance.',
];

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngFor(seed: number, ...parts: Array<string | number>): () => number {
  let hash = seed >>> 0;
  for (const part of parts) {
    hash = (hash ^ hashString(String(part))) >>> 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return mulberry32(hash);
}

export function pick<T>(rng: () => number, values: readonly T[]): T {
  return values[Math.floor(rng() * values.length) % values.length];
}

export function randomInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function randomFloat(rng: () => number, min: number, max: number, decimals = 2): number {
  const value = rng() * (max - min) + min;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function formatDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function formatTimestamp(date: Date): string {
  return `${formatDate(date)} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function randomDate(rng: () => number, startYear: number, endYear: number): string {
  const start = Date.UTC(startYear, 0, 1);
  const end = Date.UTC(endYear, 11, 31);
  return formatDate(new Date(start + rng() * (end - start)));
}

function randomTimestamp(rng: () => number, startYear: number, endYear: number): string {
  const start = Date.UTC(startYear, 0, 1);
  const end = Date.UTC(endYear, 11, 31, 23, 59, 59);
  return formatTimestamp(new Date(start + rng() * (end - start)));
}

function datePlusDays(index: number, baseYear = 2020): string {
  const date = new Date(Date.UTC(baseYear, 0, 1));
  date.setUTCDate(date.getUTCDate() + index);
  return formatDate(date);
}

function timestampPlusMinutes(index: number, baseYear = 2020): string {
  const date = new Date(Date.UTC(baseYear, 0, 1));
  date.setUTCMinutes(date.getUTCMinutes() + index * 17);
  return formatTimestamp(date);
}

function truncate(value: string, maxLength?: number): string {
  if (!maxLength || value.length <= maxLength) return value;
  return value.slice(0, maxLength);
}

function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const DESCRIPTION_TOKENS = new Set([
  'description',
  'desc',
  'summary',
  'bio',
  'about',
  'note',
  'notes',
  'comment',
  'comments',
  'message',
  'body',
  'excerpt',
  'caption',
  'details',
  'content',
]);

const DESCRIPTION_EXCLUDED_TOKENS = new Set([
  'id',
  'uuid',
  'key',
  'code',
  'type',
  'kind',
  'status',
  'slug',
  'url',
  'uri',
  'path',
  'name',
  'title',
  'label',
  'flag',
  'count',
  'number',
  'num',
  'total',
  'amount',
  'size',
  'length',
  'email',
  'phone',
]);

function isDescriptionColumn(name: string): boolean {
  const tokens = nameTokens(name);
  if (!tokens.some((token) => DESCRIPTION_TOKENS.has(token))) return false;
  return !tokens.some((token) => DESCRIPTION_EXCLUDED_TOKENS.has(token));
}

function isShortDescription(name: string): boolean {
  return /(^|_)(short|summary|excerpt|caption|bio)(_|$)/.test(name.toLowerCase());
}

function isIpColumn(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower === 'ip' ||
    lower === 'ip_address' ||
    lower === 'ipaddress' ||
    lower === 'ip_addr' ||
    lower === 'ipaddr' ||
    lower === 'remote_addr' ||
    lower === 'ipv4' ||
    lower === 'ipv6' ||
    lower.endsWith('_ip') ||
    lower.startsWith('ip_') ||
    lower.startsWith('ipv4') ||
    lower.startsWith('ipv6') ||
    lower.includes('_ip_')
  );
}

function descriptionSentencePool(kind: string): readonly string[] {
  if (kind === 'person') return PERSON_DESCRIPTION_SENTENCES;
  if (kind === 'product' || kind === 'category') return PRODUCT_DESCRIPTION_SENTENCES;
  return GENERIC_DESCRIPTION_SENTENCES;
}

function takeSentences(
  rng: () => number,
  pool: readonly string[],
  count: number,
): string[] {
  const remaining = [...pool];
  const selected: string[] = [];
  for (let i = 0; i < count && remaining.length > 0; i++) {
    const index = Math.floor(rng() * remaining.length) % remaining.length;
    selected.push(remaining[index]);
    remaining.splice(index, 1);
  }
  return selected;
}

function descriptionFor(
  rng: () => number,
  options: { short?: boolean; maxLength?: number; kind?: string } = {},
): string {
  const short = options.short ?? false;
  const sentenceCount = short ? 1 : randomInt(rng, 2, 4);
  const pool = descriptionSentencePool(options.kind ?? 'generic');
  const parts = takeSentences(rng, pool, sentenceCount);
  let text = parts.join(' ');

  if (options.maxLength !== undefined) {
    const limit = Math.max(0, options.maxLength);
    if (limit === 0) return '';
    if (text.length > limit) {
      const cut = text.slice(0, Math.max(0, limit - 1));
      const lastSpace = cut.lastIndexOf(' ');
      const trimmed = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
      text = `${trimmed.replace(/[.,;:!?]+$/, '')}.`;
      if (text.length > limit) text = text.slice(0, limit);
    }
  }
  return text;
}

function uniqueText(column: ColumnDef, table: TableDef, index: number, seed: number): string {
  const name = column.name.toLowerCase();
  const n = index + 1;
  let base = `${column.name}_${n}`;
  let suffix = `_${n}`;

  if (isDescriptionColumn(name)) {
    const uniqueSuffix = ` (${n}).`;
    const budget = column.type.maxLength
      ? Math.max(0, column.type.maxLength - uniqueSuffix.length)
      : undefined;
    const rng = rngFor(seed, table.name, column.name, 'description', n);
    base = descriptionFor(rng, {
      short: isShortDescription(name),
      maxLength: budget,
      kind: tableKind(table),
    }).replace(/\.$/, '');
    suffix = uniqueSuffix;
  } else if (name.includes('email')) {
    const first = pick(rngFor(seed, table.name, column.name, 'first', n), FIRST_NAMES);
    const last = pick(rngFor(seed, table.name, column.name, 'last', n), LAST_NAMES);
    base = `${first.toLowerCase()}.${last.toLowerCase()}`;
    suffix = `${n}@example.com`;
  } else if (name.includes('username') || name === 'handle' || name === 'login') {
    base = 'user';
    suffix = `_${n}`;
  } else if (name.includes('slug')) {
    base = slugify(column.name) || 'item';
    suffix = `-${n}`;
  } else if (name.includes('sku') || name.includes('code')) {
    base = 'SKU';
    suffix = `-${pad(n, 5)}`;
  } else if (name.includes('phone') || name.includes('mobile')) {
    base = '+1-555';
    suffix = `-${pad(1000 + (n % 9000), 4)}`;
  } else if (name === 'name' || name.includes('title') || name.includes('label')) {
    base = pick(rngFor(seed, table.name, column.name, 'label', n), CATEGORY_NAMES);
    suffix = ` ${n}`;
  } else if (name.includes('country')) {
    base = pick(rngFor(seed, table.name, column.name, 'country', n), COUNTRIES);
    suffix = ` ${n}`;
  } else if (name.includes('city')) {
    base = pick(rngFor(seed, table.name, column.name, 'city', n), CITIES);
    suffix = ` ${n}`;
  }

  const combined = `${base}${suffix}`;
  if (column.type.maxLength && combined.length > column.type.maxLength) {
    const room = Math.max(0, column.type.maxLength - suffix.length);
    return truncate(`${base.slice(0, room)}${suffix}`, column.type.maxLength);
  }
  return combined;
}

export function uuidFor(seed: number, ...parts: Array<string | number>): string {
  const rng = rngFor(seed, 'uuid', ...parts);
  const bytes = Array.from({ length: 16 }, () => Math.floor(rng() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((byte) => pad(byte, 2).slice(-2)).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function hexFor(seed: number, length: number): string {
  const rng = rngFor(seed, 'blob', length);
  let out = '';
  for (let i = 0; i < length; i++) out += pad(Math.floor(rng() * 256), 2);
  return out;
}

function ipFor(rng: () => number): string {
  return `${randomInt(rng, 10, 223)}.${randomInt(rng, 0, 255)}.${randomInt(rng, 0, 255)}.${randomInt(rng, 1, 254)}`;
}

/** Deterministic, unique value used for primary keys and unique columns. */
export function generateUniqueValue(
  table: TableDef,
  column: ColumnDef,
  index: number,
  seed: number,
  startId = 1,
): unknown {
  const type = column.type;
  const n = index + 1;

  if (type.category === 'enum') {
    const values = type.enumValues ?? [];
    if (values.length > 0) return values[index % values.length];
    return `value_${n}`;
  }

  switch (type.category) {
    case 'integer':
    case 'bigint': {
      const idColumn = getIntegerIdColumn(table);
      return idColumn?.name.toLowerCase() === column.name.toLowerCase()
        ? startId + index
        : n;
    }
    case 'decimal':
      return n;
    case 'float':
      return n + 0.5;
    case 'boolean':
      return index % 2 === 0;
    case 'uuid':
      return uuidFor(seed, table.name, column.name, index);
    case 'date':
      return datePlusDays(index + (seed % 997));
    case 'timestamp':
      return timestampPlusMinutes(index + (seed % 1009));
    case 'time': {
      const minutes = (index * 7 + (seed % (24 * 60))) % (24 * 60);
      return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`;
    }
    case 'json':
      return { id: n, key: `${slugify(column.name)}-${n}` };
    case 'blob':
      return hexFor(seed + index, 16);
    case 'inet':
      return `10.${Math.floor(index / 65536) % 256}.${Math.floor(index / 256) % 256}.${index % 256}`;
    case 'interval':
      return `${n} days`;
    case 'bit':
      return n.toString(2);
    case 'text':
      return uniqueText(column, table, index, seed);
    default:
      return uniqueText(column, table, index, seed);
  }
}

function tableKind(table: TableDef): string {
  const name = table.name.toLowerCase();
  if (/(user|customer|member|employee|author|person|profile|contact)/.test(name)) return 'person';
  if (/(product|item|inventory|article)/.test(name)) return 'product';
  if (/(categor|tag|label)/.test(name)) return 'category';
  if (/(compan|supplier|vendor|brand|organization|organisation)/.test(name)) return 'company';
  return 'generic';
}

function orderStatus(rng: () => number): string {
  return pick(rng, ['pending', 'paid', 'shipped', 'delivered', 'cancelled']);
}

function paymentStatus(rng: () => number): string {
  return pick(rng, ['pending', 'completed', 'failed', 'refunded']);
}

function userStatus(rng: () => number): string {
  return pick(rng, ['active', 'active', 'active', 'inactive', 'suspended']);
}

function genericStatus(rng: () => number): string {
  return pick(rng, ['active', 'inactive', 'pending', 'archived']);
}

function generateTextValue(
  table: TableDef,
  column: ColumnDef,
  rng: () => number,
  seed: number,
  index: number,
): string {
  const name = column.name.toLowerCase();
  const kind = tableKind(table);

  if (
    (name.includes('metadata') || name.includes('settings') || name.includes('preferences')) &&
    column.type.category === 'text'
  ) {
    return JSON.stringify(generateJsonValue(table, column, rng, seed, index));
  }
  if (name === 'tags' || name.endsWith('_tags')) {
    return Array.from({ length: randomInt(rng, 1, 3) }, () => pick(rng, TAGS)).join(',');
  }
  if (isDescriptionColumn(name)) {
    return descriptionFor(rng, {
      short: isShortDescription(name),
      maxLength: column.type.maxLength,
      kind,
    });
  }
  if (name.endsWith('_at') || name === 'last_login' || name === 'last_seen' || name === 'timestamp') {
    return randomTimestamp(rng, 2023, 2026);
  }
  if (name.includes('birth') || name === 'dob') {
    return randomDate(rng, 1960, 2005);
  }
  if (name.includes('date') || name === 'day') {
    return randomDate(rng, 2023, 2026);
  }
  if (name.includes('email')) {
    const first = pick(rng, FIRST_NAMES).toLowerCase();
    const last = pick(rng, LAST_NAMES).toLowerCase();
    return `${first}.${last}${randomInt(rng, 1, 999)}@example.com`;
  }
  if (name.includes('first_name') || name === 'firstname' || name === 'given_name') {
    return pick(rng, FIRST_NAMES);
  }
  if (name.includes('last_name') || name === 'lastname' || name === 'surname' || name === 'family_name') {
    return pick(rng, LAST_NAMES);
  }
  if (name === 'full_name' || name === 'display_name' || name === 'person_name') {
    return `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
  }
  if (name.includes('username') || name === 'handle' || name === 'login') {
    return `${pick(rng, FIRST_NAMES).toLowerCase()}${randomInt(rng, 10, 999)}`;
  }
  if (name.includes('phone') || name.includes('mobile') || name === 'tel') {
    return `+1-555-${pad(randomInt(rng, 100, 999))}-${pad(randomInt(rng, 1000, 9999))}`;
  }
  if (isIpColumn(name)) {
    return ipFor(rng);
  }
  if (name.includes('address') || name === 'street' || name === 'street_address') {
    return `${randomInt(rng, 10, 9999)} ${pick(rng, STREETS)}`;
  }
  if (name === 'city' || name.includes('city_name')) return pick(rng, CITIES);
  if (name === 'state' || name === 'province' || name === 'region') return pick(rng, US_STATES);
  if (name === 'country' || name.includes('country_name')) return pick(rng, COUNTRIES);
  if (name.includes('country_code') || name === 'countrycode') return pick(rng, COUNTRY_CODES);
  if (
    name.includes('postal') ||
    name === 'zip' ||
    name === 'zip_code' ||
    name === 'zipcode' ||
    name === 'postcode'
  ) {
    return pad(randomInt(rng, 10000, 99999), 5);
  }
  if (name.includes('company') || name.includes('organization') || name.includes('organisation') || name === 'employer') {
    return pick(rng, COMPANIES);
  }
  if (name.includes('slug')) {
    return `${slugify(pick(rng, PRODUCT_ADJECTIVES))}-${slugify(pick(rng, PRODUCT_NOUNS))}-${randomInt(rng, 1, 99)}`;
  }
  if (name.includes('url') || name.includes('website') || name.includes('link') || name.includes('uri')) {
    return `https://example.com/${slugify(pick(rng, PRODUCT_NOUNS))}/${randomInt(rng, 100, 9999)}`;
  }
  if (name.includes('image') || name.includes('avatar') || name.includes('photo') || name.includes('picture') || name.includes('thumbnail')) {
    return `https://picsum.photos/seed/${seed}-${index}-${slugify(column.name)}/400/400`;
  }
  if (name.includes('password') || name.includes('secret') || name.includes('hash')) {
    return '$2b$12$K7yW1p3Qh8mZc5vR9sN2euY6tB4xL0aD3fG7jH1kM8nP5qS9uV2w';
  }
  if (name.includes('token') || name.includes('api_key') || name === 'apikey') {
    return uuidFor(seed, table.name, column.name, index, 'token').replace(/-/g, '');
  }
  if (name.includes('color') || name.includes('colour')) return pick(rng, COLORS);
  if (name.includes('language') || name === 'locale') return pick(rng, LANGUAGES);
  if (name.includes('currency')) return pick(rng, CURRENCIES);
  if (name === 'role' || name.includes('role_name')) return pick(rng, ROLES);
  if (name.includes('department')) return pick(rng, DEPARTMENTS);
  if (name.includes('job_title') || name === 'position' || name === 'occupation') return pick(rng, JOB_TITLES);
  if (name === 'gender' || name === 'sex') return pick(rng, ['female', 'male', 'non-binary', 'prefer not to say']);
  if (name.includes('tag') && !name.includes('tags')) return pick(rng, TAGS);
  if (name.includes('status')) {
    const tableName = table.name.toLowerCase();
    if (tableName.includes('order')) return orderStatus(rng);
    if (tableName.includes('payment') || tableName.includes('invoice') || tableName.includes('transaction')) return paymentStatus(rng);
    if (tableName.includes('user') || tableName.includes('account') || tableName.includes('member')) return userStatus(rng);
    return genericStatus(rng);
  }
  if (name === 'type' || name === 'kind' || name === 'category_type') {
    return pick(rng, ['standard', 'premium', 'basic', 'custom']);
  }
  if (name === 'title' || name === 'subject' || name === 'headline') {
    if (kind === 'product') return `${pick(rng, PRODUCT_ADJECTIVES)} ${pick(rng, PRODUCT_NOUNS)}`;
    return pick(rng, JOB_TITLES);
  }
  if (name === 'name' || name === 'label' || name.endsWith('_name')) {
    if (kind === 'person') return `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
    if (kind === 'product') return `${pick(rng, PRODUCT_ADJECTIVES)} ${pick(rng, PRODUCT_NOUNS)}`;
    if (kind === 'category') return pick(rng, CATEGORY_NAMES);
    if (kind === 'company') return pick(rng, COMPANIES);
    return `${pick(rng, PRODUCT_ADJECTIVES)} ${pick(rng, PRODUCT_NOUNS)}`;
  }
  if (name.includes('code') || name.includes('sku')) {
    return `SKU-${pad(randomInt(rng, 1, 99999), 5)}`;
  }

  const words = Array.from({ length: randomInt(rng, 3, 7) }, () => pick(rng, LOREM));
  return words.join(' ');
}

function generateNumber(
  table: TableDef,
  column: ColumnDef,
  rng: () => number,
): number {
  const name = column.name.toLowerCase();
  const type = column.type;

  if (
    /^(is_|has_|can_|should_)/.test(name) ||
    name === 'active' ||
    name === 'enabled' ||
    name === 'verified' ||
    name === 'published' ||
    name === 'deleted' ||
    name === 'archived' ||
    name.endsWith('_flag')
  ) {
    return rng() > 0.35 ? 1 : 0;
  }
  if (name.includes('age')) return randomInt(rng, 18, 80);
  if (name.includes('year')) return randomInt(rng, 1990, 2026);
  if (name.includes('rating') || name.includes('score')) return randomFloat(rng, 1, 5, 1);
  if (name.includes('latitude') || name === 'lat') return randomFloat(rng, -90, 90, 6);
  if (name.includes('longitude') || name === 'lng' || name === 'lon') return randomFloat(rng, -180, 180, 6);
  if (name.includes('salary')) return randomInt(rng, 30000, 150000);
  if (name.includes('discount') || name.includes('percentage') || name.includes('percent')) return randomFloat(rng, 0, 50, 2);
  if (name.includes('price') || name.includes('amount') || name.includes('cost') || name.includes('total') || name.includes('balance') || name.includes('fee') || name.includes('subtotal') || name.includes('unit_price')) {
    return randomFloat(rng, 1, 999, type.scale ?? 2);
  }
  if (name.includes('quantity') || name === 'qty' || name.includes('stock') || name.includes('count') || name.includes('views') || name.includes('likes') || name.includes('points')) {
    return randomInt(rng, 1, 500);
  }
  if (name.includes('weight')) return randomFloat(rng, 1, 200, 2);
  if (name.includes('height')) return randomFloat(rng, 50, 220, 2);

  if (type.category === 'integer') return randomInt(rng, 1, 1000);
  if (type.category === 'bigint') return randomInt(rng, 1, 1000000);
  if (type.category === 'decimal') return randomFloat(rng, 1, 10000, type.scale ?? 2);
  return randomFloat(rng, 1, 1000, 2);
}

function generateJsonValue(
  table: TableDef,
  column: ColumnDef,
  rng: () => number,
  seed: number,
  index: number,
): unknown {
  const name = column.name.toLowerCase();
  if (name.includes('address')) {
    return {
      street: `${randomInt(rng, 10, 9999)} ${pick(rng, STREETS)}`,
      city: pick(rng, CITIES),
      country: pick(rng, COUNTRIES),
      postal_code: pad(randomInt(rng, 10000, 99999), 5),
    };
  }
  if (name.includes('setting') || name.includes('preference')) {
    return {
      theme: pick(rng, ['light', 'dark', 'system']),
      notifications: rng() > 0.3,
      language: pick(rng, LANGUAGES),
    };
  }
  if (name.includes('metadata') || name.includes('attribute')) {
    return {
      color: pick(rng, COLORS),
      size: pick(rng, ['S', 'M', 'L', 'XL']),
      tags: [pick(rng, TAGS), pick(rng, TAGS)],
      source: slugify(table.name),
    };
  }
  return {
    key: `${slugify(column.name)}-${index + 1}`,
    active: rng() > 0.4,
    score: randomInt(rng, 1, 100),
    seed,
  };
}

export interface ValueContext {
  table: TableDef;
  column: ColumnDef;
  rng: () => number;
  seed: number;
  index: number;
}

/** Generates a random (non-key) value for a column. */
export function generateValue(ctx: ValueContext): unknown {
  const { table, column, rng, seed, index } = ctx;
  const type = column.type;

  if (type.array) {
    const count = randomInt(rng, 1, 3);
    return Array.from({ length: count }, () => {
      if (type.category === 'enum') {
        const values = type.enumValues ?? ['active'];
        return pick(rng, values);
      }
      if (type.category === 'integer' || type.category === 'bigint') return randomInt(rng, 1, 100);
      if (type.category === 'decimal' || type.category === 'float') return randomFloat(rng, 1, 100, 2);
      if (type.category === 'boolean') return rng() > 0.5;
      return generateTextValue(table, column, rng, seed, index);
    });
  }

  if (type.category === 'enum') {
    const values = type.enumValues ?? [];
    return values.length > 0 ? pick(rng, values) : genericStatus(rng);
  }
  if (type.category === 'boolean') return rng() > 0.35;
  if (type.category === 'integer' || type.category === 'bigint' || type.category === 'decimal' || type.category === 'float') {
    return generateNumber(table, column, rng);
  }
  if (type.category === 'uuid') return uuidFor(seed, table.name, column.name, index);
  if (type.category === 'date') {
    const name = column.name.toLowerCase();
    if (name.includes('birth') || name === 'dob') return randomDate(rng, 1960, 2005);
    if (name.includes('expire') || name.includes('due')) return randomDate(rng, 2026, 2030);
    return randomDate(rng, 2023, 2026);
  }
  if (type.category === 'timestamp') {
    const name = column.name.toLowerCase();
    if (name.includes('birth') || name === 'dob') return randomTimestamp(rng, 1960, 2005);
    if (name.includes('expire') || name.includes('due')) return randomTimestamp(rng, 2026, 2030);
    return randomTimestamp(rng, 2023, 2026);
  }
  if (type.category === 'time') {
    return `${pad(randomInt(rng, 0, 23))}:${pad(randomInt(rng, 0, 59))}:${pad(randomInt(rng, 0, 59))}`;
  }
  if (type.category === 'json') return generateJsonValue(table, column, rng, seed, index);
  if (type.category === 'blob') return hexFor(seed + index + hashString(column.name), randomInt(rng, 8, 24));
  if (type.category === 'inet') return ipFor(rng);
  if (type.category === 'interval') return `${randomInt(rng, 1, 30)} ${pick(rng, ['days', 'hours', 'weeks'])}`;
  if (type.category === 'bit') return Array.from({ length: Math.min(8, type.args[0] ? Number(type.args[0]) || 8 : 8) }, () => (rng() > 0.5 ? '1' : '0')).join('');

  return truncate(generateTextValue(table, column, rng, seed, index), type.maxLength);
}

function quoteString(value: string, dialect: Dialect): string {
  if (dialect === 'mysql') {
    const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/\0/g, '\\0')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\x1a/g, '\\Z')
      .replace(/'/g, "''");
    return `'${escaped}'`;
  }
  return `'${value.replace(/'/g, "''")}'`;
}

export function quoteIdentifier(name: string, dialect: Dialect): string {
  if (dialect === 'mysql') return `\`${name.replace(/`/g, '``')}\``;
  return `"${name.replace(/"/g, '""')}"`;
}

export function quoteTableName(table: TableDef, dialect: Dialect): string {
  if (table.schema) {
    return `${quoteIdentifier(table.schema, dialect)}.${quoteIdentifier(table.name, dialect)}`;
  }
  return quoteIdentifier(table.name, dialect);
}

function serializeArray(values: unknown[], dialect: Dialect): string {
  if (dialect !== 'postgres') {
    return quoteString(JSON.stringify(values), dialect);
  }
  const inner = values
    .map((value) => {
      if (value === null) return 'NULL';
      if (typeof value === 'number') return String(value);
      if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
      if (typeof value === 'object') return quoteString(JSON.stringify(value), dialect);
      return quoteString(String(value), dialect);
    })
    .join(', ');
  return `ARRAY[${inner}]`;
}

/** Serializes a JavaScript value into a SQL literal for the chosen dialect. */
export function serializeValue(
  value: unknown,
  column: ColumnDef,
  dialect: Dialect,
): string {
  if (value === null || value === undefined) return 'NULL';
  const type = column.type;

  if (type.array && Array.isArray(value)) return serializeArray(value, dialect);

  if (typeof value === 'boolean') {
    if (dialect === 'postgres') return value ? 'TRUE' : 'FALSE';
    return value ? '1' : '0';
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'NULL';
    if (type.category === 'integer' || type.category === 'bigint') return String(Math.trunc(value));
    if (type.category === 'decimal' && type.scale !== undefined) return value.toFixed(type.scale);
    return String(value);
  }

  if (typeof value === 'object') {
    return quoteString(JSON.stringify(value), dialect);
  }

  const text = String(value);
  if (type.category === 'bit') {
    if (dialect === 'sqlite') return quoteString(text, dialect);
    return `B'${text.replace(/[^01]/g, '')}'`;
  }
  if (type.category === 'blob') {
    const hex = text.replace(/[^0-9a-fA-F]/g, '');
    if (dialect === 'postgres') return quoteString(`\\x${hex}`, dialect);
    if (dialect === 'sqlite' || dialect === 'mysql') return `X'${hex}'`;
  }
  return quoteString(text, dialect);
}
