import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { newEntry } from './budget';
import { visibleTo } from './household';
import { householdWorkbook } from './workbook';

describe('householdWorkbook', () => {
	it('shows the viewer’s and shared entries in full, and another member’s private entries only as their total', async () => {
		const stored = [
			newEntry({ owner: 'mia', party: 'Landlord', purpose: 'Rent', amount: -1000, category: 'Housing' }),
			newEntry({ owner: 'sam', party: 'Bakery', purpose: 'Bread', amount: -20, category: 'Food' }),
			newEntry({ owner: 'sam', visibility: 'category', party: 'Secret Shop', purpose: 'Gift for Mia', amount: -60, category: 'Gifts' }),
			newEntry({ owner: 'sam', visibility: 'household', party: 'Clinic', purpose: 'Therapy', amount: -120, every: 2, unit: 'month', category: 'Health' })
		];
		const book = await householdWorkbook({
			visible: visibleTo(stored, 'mia'),
			stored,
			members: [
				{ id: 'mia', name: 'Mia' },
				{ id: 'sam', name: 'Sam' }
			],
			viewer: 'mia',
			currency: 'EUR',
			sourceCurrency: 'EUR'
		});

		// Read back what Excel would open.
		const file = new ExcelJS.Workbook();
		await file.xlsx.load(await book.xlsx.writeBuffer());
		const text: string[] = [];
		file.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => text.push(String(cell.text)))));
		const all = text.join('\n');

		expect(file.worksheets.map((sheet) => sheet.name)).toEqual(['Household', 'Mia overview', 'Mia entries', 'Sam overview', 'Sam entries']);
		for (const visible of ['Landlord', 'Rent', 'Bakery', 'Bread', 'Gifts', 'Household', 'Private total']) expect(all).toContain(visible);
		for (const hidden of ['Secret Shop', 'Gift for Mia', 'Clinic', 'Therapy', 'Health']) expect(all).not.toContain(hidden);

		const sam = file.getWorksheet('Sam entries')!;
		const totals = new Map<string, number>();
		sam.eachRow((row) => row.getCell(2).value === 'Private total' && totals.set(String(row.getCell(7).value), Number(row.getCell(10).value)));
		expect(totals.get('Gifts')).toBeCloseTo(-60);
		expect(totals.get('Household')).toBeCloseTo(-60);
	});
});
