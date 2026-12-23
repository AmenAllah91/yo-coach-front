import * as XLSX from 'xlsx';
import { MAX_FOOD_IMPORT_BYTES, foodImportFailureKey, foodImportFileProblem, foodImportReason, foodImportTemplate, importHeaders, parseFoodRows } from './food-import';

describe('Food Excel import', () => {
  const t = (key: string) => key;
  const header = importHeaders(t);
  const row = (name: string, size: unknown, unit: string, kcal: unknown, protein = 1, carbs = 1, fat = 1) => [name, size, unit, kcal, protein, carbs, fat];

  it('builds a template whose first sheet is an empty food sheet', () => {
    const workbook = foodImportTemplate(t);
    expect(workbook.SheetNames).toEqual(['FOOD_IMPORT_SHEET_FOODS', 'FOOD_IMPORT_SHEET_GUIDE']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1, raw: true, defval: '' });
    expect(rows).toEqual([header]);
    expect(header.slice(0, 4)).toEqual(['FOOD_IMPORT_COL_NAME *', 'FOOD_SERVING_QUANTITY *', 'FOOD_SERVING_UNIT *', 'CALORIES (kcal) *']);
    expect(parseFoodRows(rows).fileError).toBe('FOOD_IMPORT_EMPTY');
  });

  it('groups rows by name with the first row as main serving', () => {
    const preview = parseFoodRows([
      header,
      row('Œufs', 100, 'g', 143, 12.6, 0.7, 9.5),
      row('Riz basmati', '100', 'g', '130', 2.7, 28, 0.3),
      [],
      row('  œufs ', 1, 'œuf', '72', 6.3, 0.4, 4.8),
      row('Œufs', '4', 'œufs', '288,5', 25.2, 1.6, 19.2),
    ]);
    expect(preview.fileError).toBeNull();
    expect(preview.errors).toEqual([]);
    expect(preview.validFoods).toBe(2);
    expect(preview.validServings).toBe(4);
    const eggs = preview.foods[0];
    expect(eggs.name).toBe('Œufs');
    expect(eggs.rows).toEqual([2, 5, 6]);
    expect(eggs.servings.map((s) => `${s.size} ${s.unit}`)).toEqual(['100 g', '1 œuf', '4 œufs']);
    expect(eggs.servings[2].energy).toBe(288.5);
  });

  it('reports each row in error and leaves its food out', () => {
    const preview = parseFoodRows([
      header,
      row('Œufs', 100, 'g', 143),
      row('Œufs', 1, 'œuf', ''),
      row('Skyr', 1, 'pot', 90),
      row('Skyr', 1, 'POT', 90),
      row('', 1, 'pot', 90),
      row('Riz', 100, 'g', -5),
      row('Pâtes', 100, 'g', 150),
    ]);
    expect(preview.validFoods).toBe(1);
    expect(preview.foods.filter((food) => food.valid).map((food) => food.name)).toEqual(['Pâtes']);
    expect(preview.invalidFoods).toBe(3);
    expect(preview.errorRows).toBe(4);
    expect(preview.errors).toEqual([
      { row: 3, name: 'Œufs', field: 'energy', error: 'FOOD_VALID_REQUIRED' },
      { row: 5, name: 'Skyr', field: 'unit', error: 'FOOD_VALID_SERVING_DUPLICATE' },
      { row: 6, name: '', field: 'name', error: 'FOOD_VALID_REQUIRED' },
      { row: 7, name: 'Riz', field: 'energy', error: 'FOOD_VALID_NONNEGATIVE' },
    ]);
  });

  it('refuses a sheet that does not follow the template', () => {
    expect(parseFoodRows([row('Œufs', 100, 'g', 143)]).fileError).toBe('FOOD_IMPORT_BAD_TEMPLATE');
    expect(parseFoodRows([]).fileError).toBe('FOOD_IMPORT_BAD_TEMPLATE');
  });

  it('reads the English name, English units, category and foods to avoid', () => {
    const full = (base: unknown[], nameEn: string, unitEn: string, category: string, avoid: string) =>
      [...base, '', '', '', '', '', '', '', nameEn, unitEn, category, avoid];
    expect(header.slice(14)).toEqual(['FOOD_IMPORT_COL_NAME_EN', 'FOOD_IMPORT_COL_UNIT_EN', 'FOOD_IMPORT_COL_CATEGORY', 'FOOD_IMPORT_COL_AVOID']);
    const preview = parseFoodRows([
      header,
      full(row('Œufs', 100, 'g', 143), '  Eggs,  whole ', 'g', 'Œufs', 'œufs, Gluten ; oeufs'),
      full(row('Œufs', 1, 'œuf', 72), '', 'egg', '', ''),
      full(row('Riz complet', 100, 'g', 111), 'Brown rice', 'g', 'Feculents et cereales', ''),
      full(row('Pomme', 100, 'g', 52), 'Apple', 'g', 'Fruit', ''),
      full(row('Poire', 100, 'g', 57), 'Pear', 'g', 'Fruits', 'viandes'),
    ]);
    const [eggs, rice] = preview.foods;
    expect(eggs.nameEn).toBe('Eggs, whole');
    expect(eggs.category).toBe('EGGS');
    expect(eggs.tags).toEqual(['EGGS', 'GLUTEN']);
    expect(eggs.servings.map((s) => s.unitEn)).toEqual(['g', 'egg']);
    expect(rice.category).toBe('STARCHES');
    expect(rice.tags).toEqual([]);
    expect(preview.validFoods).toBe(2);
    expect(preview.errors).toEqual([
      { row: 5, name: 'Pomme', field: 'category', error: 'FOOD_IMPORT_UNKNOWN_CATEGORY' },
      { row: 6, name: 'Poire', field: 'tags', error: 'FOOD_IMPORT_UNKNOWN_AVOID' },
    ]);
  });

  it('sends no foods to avoid when the file has no such column', () => {
    const preview = parseFoodRows([header.slice(0, 14), row('Œufs', 100, 'g', 143)]);
    expect(preview.foods[0].tags).toBeUndefined();
    expect(preview.foods[0].category).toBeUndefined();
    expect(preview.foods[0].servings[0].unitEn).toBeUndefined();
  });
});

/** 2026-12-23: the server's refusals in the coach's words, and a size limit said before reading. */
describe('Food Excel import: refusals and size', () => {
  it('translates the server refusals', () => {
    expect(foodImportReason('Name is required').key).toBe('FOOD_IMPORT_REASON_NAME_REQUIRED');
    expect(foodImportReason('Name must not exceed 100 characters')).toEqual({ key: 'FOOD_IMPORT_REASON_NAME_TOO_LONG', params: { max: '100' } });
    expect(foodImportReason('Food name is required and must not exceed 100 characters').key).toBe('FOOD_IMPORT_REASON_NAME_TOO_LONG');
    expect(foodImportReason('Unknown food category: CANDY')).toEqual({ key: 'FOOD_IMPORT_REASON_CATEGORY', params: { value: 'CANDY' } });
    expect(foodImportReason('Unknown food tag: X')).toEqual({ key: 'FOOD_IMPORT_REASON_TAG', params: { value: 'X' } });
    expect(foodImportReason('A food needs at least one serving').key).toBe('FOOD_IMPORT_REASON_NO_SERVING');
    expect(foodImportReason('Nutrition values cannot be negative').key).toBe('FOOD_IMPORT_REASON_NEGATIVE');
    expect(foodImportReason('This serving already exists').key).toBe('FOOD_IMPORT_REASON_SERVING_TWICE');
    expect(foodImportReason('Serving unit is required').key).toBe('FOOD_IMPORT_REASON_SERVING');
    expect(foodImportReason('Boom').key).toBe('FOOD_IMPORT_REASON_UNKNOWN');
    expect(foodImportReason(null).key).toBe('FOOD_IMPORT_REASON_UNKNOWN');
  });

  it('refuses a file over 5 MB or that is not Excel', () => {
    const file = (name: string, size: number) => ({ name, size }) as File;
    expect(foodImportFileProblem(file('aliments.xlsx', 1000))).toBeNull();
    expect(foodImportFileProblem(file('aliments.xlsx', MAX_FOOD_IMPORT_BYTES + 1))).toBe('FOOD_IMPORT_ERROR_TOO_BIG');
    expect(foodImportFileProblem(file('aliments.csv', 10))).toBe('FOOD_IMPORT_ERROR_TYPE');
  });

  it('says why the whole import was refused', () => {
    expect(foodImportFailureKey({ status: 400, error: { message: 'No food to import' } })).toBe('FOOD_IMPORT_ERROR_EMPTY');
    expect(foodImportFailureKey({ status: 400, error: { message: 'At most 500 foods can be imported at once' } })).toBe('FOOD_IMPORT_ERROR_TOO_MANY');
    expect(foodImportFailureKey({ status: 0 })).toBe('PROGRAM_FILES.ERROR_NETWORK');
    expect(foodImportFailureKey({ status: 500 })).toBe('FOOD_IMPORT_FAILED');
  });
});
