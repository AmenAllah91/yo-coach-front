import * as XLSX from 'xlsx';
import { FoodServing } from '@shared/models/MealPlan';
import {
  cleanUnit,
  MAX_SERVINGS,
  MAX_UNIT_LENGTH,
  SERVING_EXTRAS,
  SERVING_LABELS,
  SERVING_MACROS,
  ServingDraft,
  servingErrors,
  servingFromDraft,
  ServingValueField,
} from '../food-servings/food-serving-rules';

export const MAX_IMPORT_FOODS = 500;
export const MAX_FOOD_NAME_LENGTH = 100;

type ImportField = 'name' | 'size' | 'unit' | ServingValueField;

interface ImportColumn {
  key: ImportField;
  label: string;
  suffix?: string;
  required: boolean;
}

export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'name', label: 'FOOD_IMPORT_COL_NAME', required: true },
  { key: 'size', label: 'FOOD_SERVING_QUANTITY', required: true },
  { key: 'unit', label: 'FOOD_SERVING_UNIT', required: true },
  ...SERVING_MACROS.map((key) => ({ key, label: SERVING_LABELS[key], suffix: key === 'energy' ? 'kcal' : 'g', required: true })),
  ...SERVING_EXTRAS.map((key) => ({ key, label: SERVING_LABELS[key], suffix: 'g', required: false })),
];

export const CATALOG_COLUMNS = [
  { key: 'nameEn', label: 'FOOD_IMPORT_COL_NAME_EN' },
  { key: 'unitEn', label: 'FOOD_IMPORT_COL_UNIT_EN' },
  { key: 'category', label: 'FOOD_IMPORT_COL_CATEGORY' },
  { key: 'tags', label: 'FOOD_IMPORT_COL_AVOID' },
] as const;

export const FOOD_CATEGORIES: Record<string, string[]> = {
  POULTRY: ['Volailles', 'Poultry'],
  MEAT: ['Viandes', 'Meat'],
  FISH_SEAFOOD: ['Poissons et fruits de mer', 'Fish and seafood'],
  EGGS: ['Œufs', 'Eggs'],
  DAIRY: ['Produits laitiers', 'Dairy'],
  STARCHES: ['Féculents et céréales', 'Starches and grains'],
  LEGUMES: ['Légumineuses', 'Legumes'],
  NUTS_SEEDS: ['Fruits secs et graines', 'Nuts and seeds'],
  FATS: ['Matières grasses', 'Fats'],
  VEGETABLES: ['Légumes', 'Vegetables'],
  FRUITS: ['Fruits'],
  OTHER: ['Divers', 'Other'],
};

export const FOOD_AVOID_TAGS: Record<string, string[]> = {
  GLUTEN: ['gluten'],
  LACTOSE: ['lactose'],
  NUTS: ['fruits à coque', 'nuts'],
  EGGS: ['œufs', 'eggs'],
  FISH: ['poisson', 'fish'],
  SEAFOOD: ['fruits de mer', 'seafood'],
  MEAT: ['viande', 'meat'],
  PORK: ['porc', 'pork'],
  ANIMAL: ['origine animale', 'animal origin'],
};

function labelKey(value: string): string {
  return value.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

function codesOf(table: Record<string, string[]>): Map<string, string> {
  const codes = new Map<string, string>();
  Object.entries(table).forEach(([code, labels]) => [code, ...labels].forEach((label) => codes.set(labelKey(label), code)));
  return codes;
}

const CATEGORY_CODES = codesOf(FOOD_CATEGORIES);
const AVOID_CODES = codesOf(FOOD_AVOID_TAGS);

export interface ImportRowError {
  row: number;
  name: string;
  field: string;
  error: string;
}

export interface ImportFood {
  name: string;
  rows: number[];
  servings: FoodServing[];
  valid: boolean;
  nameEn?: string;
  category?: string;
  tags?: string[];
}

export interface FoodImportPreview {
  foods: ImportFood[];
  errors: ImportRowError[];
  fileError: string | null;
  validFoods: number;
  validServings: number;
  invalidFoods: number;
  errorRows: number;
}

export interface FoodImportReport {
  created: number;
  duplicates: number;
  rejected: number;
  entries: { name: string; status: 'CREATED' | 'DUPLICATE' | 'INVALID'; message: string | null }[];
}

export function importFieldLabel(field: string): string {
  if (field === 'servings') return 'FOOD_IMPORT_COL_SERVINGS';
  return IMPORT_COLUMNS.find((column) => column.key === field)?.label
    ?? CATALOG_COLUMNS.find((column) => column.key === field)?.label
    ?? field;
}

export function importHeaders(translate: (key: string) => string): string[] {
  return [
    ...IMPORT_COLUMNS.map((column) => {
      const label = translate(column.label) + (column.suffix ? ` (${column.suffix})` : '');
      return column.required ? `${label} *` : label;
    }),
    ...CATALOG_COLUMNS.map((column) => translate(column.label)),
  ];
}

export function foodImportTemplate(translate: (key: string) => string): XLSX.WorkBook {
  const headers = importHeaders(translate);
  const widths = headers.map((header) => ({ wch: Math.max(12, header.length + 2) }));
  const foods = XLSX.utils.aoa_to_sheet([headers]);
  foods['!cols'] = widths;
  const guide = XLSX.utils.aoa_to_sheet([
    [translate('FOOD_IMPORT_GUIDE_TITLE')],
    [translate('FOOD_IMPORT_GUIDE_RULE_1')],
    [translate('FOOD_IMPORT_GUIDE_RULE_2')],
    [translate('FOOD_IMPORT_GUIDE_RULE_3')],
    [translate('FOOD_IMPORT_GUIDE_RULE_4')],
    [translate('FOOD_IMPORT_GUIDE_RULE_5')],
    [translate('FOOD_IMPORT_GUIDE_RULE_6')],
    [translate('FOOD_IMPORT_GUIDE_CATEGORIES') + ' ' + Object.values(FOOD_CATEGORIES).map((labels) => labels[0]).join(', ')],
    [translate('FOOD_IMPORT_GUIDE_AVOID') + ' ' + Object.values(FOOD_AVOID_TAGS).map((labels) => labels[0]).join(', ')],
    [],
    [translate('FOOD_IMPORT_GUIDE_EXAMPLE')],
    headers,
    [translate('FOOD_IMPORT_EXAMPLE_EGGS'), 100, 'g', 143, 12.6, 0.7, 9.5],
    [translate('FOOD_IMPORT_EXAMPLE_EGGS'), 1, translate('FOOD_IMPORT_EXAMPLE_EGG'), 72, 6.3, 0.4, 4.8],
    [translate('FOOD_IMPORT_EXAMPLE_EGGS'), 4, translate('FOOD_IMPORT_EXAMPLE_EGG_PLURAL'), 288, 25.2, 1.6, 19.2],
    [translate('FOOD_IMPORT_EXAMPLE_RICE'), 100, 'g', 130, 2.7, 28, 0.3, 0.4],
  ]);
  guide['!cols'] = widths;
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, foods, translate('FOOD_IMPORT_SHEET_FOODS'));
  XLSX.utils.book_append_sheet(workbook, guide, translate('FOOD_IMPORT_SHEET_GUIDE'));
  return workbook;
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function isHeader(row: unknown[] | undefined): boolean {
  return !!row && row.length >= 7 && typeof row[0] === 'string' && !!text(row[0]) && typeof row[3] === 'string';
}

export function parseFoodRows(rows: unknown[][]): FoodImportPreview {
  const empty = { foods: [], errors: [], validFoods: 0, validServings: 0, invalidFoods: 0, errorRows: 0 };
  if (!isHeader(rows[0])) return { ...empty, fileError: 'FOOD_IMPORT_BAD_TEMPLATE' };
  const foods = new Map<string, ImportFood>();
  const errors: ImportRowError[] = [];
  const catalogStart = IMPORT_COLUMNS.length;
  const hasAvoidColumn = !!text(rows[0][catalogStart + 3]);
  rows.slice(1).forEach((cells, index) => {
    const row = index + 2;
    const values = (cells || []).map(text);
    if (values.every((value) => !value)) return;
    const name = cleanUnit(values[0]);
    if (!name) {
      errors.push({ row, name: '', field: 'name', error: 'FOOD_VALID_REQUIRED' });
      return;
    }
    const key = name.toLowerCase();
    const food = foods.get(key) ?? { name, rows: [], servings: [], valid: true };
    foods.set(key, food);
    food.rows.push(row);
    const draft = {} as ServingDraft;
    IMPORT_COLUMNS.forEach((column, position) => {
      if (column.key !== 'name') draft[column.key] = values[position] ?? '';
    });
    const rowErrors = servingErrors(draft, food.servings);
    if (Array.from(name).length > MAX_FOOD_NAME_LENGTH) rowErrors['name'] = 'FOOD_VALID_NAME_LENGTH';
    if (food.rows.length > MAX_SERVINGS) rowErrors['servings'] = 'FOOD_IMPORT_TOO_MANY_SERVINGS';
    const nameEn = cleanUnit(values[catalogStart]);
    const unitEn = cleanUnit(values[catalogStart + 1]);
    const categoryText = values[catalogStart + 2] ?? '';
    const category = categoryText ? CATEGORY_CODES.get(labelKey(categoryText)) : undefined;
    const avoid = (values[catalogStart + 3] ?? '').split(/[,;]/).map(labelKey).filter(Boolean);
    const tags = avoid.map((label) => AVOID_CODES.get(label));
    if (Array.from(nameEn).length > MAX_FOOD_NAME_LENGTH) rowErrors['nameEn'] = 'FOOD_VALID_NAME_LENGTH';
    if (unitEn.length > MAX_UNIT_LENGTH) rowErrors['unitEn'] = 'FOOD_VALID_UNIT_LENGTH';
    if (categoryText && !category) rowErrors['category'] = 'FOOD_IMPORT_UNKNOWN_CATEGORY';
    if (tags.some((tag) => !tag)) rowErrors['tags'] = 'FOOD_IMPORT_UNKNOWN_AVOID';
    const fields = Object.keys(rowErrors);
    if (fields.length) {
      food.valid = false;
      fields.forEach((field) => errors.push({ row, name, field, error: rowErrors[field] }));
      return;
    }
    const serving = servingFromDraft(draft);
    if (unitEn) serving.unitEn = unitEn;
    food.servings.push(serving);
    if (food.nameEn === undefined && nameEn) food.nameEn = nameEn;
    if (food.category === undefined && category) food.category = category;
    if (food.tags === undefined && hasAvoidColumn) food.tags = [...new Set(tags as string[])];
  });
  const list = [...foods.values()];
  const valid = list.filter((food) => food.valid);
  return {
    foods: list,
    errors,
    fileError: !list.length && !errors.length ? 'FOOD_IMPORT_EMPTY' : valid.length > MAX_IMPORT_FOODS ? 'FOOD_IMPORT_TOO_MANY_FOODS' : null,
    validFoods: valid.length,
    validServings: valid.reduce((total, food) => total + food.servings.length, 0),
    invalidFoods: list.length - valid.length,
    errorRows: new Set(errors.map((error) => error.row)).size,
  };
}
